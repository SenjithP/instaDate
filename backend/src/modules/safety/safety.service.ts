import { randomUUID } from 'node:crypto';
import { cache } from '../../config/cache.js';
import { logger } from '../../config/logger.js';
import { emitToMatch } from '../../realtime/socket.js';
import {
  BadRequestError,
  NotFoundError,
} from '../../utils/errors.js';
import { matchesRepository } from '../matches/matches.repository.js';
import { userRepository } from '../users/user.repository.js';
import { safetyRepository } from './safety.repository.js';

const MAX_TRUSTED_CONTACTS = 3;
const SHARE_PLAN_TTL_SECONDS = 24 * 60 * 60;

export function getShareDateCacheKey(shareId: string): string {
  return `safety:share:${shareId}`;
}

export const safetyService = {
  async listTrustedContacts(userId: string) {
    const contacts = await safetyRepository.listTrustedContacts(userId);
    return { contacts };
  },

  async addTrustedContact(
    userId: string,
    input: { name: string; phone: string; relation: string }
  ) {
    const existing = await safetyRepository.listTrustedContacts(userId);
    if (existing.length >= MAX_TRUSTED_CONTACTS) {
      throw new BadRequestError(
        `You can add up to ${MAX_TRUSTED_CONTACTS} trusted contacts`,
        'MAX_TRUSTED_CONTACTS_REACHED'
      );
    }

    const contact = await safetyRepository.addTrustedContact({
      userId,
      ...input,
    });
    return { contact };
  },

  async deleteTrustedContact(userId: string, contactId: string) {
    const deleted = await safetyRepository.deleteTrustedContact(
      userId,
      contactId
    );
    if (!deleted) {
      throw new NotFoundError(
        'Trusted contact not found',
        'TRUSTED_CONTACT_NOT_FOUND'
      );
    }
    return { deleted: true };
  },

  async shareDatePlan(
    userId: string,
    input: { matchId: string; spotName: string; scheduledTime: string }
  ) {
    const match = await matchesRepository.findById(input.matchId);
    if (!match || !match.users.includes(userId)) {
      throw new NotFoundError('Match not found', 'MATCH_NOT_FOUND');
    }

    const peerId = match.users[0] === userId ? match.users[1] : match.users[0];
    const [me, peer, contacts] = await Promise.all([
      userRepository.findById(userId),
      userRepository.findById(peerId),
      safetyRepository.listTrustedContacts(userId),
    ]);

    const shareId = randomUUID();
    const expiresAt = new Date(
      Date.now() + SHARE_PLAN_TTL_SECONDS * 1000
    ).toISOString();

    const planSummary = {
      shareId,
      ownerFirstName: me?.displayName ?? 'User',
      matchFirstName: peer?.displayName ?? 'Date',
      spotName: input.spotName,
      scheduledTime: input.scheduledTime,
      expiresAt,
    };

    await cache.set(
      getShareDateCacheKey(shareId),
      planSummary,
      SHARE_PLAN_TTL_SECONDS
    );

    await safetyRepository.logSafetyEvent({
      userId,
      type: 'SHARE_DATE',
      details: `Shared date plan with ${contacts.length} trusted contacts`,
    });

    return {
      ...planSummary,
      trustedContactsCount: contacts.length,
    };
  },

  async triggerSos(
    userId: string,
    input: {
      dateId?: string;
      coordinates?: { latitude: number; longitude: number };
      notes?: string;
    }
  ) {
    const contacts = await safetyRepository.listTrustedContacts(userId);
    const event = await safetyRepository.logSafetyEvent({
      userId,
      type: 'SOS',
      ...(input.dateId ? { dateId: input.dateId } : {}),
      ...(input.coordinates ? { coordinates: input.coordinates } : {}),
      ...(input.notes ? { details: input.notes } : {}),
    });

    logger.error(
      {
        userId,
        eventId: event.id,
        coordinates: input.coordinates,
        trustedContactsCount: contacts.length,
      },
      'EMERGENCY SOS TRIGGERED'
    );

    return {
      sosTriggered: true,
      eventId: event.id,
      trustedContactsAlerted: contacts.map((c) => ({
        id: c.id,
        name: c.name,
        phone: c.phone,
        relation: c.relation,
      })),
    };
  },

  async reportAndBlock(
    userId: string,
    input: {
      targetUserId: string;
      reason: string;
      details?: string;
      blockUser: boolean;
    }
  ) {
    if (input.targetUserId === userId) {
      throw new BadRequestError(
        'Cannot report or block yourself',
        'INVALID_TARGET'
      );
    }

    const record = await safetyRepository.upsertReportBlock({
      actorUserId: userId,
      targetUserId: input.targetUserId,
      reason: input.reason,
      ...(input.details ? { details: input.details } : {}),
      isBlocked: input.blockUser,
    });

    if (input.blockUser) {
      const userMatches = await matchesRepository.findForUser(userId);
      for (const m of userMatches) {
        if (
          m.users.includes(input.targetUserId) &&
          m.status !== 'EXPIRED' &&
          m.status !== 'UNMATCHED'
        ) {
          await matchesRepository.unmatch(m.id, userId);
          emitToMatch(m.id, 'location_share_stopped', {
            matchId: m.id,
            stoppedBy: userId,
          });
          emitToMatch(m.id, 'match_unmatched', {
            matchId: m.id,
            unmatchedBy: userId,
          });
        }
      }
    }

    return {
      reported: true,
      blocked: record.isBlocked,
      targetUserId: record.targetUserId,
    };
  },

  async listBlocked(userId: string) {
    const blocks = await safetyRepository.listBlockedByUser(userId);
    const users = await userRepository.findByIds(
      blocks.map((b) => b.targetUserId)
    );
    const userMap = new Map(users.map((u) => [u.id, u]));

    return {
      blocked: blocks.map((b) => ({
        targetUserId: b.targetUserId,
        name: userMap.get(b.targetUserId)?.displayName ?? 'User',
        reason: b.reason,
        blockedAt: b.createdAt.toISOString(),
      })),
    };
  },

  async unblock(userId: string, targetUserId: string) {
    const unblocked = await safetyRepository.unblockUser(userId, targetUserId);
    if (!unblocked) {
      throw new NotFoundError('Blocked user not found', 'BLOCK_NOT_FOUND');
    }
    return { unblocked: true, targetUserId };
  },
};
