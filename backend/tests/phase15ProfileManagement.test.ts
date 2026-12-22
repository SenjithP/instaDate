import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { after, before, describe, it } from 'node:test';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { initCache } from '../src/config/cache.js';
import { UserModel } from '../src/modules/users/user.model.js';
import { createApp } from '../src/server.js';
import {
  getStorageService,
  setStorageService,
} from '../src/services/storage.service.js';

let mongod: MongoMemoryServer;
let server: Server;
let baseUrl = '';

async function requestJson(
  path: string,
  options: {
    method?: string;
    token?: string;
    body?: unknown;
  } = {}
) {
  const res = await fetch(`${baseUrl}${path}`, {
    method: options.method ?? 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });
  const json = (await res.json().catch(() => ({}))) as {
    success?: boolean;
    data?: unknown;
    error?: { code?: string; message?: string };
  };
  return { status: res.status, json };
}

function makeMediaItem(userId: string, slotIndex: number, tag: string) {
  const publicId = `users/${userId}/onboarding/slot-${slotIndex}-${tag}`;
  return {
    slotIndex,
    publicId,
    url: `https://res.cloudinary.com/demo/image/upload/${publicId}.jpg`,
    type: 'image' as const,
    mimeType: 'image/jpeg' as const,
    sizeBytes: 1024,
  };
}

describe('Phase 15 — Profile Management (Essentials, Media Ownership, PD-018 Reverification, Optional Prompts)', () => {
  before(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
    await initCache();
    const app = createApp();
    server = app.listen(0);
    const addr = server.address();
    if (!addr || typeof addr === 'string') {
      throw new Error('Failed to bind test server');
    }
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    server.close();
    await mongoose.disconnect();
    await mongod.stop();
  });

  it('15A: supports essential edits, rejects invalid/protected fields, enforces Cloudinary ownership & PD-018 reverification, and allows independent optional prompts', async () => {
    const email = `p15-${Date.now()}@example.com`;
    const reg = await requestJson('/api/v1/auth/email/register', {
      method: 'POST',
      body: { email, password: 'Password123!' },
    });
    assert.equal(reg.status, 201);
    const { tokens, user } = reg.json.data as {
      tokens: { accessToken: string };
      user: { id: string };
    };
    const token = tokens.accessToken;
    const userId = user.id;

    const primaryMedia = makeMediaItem(userId, 0, 'primary');
    await UserModel.findByIdAndUpdate(userId, {
      $set: {
        displayName: 'Alice',
        dateOfBirth: new Date('1996-05-15'),
        gender: 'Women',
        interestedIn: 'Men',
        onboardingStep: 'ONBOARDING_COMPLETED',
        isOnboardingComplete: true,
        isProfileComplete: true,
        isAgeVerified: true,
        isPhotoVerified: true,
        isActive: true,
        media: [primaryMedia],
      },
    });

    // 1. Valid essential-only update succeeds and reflects in preview
    const essOk = await requestJson('/api/v1/profile/edit', {
      method: 'PATCH',
      token,
      body: {
        displayName: 'Alice Updated',
        gender: 'Women',
        interestedIn: 'Everyone',
      },
    });
    assert.equal(essOk.status, 200);
    const preview1 = await requestJson('/api/v1/profile/preview', { token });
    assert.equal(preview1.status, 200);
    const pv1 = preview1.json.data as { name?: string };
    assert.equal(pv1.name, 'Alice Updated');

    // 2. Rejects whitespace-only / invalid displayName and protected fields (dateOfBirth, isPhotoVerified)
    const emptyName = await requestJson('/api/v1/profile/edit', {
      method: 'PATCH',
      token,
      body: { displayName: '   ' },
    });
    assert.equal(emptyName.status, 400);

    const invalidChars = await requestJson('/api/v1/profile/edit', {
      method: 'PATCH',
      token,
      body: { displayName: 'Alice123!' },
    });
    assert.equal(invalidChars.status, 400);

    const protectedDob = await requestJson('/api/v1/profile/edit', {
      method: 'PATCH',
      token,
      body: { displayName: 'Alice Valid', dateOfBirth: '2000-01-01' },
    });
    assert.equal(protectedDob.status, 400);

    const protectedVerified = await requestJson('/api/v1/profile/edit', {
      method: 'PATCH',
      token,
      body: { displayName: 'Alice Valid', isPhotoVerified: false },
    });
    assert.equal(protectedVerified.status, 400);

    // 3. Rejects mismatched Cloudinary URL / publicId ownership
    const badOwnership = await requestJson('/api/v1/profile/edit', {
      method: 'PATCH',
      token,
      body: {
        media: [
          {
            ...primaryMedia,
            url: 'https://res.cloudinary.com/demo/image/upload/users/other-user/onboarding/hacked.jpg',
          },
        ],
      },
    });
    assert.equal(badOwnership.status, 403);

    // 4. PD-018: adding a secondary photo preserves isPhotoVerified=true
    const secondaryMedia = makeMediaItem(userId, 1, 'secondary');
    const addSecondary = await requestJson('/api/v1/profile/edit', {
      method: 'PATCH',
      token,
      body: { media: [primaryMedia, secondaryMedia] },
    });
    assert.equal(addSecondary.status, 200);
    const afterSecondary = await UserModel.findById(userId).lean();
    assert.equal(afterSecondary?.isPhotoVerified, true);

    // Replacing primary photo (slot 0) resets isPhotoVerified=false
    const newPrimary = makeMediaItem(userId, 0, 'replaced');
    const replacePrimary = await requestJson('/api/v1/profile/edit', {
      method: 'PATCH',
      token,
      body: { media: [newPrimary, secondaryMedia] },
    });
    assert.equal(replacePrimary.status, 200);
    const afterPrimaryReplace = await UserModel.findById(userId).lean();
    assert.equal(afterPrimaryReplace?.isPhotoVerified, false);

    // 5. Independent optional prompt sections (partial answers & clearing)
    const partialAbout = await requestJson('/api/v1/profile/edit', {
      method: 'PATCH',
      token,
      body: { about_me: { drinking: 'Socially', livesIn: 'Bengaluru' } },
    });
    assert.equal(partialAbout.status, 200);

    const partialVibes = await requestJson('/api/v1/profile/edit', {
      method: 'PATCH',
      token,
      body: { date_vibes: { idealFirstDate: 'Coffee' } },
    });
    assert.equal(partialVibes.status, 200);

    const partialChat = await requestJson('/api/v1/profile/edit', {
      method: 'PATCH',
      token,
      body: { lets_chat_about: { topics: ['Movies', 'Tech'] } },
    });
    assert.equal(partialChat.status, 200);

    // Clearing about_me with null leaves date_vibes & lets_chat_about intact
    const clearAbout = await requestJson('/api/v1/profile/edit', {
      method: 'PATCH',
      token,
      body: { about_me: null },
    });
    assert.equal(clearAbout.status, 200);
    const previewFinal = await requestJson('/api/v1/profile/preview', { token });
    assert.equal(previewFinal.status, 200);
    const pvRaw = previewFinal.json.data as {
      about_me?: unknown;
      date_vibes?: { idealFirstDate?: string };
      lets_chat_about?: { topics?: string[] };
      preview?: {
        about_me?: unknown;
        date_vibes?: { idealFirstDate?: string };
        lets_chat_about?: { topics?: string[] };
      };
    };
    const pv = pvRaw.preview ?? pvRaw;
    assert.equal(pv.about_me, null);
    assert.equal(pv.date_vibes?.idealFirstDate, 'Coffee');
    assert.deepEqual(pv.lets_chat_about?.topics, ['Movies', 'Tech']);

    // 6. PD-018: Reordering existing photos preserves isPhotoVerified=true and persisted order
    await UserModel.updateOne(
      { _id: userId },
      { $set: { isPhotoVerified: true, verifiedPrimaryPhotoId: newPrimary.publicId } }
    );
    const reorderedRes = await requestJson('/api/v1/profile/edit', {
      method: 'PATCH',
      token,
      body: {
        media: [
          { ...secondaryMedia, slotIndex: 0 },
          { ...newPrimary, slotIndex: 1 },
        ],
      },
    });
    assert.equal(reorderedRes.status, 200);
    const afterReorder = await UserModel.findById(userId).lean();
    assert.equal(afterReorder?.isPhotoVerified, true);
    assert.equal(afterReorder?.media?.[0]?.publicId, secondaryMedia.publicId);
    assert.equal(afterReorder?.media?.[1]?.publicId, newPrimary.publicId);

    // 6b. PD-018: Removing the originally verified primary photo AFTER reordering resets isPhotoVerified=false
    const removeOriginalRes = await requestJson('/api/v1/profile/edit', {
      method: 'PATCH',
      token,
      body: {
        media: [{ ...secondaryMedia, slotIndex: 0 }],
      },
    });
    assert.equal(removeOriginalRes.status, 200);
    const afterRemoveOriginal = await UserModel.findById(userId).lean();
    assert.equal(afterRemoveOriginal?.isPhotoVerified, false);

    // 7. Min-1 / Max-4 / duplicate slot media validation
    const zeroPhotos = await requestJson('/api/v1/profile/edit', {
      method: 'PATCH',
      token,
      body: { media: [] },
    });
    assert.equal(zeroPhotos.status, 400);

    const fivePhotos = await requestJson('/api/v1/profile/edit', {
      method: 'PATCH',
      token,
      body: {
        media: [0, 1, 2, 3, 4].map((idx) => makeMediaItem(userId, idx, `p${idx}`)),
      },
    });
    assert.equal(fivePhotos.status, 400);

    // 8. Concurrent editProfile: name edit must not overwrite newer media
    const latestMediaItem = makeMediaItem(userId, 0, 'concurrent-winner');
    const [mediaEditRes, nameEditRes] = await Promise.all([
      requestJson('/api/v1/profile/edit', {
        method: 'PATCH',
        token,
        body: { media: [latestMediaItem] },
      }),
      requestJson('/api/v1/profile/edit', {
        method: 'PATCH',
        token,
        body: { displayName: 'Concurrent Safe Name' },
      }),
    ]);
    assert.equal(mediaEditRes.status, 200);
    assert.equal(nameEditRes.status, 200);
    const afterConcurrent = await UserModel.findById(userId).lean();
    assert.equal(afterConcurrent?.displayName, 'Concurrent Safe Name');
    assert.equal(afterConcurrent?.media?.[0]?.publicId, latestMediaItem.publicId);

    // 9. Abandoned media cleanup: unconfigured storage defers cleanup into failedIds while protecting saved media
    const abandonedId = `users/${userId}/onboarding/abandoned-upload`;
    const cleanupRes = await requestJson('/api/v1/profile/media/cleanup', {
      method: 'POST',
      token,
      body: {
        publicIds: [
          abandonedId,
          latestMediaItem.publicId,
          'users/other-user-id/onboarding/foreign',
        ],
      },
    });
    assert.equal(cleanupRes.status, 200);
    const cleanupData = cleanupRes.json.data as {
      deletedCount: number;
      deletedIds: string[];
      failedIds: string[];
      protectedIds: string[];
    };
    assert.equal(cleanupData.deletedCount, cleanupData.deletedIds.length);
    assert.equal(cleanupData.deletedIds.length + cleanupData.failedIds.length, 1);
    assert.deepEqual(cleanupData.protectedIds, [latestMediaItem.publicId]);

    // 10. Partial provider failure & skipped_unconfigured in cleanup returns accurate deletedIds vs failedIds
    const prevStorage = getStorageService();
    setStorageService({
      ...prevStorage,
      deleteAsset: async (publicId) => {
        if (publicId.endsWith('/fail-asset')) {
          return { publicId, status: 'failed' };
        }
        if (publicId.endsWith('/unconfigured-asset')) {
          return { publicId, status: 'skipped_unconfigured' };
        }
        if (publicId.endsWith('/missing-asset')) {
          return { publicId, status: 'not_found' };
        }
        return { publicId, status: 'deleted' };
      },
    });
    try {
      const partialCleanupRes = await requestJson('/api/v1/profile/media/cleanup', {
        method: 'POST',
        token,
        body: {
          publicIds: [
            `users/${userId}/onboarding/ok-asset`,
            `users/${userId}/onboarding/missing-asset`,
            `users/${userId}/onboarding/fail-asset`,
            `users/${userId}/onboarding/unconfigured-asset`,
            latestMediaItem.publicId,
          ],
        },
      });
      assert.equal(partialCleanupRes.status, 200);
      const partialData = partialCleanupRes.json.data as {
        deletedCount: number;
        deletedIds: string[];
        failedIds: string[];
        protectedIds: string[];
      };
      assert.equal(partialData.deletedCount, 2);
      assert.deepEqual(partialData.deletedIds, [
        `users/${userId}/onboarding/ok-asset`,
        `users/${userId}/onboarding/missing-asset`,
      ]);
      assert.deepEqual(partialData.failedIds, [
        `users/${userId}/onboarding/fail-asset`,
        `users/${userId}/onboarding/unconfigured-asset`,
      ]);
      assert.deepEqual(partialData.protectedIds, [latestMediaItem.publicId]);
    } finally {
      setStorageService(prevStorage);
    }
  });
});
