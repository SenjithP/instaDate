import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import { cache } from '../src/config/cache.js';
import { getVerificationChallengeCacheKey } from '../src/modules/profile/profile.service.js';
import { createApp } from '../src/server.js';
import {
  deriveVerificationTargetUrl,
  setFaceVerificationService,
  type FaceVerificationService,
} from '../src/services/faceVerification.service.js';

let server: Server;
let baseUrl: string;

// Valid minimal JPEG header + 48 bytes
const VALID_SELFIE_JPEG_BASE64 = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]),
  Buffer.alloc(48, 0xab),
]).toString('base64');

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
    occupation: 'Software Engineer',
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
    humor: 'Witty' in { Witty: true } ? 'Wholesome' : 'Wholesome',
    askMeAbout: 'Sci-fi movies and indie travel spots',
    debateMeOn: 'Pineapple belongs on pizza',
    talkForHoursAbout: 'Building cool products and street food',
  },
};

async function createOnboardedUser(withMedia = true): Promise<{
  token: string;
  userId: string;
}> {
  const email = `verify-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`;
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
      name: 'Alex',
      dateOfBirth: '1997-04-15',
      gender: 'Man',
      showGenderOnProfile: true,
      interestedIn: 'Women',
    },
  });
  assert.equal(basicRes.status, 200);

  const rulesRes = await requestJson('/api/v1/profile/community-rules', {
    method: 'POST',
    token,
    body: { accepted: true },
  });
  assert.equal(rulesRes.status, 200);

  if (withMedia) {
    const mediaRes = await requestJson('/api/v1/profile/media-prompts', {
      method: 'PATCH',
      token,
      body: {
        media: [0, 1, 2, 3].map((i) => makeMediaItem(userId, i)),
        prompts: VALID_PROMPTS,
      },
    });
    assert.equal(mediaRes.status, 200);
  }

  return { token, userId };
}

describe('Live Photo Verification Suite', () => {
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
    setFaceVerificationService(null);
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it('derives Cloudinary thumbnail frame URLs for video items', () => {
    const videoUrl =
      'https://res.cloudinary.com/demo/video/upload/v123/users/u1/onboarding/slot-0.mp4';
    const derived = deriveVerificationTargetUrl({
      url: videoUrl,
      type: 'video',
    });
    assert.equal(
      derived,
      'https://res.cloudinary.com/demo/video/upload/so_auto,f_jpg,q_auto/v123/users/u1/onboarding/slot-0.jpg'
    );

    const imageUrl =
      'https://res.cloudinary.com/demo/image/upload/v123/users/u1/onboarding/slot-1.jpg';
    assert.equal(
      deriveVerificationTargetUrl({ url: imageUrl, type: 'image' }),
      imageUrl
    );
  });

  it('requires auth and uploaded media before issuing a verification challenge', async () => {
    const unauth = await requestJson('/api/v1/profile/verification/challenge', {
      method: 'POST',
    });
    assert.equal(unauth.status, 401);

    const { token } = await createOnboardedUser(false);
    const noMedia = await requestJson('/api/v1/profile/verification/challenge', {
      method: 'POST',
      token,
    });
    assert.equal(noMedia.status, 400);
    const err = noMedia.json.error as { code: string };
    assert.equal(err.code, 'MEDIA_REQUIRED');
  });

  it('passes verification, updates isPhotoVerified & MEDIA_PROMPTS_COMPLETED, invalidates cache, and blocks replay attacks', async () => {
    const { token, userId } = await createOnboardedUser(true);

    const mockPassService: FaceVerificationService = {
      providerName: 'mock-pass',
      async verifySelfieAgainstMedia() {
        return {
          verified: true,
          confidenceScore: 0.92,
          matchedPhotoCount: 3,
        };
      },
    };
    setFaceVerificationService(mockPassService);

    const challengeRes = await requestJson(
      '/api/v1/profile/verification/challenge',
      { method: 'POST', token }
    );
    assert.equal(challengeRes.status, 200);
    const challenge = challengeRes.json.data as {
      challengeId: string;
      gesture: string;
      instruction: string;
      expiresAt: string;
    };
    assert.ok(challenge.challengeId);
    assert.ok(['VICTORY', 'THUMB_UP', 'OPEN_PALM'].includes(challenge.gesture));
    assert.ok(challenge.instruction.length > 5);
    assert.ok(new Date(challenge.expiresAt).getTime() > Date.now());

    const submitRes = await requestJson('/api/v1/profile/verification/submit', {
      method: 'POST',
      token,
      body: {
        challengeId: challenge.challengeId,
        selfieImageBase64: VALID_SELFIE_JPEG_BASE64,
        clientGestureConfidence: 0.95,
      },
    });
    assert.equal(submitRes.status, 200);
    const submitData = submitRes.json.data as {
      verified: boolean;
      confidenceScore: number;
      onboardingStep: string;
    };
    assert.equal(submitData.verified, true);
    assert.equal(submitData.confidenceScore, 0.92);
    assert.equal(submitData.onboardingStep, 'MEDIA_PROMPTS_COMPLETED');

    // Profile API reflects verified status and never exposes selfie data
    const profileRes = await requestJson('/api/v1/profile', { token });
    assert.equal(profileRes.status, 200);
    const profileUser = (profileRes.json.data as { user: Record<string, unknown> }).user;
    assert.equal(profileUser.isPhotoVerified, true);
    assert.equal(profileUser.onboardingStep, 'MEDIA_PROMPTS_COMPLETED');
    assert.ok(profileUser.photoVerifiedAt);
    assert.equal(profileUser.selfieImageBase64, undefined);

    // Replay attack with same challengeId is rejected
    const replayRes = await requestJson('/api/v1/profile/verification/submit', {
      method: 'POST',
      token,
      body: {
        challengeId: challenge.challengeId,
        selfieImageBase64: VALID_SELFIE_JPEG_BASE64,
      },
    });
    assert.equal(replayRes.status, 400);
    assert.equal(
      (replayRes.json.error as { code: string }).code,
      'INVALID_OR_EXPIRED_CHALLENGE'
    );
  });

  it('rejects expired challenges and returns user-friendly failure reasons without verifying', async () => {
    const { token, userId } = await createOnboardedUser(true);

    // Expired challenge check
    const challengeRes = await requestJson(
      '/api/v1/profile/verification/challenge',
      { method: 'POST', token }
    );
    assert.equal(challengeRes.status, 200);
    const challenge = challengeRes.json.data as {
      challengeId: string;
      gesture: 'VICTORY' | 'THUMB_UP' | 'OPEN_PALM';
      instruction: string;
    };

    await cache.set(
      getVerificationChallengeCacheKey(userId),
      {
        challengeId: challenge.challengeId,
        userId,
        gesture: challenge.gesture,
        instruction: challenge.instruction,
        expiresAt: new Date(Date.now() - 10_000).toISOString(),
      },
      60
    );

    const expiredRes = await requestJson('/api/v1/profile/verification/submit', {
      method: 'POST',
      token,
      body: {
        challengeId: challenge.challengeId,
        selfieImageBase64: VALID_SELFIE_JPEG_BASE64,
      },
    });
    assert.equal(expiredRes.status, 400);
    assert.equal(
      (expiredRes.json.error as { code: string }).code,
      'INVALID_OR_EXPIRED_CHALLENGE'
    );

    // Failed face match returns { verified: false, reason }
    setFaceVerificationService({
      providerName: 'mock-fail',
      async verifySelfieAgainstMedia() {
        return {
          verified: false,
          reason: "Face didn't match your profile photos",
        };
      },
    });

    const freshChallenge = await requestJson(
      '/api/v1/profile/verification/challenge',
      { method: 'POST', token }
    );
    const freshId = (freshChallenge.json.data as { challengeId: string })
      .challengeId;

    const failRes = await requestJson('/api/v1/profile/verification/submit', {
      method: 'POST',
      token,
      body: {
        challengeId: freshId,
        selfieImageBase64: VALID_SELFIE_JPEG_BASE64,
      },
    });
    assert.equal(failRes.status, 200);
    const failData = failRes.json.data as { verified: boolean; reason: string };
    assert.equal(failData.verified, false);
    assert.equal(failData.reason, "Face didn't match your profile photos");

    const profileRes = await requestJson('/api/v1/profile', { token });
    const profileUser = (profileRes.json.data as { user: Record<string, unknown> }).user;
    assert.equal(profileUser.isPhotoVerified, false);
  });

  it('enforces per-user hourly rate limit on /verification/submit (max 5 attempts/hour)', async () => {
    const { token } = await createOnboardedUser(true);

    setFaceVerificationService({
      providerName: 'mock-fail-rl',
      async verifySelfieAgainstMedia() {
        return {
          verified: false,
          reason: 'Photo too blurry or dark',
        };
      },
    });

    for (let attempt = 1; attempt <= 5; attempt += 1) {
      const ch = await requestJson('/api/v1/profile/verification/challenge', {
        method: 'POST',
        token,
      });
      const challengeId = (ch.json.data as { challengeId: string }).challengeId;
      const res = await requestJson('/api/v1/profile/verification/submit', {
        method: 'POST',
        token,
        body: {
          challengeId,
          selfieImageBase64: VALID_SELFIE_JPEG_BASE64,
        },
      });
      assert.equal(res.status, 200);
    }

    // 6th attempt within the hour must be rate-limited (429)
    const ch6 = await requestJson('/api/v1/profile/verification/challenge', {
      method: 'POST',
      token,
    });
    const res6 = await requestJson('/api/v1/profile/verification/submit', {
      method: 'POST',
      token,
      body: {
        challengeId: (ch6.json.data as { challengeId: string }).challengeId,
        selfieImageBase64: VALID_SELFIE_JPEG_BASE64,
      },
    });
    assert.equal(res6.status, 429);
    assert.equal((res6.json.error as { code: string }).code, 'RATE_LIMITED');
  });
});
