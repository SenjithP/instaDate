import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { after, before, describe, it } from 'node:test';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { io as ioClient, type Socket } from '../../frontend/node_modules/socket.io-client/build/esm/index.js';
import { initCache } from '../src/config/cache.js';
import { runDiscoveryExpirySweep } from '../src/jobs/proximityJobs.js';
import { MatchModel } from '../src/modules/matches/match.model.js';
import { DiscoverySessionModel } from '../src/modules/discovery/discoverySession.model.js';
import { VerificationRecordModel } from '../src/modules/kyc/verificationRecord.model.js';
import {
  resetPlaceValidatorForTests,
  setPlaceValidatorForTests,
} from '../src/modules/meetups/meetups.service.js';
import { radarService } from '../src/modules/radar/radar.service.js';
import { UserModel } from '../src/modules/users/user.model.js';
import { closeSocketServer, initSocketServer } from '../src/realtime/socket.js';
import { createApp } from '../src/server.js';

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

async function registerBareUser(email: string, password = 'ValidPassword!123') {
  const reg = await requestJson('/api/v1/auth/email/register', {
    method: 'POST',
    body: { email, password },
  });
  assert.equal(reg.status, 201);
  const data = reg.json.data as {
    user: { id: string };
    tokens: { accessToken: string };
  };
  return { userId: data.user.id, token: data.tokens.accessToken };
}

function utcIsoDateOffset(yearsAgo: number, daysOffset = 0): string {
  const now = new Date();
  const d = new Date(
    Date.UTC(
      now.getUTCFullYear() - yearsAgo,
      now.getUTCMonth(),
      now.getUTCDate() + daysOffset
    )
  );
  return d.toISOString().slice(0, 10);
}

describe('Phase 19 — Exact Acceptance Boundary Assertions', () => {
  before(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
    await MatchModel.syncIndexes();
    await VerificationRecordModel.syncIndexes();
    await initCache();
    setPlaceValidatorForTests(async (placeId) => ({
      placeId,
      name: 'Third Wave Coffee',
      address: 'Church Street, Bengaluru',
      lat: 12.974,
      lng: 77.601,
      provider: 'google_places',
      businessStatus: 'OPERATIONAL',
      openNow: true,
      hours: 'Open now',
    }));
    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        const port = typeof addr === 'object' && addr ? addr.port : 0;
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
    await initSocketServer(server);
  });

  after(async () => {
    resetPlaceValidatorForTests();
    await closeSocketServer();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await mongoose.disconnect();
    await mongod.stop();
  });

  it('TC-BND-001: rejects user 1 day below 18 UTC with 403 and sets isUnderageBlocked=true', async () => {
    const user = await registerBareUser(`bnd001-${Date.now()}@example.com`);
    const dob = utcIsoDateOffset(18, 1); // 1 day younger than 18
    const res = await requestJson('/api/v1/profile/onboarding', {
      method: 'PATCH',
      token: user.token,
      body: {
        name: 'Minor User',
        dateOfBirth: dob,
        gender: 'Women',
        interestedIn: 'Men',
      },
    });
    assert.equal(res.status, 403);
    const stored = await UserModel.findById(user.userId).lean();
    assert.equal(stored?.isUnderageBlocked, true);

    const rulesRes = await requestJson('/api/v1/profile/community-rules', {
      method: 'POST',
      token: user.token,
      body: { accepted: true },
    });
    assert.equal(rulesRes.status, 403);
  });

  it('TC-BND-002: accepts user turning 18 today (UTC) and allows transition to community rules', async () => {
    const user = await registerBareUser(`bnd002-${Date.now()}@example.com`);
    const dob = utcIsoDateOffset(18, 0); // Exactly 18 today UTC
    const res = await requestJson('/api/v1/profile/onboarding', {
      method: 'PATCH',
      token: user.token,
      body: {
        name: 'Eighteen Today',
        dateOfBirth: dob,
        gender: 'Women',
        interestedIn: 'Men',
      },
    });
    assert.equal(res.status, 200);

    const rulesRes = await requestJson('/api/v1/profile/community-rules', {
      method: 'POST',
      token: user.token,
      body: { accepted: true },
    });
    assert.equal(rulesRes.status, 200);
  });

  it('TC-BND-007 / TC-BND-008 / TC-BND-009: blocks discovery (403) while verification is PENDING, REJECTED, or APPEALED', async () => {
    const user = await registerBareUser(`bnd007-${Date.now()}@example.com`);
    await UserModel.updateOne(
      { _id: new mongoose.Types.ObjectId(user.userId) },
      {
        $set: {
          displayName: 'Pending Verify',
          dateOfBirth: new Date('1995-01-01'),
          age: 30,
          gender: 'Women',
          interestedIn: 'Men',
          isActive: true,
          isProfileComplete: true,
          isPhotoVerified: false,
          isAgeVerified: false,
          verificationStatus: 'PENDING',
          communityRulesAcceptedAt: new Date(),
        },
      }
    );

    const pendingNearby = await requestJson('/api/v1/discovery/start', {
      method: 'POST',
      token: user.token,
      body: { mode: 'EXPLORE', lat: 12.9716, lng: 77.5946 },
    });
    assert.equal(pendingNearby.status, 403);

    await UserModel.updateOne(
      { _id: new mongoose.Types.ObjectId(user.userId) },
      { $set: { verificationStatus: 'REJECTED' } }
    );
    const rejectedNearby = await requestJson('/api/v1/discovery/start', {
      method: 'POST',
      token: user.token,
      body: { mode: 'EXPLORE', lat: 12.9716, lng: 77.5946 },
    });
    assert.equal(rejectedNearby.status, 403);

    const rec = await VerificationRecordModel.create({
      userId: user.userId,
      type: 'LIVE_SELFIE',
      status: 'REJECTED',
      provider: 'didit',
      attemptNumber: 1,
      reason: 'Unclear photo',
    });

    const appealRes = await requestJson('/api/v1/profile/verification/appeal', {
      method: 'POST',
      token: user.token,
      body: {
        recordId: rec.id,
        reason: 'Clear retry photo provided for manual review.',
        evidenceUrls: [],
      },
    });
    assert.equal(appealRes.status, 201);
    const updatedRec = await VerificationRecordModel.findById(rec.id).lean();
    assert.equal(updatedRec?.status, 'APPEALED');

    const appealedNearby = await requestJson('/api/v1/discovery/start', {
      method: 'POST',
      token: user.token,
      body: { mode: 'EXPLORE', lat: 12.9716, lng: 77.5946 },
    });
    assert.equal(appealedNearby.status, 403);
  });

  it('TC-BND-024 / TC-BND-025: creates PENDING date invite (not confirmed) and transitions to DECLINED while keeping match active', async () => {
    const userA = await registerBareUser(`bnd024a-${Date.now()}@example.com`);
    const userB = await registerBareUser(`bnd024b-${Date.now()}@example.com`);
    for (const u of [userA, userB]) {
      await UserModel.updateOne(
        { _id: new mongoose.Types.ObjectId(u.userId) },
        {
          $set: {
            displayName: 'Date User',
            dateOfBirth: new Date('1995-01-01'),
            age: 30,
            gender: 'Women',
            interestedIn: 'Women',
            isActive: true,
            isProfileComplete: true,
            isPhotoVerified: true,
            isAgeVerified: true,
            isOnboardingComplete: true,
            onboardingStep: 'ONBOARDING_COMPLETED',
            communityRulesAcceptedAt: new Date(),
            permissionsComplete: true,
          },
        }
      );
    }

    const sorted = [userA.userId, userB.userId].sort();
    const match = await MatchModel.create({
      users: [userA.userId, userB.userId],
      userPairKey: `${sorted[0]}:${sorted[1]}`,
      status: 'PENDING_DATE',
      expiresAt: new Date(Date.now() + 24 * 60 * 60_000),
    });

    const inviteRes = await requestJson('/api/v1/dates/invite', {
      method: 'POST',
      token: userA.token,
      body: {
        matchId: match.id,
        activity: 'Coffee',
        budgetTier: '$$',
        placeId: 'gp-cafe-1',
        spotName: 'Third Wave Coffee',
        mode: 'LATER',
        scheduledTime: 'Tomorrow evening',
        scheduledFor: new Date(Date.now() + 36 * 60 * 60_000).toISOString(),
      },
    });
    assert.equal(inviteRes.status, 201);
    const invite = (inviteRes.json.data as { dateInvite: { id: string; status: string } })
      .dateInvite;
    assert.equal(invite.status, 'PENDING');

    const declineRes = await requestJson(`/api/v1/dates/${invite.id}/respond`, {
      method: 'PATCH',
      token: userB.token,
      body: { action: 'DECLINE', version: 1 },
    });
    assert.equal(declineRes.status, 200);
    const declined = (declineRes.json.data as { dateInvite: { status: string } }).dateInvite;
    assert.equal(declined.status, 'DECLINED');

    // Match remains active so users can continue chatting or send a new plan
    const msgRes = await requestJson(`/api/v1/chats/${match.id}/messages`, {
      method: 'POST',
      token: userA.token,
      body: { text: 'No worries, let us pick another spot!' },
    });
    assert.equal(msgRes.status, 201);
  });

  it('TC-BND-044 / TC-BND-045: rejects data export and account deletion without reauthToken and succeeds with reauthToken', async () => {
    const user = await registerBareUser(`bnd044-${Date.now()}@example.com`);

    const badExport = await requestJson('/api/v1/exports', {
      method: 'POST',
      token: user.token,
      body: {},
    });
    assert.ok([400, 401, 403].includes(badExport.status));

    const reauthExport = await requestJson('/api/v1/auth/reauthenticate', {
      method: 'POST',
      token: user.token,
      body: { action: 'EXPORT_DATA', password: 'ValidPassword!123' },
    });
    assert.equal(reauthExport.status, 200);
    const exportToken = (reauthExport.json.data as { reauthToken: string }).reauthToken;

    const okExport = await requestJson('/api/v1/exports', {
      method: 'POST',
      token: user.token,
      body: { reauthToken: exportToken },
    });
    assert.equal(okExport.status, 201);

    const badDelete = await requestJson('/api/v1/settings/account', {
      method: 'DELETE',
      token: user.token,
      body: {},
    });
    assert.ok([400, 401, 403].includes(badDelete.status));

    const reauthDelete = await requestJson('/api/v1/auth/reauthenticate', {
      method: 'POST',
      token: user.token,
      body: { action: 'DELETE_ACCOUNT', password: 'ValidPassword!123' },
    });
    assert.equal(reauthDelete.status, 200);
    const deleteToken = (reauthDelete.json.data as { reauthToken: string }).reauthToken;

    const okDelete = await requestJson('/api/v1/settings/account', {
      method: 'DELETE',
      token: user.token,
      body: { reauthToken: deleteToken },
    });
    assert.equal(okDelete.status, 200);

    // Token is revoked after account deletion
    const postDeleteMe = await requestJson('/api/v1/auth/me', { token: user.token });
    assert.equal(postDeleteMe.status, 401);
  });

  it('TC-BND-018: enforces bidirectional blocking across discovery, likes/interests, and chat in both directions', async () => {
    const userA = await registerBareUser(`bnd018a-${Date.now()}@example.com`);
    const userB = await registerBareUser(`bnd018b-${Date.now()}@example.com`);
    const now = new Date();
    for (const [u, gender, interestedIn] of [
      [userA, 'Women', 'Men'],
      [userB, 'Man', 'Women'],
    ] as const) {
      await UserModel.updateOne(
        { _id: new mongoose.Types.ObjectId(u.userId) },
        {
          $set: {
            displayName: 'Block User',
            dateOfBirth: new Date('1995-01-01'),
            age: 30,
            gender,
            interestedIn,
            isActive: true,
            isProfileComplete: true,
            isPhotoVerified: true,
            isAgeVerified: true,
            isOnboardingComplete: true,
            onboardingStep: 'ONBOARDING_COMPLETED',
            verificationStatus: 'APPROVED',
            intentions: ['Friendship'],
            relationshipStructure: 'Monogamous',
            reciprocalPreferences: ['Monogamous'],
            availabilityWindow: 'NOW',
            communityRulesAcceptedAt: now,
            permissionsComplete: true,
            locationPermissionGranted: true,
            lastLocation: {
              lat: 12.9716,
              lng: 77.5946,
              updatedAt: now,
            },
          },
        }
      );
      await radarService.updateLocation(u.userId, {
        latitude: 12.9716,
        longitude: 77.5946,
        accuracyMeters: 10,
        capturedAt: new Date().toISOString(),
      });
      const startRes = await requestJson('/api/v1/discovery/start', {
        method: 'POST',
        token: u.token,
        body: { vibe: 'Coffee now', availabilityWindow: 'NOW' },
      });
      assert.equal(startRes.status, 200);
    }

    const sorted = [userA.userId, userB.userId].sort();
    const match = await MatchModel.create({
      users: [userA.userId, userB.userId],
      userPairKey: `${sorted[0]}:${sorted[1]}`,
      status: 'PENDING_DATE',
      expiresAt: new Date(Date.now() + 24 * 60 * 60_000),
    });

    // User A blocks User B
    const blockRes = await requestJson('/api/v1/safety/block', {
      method: 'POST',
      token: userA.token,
      body: { targetUserId: userB.userId },
    });
    assert.ok([200, 201].includes(blockRes.status));

    // 1. Discovery/Radar excludes both directions
    const nearbyA = await radarService.getNearbyUsers(userA.userId);
    const nearbyB = await radarService.getNearbyUsers(userB.userId);
    assert.equal(nearbyA.nearby.some((c) => c.userId === userB.userId), false);
    assert.equal(nearbyB.nearby.some((c) => c.userId === userA.userId), false);

    // 2. Valid Likes/Interests payloads rejected specifically for USER_BLOCKED in both directions
    const likeAB = await requestJson('/api/v1/interest', {
      method: 'POST',
      token: userA.token,
      body: { toUserId: userB.userId, action: 'INTERESTED' },
    });
    const likeBA = await requestJson('/api/v1/interest', {
      method: 'POST',
      token: userB.token,
      body: { toUserId: userA.userId, action: 'INTERESTED' },
    });
    assert.equal(likeAB.status, 403);
    assert.equal(likeBA.status, 403);
    assert.equal((likeAB.json.error as { code?: string } | undefined)?.code, 'USER_BLOCKED');
    assert.equal((likeBA.json.error as { code?: string } | undefined)?.code, 'USER_BLOCKED');

    // 3. Chat rejected in both directions
    const chatAB = await requestJson(`/api/v1/chats/${match.id}/messages`, {
      method: 'POST',
      token: userA.token,
      body: { text: 'Blocked chat A->B' },
    });
    const chatBA = await requestJson(`/api/v1/chats/${match.id}/messages`, {
      method: 'POST',
      token: userB.token,
      body: { text: 'Blocked chat B->A' },
    });
    assert.equal(chatAB.status, 403);
    assert.equal(chatBA.status, 403);
  });

  it('TC-BND-022: expires active Live session at exact 90-minute boundary and marks it inactive', async () => {
    const user = await registerBareUser(`bnd022-${Date.now()}@example.com`);
    await UserModel.updateOne(
      { _id: new mongoose.Types.ObjectId(user.userId) },
      {
        $set: {
          displayName: 'Live 90m User',
          dateOfBirth: new Date('1995-01-01'),
          age: 30,
          gender: 'Women',
          interestedIn: 'Men',
          isActive: true,
          isProfileComplete: true,
          isPhotoVerified: true,
          isAgeVerified: true,
          isOnboardingComplete: true,
          onboardingStep: 'ONBOARDING_COMPLETED',
          verificationStatus: 'APPROVED',
          intentions: ['Friendship'],
          relationshipStructure: 'Monogamous',
          reciprocalPreferences: ['Monogamous'],
          availabilityWindow: 'NOW',
          communityRulesAcceptedAt: new Date(),
          permissionsComplete: true,
          locationPermissionGranted: true,
          lastLocation: {
            lat: 12.9716,
            lng: 77.5946,
            updatedAt: new Date(),
          },
        },
      }
    );
    await radarService.updateLocation(user.userId, {
      latitude: 12.9716,
      longitude: 77.5946,
      accuracyMeters: 10,
      capturedAt: new Date().toISOString(),
    });

    const startRes = await requestJson('/api/v1/discovery/start', {
      method: 'POST',
      token: user.token,
      body: { vibe: 'Coffee now', availabilityWindow: 'NOW' },
    });
    assert.equal(startRes.status, 200);
    const startData = startRes.json.data as { session: { id: string; expiresAt: string } | null };
    assert.ok(startData.session?.id);
    const createdDoc = await DiscoverySessionModel.findById(startData.session!.id).lean();
    assert.ok(createdDoc);
    const createdAtMs = new Date(createdDoc!.createdAt).getTime();
    const expiresAtMs = new Date(createdDoc!.expiresAt).getTime();
    assert.ok(expiresAtMs - createdAtMs <= 90 * 60_000 && expiresAtMs - createdAtMs >= 90 * 60_000 - 100);

    // 1 ms BEFORE exact 90-minute boundary -> our session is still active, not expired
    await DiscoverySessionModel.deleteMany({ userId: { $ne: user.userId } });
    const preBoundarySweep = await runDiscoveryExpirySweep(new Date(expiresAtMs - 1));
    assert.equal(preBoundarySweep.expiredCount, 0);
    const prePersisted = await DiscoverySessionModel.findById(startData.session!.id).lean();
    assert.equal(prePersisted?.isActive, true);
    const activeStatusRes = await requestJson('/api/v1/discovery/status', { token: user.token });
    assert.equal(activeStatusRes.status, 200);
    assert.ok((activeStatusRes.json.data as { session: { id: string } | null }).session?.id);

    const sock: Socket = ioClient(baseUrl, { auth: { token: user.token } });
    try {
      await new Promise<void>((resolve, reject) => {
        sock.once('connect', () => resolve());
        sock.once('connect_error', reject);
      });

      const expiredPromise = new Promise<{ userId: string }>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Timed out waiting for discovery_expired')), 5000);
        sock.once('discovery_expired', (payload: { userId: string }) => {
          clearTimeout(timer);
          resolve(payload);
        });
      });

      // AT exact 90-minute boundary (now === expiresAt) -> sweep persists isActive=false and emits discovery_expired
      const sweepRes = await runDiscoveryExpirySweep(new Date(expiresAtMs));
      assert.ok(sweepRes.expiredCount >= 1);

      const expiredPayload = await expiredPromise;
      assert.equal(expiredPayload.userId, user.userId);

      const persisted = await DiscoverySessionModel.findById(startData.session!.id).lean();
      assert.equal(persisted?.isActive, false);

      const statusRes = await requestJson('/api/v1/discovery/status', { token: user.token });
      assert.equal(statusRes.status, 200);
      const statusData = statusRes.json.data as { session: unknown | null };
      assert.equal(statusData.session, null);
    } finally {
      sock.disconnect();
    }
  });

  it('TC-BND-051: enforces cross-user privacy (hidden visibility, hideAge, hideDistance, showLastActive=false) on another user view', async () => {
    const userA = await registerBareUser(`bnd051a-${Date.now()}@example.com`);
    const userB = await registerBareUser(`bnd051b-${Date.now()}@example.com`);
    const now = new Date();
    for (const [u, gender, interestedIn, lngOffset] of [
      [userA, 'Women', 'Men', 0.001],
      [userB, 'Man', 'Women', 0],
    ] as const) {
      await UserModel.updateOne(
        { _id: new mongoose.Types.ObjectId(u.userId) },
        {
          $set: {
            displayName: 'Privacy User',
            dateOfBirth: new Date('1995-01-01'),
            age: 30,
            gender,
            interestedIn,
            isActive: true,
            isProfileComplete: true,
            isPhotoVerified: true,
            isAgeVerified: true,
            isOnboardingComplete: true,
            onboardingStep: 'ONBOARDING_COMPLETED',
            verificationStatus: 'APPROVED',
            intentions: ['Friendship'],
            relationshipStructure: 'Monogamous',
            reciprocalPreferences: ['Monogamous'],
            availabilityWindow: 'NOW',
            communityRulesAcceptedAt: now,
            permissionsComplete: true,
            locationPermissionGranted: true,
            lastLocation: {
              lat: 12.9716,
              lng: 77.5946 + lngOffset,
              updatedAt: now,
            },
          },
        }
      );
      await radarService.updateLocation(u.userId, {
        latitude: 12.9716,
        longitude: 77.5946 + lngOffset,
        accuracyMeters: 10,
        capturedAt: new Date().toISOString(),
      });
      const startRes = await requestJson('/api/v1/discovery/start', {
        method: 'POST',
        token: u.token,
        body: { vibe: 'Coffee now', availabilityWindow: 'NOW' },
      });
      assert.equal(startRes.status, 200);
    }

    // 1. User A sets visibility='hidden' -> excluded from User B's nearby discovery
    const hideRes = await requestJson('/api/v1/settings', {
      method: 'PATCH',
      token: userA.token,
      body: { privacy: { visibility: 'hidden' } },
    });
    assert.equal(hideRes.status, 200);
    const hiddenNearby = await radarService.getNearbyUsers(userB.userId);
    assert.equal(hiddenNearby.nearby.some((c) => c.userId === userA.userId), false);

    // 2. User A sets visibility='public' with hideAge=true, hideDistance=true, showLastActive=false
    const publicMaskedRes = await requestJson('/api/v1/settings', {
      method: 'PATCH',
      token: userA.token,
      body: {
        privacy: {
          visibility: 'public',
          hideAge: true,
          hideDistance: true,
          showLastActive: false,
        },
      },
    });
    assert.equal(publicMaskedRes.status, 200);
    const visibleNearby = await radarService.getNearbyUsers(userB.userId);
    const seenA = visibleNearby.nearby.find((c) => c.userId === userA.userId);
    assert.ok(seenA);
    assert.equal(seenA.age, null);
    assert.equal(seenA.distanceBand, null);
    assert.equal(seenA.lastActiveAt, null);
    assert.equal('lat' in seenA, false);
    assert.equal('lng' in seenA, false);
    assert.equal('latitude' in seenA, false);
    assert.equal('longitude' in seenA, false);
    assert.equal('exactLat' in seenA, false);
    assert.equal('exactLng' in seenA, false);
    assert.equal('lastLocation' in seenA, false);
  });
});
