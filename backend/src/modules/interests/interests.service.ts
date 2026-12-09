import { emitToUser } from '../../realtime/socket.js';
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
} from '../../utils/errors.js';
import { discoveryRepository } from '../discovery/discovery.repository.js';
import { matchesRepository } from '../matches/matches.repository.js';
import { safetyRepository } from '../safety/safety.repository.js';
import { userRepository, type UserRecord } from '../users/user.repository.js';
import { interestsRepository } from './interests.repository.js';
import type {
  RespondInterestInput,
  SendInterestInput,
} from './interests.schemas.js';

const INTEREST_TTL_MS = 30 * 60 * 1000; // 30 minutes
const FIRST_MESSAGE_TTL_MS = 15 * 60 * 1000; // 15 minutes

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

    if (!fromUser || !toUser) {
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

    // If the other user already sent a pending interest to us, mutual interest -> instant Match!
    const reversePending = await interestsRepository.findPendingBetween(
      input.toUserId,
      fromUserId
    );
    if (reversePending) {
      const accepted = await this.respondToInterest(
        reversePending.id,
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
      };
    }

    const existing = await interestsRepository.findPendingBetween(
      fromUserId,
      input.toUserId
    );
    if (existing) {
      return {
        action: 'INTERESTED' as const,
        alreadyPending: true,
        interest: existing,
      };
    }

    const expiresAt = new Date(Date.now() + INTEREST_TTL_MS);
    const interest = await interestsRepository.createInterest({
      fromUserId,
      toUserId: input.toUserId,
      expiresAt,
    });

    emitToUser(input.toUserId, 'interest_received', {
      interestId: interest.id,
      fromUserId,
      fromName: fromUser.displayName ?? 'Someone nearby',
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
      throw new BadRequestError(
        'Interest has already been responded to',
        'INTEREST_ALREADY_HANDLED'
      );
    }
    if (interest.expiresAt.getTime() <= Date.now()) {
      await interestsRepository.updateStatus(interest.id, 'EXPIRED');
      throw new BadRequestError('Interest has expired', 'INTEREST_EXPIRED');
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

    const updated = await interestsRepository.updateStatus(
      interest.id,
      'ACCEPTED',
      now
    );
    const firstMessageExpiresAt = new Date(
      now.getTime() + FIRST_MESSAGE_TTL_MS
    );

    const match = await matchesRepository.createOrGetMatch(
      interest.fromUserId,
      responderId,
      firstMessageExpiresAt,
      { firstMessageExpiresAt }
    );

    const [fromUser, toUser] = await Promise.all([
      userRepository.findById(interest.fromUserId),
      userRepository.findById(responderId),
    ]);

    const icebreakers =
      fromUser && toUser
        ? buildIcebreakers(fromUser, toUser)
        : [
            'What brought you to this neighborhood today?',
            'Coffee, a quick walk, or a bite — what sounds best right now?',
            'What is the highlight of your week so far?',
          ];

    const matchPayload = {
      matchId: match.id,
      firstMessageExpiresAt:
        match.firstMessageExpiresAt?.toISOString() ??
        firstMessageExpiresAt.toISOString(),
      icebreakers,
    };

    emitToUser(interest.fromUserId, 'match_created', matchPayload);
    emitToUser(responderId, 'match_created', matchPayload);

    return {
      status: 'ACCEPTED' as const,
      interest: updated,
      match,
      icebreakers,
    };
  },
};
