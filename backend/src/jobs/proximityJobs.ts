import { cache } from '../config/cache.js';
import { logger } from '../config/logger.js';
import { discoveryRepository } from '../modules/discovery/discovery.repository.js';
import { getDiscoveryCacheKey } from '../modules/discovery/discovery.service.js';
import { interestsRepository } from '../modules/interests/interests.repository.js';
import { matchesRepository } from '../modules/matches/matches.repository.js';
import { meetupsRepository } from '../modules/meetups/meetups.repository.js';
import { emitToMatch, emitToUser } from '../realtime/socket.js';

export async function runDiscoveryExpirySweep(_now = new Date()) {
  const { expiredUserIds, warned10MinUserIds } =
    await discoveryRepository.expireAndWarnSessions();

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

export async function runMatchFirstMessageExpirySweep(now = new Date()) {
  const expired = await matchesRepository.expireUnmessagedMatches(now);
  for (const match of expired) {
    emitToMatch(match.id, 'match_expired', {
      matchId: match.id,
      reason: 'FIRST_MESSAGE_TIMEOUT',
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

export async function runMeetupCheckinSweep(now = new Date()) {
  const due = await meetupsRepository.findDueCheckins(now);
  for (const meetup of due) {
    for (const uid of meetup.users) {
      emitToUser(uid, 'meetup_checkin_due', {
        meetupId: meetup.id,
        matchId: meetup.matchId,
        venueName: meetup.venueName,
      });
    }
    // Snooze next reminder by 10 minutes so we don't spam every 60s
    await meetupsRepository.recordCheckin(
      meetup.id,
      meetup.lastCheckinStatus ?? 'ALL_GOOD',
      new Date(now.getTime() + 10 * 60 * 1000)
    );
  }
  return { dueCount: due.length };
}

export async function runAllProximityJobs(now = new Date()) {
  const [discovery, interests, matches, locationShares, checkins] =
    await Promise.all([
      runDiscoveryExpirySweep(now),
      runInterestExpirySweep(now),
      runMatchFirstMessageExpirySweep(now),
      runLocationShareExpirySweep(now),
      runMeetupCheckinSweep(now),
    ]);

  return { discovery, interests, matches, locationShares, checkins };
}

let jobTimer: NodeJS.Timeout | null = null;

export function startProximityJobs(intervalMs = 60_000): void {
  if (jobTimer) return;
  jobTimer = setInterval(() => {
    void runAllProximityJobs().catch((err) => {
      logger.error({ err }, 'Proximity background job sweep failed');
    });
  }, intervalMs);
  jobTimer.unref();
}

export function stopProximityJobs(): void {
  if (jobTimer) {
    clearInterval(jobTimer);
    jobTimer = null;
  }
}
