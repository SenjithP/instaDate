import { cache } from '../../config/cache.js';
import { emitToMatch } from '../../realtime/socket.js';
import { env } from '../../config/env.js';
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
} from '../../utils/errors.js';
import { pendingOperationRepository } from '../dates/pendingOperation.model.js';
import { computeAge } from '../profile/profile.service.js';
import { radarRepository } from '../radar/radar.repository.js';
import { calculateBearingDeg, haversineMeters } from '../radar/radar.service.js';
import { safetyRepository } from '../safety/safety.repository.js';
import { userRepository } from '../users/user.repository.js';
import { matchesRepository, type MatchRecord } from './matches.repository.js';

export interface HydratedMatchItem {
  id: string;
  status: MatchRecord['status'];
  expiresAt?: string;
  remainingSeconds?: number;
  confirmedAt?: string;
  createdAt: string;
  peer: {
    id: string;
    name: string;
    age: number | null;
    isPhotoVerified: boolean;
    primaryPhotoUrl: string | null;
    occupation?: string;
    city?: string;
  };
}

export async function ensureActiveMatch(
  matchId: string,
  userId: string
): Promise<MatchRecord> {
  const match = await matchesRepository.findById(matchId);
  if (!match) {
    throw new NotFoundError('Match not found', 'MATCH_NOT_FOUND');
  }
  if (!match.users.includes(userId)) {
    throw new ForbiddenError('Not authorized for this match', 'FORBIDDEN');
  }

  const peerId = match.users[0] === userId ? match.users[1] : match.users[0];
  const blockedIds = await safetyRepository.getAllBlockedPeerIds(userId);
  if (blockedIds.includes(peerId)) {
    throw new ForbiddenError(
      'Cannot interact with a blocked user',
      'USER_BLOCKED'
    );
  }

  if (match.status === 'EXPIRED') {
    throw new BadRequestError('This match has expired', 'MATCH_EXPIRED');
  }

  if (match.status === 'UNMATCHED') {
    throw new BadRequestError(
      'This match is no longer active',
      'MATCH_UNMATCHED'
    );
  }

  // Release 1: Mutual matches remain persistent unless explicitly unmatched or expired.
  return match;
}

function toCardinalDirection(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const idx = Math.round(((deg % 360) / 45)) % 8;
  return dirs[idx] ?? 'N';
}

// GPS freshness threshold - locations older than this are considered stale
const GPS_FRESHNESS_THRESHOLD_MS = 60 * 1000; // 60 seconds

export const matchesService = {
  async listMatches(userId: string): Promise<{
    activeMatches: HydratedMatchItem[];
    confirmedDates: HydratedMatchItem[];
  }> {
    const [matches, blockedIds] = await Promise.all([
      matchesRepository.findForUser(userId),
      safetyRepository.getAllBlockedPeerIds(userId),
    ]);
    const blockedSet = new Set(blockedIds);

    const nowMs = Date.now();
    const validMatches: MatchRecord[] = [];

    for (const match of matches) {
      const peerId = match.users[0] === userId ? match.users[1] : match.users[0];
      if (blockedSet.has(peerId)) continue;

      if (match.status === 'EXPIRED' || match.status === 'UNMATCHED') continue;

      validMatches.push(match);
    }

    const peerIds = validMatches.map((m) =>
      m.users[0] === userId ? m.users[1] : m.users[0]
    );
    const peers = await userRepository.findByIds(peerIds);
    const peerMap = new Map(peers.map((p) => [p.id, p]));

    const activeMatches: HydratedMatchItem[] = [];
    const confirmedDates: HydratedMatchItem[] = [];

    for (const match of validMatches) {
      const peerId = match.users[0] === userId ? match.users[1] : match.users[0];
      const peer = peerMap.get(peerId);
      if (!peer || !peer.isActive || peer.deletedAt) continue;

      const sortedMedia = [...(peer.media ?? [])].sort(
        (a, b) => a.slotIndex - b.slotIndex
      );

      const item: HydratedMatchItem = {
        id: match.id,
        status: match.status,
        ...(match.confirmedAt
          ? { confirmedAt: match.confirmedAt.toISOString() }
          : {}),
        createdAt: match.createdAt.toISOString(),
        peer: {
          id: peer.id,
          name: peer.displayName ?? '',
          age: peer.dateOfBirth ? computeAge(new Date(peer.dateOfBirth)) : null,
          isPhotoVerified: Boolean(peer.isPhotoVerified),
          primaryPhotoUrl: sortedMedia[0]?.url ?? null,
          ...(peer.prompts?.about_me?.occupation
            ? { occupation: peer.prompts.about_me.occupation }
            : {}),
          ...(peer.prompts?.about_me?.livesIn
            ? { city: peer.prompts.about_me.livesIn }
            : {}),
        },
      };

      if (match.status === 'CONFIRMED') {
        confirmedDates.push(item);
      } else {
        activeMatches.push(item);
      }
    }

    return { activeMatches, confirmedDates };
  },

  async unmatch(matchId: string, userId: string, reason?: string) {
    const match = await matchesRepository.findById(matchId);
    if (!match) {
      throw new NotFoundError('Match not found', 'MATCH_NOT_FOUND');
    }
    if (!match.users.includes(userId)) {
      throw new ForbiddenError('Not authorized for this match', 'FORBIDDEN');
    }

    const peerUserId = match.users[0] === userId ? match.users[1] : match.users[0];
    await matchesRepository.unmatch(matchId, userId, reason);
    await pendingOperationRepository.markReconciledByMatchId(matchId);
    const { gamesService } = await import('../games/games.service.js');
    await gamesService.handleMatchTerminated(matchId, 'MATCH_UNMATCHED');
    const { questsService } = await import('../quests/quests.service.js');
    await questsService.terminateHuntsForUsers(
      userId,
      peerUserId,
      'MATCH_UNMATCHED'
    );
    emitToMatch(matchId, 'location_share_stopped', {
      matchId,
      stoppedBy: userId,
    });
    emitToMatch(matchId, 'match_unmatched', { matchId, unmatchedBy: userId });
    return {
      unmatched: true,
      matchId,
      peerUserId,
      ...(reason ? { reason } : {}),
    };
  },

  async updateLocationConsent(
    matchId: string,
    userId: string,
    enabled: boolean,
    durationMinutes?: number
  ) {
    const match = await ensureActiveMatch(matchId, userId);
    const peerId = match.users[0] === userId ? match.users[1] : match.users[0];
    
    // Enforce server-configured maximum duration
    const maxDurationMinutes = env.COMPASS_SHARE_DURATION_MINUTES;
    const shareDurationMinutes = Math.max(
      1,
      Math.min(durationMinutes ?? maxDurationMinutes, maxDurationMinutes)
    );
    const shareExpiresAt = new Date(Date.now() + shareDurationMinutes * 60 * 1000);

    const updated = await matchesRepository.updateLocationConsent(
      matchId,
      userId,
      enabled,
      shareExpiresAt
    );

    // Re-check match status / blocks after update so concurrent block/unmatch cannot emit active consent
    await ensureActiveMatch(matchId, userId);

    const consent = updated?.locationConsent ?? {};
    const myConsent = Boolean(consent[userId]);
    const peerConsent = Boolean(consent[peerId]);
    const bothEnabled = myConsent && peerConsent;

    const expiresAtDate = updated?.locationShareExpiresAt;
    const expiresAtMs =
      expiresAtDate instanceof Date ? expiresAtDate.getTime() : NaN;
    const effectiveActive =
      bothEnabled && Number.isFinite(expiresAtMs) && expiresAtMs > Date.now();

    emitToMatch(matchId, 'location_consent_updated', {
      matchId,
      userId,
      enabled,
      bothEnabled: effectiveActive,
      ...(effectiveActive && expiresAtDate
        ? { expiresAt: expiresAtDate.toISOString() }
        : {}),
    });

    if (!enabled) {
      emitToMatch(matchId, 'location_share_stopped', {
        matchId,
        stoppedBy: userId,
      });
    }

    if (!effectiveActive) {
      return {
        active: false,
        myConsent,
        peerConsent,
        expiresAt: null,
      };
    }

    // Validate GPS freshness - only use locations updated within the freshness threshold
    const minUpdatedAt = new Date(Date.now() - GPS_FRESHNESS_THRESHOLD_MS);
    const freshLocs = await radarRepository.findFreshLocations([userId, peerId], minUpdatedAt);
    const myLoc = freshLocs.find((l) => l.userId === userId);
    const peerLoc = freshLocs.find((l) => l.userId === peerId);

    const expiresAtIso =
      updated?.locationShareExpiresAt?.toISOString() ??
      shareExpiresAt.toISOString();

    if (!myLoc || !peerLoc) {
      return {
        active: true,
        compassAvailable: false,
        myConsent: true,
        peerConsent: true,
        expiresAt: expiresAtIso,
      };
    }

    // Both users mutually consented: compute accurate compass bearing (direction only, no distance)
    // server-side from exact coordinates without ever exposing raw lat/lng.
    const bearingDeg = calculateBearingDeg(
      myLoc.exactLat,
      myLoc.exactLng,
      peerLoc.exactLat,
      peerLoc.exactLng
    );

    return {
      active: true,
      compassAvailable: true,
      myConsent: true,
      peerConsent: true,
      expiresAt: expiresAtIso,
      bearingDeg,
      cardinalDirection: toCardinalDirection(bearingDeg),
    };
  },

  async getLocationConsent(matchId: string, userId: string) {
    const match = await ensureActiveMatch(matchId, userId);
    const peerId = match.users[0] === userId ? match.users[1] : match.users[0];
    const consent = match.locationConsent ?? {};
    const myConsent = Boolean(consent[userId]);
    const peerConsent = Boolean(consent[peerId]);
    const bothEnabled = myConsent && peerConsent;

    if (!bothEnabled) {
      return {
        active: false,
        myConsent,
        peerConsent,
        expiresAt: null,
      };
    }

    const expiresAtDate = match.locationShareExpiresAt;
    const expiresAtMs =
      expiresAtDate instanceof Date ? expiresAtDate.getTime() : NaN;
    const hasValidNonExpiredWindow =
      Number.isFinite(expiresAtMs) && expiresAtMs > Date.now();

    if (!hasValidNonExpiredWindow) {
      return {
        active: false,
        myConsent: false,
        peerConsent: false,
        expiresAt: null,
      };
    }

    // Validate GPS freshness - only use locations updated within the freshness threshold
    const minUpdatedAt = new Date(Date.now() - GPS_FRESHNESS_THRESHOLD_MS);
    const freshLocs = await radarRepository.findFreshLocations([userId, peerId], minUpdatedAt);
    const myLoc = freshLocs.find((l) => l.userId === userId);
    const peerLoc = freshLocs.find((l) => l.userId === peerId);
    const expiresAtIso = expiresAtDate!.toISOString();

    if (!myLoc || !peerLoc) {
      return {
        active: true,
        compassAvailable: false,
        myConsent: true,
        peerConsent: true,
        expiresAt: expiresAtIso,
      };
    }

    const bearingDeg = calculateBearingDeg(
      myLoc.exactLat,
      myLoc.exactLng,
      peerLoc.exactLat,
      peerLoc.exactLng
    );

    return {
      active: true,
      compassAvailable: true,
      myConsent: true,
      peerConsent: true,
      expiresAt: expiresAtIso,
      bearingDeg,
      cardinalDirection: toCardinalDirection(bearingDeg),
    };
  },
};
