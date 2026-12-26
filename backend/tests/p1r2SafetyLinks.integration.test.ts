import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { cache } from '../src/config/cache.js';
import { matchesRepository } from '../src/modules/matches/matches.repository.js';
import { getShareDateCacheKey, safetyService } from '../src/modules/safety/safety.service.js';
import { SharedDateLinkModel } from '../src/modules/safety/sharedDateLink.model.js';
import { sosService } from '../src/modules/sos/sos.service.js';
import { SosEventModel } from '../src/modules/sos/sosEvent.model.js';
import { userRepository } from '../src/modules/users/user.repository.js';
import { migrateHistoricalSosEvents } from '../src/scripts/migrateR1Collections.js';

let mongoServer: MongoMemoryServer;

describe('P1-R2 (1.14) — Durable Safety-Link Expiration & Revocation (Real MongoDB)', () => {
  before(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
  });

  after(async () => {
    await mongoose.disconnect();
    await mongoServer.stop();
  });

  it('survives cache eviction, enforces 410 on revocation and exact expiry, and rejects unauthorized revocation', async () => {
    const owner = await userRepository.create({ email: `sl-owner-${Date.now()}@test.com`, displayName: 'Owner' });
    const peer = await userRepository.create({ email: `sl-peer-${Date.now()}@test.com`, displayName: 'Peer' });
    const intruder = await userRepository.create({ email: `sl-int-${Date.now()}@test.com`, displayName: 'Intruder' });
    const match = await matchesRepository.createOrGetMatch(owner.id, peer.id);

    // 1. Create valid share-date link with confirmed trusted contact
    const tc = await safetyService.addTrustedContact(owner.id, {
      name: 'Owner Contact',
      phone: '+14155550191',
      relation: 'Friend',
    });
    await safetyService.confirmTrustedContact(tc.consentToken!);
    const shared = await safetyService.shareDatePlan(owner.id, {
      matchId: match.id,
      spotName: 'Third Wave Coffee',
      scheduledTime: new Date(Date.now() + (92 * 3600 + 0 * 60) * 1000).toISOString(),
      recipientContactIds: [tc.contact.id],
    });
    assert.ok(shared.shareId);

    // 2. Read successfully
    const read1 = await safetyService.getShareDatePlan(shared.shareId);
    assert.equal(read1.spotName, 'Third Wave Coffee');

    // 3. Evict cache entry (Defect 5 repro) -> MUST remain valid via durable MongoDB
    await cache.del(getShareDateCacheKey(shared.shareId));
    const readAfterEviction = await safetyService.getShareDatePlan(shared.shareId);
    assert.equal(readAfterEviction.shareId, shared.shareId);

    // 4. Unauthorized revocation rejected
    await assert.rejects(
      () => safetyService.revokeShareDatePlan(intruder.id, shared.shareId),
      (e: any) => e?.code === 'FORBIDDEN'
    );

    // 5. Authorized revocation -> immediate 410 Gone, even if stale cache existed
    await cache.set(getShareDateCacheKey(shared.shareId), { ...read1, revokedAt: null }, 60);
    const rev = await safetyService.revokeShareDatePlan(owner.id, shared.shareId);
    assert.equal(rev.revoked, true);
    await assert.rejects(
      () => safetyService.getShareDatePlan(shared.shareId),
      (e: any) => e?.statusCode === 410 && e?.code === 'SHARE_DATE_REVOKED'
    );

    // Repeated revocation is safe/idempotent
    const rev2 = await safetyService.revokeShareDatePlan(owner.id, shared.shareId);
    assert.equal(rev2.revoked, true);

    // 6. Unknown link -> 404
    await assert.rejects(
      () => safetyService.getShareDatePlan('nonexistent-share-id'),
      (e: any) => e?.statusCode === 404 && e?.code === 'SHARE_DATE_NOT_FOUND'
    );

    // 7. Expired link -> 410 Gone
    const expLink = await safetyService.shareDatePlan(owner.id, {
      matchId: match.id,
      spotName: 'Expired Spot',
      scheduledTime: new Date(Date.now() + (91 * 3600 + 0 * 60) * 1000).toISOString(),
      recipientContactIds: [tc.contact.id],
    });
    await SharedDateLinkModel.updateOne(
      { shareId: expLink.shareId },
      { $set: { expiresAt: new Date(Date.now() - 1000) } }
    );
    await assert.rejects(
      () => safetyService.getShareDatePlan(expLink.shareId),
      (e: any) => e?.statusCode === 410 && e?.code === 'SHARE_DATE_EXPIRED'
    );

    // 8. SOS tracking link lifecycle: active 200 -> cancelled 410 -> expired 410 -> unknown 404
    const sos = await sosService.trigger(owner.id, { lat: 12.9716, lng: 77.5946 });
    const sosActive = await sosService.renderLiveTrackingHtml(sos.sosEvent.trackingToken);
    assert.equal(sosActive.statusCode, 200);

    await sosService.cancel(owner.id, { sosId: sos.sosEvent.id });
    const sosCancelled = await sosService.renderLiveTrackingHtml(sos.sosEvent.trackingToken);
    assert.equal(sosCancelled.statusCode, 410);

    const sos2 = await sosService.trigger(owner.id, { lat: 12.9716, lng: 77.5946 });
    await SosEventModel.updateOne(
      { _id: sos2.sosEvent.id },
      { $set: { expiresAt: new Date(Date.now() - 1000) } }
    );
    const sosExpired = await sosService.renderLiveTrackingHtml(sos2.sosEvent.trackingToken);
    assert.equal(sosExpired.statusCode, 410);

    const sosUnknown = await sosService.renderLiveTrackingHtml('unknown-token-123');
    assert.equal(sosUnknown.statusCode, 404);
  });

  it('fails closed (410 Gone, zero coordinates) on 8-day-old historical SOS records missing expiresAt and backfills idempotently', async () => {
    const db = mongoose.connection.db!;
    await db.collection('sosevents').deleteMany({});

    const eightDaysAgo = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
    const now = new Date();

    await db.collection('sosevents').insertMany([
      // Exact Fix 5 repro: 8-day-old ACTIVE historical SOS missing expiresAt with coordinates
      {
        userId: new mongoose.Types.ObjectId().toString(),
        trackingToken: 'hist-8d-token',
        status: 'ACTIVE',
        latestLat: 12.971611,
        latestLng: 77.594622,
        createdAt: eightDaysAgo,
        updatedAt: eightDaysAgo,
      },
      // Recent compatible historical ACTIVE record missing expiresAt (within 24h)
      {
        userId: new mongoose.Types.ObjectId().toString(),
        trackingToken: 'hist-1h-token',
        status: 'ACTIVE',
        latestLat: 12.98,
        latestLng: 77.60,
        createdAt: oneHourAgo,
        updatedAt: oneHourAgo,
      },
      // Historical ACTIVE record missing BOTH expiresAt and createdAt -> fail closed
      {
        userId: new mongoose.Types.ObjectId().toString(),
        trackingToken: 'hist-nocreated-token',
        status: 'ACTIVE',
        latestLat: 12.99,
        latestLng: 77.61,
      },
    ]);

    // Before migration, read-boundary check ALREADY enforces 410 Gone on 8-day-old and no-createdAt links!
    const oldHtml = await sosService.renderLiveTrackingHtml('hist-8d-token');
    assert.equal(oldHtml.statusCode, 410);
    assert.equal(oldHtml.html.includes('12.971611'), false);
    assert.equal(oldHtml.html.includes('77.594622'), false);

    const noCreatedHtml = await sosService.renderLiveTrackingHtml('hist-nocreated-token');
    assert.equal(noCreatedHtml.statusCode, 410);
    assert.equal(noCreatedHtml.html.includes('12.99'), false);

    // Recent 1h-old record without expiresAt remains valid (within 24h window)
    const recentHtml = await sosService.renderLiveTrackingHtml('hist-1h-token');
    assert.equal(recentHtml.statusCode, 200);

    // Dry run causes zero mutations
    const dry = await migrateHistoricalSosEvents({ dryRun: true, now });
    assert.equal(dry.scanned, 3);
    assert.equal(dry.missingExpiresAt, 3);
    assert.equal(dry.derivedFromCreatedAt, 2);
    assert.equal(dry.expiredWithoutCreatedAt, 1);
    assert.equal(dry.modified, 0);

    // First real migration backfills expiresAt deterministically
    const first = await migrateHistoricalSosEvents({ dryRun: false, now });
    assert.equal(first.wouldModify, 3);
    assert.equal(first.modified, 3);

    // 8-day-old record STILL returns 410 Gone with zero coordinates
    const oldAfterMig = await sosService.renderLiveTrackingHtml('hist-8d-token');
    assert.equal(oldAfterMig.statusCode, 410);
    assert.equal(oldAfterMig.html.includes('12.971611'), false);

    // Second migration is idempotent
    const second = await migrateHistoricalSosEvents({ dryRun: false, now });
    assert.equal(second.wouldModify, 0);
    assert.equal(second.modified, 0);
  });
});
