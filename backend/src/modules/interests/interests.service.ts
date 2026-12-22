import { emitToUser } from '../../realtime/socket.js';
import { shouldSendNotification } from '../../services/notificationPreferences.service.js';
import { sendExpoPushNotification } from '../../services/pushNotifications.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../utils/errors.js';
import { discoverRepository } from '../discover/discover.repository.js';
import { discoveryRepository } from '../discovery/discovery.repository.js';
import { matchesRepository } from '../matches/matches.repository.js';
import {
  MAX_DISCOVERY_METERS,
  haversineMetersExact,
  resolveAuthoritativeCoords,
} from '../radar/locationValidation.js';
import { radarRepository } from '../radar/radar.repository.js';
import { safetyRepository } from '../safety/safety.repository.js';
import {
  assertUserDiscoveryEligible,
  evaluateUserEligibility,
} from '../users/eligibility.js';
import { userRepository, type UserRecord } from '../users/user.repository.js';
import { interestsRepository } from './interests.repository.js';
import type {
  RespondInterestInput,
  SendInterestInput,
} from './interests.schemas.js';

const INTEREST_TTL_MS = 15 * 60 * 1000; // 15 minutes

export function getSharedInterests(userA: UserRecord, userB: UserRecord): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  const addShared = (listA: string[] | undefined, listB: string[] | undefined) => {
    const setA = new Set((listA ?? []).map((x) => x.trim().toLowerCase()).filter(Boolean));
    for (const item of listB ?? []) {
      const trimmed = item.trim();
      const lower = trimmed.toLowerCase();
      if (trimmed && setA.has(lower) && !seen.has(lower)) {
        seen.add(lower);
        result.push(trimmed);
      }
    }
  };
  addShared(userA.prompts?.lets_chat_about?.topics, userB.prompts?.lets_chat_about?.topics);
  addShared(userA.intentions, userB.intentions);
  return result;
}

function buildIcebreakers(userA: UserRecord, userB: UserRecord): string[] {
  const prompts: string[] = [];

  const topicsA = new Set(
    (userA.prompts?.lets_chat_about?.topics ?? []).map((t) => t.toLowerCase())
  );
  const sharedTopics = (userB.prompts?.lets_chat_about?.topics ?? []).filter(
    (t) => topicsA.has(t.toLowerCase())
  );

  for (const topic of sharedTopics) {
    if (prompts.length >= 2) break;
    prompts.push(`You both love chatting about ${topic} — what got you into it?`);
  }

  const vibesA = userA.prompts?.date_vibes;
  const vibesB = userB.prompts?.date_vibes;
  if (
    prompts.length < 3 &&
    vibesA?.idealFirstDate &&
    vibesA.idealFirstDate === vibesB?.idealFirstDate
  ) {
    prompts.push(
      `Since you're both into "${vibesA.idealFirstDate}", want to grab one nearby?`
    );
  }

  const fallbacks = [
    'What brought you to this neighborhood today?',
    'Coffee, a quick walk, or a bite — what sounds best right now?',
    'What is the highlight of your week so far?',
  ];

  for (const fallback of fallbacks) {
    if (prompts.length >= 3) break;
    prompts.push(fallback);
  }

  return prompts.slice(0, 3);
}

async function ensureWithinDiscoveryRadius(userA: UserRecord, userB: UserRecord): Promise<void> {
  const [locA, locB] = await Promise.all([
    radarRepository.findByUserId(userA.id),
    radarRepository.findByUserId(userB.id),
  ]);
  const nowMs = Date.now();
  const coordsA = resolveAuthoritativeCoords(userA, locA, { nowMs });
  const coordsB = resolveAuthoritativeCoords(userB, locB, { nowMs });
  if (!coordsA || !coordsB) {
    throw new ForbiddenError(
      'Valid, fresh location is required for both participants before connecting',
      'LOCATION_REQUIRED'
    );
  }

  const distanceMeters = haversineMetersExact(
    coordsA.lat,
    coordsA.lng,
    coordsB.lat,
    coordsB.lng
  );
  if (distanceMeters > MAX_DISCOVERY_METERS) {
    throw new ForbiddenError(
      'New connections must be within 3 km',
      'OUT_OF_DISCOVERY_RADIUS'
    );
  }
}

export const interestsService = {
  async sendInterest(fromUserId: string, input: SendInterestInput) {
    if (fromUserId === input.toUserId) {
      throw new BadRequestError(
        'Cannot send interest to yourself',
        'INVALID_TARGET'
      );
    }

    const [fromUser, toUser, blockedIds] = await Promise.all([
      userRepository.findById(fromUserId),
      userRepository.findById(input.toUserId),
      safetyRepository.getAllBlockedPeerIds(fromUserId),
    ]);

    await assertUserDiscoveryEligible(fromUser);
    if (!toUser) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }
    if (blockedIds.includes(input.toUserId)) {
      throw new ForbiddenError(
        'Cannot interact with this user',
        'USER_BLOCKED'
      );
    }

    if (input.action === 'SKIP') {
      await discoveryRepository.addSkippedUser(fromUserId, input.toUserId);
      return { action: 'SKIP' as const, skipped: true };
    }

    const toElig = await evaluateUserEligibility(toUser, { checkVerificationRecords: true });
    if (!toElig.eligible) {
      throw new NotFoundError('Target user is not available', 'TARGET_UNAVAILABLE');
    }

    const existingMatch = await matchesRepository.findActiveByPair(
      fromUserId,
      input.toUserId
    );
    if (existingMatch) {
      return {
        action: 'INTERESTED' as const,
        matched: true,
        alreadyMatched: true,
        alreadyPending: false,
        match: existingMatch,
      };
    }

    await ensureWithinDiscoveryRadius(fromUser!, toUser);

    const now = new Date();
    const expiresAt = new Date(now.getTime() + INTEREST_TTL_MS);
    const resolved = await interestsRepository.createOrResolvePendingInterest({
      fromUserId,
      toUserId: input.toUserId,
      expiresAt,
      now,
    });

    if (resolved.kind === 'REVERSE_PENDING') {
      const accepted = await this.respondToInterest(
        resolved.interest.id,
        fromUserId,
        { action: 'ACCEPT' }
      );
      return {
        action: 'INTERESTED' as const,
        matched: true,
        alreadyPending: false,
        interest: accepted.interest,
        match: accepted.match,
        icebreakers: accepted.icebreakers,
        sharedInterests: accepted.sharedInterests,
      };
    }

    if (resolved.kind === 'ALREADY_PENDING') {
      return {
        action: 'INTERESTED' as const,
        alreadyPending: true,
        interest: resolved.interest,
      };
    }

    const interest = resolved.interest;

    // Re-check after insert in case a concurrent reciprocal acceptance created an active match
    const racedMatch = await matchesRepository.findActiveByPair(
      fromUserId,
      input.toUserId
    );
    if (racedMatch) {
      await interestsRepository.deletePendingById(interest.id);
      return {
        action: 'INTERESTED' as const,
        matched: true,
        alreadyMatched: true,
        alreadyPending: false,
        match: racedMatch,
      };
    }

    emitToUser(input.toUserId, 'interest_received', {
      interestId: interest.id,
      fromUserId,
      fromName: fromUser!.displayName ?? 'Someone nearby',
      expiresAt: expiresAt.toISOString(),
    });

    return {
      action: 'INTERESTED' as const,
      alreadyPending: false,
      interest,
    };
  },

  async respondToInterest(
    interestId: string,
    responderId: string,
    input: RespondInterestInput
  ) {
    const interest = await interestsRepository.findById(interestId);
    if (!interest) {
      throw new NotFoundError('Interest not found', 'INTEREST_NOT_FOUND');
    }
    if (interest.toUserId !== responderId) {
      throw new ForbiddenError(
        'You are not the recipient of this interest',
        'FORBIDDEN'
      );
    }
    if (interest.status !== 'PENDING') {
      throw new ConflictError(
        'Interest has already been responded to',
        'INTEREST_ALREADY_HANDLED'
      );
    }
    if (interest.expiresAt.getTime() <= Date.now()) {
      await interestsRepository.updateStatus(interest.id, 'EXPIRED');
      throw new ConflictError('Interest has expired', 'INTEREST_EXPIRED');
    }

    const now = new Date();
    if (input.action === 'SKIP') {
      const updated = await interestsRepository.updateStatus(
        interest.id,
        'SKIPPED',
        now
      );
      await discoveryRepository.addSkippedUser(responderId, interest.fromUserId);
      return { status: 'SKIPPED' as const, interest: updated };
    }

    const [fromUser, toUser, blockedIds] = await Promise.all([
      userRepository.findById(interest.fromUserId),
      userRepository.findById(responderId),
      safetyRepository.getAllBlockedPeerIds(responderId),
    ]);
    await assertUserDiscoveryEligible(toUser);
    if (!fromUser) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }
    const fromElig = await evaluateUserEligibility(fromUser, { checkVerificationRecords: true });
    if (!fromElig.eligible) {
      throw new NotFoundError('User is no longer available', 'TARGET_UNAVAILABLE');
    }
    if (blockedIds.includes(interest.fromUserId)) {
      throw new ForbiddenError('Cannot interact with this user', 'USER_BLOCKED');
    }
    await ensureWithinDiscoveryRadius(fromUser, toUser!);

    const acceptOutcome = await interestsRepository.acceptPendingInterest(
      interest.id,
      responderId,
      now
    );
    if (!acceptOutcome.ok) {
      if (acceptOutcome.reason === 'EXPIRED') {
        throw new ConflictError('Interest has expired', 'INTEREST_EXPIRED');
      }
      if (acceptOutcome.reason === 'FORBIDDEN') {
        throw new ForbiddenError(
          'You are not the recipient of this interest',
          'FORBIDDEN'
        );
      }
      throw new ConflictError(
        'Interest has already been handled or withdrawn',
        'INTEREST_ALREADY_HANDLED'
      );
    }
    const updated = acceptOutcome.interest;

    const { match, created: matchCreated } =
      await matchesRepository.createOrGetMatchWithStatus(
        interest.fromUserId,
        responderId
      );

    await interestsRepository.cleanupPendingForPair(
      interest.fromUserId,
      responderId
    );

    const icebreakers = buildIcebreakers(fromUser, toUser!);
    const sharedInterests = getSharedInterests(fromUser, toUser!);

    const matchNotificationId = `match:${match.id}`;
    const matchPayload = {
      matchId: match.id,
      notificationId: matchNotificationId,
      icebreakers,
      sharedInterests,
    };

    if (matchCreated) {
      emitToUser(interest.fromUserId, 'match_created', {
        ...matchPayload,
        partnerUserId: responderId,
      });
      emitToUser(responderId, 'match_created', {
        ...matchPayload,
        partnerUserId: interest.fromUserId,
      });
      if (shouldSendNotification(fromUser, 'matches', { matchId: match.id })) {
        void sendExpoPushNotification({
          pushToken: fromUser!.pushToken!,
          title: "It's a Match!",
          body: `You matched with ${toUser?.displayName ?? 'someone nearby'}.`,
          data: {
            matchId: match.id,
            notificationId: matchNotificationId,
            partnerUserId: responderId,
            notificationType: 'MATCH_CREATED',
          },
        });
      }
      if (shouldSendNotification(toUser, 'matches', { matchId: match.id })) {
        void sendExpoPushNotification({
          pushToken: toUser!.pushToken!,
          title: "It's a Match!",
          body: `You matched with ${fromUser?.displayName ?? 'someone nearby'}.`,
          data: {
            matchId: match.id,
            notificationId: matchNotificationId,
            partnerUserId: interest.fromUserId,
            notificationType: 'MATCH_CREATED',
          },
        });
      }
    }

    return {
      status: 'ACCEPTED' as const,
      interest: updated,
      match,
      icebreakers,
      sharedInterests,
    };
  },

  async withdrawInterest(interestId: string, userId: string) {
    const now = new Date();
    const outcome = await interestsRepository.withdrawPendingInterest(
      interestId,
      userId,
      now
    );
    if (!outcome.ok) {
      if (outcome.reason === 'NOT_FOUND') {
        throw new NotFoundError('Interest not found', 'INTEREST_NOT_FOUND');
      }
      if (outcome.reason === 'FORBIDDEN') {
        throw new ForbiddenError(
          'Only the sender can withdraw this interest',
          'FORBIDDEN'
        );
      }
      if (outcome.reason === 'EXPIRED') {
        throw new ConflictError('Interest has expired', 'INTEREST_EXPIRED');
      }
      throw new ConflictError(
        'Interest has already been handled or withdrawn',
        'INTEREST_ALREADY_HANDLED'
      );
    }

    await discoverRepository.deleteSwipe(userId, outcome.interest.toUserId);

    emitToUser(outcome.interest.toUserId, 'interest_withdrawn', {
      interestId: outcome.interest.id,
      fromUserId: userId,
    });

    return {
      status: 'WITHDRAWN' as const,
      interest: outcome.interest,
    };
  },

  async getInterestStatus(interestId: string, userId: string) {
    const interest = await interestsRepository.findById(interestId);
    if (!interest) {
      throw new NotFoundError('Interest not found', 'INTEREST_NOT_FOUND');
    }
    if (interest.fromUserId !== userId && interest.toUserId !== userId) {
      throw new ForbiddenError(
        'Not authorized to view this interest',
        'FORBIDDEN'
      );
    }
    let effectiveStatus = interest.status;
    if (effectiveStatus === 'PENDING' && interest.expiresAt.getTime() <= Date.now()) {
      await interestsRepository.updateStatus(interest.id, 'EXPIRED');
      effectiveStatus = 'EXPIRED';
    }
    const [recipient, sender, activeMatch] = await Promise.all([
      userRepository.findById(interest.toUserId),
      userRepository.findById(interest.fromUserId),
      effectiveStatus === 'ACCEPTED'
        ? matchesRepository.findActiveByPair(interest.fromUserId, interest.toUserId)
        : Promise.resolve(null),
    ]);
    const sharedInterests =
      activeMatch && sender && recipient
        ? getSharedInterests(sender, recipient)
        : undefined;
    return {
      interest: {
        id: interest.id,
        fromUserId: interest.fromUserId,
        toUserId: interest.toUserId,
        toName: recipient?.displayName ?? 'Nearby user',
        status: effectiveStatus,
        expiresAt: interest.expiresAt.toISOString(),
      },
      ...(activeMatch ? { matchId: activeMatch.id } : {}),
      ...(sharedInterests ? { sharedInterests } : {}),
    };
  },

  async getOutgoingPendingInterests(userId: string) {
    const now = new Date();
    const [pending, blockedIds] = await Promise.all([
      interestsRepository.findPendingSentByUser(userId, now),
      safetyRepository.getAllBlockedPeerIds(userId),
    ]);
    const blockedSet = new Set(blockedIds);
    const visible = pending.filter((item) => !blockedSet.has(item.toUserId));
    if (visible.length === 0) {
      return { interests: [] };
    }
    const recipients = await userRepository.findByIds(
      visible.map((item) => item.toUserId)
    );
    const nameMap = new Map(
      recipients.map((u) => [u.id, u.displayName ?? 'Nearby user'])
    );
    return {
      interests: visible.map((item) => ({
        id: item.id,
        toUserId: item.toUserId,
        toName: nameMap.get(item.toUserId) ?? 'Nearby user',
        status: item.status,
        expiresAt: item.expiresAt.toISOString(),
        createdAt: item.createdAt.toISOString(),
      })),
    };
  },
};
