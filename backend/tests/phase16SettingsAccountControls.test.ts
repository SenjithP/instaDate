import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { after, before, describe, it, mock } from 'node:test';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { initCache } from '../src/config/cache.js';
import { runAllProximityJobs } from '../src/jobs/proximityJobs.js';
import { clearLocalTestMailbox, getEmailProvider, getLocalTestMailbox } from '../src/modules/auth/providers/email.provider.js';
import { DataExportRequestModel } from '../src/modules/exports/export.model.js';
import { MatchModel } from '../src/modules/matches/match.model.js';
import { MeetupModel } from '../src/modules/meetups/meetup.model.js';
import {
  exportRepository,
  processPendingExports,
} from '../src/modules/exports/export.worker.js';
import { BlockModel } from '../src/modules/safety/block.model.js';
import { TrustedContactModel } from '../src/modules/safety/trustedContact.model.js';
import { EmergencyContactModel } from '../src/modules/emergencyContact/emergencyContact.model.js';
import { radarRepository } from '../src/modules/radar/radar.repository.js';
import { processPendingAccountDeletions } from '../src/modules/settings/accountDeletion.worker.js';
import { settingsService } from '../src/modules/settings/settings.service.js';
import { UserModel } from '../src/modules/users/user.model.js';
import { userRepository } from '../src/modules/users/user.repository.js';
import { createApp } from '../src/server.js';
import { shouldSendNotification } from '../src/services/notificationPreferences.service.js';
import { isWithinQuietHours } from '../src/services/quietHours.service.js';
import { requestReauthOtp } from '../src/services/reauthentication.service.js';
import { getStorageService } from '../src/services/storage.service.js';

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
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = JSON.parse(text) as Record<string, unknown>;
  } catch {
    json = { raw: text };
  }
  return { status: res.status, json };
}

async function registerCompletedUser(
  email: string,
  password: string,
  gender: 'Man' | 'Women',
  interestedIn: 'Men' | 'Women' | 'Everyone'
) {
  const reg = await requestJson('/api/v1/auth/email/register', {
    method: 'POST',
    body: { email, password },
  });
  assert.equal(reg.status, 201);
  const data = reg.json.data as {
    tokens: { accessToken: string; refreshToken: string };
    user: { id: string };
  };
  const userId = data.user.id;
  await UserModel.updateOne(
    { _id: userId },
    {
      $set: {
        displayName: email.split('@')[0],
        dateOfBirth: new Date('1996-05-15'),
        gender,
        interestedIn,
        isActive: true,
        isProfileComplete: true,
        isPhotoVerified: true,
        isAgeVerified: true,
        isOnboardingComplete: true,
        onboardingStep: 'ONBOARDING_COMPLETED',
        communityRulesAcceptedAt: new Date(),
        permissionsComplete: true,
        geoLocation: { type: 'Point', coordinates: [77.5946, 12.9716] },
        geoLocationUpdatedAt: new Date(),
        media: [
          {
            slotIndex: 0,
            publicId: `users/${userId}/onboarding/slot-0`,
            url: `https://res.cloudinary.com/demo/image/upload/users/${userId}/onboarding/slot-0.jpg`,
            type: 'image',
            mimeType: 'image/jpeg',
            sizeBytes: 1024,
          },
        ],
      },
    }
  );
  return { userId, token: data.tokens.accessToken, refreshToken: data.tokens.refreshToken };
}

describe('Phase 16 — Settings, Privacy, Quiet Hours, Accessibility, Export, Delete & Logout', () => {
  before(async () => {
    mongod = await MongoMemoryServer.create();
    process.env.MONGODB_URI = mongod.getUri();
    process.env.NODE_ENV = 'test';
    await mongoose.connect(process.env.MONGODB_URI);
    await DataExportRequestModel.syncIndexes();
    await initCache();

    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as { port: number };
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await mongoose.disconnect();
    await mongod.stop();
  });

  it('16A: persists privacy, separated notifications, quiet hours, accessibility & rejects invalid inputs', async () => {
    const u1 = await registerCompletedUser('p16-settings@example.com', 'Password!123', 'Man', 'Women');

    const patchRes = await requestJson('/api/v1/settings', {
      method: 'PATCH',
      token: u1.token,
      body: {
        notifications: {
          matches: true,
          invites: false,
          messages: true,
          promotions: true,
          quietHours: {
            enabled: true,
            startHour: 22,
            startMinute: 0,
            endHour: 7,
            endMinute: 0,
            timezone: 'Asia/Kolkata',
          },
        },
        privacy: {
          hideDistance: true,
          invisibleMode: true,
          visibility: 'contacts-only',
          showLastActive: true,
        },
        accessibility: {
          reducedMotion: true,
          textSize: 'large',
          highContrast: true,
          hapticsEnabled: false,
        },
      },
    });
    assert.equal(patchRes.status, 200);

    const getRes = await requestJson('/api/v1/settings', { token: u1.token });
    assert.equal(getRes.status, 200);
    const s = (getRes.json.data as { settings: Record<string, unknown> }).settings as {
      notifications: {
        matches: boolean;
        invites: boolean;
        promotions: boolean;
        quietHours: { enabled: boolean; startHour: number; endHour: number; timezone: string };
      };
      privacy: {
        hideDistance: boolean;
        incognito: boolean;
        invisibleMode: boolean;
        visibility: string;
        showLastActive: boolean;
      };
      accessibility: {
        reducedMotion: boolean;
        textSize: string;
        highContrast: boolean;
        hapticsEnabled: boolean;
      };
    };

    assert.equal(s.notifications.matches, true);
    assert.equal(s.notifications.invites, false);
    assert.equal(s.notifications.promotions, true);
    assert.equal(s.notifications.quietHours.enabled, true);
    assert.equal(s.notifications.quietHours.timezone, 'Asia/Kolkata');
    assert.equal(s.privacy.hideDistance, true);
    assert.equal(s.privacy.invisibleMode, true);
    assert.equal(s.privacy.incognito, true);
    assert.equal(s.privacy.visibility, 'contacts-only');
    assert.equal(s.privacy.showLastActive, true);
    assert.equal(s.accessibility.reducedMotion, true);
    assert.equal(s.accessibility.textSize, 'large');
    assert.equal(s.accessibility.highContrast, true);
    assert.equal(s.accessibility.hapticsEnabled, false);

    // Unsupported textSize rejected
    const badTextSize = await requestJson('/api/v1/settings', {
      method: 'PATCH',
      token: u1.token,
      body: { accessibility: { textSize: 'huge' } },
    });
    assert.equal(badTextSize.status, 400);

    // Overnight quiet hours (22:00 -> 07:00) & emergency bypass unit check
    // 23:30 UTC -> 05:00 Asia/Kolkata (within 22:00-07:00)
    assert.equal(
      isWithinQuietHours(
        { enabled: true, startHour: 22, startMinute: 0, endHour: 7, endMinute: 0, timezone: 'UTC' },
        new Date('2026-12-21T23:30:00Z')
      ),
      true
    );
    assert.equal(
      isWithinQuietHours(
        { enabled: true, startHour: 22, startMinute: 0, endHour: 7, endMinute: 0, timezone: 'UTC' },
        new Date('2026-12-21T12:00:00Z')
      ),
      false
    );
    const mockPeer = {
      isActive: true,
      pushToken: 'ExponentPushToken[abc]',
      settings: {
        notifications: {
          matches: true,
          invites: false,
          messages: true,
          promotions: false,
          mutedMatchIds: [],
          quietHours: { enabled: true, startHour: 22, startMinute: 0, endHour: 7, endMinute: 0, timezone: 'UTC' },
        },
        privacy: { hideAge: false, hideDistance: false, incognito: false, visibility: 'public' as const, showLastActive: false },
      },
    };
    assert.equal(
      shouldSendNotification(mockPeer, 'messages', { now: new Date('2026-12-21T23:30:00Z') }),
      false
    );
    assert.equal(
      shouldSendNotification(mockPeer, 'emergency', { now: new Date('2026-12-21T23:30:00Z') }),
      true
    );
  });

  it('16B: enforces session-scoped logout, idempotent unblock, reauth-gated export & account deletion', async () => {
    const pw = 'Password!123';
    const u1 = await registerCompletedUser('p16-auth@example.com', pw, 'Women', 'Men');
    const u2 = await registerCompletedUser('p16-peer@example.com', pw, 'Man', 'Women');

    // Login second device for u1
    const login2 = await requestJson('/api/v1/auth/email/login', {
      method: 'POST',
      body: { email: 'p16-auth@example.com', password: pw },
    });
    assert.equal(login2.status, 200);
    const dev2Token = (login2.json.data as { tokens: { accessToken: string } }).tokens.accessToken;

    // Logout Device 1 WITHOUT refreshToken body -> must NOT revoke Device 2
    const logout1 = await requestJson('/api/v1/auth/logout', {
      method: 'POST',
      token: u1.token,
      body: {},
    });
    assert.equal(logout1.status, 200);

    const dev1After = await requestJson('/api/v1/settings', { token: u1.token });
    assert.equal(dev1After.status, 401);
    const dev2After = await requestJson('/api/v1/settings', { token: dev2Token });
    assert.equal(dev2After.status, 200);

    // Block + idempotent unblock
    const blockRes = await requestJson('/api/v1/safety/block', {
      method: 'POST',
      token: dev2Token,
      body: { targetUserId: u2.userId, reason: 'Testing' },
    });
    assert.equal(blockRes.status, 201);

    const unblock1 = await requestJson(`/api/v1/safety/blocked/${u2.userId}`, {
      method: 'DELETE',
      token: dev2Token,
    });
    assert.equal(unblock1.status, 200);
    const unblock2 = await requestJson(`/api/v1/safety/blocked/${u2.userId}`, {
      method: 'DELETE',
      token: dev2Token,
    });
    assert.equal(unblock2.status, 200);
    assert.equal((unblock2.json.data as { alreadyUnblocked: boolean }).alreadyUnblocked, true);

    // Reauth wrong password rejected
    const badReauth = await requestJson('/api/v1/auth/reauthenticate', {
      method: 'POST',
      token: dev2Token,
      body: { action: 'EXPORT_DATA', password: 'WrongPassword!' },
    });
    assert.equal(badReauth.status, 403);

    // Export Data requires valid EXPORT_DATA reauthToken
    const exportReauth = await requestJson('/api/v1/auth/reauthenticate', {
      method: 'POST',
      token: dev2Token,
      body: { action: 'EXPORT_DATA', password: pw },
    });
    assert.equal(exportReauth.status, 200);
    const exportToken = (exportReauth.json.data as { reauthToken: string }).reauthToken;

    // Action mismatch: EXPORT_DATA token cannot delete account
    const mismatchDelete = await requestJson('/api/v1/settings/account', {
      method: 'DELETE',
      token: dev2Token,
      body: { reauthToken: exportToken },
    });
    assert.equal(mismatchDelete.status, 403);

    // Export request succeeds & excludes secrets; u2 cannot download u1's export
    const exportReq = await requestJson('/api/v1/exports', {
      method: 'POST',
      token: dev2Token,
      body: { reauthToken: exportToken },
    });
    assert.equal(exportReq.status, 201);
    const exportId = (exportReq.json.data as { exportId: string }).exportId;
    await processPendingExports();

    const foreignDownload = await requestJson(`/api/v1/exports/${exportId}/download`, {
      token: u2.token,
    });
    assert.equal(foreignDownload.status, 403);

    let ownerDownload = await requestJson(`/api/v1/exports/${exportId}/download`, {
      token: dev2Token,
    });
    for (let i = 0; i < 10 && ownerDownload.status === 404; i += 1) {
      await new Promise((r) => setTimeout(r, 50));
      ownerDownload = await requestJson(`/api/v1/exports/${exportId}/download`, {
        token: dev2Token,
      });
    }
    assert.equal(ownerDownload.status, 200);
    assert.equal('passwordHash' in ownerDownload.json, false);

    // Expired export returns 410
    await exportRepository.updateById(exportId, { status: 'EXPIRED' });
    const expiredDownload = await requestJson(`/api/v1/exports/${exportId}/download`, {
      token: dev2Token,
    });
    assert.equal(expiredDownload.status, 410);

    // Delete account without reauthToken rejected
    const noReauthDelete = await requestJson('/api/v1/settings/account', {
      method: 'DELETE',
      token: dev2Token,
      body: { exitReason: 'Leaving' },
    });
    assert.equal(noReauthDelete.status, 400);

    // Valid DELETE_ACCOUNT reauth + deletion persists exitReason & invalidates session
    const delReauth = await requestJson('/api/v1/auth/reauthenticate', {
      method: 'POST',
      token: dev2Token,
      body: { action: 'DELETE_ACCOUNT', password: pw },
    });
    assert.equal(delReauth.status, 200);
    const delToken = (delReauth.json.data as { reauthToken: string }).reauthToken;

    const delRes = await requestJson('/api/v1/settings/account', {
      method: 'DELETE',
      token: dev2Token,
      body: { reauthToken: delToken, exitReason: 'Found my match' },
    });
    assert.equal(delRes.status, 200);
    assert.equal((delRes.json.data as { gracePeriodDays: number }).gracePeriodDays, 30);

    const deletedDoc = await UserModel.findById(u1.userId).lean();
    assert.equal(deletedDoc?.isActive, false);
    assert.equal(deletedDoc?.accountDeletion?.status, 'PENDING_DELETION');
    assert.equal(deletedDoc?.accountDeletion?.exitReason, 'Found my match');

    const postDeleteCall = await requestJson('/api/v1/settings', { token: dev2Token });
    assert.equal(postDeleteCall.status, 401);
  });

  it('enforces showLastActive in Discover, OTP reauth, atomic reauthToken, async export TTL & 30-day account purge', async () => {
    const pw = 'StrongPass!123';
    const viewer = await registerCompletedUser('p16-viewer@example.com', pw, 'Man', 'Women');
    const candidate = await registerCompletedUser('p16-candidate@example.com', pw, 'Women', 'Men');
    await UserModel.updateMany(
      { _id: { $in: [viewer.userId, candidate.userId] } },
      {
        $set: {
          lastLoginAt: new Date(),
          geoLocation: { type: 'Point', coordinates: [77.5946, 12.9716] },
          geoLocationUpdatedAt: new Date(),
        },
      }
    );
    await requestJson('/api/v1/settings', {
      method: 'PATCH',
      token: candidate.token,
      body: { privacy: { showLastActive: true } },
    });
    const nowLoc = new Date();
    await radarRepository.upsertLocation({
      userId: viewer.userId,
      fuzzedLat: 12.97,
      fuzzedLng: 77.59,
      exactLat: 12.9716,
      exactLng: 77.5946,
      accuracyMeters: 15,
      capturedAt: nowLoc,
      geohash: 'tdr1y',
      updatedAt: nowLoc,
    });
    await radarRepository.upsertLocation({
      userId: candidate.userId,
      fuzzedLat: 12.97,
      fuzzedLng: 77.59,
      exactLat: 12.972,
      exactLng: 77.595,
      accuracyMeters: 15,
      capturedAt: nowLoc,
      geohash: 'tdr1y',
      updatedAt: nowLoc,
    });

    // showLastActive = true returns non-null lastActiveAt
    const discVisible = await requestJson('/api/v1/discover?lat=12.9716&lng=77.5946', {
      token: viewer.token,
    });
    assert.equal(discVisible.status, 200, JSON.stringify(discVisible.json));
    const cards1 = ((discVisible.json.data as { profiles?: Array<{ id: string; lastActiveAt: string | null }> })?.profiles ?? []);
    const candCard1 = cards1.find((c) => c.id === candidate.userId);
    assert.ok(candCard1?.lastActiveAt, 'lastActiveAt should be visible when showLastActive is true');

    // showLastActive = false hides lastActiveAt
    const hidePatch = await requestJson('/api/v1/settings', {
      method: 'PATCH',
      token: candidate.token,
      body: { privacy: { showLastActive: false } },
    });
    assert.equal(hidePatch.status, 200);

    const discHidden = await requestJson('/api/v1/discover?lat=12.9716&lng=77.5946', {
      token: viewer.token,
    });
    assert.equal(discHidden.status, 200, JSON.stringify(discHidden.json));
    const cards2 = ((discHidden.json.data as { profiles?: Array<{ id: string; lastActiveAt: string | null }> })?.profiles ?? []);
    const candCard2 = cards2.find((c) => c.id === candidate.userId);
    assert.equal(candCard2?.lastActiveAt ?? null, null);

    // Passwordless OTP reauth flow
    const otpUser = await registerCompletedUser('p16-otp@example.com', pw, 'Man', 'Everyone');
    await UserModel.updateOne({ _id: otpUser.userId }, { $unset: { passwordHash: 1 } });
    const reqOtp = await requestJson('/api/v1/auth/reauthenticate/request-otp', {
      method: 'POST',
      token: otpUser.token,
      body: { action: 'EXPORT_DATA' },
    });
    assert.equal(reqOtp.status, 200);
    const otpCode = (reqOtp.json.data as { devOtp?: string }).devOtp;
    assert.ok(otpCode && otpCode.length >= 6);

    const otpReauth = await requestJson('/api/v1/auth/reauthenticate', {
      method: 'POST',
      token: otpUser.token,
      body: { action: 'EXPORT_DATA', otpCode },
    });
    assert.equal(otpReauth.status, 200);
    const otpToken = (otpReauth.json.data as { reauthToken: string }).reauthToken;

    // Concurrent use of the same reauthToken allows only 1 success and rejects the duplicate with 403
    const [expA, expB] = await Promise.all([
      requestJson('/api/v1/exports', {
        method: 'POST',
        token: otpUser.token,
        body: { reauthToken: otpToken },
      }),
      requestJson('/api/v1/exports', {
        method: 'POST',
        token: otpUser.token,
        body: { reauthToken: otpToken },
      }),
    ]);
    const statuses = [expA.status, expB.status].sort();
    assert.deepEqual(statuses, [201, 403]);
    const createdExp = expA.status === 201 ? expA : expB;
    const createdExportId = (createdExp.json.data as { exportId: string }).exportId;

    // Process pending export and verify download + expireAndClearPayloads
    await processPendingExports();
    let readyDl = await requestJson(`/api/v1/exports/${createdExportId}/download`, {
      token: otpUser.token,
    });
    for (let i = 0; i < 10 && readyDl.status === 404; i += 1) {
      await new Promise((r) => setTimeout(r, 50));
      readyDl = await requestJson(`/api/v1/exports/${createdExportId}/download`, {
        token: otpUser.token,
      });
    }
    assert.equal(readyDl.status, 200);

    await exportRepository.updateById(createdExportId, {
      expiresAt: new Date(Date.now() - 60_000),
    });
    const clearedCount = await exportRepository.expireAndClearPayloads(new Date());
    assert.ok(clearedCount >= 1);

    // Delete ordering safety: if softDeleteById fails, storageService.deleteAsset must NOT run
    const delOtpReq1 = await requestJson('/api/v1/auth/reauthenticate/request-otp', {
      method: 'POST',
      token: otpUser.token,
      body: { action: 'DELETE_ACCOUNT' },
    });
    assert.equal(delOtpReq1.status, 200);
    const delOtpRes1 = await requestJson('/api/v1/auth/reauthenticate', {
      method: 'POST',
      token: otpUser.token,
      body: {
        action: 'DELETE_ACCOUNT',
        otpCode: (delOtpReq1.json.data as { devOtp: string }).devOtp,
      },
    });
    assert.equal(delOtpRes1.status, 200);
    const delReauthToken1 = (delOtpRes1.json.data as { reauthToken: string }).reauthToken;

    const deleteAssetSpy = mock.method(getStorageService(), 'deleteAsset', async () => ({
      publicId: 'mock',
      status: 'deleted' as const,
    }));
    const softDeleteSpy = mock.method(userRepository, 'softDeleteById', async () => {
      throw new Error('simulated db outage');
    });
    const failedDelRes = await requestJson('/api/v1/settings/account', {
      method: 'DELETE',
      token: otpUser.token,
      body: { reauthToken: delReauthToken1, exitReason: 'db failure test' },
    });
    assert.equal(failedDelRes.status, 500);
    assert.equal(deleteAssetSpy.mock.callCount(), 0);
    softDeleteSpy.mock.restore();

    // 30-day permanent purge via runAllProximityJobs preserves Block safety records
    await BlockModel.create({
      actorUserId: otpUser.userId,
      targetUserId: candidate.userId,
      reason: 'Harassment',
    });
    const delOtpReq2 = await requestJson('/api/v1/auth/reauthenticate/request-otp', {
      method: 'POST',
      token: otpUser.token,
      body: { action: 'DELETE_ACCOUNT' },
    });
    assert.equal(delOtpReq2.status, 200);
    const delOtpRes2 = await requestJson('/api/v1/auth/reauthenticate', {
      method: 'POST',
      token: otpUser.token,
      body: {
        action: 'DELETE_ACCOUNT',
        otpCode: (delOtpReq2.json.data as { devOtp: string }).devOtp,
      },
    });
    assert.equal(delOtpRes2.status, 200);
    const delReauthToken2 = (delOtpRes2.json.data as { reauthToken: string }).reauthToken;

    const delRes2 = await requestJson('/api/v1/settings/account', {
      method: 'DELETE',
      token: otpUser.token,
      body: { reauthToken: delReauthToken2, exitReason: 'Done testing' },
    });
    assert.equal(delRes2.status, 200);
    const contact = { userId: otpUser.userId, name: 'Fixture', phone: '+12025550137' };
    await TrustedContactModel.collection.insertOne({ ...contact });
    await EmergencyContactModel.collection.insertOne({ ...contact });
    await UserModel.updateOne(
      { _id: otpUser.userId },
      {
        $set: {
          'accountDeletion.purgeAfterAt': new Date(Date.now() - 60_000),
          interestedIn: 'Women',
          intentions: ['Instant'],
          availabilityWindow: 'NOW',
          avatarUrl: 'https://example.invalid/old.png',
        },
      }
    );
    await runAllProximityJobs();
    deleteAssetSpy.mock.restore();

    const purgedUser = await UserModel.findById(otpUser.userId).lean();
    assert.equal(purgedUser?.displayName, 'Deleted User');
    assert.equal(purgedUser?.email ?? null, null);
    assert.equal(purgedUser?.accountDeletion?.status, 'PURGED');
    assert.equal(purgedUser?.accountDeletion?.exitReason, undefined);
    assert.ok(purgedUser?.accountDeletion?.personalDataClearedAt);
    for (const field of ['interestedIn', 'intentions', 'relationshipStructure', 'reciprocalPreferences',
      'availabilityWindow', 'avatarUrl', 'permissions', 'discoveryFilters']) {
      assert.equal(Object.hasOwn(purgedUser!, field), false, field);
    }
    assert.equal(await TrustedContactModel.countDocuments({ userId: otpUser.userId }), 0);
    assert.equal(await EmergencyContactModel.countDocuments({ userId: otpUser.userId }), 0);
    await UserModel.updateOne({ _id: otpUser.userId }, {
      $unset: { 'accountDeletion.personalDataClearedAt': 1 }, $set: { intentions: ['Instant'] },
    });
    await processPendingAccountDeletions();
    assert.equal((await UserModel.findById(otpUser.userId).lean())?.intentions, undefined);

    const preservedBlock = await BlockModel.findOne({
      actorUserId: otpUser.userId,
      targetUserId: candidate.userId,
    }).lean();
    assert.ok(preservedBlock, 'Block safety record must survive 30-day account purge');
  });

  it('covers OTP delivery failure/rollback, concurrent export uniqueness, interrupted export lease recovery, deletion batching & quiet-hours boundary', async () => {
    const pw = 'StrongPass!123';
    const u = await registerCompletedUser('p16-adv@example.com', pw, 'Man', 'Women');
    await UserModel.updateOne({ _id: u.userId }, { $unset: { passwordHash: 1 } });

    // 1. Quiet-hours emergency vs safety_reminder boundary
    const qhUser = {
      isActive: true,
      pushToken: 'ExponentPushToken[qh]',
      settings: {
        notifications: {
          matches: true,
          invites: true,
          messages: true,
          promotions: false,
          mutedMatchIds: [],
          quietHours: { enabled: true, start: '22:00', end: '07:00', timezone: 'UTC' },
        },
        privacy: {
          hideAge: false,
          hideDistance: false,
          incognito: false,
          invisibleMode: false,
          visibility: 'public' as const,
          showLastActive: true,
        },
        verifiedOnly: false,
        womenFirstOnly: false,
      },
    };
    const insideQuiet = new Date('2026-12-21T23:30:00Z');
    const outsideQuiet = new Date('2026-12-21T12:00:00Z');
    assert.equal(shouldSendNotification(qhUser, 'safety_reminder', { now: insideQuiet }), false);
    assert.equal(shouldSendNotification(qhUser, 'safety_reminder', { now: outsideQuiet }), true);
    assert.equal(shouldSendNotification(qhUser, 'emergency', { now: insideQuiet }), true);

    // 2. OTP delivery failure rolls back OTP challenge, and resend delivers via email provider
    clearLocalTestMailbox();
    const origSendOtp = getEmailProvider().sendOtp;
    assert.ok(typeof origSendOtp === 'function');
    const emailProto = Object.getPrototypeOf(getEmailProvider()) as { sendOtp: (e: string, c: string) => Promise<void> };
    const failSpy = mock.method(emailProto, 'sendOtp', async () => {
      throw new Error('SMTP down');
    });
    await assert.rejects(requestReauthOtp(u.userId, 'EXPORT_DATA'), /SMTP down/);
    failSpy.mock.restore();

    // Retrying with wrong OTP after rollback fails with REAUTH_OTP_EXPIRED (403)
    const staleTry = await requestJson('/api/v1/auth/reauthenticate', {
      method: 'POST',
      token: u.token,
      body: { action: 'EXPORT_DATA', otpCode: '000000' },
    });
    assert.equal(staleTry.status, 403);

    // Resend succeeds and delivers via email provider
    const sendSpy = mock.method(emailProto, 'sendOtp');
    const sentRes = await requestReauthOtp(u.userId, 'EXPORT_DATA');
    assert.equal(sentRes.sent, true);
    assert.equal(sendSpy.mock.callCount(), 1);
    assert.equal(sendSpy.mock.calls[0]?.arguments[0], 'p16-adv@example.com');
    assert.equal(sendSpy.mock.calls[0]?.arguments[1], sentRes.devOtp);
    sendSpy.mock.restore();

    // 3. Concurrent export requests with separate valid tokens produce ONE active export job
    const tok1 = (
      await requestJson('/api/v1/auth/reauthenticate', {
        method: 'POST',
        token: u.token,
        body: { action: 'EXPORT_DATA', otpCode: sentRes.devOtp },
      })
    ).json.data as { reauthToken: string };
    const sentRes2 = await requestReauthOtp(u.userId, 'EXPORT_DATA');
    const tok2 = (
      await requestJson('/api/v1/auth/reauthenticate', {
        method: 'POST',
        token: u.token,
        body: { action: 'EXPORT_DATA', otpCode: sentRes2.devOtp },
      })
    ).json.data as { reauthToken: string };

    const [cExp1, cExp2] = await Promise.all([
      requestJson('/api/v1/exports', {
        method: 'POST',
        token: u.token,
        body: { reauthToken: tok1.reauthToken },
      }),
      requestJson('/api/v1/exports', {
        method: 'POST',
        token: u.token,
        body: { reauthToken: tok2.reauthToken },
      }),
    ]);
    assert.equal(cExp1.status, 201);
    assert.equal(cExp2.status, 201);
    const activeId = (cExp1.json.data as { exportId: string }).exportId;
    assert.equal((cExp2.json.data as { exportId: string }).exportId, activeId);

    // Wait for initial async export job to finish cleanly before simulating interrupted lease
    for (let i = 0; i < 15; i += 1) {
      const cur = await DataExportRequestModel.findById(activeId).lean();
      if (cur?.status === 'READY') break;
      await new Promise((r) => setTimeout(r, 30));
    }

    // 4. Interrupted PROCESSING export job with expired lease is reclaimed and completes
    await DataExportRequestModel.updateOne(
      { _id: activeId },
      {
        $set: {
          status: 'PROCESSING',
          attempts: 1,
          processingLeaseExpiresAt: new Date(Date.now() - 10_000),
        },
      }
    );
    await processPendingExports();
    const reclaimed = await DataExportRequestModel.findById(activeId).lean();
    assert.equal(reclaimed?.status, 'READY');

    // Bounded retries exhausted on stale lease -> FAILED
    await DataExportRequestModel.updateOne(
      { _id: activeId },
      {
        $set: {
          status: 'PROCESSING',
          attempts: 3,
          processingLeaseExpiresAt: new Date(Date.now() - 10_000),
        },
      }
    );
    await processPendingExports();
    const exhausted = await DataExportRequestModel.findById(activeId).lean();
    assert.equal(exhausted?.status, 'FAILED');

    // 5. Account deletion batching skips >50 grace-period accounts & purges eligible expired ones
    const graceDocs = Array.from({ length: 55 }, (_, i) => ({
      email: `grace-${i}-${Date.now()}@example.com`,
      displayName: `Grace ${i}`,
      isActive: false,
      isPaused: true,
      deletedAt: new Date(),
      accountDeletion: {
        status: 'PENDING_DELETION',
        requestedAt: new Date(),
        purgeAfterAt: new Date(Date.now() + 20 * 24 * 60 * 60 * 1000),
        pendingMediaCleanup: [],
      },
    }));
    await UserModel.insertMany(graceDocs);
    const dueUser = await UserModel.create({
      email: `due-${Date.now()}@example.com`,
      displayName: 'Due Purge',
      isActive: false,
      isPaused: true,
      deletedAt: new Date(Date.now() - 31 * 24 * 60 * 60 * 1000),
      accountDeletion: {
        status: 'PENDING_DELETION',
        requestedAt: new Date(Date.now() - 31 * 24 * 60 * 60 * 1000),
        purgeAfterAt: new Date(Date.now() - 60_000),
        pendingMediaCleanup: [],
      },
    });
    const batchRes = await processPendingAccountDeletions(new Date(), { batchSize: 10 });
    assert.equal(batchRes.purged, 1);
    const purgedDue = await UserModel.findById(dueUser._id).lean();
    assert.equal(purgedDue?.accountDeletion?.status, 'PURGED');
    assert.equal(purgedDue?.displayName, 'Deleted User');
  });

  it('verifies pause during active discovery, blocked restart, chat continuity, unblock non-restoration & worker fairness under persistent failures', async () => {
    const pw = 'StrongPass!123';
    const pA = await registerCompletedUser('p16-pause-a@example.com', pw, 'Man', 'Women');
    const pB = await registerCompletedUser('p16-pause-b@example.com', pw, 'Women', 'Men');
    await UserModel.updateMany(
      { _id: { $in: [pA.userId, pB.userId] } },
      {
        $set: {
          intentions: ['Coffee'],
          relationshipStructure: 'Monogamy',
          reciprocalPreferences: ['Monogamy'],
        },
      }
    );

    const nowLoc = new Date();
    for (const u of [pA, pB]) {
      await radarRepository.upsertLocation({
        userId: u.userId,
        fuzzedLat: 12.97,
        fuzzedLng: 77.59,
        exactLat: 12.9716,
        exactLng: 77.5946,
        accuracyMeters: 15,
        capturedAt: nowLoc,
        geohash: 'tdr1y',
        updatedAt: nowLoc,
      });
    }

    // Create an active match + meetup with mutual compass consent between pA and pB
    const pairKey = [pA.userId, pB.userId].sort().join(':');
    const matchDoc = await MatchModel.create({
      users: [pA.userId, pB.userId].sort(),
      userPairKey: pairKey,
      status: 'CONFIRMED',
      confirmedAt: new Date(),
    });
    const meetupDoc = await MeetupModel.create({
      matchId: matchDoc._id.toString(),
      users: [pA.userId, pB.userId].sort(),
      venueId: 'place-p16',
      venueName: 'Blue Bottle Coffee',
      venueAddress: '123 Main St',
      lat: 12.9716,
      lng: 77.5946,
      status: 'CONFIRMED',
    });
    const consentA = await requestJson(`/api/v1/matches/${matchDoc._id.toString()}/location-consent`, {
      method: 'POST',
      token: pA.token,
      body: { enabled: true, durationMinutes: 30 },
    });
    assert.equal(consentA.status, 200);
    const consentB = await requestJson(`/api/v1/matches/${matchDoc._id.toString()}/location-consent`, {
      method: 'POST',
      token: pB.token,
      body: { enabled: true, durationMinutes: 30 },
    });
    assert.equal(consentB.status, 200);
    const consentBData = consentB.json.data as { active?: boolean; myConsent?: boolean; peerConsent?: boolean };
    assert.equal(consentBData.active, true);
    assert.equal(consentBData.myConsent, true);
    assert.equal(consentBData.peerConsent, true);

    const consentStatusBeforeBlk = await requestJson(
      `/api/v1/matches/${matchDoc._id.toString()}/location-consent`,
      { token: pA.token }
    );
    assert.equal(consentStatusBeforeBlk.status, 200);
    assert.equal((consentStatusBeforeBlk.json.data as { active?: boolean }).active, true);

    // pA starts discovery, then pauses account
    const startDisc = await requestJson('/api/v1/discovery/start', {
      method: 'POST',
      token: pA.token,
      body: { lat: 12.9716, lng: 77.5946, accuracyMeters: 15, capturedAt: new Date().toISOString() },
    });
    assert.equal(startDisc.status, 200);

    const pauseRes = await requestJson('/api/v1/settings', {
      method: 'PATCH',
      token: pA.token,
      body: { isPaused: true },
    });
    assert.equal(pauseRes.status, 200);

    // Paused user cannot restart discovery or browse feed (403 ACCOUNT_PAUSED)
    const restartDisc = await requestJson('/api/v1/discovery/start', {
      method: 'POST',
      token: pA.token,
      body: { lat: 12.9716, lng: 77.5946, accuracyMeters: 15, capturedAt: new Date().toISOString() },
    });
    assert.equal(restartDisc.status, 403);
    const browseWhilePaused = await requestJson('/api/v1/discover?lat=12.9716&lng=77.5946', {
      token: pA.token,
    });
    assert.equal(browseWhilePaused.status, 403);

    // Existing chat continuity remains intact while paused
    const msgSend = await requestJson(`/api/v1/chats/${matchDoc._id.toString()}/messages`, {
      method: 'POST',
      token: pA.token,
      body: { text: 'Still on for coffee?' },
    });
    assert.equal(msgSend.status, 201);

    // Resume pA, then block pB -> match & compass consent revoked; unblock pB -> neither restored
    await requestJson('/api/v1/settings', {
      method: 'PATCH',
      token: pA.token,
      body: { isPaused: false },
    });
    const blkRes = await requestJson('/api/v1/safety/block', {
      method: 'POST',
      token: pA.token,
      body: { targetUserId: pB.userId, reason: 'Uncomfortable' },
    });
    assert.equal(blkRes.status, 201);

    const afterBlkMatch = await MatchModel.findById(matchDoc._id).lean();
    assert.equal(afterBlkMatch?.status, 'UNMATCHED');
    assert.equal(Object.keys(afterBlkMatch?.locationConsent ?? {}).length, 0);
    const consentAfterBlk = await requestJson(
      `/api/v1/matches/${matchDoc._id.toString()}/location-consent`,
      { token: pA.token }
    );
    assert.equal(consentAfterBlk.status, 403);

    const unblkRes = await requestJson(`/api/v1/safety/blocked/${pB.userId}`, {
      method: 'DELETE',
      token: pA.token,
    });
    assert.equal(unblkRes.status, 200);

    const afterUnblkMatch = await MatchModel.findById(matchDoc._id).lean();
    assert.equal(afterUnblkMatch?.status, 'UNMATCHED');
    assert.equal(Object.keys(afterUnblkMatch?.locationConsent ?? {}).length, 0);
    const consentAfterUnblk = await requestJson(
      `/api/v1/matches/${matchDoc._id.toString()}/location-consent`,
      { token: pA.token }
    );
    assert.equal(consentAfterUnblk.status, 400);
    const regrantAfterUnblk = await requestJson(
      `/api/v1/matches/${matchDoc._id.toString()}/location-consent`,
      {
        method: 'POST',
        token: pA.token,
        body: { enabled: true, durationMinutes: 30 },
      }
    );
    assert.equal(regrantAfterUnblk.status, 400);

    // Worker fairness under persistent cleanup failures:
    // Create 4 failing accounts with pending media BEFORE 1 healthy expired account.
    const baseTime = new Date();
    const failIds: string[] = [];
    for (let i = 0; i < 4; i += 1) {
      const fUser = await UserModel.create({
        email: `fail-fair-${i}-${Date.now()}@example.com`,
        displayName: `Fail Fair ${i}`,
        isActive: false,
        isPaused: true,
        deletedAt: baseTime,
        accountDeletion: {
          status: 'PENDING_DELETION',
          requestedAt: baseTime,
          purgeAfterAt: new Date(baseTime.getTime() - 60_000),
          pendingMediaCleanup: [`bad/asset-${i}`],
        },
      });
      failIds.push(fUser._id.toString());
    }
    const laterHealthy = await UserModel.create({
      email: `healthy-later-${Date.now()}@example.com`,
      displayName: 'Healthy Later',
      isActive: false,
      isPaused: true,
      deletedAt: baseTime,
      accountDeletion: {
        status: 'PENDING_DELETION',
        requestedAt: baseTime,
        purgeAfterAt: new Date(baseTime.getTime() - 60_000),
        pendingMediaCleanup: [],
      },
    });

    const failStorageSpy = mock.method(getStorageService(), 'deleteAsset', async () => ({
      publicId: 'bad',
      status: 'failed' as const,
    }));

    // Run 1 with batchSize=2, maxBatches=1 processes first 2 failing accounts and schedules backoff
    await processPendingAccountDeletions(baseTime, { batchSize: 2, maxBatches: 1 });
    const firstFailed = await UserModel.findById(failIds[0]).lean();
    assert.ok((firstFailed?.accountDeletion as { cleanupAttempts?: number })?.cleanupAttempts === 1);
    assert.ok((firstFailed?.accountDeletion as { nextCleanupAttemptAt?: Date })?.nextCleanupAttemptAt);

    // Run 2 with batchSize=2, maxBatches=2 advances cursor past failing accounts and purges laterHealthy
    await processPendingAccountDeletions(baseTime, { batchSize: 2, maxBatches: 2 });
    failStorageSpy.mock.restore();

    const laterPurged = await UserModel.findById(laterHealthy._id).lean();
    assert.equal(laterPurged?.accountDeletion?.status, 'PURGED');
    assert.equal(laterPurged?.displayName, 'Deleted User');
  });
});
