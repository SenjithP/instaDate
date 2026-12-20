import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { after, before, describe, it } from 'node:test';
import { initCache } from '../src/config/cache.js';
import { discoveryRepository } from '../src/modules/discovery/discovery.repository.js';
import { radarRepository } from '../src/modules/radar/radar.repository.js';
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

async function createEligiblePhase6User(
  tag: string,
  overrides: {
    gender?: 'Man' | 'Women';
    interestedIn?: 'Men' | 'Women';
    isPaused?: boolean;
    isPhotoVerified?: boolean;
    isAgeVerified?: boolean;
    isUnderageBlocked?: boolean;
  } = {}
) {
  const email = `p6-${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@example.com`;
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
    ...(overrides.isUnderageBlocked ? { isUnderageBlocked: true } : {}),
    onboardingStep: 'ONBOARDING_COMPLETED',
    isOnboardingComplete: true,
    permissions: {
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

describe('Phase 6 — Intentions, Relationship Preferences & Availability (1.024–1.027)', () => {
  before(async () => {
    initCache();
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

  it('1.024/1.025 validates primary + extended R1 intentions (max 3), rejects invalid enums, and removes mandatory legacy relationshipGoal', async () => {
    const user = await createEligiblePhase6User('intent-u1');

    // Invalid enum rejected
    const badRes = await requestJson('/api/v1/profile/intentions', {
      method: 'PATCH',
      token: user.token,
      body: { intentions: ['InvalidIntent'] },
    });
    assert.equal(badRes.status, 400);

    // >3 intentions rejected
    const tooManyRes = await requestJson('/api/v1/profile/intentions', {
      method: 'PATCH',
      token: user.token,
      body: { intentions: ['Instant', 'Casual', 'Friendship', 'Romance'] },
    });
    assert.equal(tooManyRes.status, 400);

    // Valid combined primary + extended selection (3 max)
    const okRes = await requestJson('/api/v1/profile/intentions', {
      method: 'PATCH',
      token: user.token,
      body: { intentions: ['Casual', 'Friendship', 'Adventure'] },
    });
    assert.equal(okRes.status, 200);
    const saved = (okRes.json.data as { user: { intentions: string[] } }).user;
    assert.deepEqual(saved.intentions, ['Casual', 'Friendship', 'Adventure']);

    // Onboarding media-prompts succeeds without legacy relationshipGoal
    const promptsRes = await requestJson('/api/v1/profile/media-prompts', {
      method: 'PATCH',
      token: user.token,
      body: {
        media: [
          {
            slotIndex: 0,
            publicId: `users/${user.userId}/onboarding/slot-0`,
            url: 'https://res.cloudinary.com/demo/image/upload/v1/sample.jpg',
            type: 'image',
            mimeType: 'image/jpeg',
            sizeBytes: 120_000,
          },
        ],
        prompts: {
          about_me: {
            drinking: 'Socially',
            smoking: 'Non-smoker',
            workout: 'Often',
            pets: 'Dog',
            occupation: 'Engineer',
            livesIn: 'Bengaluru',
            languages: ['English'],
          },
        },
      },
    });
    assert.equal(promptsRes.status, 200);
    // Re-fetch user profile and Explore feed to verify optional date_vibes/lets_chat_about never crash mapDoc
    const fetchedUser = await userRepository.findById(user.userId);
    assert.equal(fetchedUser?.prompts?.about_me?.occupation, 'Engineer');
    assert.equal(fetchedUser?.prompts?.date_vibes, undefined);
    assert.equal(fetchedUser?.prompts?.lets_chat_about, undefined);
  });

  it('1.026 enforces mutual relationship preference compatibility and optional intention filter across Radar & Explore', async () => {
    const baseLat = 12.9716;
    const baseLng = 77.5946;

    const viewer = await createEligiblePhase6User('p6-viewer', {
      gender: 'Man',
      interestedIn: 'Women',
    });
    const monoMatch = await createEligiblePhase6User('p6-mono', {
      gender: 'Women',
      interestedIn: 'Men',
    });
    const nonMonoMismatch = await createEligiblePhase6User('p6-nonmono', {
      gender: 'Women',
      interestedIn: 'Men',
    });
    const openMatch = await createEligiblePhase6User('p6-open', {
      gender: 'Women',
      interestedIn: 'Men',
    });

    await requestJson('/api/v1/profile/intentions', {
      method: 'PATCH',
      token: viewer.token,
      body: { intentions: ['Friendship', 'Chemistry'] },
    });
    await requestJson('/api/v1/profile/relationship-preferences', {
      method: 'PATCH',
      token: viewer.token,
      body: {
        relationshipStructure: 'Monogamous',
        reciprocalPreferences: ['Monogamous'],
      },
    });

    await requestJson('/api/v1/profile/intentions', {
      method: 'PATCH',
      token: monoMatch.token,
      body: { intentions: ['Friendship'] },
    });
    await requestJson('/api/v1/profile/relationship-preferences', {
      method: 'PATCH',
      token: monoMatch.token,
      body: {
        relationshipStructure: 'Monogamous',
        reciprocalPreferences: ['Monogamous'],
      },
    });

    await requestJson('/api/v1/profile/intentions', {
      method: 'PATCH',
      token: nonMonoMismatch.token,
      body: { intentions: ['Friendship'] },
    });
    await requestJson('/api/v1/profile/relationship-preferences', {
      method: 'PATCH',
      token: nonMonoMismatch.token,
      body: {
        relationshipStructure: 'Non-monogamous',
        reciprocalPreferences: ['Non-monogamous'],
      },
    });

    await requestJson('/api/v1/profile/intentions', {
      method: 'PATCH',
      token: openMatch.token,
      body: { intentions: ['Casual'] },
    });
    await requestJson('/api/v1/profile/relationship-preferences', {
      method: 'PATCH',
      token: openMatch.token,
      body: {
        relationshipStructure: 'Open to either',
        reciprocalPreferences: ['Open to either'],
      },
    });

    for (const u of [viewer, monoMatch, nonMonoMismatch, openMatch]) {
      await radarRepository.upsertLocation({
        userId: u.userId,
        fuzzedLat: baseLat,
        fuzzedLng: baseLng,
        exactLat: baseLat,
        exactLng: baseLng,
        accuracyMeters: 10,
        geohash: 'tdr1y',
        capturedAt: new Date(),
        updatedAt: new Date(),
      });
    }

    // Explore feed enforces mutual compatibility (excludes Non-monogamous, includes Monogamous & Open to either)
    const exploreAll = await requestJson('/api/v1/discover?maxDistanceKm=3', {
      method: 'GET',
      token: viewer.token,
    });
    assert.equal(exploreAll.status, 200);
    const profiles = (
      exploreAll.json.data as {
        profiles: Array<{ id: string; intentions: string[] }>;
      }
    ).profiles;
    const ids = profiles.map((p) => p.id);
    assert.equal(ids.includes(monoMatch.userId), true);
    assert.equal(ids.includes(openMatch.userId), true);
    assert.equal(ids.includes(nonMonoMismatch.userId), false);

    // Optional intention filter narrows cleanly to Friendship
    const exploreFiltered = await requestJson(
      '/api/v1/discover?maxDistanceKm=3&intentions=Friendship',
      { method: 'GET', token: viewer.token }
    );
    assert.equal(exploreFiltered.status, 200);
    const filteredIds = (
      exploreFiltered.json.data as { profiles: Array<{ id: string }> }
    ).profiles.map((p) => p.id);
    assert.deepEqual(filteredIds, [monoMatch.userId]);
  });

  it('1.027 starts 90-min Live session with availabilityWindow + activity and rejects paused users', async () => {
    const activeUser = await createEligiblePhase6User('p6-live');
    const pausedUser = await createEligiblePhase6User('p6-paused', {
      isPaused: true,
    });

    await radarRepository.upsertLocation({
      userId: activeUser.userId,
      fuzzedLat: 12.9716,
      fuzzedLng: 77.5946,
      exactLat: 12.9716,
      exactLng: 77.5946,
      accuracyMeters: 10,
      geohash: 'tdr1y',
      capturedAt: new Date(),
      updatedAt: new Date(),
    });

    // Rejects starting Live before intentions & relationship preferences are completed
    const missingPrefsStart = await requestJson('/api/v1/discovery/start', {
      method: 'POST',
      token: activeUser.token,
      body: { vibe: 'Coffee now', availabilityWindow: '30M' },
    });
    assert.equal(missingPrefsStart.status, 403);
    assert.equal(
      (missingPrefsStart.json.error as { code?: string })?.code,
      'INTENT_PREFERENCES_REQUIRED'
    );
    assert.equal(
      await discoveryRepository.findActiveByUserId(activeUser.userId),
      null
    );

    await requestJson('/api/v1/profile/intentions', {
      method: 'PATCH',
      token: activeUser.token,
      body: { intentions: ['Casual', 'Friendship'] },
    });
    await requestJson('/api/v1/profile/relationship-preferences', {
      method: 'PATCH',
      token: activeUser.token,
      body: {
        relationshipStructure: 'Monogamous',
        reciprocalPreferences: ['Monogamous', 'Open to either'],
      },
    });

    // Invalid availabilityWindow rejected
    const badStart = await requestJson('/api/v1/discovery/start', {
      method: 'POST',
      token: activeUser.token,
      body: { vibe: 'Coffee now', availabilityWindow: '2H' },
    });
    assert.equal(badStart.status, 400);

    // Valid 30M + Coffee now starts 90-min session
    const beforeMs = Date.now();
    const okStart = await requestJson('/api/v1/discovery/start', {
      method: 'POST',
      token: activeUser.token,
      body: { vibe: 'Coffee now', availabilityWindow: '30M' },
    });
    assert.equal(okStart.status, 200);
    const session = (
      okStart.json.data as {
        session: {
          vibe: string;
          availabilityWindow: string;
          expiresAt: string;
        };
      }
    ).session;
    assert.equal(session.vibe, 'Coffee now');
    assert.equal(session.availabilityWindow, '30M');
    const ttlMinutes = Math.round(
      (new Date(session.expiresAt).getTime() - beforeMs) / 60_000
    );
    assert.ok(ttlMinutes >= 89 && ttlMinutes <= 91);

    const activeRecord = await discoveryRepository.findActiveByUserId(
      activeUser.userId
    );
    assert.equal(activeRecord?.availabilityWindow, '30M');

    // Paused user rejected with 403
    const pausedStart = await requestJson('/api/v1/discovery/start', {
      method: 'POST',
      token: pausedUser.token,
      body: { vibe: 'Coffee now', availabilityWindow: 'NOW' },
    });
    assert.equal(pausedStart.status, 403);

    // Availability save failure before startSession keeps user offline
    const origUpdateById = userRepository.updateById;
    userRepository.updateById = async () => {
      throw new Error('Simulated DB error saving availability');
    };
    try {
      await discoveryRepository.stopActiveSessions(activeUser.userId);
      const failStart = await requestJson('/api/v1/discovery/start', {
        method: 'POST',
        token: activeUser.token,
        body: { vibe: 'Coffee now', availabilityWindow: '15M' },
      });
      assert.equal(failStart.status, 500);
      assert.equal(
        await discoveryRepository.findActiveByUserId(activeUser.userId),
        null
      );

      // Missing user record (updateById returns null) also aborts before startSession
      userRepository.updateById = async () => null;
      const notFoundStart = await requestJson('/api/v1/discovery/start', {
        method: 'POST',
        token: activeUser.token,
        body: { vibe: 'Coffee now', availabilityWindow: '15M' },
      });
      assert.equal(notFoundStart.status, 404);
      assert.equal(
        await discoveryRepository.findActiveByUserId(activeUser.userId),
        null
      );
    } finally {
      userRepository.updateById = origUpdateById;
    }
  });
});
