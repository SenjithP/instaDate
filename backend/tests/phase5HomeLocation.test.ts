import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { after, before, describe, it } from 'node:test';
import { initCache } from '../src/config/cache.js';
import { discoveryRepository } from '../src/modules/discovery/discovery.repository.js';
import { discoveryService } from '../src/modules/discovery/discovery.service.js';
import {
  LIVE_LOCATION_FRESHNESS_MS,
  MAX_DISCOVERY_METERS,
  MAX_GPS_ACCURACY_METERS,
  haversineMetersExact,
  isAcceptableAccuracy,
  resolveAuthoritativeCoords,
} from '../src/modules/radar/locationValidation.js';
import { radarRepository } from '../src/modules/radar/radar.repository.js';
import { radarService } from '../src/modules/radar/radar.service.js';
import { safetyRepository } from '../src/modules/safety/safety.repository.js';
import { userRepository } from '../src/modules/users/user.repository.js';
import { createApp } from '../src/server.js';

let server: Server;
let baseUrl = '';

async function requestJson(
  path: string,
  options: {
    method?: string;
    token?: string;
    body?: unknown;
  } = {}
): Promise<{ status: number; json: Record<string, unknown> }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  const res = await fetch(`${baseUrl}${path}`, {
    method: options.method ?? 'GET',
    headers,
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });

  const text = await res.text();
  const json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  return { status: res.status, json };
}

async function createEligiblePhase5User(
  tag: string,
  overrides: Partial<{
    gender: 'Man' | 'Women' | 'Others';
    interestedIn: 'Men' | 'Women' | 'Everyone';
    isPaused: boolean;
    isPhotoVerified: boolean;
    isAgeVerified: boolean;
    permissions: { location: boolean; notifications: boolean; camera: boolean };
  }> = {}
) {
  const email = `p5-${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@example.com`;
  const reg = await requestJson('/api/v1/auth/email/register', {
    method: 'POST',
    body: { email, password: 'Password123!' },
  });
  assert.equal(reg.status, 201);
  const tokens = (reg.json.data as { tokens: { accessToken: string } }).tokens;
  const user = (reg.json.data as { user: { id: string } }).user;
  const now = new Date();

  await userRepository.updateById(user.id, {
    displayName: `User ${tag}`,
    dateOfBirth: new Date('1994-06-15'),
    gender: overrides.gender ?? 'Man',
    interestedIn: overrides.interestedIn ?? 'Women',
    communityRulesAcceptedAt: now,
    isProfileComplete: true,
    isPhotoVerified: overrides.isPhotoVerified ?? true,
    photoVerifiedAt: now,
    isAgeVerified: overrides.isAgeVerified ?? true,
    ageVerifiedAt: now,
    isPaused: overrides.isPaused ?? false,
    onboardingStep: 'ONBOARDING_COMPLETED',
    isOnboardingComplete: true,
    intentions: ['Casual'],
    relationshipStructure: 'Monogamous',
    reciprocalPreferences: ['Monogamous', 'Open to either'],
    permissions: overrides.permissions ?? {
      location: true,
      notifications: true,
      camera: true,
    },
    media: [
      {
        slotIndex: 0,
        publicId: `meetnow/profiles/${user.id}/slot-0`,
        url: 'https://res.cloudinary.com/demo/image/upload/v1/sample.jpg',
        type: 'image',
        mimeType: 'image/jpeg',
        sizeBytes: 120_000,
      },
    ],
  });

  return { userId: user.id, token: tokens.accessToken };
}

function latOffsetForMeters(baseLat: number, meters: number): number {
  // Exact inverse of haversine along meridian
  const R = 6_371_000;
  return baseLat + (meters / R) * (180 / Math.PI);
}

describe('Phase 5 — Home, PD-005 Location & Private Explore (1.020–1.023)', () => {
  before(async () => {
    initCache();
    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it('PD-005: enforces 150m accuracy, 3-minute freshness, permission revocation, and stops active discovery when location becomes invalid', async () => {
    assert.equal(MAX_GPS_ACCURACY_METERS, 150);
    assert.equal(LIVE_LOCATION_FRESHNESS_MS, 180_000);
    assert.equal(isAcceptableAccuracy(150), true);
    assert.equal(isAcceptableAccuracy(150.1), false);

    const { userId, token } = await createEligiblePhase5User('pd005');

    // Cannot start discovery without valid location
    const noLocStart = await requestJson('/api/v1/discovery/start', {
      method: 'POST',
      token,
      body: { vibe: 'Coffee now' },
    });
    assert.equal(noLocStart.status, 403);
    assert.equal(
      (noLocStart.json.error as { code: string }).code,
      'LOCATION_REQUIRED'
    );

    // Rejects inaccurate GPS (> 150m)
    const badAcc = await requestJson('/api/v1/location/update', {
      method: 'POST',
      token,
      body: {
        latitude: 12.9716,
        longitude: 77.5946,
        accuracyMeters: 151,
        capturedAt: new Date().toISOString(),
      },
    });
    assert.equal(badAcc.status, 400);
    assert.equal(
      (badAcc.json.error as { code: string }).code,
      'INACCURATE_LOCATION'
    );

    // Rejects stale GPS (> 3 minutes old)
    const staleRes = await requestJson('/api/v1/location/update', {
      method: 'POST',
      token,
      body: {
        latitude: 12.9716,
        longitude: 77.5946,
        accuracyMeters: 25,
        capturedAt: new Date(Date.now() - 181_000).toISOString(),
      },
    });
    assert.equal(staleRes.status, 400);
    assert.equal(
      (staleRes.json.error as { code: string }).code,
      'STALE_LOCATION'
    );

    // Accepts accurate (150m) & fresh GPS and starts Live discovery with 0 emergency contacts (1.020)
    const goodAcc = await requestJson('/api/v1/location/update', {
      method: 'POST',
      token,
      body: {
        latitude: 12.9716,
        longitude: 77.5946,
        accuracyMeters: 150,
        capturedAt: new Date().toISOString(),
      },
    });
    assert.equal(goodAcc.status, 200);

    const started = await requestJson('/api/v1/discovery/start', {
      method: 'POST',
      token,
      body: { vibe: 'Coffee now' },
    });
    assert.equal(started.status, 200);
    assert.ok((started.json.data as { session: { id: string } }).session.id);

    // Location becomes stale (> 3 minutes) -> stops active discovery automatically
    await radarRepository.upsertLocation({
      userId,
      fuzzedLat: 12.9716,
      fuzzedLng: 77.5946,
      exactLat: 12.9716,
      exactLng: 77.5946,
      accuracyMeters: 20,
      geohash: 'tdr1y',
      updatedAt: new Date(Date.now() - 181_000),
    });

    const statusAfterStale = await discoveryService.getStatus(userId);
    assert.equal(statusAfterStale.session, null);
    assert.equal(await discoveryRepository.findActiveByUserId(userId), null);

    // Fresh location + permission revocation also stops active discovery
    await radarService.updateLocation(userId, {
      latitude: 12.9716,
      longitude: 77.5946,
      accuracyMeters: 15,
      capturedAt: new Date().toISOString(),
    });
    await discoveryService.start(userId, { vibe: 'Coffee now' });
    await userRepository.updateById(userId, {
      permissions: { location: false, notifications: true, camera: true },
    });
    const statusAfterRevoke = await discoveryService.getStatus(userId);
    assert.equal(statusAfterRevoke.session, null);
  });

  it('1.023 Explore: private non-broadcasting <=3000m unrounded boundary (2999m/3000m pass, 3001m excluded), exclusions & no daily like limits', async () => {
    // At the equator the meridian offset round-trips to exactly 3000 metres.
    const baseLat = 0;
    const baseLng = 77.5946;

    const explorer = await createEligiblePhase5User('explorer', {
      gender: 'Man',
      interestedIn: 'Women',
    });
    const cand2999 = await createEligiblePhase5User('c2999', {
      gender: 'Women',
      interestedIn: 'Men',
    });
    const cand3000 = await createEligiblePhase5User('c3000', {
      gender: 'Women',
      interestedIn: 'Men',
    });
    const cand3001 = await createEligiblePhase5User('c3001', {
      gender: 'Women',
      interestedIn: 'Men',
    });
    const candPaused = await createEligiblePhase5User('cpaused', {
      gender: 'Women',
      interestedIn: 'Men',
      isPaused: true,
    });
    const candBlocked = await createEligiblePhase5User('cblocked', {
      gender: 'Women',
      interestedIn: 'Men',
    });
    const candMismatch = await createEligiblePhase5User('cmismatch', {
      gender: 'Women',
      interestedIn: 'Women',
    });

    await safetyRepository.createBlock({
      actorUserId: explorer.userId,
      targetUserId: candBlocked.userId,
    });

    const setLoc = (userId: string, metersNorth: number, accuracyMeters: number = 10) =>
      radarRepository.upsertLocation({
        userId,
        fuzzedLat: latOffsetForMeters(baseLat, metersNorth),
        fuzzedLng: baseLng,
        exactLat: latOffsetForMeters(baseLat, metersNorth),
        exactLng: baseLng,
        accuracyMeters,
        geohash: 'tdr1y',
        capturedAt: new Date(),
        updatedAt: new Date(),
      });

    await setLoc(explorer.userId, 0);
    await setLoc(cand2999.userId, 2999);
    await setLoc(cand3000.userId, 3000);
    await setLoc(cand3001.userId, 3001);
    await setLoc(candPaused.userId, 500);
    await setLoc(candBlocked.userId, 500);
    await setLoc(candMismatch.userId, 500);

    // Verify exact 3,000m boundary before asserting
    const dist3000 = haversineMetersExact(baseLat, baseLng, latOffsetForMeters(baseLat, 3000), baseLng);
    assert.equal(MAX_DISCOVERY_METERS, 3000);
    assert.equal(dist3000, 3000);
    assert.ok(haversineMetersExact(baseLat, baseLng, latOffsetForMeters(baseLat, 3001), baseLng) > 3000);

    // Explore request (must NOT create active Live session)
    const exploreRes = await requestJson('/api/v1/discover?maxDistanceKm=3', {
      method: 'GET',
      token: explorer.token,
    });
    assert.equal(exploreRes.status, 200);
    assert.equal(await discoveryRepository.findActiveByUserId(explorer.userId), null);

    const profiles = (
      exploreRes.json.data as { profiles: Array<Record<string, unknown>> }
    ).profiles;
    const ids = profiles.map((p) => p.id);

    assert.equal(ids.includes(cand2999.userId), true);
    assert.equal(ids.includes(cand3000.userId), true);
    assert.equal(ids.includes(cand3001.userId), false);
    assert.equal(ids.includes(candPaused.userId), false);
    assert.equal(ids.includes(candBlocked.userId), false);
    assert.equal(ids.includes(candMismatch.userId), false);

    // Never expose exact coordinates in Explore cards
    for (const card of profiles) {
      assert.equal(card.exactLat, undefined);
      assert.equal(card.exactLng, undefined);
      assert.equal(card.geoLocation, undefined);
    }

    // Candidate starts Live Radar -> explorer MUST NOT appear in candidate's nearby radar (private non-broadcasting)
    await discoveryService.start(cand2999.userId, { vibe: 'Coffee now' });
    const nearbyForCand = await radarService.getNearbyUsers(cand2999.userId);
    assert.equal(
      nearbyForCand.nearby.some((u) => u.userId === explorer.userId),
      false
    );

    // No daily like limits: liking both within-radius candidates succeeds cleanly
    const like1 = await requestJson('/api/v1/discover/swipe', {
      method: 'POST',
      token: explorer.token,
      body: { targetUserId: cand2999.userId, action: 'LIKE' },
    });
    assert.equal(like1.status, 200);

    const like2 = await requestJson('/api/v1/discover/swipe', {
      method: 'POST',
      token: explorer.token,
      body: { targetUserId: cand3000.userId, action: 'LIKE' },
    });
    assert.equal(like2.status, 200);

    // resolveAuthoritativeCoords rejects >150m accuracy directly
    const fullUser = await userRepository.findById(explorer.userId);
    assert.equal(
      resolveAuthoritativeCoords(fullUser!, {
        userId: explorer.userId,
        fuzzedLat: baseLat,
        fuzzedLng: baseLng,
        exactLat: baseLat,
        exactLng: baseLng,
        accuracyMeters: 151,
        capturedAt: new Date(),
        geohash: 'tdr1y',
        updatedAt: new Date(),
      }),
      null
    );
  });
});
