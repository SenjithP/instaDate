import { randomInt } from 'node:crypto';
import { cache } from '../../config/cache.js';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../utils/errors.js';
import { discoveryRepository } from '../discovery/discovery.repository.js';
import { getDiscoveryCacheKey } from '../discovery/discovery.service.js';
import { interestsRepository } from '../interests/interests.repository.js';
import { matchesRepository } from '../matches/matches.repository.js';
import { computeAge } from '../profile/profile.service.js';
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
  type GenderOption,
  type InterestedInOption,
  type UserRecord,
} from '../users/user.repository.js';
import {
  LIVE_LOCATION_FRESHNESS_MS,
  MAX_DISCOVERY_METERS,
  MAX_GPS_ACCURACY_METERS,
  haversineMetersExact,
  isAcceptableAccuracy,
  isFreshTimestamp,
  isValidLatLng,
  resolveAuthoritativeCoords,
} from './locationValidation.js';
import { radarRepository } from './radar.repository.js';

const LOCATION_FRESHNESS_MS = LIVE_LOCATION_FRESHNESS_MS;

const BASE32 = '0123456789bcdefghjkmnpqrstuvwxyz';

export function encodeGeohash(lat: number, lng: number, precision = 7): string {
  let idx = 0;
  let bit = 0;
  let evenBit = true;
  let geohash = '';
  let latMin = -90;
  let latMax = 90;
  let lngMin = -180;
  let lngMax = 180;

  while (geohash.length < precision) {
    if (evenBit) {
      const mid = (lngMin + lngMax) / 2;
      if (lng >= mid) {
        idx = idx * 2 + 1;
        lngMin = mid;
      } else {
        idx = idx * 2;
        lngMax = mid;
      }
    } else {
      const mid = (latMin + latMax) / 2;
      if (lat >= mid) {
        idx = idx * 2 + 1;
        latMin = mid;
      } else {
        idx = idx * 2;
        latMax = mid;
      }
    }
    evenBit = !evenBit;
    if (++bit === 5) {
      geohash += BASE32[idx] ?? '0';
      bit = 0;
      idx = 0;
    }
  }
  return geohash;
}

/**
 * Anti-trilateration fuzzing: offsets coordinates by a random 25-40m vector.
 */
export function fuzzCoordinates(
  lat: number,
  lng: number
): { fuzzedLat: number; fuzzedLng: number } {
  const distanceMeters = randomInt(25, 41);
  const angleRad = (randomInt(0, 360) * Math.PI) / 180;
  const dLat = (distanceMeters * Math.cos(angleRad)) / 111_320;
  const dLng =
    (distanceMeters * Math.sin(angleRad)) /
    (111_320 * Math.max(0.1, Math.cos((lat * Math.PI) / 180)));

  return {
    fuzzedLat: Number((lat + dLat).toFixed(6)),
    fuzzedLng: Number((lng + dLng).toFixed(6)),
  };
}

export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const R = 6_371_000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function calculateBearingDeg(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const toDeg = (r: number) => (r * 180) / Math.PI;
  const dLng = toRad(lng2 - lng1);
  const y = Math.sin(dLng) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(dLng);
  return Math.round((toDeg(Math.atan2(y, x)) + 360) % 360);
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

function countSharedTopics(a: UserRecord, b: UserRecord): number {
  const topicsA = new Set(a.prompts?.lets_chat_about?.topics ?? []);
  const topicsB = b.prompts?.lets_chat_about?.topics ?? [];
  let count = 0;
  for (const t of topicsB) {
    if (topicsA.has(t)) count += 1;
  }
  return count;
}

export interface NearbyRadarUser {
  userId: string;
  name: string;
  age: number | null;
  gender?: string;
  primaryPhoto: string | null;
  media: NonNullable<UserRecord['media']>;
  isPhotoVerified: boolean;
  vibe: string;
  availabilityWindow: AvailabilityWindowOption;
  intentions: R1IntentionOption[];
  relationshipStructure?: RelationshipStructureOption;
  distanceBand: string | null;
  lastActiveAt: string | null;
  approximateAngleDeg: number;
  sharedTopicsCount: number;
  about_me: NonNullable<UserRecord['prompts']>['about_me'] | null;
  date_vibes: NonNullable<UserRecord['prompts']>['date_vibes'] | null;
  lets_chat_about: NonNullable<UserRecord['prompts']>['lets_chat_about'] | null;
}

export const radarService = {
  async updateLocation(
    userId: string,
    input: {
      latitude: number;
      longitude: number;
      accuracyMeters: number;
      capturedAt: string;
    }
  ) {
    const stopActiveIfInvalid = async () => {
      await discoveryRepository.stopActiveSessions(userId);
      await cache.del(getDiscoveryCacheKey(userId));
    };

    if (!isValidLatLng(input.latitude, input.longitude)) {
      await stopActiveIfInvalid();
      throw new BadRequestError('Valid latitude and longitude are required', 'INVALID_COORDINATES');
    }
    const user = await userRepository.findById(userId);
    if (user?.permissions?.location === false) {
      await stopActiveIfInvalid();
      throw new ForbiddenError(
        'Location permission is disabled.',
        'LOCATION_REQUIRED'
      );
    }
    // TASK 1: accuracyMeters is mandatory - reject if missing or invalid
    if (!isAcceptableAccuracy(input.accuracyMeters)) {
      await stopActiveIfInvalid();
      throw new BadRequestError(
        `GPS accuracy must be ${MAX_GPS_ACCURACY_METERS} metres or less and is required.`,
        'INACCURATE_LOCATION'
      );
    }
    // TASK 1: capturedAt is mandatory - reject if missing or stale
    const capturedAt = new Date(input.capturedAt);
    if (!isFreshTimestamp(capturedAt, LIVE_LOCATION_FRESHNESS_MS)) {
      await stopActiveIfInvalid();
      throw new BadRequestError(
        'Your GPS fix is older than 3 minutes. Please refresh your location.',
        'STALE_LOCATION'
      );
    }
    const { fuzzedLat, fuzzedLng } = fuzzCoordinates(
      input.latitude,
      input.longitude
    );
    const geohash = encodeGeohash(fuzzedLat, fuzzedLng, 7);
    const updatedAt = new Date();

    await radarRepository.upsertLocation({
      userId,
      fuzzedLat,
      fuzzedLng,
      exactLat: input.latitude,
      exactLng: input.longitude,
      accuracyMeters: input.accuracyMeters,
      capturedAt,
      geohash,
      updatedAt,
    });

    return {
      updated: true,
      geohash,
      updatedAt: updatedAt.toISOString(),
    };
  },

  async getNearbyUsers(
    userId: string,
    options?: {
      intentions?: string[];
      maxDistanceKm?: number;
      minAge?: number;
      maxAge?: number;
      freeNowOnly?: boolean;
    }
  ): Promise<{
    nearby: NearbyRadarUser[];
    recentAreaCount: number;
  }> {
    const mySession = await discoveryRepository.findActiveByUserId(userId);

    const startOfDay = new Date();
    startOfDay.setUTCHours(0, 0, 0, 0);
    const recentAreaCount =
      await discoveryRepository.countRecentAreaSessions(startOfDay);

    const [
      myLoc,
      activeSessions,
      blockedIds,
      currentUser,
      sentInterestTargetIds,
      matchedUserIds,
    ] = await Promise.all([
      radarRepository.findByUserId(userId),
      discoveryRepository.listAllActiveSessions(),
      safetyRepository.getAllBlockedPeerIds(userId),
      userRepository.findById(userId),
      interestsRepository.getExcludedTargetIdsForSender(userId),
      matchesRepository.getMatchedUserIds(userId),
    ]);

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
    const validCurrentUser = currentUser;
    const savedFilters = validCurrentUser.discoveryFilters;
    const effectiveMaxDistanceKm = Math.min(
      3,
      Math.max(
        0.1,
        options?.maxDistanceKm ?? savedFilters?.maxDistanceKm ?? 3
      )
    );
    const effectiveMaxMeters = Math.min(
      MAX_DISCOVERY_METERS,
      effectiveMaxDistanceKm * 1000
    );
    const effectiveMinAge = Math.max(
      18,
      options?.minAge ?? savedFilters?.minAge ?? 18
    );
    const effectiveMaxAge = Math.max(
      effectiveMinAge,
      options?.maxAge ?? savedFilters?.maxAge ?? 99
    );
    const effectiveFreeNowOnly =
      options?.freeNowOnly ?? savedFilters?.freeNowOnly ?? false;
    const effectiveIntentions =
      options?.intentions && options.intentions.length > 0
        ? options.intentions
        : savedFilters?.intentions && savedFilters.intentions.length > 0
          ? savedFilters.intentions
          : validCurrentUser.intentions;

    const nowMs = Date.now();
    const myCoords = resolveAuthoritativeCoords(validCurrentUser, myLoc, {
      requireLive: true,
      nowMs,
    });
    if (!myCoords || !myLoc) {
      await discoveryRepository.stopActiveSessions(userId);
      await cache.del(getDiscoveryCacheKey(userId));
      throw new ForbiddenError(
        'A valid, fresh live location is required to view nearby users.',
        'LOCATION_REQUIRED'
      );
    }

    const excludedIds = new Set([
      userId,
      ...(mySession?.skippedUserIds ?? []),
      ...blockedIds,
      ...sentInterestTargetIds,
      ...matchedUserIds,
    ]);

    const candidateSessions = activeSessions.filter(
      (s) => !excludedIds.has(s.userId)
    );
    if (candidateSessions.length === 0) {
      return { nearby: [], recentAreaCount };
    }

    const candidateIds = candidateSessions.map((s) => s.userId);
    const minUpdatedAt = new Date(Date.now() - LOCATION_FRESHNESS_MS);

    const [freshLocations, candidateUsers] = await Promise.all([
      radarRepository.findFreshLocations(candidateIds, minUpdatedAt),
      userRepository.findByIds(candidateIds),
    ]);

    const locMap = new Map(freshLocations.map((l) => [l.userId, l]));
    const userMap = new Map(candidateUsers.map((u) => [u.id, u]));
    const sessionMap = new Map(candidateSessions.map((s) => [s.userId, s]));

    const nearby: NearbyRadarUser[] = [];

    for (const cid of candidateIds) {
      const candidate = userMap.get(cid);
      const loc = locMap.get(cid);
      const cSession = sessionMap.get(cid);

      if (!candidate || !loc || !cSession) continue;
      const candEligibility = await evaluateUserEligibility(candidate, { checkVerificationRecords: true });
      if (!candEligibility.eligible) {
        continue;
      }
      if (
        candidate.settings?.privacy?.incognito ||
        candidate.settings?.privacy?.invisibleMode ||
        candidate.settings?.privacy?.visibility === 'hidden' ||
        candidate.settings?.privacy?.visibility === 'contacts-only'
      ) {
        continue;
      }

      if (
        validCurrentUser.gender &&
        validCurrentUser.interestedIn &&
        (!acceptsGender(validCurrentUser.interestedIn, candidate.gender) ||
          !acceptsGender(candidate.interestedIn, validCurrentUser.gender))
      ) {
        continue;
      }

      if (
        validCurrentUser.relationshipStructure &&
        !isMutualRelationshipPreferenceMatch(validCurrentUser, candidate)
      ) {
        continue;
      }

      if (
        !matchesOptionalIntentionsFilter(
          candidate.intentions,
          effectiveIntentions
        )
      ) {
        continue;
      }

      const candidateAge = candidate.dateOfBirth
        ? computeAge(new Date(candidate.dateOfBirth))
        : null;
      if (
        candidateAge !== null &&
        (candidateAge < effectiveMinAge || candidateAge > effectiveMaxAge)
      ) {
        continue;
      }

      if (
        effectiveFreeNowOnly &&
        cSession.availabilityWindow &&
        cSession.availabilityWindow !== 'NOW'
      ) {
        continue;
      }

      if (mySession?.verifiedOnly && !candidate.isPhotoVerified) continue;
      if (cSession.verifiedOnly && !validCurrentUser.isPhotoVerified) continue;
      if (mySession?.womenFirstOnly && candidate.gender !== 'Women') continue;
      if (cSession.womenFirstOnly && validCurrentUser.gender !== 'Women') continue;

      const candCoords = resolveAuthoritativeCoords(candidate, loc, {
        requireLive: true,
        nowMs,
      });
      if (!candCoords) {
        continue;
      }

      const distMeters = haversineMetersExact(
        myCoords.lat,
        myCoords.lng,
        candCoords.lat,
        candCoords.lng
      );

      // Authoritative R1 discovery cap: unrounded distanceMeters <= 3000 and <= selected filter radius
      if (distMeters > MAX_DISCOVERY_METERS || distMeters > effectiveMaxMeters) {
        continue;
      }

      const roundedMeters = Math.round(distMeters / 50) * 50;
      const approximateAngleDeg = calculateBearingDeg(
        myLoc.fuzzedLat,
        myLoc.fuzzedLng,
        loc.fuzzedLat,
        loc.fuzzedLng
      );

      const sortedMedia = [...(candidate.media ?? [])].sort(
        (a, b) => a.slotIndex - b.slotIndex
      );

      nearby.push({
        userId: candidate.id,
        name: candidate.displayName ?? '',
        age: candidate.settings?.privacy?.hideAge
          ? null
          : candidate.dateOfBirth
            ? computeAge(new Date(candidate.dateOfBirth))
            : null,
        ...(candidate.showGenderOnProfile && candidate.gender
          ? { gender: candidate.gender }
          : {}),
        primaryPhoto: sortedMedia[0]?.url ?? null,
        media: sortedMedia,
        isPhotoVerified: Boolean(candidate.isPhotoVerified),
        vibe: cSession.vibe,
        availabilityWindow: cSession.availabilityWindow,
        intentions: [...(candidate.intentions ?? [])],
        ...(candidate.relationshipStructure
          ? { relationshipStructure: candidate.relationshipStructure }
          : {}),
        distanceBand:
          candidate.settings?.privacy?.hideDistance
            ? null
            : `~${roundedMeters} m`,
        lastActiveAt:
          candidate.settings?.privacy?.showLastActive === true &&
          !candidate.settings?.privacy?.incognito &&
          !candidate.settings?.privacy?.invisibleMode &&
          candidate.lastLoginAt
            ? new Date(candidate.lastLoginAt).toISOString()
            : null,
        approximateAngleDeg,
        sharedTopicsCount: countSharedTopics(validCurrentUser, candidate),
        about_me: candidate.prompts?.about_me ?? null,
        date_vibes: candidate.prompts?.date_vibes ?? null,
        lets_chat_about: candidate.prompts?.lets_chat_about ?? null,
      });
    }

    return { nearby, recentAreaCount };
  },
};
