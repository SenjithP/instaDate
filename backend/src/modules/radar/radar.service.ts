import { randomInt } from 'node:crypto';
import { ForbiddenError } from '../../utils/errors.js';
import { discoveryRepository } from '../discovery/discovery.repository.js';
import { interestsRepository } from '../interests/interests.repository.js';
import { matchesRepository } from '../matches/matches.repository.js';
import { computeAge } from '../profile/profile.service.js';
import { safetyRepository } from '../safety/safety.repository.js';
import {
  userRepository,
  type GenderOption,
  type InterestedInOption,
  type UserRecord,
} from '../users/user.repository.js';
import { radarRepository } from './radar.repository.js';

const MIN_RADAR_METERS = 0; // Temporarily 0 for local testing; revert to 200 for production
const MAX_RADAR_METERS = 500;
const LOCATION_FRESHNESS_MS = 3 * 60_000; // 3 minutes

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
  distanceBand: string;
  approximateAngleDeg: number;
  sharedTopicsCount: number;
  about_me: NonNullable<UserRecord['prompts']>['about_me'] | null;
  date_vibes: NonNullable<UserRecord['prompts']>['date_vibes'] | null;
  lets_chat_about: NonNullable<UserRecord['prompts']>['lets_chat_about'] | null;
}

export const radarService = {
  async updateLocation(
    userId: string,
    input: { latitude: number; longitude: number }
  ) {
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
      geohash,
      updatedAt,
    });

    return {
      updated: true,
      geohash,
      updatedAt: updatedAt.toISOString(),
    };
  },

  async getNearbyUsers(userId: string): Promise<{
    nearby: NearbyRadarUser[];
    recentAreaCount: number;
  }> {
    const mySession = await discoveryRepository.findActiveByUserId(userId);
    if (!mySession) {
      throw new ForbiddenError(
        'Start a 90-minute Discovery session to view nearby people.',
        'DISCOVERY_NOT_ACTIVE'
      );
    }

    const startOfDay = new Date();
    startOfDay.setUTCHours(0, 0, 0, 0);
    const recentAreaCount =
      await discoveryRepository.countRecentAreaSessions(startOfDay);

    const myLoc = await radarRepository.findByUserId(userId);
    if (!myLoc) {
      return { nearby: [], recentAreaCount };
    }

    const [
      activeSessions,
      blockedIds,
      currentUser,
      sentInterestTargetIds,
      matchedUserIds,
    ] = await Promise.all([
      discoveryRepository.listAllActiveSessions(),
      safetyRepository.getAllBlockedPeerIds(userId),
      userRepository.findById(userId),
      interestsRepository.getExcludedTargetIdsForSender(userId),
      matchesRepository.getMatchedUserIds(userId),
    ]);

    if (!currentUser) {
      return { nearby: [], recentAreaCount };
    }

    const excludedIds = new Set([
      userId,
      ...mySession.skippedUserIds,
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
      if (!candidate.isActive || candidate.isPaused || candidate.deletedAt) {
        continue;
      }
      if (candidate.settings?.privacy?.incognito) continue;

      if (
        !acceptsGender(currentUser.interestedIn, candidate.gender) ||
        !acceptsGender(candidate.interestedIn, currentUser.gender)
      ) {
        continue;
      }

      if (mySession.verifiedOnly && !candidate.isPhotoVerified) continue;
      if (cSession.verifiedOnly && !currentUser.isPhotoVerified) continue;
      if (mySession.womenFirstOnly && candidate.gender !== 'Women') continue;
      if (cSession.womenFirstOnly && currentUser.gender !== 'Women') continue;

      const distMeters = haversineMeters(
        myLoc.fuzzedLat,
        myLoc.fuzzedLng,
        loc.fuzzedLat,
        loc.fuzzedLng
      );

      // Strictly between 200m and 500m
      if (distMeters < MIN_RADAR_METERS || distMeters > MAX_RADAR_METERS) {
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
        distanceBand: `~${roundedMeters} m`,
        approximateAngleDeg,
        sharedTopicsCount: countSharedTopics(currentUser, candidate),
        about_me: candidate.prompts?.about_me ?? null,
        date_vibes: candidate.prompts?.date_vibes ?? null,
        lets_chat_about: candidate.prompts?.lets_chat_about ?? null,
      });
    }

    return { nearby, recentAreaCount };
  },
};
