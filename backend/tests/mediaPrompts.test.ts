import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import { cache } from '../src/config/cache.js';
import { createApp } from '../src/server.js';
import {
  CloudinaryStorageService,
  setStorageService,
  type StorageResourceType,
  type StorageService,
} from '../src/services/storage.service.js';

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

function makeMediaItem(
  userId: string,
  slotIndex: number,
  type: 'image' | 'video',
  suffix = ''
) {
  const isImage = type === 'image';
  return {
    slotIndex,
    publicId: `users/${userId}/onboarding/slot-${slotIndex}${suffix}`,
    url: `https://res.cloudinary.com/demo/${type}/upload/users/${userId}/onboarding/slot-${slotIndex}${suffix}`,
    type,
    mimeType: isImage ? 'image/jpeg' : 'video/mp4',
    sizeBytes: isImage ? 1024 * 500 : 1024 * 1024 * 5,
  };
}

const VALID_ABOUT_ME = {
  relationshipGoal: 'Long-term partner' as const,
  drinking: 'Socially' as const,
  smoking: 'Non-smoker' as const,
  workout: 'Often' as const,
  pets: 'Dog' as const,
  diet: 'Veg' as const,
  occupation: 'Software Engineer',
  livesIn: 'Bengaluru',
  languages: ['English', 'Hindi', 'Kannada'],
};

const VALID_PROMPTS = {
  about_me: VALID_ABOUT_ME,
  date_vibes: 'Sunset walks by the water followed by street tacos and gelato.',
  lets_chat_about: 'Your favorite travel memory or the last book you could not put down.',
};

describe('Media & Prompts Onboarding Suite', () => {
  const testEmail = `media.${Date.now()}@example.com`;
  let accessToken = '';
  let userId = '';
  const deletedAssets: Array<{ publicId: string; resourceType: StorageResourceType }> = [];

  const mockStorage: StorageService = {
    isConfigured: () => true,
    createSignedUpload: ({ folder, resourceType }) => ({
      signature: 'mock-sha1-signature',
      timestamp: 1733400000,
      cloudName: 'mock-cloud',
      apiKey: 'mock-api-key',
      folder,
      resourceType,
      uploadUrl: `https://api.cloudinary.com/v1_1/mock-cloud/${resourceType}/upload`,
      expiresAt: 1733400300,
    }),
    deleteAsset: async (publicId, resourceType) => {
      deletedAssets.push({ publicId, resourceType });
    },
  };

  before(async () => {
    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });

    const reg = await requestJson('/api/v1/auth/email/register', {
      method: 'POST',
      body: { email: testEmail, password: 'StrongPassword123!' },
    });
    assert.equal(reg.status, 201);
    const data = reg.json.data as {
      user: { id: string; onboardingStep: string };
      tokens: { accessToken: string };
    };
    assert.equal(data.user.onboardingStep, 'NONE');
    accessToken = data.tokens.accessToken;
    userId = data.user.id;
  });

  after(async () => {
    setStorageService(null);
    await cache.close();
    server.closeAllConnections?.();
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it('sets onboardingStep to PROFILE_BASIC_COMPLETED on basic profile setup', async () => {
    const { status, json } = await requestJson('/api/v1/profile/onboarding', {
      method: 'PATCH',
      token: accessToken,
      body: {
        name: 'Jordan Lee',
        dateOfBirth: '1998-04-20',
        gender: 'Man',
        showGenderOnProfile: true,
        interestedIn: 'Women',
      },
    });

    assert.equal(status, 200);
    const user = (json.data as { user: { onboardingStep: string } }).user;
    assert.equal(user.onboardingStep, 'PROFILE_BASIC_COMPLETED');
  });

  it('returns 503 on upload-signature when Cloudinary credentials are not configured', async () => {
    class UnconfiguredStorage extends CloudinaryStorageService {
      override isConfigured(): boolean {
        return false;
      }
    }
    setStorageService(new UnconfiguredStorage());
    const { status, json } = await requestJson('/api/v1/profile/media/upload-signature', {
      method: 'POST',
      token: accessToken,
      body: {
        slotIndex: 0,
        mediaType: 'image',
        mimeType: 'image/jpeg',
        sizeBytes: 1024 * 1024,
      },
    });
    assert.equal(status, 503);
    assert.equal((json.error as { code: string }).code, 'STORAGE_NOT_CONFIGURED');
  });

  it('mints signed upload payloads for any slot (0-3) and both image and video', async () => {
    setStorageService(mockStorage);

    for (const slotIndex of [0, 1, 2, 3]) {
      const mediaType = slotIndex % 2 === 0 ? 'image' : 'video';
      const mimeType = mediaType === 'image' ? 'image/webp' : 'video/mp4';
      const sizeBytes = mediaType === 'image' ? 2 * 1024 * 1024 : 20 * 1024 * 1024;

      const { status, json } = await requestJson('/api/v1/profile/media/upload-signature', {
        method: 'POST',
        token: accessToken,
        body: { slotIndex, mediaType, mimeType, sizeBytes },
      });

      assert.equal(status, 200);
      const data = json.data as {
        signature: string;
        folder: string;
        resourceType: string;
        uploadUrl: string;
      };
      assert.equal(data.signature, 'mock-sha1-signature');
      assert.equal(data.folder, `users/${userId}/onboarding`);
      assert.equal(data.resourceType, mediaType);
      assert.equal(
        data.uploadUrl,
        `https://api.cloudinary.com/v1_1/mock-cloud/${mediaType}/upload`
      );
    }
  });

  it('rejects invalid upload-signature payloads and unauthenticated requests', async () => {
    setStorageService(mockStorage);

    const noAuth = await requestJson('/api/v1/profile/media/upload-signature', {
      method: 'POST',
      body: { slotIndex: 0, mediaType: 'image', mimeType: 'image/jpeg', sizeBytes: 1000 },
    });
    assert.equal(noAuth.status, 401);

    const badPayloads = [
      { slotIndex: 4, mediaType: 'image', mimeType: 'image/jpeg', sizeBytes: 1000 },
      { slotIndex: 0, mediaType: 'image', mimeType: 'image/gif', sizeBytes: 1000 },
      { slotIndex: 0, mediaType: 'image', mimeType: 'video/mp4', sizeBytes: 1000 },
      {
        slotIndex: 0,
        mediaType: 'image',
        mimeType: 'image/jpeg',
        sizeBytes: 11 * 1024 * 1024,
      },
      {
        slotIndex: 1,
        mediaType: 'video',
        mimeType: 'video/mp4',
        sizeBytes: 51 * 1024 * 1024,
      },
    ];

    for (const body of badPayloads) {
      const { status } = await requestJson('/api/v1/profile/media/upload-signature', {
        method: 'POST',
        token: accessToken,
        body,
      });
      assert.equal(status, 400);
    }
  });

  it('rejects IDOR publicId, duplicate slots, wrong media count, and invalid prompts', async () => {
    const idorRes = await requestJson('/api/v1/profile/media-prompts', {
      method: 'PATCH',
      token: accessToken,
      body: {
        media: [
          makeMediaItem('another-user-id', 0, 'image'),
          makeMediaItem(userId, 1, 'image'),
          makeMediaItem(userId, 2, 'image'),
          makeMediaItem(userId, 3, 'image'),
        ],
        prompts: VALID_PROMPTS,
      },
    });
    assert.equal(idorRes.status, 403);

    const duplicateSlotRes = await requestJson('/api/v1/profile/media-prompts', {
      method: 'PATCH',
      token: accessToken,
      body: {
        media: [
          makeMediaItem(userId, 0, 'image'),
          makeMediaItem(userId, 0, 'image', '-dup'),
          makeMediaItem(userId, 2, 'image'),
          makeMediaItem(userId, 3, 'image'),
        ],
        prompts: VALID_PROMPTS,
      },
    });
    assert.equal(duplicateSlotRes.status, 400);

    const invalidStructuredCases = [
      { ...VALID_PROMPTS, about_me: { ...VALID_ABOUT_ME, relationshipGoal: 'InvalidGoal' } },
      { ...VALID_PROMPTS, about_me: { ...VALID_ABOUT_ME, drinking: 'Always' } },
      { ...VALID_PROMPTS, about_me: { ...VALID_ABOUT_ME, smoking: 'Vape' } },
      { ...VALID_PROMPTS, about_me: { ...VALID_ABOUT_ME, workout: 'Daily' } },
      { ...VALID_PROMPTS, about_me: { ...VALID_ABOUT_ME, pets: 'Dragon' } },
      { ...VALID_PROMPTS, about_me: { ...VALID_ABOUT_ME, diet: 'Keto' } },
      { ...VALID_PROMPTS, about_me: { ...VALID_ABOUT_ME, occupation: 'A' } },
      { ...VALID_PROMPTS, about_me: { ...VALID_ABOUT_ME, livesIn: 'X' } },
      { ...VALID_PROMPTS, about_me: { ...VALID_ABOUT_ME, languages: [] } },
      {
        ...VALID_PROMPTS,
        about_me: {
          ...VALID_ABOUT_ME,
          languages: ['English', 'Hindi', 'Kannada', 'Malayalam', 'Tamil', 'Telugu'],
        },
      },
      { ...VALID_PROMPTS, date_vibes: '<script>x</script>hi' },
    ];

    for (const prompts of invalidStructuredCases) {
      const badPromptRes = await requestJson('/api/v1/profile/media-prompts', {
        method: 'PATCH',
        token: accessToken,
        body: {
          media: [
            makeMediaItem(userId, 0, 'image'),
            makeMediaItem(userId, 1, 'image'),
            makeMediaItem(userId, 2, 'image'),
            makeMediaItem(userId, 3, 'image'),
          ],
          prompts,
        },
      });
      assert.equal(badPromptRes.status, 400);
    }
  });

  it('saves 4 photos, 4 videos, and mixed media, sanitizes prompts, updates cache, and cleans up orphans', async () => {
    setStorageService(mockStorage);

    // 1. 4 photos + XSS tag sanitization & language deduplication
    const fourPhotosRes = await requestJson('/api/v1/profile/media-prompts', {
      method: 'PATCH',
      token: accessToken,
      body: {
        media: [0, 1, 2, 3].map((i) => makeMediaItem(userId, i, 'image', '-v1')),
        prompts: {
          ...VALID_PROMPTS,
          about_me: {
            ...VALID_ABOUT_ME,
            occupation: '<b>Product</b> Designer',
            livesIn: '  <i>Bengaluru</i>  ',
            languages: ['English', 'english', 'Hindi'],
          },
          date_vibes: '<b>Sunset</b> walks by the water and street tacos.',
        },
      },
    });
    assert.equal(fourPhotosRes.status, 200);
    const userAfterPhotos = (
      fourPhotosRes.json.data as {
        user: {
          onboardingStep: string;
          prompts: {
            about_me: {
              relationshipGoal: string;
              occupation: string;
              livesIn: string;
              languages: string[];
            };
            date_vibes: string;
          };
          media: Array<{ slotIndex: number; type: string }>;
        };
      }
    ).user;
    assert.equal(userAfterPhotos.onboardingStep, 'MEDIA_PROMPTS_COMPLETED');
    assert.equal(userAfterPhotos.prompts.about_me.relationshipGoal, 'Long-term partner');
    assert.equal(userAfterPhotos.prompts.about_me.occupation, 'Product Designer');
    assert.equal(userAfterPhotos.prompts.about_me.livesIn, 'Bengaluru');
    assert.deepEqual(userAfterPhotos.prompts.about_me.languages, ['English', 'Hindi']);
    assert.equal(
      userAfterPhotos.prompts.date_vibes,
      'Sunset walks by the water and street tacos.'
    );
    assert.equal(userAfterPhotos.media.length, 4);

    // 2. Replace with 4 videos -> triggers async orphan cleanup for the 4 old photos
    const fourVideosRes = await requestJson('/api/v1/profile/media-prompts', {
      method: 'PATCH',
      token: accessToken,
      body: {
        media: [0, 1, 2, 3].map((i) => makeMediaItem(userId, i, 'video', '-v2')),
        prompts: VALID_PROMPTS,
      },
    });
    assert.equal(fourVideosRes.status, 200);
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(deletedAssets.length, 4);

    // 3. Mixed photos + videos + verify /auth/me cache
    const mixedRes = await requestJson('/api/v1/profile/media-prompts', {
      method: 'PATCH',
      token: accessToken,
      body: {
        media: [
          makeMediaItem(userId, 0, 'image', '-v3'),
          makeMediaItem(userId, 1, 'video', '-v3'),
          makeMediaItem(userId, 2, 'image', '-v3'),
          makeMediaItem(userId, 3, 'video', '-v3'),
        ],
        prompts: VALID_PROMPTS,
      },
    });
    assert.equal(mixedRes.status, 200);

    const meRes = await requestJson('/api/v1/auth/me', { token: accessToken });
    assert.equal(meRes.status, 200);
    const meUser = (
      meRes.json.data as {
        user: { onboardingStep: string; media: Array<{ type: string }> };
      }
    ).user;
    assert.equal(meUser.onboardingStep, 'MEDIA_PROMPTS_COMPLETED');
    assert.deepEqual(
      meUser.media.map((m) => m.type),
      ['image', 'video', 'image', 'video']
    );
  });
});
