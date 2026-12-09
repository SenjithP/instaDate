import { cache } from '../../config/cache.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../utils/errors.js';
import { matchesRepository, type MatchRecord } from '../matches/matches.repository.js';
import { computeAge, getProfileCacheKey } from '../profile/profile.service.js';
import { safetyRepository } from '../safety/safety.repository.js';
import {
  userRepository,
  type DiscoveryFilters,
  type GenderOption,
  type InterestedInOption,
  type UserRecord,
} from '../users/user.repository.js';
import { discoverRepository } from './discover.repository.js';
import type {
  DiscoverFiltersInput,
  DiscoverQueryInput,
  SwipeInput,
} from './discover.schemas.js';

const FREE_NOW_TTL_SECONDS = 3 * 60 * 60; // 3 hours
const MATCH_EXPIRY_SECONDS = 30 * 60; // 30 minutes
const FREE_DAILY_LIKE_LIMIT = 20;

export function getFreeNowCacheKey(userId: string): string {
  return `free_now:${userId}`;
}

export function getMatchExpiryCacheKey(matchId: string): string {
  return `match:expiry:${matchId}`;
}

function getDailyLikeCacheKey(userId: string): string {
  const day = new Date().toISOString().slice(0, 10);
  return `likes:daily:${userId}:${day}`;
}

export function haversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((R * c).toFixed(1));
}

function acceptsGender(
  interestedIn: InterestedInOption | undefined,
  gender: GenderOption | undefined
): boolean {
  if (!interestedIn || !gender) return true;
  if (interestedIn === 'Everyone') return true;
  if (interestedIn === 'Men') return gender === 'Man';
  if (interestedIn === 'Women') return gender === 'Women';
  return false;
}

function isMutualGenderMatch(userA: UserRecord, userB: UserRecord): boolean {
  return (
    acceptsGender(userA.interestedIn, userB.gender) &&
    acceptsGender(userB.interestedIn, userA.gender)
  );
}

function isUserFreeNow(user: UserRecord, nowMs: number): boolean {
  return Boolean(user.freeNowUntil && user.freeNowUntil.getTime() > nowMs);
}

function isUserBoosted(user: UserRecord, nowMs: number): boolean {
  return Boolean(user.boostedUntil && user.boostedUntil.getTime() > nowMs);
}

function isUserPremiumActive(user: UserRecord, nowMs: number): boolean {
  return Boolean(
    user.isPremium &&
      (!user.premiumExpiresAt || user.premiumExpiresAt.getTime() > nowMs)
  );
}

export interface DiscoverCard {
  id: string;
  name: string;
  age: number | null;
  gender?: GenderOption;
  occupation?: string;
  city?: string;
  distanceKm: number | null;
  isPhotoVerified: boolean;
  isFreeNow: boolean;
  freeNowMinutesLeft: number | null;
  isBoosted: boolean;
  media: NonNullable<UserRecord['media']>;
  about_me: UserRecord['prompts'] extends infer P
    ? P extends { about_me: infer A }
      ? A | null
      : null
    : null;
  date_vibes: UserRecord['prompts'] extends infer P
    ? P extends { date_vibes: infer D }
      ? D | null
      : null
    : null;
  lets_chat_about: UserRecord['prompts'] extends infer P
    ? P extends { lets_chat_about: infer L }
      ? L | null
      : null
    : null;
}

export function toDiscoverCard(
  candidate: UserRecord,
  distanceKm: number | null,
  nowMs: number
): DiscoverCard {
  const freeNow = isUserFreeNow(candidate, nowMs);
  const freeNowMinutesLeft =
    freeNow && candidate.freeNowUntil
      ? Math.max(1, Math.round((candidate.freeNowUntil.getTime() - nowMs) / 60_000))
      : null;

  return {
    id: candidate.id,
    name: candidate.displayName ?? '',
    age:
      candidate.settings?.privacy?.hideAge || !candidate.dateOfBirth
        ? null
        : computeAge(new Date(candidate.dateOfBirth)),
    ...(candidate.showGenderOnProfile === true && candidate.gender
      ? { gender: candidate.gender }
      : {}),
    ...(candidate.prompts?.about_me?.occupation
      ? { occupation: candidate.prompts.about_me.occupation }
      : {}),
    ...(candidate.prompts?.about_me?.livesIn
      ? { city: candidate.prompts.about_me.livesIn }
      : {}),
    distanceKm: candidate.settings?.privacy?.hideDistance ? null : distanceKm,
    isPhotoVerified: Boolean(candidate.isPhotoVerified),
    isFreeNow: freeNow,
    freeNowMinutesLeft,
    isBoosted: isUserBoosted(candidate, nowMs),
    media: [...(candidate.media ?? [])].sort((a, b) => a.slotIndex - b.slotIndex),
    about_me: candidate.prompts?.about_me ?? null,
    date_vibes: candidate.prompts?.date_vibes ?? null,
    lets_chat_about: candidate.prompts?.lets_chat_about ?? null,
  };
}

export const discoverService = {
  async getFeed(
    userId: string,
    query: DiscoverQueryInput
  ): Promise<{
    profiles: DiscoverCard[];
    nextCursor: number | null;
    appliedFilters: DiscoveryFilters;
  }> {
    const currentUser = await userRepository.findById(userId);
    if (!currentUser) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }
    if (!currentUser.isActive) {
      throw new ForbiddenError('Account is disabled', 'ACCOUNT_DISABLED');
    }

    const saved = currentUser.discoveryFilters ?? {
      maxDistanceKm: 10,
      minAge: 18,
      maxAge: 45,
      freeNowOnly: false,
    };

    const appliedFilters: DiscoveryFilters = {
      maxDistanceKm: query.maxDistanceKm ?? saved.maxDistanceKm,
      minAge: query.minAge ?? saved.minAge,
      maxAge: query.maxAge ?? saved.maxAge,
      freeNowOnly: query.freeNowOnly ?? saved.freeNowOnly,
    };

    const [swipedIds, matchedIds, blockedIds] = await Promise.all([
      discoverRepository.getSwipedTargetIds(userId),
      matchesRepository.getMatchedUserIds(userId),
      safetyRepository.getAllBlockedPeerIds(userId),
    ]);

    const excludeIds = [...new Set([userId, ...swipedIds, ...matchedIds, ...blockedIds])];
    const candidates = await userRepository.findDiscoverCandidates(excludeIds);

    const nowMs = Date.now();
    const myCoords = currentUser.geoLocation?.coordinates;

    const scored: Array<{ card: DiscoverCard; score: number; dist: number }> = [];

    for (const candidate of candidates) {
      if (candidate.settings?.privacy?.incognito) continue;
      if (currentUser.settings?.verifiedOnly && !candidate.isPhotoVerified) {
        continue;
      }
      if (!isMutualGenderMatch(currentUser, candidate)) continue;

      const age = candidate.dateOfBirth
        ? computeAge(new Date(candidate.dateOfBirth))
        : null;
      if (age !== null && (age < appliedFilters.minAge || age > appliedFilters.maxAge)) {
        continue;
      }

      const freeNow = isUserFreeNow(candidate, nowMs);
      if (appliedFilters.freeNowOnly && !freeNow) {
        continue;
      }

      let distanceKm: number | null = null;
      const theirCoords = candidate.geoLocation?.coordinates;
      if (myCoords && theirCoords) {
        distanceKm = haversineDistanceKm(
          myCoords[1],
          myCoords[0],
          theirCoords[1],
          theirCoords[0]
        );
        if (distanceKm > appliedFilters.maxDistanceKm) {
          continue;
        }
      }

      const boosted = isUserBoosted(candidate, nowMs);
      const priorityScore =
        (boosted ? 100 : 0) +
        (freeNow ? 50 : 0) +
        (candidate.isPhotoVerified ? 25 : 0);

      scored.push({
        card: toDiscoverCard(candidate, distanceKm, nowMs),
        score: priorityScore,
        dist: distanceKm ?? 999,
      });
    }

    scored.sort((a, b) => b.score - a.score || a.dist - b.dist);

    const start = query.cursor;
    const end = start + query.limit;
    const page = scored.slice(start, end).map((s) => s.card);
    const nextCursor = end < scored.length ? end : null;

    return {
      profiles: page,
      nextCursor,
      appliedFilters,
    };
  },

  async updateFilters(
    userId: string,
    filters: DiscoverFiltersInput
  ): Promise<DiscoveryFilters> {
    const updated = await userRepository.updateById(userId, {
      discoveryFilters: filters,
    });
    if (!updated) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }
    await cache.del(getProfileCacheKey(userId));
    return filters;
  },

  async toggleFreeNow(
    userId: string,
    enabled: boolean
  ): Promise<{ isFreeNow: boolean; freeNowUntil: string | null }> {
    const freeNowUntil = enabled
      ? new Date(Date.now() + FREE_NOW_TTL_SECONDS * 1000)
      : null;

    const updated = await userRepository.updateById(userId, { freeNowUntil });
    if (!updated) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }

    if (enabled && freeNowUntil) {
      await cache.set(
        getFreeNowCacheKey(userId),
        { freeNowUntil: freeNowUntil.toISOString() },
        FREE_NOW_TTL_SECONDS
      );
    } else {
      await cache.del(getFreeNowCacheKey(userId));
    }
    await cache.del(getProfileCacheKey(userId));

    return {
      isFreeNow: enabled,
      freeNowUntil: freeNowUntil ? freeNowUntil.toISOString() : null,
    };
  },

  async swipe(
    userId: string,
    input: SwipeInput
  ): Promise<{
    matched: boolean;
    match?: MatchRecord;
  }> {
    if (input.targetUserId === userId) {
      throw new BadRequestError('Cannot swipe on yourself', 'INVALID_SWIPE');
    }

    const [currentUser, targetUser, blockedIds] = await Promise.all([
      userRepository.findById(userId),
      userRepository.findById(input.targetUserId),
      safetyRepository.getAllBlockedPeerIds(userId),
    ]);

    if (!currentUser) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }
    if (!targetUser || !targetUser.isActive || targetUser.deletedAt) {
      throw new NotFoundError('Target user not found', 'TARGET_NOT_FOUND');
    }
    if (blockedIds.includes(input.targetUserId)) {
      throw new ForbiddenError(
        'Cannot swipe on a blocked user',
        'USER_BLOCKED'
      );
    }

    const existingSwipe = await discoverRepository.findSwipe(
      userId,
      input.targetUserId
    );
    if (existingSwipe) {
      throw new ConflictError(
        'You have already swiped on this profile',
        'DUPLICATE_SWIPE'
      );
    }

    if (input.action === 'LIKE' && !isUserPremiumActive(currentUser, Date.now())) {
      const likeKey = getDailyLikeCacheKey(userId);
      const currentCount = (await cache.get<number>(likeKey)) ?? 0;
      if (currentCount >= FREE_DAILY_LIKE_LIMIT) {
        throw new ForbiddenError(
          'Daily like limit reached. Upgrade to Premium for unlimited likes.',
          'DAILY_LIKE_LIMIT_REACHED'
        );
      }
      await cache.set(likeKey, currentCount + 1, 24 * 60 * 60);
    }

    await discoverRepository.createSwipe({
      swiperId: userId,
      targetUserId: input.targetUserId,
      action: input.action,
    });

    if (input.action !== 'LIKE') {
      return { matched: false };
    }

    const reciprocal = await discoverRepository.findSwipe(
      input.targetUserId,
      userId
    );

    if (!reciprocal || reciprocal.action !== 'LIKE') {
      return { matched: false };
    }

    const expiresAt = new Date(Date.now() + MATCH_EXPIRY_SECONDS * 1000);
    const match = await matchesRepository.createOrGetMatch(
      userId,
      input.targetUserId,
      expiresAt
    );

    await cache.set(
      getMatchExpiryCacheKey(match.id),
      { matchId: match.id, expiresAt: match.expiresAt.toISOString() },
      MATCH_EXPIRY_SECONDS
    );

    return { matched: true, match };
  },
};
