import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { datePlanRepository } from '../src/modules/dates/datePlan.repository.js';
import { datesService } from '../src/modules/dates/dates.service.js';
import { matchesRepository } from '../src/modules/matches/matches.repository.js';
import {
  meetupsService,
  resetPlaceValidatorForTests,
  resetPlacesServiceForTests,
  setPlaceValidatorForTests,
  setPlacesServiceForTests,
} from '../src/modules/meetups/meetups.service.js';
import { radarRepository } from '../src/modules/radar/radar.repository.js';
import { VerificationRecordModel } from '../src/modules/kyc/verificationRecord.model.js';
import { DatePlanModel } from '../src/modules/dates/datePlan.model.js';

let mongoServer: MongoMemoryServer;

describe('P1-R3 (1.12 & 1.15) — Versioned Date Planning, Real Venues, & Canonical Sync', () => {
  before(() => {
    resetPlacesServiceForTests();
    setPlaceValidatorForTests(async (placeId: string) => ({
      placeId,
      name: `Verified ${placeId}`,
      address: '123 Test St',
      lat: 12.9716,
      lng: 77.5946,
      provider: 'google_places',
      businessStatus: 'OPERATIONAL',
    }));
  });

  after(() => {
    resetPlacesServiceForTests();
    resetPlaceValidatorForTests();
  });

  it('rejects missing/stale/future approval versions, invalidates old approvals on venue change, and activates Date Mode only explicitly', async () => {
    const a = `dp-A-${Date.now()}`;
    const b = `dp-B-${Date.now()}`;
    const match = await matchesRepository.createOrGetMatch(a, b);

    // 1. Initial proposal -> PENDING_CONFIRMATION, version 1
    const v1 = await meetupsService.confirm(a, {
      matchId: match.id,
      venueId: 'v-1',
      venueName: 'First Cafe',
      lat: 12.97,
      lng: 77.59,
    });
    assert.equal(v1.status, 'PENDING_CONFIRMATION');
    assert.equal(v1.version, 1);

    // 2. Missing version on response to existing proposal -> VERSION_REQUIRED
    await assert.rejects(
      () =>
        meetupsService.confirm(b, {
          matchId: match.id,
          venueId: 'v-1',
          venueName: 'First Cafe',
          lat: 12.97,
          lng: 77.59,
        }),
      (e: any) => e?.code === 'VERSION_REQUIRED'
    );

    // 3. Stale or future version -> STALE_APPROVAL
    await assert.rejects(
      () =>
        meetupsService.confirm(b, {
          matchId: match.id,
          venueId: 'v-1',
          venueName: 'First Cafe',
          lat: 12.97,
          lng: 77.59,
          version: 99,
        }),
      (e: any) => e?.code === 'STALE_APPROVAL'
    );

    // 4. Venue revision bumps version to 2 and invalidates A's v1 approval
    const v2 = await meetupsService.confirm(b, {
      matchId: match.id,
      venueId: 'v-2',
      venueName: 'Second Cafe',
      lat: 12.98,
      lng: 77.60,
      version: 1,
    });
    assert.equal(v2.status, 'PENDING_CONFIRMATION');
    assert.equal(v2.version, 2);

    // A attempting to approve v1 is rejected
    await assert.rejects(
      () =>
        meetupsService.confirm(a, {
          matchId: match.id,
          venueId: 'v-1',
          venueName: 'First Cafe',
          lat: 12.97,
          lng: 77.59,
          version: 1,
        }),
      (e: any) => e?.code === 'STALE_APPROVAL'
    );

    // Pending plan cannot start Date Mode
    await assert.rejects(
      () => meetupsService.startDateMode(v2.id, a),
      (e: any) => e?.code === 'DATE_NOT_CONFIRMED'
    );

    // A approves latest v2 -> CONFIRMED (does NOT auto-start Date Mode!)
    const confirmed = await meetupsService.confirm(a, {
      matchId: match.id,
      venueId: 'v-2',
      venueName: 'Second Cafe',
      lat: 12.98,
      lng: 77.60,
      version: 2,
    });
    assert.equal(confirmed.status, 'CONFIRMED');
    assert.equal(confirmed.version, 2);

    // Explicit Date Mode activation -> DATE_MODE_ACTIVE; repeated start is idempotent
    const started = await meetupsService.startDateMode(confirmed.id, a);
    assert.equal(started.status, 'DATE_MODE_ACTIVE');
    const startedAgain = await meetupsService.startDateMode(confirmed.id, b);
    assert.equal(startedAgain.status, 'DATE_MODE_ACTIVE');
    assert.equal(startedAgain.id, started.id);
  });

  it('never fabricates venues when API key is missing or provider fails/returns empty', async () => {
    const a = `ven-A-${Date.now()}`;
    const b = `ven-B-${Date.now()}`;
    const match = await matchesRepository.createOrGetMatch(a, b);
    await radarRepository.upsertLocation({
      userId: a,
      fuzzedLat: 12.97,
      fuzzedLng: 77.59,
      exactLat: 12.97,
      exactLng: 77.59,
      geohash: 'tdr1y',
      updatedAt: new Date(),
    });

    // Missing GOOGLE_PLACES_API_KEY in default test env -> VENUES_UNAVAILABLE (never 4 fabricated venues)
    resetPlacesServiceForTests();
    await assert.rejects(
      () => meetupsService.suggest(a, match.id),
      (e: any) => e?.code === 'VENUES_UNAVAILABLE'
    );

    // Empty provider results -> returns [] cleanly
    setPlacesServiceForTests({
      async findPublicMidpointVenues() {
        return [];
      },
    });
    const emptyRes = await meetupsService.suggest(a, match.id);
    assert.deepEqual(emptyRes.venues, []);
    resetPlacesServiceForTests();
  });

  it('synchronizes canonical DatePlan on RESCHEDULE (version bump & stale approval reset)', async () => {
    const a = `resch-A-${Date.now()}`;
    const b = `resch-B-${Date.now()}`;
    const match = await matchesRepository.createOrGetMatch(a, b);

    const invite = await datesService.createInvite(a, {
      matchId: match.id,
      placeId: 'gp-original-spot',
      spotName: 'Original Spot',
      spotCategory: 'Cafe',
      distanceKm: 1.0,
      scheduledTime: new Date(Date.now() + 48 * 3600_000).toISOString(),
    });

    const planBefore = await datePlanRepository.findByLegacySource('dateinvites', invite.id);
    assert.ok(planBefore);
    assert.equal(planBefore.version, 1);

    const nextTime = new Date(Date.now() + 72 * 3600_000).toISOString();
    await datesService.respondToInvite(b, invite.id, {
      action: 'RESCHEDULE',
      version: 1,
      scheduledTime: nextTime,
    });

    const planAfter = await datePlanRepository.findById(planBefore.id);
    assert.ok(planAfter);
    assert.equal(planAfter.status, 'COUNTERED');
    assert.equal(planAfter.version, 2);
    assert.equal(planAfter.scheduledFor.toISOString(), nextTime);
    assert.equal(planAfter.approvals[a], undefined);
    assert.equal(planAfter.approvals[b]?.version, 2);
  });

  describe('MongoDB Canonical Index Cleanliness', () => {
    before(async () => {
      mongoServer = await MongoMemoryServer.create();
      await mongoose.connect(mongoServer.getUri());
    });

    after(async () => {
      await mongoose.disconnect();
      await mongoServer.stop();
    });

    it('syncs VerificationRecord and DatePlan indexes cleanly with sparse unique legacySourceId', async () => {
      await VerificationRecordModel.syncIndexes();
      await DatePlanModel.syncIndexes();
      const verIndexes = await VerificationRecordModel.collection.indexes();
      const planIndexes = await DatePlanModel.collection.indexes();
      assert.ok(verIndexes.some((idx) => idx.key?.legacySourceId === 1 && idx.unique && idx.sparse));
      assert.ok(planIndexes.some((idx) => idx.key?.legacySourceId === 1 && idx.unique && idx.sparse));
    });
  });
});
