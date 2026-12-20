import { NotFoundError } from '../../utils/errors.js';
import { discoverRepository } from '../discover/discover.repository.js';
import { isMutualGenderMatch, toDiscoverCard } from '../discover/discover.service.js';
import { discoveryRepository } from '../discovery/discovery.repository.js';
import { interestsRepository } from '../interests/interests.repository.js';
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
import { isMutualRelationshipPreferenceMatch } from '../users/intentAvailability.js';
import { userRepository } from '../users/user.repository.js';

export const premiumService = {
  async getLikes(userId: string) {
    const currentUser = await assertUserDiscoveryEligible(
      await userRepository.findById(userId)
    );

    const now = new Date();
    const nowMs = now.getTime();
    const [incomingInterests, mySwipedIds, matchedIds, blockedIds] =
      await Promise.all([
        interestsRepository.findPendingReceivedByUser(userId, now),
        discoverRepository.getSwipedTargetIds(userId),
        matchesRepository.getMatchedUserIds(userId),
        safetyRepository.getAllBlockedPeerIds(userId),
      ]);

    const excluded = new Set([...mySwipedIds, ...matchedIds, ...blockedIds]);
    const interestBySender = new Map(
      incomingInterests.map((item) => [item.fromUserId, item])
    );

    const orderedSenderIds: string[] = [];
    const seenSenders = new Set<string>();
    for (const item of incomingInterests) {
      if (!excluded.has(item.fromUserId) && !seenSenders.has(item.fromUserId)) {
        seenSenders.add(item.fromUserId);
        orderedSenderIds.push(item.fromUserId);
      }
    }

    const likers = await userRepository.findByIds(orderedSenderIds);
    const likerMap = new Map(likers.map((u) => [u.id, u]));
    const activeLikers: typeof likers = [];
    for (const senderId of orderedSenderIds) {
      const u = likerMap.get(senderId);
      if (!u) continue;
      const elig = await evaluateUserEligibility(u, { checkVerificationRecords: true });
      if (!elig.eligible) continue;
      if (!isMutualGenderMatch(currentUser, u)) continue;
      if (!isMutualRelationshipPreferenceMatch(currentUser, u)) continue;
      activeLikers.push(u);
    }

    const [myLiveLoc, ...likerLiveLocs] = await Promise.all([
      radarRepository.findByUserId(userId),
      ...activeLikers.map((u) => radarRepository.findByUserId(u.id)),
    ]);
    const myCoords = resolveAuthoritativeCoords(currentUser, myLiveLoc ?? null, { nowMs });

    const eligibleLikers: Array<{ user: (typeof activeLikers)[number]; distKm: number | null }> = [];
    for (let i = 0; i < activeLikers.length; i++) {
      const liker = activeLikers[i]!;
      const theirCoords = resolveAuthoritativeCoords(liker, likerLiveLocs[i] ?? null, { nowMs });
      if (!myCoords || !theirCoords) continue;
      const distMeters = haversineMetersExact(
        myCoords.lat,
        myCoords.lng,
        theirCoords.lat,
        theirCoords.lng
      );
      if (distMeters > MAX_DISCOVERY_METERS) continue;
      eligibleLikers.push({ user: liker, distKm: distMeters / 1000 });
    }

    const activeSessions = await Promise.all(
      eligibleLikers.map(({ user: u }) => discoveryRepository.findActiveByUserId(u.id))
    );
    const myTopicSet = new Set(
      (currentUser.prompts?.lets_chat_about?.topics ?? []).map((t) =>
        t.trim().toLowerCase()
      )
    );

    // Release 1 (1.033): Likes are always free, unblurred, and never paywall-gated.
    return {
      isPremium: false,
      totalCount: eligibleLikers.length,
      likes: eligibleLikers.map(({ user: u, distKm }, idx) => {
        const pendingInterest = interestBySender.get(u.id);
        const liveSession = activeSessions[idx];
        const sharedTopicsCount = (
          u.prompts?.lets_chat_about?.topics ?? []
        ).filter((t) => myTopicSet.has(t.trim().toLowerCase())).length;
        return {
          ...toDiscoverCard(u, distKm, nowMs),
          sharedTopicsCount,
          ...(liveSession?.vibe ? { vibe: liveSession.vibe } : {}),
          ...(pendingInterest
            ? {
                interestId: pendingInterest.id,
                interestExpiresAt: pendingInterest.expiresAt.toISOString(),
              }
            : {}),
        };
      }),
    };
  },

  async getStatus(userId: string) {
    const user = await userRepository.findById(userId);
    if (!user) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }

    const nowMs = Date.now();
    const isPremium = Boolean(
      user.isPremium &&
        (!user.premiumExpiresAt || user.premiumExpiresAt.getTime() > nowMs)
    );
    const isBoosted = Boolean(
      user.boostedUntil && user.boostedUntil.getTime() > nowMs
    );

    return {
      isPremium,
      ...(user.premiumPlan ? { plan: user.premiumPlan } : {}),
      ...(user.premiumExpiresAt
        ? { premiumExpiresAt: user.premiumExpiresAt.toISOString() }
        : {}),
      isBoosted,
      ...(isBoosted && user.boostedUntil
        ? { boostedUntil: user.boostedUntil.toISOString() }
        : {}),
    };
  },
};
