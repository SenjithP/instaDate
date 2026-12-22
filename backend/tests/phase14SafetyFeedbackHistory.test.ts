import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { after, before, describe, it } from 'node:test';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { initCache } from '../src/config/cache.js';
import { DatePlanModel } from '../src/modules/dates/datePlan.model.js';
import { MatchModel } from '../src/modules/matches/match.model.js';
import { setPlaceValidatorForTests } from '../src/modules/meetups/meetups.service.js';
import { setEvidenceValidatorForTests } from '../src/modules/safety/evidence.service.js';
import { appealService } from '../src/modules/safety/appeal.service.js';
import { ModerationAppealModel } from '../src/modules/safety/moderationAppeal.model.js';
import { safetyRepository } from '../src/modules/safety/safety.repository.js';
import { safetyService } from '../src/modules/safety/safety.service.js';
import { SafetyReportModel } from '../src/modules/safety/safetyReport.model.js';
import { UserModel } from '../src/modules/users/user.model.js';
import { createApp } from '../src/server.js';

let mongod: MongoMemoryServer;
let server: Server;
let baseUrl = '';
const TEST_MOD_SECRET = 'phase14-test-moderator-secret-1234';

async function requestJson(
  path: string,
  options: {
    method?: string;
    token?: string;
    headers?: Record<string, string>;
    body?: unknown;
  } = {}
) {
  const res = await fetch(`${baseUrl}${path}`, {
    method: options.method ?? 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      ...(options.headers ?? {}),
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

async function createVerifiedUser(label: string) {
  const email = `p14-${label}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@example.com`;
  const reg = await requestJson('/api/v1/auth/email/register', {
    method: 'POST',
    body: { email, password: 'Password123!' },
  });
  assert.equal(reg.status, 201);
  const { tokens, user } = reg.json.data as {
    tokens: { accessToken: string };
    user: { id: string };
  };
  await UserModel.findByIdAndUpdate(user.id, {
    $set: {
      displayName: `P14 ${label}`,
      age: 26,
      gender: 'Man',
      interestedIn: 'Everyone',
      onboardingStep: 'COMPLETED',
      isAgeVerified: true,
      isPhotoVerified: true,
      isActive: true,
    },
  });
  return { userId: user.id, token: tokens.accessToken };
}

describe('Phase 14 — Safety, Moderation, Appeals, Private Feedback, Date History & Unmatch', () => {
  before(async () => {
    process.env.MODERATOR_API_SECRET = TEST_MOD_SECRET;
    await initCache();
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  after(async () => {
    setEvidenceValidatorForTests(null);
    setPlaceValidatorForTests(null);
    if (server) await new Promise<void>((r) => server.close(() => r()));
    await mongoose.disconnect();
    if (mongod) await mongod.stop();
  });

  it('14A: validates evidence ownership, enforces idempotent report & appeal retries, and executes moderation + appeal lifecycle', async () => {
    const alice = await createVerifiedUser('alice');
    const bob = await createVerifiedUser('bob');
    const charlie = await createVerifiedUser('charlie');

    // 1. Rejects invalid/unowned evidence URL
    setEvidenceValidatorForTests(async (userId, url) => {
      if (!url.includes(userId)) {
        throw new Error('Invalid or unowned evidence');
      }
    });
    const badEv = await requestJson('/api/v1/safety/report', {
      method: 'POST',
      token: alice.token,
      body: {
        targetUserId: bob.userId,
        reason: 'Unsafe',
        evidenceUrls: [`https://res.cloudinary.com/demo/image/authenticated/v1/meetnow/safety-evidence/${bob.userId}/x.jpg`],
      },
    });
    assert.notEqual(badEv.status, 201);

    // 2. Valid evidence + clientSubmissionId retry returns same report without duplicate
    const validEvUrl = `https://res.cloudinary.com/demo/image/authenticated/v1/meetnow/safety-evidence/${alice.userId}/proof1.jpg`;
    const subId = `sub-${Date.now()}`;
    const r1 = await requestJson('/api/v1/safety/report', {
      method: 'POST',
      token: alice.token,
      body: {
        targetUserId: bob.userId,
        clientSubmissionId: subId,
        reason: 'Unsafe',
        details: 'Boundary crossing',
        evidenceUrls: [validEvUrl],
      },
    });
    const r2 = await requestJson('/api/v1/safety/report', {
      method: 'POST',
      token: alice.token,
      body: {
        targetUserId: bob.userId,
        clientSubmissionId: subId,
        reason: 'Unsafe',
        details: 'Boundary crossing',
        evidenceUrls: [validEvUrl],
      },
    });
    assert.equal(r1.status, 201);
    assert.equal(r2.status, 201);
    const reportId = (r1.json.data as { id: string }).id;
    assert.equal((r2.json.data as { id: string }).id, reportId);

    // 3. Owner-only GET /safety/reports
    const aliceReports = await requestJson('/api/v1/safety/reports', { token: alice.token });
    const charlieReports = await requestJson('/api/v1/safety/reports', { token: charlie.token });
    assert.equal(aliceReports.status, 200);
    assert.equal((aliceReports.json.data as { id: string }[]).length, 1);
    assert.equal((charlieReports.json.data as { id: string }[]).length, 0);

    // 4. Moderation review requires x-moderator-secret; regular user forbidden
    const unauthMod = await requestJson(`/api/v1/safety/moderation/reports/${reportId}`, {
      method: 'PATCH',
      token: alice.token,
      body: { status: 'RESOLVED', decision: 'WARNING_ISSUED' },
    });
    assert.equal(unauthMod.status, 403);

    const modReview = await requestJson(`/api/v1/safety/moderation/reports/${reportId}`, {
      method: 'PATCH',
      headers: { 'x-moderator-secret': TEST_MOD_SECRET },
      body: {
        status: 'RESOLVED',
        decision: 'WARNING_ISSUED',
        notes: 'First warning issued',
        appealable: true,
      },
    });
    assert.equal(modReview.status, 200);
    assert.equal((modReview.json.data as { status: string }).status, 'RESOLVED');

    // 5. Only reported user (Bob) can appeal; duplicate active appeal blocked (409); clientAppealId is idempotent
    const wrongUserAppeal = await requestJson('/api/v1/safety/appeals', {
      method: 'POST',
      token: charlie.token,
      body: { reportId, reason: 'Not my account' },
    });
    assert.equal(wrongUserAppeal.status, 403);

    const bobAppeal1 = await requestJson('/api/v1/safety/appeals', {
      method: 'POST',
      token: bob.token,
      body: { reportId, clientAppealId: 'app-1', reason: 'Context was misunderstood' },
    });
    const bobAppealRetry = await requestJson('/api/v1/safety/appeals', {
      method: 'POST',
      token: bob.token,
      body: { reportId, clientAppealId: 'app-1', reason: 'Context was misunderstood' },
    });
    assert.equal(bobAppeal1.status, 201);
    assert.equal(bobAppealRetry.status, 201);
    assert.equal((bobAppeal1.json.data as { id: string }).id, (bobAppealRetry.json.data as { id: string }).id);

    const bobSecondAppeal = await requestJson('/api/v1/safety/appeals', {
      method: 'POST',
      token: bob.token,
      body: { reportId, clientAppealId: 'app-2', reason: 'Another active appeal' },
    });
    assert.equal(bobSecondAppeal.status, 409);

    const appealId = (bobAppeal1.json.data as { id: string }).id;
    const appealDecide = await requestJson(`/api/v1/safety/moderation/appeals/${appealId}`, {
      method: 'PATCH',
      headers: { 'x-moderator-secret': TEST_MOD_SECRET },
      body: { outcome: 'UPHELD', notes: 'Warning upheld after review' },
    });
    assert.equal(appealDecide.status, 200);
    assert.equal((appealDecide.json.data as { status: string }).status, 'UPHELD');
  });

  it('14B: block cleanup failure recovers on retry, unmatch stores optional reason & supports post-unmatch reporting, and private feedback + date history work end-to-end', async () => {
    const alice = await createVerifiedUser('alice2');
    const bob = await createVerifiedUser('bob2');

    // Create active match
    const sorted = [alice.userId, bob.userId].sort();
    const match = await MatchModel.create({
      users: sorted,
      userPairKey: sorted.join(':'),
      status: 'CONFIRMED',
      locationConsent: { [alice.userId]: true, [bob.userId]: true },
    });

    // Unmatch with optional reason -> stops compass sharing & returns peerUserId
    const unmatchRes = await requestJson(`/api/v1/matches/${match._id.toString()}/unmatch`, {
      method: 'POST',
      token: alice.token,
      body: { reason: 'Different schedules' },
    });
    assert.equal(unmatchRes.status, 200);
    assert.equal((unmatchRes.json.data as { peerUserId: string }).peerUserId, bob.userId);
    assert.equal((unmatchRes.json.data as { reason: string }).reason, 'Different schedules');

    // Create completed DatePlan linked to this unmatched pair
    const plan = await DatePlanModel.create({
      matchId: match._id.toString(),
      users: sorted,
      proposerId: alice.userId,
      status: 'COMPLETED',
      version: 1,
      scheduledFor: new Date(Date.now() - 3600_000),
      activity: 'Coffee',
      budgetTier: '$',
      venue: { name: 'Roast House', provider: 'google_places', externalId: 'gp-14', placeId: 'gp-14' },
    });

    // Post-unmatch historical date report succeeds with datePlanId
    const histReport = await requestJson('/api/v1/safety/report', {
      method: 'POST',
      token: alice.token,
      body: {
        targetUserId: bob.userId,
        matchId: match._id.toString(),
        datePlanId: plan._id.toString(),
        reason: 'Rude',
      },
    });
    assert.equal(histReport.status, 201);
    assert.equal((histReport.json.data as { datePlanId: string }).datePlanId, plan._id.toString());

    // Private feedback rejected for non-completed plan
    const proposedPlan = await DatePlanModel.create({
      matchId: match._id.toString(),
      users: sorted,
      proposerId: alice.userId,
      status: 'CONFIRMED',
      version: 1,
      scheduledFor: new Date(Date.now() + 3600_000),
      activity: 'Walk',
      budgetTier: 'Free',
      venue: { name: 'Central Park', provider: 'google_places', externalId: 'gp-14b', placeId: 'gp-14b' },
    });
    const earlyFb = await requestJson(`/api/v1/dates/${proposedPlan._id.toString()}/feedback`, {
      method: 'POST',
      token: alice.token,
      body: { meetAgain: 'YES', respectful: true },
    });
    assert.equal(earlyFb.status, 400);

    // Completed date feedback preserves MAYBE & respectful=false, rejects duplicate (409)
    const fb1 = await requestJson(`/api/v1/dates/${plan._id.toString()}/feedback`, {
      method: 'POST',
      token: alice.token,
      body: { meetAgain: 'MAYBE', respectful: false, notes: 'Mixed signals' },
    });
    assert.equal(fb1.status, 200);
    assert.equal((fb1.json.data as { meetAgain: string }).meetAgain, 'MAYBE');
    assert.equal((fb1.json.data as { respectful: boolean }).respectful, false);

    const fbDup = await requestJson(`/api/v1/dates/${plan._id.toString()}/feedback`, {
      method: 'POST',
      token: alice.token,
      body: { meetAgain: 'NO', respectful: false },
    });
    assert.equal(fbDup.status, 409);

    // Date History API returns completed plan with myFeedbackSubmitted=true
    const historyRes = await requestJson('/api/v1/dates/history', { token: alice.token });
    assert.equal(historyRes.status, 200);
    const histItems = historyRes.json.data as { planId: string; myFeedbackSubmitted: boolean; status: string }[];
    const found = histItems.find((i) => i.planId === plan._id.toString());
    assert.ok(found);
    assert.equal(found.status, 'COMPLETED');
    assert.equal(found.myFeedbackSubmitted, true);

    // Block cleanup recovery: if block exists without cleanupCompletedAt, retrying block completes cleanup
    const { block } = await safetyRepository.createBlockWithStatus({
      actorUserId: alice.userId,
      targetUserId: bob.userId,
      reason: 'Initial block',
    });
    assert.ok(block);
    assert.equal(block.cleanupCompletedAt, undefined);
    const retriedBlock = await safetyService.block(alice.userId, {
      targetUserId: bob.userId,
      reason: 'Initial block',
    });
    assert.equal(retriedBlock.id, block.id);
    const reloaded = await safetyRepository.findBlock(alice.userId, bob.userId);
    assert.ok(reloaded?.cleanupCompletedAt);

    // High-severity flagging ('Unsafe') + moderation queue priority + publicExplanation privacy
    const unsafeRep = await requestJson('/api/v1/safety/report', {
      method: 'POST',
      token: alice.token,
      body: {
        targetUserId: bob.userId,
        reason: 'Unsafe',
        details: 'Threatening behavior',
        clientSubmissionId: `unsafe-${Date.now()}`,
      },
    });
    assert.equal(unsafeRep.status, 201);
    const unsafeReportId = (unsafeRep.json.data as { id: string }).id;

    const modQueueRes = await requestJson('/api/v1/safety/moderation/reports', {
      headers: { 'x-moderator-secret': TEST_MOD_SECRET },
    });
    assert.equal(modQueueRes.status, 200);
    const modQueue = modQueueRes.json.data as {
      id: string;
      severity: string;
      priorityFlagged: boolean;
    }[];
    const flaggedItem = modQueue.find((r) => r.id === unsafeReportId);
    assert.ok(flaggedItem);
    assert.equal(flaggedItem.severity, 'HIGH');
    assert.equal(flaggedItem.priorityFlagged, true);

    const reviewRes = await requestJson(`/api/v1/safety/moderation/reports/${unsafeReportId}`, {
      method: 'PATCH',
      headers: { 'x-moderator-secret': TEST_MOD_SECRET },
      body: {
        status: 'RESOLVED',
        decision: 'WARNING_ISSUED',
        notes: 'CONFIDENTIAL_INTERNAL_REVIEW_NOTE',
        publicExplanation: 'Safety policy warning issued.',
      },
    });
    assert.equal(reviewRes.status, 200);

    const actionsRes = await requestJson('/api/v1/safety/moderation-actions', {
      token: bob.token,
    });
    assert.equal(actionsRes.status, 200);
    const actionsList = actionsRes.json.data as {
      reportId: string;
      publicExplanation: string | null;
      moderationNotes?: unknown;
    }[];
    const targetAction = actionsList.find((a) => a.reportId === unsafeReportId);
    assert.ok(targetAction);
    assert.equal(targetAction.publicExplanation, 'Safety policy warning issued.');
    assert.equal('moderationNotes' in targetAction, false);
    assert.equal(JSON.stringify(actionsList).includes('CONFIDENTIAL_INTERNAL_REVIEW_NOTE'), false);

    // Appeal 48h SLA + moderator appeal review queue + reportSyncPending reconciliation
    const appealCreate = await requestJson('/api/v1/safety/appeals', {
      method: 'POST',
      token: bob.token,
      body: {
        reportId: unsafeReportId,
        clientAppealId: `app-sla-${Date.now()}`,
        reason: 'Misunderstanding, requesting review.',
      },
    });
    assert.equal(appealCreate.status, 201);
    const appealData = appealCreate.json.data as {
      id: string;
      slaDeadlineAt: string;
      isOverdue: boolean;
    };
    assert.ok(appealData.slaDeadlineAt);
    assert.equal(appealData.isOverdue, false);
    const slaDeltaHours =
      (new Date(appealData.slaDeadlineAt).getTime() - Date.now()) / (60 * 60 * 1000);
    assert.ok(slaDeltaHours > 47 && slaDeltaHours <= 48.1);

    const modAppealsRes = await requestJson('/api/v1/safety/moderation/appeals', {
      headers: { 'x-moderator-secret': TEST_MOD_SECRET },
    });
    assert.equal(modAppealsRes.status, 200);
    const modAppeals = modAppealsRes.json.data as { id: string }[];
    assert.ok(modAppeals.some((a) => a.id === appealData.id));

    const modAppealDetail = await requestJson(
      `/api/v1/safety/moderation/appeals/${appealData.id}`,
      { headers: { 'x-moderator-secret': TEST_MOD_SECRET } }
    );
    assert.equal(modAppealDetail.status, 200);
    assert.equal((modAppealDetail.json.data as { id: string }).id, appealData.id);

    // Report timeline timestamps: UNDER_REVIEW sets reviewStartedAt only; RESOLVED sets resolvedAt
    const tlRep = await requestJson('/api/v1/safety/report', {
      method: 'POST',
      token: alice.token,
      body: { targetUserId: bob.userId, reason: 'Rude', clientSubmissionId: `tl-${Date.now()}` },
    });
    assert.equal(tlRep.status, 201);
    const tlRepId = (tlRep.json.data as { id: string }).id;

    const underReviewRes = await requestJson(`/api/v1/safety/moderation/reports/${tlRepId}`, {
      method: 'PATCH',
      headers: { 'x-moderator-secret': TEST_MOD_SECRET },
      body: { status: 'UNDER_REVIEW', notes: 'Investigating' },
    });
    assert.equal(underReviewRes.status, 200);

    const myReportsUnderReview = await requestJson('/api/v1/safety/reports', { token: alice.token });
    const urItem = (myReportsUnderReview.json.data as {
      id: string;
      status: string;
      reviewStartedAt?: string;
      resolvedAt?: string;
      reviewedAt?: string;
    }[]).find((r) => r.id === tlRepId);
    assert.ok(urItem?.reviewStartedAt);
    assert.equal(urItem?.resolvedAt, undefined);
    assert.equal(urItem?.reviewedAt, undefined);

    const resolvedTlRes = await requestJson(`/api/v1/safety/moderation/reports/${tlRepId}`, {
      method: 'PATCH',
      headers: { 'x-moderator-secret': TEST_MOD_SECRET },
      body: { status: 'RESOLVED', decision: 'DISMISSED', notes: 'Resolved' },
    });
    assert.equal(resolvedTlRes.status, 200);
    const myReportsResolved = await requestJson('/api/v1/safety/reports', { token: alice.token });
    const resItem = (myReportsResolved.json.data as {
      id: string;
      reviewStartedAt?: string;
      resolvedAt?: string;
    }[]).find((r) => r.id === tlRepId);
    assert.ok(resItem?.reviewStartedAt);
    assert.ok(resItem?.resolvedAt);

    // Concurrent appeal sync recovery must NEVER overwrite APPEAL_DECIDED with APPEALED
    // and must NEVER clear a newer reportSyncVersion
    await SafetyReportModel.updateOne(
      { _id: new mongoose.Types.ObjectId(unsafeReportId) },
      { $set: { status: 'APPEAL_DECIDED' } }
    );
    await ModerationAppealModel.updateOne(
      { _id: new mongoose.Types.ObjectId(appealData.id) },
      {
        $set: {
          reportSyncPending: true,
          targetReportStatus: 'APPEALED',
          reportSyncVersion: 1,
        },
      }
    );
    await appealService.reconcilePendingReportSync(new Date());
    const afterStaleReconcile = await SafetyReportModel.findById(unsafeReportId).lean();
    assert.equal(afterStaleReconcile?.status, 'APPEAL_DECIDED');

    // Cancelled and No-Show date history visibility
    await DatePlanModel.create([
      {
        matchId: match._id.toString(),
        users: sorted,
        proposerId: alice.userId,
        status: 'CANCELLED',
        version: 1,
        scheduledFor: new Date(Date.now() - 3 * 60 * 60 * 1000),
        activity: 'Coffee',
        budgetTier: '$',
        venue: { name: 'Cancelled Spot', provider: 'google_places', externalId: 'gp-14c', placeId: 'gp-14c' },
      },
      {
        matchId: match._id.toString(),
        users: sorted,
        proposerId: alice.userId,
        status: 'NO_SHOW',
        version: 1,
        scheduledFor: new Date(Date.now() - 4 * 60 * 60 * 1000),
        activity: 'Dinner',
        budgetTier: '$$',
        venue: { name: 'NoShow Spot', provider: 'google_places', externalId: 'gp-14d', placeId: 'gp-14d' },
      },
    ]);
    const histAll = await requestJson('/api/v1/dates/history', { token: alice.token });
    assert.equal(histAll.status, 200);
    const histStatuses = (histAll.json.data as { status: string }[]).map((h) => h.status);
    assert.ok(histStatuses.includes('CANCELLED'));
    assert.ok(histStatuses.includes('NO_SHOW'));
  });
});
