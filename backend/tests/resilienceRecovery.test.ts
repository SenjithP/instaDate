import assert from 'node:assert/strict';
import http from 'node:http';
import { describe, it, beforeEach } from 'node:test';
import express from 'express';
import { computeRedisRetryDelayMs, cache } from '../src/config/cache.js';
import { jobHealthRegistry } from '../src/jobs/jobHealth.js';
import { IndependentJobRunner, JobTimeoutError } from '../src/jobs/jobRunner.js';
import { buildProximityJobDefinitions } from '../src/jobs/proximityJobs.js';
import { pendingOperationRepository } from '../src/modules/dates/pendingOperation.model.js';
import { datesRepository } from '../src/modules/dates/dates.repository.js';
import { datePlanRepository } from '../src/modules/dates/datePlan.repository.js';
import { reconcilePendingDateCreateOperation } from '../src/modules/dates/dates.service.js';
import { matchesRepository } from '../src/modules/matches/matches.repository.js';
import { safetyRepository } from '../src/modules/safety/safety.repository.js';
import {
  dispatchSosAlertsToConfirmedContacts,
  resetAlertDispatcherForTests,
  setAlertDispatcherForTests,
} from '../src/modules/sos/sos.service.js';
import {
  decodeMediaCleanupEntry,
  encodeMediaCleanupEntry,
} from '../src/modules/users/user.repository.js';
import { sosRepository } from '../src/modules/sos/sos.repository.js';
import { fetchWithDeadline, ProviderTimeoutError } from '../src/utils/providerRequest.js';
import {
  createRequestDeadlineMiddleware,
  getRequestAbortSignal,
} from '../src/utils/requestDeadline.js';
import { errorHandler } from '../src/middlewares/errorHandler.js';

describe('Release 1 — Resilience, Deadlock & Failure Recovery', () => {
  it('cancelling SOS during contact lookup prevents submission and invalidates the claim', async t => {
    const userId = 'cancel-before-send';
    const { event } = await sosRepository.createEvent({ userId, trackingToken: 'cancel-before-send' });
    let release!: () => void;
    let started!: () => void;
    const blocked = new Promise<void>(resolve => { release = resolve; });
    const waiting = new Promise<void>(resolve => { started = resolve; });
    t.mock.method(safetyRepository, 'listTrustedContacts', async () => {
      started();
      await blocked;
      return [{ id: 'test', name: 'Test', phoneE164: '+14155550100', consentStatus: 'CONFIRMED' }];
    });
    let calls = 0;
    t.after(() => resetAlertDispatcherForTests());
    setAlertDispatcherForTests({
      async sendSosAlert() { calls++; },
      async sendSosCancelled() {},
    });
    const dispatch = dispatchSosAlertsToConfirmedContacts({
      userId, sosEventId: event.id, userName: 'Test', liveTrackingUrl: 'https://example.invalid/test',
    });
    await waiting;
    await sosRepository.cancelActiveForUser(userId, event.id);
    release();
    await assert.rejects(dispatch, { code: 'SOS_INACTIVE' });
    assert.equal(calls, 0);
    assert.equal((await sosRepository.findById(event.id))?.status, 'CANCELLED');
    assert.equal((await sosRepository.claimDispatchLock(event.id)).claimed, false);
    await assert.rejects(dispatchSosAlertsToConfirmedContacts({
      userId, sosEventId: event.id, userName: 'Test', liveTrackingUrl: 'https://example.invalid/test',
    }), { code: 'SOS_INACTIVE' });
    assert.equal(calls, 0);
  });

  it('reopens a rolled-back DATE_CREATE on the same proposal ID and keeps subsequent failures queued', async () => {
    const input = {
      operationKey: 'date_create:reopen', operationType: 'DATE_CREATE' as const,
      entityId: 'reopen', actorId: 'actor', matchId: 'match',
      expectedVersion: 0, targetVersion: 1, targetMatchStatus: 'INVITE_SENT',
    };
    const repo = pendingOperationRepository;
    await repo.upsertPending(input);
    await repo.markReconciled(input.operationKey);
    assert.equal((await repo.upsertPending(input)).status, 'PENDING');
    await repo.recordRetryFailure(input.operationKey, 'match unavailable', new Date());
    assert.equal((await repo.upsertPending(input)).retryCount, 1);
    assert.ok((await repo.listPending()).some(op => op.operationKey === input.operationKey));
    assert.deepEqual(await Promise.all([
      repo.completeDateCreate(input.operationKey),
      repo.completeDateCreate(input.operationKey),
    ]), [true, false]);
  });

  it('sends a newly created SOS once during receipt read failure after recording the attempt', async (t) => {
    const userId = 'fresh-alert';
    const { event } = await sosRepository.createEvent({ userId, trackingToken: 'fresh-alert' });
    t.mock.method(safetyRepository, 'listTrustedContacts', async () => [
      { id: 'fresh', name: 'Test', phoneE164: '+14155550100', consentStatus: 'CONFIRMED' },
    ]);
    t.mock.method(sosRepository, 'findRecipientReceipts', async () => { throw new Error('offline'); });
    let calls = 0;
    t.after(() => resetAlertDispatcherForTests());
    setAlertDispatcherForTests({
      async sendSosAlert() {
        calls++;
        const stored = await sosRepository.findById(event.id);
        assert.equal(stored?.dispatchedRecipients?.[0]?.status, 'PENDING');
        return { providerMessageId: 'ack', ackAt: new Date().toISOString() };
      },
      async sendSosCancelled() {},
    });
    const input = { sosEventId: event.id, userId, userName: 'Test', liveTrackingUrl: 'https://example.invalid/fresh' };
    assert.equal((await dispatchSosAlertsToConfirmedContacts({ ...input, newlyCreated: true })).deliveryStatus, 'SENT');
    await dispatchSosAlertsToConfirmedContacts(input);
    assert.equal(calls, 1);
  });

  it('distinguishes unsent SOS from uncertain delivery and refuses unregistered sends', async (t) => {
    const userId = 'recovery-test';
    const { event } = await sosRepository.createEvent({ userId, trackingToken: 'local-recovery' });
    const send = () => dispatchSosAlertsToConfirmedContacts({
      sosEventId: event.id, userId, userName: 'Test', liveTrackingUrl: 'https://example.invalid/local',
    });
    let calls = 0;
    t.after(() => resetAlertDispatcherForTests());
    setAlertDispatcherForTests({
      async sendSosAlert() {
        calls++;
        return { providerMessageId: 'ack', ackAt: new Date().toISOString() };
      },
      async sendSosCancelled() {},
    });
    t.mock.method(safetyRepository, 'listTrustedContacts', async () => [
      { id: 'contact', name: 'Test', phoneE164: '+14155550100', consentStatus: 'CONFIRMED' },
    ]);
    const unavailable = async () => { throw new Error('storage offline'); };
    const read = t.mock.method(sosRepository, 'findRecipientReceipts', unavailable);
    assert.equal((await send()).deliveryStatus, 'PROVIDER_FAILED');
    assert.equal(calls, 0);
    read.mock.restore();
    const save = t.mock.method(sosRepository, 'setDispatchedRecipients', unavailable);
    await assert.rejects(send(), /could not be registered/);
    assert.equal(calls, 0);
    save.mock.restore();
    assert.equal((await send()).deliveryStatus, 'SENT');
    assert.equal((await send()).deliveryStatus, 'SENT');
    assert.equal(calls, 1);
  });

  beforeEach(() => {
    jobHealthRegistry.resetForTests();
  });

  it('Issue 1 & 21: hanging exports job never stalls unrelated jobs across 5 cycles and records timeout/overdue health', async () => {
    const runner = new IndependentJobRunner();
    const counts: Record<string, number> = {
      recovery: 0,
      discovery: 0,
      interests: 0,
      location: 0,
      checkins: 0,
      proposals: 0,
      appeals: 0,
      exports: 0,
      account_deletions: 0,
    };

    const neverResolves = new Promise<void>(() => {});
    const makeDefs = () =>
      buildProximityJobDefinitions(new Date(), 'req-test', {
        timeoutMs: 40,
        expectedIntervalMs: 50,
        jobs: {
          recovery: async () => { counts.recovery += 1; },
          discovery: async () => { counts.discovery += 1; return { expiredCount: 0 }; },
          interests: async () => { counts.interests += 1; return { expiredCount: 0 }; },
          location: async () => { counts.location += 1; return { expiredCount: 0 }; },
          checkins: async () => { counts.checkins += 1; return { dueCount: 0, reminderCount: 0 }; },
          proposals: async () => { counts.proposals += 1; return { expiredCount: 0 }; },
          appeals: async () => { counts.appeals += 1; },
          exports: async () => {
            counts.exports += 1;
            await neverResolves;
          },
          account_deletions: async () => { counts.account_deletions += 1; },
        },
      });

    for (let cycle = 0; cycle < 5; cycle += 1) {
      await runner.runBatch(makeDefs(), new Date(), `cycle-${cycle}`);
    }

    for (const name of [
      'recovery',
      'discovery',
      'interests',
      'location',
      'checkins',
      'proposals',
      'appeals',
      'account_deletions',
    ]) {
      assert.equal(counts[name], 5, `${name} should execute all 5 cycles`);
    }
    assert.equal(counts.exports, 1, 'hanging exports job must retain execution lock without overlapping');

    const exportHealth = jobHealthRegistry.getSnapshot('exports', Date.now() + 500);
    assert.ok(exportHealth);
    assert.equal(exportHealth.status, 'timed_out');
    assert.ok(exportHealth.totalTimeouts >= 1);
    assert.equal(exportHealth.isOverdue, true);
    assert.ok(JobTimeoutError);
  });

  it('Issue 12: jobHealthRegistry flags registered jobs that never start as overdue', () => {
    jobHealthRegistry.register('missed_first_run', 50, 100);
    const snap = jobHealthRegistry.getSnapshot('missed_first_run', Date.now() + 250);
    assert.ok(snap);
    assert.equal(snap.status, 'idle');
    assert.equal(snap.isOverdue, true);
  });

  it('Issue 1 (unhandledRejection): exhausted job retries never produce unhandledRejection', async () => {
    const runner = new IndependentJobRunner();
    let unhandled = false;
    const onUnhandled = () => {
      unhandled = true;
    };
    process.once('unhandledRejection', onUnhandled);
    try {
      const outcome = await runner.runJob({
        name: 'always_fails',
        maxAttempts: 2,
        timeoutMs: 1_000,
        work: async () => {
          throw new Error('simulated failure');
        },
      });
      assert.equal(outcome.status, 'rejected');
      await new Promise((r) => setTimeout(r, 20));
      assert.equal(unhandled, false);
    } finally {
      process.removeListener('unhandledRejection', onUnhandled);
    }
  });

  it('Issue 5: request deadline middleware aborts downstream signal on timeout', async () => {
    const app = express();
    app.use(createRequestDeadlineMiddleware(30));
    let aborted = false;
    app.get('/slow', (_req, res) => {
      const signal = getRequestAbortSignal();
      signal?.addEventListener('abort', () => {
        aborted = true;
      });
      setTimeout(() => {
        if (!res.headersSent) res.json({ ok: true });
      }, 150);
    });
    app.use(errorHandler);

    const srv = http.createServer(app);
    await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', resolve));
    const addr = srv.address() as { port: number };
    try {
      const res = await fetch(`http://127.0.0.1:${addr.port}/slow`);
      assert.equal(res.status, 503);
      assert.equal(aborted, true);
    } finally {
      await new Promise<void>((resolve) => srv.close(() => resolve()));
    }
  });

  it('Issue 6: Redis retry backoff never gives up (never returns null) and stays bounded', () => {
    for (let attempt = 1; attempt <= 50; attempt += 1) {
      const delay = computeRedisRetryDelayMs(attempt);
      assert.equal(typeof delay, 'number');
      assert.ok(delay >= 250 && delay <= 30_500);
    }
  });

  it('Issue 10: pending operations record retry backoff and escalate to MANUAL_REVIEW after maxRetries', async () => {
    const opKey = `resilience-op-${Date.now()}`;
    await pendingOperationRepository.upsertPending({
      operationKey: opKey,
      operationType: 'DATE_RESPONSE',
      entityId: 'plan-1',
      matchId: 'match-1',
      actorId: 'user-1',
      expectedVersion: 1,
      targetVersion: 2,
    });

    const firstStatus = await pendingOperationRepository.recordRetryFailure(opKey, 'TIMEOUT', new Date(), 2);
    assert.equal(firstStatus, 'PENDING');
    const secondStatus = await pendingOperationRepository.recordRetryFailure(opKey, 'TIMEOUT', new Date(), 2);
    assert.equal(secondStatus, 'MANUAL_REVIEW');
  });

  it('Issue 14: fetchWithDeadline aborts slow response body consumption and throws ProviderTimeoutError', async () => {
    const origFetch = globalThis.fetch;
    globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
      return {
        ok: true,
        status: 200,
        json: () =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
          }),
      } as unknown as Response;
    }) as typeof fetch;

    try {
      await assert.rejects(
        () => fetchWithDeadline('TestProvider', 'https://example.com', {}, 30, (r) => r.json()),
        (err: unknown) => err instanceof ProviderTimeoutError
      );
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('Issue 20: media cleanup entries preserve video vs image resource type with backward compatibility', () => {
    const vid = encodeMediaCleanupEntry('folder/clip1', 'video');
    const img = encodeMediaCleanupEntry('folder/pic1', 'image');
    assert.deepEqual(decodeMediaCleanupEntry(vid), { publicId: 'folder/clip1', resourceType: 'video' });
    assert.deepEqual(decodeMediaCleanupEntry(img), { publicId: 'folder/pic1', resourceType: 'image' });
    assert.deepEqual(decodeMediaCleanupEntry('legacy/pic2'), { publicId: 'legacy/pic2', resourceType: 'image' });
  });

  it('Issue 1 (SOS lock ownership): expired SOS dispatch owner cannot overwrite newer successful delivery', async () => {
    const { event } = await sosRepository.createEvent({
      userId: 'user-lock-1',
      trackingToken: `tok-lock-${Date.now()}`,
      locationUnavailable: true,
    });
    const lockA = await sosRepository.claimDispatchLock(event.id, 5);
    assert.equal(lockA.claimed, true);
    await new Promise((r) => setTimeout(r, 20));

    // Lock A expired (> 5ms); owner B claims a new lock and records SENT
    const lockB = await sosRepository.claimDispatchLock(event.id, 5);
    assert.equal(lockB.claimed, true);
    assert.notEqual(lockA.claimToken, lockB.claimToken);

    const updatedByB = await sosRepository.setDispatchedRecipients(
      event.id,
      [{ name: 'Alice', phoneE164: '+14155550100', source: 'TRUSTED_CONTACT', status: 'SENT' }],
      'SENT',
      new Date(),
      lockB.claimToken
    );
    assert.equal(updatedByB?.deliveryStatus, 'SENT');

    // Slow owner A tries to overwrite with PROVIDER_FAILED using stale claimToken
    const staleWrite = await sosRepository.setDispatchedRecipients(
      event.id,
      [{ name: 'Alice', phoneE164: '+14155550100', source: 'TRUSTED_CONTACT', status: 'FAILED' }],
      'PROVIDER_FAILED',
      undefined,
      lockA.claimToken
    );
    assert.equal(staleWrite, null);

    const latest = await sosRepository.findById(event.id);
    assert.equal(latest?.deliveryStatus, 'SENT');
  });

  it('Issue 1 (SOS receipt storage failure): treats unavailable receipts as uncertain, reconciles, and never sends duplicate SOS alerts', async () => {
    const { event } = await sosRepository.createEvent({
      userId: 'user-receipt-fail-1',
      trackingToken: `tok-receipt-${Date.now()}`,
      locationUnavailable: true,
    });

    const origListContacts = safetyRepository.listTrustedContacts.bind(safetyRepository);
    const origFindReceipts = sosRepository.findRecipientReceipts.bind(sosRepository);
    const origUpsertReceipt = sosRepository.upsertRecipientReceipt.bind(sosRepository);
    const origSetDispatched = sosRepository.setDispatchedRecipients.bind(sosRepository);
    const origCacheGet = cache.get.bind(cache);
    const origCacheSet = cache.set.bind(cache);

    let sendCalls = 0;
    const seenIdempotencyKeys: Array<string | undefined> = [];
    let reconcileCalls = 0;
    let reconcileOutcome: 'SENT' | 'FAILED' | 'UNKNOWN' = 'UNKNOWN';

    try {
      safetyRepository.listTrustedContacts = async () => [
        {
          id: 'contact-1',
          userId: 'user-receipt-fail-1',
          name: 'Alice',
          phoneE164: '+14155550199',
          consentStatus: 'CONFIRMED',
          createdAt: new Date(),
          updatedAt: new Date(),
        } as never,
      ];
      sosRepository.findRecipientReceipts = async () => {
        throw new Error('RECEIPT_READ_UNAVAILABLE');
      };
      sosRepository.upsertRecipientReceipt = async () => {
        throw new Error('RECEIPT_WRITE_UNAVAILABLE');
      };
      cache.get = async () => null;
      cache.set = async () => undefined;

      // Attempt 1: sendSosAlert succeeds, but receipt write + cache + final DB save fail
      let setCalls = 0;
      sosRepository.setDispatchedRecipients = async (...args) => {
        setCalls += 1;
        // Allow initial PENDING write to fail or succeed; fail final SENT write
        if (setCalls >= 2) {
          throw new Error('DB_WRITE_FAILED');
        }
        return origSetDispatched(...args);
      };

      // Note: first attempt when receipt storage is unavailable will also be treated as uncertain
      // unless it's a normal first attempt; to simulate attempt 1 succeeding before storage broke,
      // temporarily allow findRecipientReceipts to return empty on attempt 1, then fail on retries.
      let receiptReadShouldFail = false;
      sosRepository.findRecipientReceipts = async (id) => {
        if (receiptReadShouldFail) {
          throw new Error('RECEIPT_READ_UNAVAILABLE');
        }
        return origFindReceipts(id);
      };

      setAlertDispatcherForTests({
        async sendSosAlert(params) {
          sendCalls += 1;
          seenIdempotencyKeys.push(params.idempotencyKey);
          return { providerMessageId: `msg-${sendCalls}`, ackAt: new Date().toISOString() };
        },
        async sendSosCancelled() {},
        async reconcileSosAlert() {
          reconcileCalls += 1;
          return reconcileOutcome;
        },
      });

      await assert.rejects(
        () =>
          dispatchSosAlertsToConfirmedContacts({
            sosEventId: event.id,
            userId: 'user-receipt-fail-1',
            userName: 'Tester',
            liveTrackingUrl: 'https://example.com/sos/tok',
          }),
        /DB_WRITE_FAILED/
      );
      assert.equal(sendCalls, 1);
      assert.equal(seenIdempotencyKeys[0], `${event.id}:contact-1`);

      // Retry 1: receipt storage fails AND cache is lost -> reconcile returns UNKNOWN -> must NOT resend
      receiptReadShouldFail = true;
      sosRepository.setDispatchedRecipients = origSetDispatched;
      const retryUnknown = await dispatchSosAlertsToConfirmedContacts({
        sosEventId: event.id,
        userId: 'user-receipt-fail-1',
        userName: 'Tester',
        liveTrackingUrl: 'https://example.com/sos/tok',
      });
      assert.equal(sendCalls, 1);
      assert.equal(reconcileCalls, 1);
      assert.equal(retryUnknown.deliveryStatus, 'PENDING');
      assert.equal(retryUnknown.alertDispatched, false);

      // Retry 2: reconcile returns SENT -> marks SENT without calling sendSosAlert again
      reconcileOutcome = 'SENT';
      const retryReconciled = await dispatchSosAlertsToConfirmedContacts({
        sosEventId: event.id,
        userId: 'user-receipt-fail-1',
        userName: 'Tester',
        liveTrackingUrl: 'https://example.com/sos/tok',
      });
      assert.equal(sendCalls, 1);
      assert.equal(reconcileCalls, 2);
      assert.equal(retryReconciled.deliveryStatus, 'SENT');
      assert.equal(retryReconciled.alertDispatched, true);
    } finally {
      resetAlertDispatcherForTests();
      safetyRepository.listTrustedContacts = origListContacts;
      sosRepository.findRecipientReceipts = origFindReceipts;
      sosRepository.upsertRecipientReceipt = origUpsertReceipt;
      sosRepository.setDispatchedRecipients = origSetDispatched;
      cache.get = origCacheGet;
      cache.set = origCacheSet;
    }
  });

  it('Issue 2 (Date recovery consistency): never marks DATE_CREATE reconciled after failed rollback or unsuccessful match update', async () => {
    const origFindInvite = datesRepository.findById.bind(datesRepository);
    const origDeleteInvite = datesRepository.deletePendingInviteById.bind(datesRepository);
    const origFindPlan = datePlanRepository.findByLegacySource.bind(datePlanRepository);
    const origUpdateMatch = matchesRepository.updateStatusIfActive.bind(matchesRepository);
    const origFindMatch = matchesRepository.findById.bind(matchesRepository);
    const origMarkReconciled = pendingOperationRepository.markReconciled.bind(pendingOperationRepository);

    let markReconciledCalls = 0;
    const op = {
      id: 'op-dc-1',
      operationKey: 'date_create:inv-dc-1',
      operationType: 'DATE_CREATE' as const,
      entityId: 'inv-dc-1',
      matchId: 'match-dc-1',
      actorId: 'user-dc-1',
      expectedVersion: 0,
      targetVersion: 1,
      targetMatchStatus: 'INVITE_SENT',
      status: 'PENDING' as const,
      retryCount: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    try {
      pendingOperationRepository.markReconciled = async () => {
        markReconciledCalls += 1;
      };

      // Case 1: Plan missing, rollback delete fails to remove invite -> STILL_UNKNOWN, not marked reconciled
      datesRepository.findById = async () => ({ id: 'inv-dc-1', status: 'PENDING' } as never);
      datePlanRepository.findByLegacySource = async () => null;
      datesRepository.deletePendingInviteById = async () => undefined;

      const failedRollbackOutcome = await reconcilePendingDateCreateOperation(op);
      assert.equal(failedRollbackOutcome, 'STILL_UNKNOWN');
      assert.equal(markReconciledCalls, 0);

      // Case 2: Plan exists, match update returns null while match is still MATCHED -> STILL_UNKNOWN
      datePlanRepository.findByLegacySource = async () =>
        ({ id: 'plan-dc-1', status: 'PROPOSED' } as never);
      matchesRepository.updateStatusIfActive = async () => null;
      matchesRepository.findById = async () =>
        ({ id: 'match-dc-1', status: 'MATCHED' } as never);

      const failedMatchOutcome = await reconcilePendingDateCreateOperation(op);
      assert.equal(failedMatchOutcome, 'STILL_UNKNOWN');
      assert.equal(markReconciledCalls, 0);

      // Case 3: Match update succeeds with INVITE_SENT -> RECONCILED_FORWARD and marked reconciled
      matchesRepository.updateStatusIfActive = async () =>
        ({ id: 'match-dc-1', status: 'INVITE_SENT' } as never);

      const okOutcome = await reconcilePendingDateCreateOperation(op);
      assert.equal(okOutcome, 'RECONCILED_FORWARD');
      assert.equal(markReconciledCalls, 1);
    } finally {
      datesRepository.findById = origFindInvite;
      datesRepository.deletePendingInviteById = origDeleteInvite;
      datePlanRepository.findByLegacySource = origFindPlan;
      matchesRepository.updateStatusIfActive = origUpdateMatch;
      matchesRepository.findById = origFindMatch;
      pendingOperationRepository.markReconciled = origMarkReconciled;
    }
  });
});
