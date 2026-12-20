import { approveTestAccount } from './support/approvedVerification.js';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import { cache } from '../src/config/cache.js';
import {
  computeAge,
  getProfileCacheKey,
} from '../src/modules/profile/profile.service.js';
import { createApp } from '../src/server.js';

let server: Server;
let baseUrl: string;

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

  const json = (await res.json()) as Record<string, unknown>;
  return { status: res.status, json };
}

function makeMediaItem(userId: string, slotIndex: number) {
  return {
    slotIndex,
    publicId: `users/${userId}/onboarding/slot-${slotIndex}`,
    url: `https://res.cloudinary.com/demo/image/upload/users/${userId}/onboarding/slot-${slotIndex}.jpg`,
    type: 'image' as const,
    mimeType: 'image/jpeg' as const,
    sizeBytes: 1024 * 400,
  };
}

const VALID_PROMPTS = {
  about_me: {
    relationshipGoal: 'Long-term partner',
    drinking: 'Socially',
    smoking: 'Non-smoker',
    workout: 'Often',
    pets: 'Dog',
    diet: 'Veg',
    occupation: 'Product Designer',
    livesIn: 'Bengaluru',
    languages: ['English', 'Hindi'],
  },
  date_vibes: {
    idealFirstDate: 'Coffee',
    bestTimeOfDay: 'Evening',
    budgetVibe: 'Chill',
    travelDistance: '2-5 km',
    whoPays: 'Split it',
    meetingPlace: 'Public place',
    readyWithin: 'Tonight',
    perfectFirstDate: 'Specialty coffee followed by an evening walk.',
    goToDateSpot: 'Third Wave Coffee',
    winMeOver: 'Make me laugh and bring great energy.',
  },
  lets_chat_about: {
    topics: ['Movies', 'Tech', 'Travel'],
    chatPreference: 'Deep talks',
    replySpeed: 'Within an hour',
    humor: 'Wholesome',
    askMeAbout: 'Sci-fi movies and indie travel spots',
    debateMeOn: 'Pineapple belongs on pizza',
    talkForHoursAbout: 'Building cool products and street food',
  },
};

async function createUserWithProfile(options: {
  showGenderOnProfile?: boolean;
  dateOfBirth?: string;
} = {}): Promise<{ token: string; userId: string }> {
  const email = `preview-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`;
  const regRes = await requestJson('/api/v1/auth/email/register', {
    method: 'POST',
    body: { email, password: 'Password123!' },
  });
  assert.equal(regRes.status, 201);
  const regData = regRes.json.data as {
    tokens: { accessToken: string };
    user: { id: string };
  };
  const token = regData.tokens.accessToken;
  const userId = regData.user.id;

  const basicRes = await requestJson('/api/v1/profile/onboarding', {
    method: 'PATCH',
    token,
    body: {
      name: 'Maya',
      dateOfBirth: options.dateOfBirth ?? '1998-06-15',
      gender: 'Women',
      showGenderOnProfile: options.showGenderOnProfile ?? true,
      interestedIn: 'Men',
    },
  });
  assert.equal(basicRes.status, 200);

  const rulesRes = await requestJson('/api/v1/profile/community-rules', {
    method: 'POST',
    token,
    body: { accepted: true },
  });
  assert.equal(rulesRes.status, 200);

  // Send media out of order (3, 1, 0, 2) to verify ordered output
  const mediaRes = await requestJson('/api/v1/profile/media-prompts', {
    method: 'PATCH',
    token,
    body: {
      media: [3, 1, 0, 2].map((i) => makeMediaItem(userId, i)),
      prompts: VALID_PROMPTS,
    },
  });
  assert.equal(mediaRes.status, 200);

  return { token, userId };
}

describe('Profile Preview & Permissions Finalization Suite', () => {
  before(async () => {
    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it('computes age accurately before and after birthday in UTC', () => {
    const dob = new Date('1998-06-15T00:00:00.000Z');
    assert.equal(computeAge(dob, new Date('2026-06-14T23:59:59.000Z')), 27);
    assert.equal(computeAge(dob, new Date('2026-06-15T00:00:00.000Z')), 28);
    assert.equal(computeAge(dob, new Date('2026-12-08T00:00:00.000Z')), 28);
  });

  it('serves GET /api/v1/profile/preview with ordered media, cache hit/miss, hidden gender privacy, and no sensitive leaks', async () => {
    const unauth = await requestJson('/api/v1/profile/preview');
    assert.equal(unauth.status, 401);

    const { token, userId } = await createUserWithProfile({
      showGenderOnProfile: false,
      dateOfBirth: '1998-06-15',
    });

    // Clear cache to test cache miss -> DB fallback -> cache repopulation
    await cache.del(getProfileCacheKey(userId));

    const missRes = await requestJson('/api/v1/profile/preview', { token });
    assert.equal(missRes.status, 200);
    const preview = missRes.json.data as Record<string, unknown>;

    assert.equal(preview.name, 'Maya');
    assert.equal(typeof preview.age, 'number');
    assert.equal(preview.gender, undefined); // Hidden because showGenderOnProfile === false
    assert.equal(preview.isPhotoVerified, false);
    assert.equal(preview.onboardingStep, 'MEDIA_PROMPTS_COMPLETED');
    assert.equal(preview.email, undefined);
    assert.equal(preview.phoneE164, undefined);
    assert.equal(preview.passwordHash, undefined);
    assert.equal(preview.pushToken, undefined);

    const media = preview.media as Array<{ slotIndex: number }>;
    assert.deepEqual(
      media.map((m) => m.slotIndex),
      [0, 1, 2, 3]
    );

    // Second call hits Redis/L1 cache
    const cachedUser = await cache.get<Record<string, unknown>>(
      getProfileCacheKey(userId)
    );
    assert.ok(cachedUser);

    const hitRes = await requestJson('/api/v1/profile/preview', { token });
    assert.equal(hitRes.status, 200);
    assert.equal((hitRes.json.data as Record<string, unknown>).name, 'Maya');

    // Visible gender when showGenderOnProfile === true
    const visibleUser = await createUserWithProfile({
      showGenderOnProfile: true,
    });
    const visibleRes = await requestJson('/api/v1/profile/preview', {
      token: visibleUser.token,
    });
    assert.equal(visibleRes.status, 200);
    assert.equal(
      (visibleRes.json.data as Record<string, unknown>).gender,
      'Women'
    );
  });

  it('completes onboarding with all permissions, coordinates, sanitized pushToken, and updates cache', async () => {
    const { token, userId } = await createUserWithProfile();

    await approveTestAccount(userId);
    const res = await requestJson('/api/v1/profile/permissions-complete', {
      method: 'PATCH',
      token,
      body: {
        permissions: {
          location: true,
          notifications: true,
          camera: true,
        },
        coordinates: {
          latitude: 12.9716,
          longitude: 77.5946,
        },
        pushToken: '  ExponentPushToken[abc123]<script>  ',
      },
    });

    assert.equal(res.status, 200);
    const data = res.json.data as {
      isOnboardingComplete: boolean;
      onboardingStep: string;
      permissions: { location: boolean; notifications: boolean; camera: boolean };
    };
    assert.equal(data.isOnboardingComplete, true);
    assert.equal(data.onboardingStep, 'ONBOARDING_COMPLETED');
    assert.deepEqual(data.permissions, {
      location: true,
      notifications: true,
      camera: true,
    });

    // Verify /api/v1/profile & cache reflect ONBOARDING_COMPLETED and geoLocation without leaking pushToken
    const profileRes = await requestJson('/api/v1/profile', { token });
    assert.equal(profileRes.status, 200);
    const user = (profileRes.json.data as { user: Record<string, unknown> }).user;
    assert.equal(user.isOnboardingComplete, true);
    assert.equal(user.onboardingStep, 'ONBOARDING_COMPLETED');
    assert.equal(user.pushToken, undefined);
    assert.deepEqual(user.geoLocation, {
      type: 'Point',
      coordinates: [77.5946, 12.9716],
    });

    const cached = await cache.get<Record<string, unknown>>(
      getProfileCacheKey(userId)
    );
    assert.equal(cached?.onboardingStep, 'ONBOARDING_COMPLETED');
    assert.equal(cached?.isOnboardingComplete, true);
  });

  it('supports partial permissions and rejects invalid coordinates or unauthorized requests', async () => {
    const unauth = await requestJson('/api/v1/profile/permissions-complete', {
      method: 'PATCH',
      body: {
        permissions: { location: false, notifications: false, camera: true },
      },
    });
    assert.equal(unauth.status, 401);

    const { token, userId } = await createUserWithProfile();
    const denied = await requestJson('/api/v1/profile/permissions-complete', {
      method: 'PATCH', token, body: { permissions: { location: false, notifications: false, camera: true } },
    });
    assert.equal(denied.status, 403);
    await approveTestAccount(userId);

    const invalidCoords = await requestJson(
      '/api/v1/profile/permissions-complete',
      {
        method: 'PATCH',
        token,
        body: {
          permissions: { location: true, notifications: false, camera: false },
          coordinates: { latitude: 95, longitude: -200 },
        },
      }
    );
    assert.equal(invalidCoords.status, 400);
    assert.equal(
      (invalidCoords.json.error as { code: string }).code,
      'VALIDATION_ERROR'
    );

    const partialRes = await requestJson(
      '/api/v1/profile/permissions-complete',
      {
        method: 'PATCH',
        token,
        body: {
          permissions: { location: false, notifications: false, camera: true },
        },
      }
    );
    assert.equal(partialRes.status, 200);
    const partialData = partialRes.json.data as {
      isOnboardingComplete: boolean;
      onboardingStep: string;
      permissions: { location: boolean; notifications: boolean; camera: boolean };
    };
    assert.equal(partialData.isOnboardingComplete, true);
    assert.equal(partialData.onboardingStep, 'ONBOARDING_COMPLETED');
    assert.deepEqual(partialData.permissions, {
      location: false,
      notifications: false,
      camera: true,
    });
  });
});
