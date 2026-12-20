import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { after, before, describe, it } from 'node:test';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { initCache } from '../src/config/cache.js';
import { runMeetupCheckinReminderSweep, runMeetupCheckinSweep } from '../src/jobs/proximityJobs.js';
import { DateModeSessionModel } from '../src/modules/dates/dateModeSession.model.js';
import { DatePlanModel } from '../src/modules/dates/datePlan.model.js';
import { MatchModel } from '../src/modules/matches/match.model.js';
import { meetupsRepository } from '../src/modules/meetups/meetups.repository.js';
import { MeetupModel } from '../src/modules/meetups/meetup.model.js';
import {
  resetPlaceValidatorForTests,
  setPlaceValidatorForTests,
} from '../src/modules/meetups/meetups.service.js';
import { SafetyEventModel } from '../src/modules/safety/safety.models.js';
import { TrustedContactModel } from '../src/modules/safety/trustedContact.model.js';
import {
  resetAlertDispatcherForTests,
  setAlertDispatcherForTests,
  type AlertDispatcher,
} from '../src/modules/sos/sos.service.js';
import { SosEventModel } from '../src/modules/sos/sosEvent.model.js';
import { UserModel } from '../src/modules/users/user.model.js';
import { userRepository } from '../src/modules/users/user.repository.js';
import { createApp } from '../src/server.js';
import { setExpoPushSenderForTests } from '../src/services/pushNotifications.js';

let mongod: MongoMemoryServer;
let server: Server;
let baseUrl = '';

async function requestJson(
  path: string,
  options: { method?: string; token?: string; body?: unknown } = {}
): Promise<{ status: number; json: Record<string, unknown>; text: string }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  const res = await fetch(`${baseUrl}${path}`, {
    method: options.method ?? 'GET',
    headers,
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    json = {};
  }
  return { status: res.status, json, text };
}

async function createEligibleUser(
  tag: string,
  gender: 'Man' | 'Women',
  interestedIn: 'Men' | 'Women'
) {
  const email = `p13-${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@example.com`;
  const reg = await requestJson('/api/v1/auth/email/register', {
    method: 'POST',
    body: { email, password: 'Password123!' },
  });
  assert.equal(reg.status, 201);
  const data = reg.json.data as { tokens: { accessToken: string }; user: { id: string } };
  await userRepository.updateById(data.user.id, {
    displayName: `Phase13 ${tag}`,
    dateOfBirth: '1995-05-10',
    gender,
    interestedIn,
    isProfileComplete: true,
    isPhotoVerified: true,
    isAgeVerified: true,
    photoVerifiedAt: new Date(),
    ageVerifiedAt: new Date(),
    isOnboardingComplete: true,
    onboardingStep: 'ONBOARDING_COMPLETED',
  });
  return { userId: data.user.id, token: data.tokens.accessToken };
}

async function createConfirmedDatePair(tag: string) {
  const userA = await createEligibleUser(`${tag}-A`, 'Women', 'Men');
  const userB = await createEligibleUser(`${tag}-B`, 'Man', 'Women');
  const [aId, bId] = [userA.userId, userB.userId].sort();
  const match = await MatchModel.create({
    users: [aId, bId],
    userPairKey: `${aId}:${bId}`,
    status: 'PENDING_DATE',
  });

  const inviteRes = await requestJson('/api/v1/dates/invite', {
    method: 'POST',
    token: userA.token,
    body: {
      matchId: match._id.toString(),
      activity: 'Coffee',
      budgetTier: '$$',
      placeId: 'p13-cafe-place',
      spotName: 'Bean & Leaf',
      scheduledTime: 'Tomorrow evening',
      scheduledFor: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    },
  });
  assert.equal(inviteRes.status, 201, inviteRes.text);
  const dateId = (inviteRes.json.data as { dateInvite: { id: string } }).dateInvite.id;

  const acceptRes = await requestJson(`/api/v1/dates/${dateId}/respond`, {
    method: 'PATCH',
    token: userB.token,
    body: { action: 'ACCEPT', version: 1 },
  });
  assert.equal(acceptRes.status, 200);

  return { userA, userB, matchId: match._id.toString(), dateId };
}

describe('Phase 13 — Date Mode', () => {
  before(async () => {
    mongod = await MongoMemoryServer.create();
    process.env.MONGODB_URI = mongod.getUri();
    process.env.NODE_ENV = 'test';
    await mongoose.connect(mongod.getUri());
    await initCache();

    setPlaceValidatorForTests(async (placeId: string) => ({
      placeId,
      name: 'Bean & Leaf',
      address: '101 Roast Ave, Bengaluru',
      lat: 12.9716,
      lng: 77.5946,
      isOpenNow: true,
      openingHoursSummary: 'Open 08:00 - 23:00',
      wheelchairAccessibleEntrance: true,
      categories: ['cafe'],
    }));

    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => {
        const addr = server.address();
        const port = typeof addr === 'object' && addr ? addr.port : 0;
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  after(async () => {
    resetPlaceValidatorForTests();
    resetAlertDispatcherForTests();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await mongoose.disconnect();
    await mongod.stop();
  });

  it('13A: confirmed date stays INACTIVE until explicit Start Date, resolves meetupId & startedAt, and supports active restoration', async () => {
    const { userA, userB, dateId } = await createConfirmedDatePair('13A');

    // Date details expose meetupId and dateModeActive=false before start
    const detailsBefore = await requestJson(`/api/v1/dates/${dateId}`, { token: userA.token });
    assert.equal(detailsBefore.status, 200);
    const dBefore = detailsBefore.json.data as {
      bothApproved: boolean;
      dateModeActive: boolean;
      meetupId: string | null;
      startedAt: string | null;
    };
    assert.equal(dBefore.bothApproved, true);
    assert.equal(dBefore.dateModeActive, false);
    assert.equal(dBefore.startedAt, null);

    // /api/v1/meetup/active is null before starting Date Mode
    const activeBefore = await requestJson('/api/v1/meetup/active', { token: userA.token });
    assert.equal(activeBefore.status, 200);
    assert.equal((activeBefore.json.data as { activeMeetup: unknown }).activeMeetup, null);

    // End Date is rejected before Date Mode is started
    const meetupId = dBefore.meetupId;
    if (meetupId) {
      const endBeforeStart = await requestJson(`/api/v1/meetup/${meetupId}/end`, {
        method: 'POST',
        token: userA.token,
        body: { reachedHomeSafely: false },
      });
      assert.equal(endBeforeStart.status, 400);
    }

    // Start Date explicitly via /for-date/:dateId/start
    const startRes = await requestJson(`/api/v1/meetup/for-date/${dateId}/start`, {
      method: 'POST',
      token: userA.token,
    });
    assert.equal(startRes.status, 200);
    const started = startRes.json.data as {
      id: string;
      status: string;
      venueName: string;
      startedAt: string;
      nextCheckinAt: string;
      dateModeSessionId: string;
    };
    assert.equal(started.status, 'DATE_MODE_ACTIVE');
    assert.equal(started.venueName, 'Bean & Leaf');
    assert.ok(started.startedAt);
    assert.ok(started.nextCheckinAt);
    const diffMs = new Date(started.nextCheckinAt).getTime() - new Date(started.startedAt).getTime();
    assert.ok(diffMs >= 19 * 60_000 && diffMs <= 21 * 60_000);

    // Duplicate start is idempotent
    const startAgain = await requestJson(`/api/v1/meetup/${started.id}/start`, {
      method: 'POST',
      token: userB.token,
    });
    assert.equal(startAgain.status, 200);
    assert.equal((startAgain.json.data as { dateModeSessionId: string }).dateModeSessionId, started.dateModeSessionId);

    // /api/v1/meetup/active now restores active Date Mode for both participants
    const activeAfterB = await requestJson('/api/v1/meetup/active', { token: userB.token });
    assert.equal(activeAfterB.status, 200);
    const restoredB = (activeAfterB.json.data as { activeMeetup: { id: string; startedAt: string } | null }).activeMeetup;
    assert.equal(restoredB?.id, started.id);
    assert.equal(restoredB?.startedAt, started.startedAt);
  });

  it('13B/13C: 20m check-in records UNANSWERED, sends +5m PD-017 reminder once, and NEED_A_CALL creates no safety event', async () => {
    const { userA, userB, dateId } = await createConfirmedDatePair('13BC');
    const startRes = await requestJson(`/api/v1/meetup/for-date/${dateId}/start`, {
      method: 'POST',
      token: userA.token,
    });
    assert.equal(startRes.status, 200);
    const started = startRes.json.data as { id: string; nextCheckinAt: string };

    // User A confirms ALL_GOOD, User B does not respond
    const checkinA = await requestJson(`/api/v1/meetup/${started.id}/checkin`, {
      method: 'POST',
      token: userA.token,
      body: { status: 'ALL_GOOD', cycleNumber: 1 },
    });
    assert.equal(checkinA.status, 200);

    // Sweep at +20m marks User B UNANSWERED (never ALL_GOOD)
    const dueTime = new Date(new Date(started.nextCheckinAt).getTime() + 100);
    await runMeetupCheckinSweep(dueTime);
    const afterDue = await meetupsRepository.findById(started.id);
    const histB = afterDue?.checkinHistory?.find((h) => h.userId === userB.userId && h.cycleNumber === 1);
    assert.equal(histB?.status, 'UNANSWERED');

    // Sweep at +25m sends exactly one PD-017 reminder and does not duplicate
    const plus5m = new Date(dueTime.getTime() + 5 * 60_000);
    const rem1 = await runMeetupCheckinReminderSweep(plus5m);
    assert.ok(rem1.reminderCount >= 1);
    const afterRem1 = await meetupsRepository.findById(started.id);
    const remEntry = afterRem1?.checkinHistory?.find((h) => h.userId === userB.userId && h.cycleNumber === 1);
    assert.ok(remEntry?.reminderSentAt);
    const rem2 = await runMeetupCheckinReminderSweep(new Date(plus5m.getTime() + 60_000));
    assert.equal(rem2.reminderCount, 0);

    // 13C: NEED_A_CALL must NOT create a SafetyEvent or claim trustedContactsNotified
    const beforeSafetyCount = await SafetyEventModel.countDocuments({ userId: userA.userId });
    const callRes = await requestJson(`/api/v1/dates/${dateId}/checkin`, {
      method: 'POST',
      token: userA.token,
      body: { status: 'NEED_A_CALL' },
    });
    assert.equal(callRes.status, 200);
    assert.equal((callRes.json.data as { urgent: boolean }).urgent, false);
    const afterSafetyCount = await SafetyEventModel.countDocuments({ userId: userA.userId });
    assert.equal(afterSafetyCount, beforeSafetyCount);
  });

  it('13D: End Date accepts reachedHomeSafely=false, completes DatePlan, preserves active SOS, and notifies only confirmed Phase 12 contacts', async () => {
    const { userA, dateId } = await createConfirmedDatePair('13D');
    const startRes = await requestJson(`/api/v1/meetup/for-date/${dateId}/start`, {
      method: 'POST',
      token: userA.token,
    });
    const started = startRes.json.data as { id: string; datePlanId: string; dateModeSessionId: string };

    // Trigger an active SOS during Date Mode
    const sosRes = await requestJson('/api/v1/sos/trigger', {
      method: 'POST',
      token: userA.token,
      body: { meetupId: started.id, locationUnavailable: true },
    });
    assert.equal(sosRes.status, 201);
    const sosId = (sosRes.json.data as { sosEvent: { id: string } }).sosEvent.id;

    // End Date with reachedHomeSafely: false
    const endRes = await requestJson(`/api/v1/meetup/${started.id}/end`, {
      method: 'POST',
      token: userA.token,
      body: { reachedHomeSafely: false, notifyEmergencyContact: false },
    });
    assert.equal(endRes.status, 200);

    // DatePlan -> COMPLETED, DateModeSession -> ENDED with reachedHomeSafely: false, SOS remains ACTIVE
    const plan = await DatePlanModel.findById(started.datePlanId).lean();
    assert.equal(plan?.status, 'COMPLETED');
    const session = await DateModeSessionModel.findById(started.dateModeSessionId).lean();
    assert.equal(session?.status, 'ENDED');
    assert.equal(session?.reachedHome?.find((r) => r.userId === userA.userId)?.reachedHomeSafely, false);
    const sosAfter = await SosEventModel.findById(sosId).lean();
    assert.equal(sosAfter?.status, 'ACTIVE');

    // Second Date: safe-home notification uses confirmed Phase 12 TrustedContact only
    const pair2 = await createConfirmedDatePair('13D-SAFE');
    const start2 = await requestJson(`/api/v1/meetup/for-date/${pair2.dateId}/start`, {
      method: 'POST',
      token: pair2.userA.token,
    });
    const started2 = start2.json.data as { id: string };

    await TrustedContactModel.create([
      {
        userId: pair2.userA.userId,
        name: 'Confirmed Contact',
        phone: '+14155550901',
        consentStatus: 'CONFIRMED',
        confirmedAt: new Date(),
      },
      {
        userId: pair2.userA.userId,
        name: 'Pending Contact',
        phone: '+14155550902',
        consentStatus: 'PENDING',
      },
    ]);

    const safeHomeSentPhones: string[] = [];
    const customDispatcher: AlertDispatcher = {
      sendSosAlert: async () => ({ providerMessageId: 'sos-1', ackAt: new Date().toISOString() }),
      sendSosCancelled: async () => ({ providerMessageId: 'cancel-1', ackAt: new Date().toISOString() }),
      sendSafeHomeNotification: async ({ toPhone }) => {
        safeHomeSentPhones.push(toPhone);
      },
    };
    setAlertDispatcherForTests(customDispatcher);

    const end2 = await requestJson(`/api/v1/meetup/${started2.id}/end`, {
      method: 'POST',
      token: pair2.userA.token,
      body: { reachedHomeSafely: true, notifyEmergencyContact: true },
    });
    assert.equal(end2.status, 200);
    assert.equal((end2.json.data as { emergencyContactNotified: boolean }).emergencyContactNotified, true);
    assert.deepEqual(safeHomeSentPhones, ['+14155550901']);

    // Idempotent second end does NOT send duplicate safe-home notification
    const end2Again = await requestJson(`/api/v1/meetup/${started2.id}/end`, {
      method: 'POST',
      token: pair2.userA.token,
      body: { reachedHomeSafely: true, notifyEmergencyContact: true },
    });
    assert.equal(end2Again.status, 200);
    assert.equal(safeHomeSentPhones.length, 1);
  });

  it('13E-REGRESSION: response window, independent per-user schedules, concurrent End Date, and partial completion recovery', async () => {
    const { userA, userB, dateId } = await createConfirmedDatePair('13E');
    const startRes = await requestJson(`/api/v1/meetup/for-date/${dateId}/start`, {
      method: 'POST',
      token: userA.token,
    });
    const started = startRes.json.data as { id: string; nextCheckinAt: string; datePlanId: string };
    const dueAt = new Date(started.nextCheckinAt);

    // 1. At dueAt + 100ms with 10m response window: marks DUE, does NOT mark UNANSWERED yet
    await runMeetupCheckinSweep(new Date(dueAt.getTime() + 100), { responseWindowMs: 10 * 60_000 });
    const atDue = await meetupsRepository.findById(started.id);
    assert.equal(atDue?.participantCheckIns?.[userA.userId]?.status, 'PENDING');
    assert.ok(atDue?.participantCheckIns?.[userA.userId]?.dueNotifiedAt);
    assert.equal(atDue?.checkinHistory?.length ?? 0, 0);

    // User A responds ALL_GOOD within response window -> User A's nextDueAt advances +20m independently
    const respA = await requestJson(`/api/v1/meetup/${started.id}/checkin`, {
      method: 'POST',
      token: userA.token,
      body: { status: 'ALL_GOOD', cycleNumber: 1 },
    });
    assert.equal(respA.status, 200);

    // At dueAt + 5m: User B gets reminderSentAt, still PENDING (not UNANSWERED yet)
    await runMeetupCheckinSweep(new Date(dueAt.getTime() + 5 * 60_000), { responseWindowMs: 10 * 60_000 });
    const at5m = await meetupsRepository.findById(started.id);
    assert.equal(at5m?.participantCheckIns?.[userB.userId]?.status, 'PENDING');
    assert.ok(at5m?.participantCheckIns?.[userB.userId]?.reminderSentAt);

    // At dueAt + 10m (after response window): ONLY User B is marked UNANSWERED and advances to cycle 2; User A stays on their own schedule
    await runMeetupCheckinSweep(new Date(dueAt.getTime() + 10 * 60_000), { responseWindowMs: 10 * 60_000 });
    const at10m = await meetupsRepository.findById(started.id);
    assert.equal(at10m?.participantCheckIns?.[userB.userId]?.cycleNumber, 2);
    assert.equal(
      at10m?.checkinHistory?.find((h) => h.userId === userB.userId && h.cycleNumber === 1)?.status,
      'UNANSWERED'
    );
    assert.equal(
      at10m?.checkinHistory?.find((h) => h.userId === userA.userId && h.cycleNumber === 1)?.status,
      'ALL_GOOD'
    );
    assert.ok(at10m?.participantCheckIns?.[userA.userId]?.dueAt);
    assert.ok(at10m?.participantCheckIns?.[userB.userId]?.dueAt);
    assert.ok(
      new Date(at10m!.participantCheckIns![userA.userId]!.dueAt!).getTime() <
        new Date(at10m!.participantCheckIns![userB.userId]!.dueAt!).getTime()
    );

    // 2. Concurrent End Date with notifyEmergencyContact sends safe-home notification at most once
    await TrustedContactModel.create({
      userId: userA.userId,
      name: 'Concurrent Contact',
      phone: '+14155550911',
      consentStatus: 'CONFIRMED',
      confirmedAt: new Date(),
    });
    const concurrentPhones: string[] = [];
    setAlertDispatcherForTests({
      sendSosAlert: async () => ({ providerMessageId: 'sos', ackAt: new Date().toISOString() }),
      sendSosCancelled: async () => ({ providerMessageId: 'c', ackAt: new Date().toISOString() }),
      sendSafeHomeNotification: async ({ toPhone }) => {
        concurrentPhones.push(toPhone);
      },
    });
    const [c1, c2] = await Promise.all([
      requestJson(`/api/v1/meetup/${started.id}/end`, {
        method: 'POST',
        token: userA.token,
        body: { reachedHomeSafely: true, notifyEmergencyContact: true },
      }),
      requestJson(`/api/v1/meetup/${started.id}/end`, {
        method: 'POST',
        token: userA.token,
        body: { reachedHomeSafely: true, notifyEmergencyContact: true },
      }),
    ]);
    assert.equal(c1.status, 200);
    assert.equal(c2.status, 200);
    assert.equal(concurrentPhones.length, 1);

    // 3. Partial completion recovery: if DatePlan remained CONFIRMED after Meetup COMPLETED, retry reconciles it to COMPLETED
    await DatePlanModel.findByIdAndUpdate(started.datePlanId, { $set: { status: 'CONFIRMED' } });
    const healRes = await requestJson(`/api/v1/meetup/${started.id}/end`, {
      method: 'POST',
      token: userA.token,
      body: { reachedHomeSafely: true, notifyEmergencyContact: true },
    });
    assert.equal(healRes.status, 200);
    const healedPlan = await DatePlanModel.findById(started.datePlanId).lean();
    assert.equal(healedPlan?.status, 'COMPLETED');
    assert.equal(concurrentPhones.length, 1);
  });

  it('13F-REGRESSION: multi-cycle check-in, NEED_HELP continuation, background push reminder, resumed feedback via meetupId, and interrupted End Date notification recovery', async () => {
    const { userA, userB, dateId } = await createConfirmedDatePair('13F');
    const startRes = await requestJson(`/api/v1/meetup/for-date/${dateId}/start`, {
      method: 'POST',
      token: userA.token,
    });
    const started = startRes.json.data as {
      id: string;
      nextCheckinAt: string;
      datePlanId: string;
      dateModeSessionId?: string;
    };

    // Enable push notifications for userB to verify background reminder push delivery
    await UserModel.findByIdAndUpdate(userB.userId, {
      $set: {
        'permissions.notifications': true,
        pushToken: 'ExponentPushToken[phase13-test-userB]',
      },
    });
    const sentPushes: Array<{ pushToken?: string; title: string; body: string }> = [];
    setExpoPushSenderForTests(async (params) => {
      sentPushes.push(params);
    });

    const m0 = await meetupsRepository.findById(started.id);
    const dueAt = m0!.nextCheckinAt!;

    // 1. User A responds ALL_GOOD in cycle 1, then advances to cycle 2 and responds ALL_GOOD in cycle 2
    const c1RespA = await requestJson(`/api/v1/meetup/${started.id}/checkin`, {
      method: 'POST',
      token: userA.token,
      body: { status: 'ALL_GOOD', cycleNumber: 1 },
    });
    assert.equal(c1RespA.status, 200);

    // At dueAt + 5m: User B gets background push reminder ONCE, and User A (whose nextDueAt=now+20m has passed) advances to cycle 2 PENDING
    await runMeetupCheckinSweep(new Date(dueAt.getTime() + 5 * 60_000), { responseWindowMs: 10 * 60_000 });
    await runMeetupCheckinSweep(new Date(dueAt.getTime() + 6 * 60_000), { responseWindowMs: 10 * 60_000 });
    assert.equal(sentPushes.length, 1);
    assert.equal(sentPushes[0]?.pushToken, 'ExponentPushToken[phase13-test-userB]');

    const c2RespA = await requestJson(`/api/v1/meetup/${started.id}/checkin`, {
      method: 'POST',
      token: userA.token,
      body: { status: 'ALL_GOOD', cycleNumber: 2 },
    });
    assert.equal(c2RespA.status, 200);
    const afterC2Session = await DateModeSessionModel.findById(started.dateModeSessionId).lean();
    assert.ok(
      afterC2Session?.checkIns?.some(
        (c: any) => c.userId === userA.userId && c.cycleNumber === 2 && c.status === 'ALL_GOOD'
      )
    );

    // 2. User B responds NEED_HELP -> scheduler still advances User B to next cycle while preserving NEED_HELP in history
    const helpRespB = await requestJson(`/api/v1/meetup/${started.id}/checkin`, {
      method: 'POST',
      token: userB.token,
      body: { status: 'NEED_HELP' },
    });
    assert.equal(helpRespB.status, 200);
    const afterHelp = await meetupsRepository.findById(started.id);
    const bCycle = afterHelp?.participantCheckIns?.[userB.userId]?.cycleNumber ?? 1;
    const bNextDue = afterHelp?.participantCheckIns?.[userB.userId]?.nextDueAt;
    assert.ok(bNextDue);
    await runMeetupCheckinSweep(new Date(bNextDue!.getTime() + 1000), { responseWindowMs: 10 * 60_000 });
    const afterHelpAdvance = await meetupsRepository.findById(started.id);
    assert.equal(afterHelpAdvance?.participantCheckIns?.[userB.userId]?.cycleNumber, bCycle + 1);
    assert.equal(afterHelpAdvance?.participantCheckIns?.[userB.userId]?.status, 'PENDING');
    assert.equal(
      afterHelpAdvance?.checkinHistory?.find((h) => h.userId === userB.userId && h.cycleNumber === bCycle)?.status,
      'NEED_HELP'
    );

    // 3. Interrupted End Date notification recovery (safe-home fails on 1st attempt, succeeds on retry preserving original choice, no duplicate on 2nd retry)
    await TrustedContactModel.create({
      userId: userA.userId,
      name: 'Recovery Contact',
      phone: '+14155550922',
      consentStatus: 'CONFIRMED',
      confirmedAt: new Date(),
    });
    let safeHomeCalls = 0;
    let shouldFailSafeHome = true;
    setAlertDispatcherForTests({
      sendSosAlert: async () => ({ providerMessageId: 'sos', ackAt: new Date().toISOString() }),
      sendSosCancelled: async () => ({ providerMessageId: 'c', ackAt: new Date().toISOString() }),
      sendSafeHomeNotification: async () => {
        if (shouldFailSafeHome) {
          throw new Error('Transient SMS outage');
        }
        safeHomeCalls += 1;
      },
    });
    const endAttempt1 = await requestJson(`/api/v1/meetup/${started.id}/end`, {
      method: 'POST',
      token: userA.token,
      body: { reachedHomeSafely: true, notifyEmergencyContact: true },
    });
    assert.equal(endAttempt1.status, 200);
    assert.equal((endAttempt1.json.data as { emergencyContactNotified: boolean }).emergencyContactNotified, false);

    shouldFailSafeHome = false;
    // Retry even without re-specifying notifyEmergencyContact -> preserves original safe-home choice and delivers once
    const endRetry = await requestJson(`/api/v1/meetup/${started.id}/end`, {
      method: 'POST',
      token: userA.token,
      body: { reachedHomeSafely: true },
    });
    assert.equal(endRetry.status, 200);
    assert.equal((endRetry.json.data as { emergencyContactNotified: boolean }).emergencyContactNotified, true);
    assert.equal(safeHomeCalls, 1);

    const endRetry2 = await requestJson(`/api/v1/meetup/${started.id}/end`, {
      method: 'POST',
      token: userA.token,
      body: { reachedHomeSafely: true, notifyEmergencyContact: true },
    });
    assert.equal(endRetry2.status, 200);
    assert.equal(safeHomeCalls, 1);

    // 4. Resumed Private Feedback submitted with meetupId (no dateId in URL) succeeds
    const fbRes = await requestJson(`/api/v1/dates/${started.id}/feedback`, {
      method: 'POST',
      token: userA.token,
      body: { wouldMeetAgain: true, vibeRating: 'Great vibe', notes: 'Resumed date feedback' },
    });
    assert.equal(fbRes.status, 200);
    assert.equal((fbRes.json.data as { recorded: boolean }).recorded, true);

    setExpoPushSenderForTests(null);
    void MeetupModel;
  });

  it('13G-REGRESSION: failed reminder push retries until delivered without duplicating, and partial safe-home delivery retries only failed recipients with stale in-flight recovery', async () => {
    const { userA, userB, dateId } = await createConfirmedDatePair('13G');
    const startRes = await requestJson(`/api/v1/meetup/for-date/${dateId}/start`, {
      method: 'POST',
      token: userA.token,
    });
    const started = startRes.json.data as { id: string; nextCheckinAt: string };
    const dueAt = new Date(started.nextCheckinAt);

    // 1. Push provider fails on 1st sweep, succeeds on 2nd sweep, and is deduplicated on 3rd sweep
    await UserModel.findByIdAndUpdate(userB.userId, {
      $set: {
        'permissions.notifications': true,
        pushToken: 'ExponentPushToken[phase13-retry-userB]',
      },
    });
    let pushAttempts = 0;
    const deliveredTokens: string[] = [];
    setExpoPushSenderForTests(async (params) => {
      pushAttempts += 1;
      if (pushAttempts === 1) {
        throw new Error('Expo push outage');
      }
      if (params.pushToken) deliveredTokens.push(params.pushToken);
    });

    await runMeetupCheckinSweep(new Date(dueAt.getTime() + 5 * 60_000), { responseWindowMs: 10 * 60_000 });
    assert.equal(pushAttempts, 1);
    assert.equal(deliveredTokens.length, 0);

    await runMeetupCheckinSweep(new Date(dueAt.getTime() + 6 * 60_000), { responseWindowMs: 10 * 60_000 });
    assert.equal(pushAttempts, 2);
    assert.deepEqual(deliveredTokens, ['ExponentPushToken[phase13-retry-userB]']);

    await runMeetupCheckinSweep(new Date(dueAt.getTime() + 7 * 60_000), { responseWindowMs: 10 * 60_000 });
    assert.equal(pushAttempts, 2);
    setExpoPushSenderForTests(null);

    // 2. Partial safe-home delivery + stale in-flight recovery + retry only failed recipient
    await TrustedContactModel.create([
      {
        userId: userA.userId,
        name: 'Contact One',
        phone: '+14155550931',
        consentStatus: 'CONFIRMED',
        confirmedAt: new Date(),
      },
      {
        userId: userA.userId,
        name: 'Contact Two',
        phone: '+14155550932',
        consentStatus: 'CONFIRMED',
        confirmedAt: new Date(),
      },
    ]);

    const deliveredPhones: string[] = [];
    let failSecond = true;
    setAlertDispatcherForTests({
      sendSosAlert: async () => ({ providerMessageId: 'sos', ackAt: new Date().toISOString() }),
      sendSosCancelled: async () => ({ providerMessageId: 'c', ackAt: new Date().toISOString() }),
      sendSafeHomeNotification: async ({ toPhone }) => {
        if (failSecond && toPhone === '+14155550932') {
          throw new Error('Recipient 2 temporary carrier error');
        }
        deliveredPhones.push(toPhone);
      },
    });

    const partialRes = await requestJson(`/api/v1/meetup/${started.id}/end`, {
      method: 'POST',
      token: userA.token,
      body: { reachedHomeSafely: true, notifyEmergencyContact: true },
    });
    assert.equal(partialRes.status, 200);
    const partialData = partialRes.json.data as {
      emergencyContactNotified: boolean;
      safeHomeDeliveryStatus: string;
      safeHomeDeliveredCount: number;
      safeHomeFailedCount: number;
    };
    assert.equal(partialData.emergencyContactNotified, false);
    assert.equal(partialData.safeHomeDeliveryStatus, 'PARTIAL');
    assert.equal(partialData.safeHomeDeliveredCount, 1);
    assert.equal(partialData.safeHomeFailedCount, 1);
    assert.deepEqual(deliveredPhones, ['+14155550931']);

    // Simulate interrupted stale in-flight attempt (35s old) -> retry recovers and sends ONLY to +14155550932
    await MeetupModel.updateOne(
      { _id: started.id },
      {
        $set: {
          [`completionActions.${userA.userId}.safeHomeInFlight`]: true,
          [`completionActions.${userA.userId}.safeHomeInFlightAt`]: new Date(Date.now() - 35_000),
        },
      }
    );
    failSecond = false;
    const retryRes = await requestJson(`/api/v1/meetup/${started.id}/end`, {
      method: 'POST',
      token: userA.token,
      body: { reachedHomeSafely: true, notifyEmergencyContact: true },
    });
    assert.equal(retryRes.status, 200);
    const retryData = retryRes.json.data as {
      emergencyContactNotified: boolean;
      safeHomeDeliveryStatus: string;
      safeHomeDeliveredCount: number;
      safeHomeFailedCount: number;
    };
    assert.equal(retryData.emergencyContactNotified, true);
    assert.equal(retryData.safeHomeDeliveryStatus, 'SENT');
    assert.equal(retryData.safeHomeDeliveredCount, 2);
    assert.equal(retryData.safeHomeFailedCount, 0);
    assert.deepEqual(deliveredPhones, ['+14155550931', '+14155550932']);
  });

  it('13H-REGRESSION: rejected Expo push ticket (HTTP 200 error), malformed response, and stale in-flight reminder recovery', async () => {
    const { userA, userB, dateId } = await createConfirmedDatePair('13H');
    const startRes = await requestJson(`/api/v1/meetup/for-date/${dateId}/start`, {
      method: 'POST',
      token: userA.token,
    });
    const started = startRes.json.data as { id: string; nextCheckinAt: string };
    const dueAt = new Date(started.nextCheckinAt);

    await UserModel.findByIdAndUpdate(userB.userId, {
      $set: {
        'permissions.notifications': true,
        pushToken: 'ExponentPushToken[phase13-ticket-userB]',
      },
    });

    setExpoPushSenderForTests(null);
    const originalFetch = globalThis.fetch;
    let fetchCalls = 0;
    try {
      globalThis.fetch = (async () => {
        fetchCalls += 1;
        if (fetchCalls === 1) {
          // HTTP 200 with rejected Expo ticket
          return new Response(
            JSON.stringify({
              data: {
                status: 'error',
                message: 'DeviceNotRegistered',
                details: { error: 'DeviceNotRegistered' },
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (fetchCalls === 2) {
          // HTTP 200 with malformed non-JSON body
          return new Response('not-json', { status: 200 });
        }
        if (fetchCalls === 3) {
          // HTTP 200 with status: "ok" but missing ticket id
          return new Response(
            JSON.stringify({ data: { status: 'ok' } }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (fetchCalls === 4) {
          // HTTP 200 with status: "ok" and empty/whitespace ticket id
          return new Response(
            JSON.stringify({ data: { status: 'ok', id: '   ' } }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (fetchCalls === 5) {
          // HTTP 200 with status: "ok" and invalid non-string ticket id
          return new Response(
            JSON.stringify({ data: { status: 'ok', id: 12345 } }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response(
          JSON.stringify({ data: { status: 'ok', id: 'expo-ticket-13h' } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }) as typeof fetch;

      // 1st sweep: rejected Expo ticket -> NOT marked delivered
      await runMeetupCheckinSweep(new Date(dueAt.getTime() + 5 * 60_000), { responseWindowMs: 10 * 60_000 });
      const afterReject = await meetupsRepository.findById(started.id);
      assert.equal(fetchCalls, 1);
      assert.equal(afterReject?.participantCheckIns?.[userB.userId]?.reminderPushDeliveredAt, undefined);

      // 2nd sweep: malformed response -> NOT marked delivered
      await runMeetupCheckinSweep(new Date(dueAt.getTime() + 6 * 60_000), { responseWindowMs: 10 * 60_000 });
      const afterMalformed = await meetupsRepository.findById(started.id);
      assert.equal(fetchCalls, 2);
      assert.equal(afterMalformed?.participantCheckIns?.[userB.userId]?.reminderPushDeliveredAt, undefined);

      // 3rd–5th sweeps: missing, empty, and invalid ticket IDs -> NOT marked delivered
      for (const [idx, minOffset] of [
        [3, 6.2],
        [4, 6.4],
        [5, 6.6],
      ] as const) {
        await runMeetupCheckinSweep(new Date(dueAt.getTime() + minOffset * 60_000), {
          responseWindowMs: 10 * 60_000,
        });
        const afterInvalidId = await meetupsRepository.findById(started.id);
        assert.equal(fetchCalls, idx);
        assert.equal(afterInvalidId?.participantCheckIns?.[userB.userId]?.reminderPushDeliveredAt, undefined);
      }

      // Simulate abandoned stale in-flight reminder push (35s old) -> 6th sweep reclaims & succeeds
      const sweep6Time = new Date(dueAt.getTime() + 7 * 60_000);
      await MeetupModel.updateOne(
        { _id: started.id },
        {
          $set: {
            [`participantCheckIns.${userB.userId}.reminderPushInFlight`]: true,
            [`participantCheckIns.${userB.userId}.reminderPushInFlightAt`]: new Date(
              sweep6Time.getTime() - 35_000
            ),
          },
        }
      );

      await runMeetupCheckinSweep(sweep6Time, { responseWindowMs: 10 * 60_000 });
      const afterRecovered = await meetupsRepository.findById(started.id);
      assert.equal(fetchCalls, 6);
      assert.ok(afterRecovered?.participantCheckIns?.[userB.userId]?.reminderPushDeliveredAt);

      // Next sweep: already delivered -> no duplicate fetch
      await runMeetupCheckinSweep(new Date(dueAt.getTime() + 8 * 60_000), { responseWindowMs: 10 * 60_000 });
      assert.equal(fetchCalls, 6);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
