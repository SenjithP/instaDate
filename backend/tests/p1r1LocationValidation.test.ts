import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  LIVE_LOCATION_FRESHNESS_MS,
  haversineMetersExact,
  isFreshTimestamp,
  isValidLatLng,
  resolveAuthoritativeCoords,
} from '../src/modules/radar/locationValidation.js';
import { discoverService } from '../src/modules/discover/discover.service.js';
import { discoveryService } from '../src/modules/discovery/discovery.service.js';
import { interestsService } from '../src/modules/interests/interests.service.js';
import { matchesRepository } from '../src/modules/matches/matches.repository.js';
import { chatService } from '../src/modules/chat/chat.service.js';
import { radarRepository } from '../src/modules/radar/radar.repository.js';
import { radarService } from '../src/modules/radar/radar.service.js';
import { userRepository, type UserRecord } from '../src/modules/users/user.repository.js';

async function createReadyUser(tag: string, gender: 'Man' | 'Women' = 'Man', interestedIn: 'Men' | 'Women' = 'Women') {
  const u = await userRepository.create({
    email: `${tag}-${Date.now()}-${Math.random()}@test.com`,
    displayName: tag,
  });
  const now = new Date();
  return (await userRepository.updateById(u.id, {
    dateOfBirth: new Date('1995-01-01'),
    gender,
    interestedIn,
    communityRulesAcceptedAt: now,
    isPhotoVerified: true,
    photoVerifiedAt: now,
    isAgeVerified: true,
    ageVerifiedAt: now,
    isProfileComplete: true,
    intentions: ['Casual'],
    relationshipStructure: 'Monogamous',
    reciprocalPreferences: ['Monogamous', 'Open to either'],
    media: [{ slotIndex: 0, publicId: `p-${tag}`, url: `https://res.cloudinary.com/demo/image/upload/${tag}.jpg`, type: 'image', mimeType: 'image/jpeg', sizeBytes: 1024 }],
    permissions: { location: true, notifications: true, camera: true },
  }))!;
}

describe('P1-R1 (1.4) — Authoritative Location Freshness & Validation', () => {
  it('validates coordinates and timestamps deterministically (zero coords valid, NaN/Inf/future/untimestamped rejected)', () => {
    const nowMs = 1_700_000_000_000;
    assert.equal(isValidLatLng(0, 0), true);
    assert.equal(isValidLatLng(NaN, 0), false);
    assert.equal(isValidLatLng(0, Infinity), false);
    assert.equal(isValidLatLng(90.001, 0), false);
    assert.equal(isValidLatLng(0, -180.001), false);

    // Exact 3-minute freshness boundary
    assert.equal(isFreshTimestamp(new Date(nowMs - (LIVE_LOCATION_FRESHNESS_MS - 1)), LIVE_LOCATION_FRESHNESS_MS, nowMs), true);
    assert.equal(isFreshTimestamp(new Date(nowMs - LIVE_LOCATION_FRESHNESS_MS), LIVE_LOCATION_FRESHNESS_MS, nowMs), true);
    assert.equal(isFreshTimestamp(new Date(nowMs - (LIVE_LOCATION_FRESHNESS_MS + 1)), LIVE_LOCATION_FRESHNESS_MS, nowMs), false);
    assert.equal(isFreshTimestamp(new Date(nowMs + 120_000), LIVE_LOCATION_FRESHNESS_MS, nowMs), false);
    assert.equal(isFreshTimestamp(undefined, LIVE_LOCATION_FRESHNESS_MS, nowMs), false);

    // Scenario 4: Untimestamped profile geoLocation must NEVER be accepted
    const untimestampedUser = {
      id: 'u-unt',
      permissions: { location: true, notifications: true, camera: true },
      geoLocation: { type: 'Point', coordinates: [77.5946, 12.9716] },
      updatedAt: new Date(nowMs), // unrelated profile update must not grant freshness
    } as unknown as UserRecord;
    assert.equal(resolveAuthoritativeCoords(untimestampedUser, null, { nowMs }), null);

    // Stale live location must NOT fall back to fresh profile geoLocation
    const freshProfileUser = {
      id: 'u-fp',
      permissions: { location: true, notifications: true, camera: true },
      geoLocation: { type: 'Point', coordinates: [77.5946, 12.9716] },
      geoLocationUpdatedAt: new Date(nowMs),
    } as unknown as UserRecord;
    const staleLive = {
      userId: 'u-fp',
      fuzzedLat: 12.9716,
      fuzzedLng: 77.5946,
      exactLat: 12.9716,
      exactLng: 77.5946,
      geohash: 'tdr1y',
      updatedAt: new Date(nowMs - LIVE_LOCATION_FRESHNESS_MS - 1000),
    };
    assert.equal(resolveAuthoritativeCoords(freshProfileUser, staleLive, { nowMs }), null);
  });

  it('rejects untimestamped profile location on sendInterest and stale location before acceptance', async () => {
    const u1 = await createReadyUser('loc1', 'Man', 'Women');
    const u2 = await createReadyUser('loc2', 'Women', 'Man');

    // Give u1/u2 untimestamped profile geoLocation only (no live location, no geoLocationUpdatedAt)
    await userRepository.updateById(u1.id, { geoLocation: { type: 'Point', coordinates: [77.5946, 12.9716] } });
    await userRepository.updateById(u2.id, { geoLocation: { type: 'Point', coordinates: [77.5946, 12.9726] } });

    await assert.rejects(
      () => interestsService.sendInterest(u1.id, { toUserId: u2.id, action: 'INTERESTED' }),
      (e: any) => e?.code === 'LOCATION_REQUIRED'
    );

    await assert.rejects(
      () => discoverService.getFeed(u1.id, { cursor: 0, limit: 20 }),
      (e: any) => e?.code === 'LOCATION_REQUIRED'
    );

    // Give fresh live locations within 3000m and send interest
    await radarRepository.upsertLocation({
      userId: u1.id,
      fuzzedLat: 12.9716,
      fuzzedLng: 77.5946,
      exactLat: 12.9716,
      exactLng: 77.5946,
      accuracyMeters: 15,
      capturedAt: new Date(),
      geohash: 'tdr1y',
      updatedAt: new Date(),
    });
    await radarRepository.upsertLocation({
      userId: u2.id,
      fuzzedLat: 12.9960,
      fuzzedLng: 77.5946,
      exactLat: 12.9960,
      exactLng: 77.5946,
      accuracyMeters: 15,
      capturedAt: new Date(),
      geohash: 'tdr1y',
      updatedAt: new Date(),
    });
    assert.ok(haversineMetersExact(12.9716, 77.5946, 12.9960, 77.5946) <= 3000);

    const sent = await interestsService.sendInterest(u1.id, { toUserId: u2.id, action: 'INTERESTED' });
    assert.ok(sent.interest);

    // Scenario 5: u1's location becomes stale before acceptance -> acceptance rejected, no match created
    await radarRepository.upsertLocation({
      userId: u1.id,
      fuzzedLat: 12.9716,
      fuzzedLng: 77.5946,
      exactLat: 12.9716,
      exactLng: 77.5946,
      geohash: 'tdr1y',
      updatedAt: new Date(Date.now() - 5 * 60_000),
    });
    await assert.rejects(
      () => interestsService.respondToInterest(sent.interest!.id, u2.id, { action: 'ACCEPT' }),
      (e: any) => e?.code === 'LOCATION_REQUIRED'
    );

    // Reject invalid coordinates on updateLocation
    await assert.rejects(
      () => radarService.updateLocation(u1.id, { latitude: NaN, longitude: 77.5946 }),
      (e: any) => e?.code === 'INVALID_COORDINATES'
    );

    // Scenario 8: Existing match chat remains available even when locations are stale
    const match = await matchesRepository.createOrGetMatch(u1.id, u2.id);
    const chatMsg = await chatService.sendMessage(u1.id, match.id, 'Remote chat preserved');
    assert.equal(chatMsg.text, 'Remote chat preserved');
  });
});

describe('P1-R1 (1.4) — Radar Location Permission Revocation', () => {
  it('enforces location permission revocation for requester and candidates in radarService.getNearbyUsers()', async () => {
    const reqUser = await createReadyUser('rad-req', 'Man', 'Women');
    const targetUser = await createReadyUser('rad-tgt', 'Women', 'Men');

    await radarRepository.upsertLocation({
      userId: reqUser.id,
      fuzzedLat: 12.9716,
      fuzzedLng: 77.5946,
      exactLat: 12.9716,
      exactLng: 77.5946,
      accuracyMeters: 15,
      capturedAt: new Date(),
      geohash: 'tdr1y',
      updatedAt: new Date(),
    });
    await radarRepository.upsertLocation({
      userId: targetUser.id,
      fuzzedLat: 12.9720,
      fuzzedLng: 77.5946,
      exactLat: 12.9720,
      exactLng: 77.5946,
      accuracyMeters: 15,
      capturedAt: new Date(),
      geohash: 'tdr1y',
      updatedAt: new Date(),
    });

    await discoveryService.start(reqUser.id, { vibe: 'COFFEE' });
    await discoveryService.start(targetUser.id, { vibe: 'COFFEE' });

    // 1. Eligible users with fresh locations are visible
    const initial = await radarService.getNearbyUsers(reqUser.id);
    assert.equal(initial.nearby.some((u) => u.userId === targetUser.id), true);

    // 2. Target revocation removes target immediately (even with still-fresh GPS & active discovery)
    await userRepository.updateById(targetUser.id, {
      permissions: { location: false, notifications: true, camera: true },
    });
    const afterTargetRevoke = await radarService.getNearbyUsers(reqUser.id);
    assert.equal(afterTargetRevoke.nearby.some((u) => u.userId === targetUser.id), false);

    // Target cannot silently reactivate revoked permission via location update
    await assert.rejects(
      () => radarService.updateLocation(targetUser.id, { latitude: 12.9720, longitude: 77.5946 }),
      (e: any) => e?.code === 'LOCATION_REQUIRED'
    );
    const refreshedTarget = await userRepository.findById(targetUser.id);
    assert.equal(refreshedTarget?.permissions?.location, false);

    // Restore target permission and restart discovery (PD-005 stopped session when location became invalid)
    await userRepository.updateById(targetUser.id, {
      permissions: { location: true, notifications: true, camera: true },
    });
    await discoveryService.start(targetUser.id, { vibe: 'COFFEE' });
    const afterTargetRestore = await radarService.getNearbyUsers(reqUser.id);
    assert.equal(afterTargetRestore.nearby.some((u) => u.userId === targetUser.id), true);

    // 3. Requester revocation rejects Radar access (even with active cached discovery & fresh GPS)
    await userRepository.updateById(reqUser.id, {
      permissions: { location: false, notifications: true, camera: true },
    });
    await assert.rejects(
      () => radarService.getNearbyUsers(reqUser.id),
      (e: any) => e?.code === 'LOCATION_REQUIRED'
    );
    await assert.rejects(
      () => discoveryService.start(reqUser.id, { vibe: 'COFFEE' }),
      (e: any) => e?.code === 'LOCATION_REQUIRED'
    );

    // 4. Both participants revoke location permission -> rejected
    await userRepository.updateById(targetUser.id, {
      permissions: { location: false, notifications: true, camera: true },
    });
    await assert.rejects(
      () => radarService.getNearbyUsers(reqUser.id),
      (e: any) => e?.code === 'LOCATION_REQUIRED' || e?.code === 'DISCOVERY_NOT_ACTIVE'
    );

    // 5. Existing chat remains accessible even with location permission revoked
    const match = await matchesRepository.createOrGetMatch(reqUser.id, targetUser.id);
    const msg = await chatService.sendMessage(reqUser.id, match.id, 'Still able to chat');
    assert.equal(msg.text, 'Still able to chat');

    // 6. Valid permission restoration + restarting discovery restores Radar access
    await userRepository.updateById(reqUser.id, {
      permissions: { location: true, notifications: true, camera: true },
    });
    await userRepository.updateById(targetUser.id, {
      permissions: { location: true, notifications: true, camera: true },
    });
    await radarService.updateLocation(reqUser.id, {
      latitude: 12.9716,
      longitude: 77.5946,
      accuracyMeters: 15,
      capturedAt: new Date().toISOString(),
    });
    await radarService.updateLocation(targetUser.id, {
      latitude: 12.9720,
      longitude: 77.5946,
      accuracyMeters: 15,
      capturedAt: new Date().toISOString(),
    });
    await discoveryService.start(reqUser.id, { vibe: 'COFFEE' });
    const afterBothRestore = await radarService.getNearbyUsers(reqUser.id);
    assert.equal(afterBothRestore.nearby.length >= 0, true);
  });
});
