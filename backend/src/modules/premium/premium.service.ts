import { cache } from '../../config/cache.js';
import { ForbiddenError, NotFoundError } from '../../utils/errors.js';
import { discoverRepository } from '../discover/discover.repository.js';
import { toDiscoverCard } from '../discover/discover.service.js';
import { matchesRepository } from '../matches/matches.repository.js';
import { getProfileCacheKey } from '../profile/profile.service.js';
import { safetyRepository } from '../safety/safety.repository.js';
import { userRepository, type PremiumPlan } from '../users/user.repository.js';

const BOOST_DURATION_SECONDS = 30 * 60; // 30 minutes

const PLAN_DAYS: Record<PremiumPlan, number> = {
  '1m': 30,
  '3m': 90,
  '6m': 180,
};

export function getBoostCacheKey(userId: string): string {
  return `boost:${userId}`;
}

export const premiumService = {
  async getLikes(userId: string) {
    const currentUser = await userRepository.findById(userId);
    if (!currentUser) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }

    const [incomingLikes, mySwipedIds, matchedIds, blockedIds] =
      await Promise.all([
        discoverRepository.getIncomingLikes(userId),
        discoverRepository.getSwipedTargetIds(userId),
        matchesRepository.getMatchedUserIds(userId),
        safetyRepository.getAllBlockedPeerIds(userId),
      ]);

    const excluded = new Set([...mySwipedIds, ...matchedIds, ...blockedIds]);
    const pendingLikerIds = incomingLikes
      .map((s) => s.swiperId)
      .filter((id) => !excluded.has(id));

    const likers = await userRepository.findByIds(pendingLikerIds);
    const activeLikers = likers.filter(
      (u) => u.isActive && !u.isPaused && !u.deletedAt
    );

    const nowMs = Date.now();
    const isPremium = Boolean(
      currentUser.isPremium &&
        (!currentUser.premiumExpiresAt ||
          currentUser.premiumExpiresAt.getTime() > nowMs)
    );

    if (!isPremium) {
      return {
        isPremium: false,
        totalCount: activeLikers.length,
        likes: activeLikers.map((u, idx) => ({
          id: `redacted-${idx}`,
          blurred: true,
          isPhotoVerified: Boolean(u.isPhotoVerified),
          isFreeNow: Boolean(u.freeNowUntil && u.freeNowUntil.getTime() > nowMs),
        })),
      };
    }

    return {
      isPremium: true,
      totalCount: activeLikers.length,
      likes: activeLikers.map((u) => toDiscoverCard(u, null, nowMs)),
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

  async subscribe(userId: string, plan: PremiumPlan) {
    const days = PLAN_DAYS[plan];
    const premiumExpiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);

    const updated = await userRepository.updateById(userId, {
      isPremium: true,
      premiumPlan: plan,
      premiumExpiresAt,
    });
    if (!updated) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }

    await cache.del(getProfileCacheKey(userId));

    return {
      isPremium: true,
      plan,
      premiumExpiresAt: premiumExpiresAt.toISOString(),
    };
  },

  async activateBoost(userId: string) {
    const user = await userRepository.findById(userId);
    if (!user) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }

    const nowMs = Date.now();
    const isPremium = Boolean(
      user.isPremium &&
        (!user.premiumExpiresAt || user.premiumExpiresAt.getTime() > nowMs)
    );
    if (!isPremium) {
      throw new ForbiddenError(
        'Boost requires an active Premium subscription',
        'PREMIUM_REQUIRED'
      );
    }

    const boostedUntil = new Date(nowMs + BOOST_DURATION_SECONDS * 1000);
    await userRepository.updateById(userId, { boostedUntil });
    await cache.set(
      getBoostCacheKey(userId),
      { boostedUntil: boostedUntil.toISOString() },
      BOOST_DURATION_SECONDS
    );
    await cache.del(getProfileCacheKey(userId));

    return {
      isBoosted: true,
      boostedUntil: boostedUntil.toISOString(),
    };
  },
};
