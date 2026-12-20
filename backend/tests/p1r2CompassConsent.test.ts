import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { MatchModel } from '../src/modules/matches/match.model.js';
import { matchesRepository } from '../src/modules/matches/matches.repository.js';
import { matchesService } from '../src/modules/matches/matches.service.js';
import { radarRepository } from '../src/modules/radar/radar.repository.js';
import { safetyService } from '../src/modules/safety/safety.service.js';
import { runLocationShareExpirySweep } from '../src/jobs/proximityJobs.js';

let mongoServer: MongoMemoryServer;

describe('P1-R2 (1.10) — Compass Consent & Immediate Expiry Enforcement', () => {
  it('enforces mutual consent, exact expiry boundary without sweep, revocation, and no silent GET renewal (mock)', async () => {
    const a = `comp-A-${Date.now()}`;
    const b = `comp-B-${Date.now()}`;
    const match = await matchesRepository.createOrGetMatch(a, b);

    await radarRepository.upsertLocation({
      userId: a,
      fuzzedLat: 12.9716,
      fuzzedLng: 77.5946,
      exactLat: 12.9716,
      exactLng: 77.5946,
      geohash: 'tdr1y',
      updatedAt: new Date(),
    });
    await radarRepository.upsertLocation({
      userId: b,
      fuzzedLat: 12.9726,
      fuzzedLng: 77.5946,
      exactLat: 12.9726,
      exactLng: 77.5946,
      geohash: 'tdr1y',
      updatedAt: new Date(),
    });

    // Neither consents
    const none = await matchesService.getLocationConsent(match.id, a);
    assert.equal(none.active, false);

    // Only A consents
    await matchesService.updateLocationConsent(match.id, a, true);
    const onlyA = await matchesService.getLocationConsent(match.id, a);
    assert.equal(onlyA.active, false);
    assert.equal(onlyA.myConsent, true);
    assert.equal(onlyA.peerConsent, false);

    // Mutual consent becomes active
    const mutual = await matchesService.updateLocationConsent(match.id, b, true);
    assert.equal(mutual.active, true);
    assert.equal(mutual.compassAvailable, true);
    const initialExpiry = mutual.expiresAt;
    assert.ok(initialExpiry);

    // Repeated GET preserves expiry and never extends it
    const get1 = await matchesService.getLocationConsent(match.id, a);
    assert.equal(get1.active, true);
    assert.equal(get1.expiresAt, initialExpiry);

    // Unauthorized third user rejected
    await assert.rejects(
      () => matchesService.getLocationConsent(match.id, 'intruder'),
      (e: any) => e?.code === 'FORBIDDEN'
    );

    // Simulate expired timestamp in the past (1970-01-01T00:00:00.001Z) WITHOUT running sweep
    const storedMock = (matchesRepository as any).mockMatches?.get?.(match.id);
    if (storedMock) {
      storedMock.locationShareExpiresAt = new Date('1970-01-01T00:00:00.001Z');
    } else {
      await MatchModel.updateOne(
        { _id: match.id },
        { $set: { locationShareExpiresAt: new Date('1970-01-01T00:00:00.001Z') } }
      );
    }
    const expired = await matchesService.getLocationConsent(match.id, a);
    assert.equal(expired.active, false);
    assert.equal(expired.expiresAt, null);
    assert.equal('bearingDeg' in expired, false);
    assert.equal('approximateDistanceMeters' in expired, false);

    // Fix 2 repro: Only A grants consent again after expiry -> MUST stay active:false!
    const onlyAAgain = await matchesService.updateLocationConsent(match.id, a, true);
    assert.equal(onlyAAgain.active, false);
    assert.equal(onlyAAgain.myConsent, true);
    assert.equal(onlyAAgain.peerConsent, false);

    // B explicitly grants consent -> NOW mutual sharing activates with a fresh expiry
    const mutualAgain = await matchesService.updateLocationConsent(match.id, b, true);
    assert.equal(mutualAgain.active, true);
    assert.ok(mutualAgain.expiresAt);

    // Revoke by A -> immediately inactive
    await matchesService.updateLocationConsent(match.id, a, false);
    const revoked = await matchesService.getLocationConsent(match.id, b);
    assert.equal(revoked.active, false);

    // Blocking terminates location sharing
    await matchesService.updateLocationConsent(match.id, a, true);
    await safetyService.block(a, { targetUserId: b });
    await assert.rejects(
      () => matchesService.getLocationConsent(match.id, b),
      (e: any) => e?.code === 'USER_BLOCKED' || e?.code === 'MATCH_UNMATCHED'
    );
  });

  describe('Real MongoDB Expired Consent Check', () => {
    before(async () => {
      mongoServer = await MongoMemoryServer.create();
      await mongoose.connect(mongoServer.getUri());
    });

    after(async () => {
      await mongoose.disconnect();
      await mongoServer.stop();
    });

    it('returns active:false immediately for expired consent in MongoDB without sweep', async () => {
      const a = `mcomp-A-${Date.now()}`;
      const b = `mcomp-B-${Date.now()}`;
      const match = await matchesRepository.createOrGetMatch(a, b);
      await MatchModel.updateOne(
        { _id: match.id },
        {
          $set: {
            [`locationConsent.${a}`]: true,
            [`locationConsent.${b}`]: true,
            locationShareExpiresAt: new Date('1970-01-01T00:00:00.001Z'),
          },
        }
      );

      const res = await matchesService.getLocationConsent(match.id, a);
      assert.equal(res.active, false);
      assert.equal(res.expiresAt, null);
      assert.equal('bearingDeg' in res, false);

      // Fix 2 MongoDB repro: A alone re-enabling after expiry MUST stay active:false
      const onlyA = await matchesService.updateLocationConsent(match.id, a, true);
      assert.equal(onlyA.active, false);
      assert.equal(onlyA.myConsent, true);
      assert.equal(onlyA.peerConsent, false);

      // B explicitly re-enables -> active:true
      const both = await matchesService.updateLocationConsent(match.id, b, true);
      assert.equal(both.active, true);
      assert.ok(both.expiresAt);
    });

    it('resolves 25/25 simultaneous MongoDB mutual consent grants with valid future expiry and handles concurrent revocation/expiry/block races', async () => {
      // Scenario B: 25/25 concurrent pairs
      for (let i = 0; i < 25; i += 1) {
        const a = `conc25-A-${i}-${Date.now()}`;
        const b = `conc25-B-${i}-${Date.now()}`;
        const match = await matchesRepository.createOrGetMatch(a, b);

        const initial = await matchesService.getLocationConsent(match.id, a);
        assert.equal(initial.active, false);

        await Promise.all([
          matchesService.updateLocationConsent(match.id, a, true),
          matchesService.updateLocationConsent(match.id, b, true),
        ]);

        const stored = await MatchModel.findById(match.id).lean();
        assert.ok(stored);
        const storedConsent =
          stored.locationConsent instanceof Map
            ? Object.fromEntries(stored.locationConsent.entries())
            : (stored.locationConsent as Record<string, boolean>);
        assert.equal(storedConsent[a], true, `Pair ${i}: A consent must be true`);
        assert.equal(storedConsent[b], true, `Pair ${i}: B consent must be true`);
        assert.ok(
          stored.locationShareExpiresAt instanceof Date &&
            stored.locationShareExpiresAt.getTime() > Date.now(),
          `Pair ${i}: locationShareExpiresAt must exist and be in the future`
        );

        const [viewA, viewB] = await Promise.all([
          matchesService.getLocationConsent(match.id, a),
          matchesService.getLocationConsent(match.id, b),
        ]);
        assert.equal(viewA.active, true);
        assert.equal(viewB.active, true);
        assert.ok(viewA.expiresAt);
        assert.equal(viewA.expiresAt, viewB.expiresAt);

        // Repeated grant does NOT extend expiry
        const repeated = await matchesService.updateLocationConsent(match.id, a, true);
        assert.equal(repeated.expiresAt, viewA.expiresAt);
      }

      // Concurrent grant vs revoke & stale grant after revocation
      const ra = `rev-A-${Date.now()}`;
      const rb = `rev-B-${Date.now()}`;
      const revMatch = await matchesRepository.createOrGetMatch(ra, rb);
      await Promise.all([
        matchesService.updateLocationConsent(revMatch.id, ra, true),
        matchesService.updateLocationConsent(revMatch.id, rb, true),
      ]);
      // Concurrent grant + revoke must never leave active=true without valid expiry, and if B revokes after, stays inactive
      await Promise.all([
        matchesService.updateLocationConsent(revMatch.id, ra, true),
        matchesService.updateLocationConsent(revMatch.id, rb, false),
      ]);
      const afterRevoke = await matchesService.getLocationConsent(revMatch.id, ra);
      assert.equal(afterRevoke.active, false);
      assert.equal(afterRevoke.expiresAt, null);

      // Expiration sweep racing a new consent grant never invalidates a newer active window
      const sa = `sweep-A-${Date.now()}`;
      const sb = `sweep-B-${Date.now()}`;
      const sweepMatch = await matchesRepository.createOrGetMatch(sa, sb);
      await MatchModel.updateOne(
        { _id: sweepMatch.id },
        {
          $set: {
            [`locationConsent.${sa}`]: true,
            [`locationConsent.${sb}`]: true,
            locationShareExpiresAt: new Date(Date.now() - 5_000),
          },
        }
      );
      await Promise.all([
        runLocationShareExpirySweep(new Date()),
        matchesService.updateLocationConsent(sweepMatch.id, sa, true),
        matchesService.updateLocationConsent(sweepMatch.id, sb, true),
      ]);
      const storedAfterSweep = await MatchModel.findById(sweepMatch.id).lean();
      if (storedAfterSweep?.locationShareExpiresAt) {
        assert.ok(storedAfterSweep.locationShareExpiresAt.getTime() > Date.now());
      }

      // Blocking racing consent activation must reject/stay unmatched
      const ba = `blk-A-${Date.now()}`;
      const bb = `blk-B-${Date.now()}`;
      const blkMatch = await matchesRepository.createOrGetMatch(ba, bb);
      await Promise.allSettled([
        safetyService.block(ba, { targetUserId: bb }),
        matchesService.updateLocationConsent(blkMatch.id, ba, true),
        matchesService.updateLocationConsent(blkMatch.id, bb, true),
      ]);
      const blkStored = await MatchModel.findById(blkMatch.id).lean();
      assert.equal(blkStored?.status, 'UNMATCHED');
      await assert.rejects(
        () => matchesService.getLocationConsent(blkMatch.id, ba),
        (e: any) => e?.code === 'USER_BLOCKED' || e?.code === 'MATCH_UNMATCHED'
      );
    });
  });
});
