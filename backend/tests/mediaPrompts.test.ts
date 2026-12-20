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

const VALID_DATE_VIBES = {
  idealFirstDate: 'Coffee' as const,
  bestTimeOfDay: 'Evening' as const,
  budgetVibe: 'Chill' as const,
  travelDistance: '2-5 km' as const,
  whoPays: 'Split it' as const,
  meetingPlace: 'Casual spot' as const,
  readyWithin: '1 hour' as const,
  perfectFirstDate: 'Specialty coffee and a quiet walk by the lake',
  goToDateSpot: 'Third Wave Coffee Roasters',
  winMeOver: 'You bring good playlists and genuine curiosity',
};

const VALID_LETS_CHAT_ABOUT = {
  topics: ['Movies', 'Travel', 'Tech'] as const,
  chatPreference: 'Quick replies' as const,
  replySpeed: 'Within an hour' as const,
  humor: 'Wholesome' as const,
  askMeAbout: 'Indie films and hidden coffee spots',
  debateMeOn: 'Pineapple belongs on pizza',
  talkForHoursAbout: 'Road trips and great soundtracks',
};

const VALID_PROMPTS = {
  about_me: VALID_ABOUT_ME,
  date_vibes: VALID_DATE_VIBES,
  lets_chat_about: VALID_LETS_CHAT_ABOUT,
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

  it('sets onboardingStep to PROFILE_BASIC_COMPLETED on basic profile setup and gates uploads behind community rules', async () => {
    const { status, json } = await requestJson('/api/v1/profile/onboarding', {
      method: 'PATCH',
      token: accessToken,
      body: {
        name: 'Jordan Lee',
        dateOfBirth: '1998-04-20',
        gender: 'Man',
        interestedIn: 'Women',
      },
    });

    assert.equal(status, 200);
    const user = (json.data as { user: { onboardingStep: string } }).user;
    assert.equal(user.onboardingStep, 'PROFILE_BASIC_COMPLETED');

    // Photo upload signature must be blocked until community rules are accepted
    const blockedSig = await requestJson('/api/v1/profile/media/upload-signature', {
      method: 'POST',
      token: accessToken,
      body: { slotIndex: 0, mediaType: 'image', mimeType: 'image/jpeg', sizeBytes: 1024 * 1024 },
    });
    assert.equal(blockedSig.status, 403);
    assert.equal((blockedSig.json.error as { code: string }).code, 'COMMUNITY_RULES_REQUIRED');

    // Accept community rules
    const rulesRes = await requestJson('/api/v1/profile/community-rules', {
      method: 'POST',
      token: accessToken,
      body: { accepted: true },
    });
    assert.equal(rulesRes.status, 200);
    const rulesData = rulesRes.json.data as {
      accepted: boolean;
      communityRulesAcceptedAt: string;
      communityRulesVersion: string;
    };
    assert.equal(rulesData.accepted, true);
    assert.ok(rulesData.communityRulesAcceptedAt);
    assert.equal(rulesData.communityRulesVersion, 'r1-v1');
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

  it('mints signed upload payloads for any slot (0-3) for photos only', async () => {
    setStorageService(mockStorage);

    for (const slotIndex of [0, 1, 2, 3]) {
      const mimeType = slotIndex % 2 === 0 ? 'image/webp' : 'image/jpeg';
      const sizeBytes = 2 * 1024 * 1024;

      const { status, json } = await requestJson('/api/v1/profile/media/upload-signature', {
        method: 'POST',
        token: accessToken,
        body: { slotIndex, mediaType: 'image', mimeType, sizeBytes },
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
      assert.equal(data.resourceType, 'image');
      assert.equal(
        data.uploadUrl,
        'https://api.cloudinary.com/v1_1/mock-cloud/image/upload'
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
        sizeBytes: 5 * 1024 * 1024,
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

  it('rejects IDOR publicId, duplicate slots, empty media count, and too many media', async () => {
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

    const emptyMediaRes = await requestJson('/api/v1/profile/media-prompts', {
      method: 'PATCH',
      token: accessToken,
      body: {
        media: [],
        prompts: VALID_PROMPTS,
      },
    });
    assert.equal(emptyMediaRes.status, 400);

    const tooManyMediaRes = await requestJson('/api/v1/profile/media-prompts', {
      method: 'PATCH',
      token: accessToken,
      body: {
        media: [
          ...[0, 1, 2, 3].map((i) => makeMediaItem(userId, i, 'image', '-test')),
          makeMediaItem(userId, 4, 'image', '-test'),
        ],
        prompts: VALID_PROMPTS,
      },
    });
    assert.equal(tooManyMediaRes.status, 400);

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
      { ...VALID_PROMPTS, date_vibes: { ...VALID_DATE_VIBES, idealFirstDate: 'Skydiving' } },
      { ...VALID_PROMPTS, date_vibes: { ...VALID_DATE_VIBES, bestTimeOfDay: 'Midnight' } },
      { ...VALID_PROMPTS, date_vibes: { ...VALID_DATE_VIBES, budgetVibe: 'Luxury' } },
      { ...VALID_PROMPTS, date_vibes: { ...VALID_DATE_VIBES, travelDistance: '50 km' } },
      { ...VALID_PROMPTS, date_vibes: { ...VALID_DATE_VIBES, whoPays: 'Free' } },
      { ...VALID_PROMPTS, date_vibes: { ...VALID_DATE_VIBES, meetingPlace: 'Private' } },
      { ...VALID_PROMPTS, date_vibes: { ...VALID_DATE_VIBES, readyWithin: 'Next year' } },
      { ...VALID_PROMPTS, date_vibes: { ...VALID_DATE_VIBES, perfectFirstDate: 'Hi' } },
      { ...VALID_PROMPTS, date_vibes: { ...VALID_DATE_VIBES, goToDateSpot: 'A' } },
      { ...VALID_PROMPTS, date_vibes: { ...VALID_DATE_VIBES, winMeOver: 'No' } },
      { ...VALID_PROMPTS, lets_chat_about: { ...VALID_LETS_CHAT_ABOUT, topics: [] } },
      {
        ...VALID_PROMPTS,
        lets_chat_about: {
          ...VALID_LETS_CHAT_ABOUT,
          topics: ['Movies', 'Music', 'Travel', 'Food', 'Tech', 'Art'],
        },
      },
      {
        ...VALID_PROMPTS,
        lets_chat_about: { ...VALID_LETS_CHAT_ABOUT, topics: ['Movies', 'Movies'] },
      },
      {
        ...VALID_PROMPTS,
        lets_chat_about: { ...VALID_LETS_CHAT_ABOUT, topics: ['Politics'] },
      },
      {
        ...VALID_PROMPTS,
        lets_chat_about: { ...VALID_LETS_CHAT_ABOUT, chatPreference: 'Carrier pigeon' },
      },
      {
        ...VALID_PROMPTS,
        lets_chat_about: { ...VALID_LETS_CHAT_ABOUT, replySpeed: 'Next month' },
      },
      {
        ...VALID_PROMPTS,
        lets_chat_about: { ...VALID_LETS_CHAT_ABOUT, humor: 'None' },
      },
      {
        ...VALID_PROMPTS,
        lets_chat_about: { ...VALID_LETS_CHAT_ABOUT, askMeAbout: '<script>x</script>' },
      },
      {
        ...VALID_PROMPTS,
        lets_chat_about: { ...VALID_LETS_CHAT_ABOUT, debateMeOn: 'X' },
      },
      {
        ...VALID_PROMPTS,
        lets_chat_about: { ...VALID_LETS_CHAT_ABOUT, talkForHoursAbout: 'Y' },
      },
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

  it('saves 4 photos, rejects videos, sanitizes prompts, updates cache, and cleans up orphans', async () => {
    setStorageService(mockStorage);

    // 0. Reject video submissions in /media-prompts
    const videoRejectedRes = await requestJson('/api/v1/profile/media-prompts', {
      method: 'PATCH',
      token: accessToken,
      body: {
        media: [
          makeMediaItem(userId, 0, 'image', '-v0'),
          makeMediaItem(userId, 1, 'video', '-v0'),
          makeMediaItem(userId, 2, 'image', '-v0'),
          makeMediaItem(userId, 3, 'image', '-v0'),
        ],
        prompts: VALID_PROMPTS,
      },
    });
    assert.equal(videoRejectedRes.status, 400);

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
          date_vibes: {
            ...VALID_DATE_VIBES,
            perfectFirstDate: '<b>Coffee</b> and a sunset walk by the lake',
            goToDateSpot: '  <i>Blue Tokai</i>  ',
          },
          lets_chat_about: {
            ...VALID_LETS_CHAT_ABOUT,
            askMeAbout: '<b>Travel</b> stories and your favorite playlists.',
            debateMeOn: '  <i>Cats</i> vs dogs  ',
          },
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
            date_vibes: {
              idealFirstDate: string;
              readyWithin: string;
              perfectFirstDate: string;
              goToDateSpot: string;
            };
            lets_chat_about: {
              topics: string[];
              chatPreference: string;
              askMeAbout: string;
              debateMeOn: string;
            };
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
    assert.equal(userAfterPhotos.prompts.date_vibes.idealFirstDate, 'Coffee');
    assert.equal(userAfterPhotos.prompts.date_vibes.readyWithin, '1 hour');
    assert.equal(
      userAfterPhotos.prompts.date_vibes.perfectFirstDate,
      'Coffee and a sunset walk by the lake'
    );
    assert.equal(userAfterPhotos.prompts.date_vibes.goToDateSpot, 'Blue Tokai');
    assert.deepEqual(userAfterPhotos.prompts.lets_chat_about.topics, [
      'Movies',
      'Travel',
      'Tech',
    ]);
    assert.equal(
      userAfterPhotos.prompts.lets_chat_about.chatPreference,
      'Quick replies'
    );
    assert.equal(
      userAfterPhotos.prompts.lets_chat_about.askMeAbout,
      'Travel stories and your favorite playlists.'
    );
    assert.equal(userAfterPhotos.prompts.lets_chat_about.debateMeOn, 'Cats vs dogs');
    assert.equal(userAfterPhotos.media.length, 4);

    // 2. Replace with 4 new photos -> triggers async orphan cleanup for the 4 old photos
    const replacedPhotosRes = await requestJson('/api/v1/profile/media-prompts', {
      method: 'PATCH',
      token: accessToken,
      body: {
        media: [0, 1, 2, 3].map((i) => makeMediaItem(userId, i, 'image', '-v2')),
        prompts: VALID_PROMPTS,
      },
    });
    assert.equal(replacedPhotosRes.status, 200);
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(deletedAssets.length, 4);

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
      ['image', 'image', 'image', 'image']
    );
  });

  it('accepts 1-3 photos (optional media requirement) and optional prompts omitted', async () => {
    // Test with 1 photo and no prompts - user who skipped optional prompts and other slots
    const onePhotoRes = await requestJson('/api/v1/profile/media-prompts', {
      method: 'PATCH',
      token: accessToken,
      body: {
        media: [makeMediaItem(userId, 0, 'image', '-one')],
      },
    });
    assert.equal(onePhotoRes.status, 200);
    const onePhotoUser = (
      onePhotoRes.json.data as { user: { media: Array<{ slotIndex: number }> } }
    ).user;
    assert.equal(onePhotoUser.media.length, 1);
    assert.equal(onePhotoUser.media[0].slotIndex, 0);

    // Test with 2 photos
    const twoPhotosRes = await requestJson('/api/v1/profile/media-prompts', {
      method: 'PATCH',
      token: accessToken,
      body: {
        media: [
          makeMediaItem(userId, 0, 'image', '-two-0'),
          makeMediaItem(userId, 2, 'image', '-two-1'),
        ],
        prompts: VALID_PROMPTS,
      },
    });
    assert.equal(twoPhotosRes.status, 200);
    const twoPhotosUser = (
      twoPhotosRes.json.data as { user: { media: Array<{ slotIndex: number }> } }
    ).user;
    assert.equal(twoPhotosUser.media.length, 2);

    // Test with 3 photos
    const threePhotosRes = await requestJson('/api/v1/profile/media-prompts', {
      method: 'PATCH',
      token: accessToken,
      body: {
        media: [
          makeMediaItem(userId, 1, 'image', '-three-0'),
          makeMediaItem(userId, 2, 'image', '-three-1'),
          makeMediaItem(userId, 3, 'image', '-three-2'),
        ],
        prompts: VALID_PROMPTS,
      },
    });
    assert.equal(threePhotosRes.status, 200);
    const threePhotosUser = (
      threePhotosRes.json.data as { user: { media: Array<{ slotIndex: number }> } }
    ).user;
    assert.equal(threePhotosUser.media.length, 3);
  });
});