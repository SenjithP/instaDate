import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { InterestModel } from '../src/modules/interests/interest.model.js';
import { MatchModel } from '../src/modules/matches/match.model.js';
import { migrateHistoricalInterests } from '../src/scripts/migrateR1Collections.js';

let mongoServer: MongoMemoryServer;

describe('P1-R1 (1.5) — Historical Interest Index Compatibility & Migration (Real MongoDB)', () => {
  before(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri(), { autoIndex: false });
  });

  after(async () => {
    await mongoose.disconnect();
    await mongoServer.stop();
  });

  it('reproduces original E11000 duplicate-null failure on legacy partial index, then succeeds with corrected index and idempotent migration', async () => {
    const db = mongoose.connection.db!;
    const future = new Date(Date.now() + 15 * 60_000);
    const past = new Date(Date.now() - 10 * 60_000);
    const now = new Date();

    // 1. Explicitly reproduce the original E11000 { pairKey: null } defect with legacy index spec
    const legacyCollection = db.collection('interests_legacy_repro');
    await legacyCollection.insertMany([
      { fromUserId: 'u1', toUserId: 'u2', status: 'PENDING', expiresAt: future, createdAt: now, updatedAt: now },
      { fromUserId: 'u3', toUserId: 'u4', status: 'PENDING', expiresAt: future, createdAt: now, updatedAt: now },
    ]);
    await assert.rejects(
      () =>
        legacyCollection.createIndex(
          { pairKey: 1 },
          { unique: true, partialFilterExpression: { status: 'PENDING' } }
        ),
      (err: any) => err?.code === 11000
    );

    // 2. Seed rich historical fixture in real `interests` and `matches` collections
    await db.collection('interests').deleteMany({});
    await db.collection('matches').deleteMany({});

    const existingMatch = await MatchModel.create({
      users: ['m1', 'm2'],
      userPairKey: 'm1:m2',
      status: 'PENDING_DATE',
    });

    await db.collection('interests').insertMany([
      // Two unrelated historical PENDING records without pairKey
      { fromUserId: 'a1', toUserId: 'a2', status: 'PENDING', expiresAt: future, createdAt: now, updatedAt: now },
      { fromUserId: 'b1', toUserId: 'b2', status: 'PENDING', expiresAt: future, createdAt: now, updatedAt: now },
      // Historical terminal records without pairKey
      { fromUserId: 't1', toUserId: 't2', status: 'ACCEPTED', expiresAt: past, createdAt: past, updatedAt: past },
      { fromUserId: 't3', toUserId: 't4', status: 'WITHDRAWN', expiresAt: past, createdAt: past, updatedAt: past },
      // Mixed canonical record (already has pairKey)
      { fromUserId: 'c1', toUserId: 'c2', pairKey: 'c1:c2', status: 'PENDING', expiresAt: future, createdAt: now, updatedAt: now },
      // Duplicate same-direction historical PENDING records without pairKey
      { fromUserId: 'd1', toUserId: 'd2', status: 'PENDING', expiresAt: future, createdAt: new Date(now.getTime() - 2000), updatedAt: new Date(now.getTime() - 2000) },
      { fromUserId: 'd1', toUserId: 'd2', status: 'PENDING', expiresAt: future, createdAt: now, updatedAt: now },
      // Reciprocal historical PENDING records without pairKey
      { fromUserId: 'r1', toUserId: 'r2', status: 'PENDING', expiresAt: future, createdAt: new Date(now.getTime() - 2000), updatedAt: new Date(now.getTime() - 2000) },
      { fromUserId: 'r2', toUserId: 'r1', status: 'PENDING', expiresAt: future, createdAt: now, updatedAt: now },
      // Already-expired historical PENDING without pairKey
      { fromUserId: 'e1', toUserId: 'e2', status: 'PENDING', expiresAt: past, createdAt: past, updatedAt: past },
      // Historical PENDING for an already-matched pair
      { fromUserId: 'm1', toUserId: 'm2', status: 'PENDING', expiresAt: future, createdAt: now, updatedAt: now },
    ]);

    const matchCountBefore = await MatchModel.countDocuments({});

    // 3. Dry run causes ZERO data changes
    const dryRunRes = await migrateHistoricalInterests({ dryRun: true });
    assert.equal(dryRunRes.scanned, 11);
    assert.equal(dryRunRes.missingOrInvalidPairKey, 10);
    assert.equal(dryRunRes.modified, 0);
    assert.ok(dryRunRes.wouldModify >= 9);
    const stillMissing = await db.collection('interests').countDocuments({ pairKey: { $exists: false } });
    assert.equal(stillMissing, 10);

    // 4. First real migration resolves & backfills accurately without deleting or fabricating matches
    const firstRun = await migrateHistoricalInterests({ dryRun: false });
    assert.equal(firstRun.scanned, 11);
    assert.equal(firstRun.expiredUpdated, 1);
    assert.equal(firstRun.matchedPairExpired, 1);
    assert.equal(firstRun.duplicateSameDirectionExpired, 1);
    assert.equal(firstRun.reciprocalConflictsResolved, 1);
    assert.equal(firstRun.backfilledTerminal, 2);
    assert.ok(firstRun.modified >= 9);

    // Verify no match was fabricated and existing match remains valid
    assert.equal(await MatchModel.countDocuments({}), matchCountBefore);
    const reloadedMatch = await MatchModel.findById(existingMatch._id).lean();
    assert.equal(reloadedMatch?.userPairKey, 'm1:m2');

    // Verify all 11 historical records remain readable with canonical pairKey
    const allDocs = await db.collection('interests').find({}).toArray();
    assert.equal(allDocs.length, 11);
    for (const d of allDocs) {
      assert.equal(typeof d.pairKey, 'string');
    }
    assert.equal(await db.collection('interests').countDocuments({ pairKey: 'm1:m2', status: 'PENDING' }), 0);

    // 5. Second migration is idempotent
    const secondRun = await migrateHistoricalInterests({ dryRun: false });
    assert.equal(secondRun.wouldModify, 0);
    assert.equal(secondRun.modified, 0);

    // 6. Index creation succeeds after migration
    await InterestModel.syncIndexes();
    assert.equal(await InterestModel.countDocuments({ pairKey: 'a1:a2', status: 'PENDING' }), 1);
    const idxs = await InterestModel.collection.indexes();
    const pairIdx = idxs.find((i) => i.name === 'pairKey_1');
    assert.ok(pairIdx && pairIdx.unique === true);
    assert.deepEqual(pairIdx.partialFilterExpression, {
      status: 'PENDING',
      pairKey: { $type: 'string' },
    });

    // 7. Duplicate canonical active PENDING interest is rejected by the partial unique index
    let dupErr: any = null;
    try {
      await InterestModel.create({
        fromUserId: 'a2',
        toUserId: 'a1',
        pairKey: 'a1:a2',
        status: 'PENDING',
        expiresAt: future,
      });
    } catch (err) {
      dupErr = err;
    }
    assert.ok(
      dupErr && dupErr.code === 11000,
      `Expected E11000, got ${dupErr?.code ?? 'NO_ERROR'}; docs=${JSON.stringify(
        await db.collection('interests').find({ pairKey: 'a1:a2' }).toArray()
      )}`
    );
  });

  it('resolves mixed indexed canonical + newer/older unindexed historical duplicates with index already present (including x:y repro and resume)', async () => {
    const db = mongoose.connection.db!;
    await db.collection('interests').deleteMany({});
    await db.collection('matches').deleteMany({});
    await InterestModel.syncIndexes();

    const future = new Date(Date.now() + 15 * 60_000);
    const older = new Date(Date.now() - 60_000);
    const mid = new Date(Date.now() - 30_000);
    const newer = new Date();

    // Case 1 ("x:y"): Existing indexed canonical PENDING (older) + newer unindexed duplicate (missing pairKey)
    await db.collection('interests').insertMany([
      {
        fromUserId: 'x',
        toUserId: 'y',
        pairKey: 'x:y',
        status: 'PENDING',
        expiresAt: future,
        createdAt: older,
        updatedAt: older,
      },
      {
        fromUserId: 'x',
        toUserId: 'y',
        status: 'PENDING',
        expiresAt: future,
        createdAt: newer,
        updatedAt: newer,
      },
      // Case 2: Existing indexed canonical PENDING (newer) + 2 older unindexed/wrong-pairKey duplicates (reverse direction)
      {
        fromUserId: 'p',
        toUserId: 'q',
        pairKey: 'p:q',
        status: 'PENDING',
        expiresAt: future,
        createdAt: newer,
        updatedAt: newer,
      },
      {
        fromUserId: 'q',
        toUserId: 'p',
        pairKey: 'q:p', // noncanonical pairKey
        status: 'PENDING',
        expiresAt: future,
        createdAt: mid,
        updatedAt: mid,
      },
      {
        fromUserId: 'p',
        toUserId: 'q',
        status: 'PENDING',
        expiresAt: future,
        createdAt: older,
        updatedAt: older,
      },
      // Case 3: Interrupted migration state (conflict already expired, keeper still missing pairKey)
      {
        fromUserId: 'z1',
        toUserId: 'z2',
        pairKey: 'z1:z2',
        status: 'EXPIRED',
        expiresAt: future,
        createdAt: older,
        updatedAt: older,
      },
      {
        fromUserId: 'z1',
        toUserId: 'z2',
        status: 'PENDING',
        expiresAt: future,
        createdAt: newer,
        updatedAt: newer,
      },
    ]);

    const dry = await migrateHistoricalInterests({ dryRun: true });
    assert.equal(dry.scanned, 7);
    assert.equal(dry.modified, 0);
    assert.equal(dry.wouldModify, 5);

    const first = await migrateHistoricalInterests({ dryRun: false });
    assert.equal(first.wouldModify, 5);
    assert.equal(first.modified, 5);

    // Zero E11000, all 7 records preserved, at most 1 PENDING per pair, all have canonical pairKey
    const all = await db.collection('interests').find({}).toArray();
    assert.equal(all.length, 7);
    assert.equal(await db.collection('interests').countDocuments({ pairKey: 'x:y', status: 'PENDING' }), 1);
    assert.equal(await db.collection('interests').countDocuments({ pairKey: 'p:q', status: 'PENDING' }), 1);
    assert.equal(await db.collection('interests').countDocuments({ pairKey: 'z1:z2', status: 'PENDING' }), 1);

    // Second run is strictly idempotent
    const second = await migrateHistoricalInterests({ dryRun: false });
    assert.equal(second.wouldModify, 0);
    assert.equal(second.modified, 0);
  });

  it('rekeys swapped (k:l <-> m:n), 3-record cyclic, and mixed invalid existing pairKeys without E11000 or data loss', async () => {
    const db = mongoose.connection.db!;
    await db.collection('interests').deleteMany({});
    await db.collection('matches').deleteMany({});
    await InterestModel.syncIndexes();

    const future = new Date(Date.now() + 15 * 60_000);
    const now = new Date();

    await db.collection('interests').insertMany([
      // Two swapped existing pairKeys (exact "k:l" <-> "m:n" repro)
      { fromUserId: 'k', toUserId: 'l', pairKey: 'm:n', status: 'PENDING', expiresAt: future, createdAt: now, updatedAt: now },
      { fromUserId: 'm', toUserId: 'n', pairKey: 'k:l', status: 'PENDING', expiresAt: future, createdAt: now, updatedAt: now },
      // Three-record cyclic key conflict
      { fromUserId: 'c1', toUserId: 'c2', pairKey: 'c3:c4', status: 'PENDING', expiresAt: future, createdAt: now, updatedAt: now },
      { fromUserId: 'c3', toUserId: 'c4', pairKey: 'c5:c6', status: 'PENDING', expiresAt: future, createdAt: now, updatedAt: now },
      { fromUserId: 'c5', toUserId: 'c6', pairKey: 'c1:c2', status: 'PENDING', expiresAt: future, createdAt: now, updatedAt: now },
      // Incorrect existing key + missing historical key on unrelated pair
      { fromUserId: 'u1', toUserId: 'u2', pairKey: 'v1:v2', status: 'PENDING', expiresAt: future, createdAt: now, updatedAt: now },
      { fromUserId: 'v1', toUserId: 'v2', status: 'PENDING', expiresAt: future, createdAt: now, updatedAt: now },
      // Existing canonical record
      { fromUserId: 'ok1', toUserId: 'ok2', pairKey: 'ok1:ok2', status: 'PENDING', expiresAt: future, createdAt: now, updatedAt: now },
      // Existing terminal record with wrong pairKey
      { fromUserId: 'term1', toUserId: 'term2', pairKey: 'wrong:key', status: 'WITHDRAWN', expiresAt: future, createdAt: now, updatedAt: now },
    ]);

    const dry = await migrateHistoricalInterests({ dryRun: true });
    assert.equal(dry.scanned, 9);
    assert.equal(dry.modified, 0);
    assert.equal(dry.wouldModify, 8);

    const first = await migrateHistoricalInterests({ dryRun: false });
    assert.equal(first.wouldModify, 8);
    assert.equal(first.modified, 8);

    // Verify all 9 records preserved with canonical pairKeys & status intact
    const all = await db.collection('interests').find({}).toArray();
    assert.equal(all.length, 9);
    const kDoc = await db.collection('interests').findOne({ fromUserId: 'k', toUserId: 'l' });
    const mDoc = await db.collection('interests').findOne({ fromUserId: 'm', toUserId: 'n' });
    assert.equal(kDoc?.pairKey, 'k:l');
    assert.equal(kDoc?.status, 'PENDING');
    assert.equal(mDoc?.pairKey, 'm:n');
    assert.equal(mDoc?.status, 'PENDING');

    const c1Doc = await db.collection('interests').findOne({ fromUserId: 'c1', toUserId: 'c2' });
    const c3Doc = await db.collection('interests').findOne({ fromUserId: 'c3', toUserId: 'c4' });
    const c5Doc = await db.collection('interests').findOne({ fromUserId: 'c5', toUserId: 'c6' });
    assert.equal(c1Doc?.pairKey, 'c1:c2');
    assert.equal(c3Doc?.pairKey, 'c3:c4');
    assert.equal(c5Doc?.pairKey, 'c5:c6');

    const termDoc = await db.collection('interests').findOne({ fromUserId: 'term1', toUserId: 'term2' });
    assert.equal(termDoc?.pairKey, 'term1:term2');
    assert.equal(termDoc?.status, 'WITHDRAWN');

    // Second run is strictly idempotent
    const second = await migrateHistoricalInterests({ dryRun: false });
    assert.equal(second.wouldModify, 0);
    assert.equal(second.modified, 0);

    // Unique active-pair enforcement still rejects duplicates
    await assert.rejects(
      () =>
        InterestModel.create({
          fromUserId: 'l',
          toUserId: 'k',
          pairKey: 'k:l',
          status: 'PENDING',
          expiresAt: future,
        }),
      (err: any) => err?.code === 11000
    );
  });
});
