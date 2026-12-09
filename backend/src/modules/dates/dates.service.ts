import { cache } from '../../config/cache.js';
import { logger } from '../../config/logger.js';
import { emitToMatch } from '../../realtime/socket.js';
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
} from '../../utils/errors.js';
import {
  getMatchExpiryCacheKey,
  haversineDistanceKm,
} from '../discover/discover.service.js';
import { matchesRepository } from '../matches/matches.repository.js';
import { ensureActiveMatch } from '../matches/matches.service.js';
import { safetyRepository } from '../safety/safety.repository.js';
import { userRepository } from '../users/user.repository.js';
import { datesRepository, type CheckInStatus } from './dates.repository.js';

export interface CuratedDateSpot {
  id: string;
  spotName: string;
  spotCategory: string;
  distanceKm: number;
  safetyTag: string;
  subtitle: string;
}

export const datesService = {
  async getSuggestedSpots(
    userId: string,
    matchId: string
  ): Promise<{ spots: CuratedDateSpot[] }> {
    const match = await ensureActiveMatch(matchId, userId);
    const peerId = match.users[0] === userId ? match.users[1] : match.users[0];

    const [me, peer] = await Promise.all([
      userRepository.findById(userId),
      userRepository.findById(peerId),
    ]);

    const myCoords = me?.geoLocation?.coordinates;
    const peerCoords = peer?.geoLocation?.coordinates;

    let baseDist = 1.2;
    if (myCoords && peerCoords) {
      const midLat = (myCoords[1] + peerCoords[1]) / 2;
      const midLon = (myCoords[0] + peerCoords[0]) / 2;
      baseDist = Math.max(
        0.4,
        haversineDistanceKm(myCoords[1], myCoords[0], midLat, midLon)
      );
    }

    return {
      spots: [
        {
          id: 'spot-cafe',
          spotName: 'Third Wave Roasters Café',
          spotCategory: 'Café',
          distanceKm: Number(baseDist.toFixed(1)),
          safetyTag: 'Public & well-lit',
          subtitle: 'Midway between you both · Public & well-lit',
        },
        {
          id: 'spot-park',
          spotName: 'Central Promenade Park Walk',
          spotCategory: 'Park walk',
          distanceKm: Number((baseDist + 0.6).toFixed(1)),
          safetyTag: 'Public & well-lit',
          subtitle: 'Open walking path · Public & well-lit',
        },
        {
          id: 'spot-bistro',
          spotName: 'Cornerstone Garden Bistro',
          spotCategory: 'Bistro',
          distanceKm: Number((baseDist + 1.1).toFixed(1)),
          safetyTag: 'Public & well-lit',
          subtitle: 'Casual seating · Public & well-lit',
        },
      ],
    };
  },

  async createInvite(
    userId: string,
    input: {
      matchId: string;
      spotName: string;
      spotCategory: string;
      distanceKm: number;
      scheduledTime: string;
    }
  ) {
    const match = await ensureActiveMatch(input.matchId, userId);
    const recipientId =
      match.users[0] === userId ? match.users[1] : match.users[0];

    const invite = await datesRepository.createInvite({
      matchId: match.id,
      proposerId: userId,
      recipientId,
      spotName: input.spotName,
      spotCategory: input.spotCategory,
      distanceKm: input.distanceKm,
      scheduledTime: input.scheduledTime,
    });

    await matchesRepository.updateStatus(match.id, 'INVITE_SENT');

    emitToMatch(match.id, 'date_invite_updated', {
      matchId: match.id,
      dateInvite: invite,
      matchStatus: 'INVITE_SENT',
    });

    return invite;
  },

  async respondToInvite(
    userId: string,
    dateId: string,
    input: {
      action: 'ACCEPT' | 'DECLINE' | 'RESCHEDULE';
      scheduledTime?: string;
    }
  ) {
    const invite = await datesRepository.findById(dateId);
    if (!invite) {
      throw new NotFoundError('Date invite not found', 'DATE_INVITE_NOT_FOUND');
    }
    if (invite.recipientId !== userId) {
      throw new ForbiddenError(
        'Only the invite recipient can respond to this date invite',
        'FORBIDDEN'
      );
    }
    if (invite.status !== 'PENDING' && invite.status !== 'RESCHEDULED') {
      throw new BadRequestError(
        'This date invite has already been handled',
        'INVITE_ALREADY_HANDLED'
      );
    }

    const match = await ensureActiveMatch(invite.matchId, userId);

    if (input.action === 'ACCEPT') {
      const updatedInvite = await datesRepository.updateInvite(dateId, {
        status: 'ACCEPTED',
      });
      const updatedMatch = await matchesRepository.updateStatus(
        match.id,
        'CONFIRMED',
        { confirmedAt: new Date() }
      );
      await cache.del(getMatchExpiryCacheKey(match.id));

      emitToMatch(match.id, 'date_invite_updated', {
        matchId: match.id,
        dateInvite: updatedInvite,
        matchStatus: 'CONFIRMED',
      });

      return { dateInvite: updatedInvite, match: updatedMatch };
    }

    if (input.action === 'DECLINE') {
      const updatedInvite = await datesRepository.updateInvite(dateId, {
        status: 'DECLINED',
      });
      const updatedMatch = await matchesRepository.updateStatus(
        match.id,
        'PENDING_DATE'
      );

      emitToMatch(match.id, 'date_invite_updated', {
        matchId: match.id,
        dateInvite: updatedInvite,
        matchStatus: 'PENDING_DATE',
      });

      return { dateInvite: updatedInvite, match: updatedMatch };
    }

    // RESCHEDULE
    const updatedInvite = await datesRepository.updateInvite(dateId, {
      status: 'RESCHEDULED',
      ...(input.scheduledTime ? { scheduledTime: input.scheduledTime } : {}),
    });

    emitToMatch(match.id, 'date_invite_updated', {
      matchId: match.id,
      dateInvite: updatedInvite,
      matchStatus: match.status,
    });

    return { dateInvite: updatedInvite, match };
  },

  async checkIn(userId: string, dateId: string, status: CheckInStatus) {
    const invite = await datesRepository.findById(dateId);
    if (!invite) {
      throw new NotFoundError('Date not found', 'DATE_INVITE_NOT_FOUND');
    }
    if (invite.proposerId !== userId && invite.recipientId !== userId) {
      throw new ForbiddenError('Not authorized for this date', 'FORBIDDEN');
    }

    await datesRepository.addCheckIn(dateId, {
      userId,
      status,
      createdAt: new Date(),
    });

    if (status === 'NEED_A_CALL' || status === 'SOS') {
      const contacts = await safetyRepository.listTrustedContacts(userId);
      const event = await safetyRepository.logSafetyEvent({
        userId,
        type: status,
        dateId,
        details: `Mid-date check-in triggered ${status} at ${invite.spotName}`,
      });
      logger.warn(
        { userId, dateId, status, contactCount: contacts.length },
        'Urgent mid-date safety check-in logged'
      );

      return {
        status,
        urgent: true,
        safetyEventId: event.id,
        trustedContactsNotified: contacts.map((c) => ({
          id: c.id,
          name: c.name,
          relation: c.relation,
        })),
      };
    }

    return { status, urgent: false };
  },

  async submitFeedback(
    userId: string,
    dateId: string,
    input: {
      wouldMeetAgain: boolean;
      vibeRating: string;
      notes?: string;
    }
  ) {
    const invite = await datesRepository.findById(dateId);
    if (!invite) {
      throw new NotFoundError('Date not found', 'DATE_INVITE_NOT_FOUND');
    }
    if (invite.proposerId !== userId && invite.recipientId !== userId) {
      throw new ForbiddenError('Not authorized for this date', 'FORBIDDEN');
    }

    await datesRepository.addFeedback(dateId, {
      userId,
      wouldMeetAgain: input.wouldMeetAgain,
      vibeRating: input.vibeRating,
      ...(input.notes ? { notes: input.notes } : {}),
      createdAt: new Date(),
    });

    return { recorded: true };
  },
};
