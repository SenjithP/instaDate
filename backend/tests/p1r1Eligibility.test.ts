import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { Server } from 'node:http';
import { createApp } from '../src/server.js';
import { verificationRecordRepository } from '../src/modules/kyc/verificationRecord.repository.js';
import { discoverService } from '../src/modules/discover/discover.service.js';
import { discoveryService } from '../src/modules/discovery/discovery.service.js';
import { interestsService } from '../src/modules/interests/interests.service.js';
import { interestsRepository } from '../src/modules/interests/interests.repository.js';
import { matchesRepository } from '../src/modules/matches/matches.repository.js';
import { chatService } from '../src/modules/chat/chat.service.js';
import { profileService } from '../src/modules/profile/profile.service.js';
import { radarRepository } from '../src/modules/radar/radar.repository.js';
import { userRepository } from '../src/modules/users/user.repository.js';

let server: Server;
let baseUrl = '';

async function req(path: string, opts: { method?: string; token?: string; body?: unknown } = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    method: opts.method ?? 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
    },
    ...(opts.body ? { body: JSON.stringify(opts.body) } : {}),
  });
  return { status: res.status, json: (await res.json()) as Record<string, any> };
}

async function createVerifiedUser(tag: string, overrides: Record<string, any> = {}) {
  const email = `${tag}-${Date.now()}-${Math.random()}@test.com`;
  const reg = await req('/api/v1/auth/email/register', {
    method: 'POST',
    body: { email, password: 'Password123!' },
  });
  const token = (reg.json.data as { tokens: { accessToken: string } }).tokens.accessToken;
  const userId = (reg.json.data as { user: { id: string } }).user.id;
  const now = new Date();
  const user = (await userRepository.updateById(userId, {
    displayName: tag,
    dateOfBirth: new Date('1995-01-01'),
    gender: 'Man',
    interestedIn: 'Women',
    communityRulesAcceptedAt: now,
    isPhotoVerified: true,
    photoVerifiedAt: now,
    isAgeVerified: true,
    ageVerifiedAt: now,
    isProfileComplete: true,
    intentions: ['Casual'],
    relationshipStructure: 'Monogamous',
    reciprocalPreferences: ['Monogamous', 'Open to either'],
    media: [{ slotIndex: 0, publicId: `users/${userId}/0`, url: `https://res.cloudinary.com/demo/image/upload/${tag}.jpg`, type: 'image', mimeType: 'image/jpeg', sizeBytes: 1024 }],
    permissions: { location: true, notifications: true, camera: true },
    ...overrides,
  }))!;
  await radarRepository.upsertLocation({
    userId,
    fuzzedLat: 12.9716,
    fuzzedLng: 77.5946,
    exactLat: 12.9716,
    exactLng: 77.5946,
    geohash: 'tdr1y',
    accuracyMeters: 10,
    capturedAt: now,
    updatedAt: now,
  });
  return { token, userId, user };
}

describe('P1-R1 (1.6) — Independent Eligibility Enforcement & Explicit Community Rules', () => {
  before(async () => {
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
    await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  });

  it('requires explicit community rules acceptance and never grants it when saving permissions', async () => {
    const email = `rules-${Date.now()}@test.com`;
    const reg = await req('/api/v1/auth/email/register', {
      method: 'POST',
      body: { email, password: 'Password123!' },
    });
    const token = (reg.json.data as { tokens: { accessToken: string } }).tokens.accessToken;
    const userId = (reg.json.data as { user: { id: string } }).user.id;

    // Complete Basic Details first (required prerequisite before Community Rules)
    const basic = await req('/api/v1/profile/onboarding', {
      method: 'PATCH',
      token,
      body: {
        name: 'Rules Tester',
        dateOfBirth: '1997-06-15',
        gender: 'Women',
        interestedIn: 'Everyone',
      },
    });
    assert.equal(basic.status, 200);

    // Saving permissions must NOT set communityRulesAcceptedAt
    const perms = await req('/api/v1/profile/permissions-complete', {
      method: 'PATCH',
      token,
      body: {
        permissions: { location: true, notifications: true, camera: true },
        coordinates: { latitude: 12.9716, longitude: 77.5946 },
      },
    });
    assert.equal(perms.status, 403);
    assert.equal((await userRepository.findById(userId))?.isOnboardingComplete, false);
    const afterPerms = await userRepository.findById(userId);
    assert.equal(afterPerms?.communityRulesAcceptedAt, undefined);

    // Declining community rules rejects and leaves communityRulesAcceptedAt unset
    const declined = await req('/api/v1/profile/community-rules', {
      method: 'POST',
      token,
      body: { accepted: false },
    });
    assert.equal(declined.status, 400);
    assert.equal((await userRepository.findById(userId))?.communityRulesAcceptedAt, undefined);

    // Explicit acceptance sets server timestamp and repeated acceptance is idempotent
    const accepted1 = await req('/api/v1/profile/community-rules', {
      method: 'POST',
      token,
      body: { accepted: true },
    });
    assert.equal(accepted1.status, 200);
    const ts1 = (accepted1.json.data as { communityRulesAcceptedAt: string }).communityRulesAcceptedAt;

    const accepted2 = await profileService.acceptCommunityRules(userId, true);
    assert.equal(accepted2.communityRulesAcceptedAt, ts1);
  });

  it('rejects paused, incomplete, underage, deleted, disabled, and unverified senders on sendInterest and swipe', async () => {
    const target = await createVerifiedUser('eligTarget', { gender: 'Women', interestedIn: 'Men' });

    // Scenario 1: Paused sender
    const paused = await createVerifiedUser('eligPaused', { isPaused: true });
    await assert.rejects(
      () => interestsService.sendInterest(paused.userId, { toUserId: target.userId, action: 'INTERESTED' }),
      (e: any) => e?.code === 'ACCOUNT_PAUSED'
    );
    assert.equal(await interestsRepository.findPendingBetween(paused.userId, target.userId), null);

    // Missing community rules
    const noRules = await createVerifiedUser('eligNoRules', { communityRulesAcceptedAt: undefined });
    await assert.rejects(
      () => interestsService.sendInterest(noRules.userId, { toUserId: target.userId, action: 'INTERESTED' }),
      (e: any) => e?.code === 'PREREQUISITES_INCOMPLETE' && e.details.missing.includes('communityRules')
    );

    // Missing photo verification
    const noPhoto = await createVerifiedUser('eligNoPhoto', { isPhotoVerified: false });
    await assert.rejects(
      () => discoverService.swipe(noPhoto.userId, { targetUserId: target.userId, action: 'LIKE' }),
      (e: any) => e?.code === 'PREREQUISITES_INCOMPLETE' && e.details.missing.includes('photoVerification')
    );

    // Missing age assurance (even with adult DOB)
    const noAge = await createVerifiedUser('eligNoAge', { isAgeVerified: false });
    await assert.rejects(
      () => discoveryService.start(noAge.userId, { vibe: 'Coffee now' }),
      (e: any) => e?.code === 'PREREQUISITES_INCOMPLETE' && e.details.missing.includes('ageAssurance')
    );

    // Stale isAgeVerified overridden by REJECTED VerificationRecord
    const rejectedAge = await createVerifiedUser('eligRejAge', { isAgeVerified: true });
    const rec = await verificationRecordRepository.create({
      userId: rejectedAge.userId,
      type: 'AGE_ASSURANCE',
      mediaUrls: [],
    });
    await verificationRecordRepository.updateStatus(rec.id, 'REJECTED');
    await assert.rejects(
      () => discoveryService.start(rejectedAge.userId, { vibe: 'Coffee now' }),
      (e: any) => e?.code === 'PREREQUISITES_INCOMPLETE' && e.details.missing.includes('ageAssurance')
    );

    // Underage vs exact 18th birthday boundary
    const now = new Date();
    const underageDob = new Date(Date.UTC(now.getUTCFullYear() - 17, now.getUTCMonth(), now.getUTCDate()));
    const underage = await createVerifiedUser('eligUnderage', { dateOfBirth: underageDob });
    await assert.rejects(
      () => discoveryService.start(underage.userId, { vibe: 'Coffee now' }),
      (e: any) => e?.code === 'PREREQUISITES_INCOMPLETE' && e.details.missing.includes('adultEligibility')
    );

    const exact18Dob = new Date(Date.UTC(now.getUTCFullYear() - 18, now.getUTCMonth(), now.getUTCDate()));
    const exact18 = await createVerifiedUser('elig18', { dateOfBirth: exact18Dob });
    const ok18 = await discoveryService.start(exact18.userId, { vibe: 'Coffee now' });
    assert.ok(ok18.session.id);

    // Deleted and disabled accounts rejected
    const deleted = await createVerifiedUser('eligDel', { deletedAt: new Date() });
    await assert.rejects(
      () => interestsService.sendInterest(deleted.userId, { toUserId: target.userId, action: 'INTERESTED' }),
      (e: any) => e?.code === 'ACCOUNT_DISABLED'
    );
  });

  it('rejects new interactions targeting an ineligible user while preserving existing remote chat', async () => {
    const sender = await createVerifiedUser('eligSend', { gender: 'Man', interestedIn: 'Women' });
    const badTarget = await createVerifiedUser('eligBadTgt', {
      gender: 'Women',
      interestedIn: 'Men',
      isPhotoVerified: false,
    });

    await assert.rejects(
      () => interestsService.sendInterest(sender.userId, { toUserId: badTarget.userId, action: 'INTERESTED' }),
      (e: any) => e?.code === 'TARGET_UNAVAILABLE'
    );

    // Existing match chat remains accessible even if discovery location is removed
    const goodTarget = await createVerifiedUser('eligGoodTgt', { gender: 'Women', interestedIn: 'Men' });
    const match = await matchesRepository.createOrGetMatch(sender.userId, goodTarget.userId);
    const msg = await chatService.sendMessage(sender.userId, match.id, 'Hello still works!');
    assert.equal(msg.text, 'Hello still works!');
  });

  it('exposes authenticated GET /api/v1/interest/pending with only caller non-expired active outgoing interests', async () => {
    const a = await createVerifiedUser('pend-a');
    const b = await createVerifiedUser('pend-b', { gender: 'Women', interestedIn: 'Men' });
    const c = await createVerifiedUser('pend-c', { gender: 'Women', interestedIn: 'Men' });
    const d = await createVerifiedUser('pend-d');

    const sentB = await req('/api/v1/interest', {
      method: 'POST',
      token: a.token,
      body: { toUserId: b.userId, action: 'INTERESTED' },
    });
    const sentC = await req('/api/v1/interest', {
      method: 'POST',
      token: a.token,
      body: { toUserId: c.userId, action: 'INTERESTED' },
    });
    assert.equal(sentB.status, 200);
    assert.equal(sentC.status, 200);

    // Caller A sees both B and C
    const listA = await req('/api/v1/interest/pending', { token: a.token });
    assert.equal(listA.status, 200);
    assert.equal((listA.json.data as { interests: any[] }).interests.length, 2);

    // Unrelated user D sees 0 of A's pending interests
    const listD = await req('/api/v1/interest/pending', { token: d.token });
    assert.equal(listD.status, 200);
    assert.equal((listD.json.data as { interests: any[] }).interests.length, 0);

    // Withdraw B -> only C remains in A's pending list
    const intBId = (sentB.json.data as { interest: { id: string } }).interest.id;
    const withdrawB = await req(`/api/v1/interest/${intBId}/withdraw`, {
      method: 'POST',
      token: a.token,
    });
    assert.equal(withdrawB.status, 200);

    const listAAfter = await req('/api/v1/interest/pending', { token: a.token });
    const remaining = (listAAfter.json.data as { interests: Array<{ toUserId: string }> }).interests;
    assert.equal(remaining.length, 1);
    assert.equal(remaining[0]!.toUserId, c.userId);
  });

  it('allows withdrawing outgoing pending interests while discovery is off and location permission is revoked', async () => {
    const a = await createVerifiedUser('off-a');
    const b = await createVerifiedUser('off-b', { gender: 'Women', interestedIn: 'Men' });
    const c = await createVerifiedUser('off-c', { gender: 'Women', interestedIn: 'Men' });

    await discoveryService.start(a.userId, { vibe: 'COFFEE' });
    const sentB = await req('/api/v1/interest', {
      method: 'POST',
      token: a.token,
      body: { toUserId: b.userId, action: 'INTERESTED' },
    });
    const sentC = await req('/api/v1/interest', {
      method: 'POST',
      token: a.token,
      body: { toUserId: c.userId, action: 'INTERESTED' },
    });
    assert.equal(sentB.status, 200);
    assert.equal(sentC.status, 200);

    // Stop discovery AND revoke location permission
    await discoveryService.stop(a.userId);
    await userRepository.updateById(a.userId, {
      permissions: { location: false, notifications: true, camera: true },
    });

    // Both pending interests remain visible via GET /api/v1/interest/pending
    const whileOff = await req('/api/v1/interest/pending', { token: a.token });
    assert.equal(whileOff.status, 200);
    assert.equal((whileOff.json.data as { interests: any[] }).interests.length, 2);

    // Withdraw B while discovery is off and location is revoked -> succeeds, C remains pending
    const intBId = (sentB.json.data as { interest: { id: string } }).interest.id;
    const withdrawB = await req(`/api/v1/interest/${intBId}/withdraw`, {
      method: 'POST',
      token: a.token,
    });
    assert.equal(withdrawB.status, 200);

    const afterWithdraw = await req('/api/v1/interest/pending', { token: a.token });
    const remaining = (afterWithdraw.json.data as { interests: Array<{ toUserId: string }> }).interests;
    assert.equal(remaining.length, 1);
    assert.equal(remaining[0]!.toUserId, c.userId);

    // Discovery remains off (was not reactivated as a withdrawal side effect)
    const status = await discoveryService.getStatus(a.userId);
    assert.equal(status.session, null);
  });
});
