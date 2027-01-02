import { cache } from '../../config/cache.js';
import { emitToUser } from '../../realtime/socket.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../utils/errors.js';
import { discoveryRepository } from '../discovery/discovery.repository.js';
import { getDiscoveryCacheKey } from '../discovery/discovery.service.js';
import { interestsRepository, type InterestRecord } from '../interests/interests.repository.js';
import { interestsService } from '../interests/interests.service.js';
import { matchesRepository, type MatchRecord } from '../matches/matches.repository.js';
import { computeAge, getProfileCacheKey } from '../profile/profile.service.js';
import {
  MAX_DISCOVERY_METERS,
  haversineMetersExact,
  resolveAuthoritativeCoords,
} from '../radar/locationValidation.js';
import { radarRepository } from '../radar/radar.repository.js';
import { safetyRepository } from '../safety/safety.repository.js';
import {
  isMutualRelationshipPreferenceMatch,
  matchesOptionalIntentionsFilter,
  type AvailabilityWindowOption,
  type R1IntentionOption,
  type RelationshipStructureOption,
} from '../users/intentAvailability.js';
import {
  assertUserDiscoveryEligible,
  evaluateUserEligibility,
} from '../users/eligibility.js';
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

const FREE_NOW_TTL_SECONDS = 90 * 60; // 90 minutes (aligned with discovery session TTL)

export function getFreeNowCacheKey(userId: string): string {
  return `free_now:${userId}`;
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

export function isMutualGenderMatch(userA: UserRecord, userB: UserRecord): boolean {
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
  distanceBand: string | null; // Coarse distance band for privacy (e.g., "~500 m")
  isPhotoVerified: boolean;
  isFreeNow: boolean;
  freeNowMinutesLeft: number | null;
  isBoosted: boolean;
  lastActiveAt: string | null;
  intentions: R1IntentionOption[];
  relationshipStructure?: RelationshipStructureOption;
  availabilityWindow?: AvailabilityWindowOption;
  media: NonNullable<UserRecord['media']>;
  about_me: NonNullable<UserRecord['prompts']>['about_me'] | null;
  date_vibes: NonNullable<UserRecord['prompts']>['date_vibes'] | null;
  lets_chat_about: NonNullable<UserRecord['prompts']>['lets_chat_about'] | null;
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

  // Compute coarse distance band (50m granularity for privacy)
  const distanceBand = candidate.settings?.privacy?.hideDistance ? null
    : distanceKm !== null
      ? `~${Math.round(distanceKm * 1000 / 50) * 50} m`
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
    distanceBand,
    isPhotoVerified: Boolean(candidate.isPhotoVerified),
    isFreeNow: freeNow,
    freeNowMinutesLeft,
    isBoosted: isUserBoosted(candidate, nowMs),
    lastActiveAt:
      candidate.settings?.privacy?.showLastActive === true &&
      candidate.settings?.privacy?.visibility !== 'hidden' &&
      !candidate.settings?.privacy?.incognito &&
      !candidate.settings?.privacy?.invisibleMode &&
      candidate.lastLoginAt
        ? new Date(candidate.lastLoginAt).toISOString()
        : null,
    intentions: [...(candidate.intentions ?? [])],
    ...(candidate.relationshipStructure
      ? { relationshipStructure: candidate.relationshipStructure }
      : {}),
    ...(candidate.availabilityWindow
      ? { availabilityWindow: candidate.availabilityWindow }
      : {}),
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
    if (!currentUser.isActive || currentUser.deletedAt) {
      throw new ForbiddenError('Account is disabled or deleted.', 'ACCOUNT_DISABLED');
    }
    if (currentUser.isUnderageBlocked) {
      throw new ForbiddenError(
        'Your account is restricted due to age eligibility (18+ required).',
        'UNDERAGE_BLOCKED'
      );
    }

    const saved = currentUser.discoveryFilters ?? {
      maxDistanceKm: 3,
      minAge: 18,
      maxAge: 45,
      freeNowOnly: false,
    };

    const appliedFilters: DiscoveryFilters = {
      maxDistanceKm: Math.min(3, query.maxDistanceKm ?? saved.maxDistanceKm),
      minAge: query.minAge ?? saved.minAge,
      maxAge: query.maxAge ?? saved.maxAge,
      freeNowOnly: query.freeNowOnly ?? saved.freeNowOnly,
      ...((query.intentions && query.intentions.length > 0) ||
      (saved.intentions && saved.intentions.length > 0)
        ? {
            intentions:
              query.intentions && query.intentions.length > 0
                ? query.intentions
                : saved.intentions,
          }
        : {}),
    };

    const [swipedIds, matchedIds, blockedIds] = await Promise.all([
      discoverRepository.getSwipedTargetIds(userId),
      matchesRepository.getMatchedUserIds(userId),
      safetyRepository.getAllBlockedPeerIds(userId),
    ]);

    const excludeIds = [...new Set([userId, ...swipedIds, ...matchedIds, ...blockedIds])];
    const candidates = await userRepository.findDiscoverCandidates(excludeIds);

    const nowMs = Date.now();
    const [myLiveLoc, ...candLiveLocs] = await Promise.all([
      radarRepository.findByUserId(userId),
      ...candidates.map((c) => radarRepository.findByUserId(c.id)),
    ]);
    const myValidatedCoords = resolveAuthoritativeCoords(currentUser, myLiveLoc ?? null, { nowMs });
    if (!myValidatedCoords) {
      await discoveryRepository.stopActiveSessions(userId);
      await cache.del(getDiscoveryCacheKey(userId));
      throw new ForbiddenError(
        'Valid location is required to browse discovery.',
        'LOCATION_REQUIRED'
      );
    }

    const scored: Array<{ card: DiscoverCard; score: number; dist: number }> = [];

    for (let i = 0; i < candidates.length; i++) {
      const candidate = candidates[i]!;
      const candLiveLoc = candLiveLocs[i] ?? null;
      const candElig = await evaluateUserEligibility(candidate, { checkVerificationRecords: true });
      if (!candElig.eligible) continue;
      if (
        candidate.settings?.privacy?.incognito ||
        candidate.settings?.privacy?.invisibleMode ||
        candidate.settings?.privacy?.visibility === 'hidden' ||
        candidate.settings?.privacy?.visibility === 'contacts-only'
      ) {
        continue;
      }
      if (currentUser.settings?.verifiedOnly && !candidate.isPhotoVerified) {
        continue;
      }
      if (
        currentUser.gender &&
        currentUser.interestedIn &&
        !isMutualGenderMatch(currentUser, candidate)
      ) {
        continue;
      }
      if (
        currentUser.relationshipStructure &&
        !isMutualRelationshipPreferenceMatch(currentUser, candidate)
      ) {
        continue;
      }
      if (
        !matchesOptionalIntentionsFilter(
          candidate.intentions,
          appliedFilters.intentions
        )
      ) {
        continue;
      }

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

      const theirValidatedCoords = resolveAuthoritativeCoords(candidate, candLiveLoc, { nowMs });
      if (!theirValidatedCoords) {
        continue;
      }
      const distMeters = haversineMetersExact(
        myValidatedCoords.lat,
        myValidatedCoords.lng,
        theirValidatedCoords.lat,
        theirValidatedCoords.lng
      );
      if (distMeters > Math.min(MAX_DISCOVERY_METERS, appliedFilters.maxDistanceKm * 1000)) {
        continue;
      }
      const distanceKm = distMeters / 1000;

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
    const normalized: DiscoveryFilters = {
      maxDistanceKm: Math.min(3, Math.max(1, filters.maxDistanceKm)),
      minAge: filters.minAge,
      maxAge: filters.maxAge,
      freeNowOnly: filters.freeNowOnly,
      ...(filters.intentions && filters.intentions.length > 0
        ? { intentions: [...filters.intentions] }
        : {}),
    };
    const updated = await userRepository.updateById(userId, {
      discoveryFilters: normalized,
    });
    if (!updated) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }
    await cache.del(getProfileCacheKey(userId));
    return normalized;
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
    interest?: InterestRecord;
    sharedInterests?: string[];
  }> {
    if (input.targetUserId === userId) {
      throw new BadRequestError('Cannot swipe on yourself', 'INVALID_SWIPE');
    }

    const [currentUser, targetUser, blockedIds] = await Promise.all([
      userRepository.findById(userId),
      userRepository.findById(input.targetUserId),
      safetyRepository.getAllBlockedPeerIds(userId),
    ]);

    const validCurrentUser = await assertUserDiscoveryEligible(currentUser);
    if (!targetUser) {
      throw new NotFoundError('Target user not found', 'TARGET_NOT_FOUND');
    }
    const targetElig = await evaluateUserEligibility(targetUser, { checkVerificationRecords: true });
    if (!targetElig.eligible) {
      throw new NotFoundError('Target user is not available', 'TARGET_UNAVAILABLE');
    }
    if (blockedIds.includes(input.targetUserId)) {
      throw new ForbiddenError(
        'Cannot swipe on a blocked user',
        'USER_BLOCKED'
      );
    }

    if (input.action === 'LIKE') {
      const [myLiveLoc, theirLiveLoc] = await Promise.all([
        radarRepository.findByUserId(userId),
        radarRepository.findByUserId(input.targetUserId),
      ]);
      const myCoords = resolveAuthoritativeCoords(validCurrentUser, myLiveLoc);
      const theirCoords = resolveAuthoritativeCoords(targetUser, theirLiveLoc);
      if (!myCoords) {
        await discoveryRepository.stopActiveSessions(userId);
        await cache.del(getDiscoveryCacheKey(userId));
        throw new ForbiddenError(
          'Valid location is required to like nearby profiles.',
          'LOCATION_REQUIRED'
        );
      }
      if (!theirCoords) {
        throw new ForbiddenError(
          'Valid location is required to like nearby profiles.',
          'LOCATION_REQUIRED'
        );
      }
      const distMeters = haversineMetersExact(
        myCoords.lat,
        myCoords.lng,
        theirCoords.lat,
        theirCoords.lng
      );
      if (distMeters > MAX_DISCOVERY_METERS) {
        throw new ForbiddenError(
          'New connections must be within 3 km',
          'OUT_OF_DISCOVERY_RADIUS'
        );
      }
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

    const now = new Date();
    const incomingInterest = await interestsRepository.findActivePending(
      input.targetUserId,
      userId,
      now
    );

    if (input.action !== 'LIKE') {
      if (incomingInterest) {
        await interestsService.respondToInterest(incomingInterest.id, userId, {
          action: 'SKIP',
        });
      }
      await discoverRepository.createSwipe({
        swiperId: userId,
        targetUserId: input.targetUserId,
        action: input.action,
      });
      return { matched: false };
    }

    if (incomingInterest) {
      const accepted = await interestsService.respondToInterest(
        incomingInterest.id,
        userId,
        { action: 'ACCEPT' }
      );
      await discoverRepository.createSwipe({
        swiperId: userId,
        targetUserId: input.targetUserId,
        action: input.action,
      });
      return {
        matched: true,
        ...(accepted.match ? { match: accepted.match } : {}),
        ...(accepted.interest ? { interest: accepted.interest } : {}),
        ...(accepted.sharedInterests ? { sharedInterests: accepted.sharedInterests } : {}),
      };
    }

    await discoverRepository.createSwipe({
      swiperId: userId,
      targetUserId: input.targetUserId,
      action: input.action,
    });

    const expiresAt = new Date(now.getTime() + 15 * 60 * 1000);
    const resolved = await interestsRepository.createOrResolvePendingInterest({
      fromUserId: userId,
      toUserId: input.targetUserId,
      expiresAt,
      now,
    });

    if (resolved.kind === 'REVERSE_PENDING') {
      const accepted = await interestsService.respondToInterest(
        resolved.interest.id,
        userId,
        { action: 'ACCEPT' }
      );
      return {
        matched: true,
        ...(accepted.match ? { match: accepted.match } : {}),
        ...(accepted.interest ? { interest: accepted.interest } : {}),
        ...(accepted.sharedInterests ? { sharedInterests: accepted.sharedInterests } : {}),
      };
    }

    if (resolved.kind === 'CREATED') {
      emitToUser(input.targetUserId, 'interest_received', {
        interestId: resolved.interest.id,
        fromUserId: userId,
        fromName: validCurrentUser.displayName ?? 'Someone nearby',
        expiresAt: expiresAt.toISOString(),
      });
    }

    return { matched: false, interest: resolved.interest };
  },
};
