import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { after, before, describe, it } from 'node:test';
import { initCache } from '../src/config/cache.js';
import { haversineMetersExact } from '../src/modules/radar/locationValidation.js';
import { radarRepository } from '../src/modules/radar/radar.repository.js';
import { safetyRepository } from '../src/modules/safety/safety.repository.js';
import { userRepository } from '../src/modules/users/user.repository.js';
import { createApp } from '../src/server.js';

let server: Server;
let baseUrl = '';

const ORIGIN_LAT = 12.9716;
const ORIGIN_LNG = 77.5946;

function destinationPointNorth(latDeg: number, lngDeg: number, meters: number) {
  // Exact inverse of spherical haversine along a meridian (deltaLng = 0)
  const R = 6_371_000;
  let deltaLatRad = meters / R;
  // Ensure IEEE-754 rounding never nudges an exact boundary (e.g. 3000 m) to 3000.0000000001 m
  if (meters <= 3000) {
    while (haversineMetersExact(latDeg, lngDeg, latDeg + (deltaLatRad * 180) / Math.PI, lngDeg) > meters) {
      deltaLatRad -= 1e-13;
    }
  }
  return {
    lat: latDeg + (deltaLatRad * 180) / Math.PI,
    lng: lngDeg,
  };
}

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

async function createLiveUser(
  tag: string,
  options: {
    gender: 'Man' | 'Women';
    interestedIn: 'Men' | 'Women';
    ageYears?: number;
    intentions?: ('Friendship' | 'Romance' | 'Casual')[];
    availabilityWindow?: 'NOW' | '15M' | '30M' | '60M';
    distanceMetersNorth?: number;
    isPaused?: boolean;
  }
) {
  const email = `p7-${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@example.com`;
  const reg = await requestJson('/api/v1/auth/email/register', {
    method: 'POST',
    body: { email, password: 'Password123!' },
  });
  assert.equal(reg.status, 201);
  const tokens = (reg.json.data as { tokens: { accessToken: string } }).tokens;
  const user = (reg.json.data as { user: { id: string } }).user;

  const now = new Date();
  const dob = new Date(
    Date.UTC(
      now.getUTCFullYear() - (options.ageYears ?? 25),
      now.getUTCMonth(),
      now.getUTCDate()
    )
  );

  await userRepository.updateById(user.id, {
    displayName: `User ${tag}`,
    dateOfBirth: dob,
    gender: options.gender,
    interestedIn: options.interestedIn,
    communityRulesAccepted: true,
    communityRulesAcceptedAt: now,
    communityRulesVersion: '1.0',
    isProfileComplete: true,
    isOnboardingComplete: true,
    onboardingStep: 'ONBOARDING_COMPLETED',
    isAgeVerified: true,
    ageVerificationStatus: 'VERIFIED',
    isPhotoVerified: true,
    photoVerificationStatus: 'VERIFIED',
    isPaused: false,
    intentions: options.intentions ?? ['Friendship'],
    relationshipStructure: 'Monogamous',
    reciprocalPreferences: ['Monogamous'],
    availabilityWindow: options.availabilityWindow ?? 'NOW',
    preferredActivity: 'Coffee now',
    media: [
      {
        slotIndex: 0,
        url: 'https://res.cloudinary.com/demo/image/upload/v1/sample.jpg',
        publicId: `sample-${tag}`,
      },
    ],
  });

  const coords =
    options.distanceMetersNorth && options.distanceMetersNorth > 0
      ? destinationPointNorth(ORIGIN_LAT, ORIGIN_LNG, options.distanceMetersNorth)
      : { lat: ORIGIN_LAT, lng: ORIGIN_LNG };

  await radarRepository.upsertLocation({
    userId: user.id,
    exactLat: coords.lat,
    exactLng: coords.lng,
    fuzzedLat: coords.lat,
    fuzzedLng: coords.lng,
    geohash: 'tdr1y',
    accuracyMeters: 15,
    capturedAt: now,
    source: 'LIVE_GPS',
    updatedAt: now,
  });

  const startRes = await requestJson('/api/v1/discovery/start', {
    method: 'POST',
    token: tokens.accessToken,
    body: {
      vibe: 'Coffee now',
      availabilityWindow: options.availabilityWindow ?? 'NOW',
      verifiedOnly: false,
      womenFirstOnly: false,
    },
  });
  assert.equal(startRes.status, 200);

  if (options.isPaused) {
    await userRepository.updateById(user.id, { isPaused: true });
  }

  return { userId: user.id, token: tokens.accessToken };
}

describe('Phase 7 — Discovery & Live Radar (1.028–1.032)', () => {
  before(async () => {
    await initCache();
    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('enforces exact 2,999 m / 3,000 m / 3,001 m discovery cap and omits exact coordinates', async () => {
    const viewer = await createLiveUser('viewer-dist', {
      gender: 'Man',
      interestedIn: 'Women',
    });
    const at2999 = await createLiveUser('cand-2999', {
      gender: 'Women',
      interestedIn: 'Men',
      distanceMetersNorth: 2999,
    });
    const at3000 = await createLiveUser('cand-3000', {
      gender: 'Women',
      interestedIn: 'Men',
      distanceMetersNorth: 3000,
    });
    const at3001 = await createLiveUser('cand-3001', {
      gender: 'Women',
      interestedIn: 'Men',
      distanceMetersNorth: 3001,
    });

    const res = await requestJson('/api/v1/nearby', { token: viewer.token });
    assert.equal(res.status, 200);
    const nearby = (res.json.data as { nearby: Array<Record<string, unknown>> }).nearby;
    const ids = new Set(nearby.map((u) => u.userId));

    assert.equal(ids.has(at2999.userId), true, '2,999 m user must be visible');
    assert.equal(ids.has(at3000.userId), true, '3,000 m user must be visible');
    assert.equal(ids.has(at3001.userId), false, '3,001 m user must be excluded');

    for (const item of nearby) {
      assert.equal('exactLat' in item, false);
      assert.equal('exactLng' in item, false);
      assert.equal(typeof item.distanceBand, 'string');
    }
  });

  it('validates and applies Radar filters (maxDistanceKm <= 3, minAge >= 18, maxAge, intentions, freeNowOnly)', async () => {
    const viewer = await createLiveUser('viewer-filt', {
      gender: 'Man',
      interestedIn: 'Women',
    });
    const matchYoungNow = await createLiveUser('cand-young-now', {
      gender: 'Women',
      interestedIn: 'Men',
      ageYears: 24,
      intentions: ['Romance'],
      availabilityWindow: 'NOW',
      distanceMetersNorth: 800,
    });
    const farOlderLater = await createLiveUser('cand-far-later', {
      gender: 'Women',
      interestedIn: 'Men',
      ageYears: 36,
      intentions: ['Casual'],
      availabilityWindow: '60M',
      distanceMetersNorth: 2200,
    });

    // Reject invalid filter values
    const badRadius = await requestJson('/api/v1/nearby?maxDistanceKm=4', {
      token: viewer.token,
    });
    assert.equal(badRadius.status, 400);

    const badAge = await requestJson('/api/v1/nearby?minAge=17', {
      token: viewer.token,
    });
    assert.equal(badAge.status, 400);

    // Filter by maxDistanceKm=1, freeNowOnly=true, intentions=Romance, age 20..28
    const filtered = await requestJson(
      '/api/v1/nearby?maxDistanceKm=1&minAge=20&maxAge=28&freeNowOnly=true&intentions=Romance',
      { token: viewer.token }
    );
    assert.equal(filtered.status, 200);
    const nearby = (filtered.json.data as { nearby: Array<{ userId: string }> }).nearby;
    const ids = nearby.map((u) => u.userId);
    assert.equal(ids.includes(matchYoungNow.userId), true);
    assert.equal(ids.includes(farOlderLater.userId), false);

    // Persist intention filter via PATCH /api/v1/discover/filters and verify both Radar and Explore apply it without query params
    const saveFiltersRes = await requestJson('/api/v1/discover/filters', {
      method: 'PATCH',
      token: viewer.token,
      body: {
        maxDistanceKm: 3,
        minAge: 18,
        maxAge: 45,
        freeNowOnly: false,
        intentions: ['Romance'],
      },
    });
    assert.equal(saveFiltersRes.status, 200);
    const savedFilters = (
      saveFiltersRes.json.data as { filters: { intentions?: string[] } }
    ).filters;
    assert.deepEqual(savedFilters.intentions, ['Romance']);

    const radarPersisted = await requestJson('/api/v1/nearby', {
      token: viewer.token,
    });
    assert.equal(radarPersisted.status, 200);
    const radarIds = (
      radarPersisted.json.data as { nearby: Array<{ userId: string }> }
    ).nearby.map((u) => u.userId);
    assert.equal(radarIds.includes(matchYoungNow.userId), true);
    assert.equal(radarIds.includes(farOlderLater.userId), false);

    const explorePersisted = await requestJson('/api/v1/discover', {
      token: viewer.token,
    });
    assert.equal(explorePersisted.status, 200);
    const exploreData = explorePersisted.json.data as {
      profiles: Array<{ id: string }>;
      appliedFilters: { intentions?: string[] };
    };
    assert.deepEqual(exploreData.appliedFilters.intentions, ['Romance']);
    const exploreIds = exploreData.profiles.map((p) => p.id);
    assert.equal(exploreIds.includes(matchYoungNow.userId), true);
    assert.equal(exploreIds.includes(farOlderLater.userId), false);
  });

  it('excludes paused and blocked users from Radar and rejects interactions with blocked/out-of-range users', async () => {
    const viewer = await createLiveUser('viewer-safe', {
      gender: 'Man',
      interestedIn: 'Women',
    });
    const paused = await createLiveUser('cand-paused', {
      gender: 'Women',
      interestedIn: 'Men',
      distanceMetersNorth: 400,
      isPaused: true,
    });
    const blocked = await createLiveUser('cand-blocked', {
      gender: 'Women',
      interestedIn: 'Men',
      distanceMetersNorth: 400,
    });
    const outOfRange = await createLiveUser('cand-out', {
      gender: 'Women',
      interestedIn: 'Men',
      distanceMetersNorth: 3500,
    });

    await safetyRepository.createBlock({
      actorUserId: viewer.userId,
      targetUserId: blocked.userId,
    });

    const res = await requestJson('/api/v1/nearby', { token: viewer.token });
    assert.equal(res.status, 200);
    const nearby = (res.json.data as { nearby: Array<{ userId: string }> }).nearby;
    const ids = new Set(nearby.map((u) => u.userId));
    assert.equal(ids.has(paused.userId), false);
    assert.equal(ids.has(blocked.userId), false);
    assert.equal(ids.has(outOfRange.userId), false);

    // Direct interest to blocked or out-of-range user must fail cleanly
    const blockedInterest = await requestJson('/api/v1/interest', {
      method: 'POST',
      token: viewer.token,
      body: { toUserId: blocked.userId, action: 'INTERESTED' },
    });
    assert.equal(blockedInterest.status, 403);

    const outInterest = await requestJson('/api/v1/interest', {
      method: 'POST',
      token: viewer.token,
      body: { toUserId: outOfRange.userId, action: 'INTERESTED' },
    });
    assert.equal(outInterest.status, 403);
  });
});
