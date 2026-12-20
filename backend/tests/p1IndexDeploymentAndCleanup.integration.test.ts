import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { DatePlanModel } from '../src/modules/dates/datePlan.model.js';
import { PendingOperationModel } from '../src/modules/dates/pendingOperation.model.js';
import { matchesRepository } from '../src/modules/matches/matches.repository.js';
import { MeetupModel } from '../src/modules/meetups/meetup.model.js';
import { meetupsService } from '../src/modules/meetups/meetups.service.js';
import { UserModel } from '../src/modules/users/user.model.js';
import { syncAllPhase1Indexes } from '../src/scripts/syncIndexes.js';

describe('Phase 1 Production Index Deployment (autoIndex=false) & Losing PendingOp Cleanup', () => {
  let mongod: MongoMemoryServer;

  before(async () => {
    mongod = await MongoMemoryServer.create();
    // Simulate production autoIndex=false
    await mongoose.connect(mongod.getUri(), { autoIndex: false });
  });

  after(async () => {
    await mongoose.disconnect();
    await mongod.stop();
  });

  async function seedUser(id: string, name: string) {
    await UserModel.collection.insertOne({
      _id: new mongoose.Types.ObjectId(id),
      phoneE164: `+1222${id.slice(-7)}`,
      displayName: name,
      onboardingCompleted: true,
      isAdultVerified: true,
      isPhotoVerified: true,
      communityRulesAcceptedAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  }

  async function createMatch(uA: string, uB: string) {
    const { match } = await matchesRepository.createOrGetMatchWithStatus(
      uA,
      uB,
      new Date(Date.now() + 86400_000)
    );
    return match;
  }

  it('refuses unsafe sync when duplicate active meetups exist, then installs & verifies all indexes from legacy matchId_1', async () => {
    const db = mongoose.connection.db!;
    // Seed legacy non-unique matchId_1 index & duplicate active meetups
    await db.collection('meetups').createIndex({ matchId: 1 }, { name: 'matchId_1' });
    const dupMatchId = new mongoose.Types.ObjectId().toString();
    await db.collection('meetups').insertMany([
      { matchId: dupMatchId, users: ['a', 'b'], status: 'PENDING_CONFIRMATION', venueId: 'v1', venueName: 'V1', lat: 12, lng: 77 },
      { matchId: dupMatchId, users: ['a', 'b'], status: 'PENDING_CONFIRMATION', venueId: 'v2', venueName: 'V2', lat: 12, lng: 77 },
    ]);

    await assert.rejects(
      () => syncAllPhase1Indexes({ runInterestMigration: false }),
      /DUPLICATE_ACTIVE_MEETUPS_DETECTED/
    );
    assert.equal(await db.collection('meetups').countDocuments({ matchId: dupMatchId }), 2, 'Must never delete records');

    // Clean synthetic dupes to verify production sync succeeds cleanly on legacy matchId_1 database
    await db.collection('meetups').deleteMany({ matchId: dupMatchId });

    const verify = await syncAllPhase1Indexes({ runInterestMigration: true });
    assert.equal(verify.meetupPartialUniqueIndexVerified, true);
    assert.equal(verify.pendingOperationKeyUniqueIndexVerified, true);

    const meetupIndexes = await MeetupModel.collection.indexes();
    const partialIdx = meetupIndexes.find((i) => i.name === 'uniq_active_meetup_per_match');
    assert.ok(partialIdx);
    assert.equal(partialIdx.unique, true);
    // Ordinary legacy matchId_1 MUST coexist without being dropped
    assert.ok(meetupIndexes.some((i) => i.name === 'matchId_1' && i.key?.matchId === 1), 'Legacy matchId_1 must coexist');

    const pendingIndexes = await PendingOperationModel.collection.indexes();
    assert.ok(pendingIndexes.some((i) => i.unique === true && i.key?.operationKey === 1));

    // Repeated sync is idempotent
    const verify2 = await syncAllPhase1Indexes({ runInterestMigration: true });
    assert.equal(verify2.meetupPartialUniqueIndexVerified, true);
    assert.equal(verify2.pendingOperationKeyUniqueIndexVerified, true);
  });

  it('preserves custom-collation and hidden matchId_1 indexes and preserves existing indexes on conflict error 86', async () => {
    const db = mongoose.connection.db!;
    const colName = 'meetups';

    // Replace matchId_1 with custom-collation variant in a clean temp test sequence
    await db.collection(colName).dropIndex('matchId_1');
    await db.collection(colName).createIndex(
      { matchId: 1 },
      { name: 'matchId_1', collation: { locale: 'en', strength: 2 } }
    );
    await syncAllPhase1Indexes({ runInterestMigration: false });
    await syncAllPhase1Indexes({ runInterestMigration: false });
    let idxs = await db.collection(colName).indexes();
    const collationIdx = idxs.find((i) => i.name === 'matchId_1');
    assert.ok(collationIdx, 'Custom-collation matchId_1 must be preserved');
    assert.equal((collationIdx.collation as any)?.locale, 'en');
    assert.equal((collationIdx.collation as any)?.strength, 2);

    // Replace matchId_1 with hidden:true variant
    await db.collection(colName).dropIndex('matchId_1');
    await db.collection(colName).createIndex({ matchId: 1 }, { name: 'matchId_1', hidden: true });
    await syncAllPhase1Indexes({ runInterestMigration: false });
    idxs = await db.collection(colName).indexes();
    const hiddenIdx = idxs.find((i) => i.name === 'matchId_1');
    assert.ok(hiddenIdx, 'Hidden matchId_1 must be preserved');
    assert.equal(hiddenIdx.hidden, true);

    // Simulate conflicting unrelated index occupying uniq_active_meetup_per_match -> fails safely without dropping matchId_1
    await db.collection(colName).dropIndex('uniq_active_meetup_per_match');
    await db.collection(colName).createIndex({ venueName: 1 }, { name: 'uniq_active_meetup_per_match' });
    await assert.rejects(() => syncAllPhase1Indexes({ runInterestMigration: false }));
    idxs = await db.collection(colName).indexes();
    assert.ok(idxs.some((i) => i.name === 'matchId_1' && i.hidden === true), 'matchId_1 must remain after failed sync');
    assert.ok(idxs.some((i) => i.name === 'uniq_active_meetup_per_match'), 'Conflicting index must not be auto-dropped');

    // Restore valid uniq_active_meetup_per_match for subsequent concurrency test
    await db.collection(colName).dropIndex('uniq_active_meetup_per_match');
    await syncAllPhase1Indexes({ runInterestMigration: false });
  });

  it('preserves unrelated custom, compound, unique, partial, sparse, and TTL indexes across Phase 1 collections', async () => {
    const db = mongoose.connection.db!;
    await db.collection('meetups').createIndex({ venueName: 1 }, { name: 'custom_venue_lookup' });
    await db.collection('meetups').createIndex({ venueId: 1, lat: 1 }, { name: 'custom_compound_venue' });
    await db.collection('meetups').createIndex({ customCode: 1 }, { name: 'custom_sparse_code', sparse: true });
    await db.collection('meetups').createIndex({ createdAt: 1 }, { name: 'custom_ttl_idx', expireAfterSeconds: 86400 * 365 });
    await db.collection('dateplans').createIndex({ activity: 1 }, { name: 'custom_dateplan_activity' });
    await db.collection('pendingoperations').createIndex({ matchId: 1, status: 1 }, { name: 'custom_pending_ops_lookup' });

    await syncAllPhase1Indexes({ runInterestMigration: false });
    // Second pass must also preserve every unrelated index
    await syncAllPhase1Indexes({ runInterestMigration: false });

    const meetupIndexes = await db.collection('meetups').indexes();
    assert.ok(meetupIndexes.some((i) => i.name === 'custom_venue_lookup' && i.key?.venueName === 1), 'custom_venue_lookup must be preserved');
    assert.ok(meetupIndexes.some((i) => i.name === 'custom_compound_venue' && i.key?.venueId === 1 && i.key?.lat === 1), 'custom_compound_venue must be preserved');
    assert.ok(meetupIndexes.some((i) => i.name === 'custom_sparse_code' && i.sparse === true), 'custom_sparse_code must be preserved');
    assert.ok(meetupIndexes.some((i) => i.name === 'custom_ttl_idx' && i.expireAfterSeconds === 86400 * 365), 'custom_ttl_idx must be preserved');

    const dpIndexes = await db.collection('dateplans').indexes();
    assert.ok(dpIndexes.some((i) => i.name === 'custom_dateplan_activity' && i.key?.activity === 1), 'custom_dateplan_activity must be preserved');

    const poIndexes = await db.collection('pendingoperations').indexes();
    assert.ok(poIndexes.some((i) => i.name === 'custom_pending_ops_lookup' && i.key?.matchId === 1 && i.key?.status === 1), 'custom_pending_ops_lookup must be preserved');
  });

  it('100 concurrent initial meetup trials (autoIndex=false DB) yield 0 duplicate meetups, 0 duplicate DatePlans, and 0 stale PENDING ops', async () => {
    const scenarios: Array<{
      name: string;
      make: (uA: string, uB: string, matchId: string) => Array<Promise<unknown>>;
    }> = [
      {
        name: 'A. Same actor, identical',
        make: (uA, _uB, matchId) => [
          meetupsService.confirm(uA, { matchId, venueId: 'v1', venueName: 'C1', lat: 12.9, lng: 77.6 }),
          meetupsService.confirm(uA, { matchId, venueId: 'v1', venueName: 'C1', lat: 12.9, lng: 77.6 }),
        ],
      },
      {
        name: 'B. Same actor, competing',
        make: (uA, _uB, matchId) => [
          meetupsService.confirm(uA, { matchId, venueId: 'v1', venueName: 'C1', lat: 12.9, lng: 77.6 }),
          meetupsService.confirm(uA, { matchId, venueId: 'v2', venueName: 'C2', lat: 12.95, lng: 77.65 }),
        ],
      },
      {
        name: 'C. Different actors, identical',
        make: (uA, uB, matchId) => [
          meetupsService.confirm(uA, { matchId, venueId: 'v1', venueName: 'C1', lat: 12.9, lng: 77.6 }),
          meetupsService.confirm(uB, { matchId, venueId: 'v1', venueName: 'C1', lat: 12.9, lng: 77.6 }),
        ],
      },
      {
        name: 'D. Different actors, competing',
        make: (uA, uB, matchId) => [
          meetupsService.confirm(uA, { matchId, venueId: 'v1', venueName: 'C1', lat: 12.9, lng: 77.6 }),
          meetupsService.confirm(uB, { matchId, venueId: 'v2', venueName: 'C2', lat: 12.95, lng: 77.65 }),
        ],
      },
    ];

    for (const s of scenarios) {
      for (let i = 0; i < 25; i += 1) {
        const uA = new mongoose.Types.ObjectId().toString();
        const uB = new mongoose.Types.ObjectId().toString();
        await Promise.all([seedUser(uA, `PA${i}`), seedUser(uB, `PB${i}`)]);
        const match = await createMatch(uA, uB);

        await Promise.allSettled(s.make(uA, uB, match.id));

        assert.equal(
          await MeetupModel.countDocuments({
            matchId: match.id,
            status: { $in: ['PENDING_CONFIRMATION', 'CONFIRMED', 'DATE_MODE_ACTIVE'] },
          }),
          1,
          `${s.name} #${i}: duplicate active meetup`
        );
        assert.equal(
          await DatePlanModel.countDocuments({ matchId: match.id }),
          1,
          `${s.name} #${i}: duplicate canonical DatePlan`
        );
        assert.equal(
          await PendingOperationModel.countDocuments({ matchId: match.id, status: 'PENDING' }),
          0,
          `${s.name} #${i}: stale PENDING operation remained`
        );
      }
    }
  });
});
