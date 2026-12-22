import { randomUUID } from 'node:crypto';
import { cache } from '../config/cache.js';
import { logger, summarizeErrorForLog } from '../config/logger.js';
import { defaultJobRunner, type IndependentJobDefinition } from './jobRunner.js';
import { jobHealthRegistry } from './jobHealth.js';
import { dateModeSessionRepository } from '../modules/dates/dateModeSession.repository.js';
import { pendingOperationRepository } from '../modules/dates/pendingOperation.model.js';
import { reconcilePendingMeetupOperation } from '../modules/meetups/meetups.service.js';
import {
  reconcilePendingDateCreateOperation,
  reconcilePendingDateOperation,
  expireStaleProposals,
} from '../modules/dates/dates.service.js';
import { discoveryRepository } from '../modules/discovery/discovery.repository.js';
import { getDiscoveryCacheKey } from '../modules/discovery/discovery.service.js';
import { interestsRepository } from '../modules/interests/interests.repository.js';
import { matchesRepository } from '../modules/matches/matches.repository.js';
import { meetupsRepository } from '../modules/meetups/meetups.repository.js';
import { appealService } from '../modules/safety/appeal.service.js';
import { processPendingExports } from '../modules/exports/export.worker.js';
import { processPendingAccountDeletions } from '../modules/settings/accountDeletion.worker.js';
import { userRepository } from '../modules/users/user.repository.js';
import { emitToMatch, emitToUser } from '../realtime/socket.js';
import { shouldSendNotification } from '../services/notificationPreferences.service.js';
import { sendExpoPushNotification } from '../services/pushNotifications.js';

export async function runDiscoveryExpirySweep(now = new Date()) {
  const { expiredUserIds, warned10MinUserIds } =
    await discoveryRepository.expireAndWarnSessions(now);

  for (const userId of warned10MinUserIds) {
    emitToUser(userId, 'discovery_expiring_soon', {
      userId,
    });
  }

  for (const userId of expiredUserIds) {
    await cache.del(getDiscoveryCacheKey(userId));
    emitToUser(userId, 'discovery_expired', {
      userId,
    });
  }

  return {
    expiredCount: expiredUserIds.length,
    warnedCount: warned10MinUserIds.length,
  };
}

export async function runInterestExpirySweep(now = new Date()) {
  const expired = await interestsRepository.expirePendingInterests(now);
  for (const interest of expired) {
    emitToUser(interest.fromUserId, 'interest_expired', {
      interestId: interest.id,
      toUserId: interest.toUserId,
    });
    emitToUser(interest.toUserId, 'interest_expired', {
      interestId: interest.id,
      fromUserId: interest.fromUserId,
    });
  }
  return { expiredCount: expired.length };
}

export async function runLocationShareExpirySweep(now = new Date()) {
  const expired = await matchesRepository.expireLocationShares(now);
  for (const match of expired) {
    emitToMatch(match.id, 'location_share_stopped', {
      matchId: match.id,
      reason: 'AUTO_EXPIRED_60M',
    });
  }
  return { expiredCount: expired.length };
}

const UNANSWERED_REMINDER_DELAY_MS = 5 * 60 * 1000;
export const DEFAULT_CHECKIN_RESPONSE_WINDOW_MS = 10 * 60 * 1000;

export async function runMeetupCheckinReminderSweep(now = new Date()) {
  const activeMeetups = await meetupsRepository.findActiveDateModes();
  let reminderCount = 0;
  for (const meetup of activeMeetups) {
    const history = meetup.checkinHistory ?? [];
    for (const entry of history) {
      if (entry.status !== 'UNANSWERED' || entry.reminderSentAt || !entry.dueAt) continue;
      if (entry.dueAt.getTime() + UNANSWERED_REMINDER_DELAY_MS > now.getTime()) continue;
      const marked = await meetupsRepository.markUnansweredReminderSent(
        meetup.id,
        entry.cycleNumber,
        entry.userId,
        now
      );
      if (!marked) continue;
      reminderCount += 1;
      emitToUser(entry.userId, 'meetup_checkin_reminder', {
        meetupId: meetup.id,
        matchId: meetup.matchId,
        cycleNumber: entry.cycleNumber,
        sosRecommended: true,
        message: 'Missed safety check-in. Confirm you are safe or use SOS if you need help.',
      });
    }
  }
  return { reminderCount };
}

export async function runMeetupCheckinSweep(
  now = new Date(),
  options?: { responseWindowMs?: number }
) {
  const responseWindowMs = options?.responseWindowMs ?? 0;
  if (responseWindowMs > 0) {
    const activeMeetups = await meetupsRepository.findActiveDateModes();
    let dueNotifiedCount = 0;
    let reminderCount = 0;
    let advancedCount = 0;
    for (const meetup of activeMeetups) {
      for (const uid of meetup.users) {
        const cur = meetup.participantCheckIns?.[uid];
        if (!cur) continue;
        const cycle = cur.cycleNumber ?? meetup.checkinCycleNumber ?? 1;
        const dueAt = cur.dueAt ?? meetup.nextCheckinAt;
        if (!dueAt) continue;

        if (cur.status === 'PENDING') {
          if (dueAt.getTime() <= now.getTime() && !cur.dueNotifiedAt) {
            const markedDue = await meetupsRepository.markParticipantDueNotified(
              meetup.id,
              uid,
              cycle,
              now
            );
            if (markedDue) {
              dueNotifiedCount += 1;
              emitToUser(uid, 'meetup_checkin_due', {
                meetupId: meetup.id,
                matchId: meetup.matchId,
                venueName: meetup.venueName,
                cycleNumber: cycle,
              });
            }
          }
          if (dueAt.getTime() + UNANSWERED_REMINDER_DELAY_MS <= now.getTime()) {
            const reminderPayload = {
              meetupId: meetup.id,
              matchId: meetup.matchId,
              cycleNumber: cycle,
              sosRecommended: true,
              message: 'Missed safety check-in. Confirm you are safe or use SOS if you need help.',
            };
            if (!cur.reminderSentAt) {
              const markedReminder = await meetupsRepository.markParticipantReminderSent(
                meetup.id,
                uid,
                cycle,
                now
              );
              if (markedReminder) {
                reminderCount += 1;
                emitToUser(uid, 'meetup_checkin_reminder', reminderPayload);
              }
            }
            if (!cur.reminderPushDeliveredAt) {
              const targetUser = await userRepository.getPushNotificationTarget(uid).catch(() => null);
              if (
                targetUser?.notificationsEnabled &&
                shouldSendNotification(targetUser, 'safety_reminder', { now })
              ) {
                const pushClaimed = await meetupsRepository.claimParticipantReminderPush(
                  meetup.id,
                  uid,
                  cycle,
                  now
                );
                if (pushClaimed) {
                  const delivered = await sendExpoPushNotification({
                    pushToken: targetUser.pushToken,
                    title: 'Safety Check-in Reminder',
                    body: reminderPayload.message,
                    data: {
                      type: 'meetup_checkin_reminder',
                      ...reminderPayload,
                    },
                  }).catch(() => false);
                  if (delivered) {
                    await meetupsRepository.markParticipantReminderPushDelivered(
                      meetup.id,
                      uid,
                      cycle,
                      now
                    );
                  } else {
                    await meetupsRepository.releaseParticipantReminderPush(
                      meetup.id,
                      uid,
                      cycle
                    );
                  }
                }
              }
            }
          }
          if (dueAt.getTime() + responseWindowMs <= now.getTime()) {
            const nextDueAt = new Date(dueAt.getTime() + 20 * 60 * 1000);
            const adv = await meetupsRepository.advanceParticipantCheckin(
              meetup.id,
              uid,
              cycle,
              nextDueAt,
              now,
              true
            );
            if (adv) {
              advancedCount += 1;
              if (meetup.dateModeSessionId) {
                await dateModeSessionRepository.markUnansweredCheckIns(now);
              }
            }
          }
        } else if (cur.status === 'ALL_GOOD' || cur.status === 'NEED_HELP') {
          const nextDue =
            cur.nextDueAt ??
            new Date((cur.respondedAt ?? dueAt).getTime() + 20 * 60 * 1000);
          if (nextDue.getTime() <= now.getTime()) {
            const adv = await meetupsRepository.advanceParticipantCheckin(
              meetup.id,
              uid,
              cycle,
              nextDue,
              now,
              false
            );
            if (adv) {
              advancedCount += 1;
              dueNotifiedCount += 1;
              await meetupsRepository.markParticipantDueNotified(meetup.id, uid, cycle + 1, now);
              emitToUser(uid, 'meetup_checkin_due', {
                meetupId: meetup.id,
                matchId: meetup.matchId,
                venueName: meetup.venueName,
                cycleNumber: cycle + 1,
              });
            }
          }
        }
      }
    }
    return { dueCount: advancedCount, dueNotifiedCount, reminderCount };
  }

  const due = await meetupsRepository.findDueCheckins(now);
  let advancedCount = 0;
  for (const meetup of due) {
    if (meetup.status !== 'DATE_MODE_ACTIVE') continue;
    const expectedCycle = meetup.checkinCycleNumber ?? 1;
    const nextDueAt = new Date(now.getTime() + 20 * 60 * 1000);

    // Atomically advance cycle: mark PENDING as UNANSWERED in history, create fresh PENDING for next cycle
    const { advanced } = await meetupsRepository.advanceCheckinCycle(
      meetup.id,
      now,
      nextDueAt,
      expectedCycle
    );
    if (!advanced) continue;
    advancedCount += 1;

    if (meetup.dateModeSessionId) {
      await dateModeSessionRepository.advanceCheckInCycle(
        meetup.dateModeSessionId,
        now,
        nextDueAt,
        expectedCycle
      );
    }

    for (const uid of meetup.users) {
      emitToUser(uid, 'meetup_checkin_due', {
        meetupId: meetup.id,
        matchId: meetup.matchId,
        venueName: meetup.venueName,
        cycleNumber: expectedCycle + 1,
      });
    }
  }
  await dateModeSessionRepository.markUnansweredCheckIns(now);
  const { reminderCount } = await runMeetupCheckinReminderSweep(now);
  return { dueCount: advancedCount, reminderCount };
}

export async function recoverInterruptedOperations(now: Date, requestId: string) {
  const pending = await pendingOperationRepository.listPending();
  const orphans = await pendingOperationRepository.listOrphanedDateCreates(now).catch(error => {
    logger.error({ requestId, ...summarizeErrorForLog(error) }, 'Orphaned proposal scan failed');
    return [];
  });
  pending.push(...orphans);
  let deferred = 0;
  for (const operation of pending) {
    // Leave recent writes to the request that initiated them.
    if (now.getTime() - operation.updatedAt.getTime() < 120000) continue;
    if (operation.nextRetryAt && operation.nextRetryAt.getTime() > now.getTime()) continue;
    try {
      const outcome =
        operation.operationType === 'DATE_RESPONSE'
          ? await reconcilePendingDateOperation(operation)
          : operation.operationType === 'DATE_CREATE'
            ? await reconcilePendingDateCreateOperation(operation)
            : await reconcilePendingMeetupOperation(operation);
      if (outcome === 'STILL_UNKNOWN') {
        const nextStatus = await pendingOperationRepository.recordRetryFailure(
          operation.operationKey,
          'RECONCILIATION_STILL_UNKNOWN',
          now
        );
        if (nextStatus === 'MANUAL_REVIEW') {
          logger.error(
            { requestId, operationKey: operation.operationKey, job: operation.operationType },
            'Interrupted operation exceeded max retries; escalated to MANUAL_REVIEW'
          );
        } else {
          deferred++;
        }
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Unknown reconciliation error';
      const nextStatus = await pendingOperationRepository
        .recordRetryFailure(operation.operationKey, msg, now)
        .catch(() => 'PENDING' as const);
      if (nextStatus === 'MANUAL_REVIEW') {
        logger.error(
          { requestId, operationKey: operation.operationKey, job: operation.operationType },
          'Interrupted operation exceeded max retries; escalated to MANUAL_REVIEW'
        );
      } else {
        deferred++;
      }
      logger.error({ requestId, job: operation.operationType, ...summarizeErrorForLog(error) },
        'Interrupted operation deferred');
    }
  }
  if (deferred) logger.warn({ requestId, deferred }, 'Operations pending next sweep');
  return deferred;
}

const DEFAULT_JOB_TIMEOUT_MS = 45_000;

export function buildProximityJobDefinitions(
  now = new Date(),
  requestId = randomUUID(),
  overrides?: {
    timeoutMs?: number;
    expectedIntervalMs?: number;
    jobs?: Partial<Record<string, () => Promise<unknown>>>;
  }
): IndependentJobDefinition[] {
  const timeoutMs = overrides?.timeoutMs ?? DEFAULT_JOB_TIMEOUT_MS;
  const expectedIntervalMs = overrides?.expectedIntervalMs ?? 60_000;
  const custom = overrides?.jobs ?? {};
  return [
    {
      name: 'recovery',
      timeoutMs,
      expectedIntervalMs,
      work: () => (custom.recovery ? custom.recovery() : recoverInterruptedOperations(now, requestId)),
    },
    {
      name: 'discovery',
      timeoutMs,
      expectedIntervalMs,
      work: () => (custom.discovery ? custom.discovery() : runDiscoveryExpirySweep(now)),
    },
    {
      name: 'interests',
      timeoutMs,
      expectedIntervalMs,
      work: () => (custom.interests ? custom.interests() : runInterestExpirySweep(now)),
    },
    {
      name: 'location',
      timeoutMs,
      expectedIntervalMs,
      work: () => (custom.location ? custom.location() : runLocationShareExpirySweep(now)),
    },
    {
      name: 'checkins',
      timeoutMs,
      expectedIntervalMs,
      work: () =>
        custom.checkins
          ? custom.checkins()
          : runMeetupCheckinSweep(now, { responseWindowMs: DEFAULT_CHECKIN_RESPONSE_WINDOW_MS }),
    },
    {
      name: 'proposals',
      timeoutMs,
      expectedIntervalMs,
      work: () => (custom.proposals ? custom.proposals() : expireStaleProposals(now)),
    },
    {
      name: 'appeals',
      timeoutMs,
      expectedIntervalMs,
      work: () => (custom.appeals ? custom.appeals() : appealService.reconcilePendingReportSync(now)),
    },
    {
      name: 'exports',
      timeoutMs,
      expectedIntervalMs,
      work: () => (custom.exports ? custom.exports() : processPendingExports()),
    },
    {
      name: 'account_deletions',
      timeoutMs,
      expectedIntervalMs,
      work: () =>
        custom.account_deletions ? custom.account_deletions() : processPendingAccountDeletions(now),
    },
  ];
}

export async function runAllProximityJobs(now = new Date()) {
  const id = randomUUID();
  const defs = buildProximityJobDefinitions(now, id);
  const outcomes = (await defaultJobRunner.runBatch(defs, now, id)) as Record<
    string,
    { status: 'fulfilled'; value: unknown } | { status: 'skipped' } | { status: 'rejected'; reason: unknown }
  >;

  const unwrap = <T>(name: string, fallback: T): T => {
    const out = outcomes[name];
    return out && out.status === 'fulfilled' ? (out.value as T) : fallback;
  };

  return {
    discovery: unwrap('discovery', { expiredCount: 0 }),
    interests: unwrap('interests', { expiredCount: 0 }),
    matches: { expiredCount: 0 },
    locationShares: unwrap('location', { expiredCount: 0 }),
    checkins: unwrap('checkins', { dueCount: 0, reminderCount: 0 }),
    expiredProposals: unwrap('proposals', { expiredCount: 0 }),
  };
}

let jobTimer: NodeJS.Timeout | null = null;

export function startProximityJobs(intervalMs = 60_000): void {
  if (jobTimer) return;
  const defs = buildProximityJobDefinitions(new Date(), undefined, { expectedIntervalMs: intervalMs });
  for (const def of defs) {
    jobHealthRegistry.register(def.name, intervalMs);
  }
  jobTimer = setInterval(() => {
    const tickNow = new Date();
    const tickId = randomUUID();
    const tickDefs = buildProximityJobDefinitions(tickNow, tickId, {
      expectedIntervalMs: intervalMs,
    });
    for (const job of tickDefs) {
      void defaultJobRunner.runJob(job, tickNow, tickId).catch((err) => {
        logger.error({ err, job: job.name }, 'Proximity background job sweep failed');
      });
    }
  }, intervalMs);
  jobTimer.unref();
}

export function stopProximityJobs(): void {
  if (jobTimer) {
    clearInterval(jobTimer);
    jobTimer = null;
  }
}
