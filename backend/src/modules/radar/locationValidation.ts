import type { UserRecord } from '../users/user.repository.js';
import type { LiveLocationRecord } from './radar.repository.js';

export const MAX_DISCOVERY_METERS = 3000;
export const LIVE_LOCATION_FRESHNESS_MS = 3 * 60_000; // 3 minutes
export const MAX_GPS_ACCURACY_METERS = 150;

/**
 * Validates GPS accuracy metadata. Per Phase 5, accuracyMeters MUST be provided.
 * Returns false for undefined/null accuracy - rejecting location updates missing metadata.
 */
export function isAcceptableAccuracy(accuracyMeters: unknown): boolean {
  // TASK 1: accuracyMeters is mandatory - reject if undefined or null
  if (accuracyMeters === undefined || accuracyMeters === null) return false;
  return (
    typeof accuracyMeters === 'number' &&
    Number.isFinite(accuracyMeters) &&
    accuracyMeters >= 0 &&
    accuracyMeters <= MAX_GPS_ACCURACY_METERS
  );
}

export interface ValidatedCoords {
  lat: number;
  lng: number;
  source: 'live' | 'profile';
}

export function isValidLatLng(lat: unknown, lng: unknown): lat is number {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

export function isFreshTimestamp(ts: unknown, maxAgeMs: number, nowMs = Date.now()): boolean {
  if (!(ts instanceof Date)) return false;
  const ms = ts.getTime();
  if (!Number.isFinite(ms)) return false;
  const age = nowMs - ms;
  return age >= -60_000 && age <= maxAgeMs;
}

export function resolveAuthoritativeCoords(
  user: UserRecord,
  liveLoc: LiveLocationRecord | null,
  options: { requireLive?: boolean; nowMs?: number } = {}
): ValidatedCoords | null {
  const nowMs = options.nowMs ?? Date.now();

  if (user.permissions?.location === false) {
    return null;
  }

  // If a live location record exists, it is authoritative:
  // if it is stale or invalid, never fall back to profile geoLocation.
  if (liveLoc) {
    if (
      isValidLatLng(liveLoc.exactLat, liveLoc.exactLng) &&
      isFreshTimestamp(liveLoc.updatedAt, LIVE_LOCATION_FRESHNESS_MS, nowMs) &&
      liveLoc.capturedAt !== undefined &&
      isFreshTimestamp(liveLoc.capturedAt, LIVE_LOCATION_FRESHNESS_MS, nowMs) &&
      isAcceptableAccuracy(liveLoc.accuracyMeters)
    ) {
      return { lat: liveLoc.exactLat, lng: liveLoc.exactLng, source: 'live' };
    }
    return null;
  }

  if (options.requireLive) {
    return null;
  }

  // TASK 1: Profile-coordinate fallback is BLOCKED per Phase 5 requirements.
  // When no valid live location exists, we must NOT fall back to profile coordinates.
  // This prevents privacy leaks and ensures only verified live locations are used.
  return null;
}

export function haversineMetersExact(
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
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
