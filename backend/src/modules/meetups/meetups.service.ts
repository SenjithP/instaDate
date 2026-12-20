import { createHash } from 'node:crypto';
import { env } from '../../config/env.js';
import { logger, summarizeErrorForLog } from '../../config/logger.js';
import { emitToMatch, emitToUser } from '../../realtime/socket.js';
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
} from '../../utils/errors.js';
import { dateModeSessionRepository } from '../dates/dateModeSession.repository.js';
import { datePlanRepository, type DatePlanRecord } from '../dates/datePlan.repository.js';
import {
  pendingOperationRepository,
  type PendingOperationRecord,
} from '../dates/pendingOperation.model.js';
import { safetyRepository } from '../safety/safety.repository.js';
import { hasCompletedLegacyContactMigration } from '../safety/safety.service.js';
import { emergencyContactRepository } from '../emergencyContact/emergencyContact.repository.js';
import { matchesRepository } from '../matches/matches.repository.js';
import { ensureActiveMatch } from '../matches/matches.service.js';
import { radarRepository } from '../radar/radar.repository.js';
import { haversineMeters } from '../radar/radar.service.js';
import {
  alertDispatcher,
  isDevLogAlertDispatcher,
} from '../sos/sos.service.js';
import { meetupsRepository, type MeetupRecord } from './meetups.repository.js';
import type {
  CheckinMeetupInput,
  ConfirmMeetupInput,
  EndMeetupInput,
} from './meetups.schemas.js';

const CHECKIN_INTERVAL_MS = 20 * 60 * 1000; // 20 minutes

export interface SuggestedVenue {
  venueId: string;
  name: string;
  category: 'cafe' | 'restaurant' | 'park';
  address: string;
  lat: number;
  lng: number;
  isOpenNow?: boolean;
  distanceFromMidpointMeters: number;
  hours?: string;
  utcOffsetMinutes?: number;
  weekdayText?: string[];
  directionsUrl?: string;
  accessibility?: string;
  provider?: string;
  verifiedStatus?: string;
}

export function buildGoogleDirectionsUrl(
  lat: number,
  lng: number,
  placeId?: string,
  name?: string
): string {
  const base = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${lat},${lng}`)}`;
  if (placeId) {
    return `${base}&destination_place_id=${encodeURIComponent(placeId)}`;
  }
  if (name) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${name} ${lat},${lng}`)}`;
  }
  return base;
}

export function formatOpeningHoursLabel(
  openNow?: boolean,
  weekdayText?: string[],
  now = new Date(),
  offsetMinutes?: number
): string | undefined {
  const statusLabel =
    openNow === true ? 'Open now' : openNow === false ? 'Currently closed' : undefined;
  if (Array.isArray(weekdayText) && weekdayText.length === 7) {
    // Google Places weekday_text is Monday=0 .. Sunday=6
    const jsDay = offsetMinutes === undefined ? now.getDay() : new Date(now.getTime() + offsetMinutes * 60000).getUTCDay();
    const googleIdx = jsDay === 0 ? 6 : jsDay - 1;
    const todaySchedule = weekdayText[googleIdx];
    if (todaySchedule) {
      return statusLabel ? `${statusLabel} · ${todaySchedule}` : todaySchedule;
    }
  }
  return statusLabel;
}

export interface PlacesService {
  findPublicMidpointVenues(
    midLat: number,
    midLng: number,
    category?: 'cafe' | 'restaurant' | 'park'
  ): Promise<SuggestedVenue[]>;
}

class GooglePlacesService implements PlacesService {
  async findPublicMidpointVenues(
    midLat: number,
    midLng: number,
    category: 'cafe' | 'restaurant' | 'park' = 'cafe'
  ): Promise<SuggestedVenue[]> {
    if (!Number.isFinite(midLat) || !Number.isFinite(midLng)) {
      throw new BadRequestError(
        'Valid participant coordinates are required to suggest venues',
        'INVALID_COORDINATES'
      );
    }

    const apiKey = env.GOOGLE_PLACES_API_KEY;
    if (!apiKey) {
      throw new BadRequestError(
        'Live venue suggestions are currently unavailable',
        'VENUES_UNAVAILABLE'
      );
    }

    let res: Response;
    try {
      const placeType = category === 'park' ? 'park' : category === 'restaurant' ? 'restaurant' : 'cafe';
      const url = `https://maps.googleapis.com/maps/api/place/nearbysearch/json?location=${midLat},${midLng}&radius=1200&type=${placeType}&key=${encodeURIComponent(apiKey)}`;
      res = await fetch(url, { signal: AbortSignal.timeout(6000) });
    } catch (err) {
      logger.warn({ ...summarizeErrorForLog(err) }, 'Google Places lookup failed');
      throw new BadRequestError(
        'Live venue suggestions are temporarily unavailable',
        'VENUES_UNAVAILABLE'
      );
    }

    if (!res.ok) {
      throw new BadRequestError(
        'Live venue suggestions are temporarily unavailable',
        'VENUES_UNAVAILABLE'
      );
    }

    const data = (await res.json()) as {
      status?: string;
      results?: Array<{
        place_id?: string;
        name?: string;
        vicinity?: string;
        business_status?: string;
        wheelchair_accessible_entrance?: boolean;
        opening_hours?: { open_now?: boolean; weekday_text?: string[] };
        geometry?: { location?: { lat?: number; lng?: number } };
      }>;
    };

    if (!Array.isArray(data.results)) {
      throw new BadRequestError(
        'Live venue suggestions returned an invalid response',
        'VENUES_UNAVAILABLE'
      );
    }

    const validResults = data.results.filter(
      (r) =>
        typeof r.place_id === 'string' &&
        typeof r.name === 'string' &&
        typeof r.geometry?.location?.lat === 'number' &&
        Number.isFinite(r.geometry.location.lat) &&
        typeof r.geometry?.location?.lng === 'number' &&
        Number.isFinite(r.geometry.location.lng)
    );

    // Nearby Search may omit hours and accessibility. Discard unverified
    // candidates independently so a bad listing cannot hide other venues.
    const results = await Promise.allSettled(validResults.slice(0, 5).map(async (r): Promise<SuggestedVenue> => {
      const v = await validateGooglePlaceId(r.place_id!);
      const lat = v.lat!;
      const lng = v.lng!;
      return {
        venueId: v.placeId, name: v.name, category: v.category ?? category,
        address: v.address ?? r.vicinity ?? 'Address unavailable',
        lat, lng,
        ...(v.openNow !== undefined ? { isOpenNow: v.openNow } : {}),
        ...(v.weekdayText ? { weekdayText: v.weekdayText } : {}),
        ...(v.utcOffsetMinutes !== undefined ? { utcOffsetMinutes: v.utcOffsetMinutes } : {}),
        ...(v.hours ? { hours: v.hours } : {}),
        directionsUrl: buildGoogleDirectionsUrl(lat, lng, v.placeId, v.name),
        ...(v.accessibility ? { accessibility: v.accessibility } : {}),
        provider: 'google_places',
        ...(v.businessStatus ? { verifiedStatus: v.businessStatus } : {}),
        distanceFromMidpointMeters: Math.round(haversineMeters(midLat, midLng, lat, lng)),
      };
    }));
    return results.flatMap(result => result.status === 'fulfilled' ? [result.value] : []);
  }
}

export let placesService: PlacesService = new GooglePlacesService();

let placeValidatorOverride: ((placeId: string) => Promise<VerifiedPlace>) | null = null;

export function setPlacesServiceForTests(svc: PlacesService): void {
  placesService = svc;
}

export function resetPlacesServiceForTests(): void {
  placesService = new GooglePlacesService();
}

export function setPlaceValidatorForTests(
  fn: ((placeId: string) => Promise<VerifiedPlace>) | null
): void {
  placeValidatorOverride = fn;
}

export function resetPlaceValidatorForTests(): void {
  placeValidatorOverride = null;
}

export interface VerifiedPlace {
  placeId: string;
  name: string;
  address?: string | undefined;
  category?: 'cafe' | 'restaurant' | 'park' | undefined;
  types?: string[] | undefined;
  lat: number;
  lng: number;
  provider: 'google_places';
  businessStatus?: string | undefined;
  openNow?: boolean | undefined;
  hours?: string | undefined;
  utcOffsetMinutes?: number | undefined;
  weekdayText?: string[] | undefined;
  directionsUrl?: string | undefined;
  accessibility?: string | undefined;
}

const PUBLIC_PARK_TYPES = new Set([
  'park',
  'campground',
  'natural_feature',
  'botanical_garden',
  'plaza',
  'zoo',
]);

const PUBLIC_CAFE_TYPES = new Set([
  'cafe',
  'coffee_shop',
  'bakery',
  'tea_house',
]);

const PUBLIC_RESTAURANT_TYPES = new Set([
  'restaurant',
  'bistro',
  'meal_takeaway',
  'bar',
  'ice_cream_shop',
  'dessert_shop',
]);

const PRIVATE_OR_NON_VENUE_TYPES = new Set([
  'street_address',
  'premise',
  'subpremise',
  'route',
  'intersection',
  'political',
  'country',
  'administrative_area_level_1',
  'administrative_area_level_2',
  'locality',
  'sublocality',
  'postal_code',
  'neighborhood',
  'residential',
]);

export function mapGooglePlaceTypesToCategory(
  types?: string[]
): 'cafe' | 'restaurant' | 'park' | null {
  const normalized = (types ?? []).map((t) => t.toLowerCase().trim()).filter(Boolean);
  if (normalized.length === 0) return null;

  // Reject if all types are address/residential/political or no supported public venue type exists
  if (normalized.some((t) => PUBLIC_PARK_TYPES.has(t))) {
    return 'park';
  }
  if (normalized.some((t) => PUBLIC_CAFE_TYPES.has(t))) {
    return 'cafe';
  }
  if (normalized.some((t) => PUBLIC_RESTAURANT_TYPES.has(t))) {
    return 'restaurant';
  }
  if (normalized.some((t) => PRIVATE_OR_NON_VENUE_TYPES.has(t))) {
    return null;
  }
  return null;
}

export async function validateGooglePlaceId(placeId: string): Promise<VerifiedPlace> {
  if (!placeId || typeof placeId !== 'string') {
    throw new BadRequestError('Invalid Google Place ID', 'INVALID_PLACE_ID');
  }
  if (placeValidatorOverride) {
    const overridden = await placeValidatorOverride(placeId);
    if (overridden.businessStatus === 'CLOSED_PERMANENTLY') {
      throw new BadRequestError(
        'This venue is permanently closed. Please select an open public venue.',
        'UNVERIFIED_VENUE'
      );
    }
    if (!overridden.category && overridden.types) {
      const derived = mapGooglePlaceTypesToCategory(overridden.types);
      if (!derived) {
        throw new BadRequestError(
          'Only verified public meeting venues (cafés, restaurants, parks) are supported. Private or residential addresses are not allowed.',
          'UNVERIFIED_VENUE'
        );
      }
      return { ...overridden, category: derived };
    }
    return overridden;
  }

  const apiKey = env.GOOGLE_PLACES_API_KEY;
  if (!apiKey) {
    throw new BadRequestError('Venue validation is currently unavailable', 'VENUES_UNAVAILABLE');
  }

  let res: Response;
  try {
    const url = `https://maps.googleapis.com/maps/api/place/details/json?place_id=${encodeURIComponent(placeId)}&key=${encodeURIComponent(apiKey)}&fields=name,formatted_address,types,geometry/location,business_status,utc_offset,opening_hours,wheelchair_accessible_entrance`;
    res = await fetch(url, { signal: AbortSignal.timeout(6000) });
  } catch (err) {
    logger.warn({ ...summarizeErrorForLog(err) }, 'Google Places validation failed');
    throw new BadRequestError('Venue validation failed. Please try again.', 'VENUE_VALIDATION_FAILED');
  }

  if (!res.ok) {
    throw new BadRequestError('Venue validation failed. Please try again.', 'VENUE_VALIDATION_FAILED');
  }

  const data = (await res.json()) as {
    status?: string;
    result?: {
      name?: string;
      formatted_address?: string;
      utc_offset?: number;
      types?: string[];
      business_status?: string;
      opening_hours?: { open_now?: boolean; weekday_text?: string[] };
      geometry?: { location?: { lat?: number; lng?: number } };
      wheelchair_accessible_entrance?: boolean;
    };
  };

  if (data.status !== 'OK' || !data.result) {
    throw new BadRequestError(
      `Venue not found or is not publicly accessible. Status: ${data.status || 'UNKNOWN'}`,
      'PLACE_NOT_FOUND'
    );
  }

  const result = data.result;
  if (result.business_status === 'CLOSED_PERMANENTLY') {
    throw new BadRequestError(
      'This venue is permanently closed. Please select an open public venue.',
      'UNVERIFIED_VENUE'
    );
  }

  const category = mapGooglePlaceTypesToCategory(result.types);
  if (!category) {
    throw new BadRequestError(
      'Only verified public meeting venues (cafés, restaurants, parks) are supported. Private or residential addresses are not allowed.',
      'UNVERIFIED_VENUE'
    );
  }

  const lat = result.geometry?.location?.lat;
  const lng = result.geometry?.location?.lng;

  if (typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    throw new BadRequestError('Venue location data is invalid', 'INVALID_PLACE_DATA');
  }

  const accessibility = result.wheelchair_accessible_entrance === true
    ? 'Wheelchair-accessible entrance'
    : result.wheelchair_accessible_entrance === false
      ? 'Not wheelchair accessible'
      : undefined;

  const openNow = typeof result.opening_hours?.open_now === 'boolean'
    ? result.opening_hours.open_now
    : undefined;
  const weekdayText = Array.isArray(result.opening_hours?.weekday_text)
    ? result.opening_hours.weekday_text
    : undefined;

  return {
    placeId,
    name: result.name || 'Venue name unavailable',
    address: result.formatted_address,
    category,
    types: result.types,
    lat,
    lng,
    provider: 'google_places',
    businessStatus: result.business_status,
    openNow,
    utcOffsetMinutes: result.utc_offset,
    hours: formatOpeningHoursLabel(openNow, result.utc_offset === undefined ? undefined : weekdayText, new Date(), result.utc_offset),
    weekdayText,
    directionsUrl: buildGoogleDirectionsUrl(lat, lng, placeId, result.name),
    accessibility,
  };
}

function usersMatchExact(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== 2 || b.length !== 2) return false;
  return [...a].sort().join(':') === [...b].sort().join(':');
}

function validateCanonicalPlanRelationship(
  plan: DatePlanRecord,
  meetup: MeetupRecord
): void {
  if (plan.matchId !== meetup.matchId) {
    throw new BadRequestError(
      'Canonical date plan belongs to a different match.',
      'CANONICAL_PLAN_CONFLICT'
    );
  }
  if (!usersMatchExact(plan.users, meetup.users)) {
    throw new BadRequestError(
      'Canonical date plan participants do not match this meetup.',
      'CANONICAL_PLAN_CONFLICT'
    );
  }
  if (
    plan.legacySource === 'meetups' &&
    plan.legacySourceId &&
    plan.legacySourceId !== meetup.id
  ) {
    throw new BadRequestError(
      'Canonical date plan legacy source does not match this meetup.',
      'CANONICAL_PLAN_CONFLICT'
    );
  }
}

function validateCanonicalPlanForActivation(
  plan: DatePlanRecord,
  meetup: MeetupRecord
): void {
  validateCanonicalPlanRelationship(plan, meetup);

  if (plan.status !== 'CONFIRMED') {
    throw new BadRequestError(
      'Canonical date plan is not confirmed and cannot activate Date Mode.',
      'DATE_NOT_CONFIRMED'
    );
  }
  if (plan.version !== meetup.version) {
    throw new BadRequestError(
      'Canonical date plan version does not match the confirmed meetup version.',
      'STALE_APPROVAL'
    );
  }
  for (const participantId of meetup.users) {
    const approval = plan.approvals?.[participantId];
    if (!approval?.approved || approval.version !== plan.version) {
      throw new BadRequestError(
        'Both participants must approve the current date plan version before starting Date Mode.',
        'DATE_NOT_CONFIRMED'
      );
    }
  }
  if (
    plan.venue.externalId !== meetup.venueId ||
    plan.venue.name !== meetup.venueName ||
    (plan.venue.address !== undefined &&
      meetup.venueAddress !== undefined &&
      plan.venue.address !== meetup.venueAddress) ||
    (plan.venue.lat !== undefined && plan.venue.lat !== meetup.lat) ||
    (plan.venue.lng !== undefined && plan.venue.lng !== meetup.lng)
  ) {
    throw new BadRequestError(
      'Meetup details do not match the approved canonical date plan.',
      'CANONICAL_PLAN_CONFLICT'
    );
  }
}

function serializeMeetupForParticipant(
  meetup: MeetupRecord,
  viewerUserId: string
) {
  const ownCheckIn = meetup.participantCheckIns?.[viewerUserId] ?? null;
  const participantCheckIns = ownCheckIn ? { [viewerUserId]: ownCheckIn } : {};
  const myCheckinHistory = (meetup.checkinHistory ?? []).filter(
    (entry) => entry.userId === viewerUserId
  );
  const effectiveNextCheckinAt = ownCheckIn?.nextDueAt ?? ownCheckIn?.dueAt ?? meetup.nextCheckinAt;
  const effectiveCycle = ownCheckIn?.cycleNumber ?? meetup.checkinCycleNumber ?? 1;

  // Explicit whitelist serialization: NEVER spread raw meetup document or expose partner private safety/end-date fields
  // (feltSafe, wouldMeetAgain, reachedHomeSafely, lastCheckinAt, lastCheckinStatus, partner check-ins/history).
  return {
    id: meetup.id,
    matchId: meetup.matchId,
    users: meetup.users,
    status: meetup.status,
    version: meetup.version,
    ...(meetup.datePlanId ? { datePlanId: meetup.datePlanId } : {}),
    ...(meetup.dateModeSessionId ? { dateModeSessionId: meetup.dateModeSessionId } : {}),
    venueId: meetup.venueId,
    venueName: meetup.venueName,
    ...(meetup.venueAddress ? { venueAddress: meetup.venueAddress } : {}),
    lat: meetup.lat,
    lng: meetup.lng,
    confirmations: meetup.confirmations,
    ...(meetup.activatedAt ? { activatedAt: meetup.activatedAt, startedAt: meetup.activatedAt } : {}),
    ...(effectiveNextCheckinAt ? { nextCheckinAt: effectiveNextCheckinAt } : {}),
    ...(meetup.endedAt ? { endedAt: meetup.endedAt } : {}),
    createdAt: meetup.createdAt,
    updatedAt: meetup.updatedAt,
    checkinCycleNumber: effectiveCycle,
    myCheckIn: ownCheckIn,
    participantCheckIns,
    myCheckinHistory,
  };
}

function buildMeetupMaterialKey(params: {
  matchId: string;
  actorId: string;
  expectedVersion: number;
  venueId: string;
  venueName: string;
  venueAddress?: string;
  lat: number;
  lng: number;
}): string {
  const canonical = JSON.stringify({
    matchId: params.matchId,
    actorId: params.actorId,
    expectedVersion: params.expectedVersion,
    venueId: params.venueId,
    venueName: params.venueName,
    venueAddress: params.venueAddress ?? '',
    lat: params.lat,
    lng: params.lng,
  });
  return `meetup_confirm:${createHash('sha256').update(canonical).digest('hex')}`;
}

function meetupMaterialFieldsMatch(
  op: Pick<PendingOperationRecord, 'venueId' | 'venueName' | 'venueAddress' | 'lat' | 'lng'>,
  target: { venueId: string; venueName: string; venueAddress?: string | undefined; lat: number; lng: number }
): boolean {
  return (
    op.venueId !== undefined &&
    op.venueId === target.venueId &&
    op.venueName === target.venueName &&
    (op.venueAddress ?? '') === (target.venueAddress ?? '') &&
    op.lat === target.lat &&
    op.lng === target.lng
  );
}

export async function reconcilePendingMeetupOperation(
  op: PendingOperationRecord
): Promise<'RECONCILED_FORWARD' | 'RECONCILED_NONE' | 'STILL_UNKNOWN'> {
  let match;
  let meetup: MeetupRecord | null;
  let blockedPeers: string[];
  try {
    [match, meetup] = await Promise.all([
      matchesRepository.findById(op.matchId),
      op.expectedVersion === 0
        ? meetupsRepository.findActiveByMatchId(op.matchId)
        : meetupsRepository.findById(op.entityId),
    ]);
    if (!match || !meetup) {
      await pendingOperationRepository.markReconciled(op.operationKey);
      return 'RECONCILED_NONE';
    }
    blockedPeers = await safetyRepository.getAllBlockedPeerIds(match.users[0]);
  } catch {
    return 'STILL_UNKNOWN';
  }

  // SAFETY PRECEDENCE: never reactivate UNMATCHED/EXPIRED or blocked matches
  if (
    match.status === 'UNMATCHED' ||
    match.status === 'EXPIRED' ||
    !match.users.includes(op.actorId) ||
    blockedPeers.includes(match.users[1])
  ) {
    await pendingOperationRepository.markReconciled(op.operationKey);
    return 'RECONCILED_NONE';
  }

  const venueMatches =
    meetupMaterialFieldsMatch(op, meetup) &&
    meetup.confirmations?.[op.actorId] === op.venueId;

  // Never overwrite a newer legitimate version
  if (meetup.version > op.targetVersion) {
    await pendingOperationRepository.markReconciled(op.operationKey);
    return 'RECONCILED_NONE';
  }

  if (meetup.version === op.targetVersion && venueMatches) {
    let plan = op.planId
      ? await datePlanRepository.findById(op.planId)
      : await datePlanRepository.findByLegacySource('meetups', meetup.id);
    if (!plan && op.expectedVersion === 0) {
      plan = await datePlanRepository.createPlan({
        matchId: op.matchId,
        users: match.users,
        proposerId: op.actorId,
        scheduledFor: new Date(),
        activity: 'Meetup',
        venue: {
          provider: 'google_places',
          externalId: meetup.venueId,
          name: meetup.venueName,
          ...(meetup.venueAddress ? { address: meetup.venueAddress } : {}),
          lat: meetup.lat,
          lng: meetup.lng,
        },
        legacySource: 'meetups',
        legacySourceId: meetup.id,
      });
    }
    if (plan) {
      validateCanonicalPlanRelationship(plan, meetup);
      if (plan.version <= meetup.version) {
        const nextApprovals =
          meetup.status === 'CONFIRMED'
            ? {
                ...plan.approvals,
                [op.actorId]: {
                  approved: true,
                  version: meetup.version,
                  approvedAt: new Date(),
                },
              }
            : meetup.version > plan.version
              ? {
                  [op.actorId]: {
                    approved: true,
                    version: meetup.version,
                    approvedAt: new Date(),
                  },
                }
              : {
                  ...plan.approvals,
                  [op.actorId]: {
                    approved: true,
                    version: meetup.version,
                    approvedAt: new Date(),
                  },
                };
        await datePlanRepository.updatePlan(plan.id, {
          status: meetup.status === 'CONFIRMED' ? 'CONFIRMED' : 'PROPOSED',
          version: meetup.version,
          venue: {
            provider: 'google_places',
            externalId: meetup.venueId,
            name: meetup.venueName,
            ...(meetup.venueAddress ? { address: meetup.venueAddress } : {}),
            lat: meetup.lat,
            lng: meetup.lng,
          },
          approvals: nextApprovals,
        });
      }
      if (meetup.datePlanId !== plan.id) {
        await meetupsRepository.linkCanonicalIds(meetup.id, { datePlanId: plan.id });
      }
    }
    if (meetup.status === 'CONFIRMED') {
      await matchesRepository.updateStatusIfActive(match.id, 'CONFIRMED', {
        confirmedAt: new Date(),
      });
    }
    await pendingOperationRepository.markReconciled(op.operationKey);
    return 'RECONCILED_FORWARD';
  }

  await pendingOperationRepository.markReconciled(op.operationKey);
  return 'RECONCILED_NONE';
}

export const meetupsService = {
  async suggest(userId: string, matchId: string) {
    const match = await ensureActiveMatch(matchId, userId);
    const peerId = match.users[0] === userId ? match.users[1] : match.users[0];

    const [locA, locB] = await Promise.all([
      radarRepository.findByUserId(userId),
      radarRepository.findByUserId(peerId),
    ]);

    let midLat: number;
    let midLng: number;
    if (locA && locB) {
      midLat = (locA.fuzzedLat + locB.fuzzedLat) / 2;
      midLng = (locA.fuzzedLng + locB.fuzzedLng) / 2;
    } else if (locA) {
      midLat = locA.fuzzedLat;
      midLng = locA.fuzzedLng;
    } else if (locB) {
      midLat = locB.fuzzedLat;
      midLng = locB.fuzzedLng;
    } else {
      throw new BadRequestError(
        'At least one participant location is required to suggest midpoint venues',
        'LOCATION_REQUIRED'
      );
    }

    const venues = await placesService.findPublicMidpointVenues(midLat, midLng);
    return {
      matchId,
      midpoint: {
        lat: Number(midLat.toFixed(6)),
        lng: Number(midLng.toFixed(6)),
      },
      venues,
    };
  },

  async confirm(userId: string, input: ConfirmMeetupInput & { version?: number }) {
    const match = await ensureActiveMatch(input.matchId, userId);

    // Reconcile any interrupted durable meetup operation for this match first
    const pendingOp = await pendingOperationRepository.findPendingByMatch(
      'MEETUP_CONFIRM',
      input.matchId
    );
    if (pendingOp) {
      const outcome = await reconcilePendingMeetupOperation(pendingOp);
      const isInitialRetry =
        pendingOp.expectedVersion === 0 && input.version === undefined;
      const isVersionedRetry =
        pendingOp.expectedVersion > 0 &&
        pendingOp.expectedVersion === input.version;
      const isSameRetry =
        pendingOp.actorId === userId &&
        (isInitialRetry || isVersionedRetry) &&
        meetupMaterialFieldsMatch(pendingOp, input);
      if (outcome === 'RECONCILED_FORWARD' && isSameRetry) {
        const reconciledMeetup =
          pendingOp.expectedVersion === 0
            ? await meetupsRepository.findActiveByMatchId(input.matchId)
            : await meetupsRepository.findById(pendingOp.entityId);
        if (reconciledMeetup) {
          return serializeMeetupForParticipant(reconciledMeetup, userId);
        }
      }
    }

    const existingBefore = await meetupsRepository.findActiveByMatchId(input.matchId);
    let existingPlan: DatePlanRecord | null = null;
    let meetupOpKey: string | null = null;
    if (existingBefore) {
      if (input.version === undefined) {
        throw new BadRequestError(
          'Proposal version is required when responding to or updating an existing plan.',
          'VERSION_REQUIRED'
        );
      }
      if (existingBefore.version !== input.version) {
        throw new BadRequestError(
          'Date plan has been updated; review the latest version before approving.',
          'STALE_APPROVAL'
        );
      }
      if (
        existingBefore.status !== 'PENDING_CONFIRMATION' &&
        existingBefore.status !== 'CONFIRMED'
      ) {
        throw new BadRequestError(
          'Meetup is not in a confirmable state.',
          'MEETUP_NOT_CONFIRMABLE'
        );
      }

      // Resolve and validate canonical DatePlan BEFORE any persistent mutation
      existingPlan = existingBefore.datePlanId
        ? await datePlanRepository.findById(existingBefore.datePlanId)
        : await datePlanRepository.findByLegacySource('meetups', existingBefore.id);
      if (existingBefore.datePlanId && !existingPlan) {
        throw new BadRequestError(
          'Linked canonical date plan is missing; cannot confirm against a dangling reference.',
          'CANONICAL_PLAN_MISSING'
        );
      }
      if (existingPlan) {
        validateCanonicalPlanRelationship(existingPlan, existingBefore);
      }

      const materiallyChanged =
        existingBefore.venueId !== input.venueId ||
        existingBefore.venueName !== input.venueName ||
        (existingBefore.venueAddress ?? '') !== (input.venueAddress ?? '') ||
        existingBefore.lat !== input.lat ||
        existingBefore.lng !== input.lng;
      const targetVersion = materiallyChanged
        ? existingBefore.version + 1
        : existingBefore.version;
      meetupOpKey = buildMeetupMaterialKey({
        matchId: input.matchId,
        actorId: userId,
        expectedVersion: existingBefore.version,
        venueId: input.venueId,
        venueName: input.venueName,
        ...(input.venueAddress !== undefined ? { venueAddress: input.venueAddress } : {}),
        lat: input.lat,
        lng: input.lng,
      });
      await pendingOperationRepository.upsertPending({
        operationKey: meetupOpKey,
        operationType: 'MEETUP_CONFIRM',
        entityId: existingBefore.id,
        matchId: input.matchId,
        ...(existingPlan ? { planId: existingPlan.id } : {}),
        actorId: userId,
        expectedVersion: existingBefore.version,
        targetVersion,
        venueId: input.venueId,
        venueName: input.venueName,
        ...(input.venueAddress !== undefined ? { venueAddress: input.venueAddress } : {}),
        lat: input.lat,
        lng: input.lng,
      });
    } else {
      // Durable operation intent for initial meetup proposal creation (F1)
      meetupOpKey = buildMeetupMaterialKey({
        matchId: input.matchId,
        actorId: userId,
        expectedVersion: 0,
        venueId: input.venueId,
        venueName: input.venueName,
        ...(input.venueAddress !== undefined ? { venueAddress: input.venueAddress } : {}),
        lat: input.lat,
        lng: input.lng,
      });
      await pendingOperationRepository.upsertPending({
        operationKey: meetupOpKey,
        operationType: 'MEETUP_CONFIRM',
        entityId: `initial:${input.matchId}`,
        matchId: input.matchId,
        actorId: userId,
        expectedVersion: 0,
        targetVersion: 1,
        venueId: input.venueId,
        venueName: input.venueName,
        ...(input.venueAddress !== undefined ? { venueAddress: input.venueAddress } : {}),
        lat: input.lat,
        lng: input.lng,
      });
    }

    let meetup: MeetupRecord | null = null;
    try {
      meetup = await meetupsRepository.upsertConfirmation({
        matchId: input.matchId,
        users: match.users,
        userId,
        venueId: input.venueId,
        venueName: input.venueName,
        ...(input.venueAddress ? { venueAddress: input.venueAddress } : {}),
        lat: input.lat,
        lng: input.lng,
        checkinDelayMs: CHECKIN_INTERVAL_MS,
        ...(existingBefore
          ? {
              expectedVersion: existingBefore.version,
              ...(existingBefore.datePlanId
                ? { expectedDatePlanId: existingBefore.datePlanId }
                : {}),
            }
          : {}),
      });
    } catch (upsertErr) {
      // Check authoritative persisted state (distinguish committed vs not-committed vs unknown)
      let persistedMeetup: MeetupRecord | null = null;
      let readFailed = false;
      try {
        persistedMeetup = await meetupsRepository.findActiveByMatchId(input.matchId);
      } catch {
        readFailed = true;
      }
      if (readFailed) {
        // Outcome unknown: do NOT roll back; surface error so caller can retry safely
        throw upsertErr;
      }
      const committedUpsert =
        Boolean(persistedMeetup) &&
        persistedMeetup!.venueId === input.venueId &&
        persistedMeetup!.venueName === input.venueName &&
        persistedMeetup!.lat === input.lat &&
        persistedMeetup!.lng === input.lng &&
        persistedMeetup!.confirmations?.[userId] === input.venueId &&
        (!existingBefore ||
          persistedMeetup!.version === existingBefore.version ||
          persistedMeetup!.version === existingBefore.version + 1);
      if (committedUpsert) {
        meetup = persistedMeetup;
      } else {
        throw upsertErr;
      }
    }
    if (!meetup) {
      if (!existingBefore) {
        // Lost concurrent initial-creation race on the partial unique index (E11000)
        const winner = await meetupsRepository.findActiveByMatchId(input.matchId);
        if (
          winner &&
          winner.confirmations?.[userId] === input.venueId &&
          winner.venueId === input.venueId &&
          winner.venueName === input.venueName &&
          (winner.venueAddress ?? '') === (input.venueAddress ?? '') &&
          winner.lat === input.lat &&
          winner.lng === input.lng
        ) {
          // Identical concurrent request from the same participant resolves idempotently
          // Do NOT prematurely finalize the winning operation key; winner handles completion.
          return serializeMeetupForParticipant(winner, userId);
        }
        // Definitively rejected independent competing operation -> finalize ONLY this operationKey
        if (meetupOpKey) {
          await pendingOperationRepository.markReconciled(meetupOpKey);
        }
        throw new BadRequestError(
          'An active date proposal already exists for this match. Review the latest version before responding.',
          'VERSION_REQUIRED'
        );
      }
      if (meetupOpKey) {
        await pendingOperationRepository.markReconciled(meetupOpKey);
      }
      throw new BadRequestError(
        'Date plan has been updated concurrently; review the latest version before approving.',
        'STALE_APPROVAL'
      );
    }

    // Sync canonical DatePlan record (D1 / 1.15) using exact validated plan
    let plan = existingPlan;
    try {
      if (!plan) {
        const existingBySource = await datePlanRepository.findByLegacySource('meetups', meetup.id);
        if (existingBySource) {
          plan = existingBySource;
        } else {
          try {
            plan = await datePlanRepository.createPlan({
              matchId: input.matchId,
              users: match.users,
              proposerId: userId,
              scheduledFor: new Date(),
              activity: 'Meetup',
              venue: {
                provider: 'google_places',
                externalId: input.venueId,
                name: input.venueName,
                ...(input.venueAddress ? { address: input.venueAddress } : {}),
                lat: input.lat,
                lng: input.lng,
              },
              legacySource: 'meetups',
              legacySourceId: meetup.id,
            });
          } catch (createErr: any) {
            if (createErr?.code === 11000) {
              plan = await datePlanRepository.findByLegacySource('meetups', meetup.id);
              if (!plan) throw createErr;
            } else {
              throw createErr;
            }
          }
        }
      }
      if (meetup.datePlanId !== plan.id) {
        await meetupsRepository.linkCanonicalIds(meetup.id, { datePlanId: plan.id });
      }
      const nextPlanApprovals =
        meetup.status === 'CONFIRMED'
          ? {
              ...plan.approvals,
              [userId]: { approved: true, version: meetup.version, approvedAt: new Date() },
            }
          : meetup.version > plan.version
            ? {
                [userId]: { approved: true, version: meetup.version, approvedAt: new Date() },
              }
            : {
                ...plan.approvals,
                [userId]: { approved: true, version: meetup.version, approvedAt: new Date() },
              };
      await datePlanRepository.updatePlan(plan.id, {
        status: meetup.status === 'CONFIRMED' ? 'CONFIRMED' : 'PROPOSED',
        version: meetup.version,
        venue: {
          provider: 'google_places',
          externalId: input.venueId,
          name: input.venueName,
          ...(input.venueAddress ? { address: input.venueAddress } : {}),
          lat: input.lat,
          lng: input.lng,
        },
        approvals: nextPlanApprovals,
      });
    } catch (err) {
      // Check whether the canonical DatePlan write actually committed before throwing (lost ack)
      const expectedPlanStatus = meetup.status === 'CONFIRMED' ? 'CONFIRMED' : 'PROPOSED';
      const persistedPlan = plan
        ? await datePlanRepository.findById(plan.id).catch(() => null)
        : await datePlanRepository.findByLegacySource('meetups', meetup.id).catch(() => null);
      const committedBeforeThrow =
        Boolean(persistedPlan) &&
        persistedPlan!.status === expectedPlanStatus &&
        persistedPlan!.version === meetup.version &&
        persistedPlan!.venue.externalId === input.venueId &&
        persistedPlan!.approvals?.[userId]?.approved === true &&
        persistedPlan!.approvals?.[userId]?.version === meetup.version;

      if (committedBeforeThrow) {
        plan = persistedPlan!;
        if (meetup.datePlanId !== plan.id) {
          await meetupsRepository.linkCanonicalIds(meetup.id, { datePlanId: plan.id }).catch(() => {});
        }
      } else {
        if (existingBefore) {
          await meetupsRepository
            .rollbackMeetupConfirmation({
              meetupId: meetup.id,
              expectedVersion: meetup.version,
              expectedStatus: meetup.status,
              restore: {
                status: existingBefore.status,
                version: existingBefore.version,
                venueId: existingBefore.venueId,
                venueName: existingBefore.venueName,
                ...(existingBefore.venueAddress !== undefined
                  ? { venueAddress: existingBefore.venueAddress }
                  : {}),
                lat: existingBefore.lat,
                lng: existingBefore.lng,
                confirmations: existingBefore.confirmations,
              },
            })
            .catch((rbErr) => {
              logger.error(
                { ...summarizeErrorForLog(rbErr), meetupId: meetup.id },
                'Failed to roll back meetup confirmation after canonical plan write error'
              );
            });
        }
        throw err;
      }
    }

    if (meetupOpKey) {
      await pendingOperationRepository.markReconciled(meetupOpKey);
    }

    if (meetup.status === 'CONFIRMED') {
      await matchesRepository.updateStatusIfActive(match.id, 'CONFIRMED', {
        confirmedAt: new Date(),
      });
      emitToMatch(match.id, 'meetup_confirmed', {
        meetupId: meetup.id,
        datePlanId: plan.id,
        matchId: match.id,
        venueName: meetup.venueName,
        lat: meetup.lat,
        lng: meetup.lng,
      });
    } else {
      emitToMatch(match.id, 'meetup_venue_proposed', {
        meetupId: meetup.id,
        datePlanId: plan.id,
        matchId: match.id,
        proposedBy: userId,
        venueId: meetup.venueId,
        venueName: meetup.venueName,
      });
    }

    return serializeMeetupForParticipant(
      { ...meetup, datePlanId: plan.id },
      userId
    );
  },

  async getMeetup(meetupId: string, userId: string) {
    const meetup = await meetupsRepository.findById(meetupId);
    if (!meetup) {
      throw new NotFoundError('Meetup not found', 'MEETUP_NOT_FOUND');
    }
    if (!meetup.users.includes(userId)) {
      throw new ForbiddenError('Not authorized for this meetup', 'FORBIDDEN');
    }
    await ensureActiveMatch(meetup.matchId, userId);
    return serializeMeetupForParticipant(meetup, userId);
  },

  async getByMatchId(matchId: string, userId: string) {
    const match = await ensureActiveMatch(matchId, userId);
    let meetup = await meetupsRepository.findActiveByMatchId(matchId);
    if (!meetup) {
      const plan = await datePlanRepository.findActiveByMatchId(matchId);
      if (plan && plan.status === 'CONFIRMED') {
        const otherUserId =
          match.users[0] === plan.proposerId ? match.users[1] : match.users[0];
        const venueId = plan.venue.externalId || plan.id;
        const first = await meetupsRepository.upsertConfirmation({
          matchId,
          users: match.users,
          userId: plan.proposerId,
          venueId,
          venueName: plan.venue.name,
          ...(plan.venue.address ? { venueAddress: plan.venue.address } : {}),
          lat: plan.venue.lat ?? 0,
          lng: plan.venue.lng ?? 0,
          checkinDelayMs: CHECKIN_INTERVAL_MS,
        });
        if (first) {
          const second = await meetupsRepository.upsertConfirmation({
            matchId,
            users: match.users,
            userId: otherUserId,
            venueId,
            venueName: plan.venue.name,
            ...(plan.venue.address ? { venueAddress: plan.venue.address } : {}),
            lat: plan.venue.lat ?? 0,
            lng: plan.venue.lng ?? 0,
            checkinDelayMs: CHECKIN_INTERVAL_MS,
            expectedVersion: first.version,
          });
          if (second) {
            await meetupsRepository.linkCanonicalIds(second.id, {
              datePlanId: plan.id,
            });
            meetup = (await meetupsRepository.findById(second.id)) ?? second;
          }
        }
      }
    }
    return meetup ? serializeMeetupForParticipant(meetup, userId) : null;
  },

  async getActiveDateModeForUser(userId: string) {
    const active = await meetupsRepository.findActiveDateModeByUserId(userId);
    if (!active) {
      return { activeMeetup: null };
    }
    try {
      await ensureActiveMatch(active.matchId, userId);
    } catch {
      return { activeMeetup: null };
    }
    return { activeMeetup: serializeMeetupForParticipant(active, userId) };
  },

  async startDateModeForDate(dateId: string, userId: string) {
    const { datesRepository } = await import('../dates/dates.repository.js');
    const invite = await datesRepository.findById(dateId);
    if (!invite) {
      throw new NotFoundError('Date not found', 'DATE_INVITE_NOT_FOUND');
    }
    await ensureActiveMatch(invite.matchId, userId);
    const meetup = await this.getByMatchId(invite.matchId, userId);
    if (!meetup) {
      throw new BadRequestError(
        'Both participants must confirm the date plan before starting Date Mode.',
        'DATE_NOT_CONFIRMED'
      );
    }
    return this.startDateMode(meetup.id, userId);
  },

  async startDateMode(
    meetupId: string,
    userId: string,
    hooks?: {
      afterAuth?: () => Promise<void>;
      afterMeetupActivate?: () => Promise<void>;
      afterSessionCreate?: () => Promise<void>;
    }
  ) {
    const existing = await meetupsRepository.findById(meetupId);
    if (!existing) {
      throw new NotFoundError('Meetup not found', 'MEETUP_NOT_FOUND');
    }
    if (!existing.users.includes(userId)) {
      throw new ForbiddenError('Not authorized for this meetup', 'FORBIDDEN');
    }
    // Initial authorization check
    await ensureActiveMatch(existing.matchId, userId);

    if (hooks?.afterAuth) {
      await hooks.afterAuth();
    }

    if (existing.status === 'DATE_MODE_ACTIVE') {
      await ensureActiveMatch(existing.matchId, userId);
      return serializeMeetupForParticipant(existing, userId);
    }
    if (existing.status !== 'CONFIRMED') {
      throw new BadRequestError(
        'Both participants must confirm the date plan before starting Date Mode.',
        'DATE_NOT_CONFIRMED'
      );
    }

    // Strict canonical DatePlan validation before activation: NEVER manufacture an unapproved plan,
    // NEVER activate against a foreign, proposed, declined, cancelled, stale, or dangling plan.
    const canonicalPlan = existing.datePlanId
      ? await datePlanRepository.findById(existing.datePlanId)
      : await datePlanRepository.findByLegacySource('meetups', existing.id);
    if (!canonicalPlan) {
      throw new BadRequestError(
        'A confirmed canonical date plan is required before starting Date Mode.',
        'CANONICAL_PLAN_MISSING'
      );
    }
    validateCanonicalPlanForActivation(canonicalPlan, existing);
    const datePlanId = canonicalPlan.id;
    const activatedMeetup = await meetupsRepository.startDateMode(
      meetupId,
      CHECKIN_INTERVAL_MS,
      { datePlanId }
    );
    if (!activatedMeetup) {
      // Either a concurrent block cancelled the meetup or another valid request already activated it
      await ensureActiveMatch(existing.matchId, userId);
      const latest = await meetupsRepository.findById(meetupId);
      if (latest?.status === 'DATE_MODE_ACTIVE') {
        return serializeMeetupForParticipant(latest, userId);
      }
      throw new BadRequestError(
        'Both participants must confirm the date plan before starting Date Mode.',
        'DATE_NOT_CONFIRMED'
      );
    }

    if (hooks?.afterMeetupActivate) {
      await hooks.afterMeetupActivate();
    }

    // Post-activation revalidation before creating DateModeSession
    try {
      await ensureActiveMatch(existing.matchId, userId);
    } catch (err) {
      await meetupsRepository.cancelByMatchId(existing.matchId);
      await dateModeSessionRepository.endActiveByMatchId(existing.matchId, userId);
      throw err;
    }

    const session = await dateModeSessionRepository.createSession({
      datePlanId,
      matchId: existing.matchId,
      users: existing.users,
      startedByUserId: userId,
    });
    await meetupsRepository.linkCanonicalIds(meetupId, {
      datePlanId,
      dateModeSessionId: session.id,
    });

    if (hooks?.afterSessionCreate) {
      await hooks.afterSessionCreate();
    }

    // Final revalidation before emitting date_mode_active
    try {
      await ensureActiveMatch(existing.matchId, userId);
    } catch (err) {
      await dateModeSessionRepository.endActiveByMatchId(existing.matchId, userId);
      await meetupsRepository.cancelByMatchId(existing.matchId);
      throw err;
    }

    const activeMeetup =
      (await meetupsRepository.findById(meetupId)) ?? activatedMeetup;

    emitToMatch(existing.matchId, 'date_mode_active', {
      meetupId: activeMeetup.id,
      dateModeSessionId: session.id,
      matchId: existing.matchId,
      venueName: activeMeetup.venueName,
      lat: activeMeetup.lat,
      lng: activeMeetup.lng,
      checkinCycleNumber: activeMeetup.checkinCycleNumber ?? 1,
      nextCheckinAt: activeMeetup.nextCheckinAt?.toISOString(),
    });

    return serializeMeetupForParticipant(activeMeetup, userId);
  },

  async checkin(
    meetupId: string,
    userId: string,
    input: CheckinMeetupInput
  ) {
    const meetup = await meetupsRepository.findById(meetupId);
    if (!meetup) {
      throw new NotFoundError('Meetup not found', 'MEETUP_NOT_FOUND');
    }
    if (!meetup.users.includes(userId)) {
      throw new ForbiddenError('Not authorized for this meetup', 'FORBIDDEN');
    }
    await ensureActiveMatch(meetup.matchId, userId);
    if (meetup.status !== 'DATE_MODE_ACTIVE') {
      throw new BadRequestError(
        'Date mode is not active for this meetup',
        'DATE_MODE_NOT_ACTIVE'
      );
    }

    const activeCycle =
      meetup.participantCheckIns?.[userId]?.cycleNumber ??
      meetup.checkinCycleNumber ??
      1;
    if (input.status === 'ALL_GOOD' && input.cycleNumber === undefined) {
      throw new BadRequestError(
        'Check-in cycleNumber is required for ALL_GOOD confirmation',
        'CHECKIN_CYCLE_REQUIRED'
      );
    }
    if (
      input.status === 'ALL_GOOD' &&
      input.cycleNumber !== undefined &&
      input.cycleNumber !== activeCycle
    ) {
      throw new BadRequestError(
        'Check-in cycle is no longer active',
        'STALE_CHECKIN_CYCLE'
      );
    }

    const updated = await meetupsRepository.recordCheckin(
      meetupId,
      input.status,
      undefined,
      userId,
      input.status === 'ALL_GOOD' ? activeCycle : undefined
    );
    if (!updated) {
      throw new BadRequestError(
        'Check-in cycle is no longer active',
        'STALE_CHECKIN_CYCLE'
      );
    }
    const recordedCycle = updated.participantCheckIns?.[userId]?.cycleNumber ?? activeCycle;
    if (meetup.dateModeSessionId) {
      await dateModeSessionRepository.updateCheckIn(
        meetup.dateModeSessionId,
        userId,
        input.status,
        recordedCycle
      );
    }

    if (input.status === 'NEED_HELP') {
      const contact = await emergencyContactRepository.findByUserId(userId);
      logger.warn(
        {
          meetupId: meetup.id,
          userId,
          hasEmergencyContact: Boolean(contact),
        },
        '[SAFETY CHECK-IN] User requested NEED_HELP; keeping alert private from date partner'
      );
      emitToUser(userId, 'meetup_checkin_alert', {
        meetupId: meetup.id,
        status: 'NEED_HELP',
      });
    }

    return {
      meetup: serializeMeetupForParticipant(updated, userId),
      sosRecommended: input.status === 'NEED_HELP',
    };
  },

  async end(meetupId: string, userId: string, input: EndMeetupInput) {
    const meetup = await meetupsRepository.findById(meetupId);
    if (!meetup) {
      throw new NotFoundError('Meetup not found', 'MEETUP_NOT_FOUND');
    }
    if (!meetup.users.includes(userId)) {
      throw new ForbiddenError('Not authorized for this meetup', 'FORBIDDEN');
    }
    if (meetup.status !== 'DATE_MODE_ACTIVE' && meetup.status !== 'COMPLETED') {
      throw new BadRequestError(
        'Date mode is not active for this meetup',
        'DATE_MODE_NOT_ACTIVE'
      );
    }

    const persistedIntent = await meetupsRepository.ensureCompletionActionIntent(meetupId, userId, {
      reachedHomeSafely: input.reachedHomeSafely,
      notifyEmergencyContact: Boolean(input.notifyEmergencyContact),
    });

    const reconcileCompletionSideEffects = async (target: MeetupRecord) => {
      if (target.dateModeSessionId) {
        await dateModeSessionRepository.endSession(target.dateModeSessionId, userId);
        await dateModeSessionRepository.setReachedHome(
          target.dateModeSessionId,
          userId,
          persistedIntent.reachedHomeSafely
        );
      }
      const linkedPlan = target.datePlanId
        ? await datePlanRepository.findById(target.datePlanId)
        : await datePlanRepository.findByLegacySource('meetups', target.id);
      if (linkedPlan && linkedPlan.status !== 'COMPLETED') {
        await datePlanRepository.updatePlan(linkedPlan.id, { status: 'COMPLETED' });
      }
      await matchesRepository.updateLocationConsent(target.matchId, userId, false);
    };

    const runCompletionNotifications = async (target: MeetupRecord): Promise<{
      emergencyContactNotified: boolean;
      safeHomeDeliveryStatus:
        | 'NOT_REQUESTED'
        | 'NO_CONFIRMED_CONTACTS'
        | 'DEV_LOGGED'
        | 'PROVIDER_UNCONFIGURED'
        | 'SENT'
        | 'PARTIAL'
        | 'FAILED';
      safeHomeDeliveredCount: number;
      safeHomeFailedCount: number;
    }> => {
      const partnerClaimed = await meetupsRepository.claimPartnerEndNotification(target.id, userId);
      if (partnerClaimed) {
        emitToMatch(target.matchId, 'location_share_stopped', {
          matchId: target.matchId,
          stoppedBy: userId,
        });
        emitToMatch(target.matchId, 'meetup_ended', {
          meetupId: target.id,
          matchId: target.matchId,
          endedBy: userId,
        });
      }

      const latestState = target.completionActions?.[userId] ?? persistedIntent;
      const alreadyDeliveredPhones = new Set(latestState.safeHomeDeliveredPhones ?? []);
      let emergencyContactNotified = false;
      let safeHomeDeliveryStatus:
        | 'NOT_REQUESTED'
        | 'NO_CONFIRMED_CONTACTS'
        | 'DEV_LOGGED'
        | 'PROVIDER_UNCONFIGURED'
        | 'SENT'
        | 'PARTIAL'
        | 'FAILED' = latestState.safeHomeNotifiedAt ? 'SENT' : 'NOT_REQUESTED';
      let safeHomeDeliveredCount = alreadyDeliveredPhones.size;
      let safeHomeFailedCount = 0;

      const shouldNotifySafeHome =
        persistedIntent.notifyEmergencyContact && persistedIntent.reachedHomeSafely;
      if (shouldNotifySafeHome && !latestState.safeHomeNotifiedAt) {
        const claimed = await meetupsRepository.claimSafeHomeDeliveryAttempt(target.id, userId);
        if (claimed) {
          try {
            const trustedContacts = await safetyRepository.listTrustedContacts(userId);
            let confirmedRecipients: Array<{ name: string; phone: string }> = trustedContacts
              .filter((c) => c.consentStatus === 'CONFIRMED')
              .map((c) => ({ name: c.name, phone: c.phoneE164 }));
            if (confirmedRecipients.length === 0 && trustedContacts.length === 0) {
              const migrated = await hasCompletedLegacyContactMigration(userId);
              if (!migrated) {
                const legacy = await emergencyContactRepository.findByUserId(userId);
                if (legacy && legacy.consentConfirmed === true) {
                  confirmedRecipients = [{ name: legacy.name, phone: legacy.phone }];
                }
              }
            }
            const pendingRecipients = confirmedRecipients.filter(
              (c) => !alreadyDeliveredPhones.has(c.phone)
            );
            if (confirmedRecipients.length === 0) {
              safeHomeDeliveryStatus = 'NO_CONFIRMED_CONTACTS';
              await meetupsRepository.releaseSafeHomeDeliveryAttempt(target.id, userId);
            } else if (pendingRecipients.length === 0 && alreadyDeliveredPhones.size > 0) {
              safeHomeDeliveryStatus = 'SENT';
              emergencyContactNotified = true;
              await meetupsRepository.markSafeHomeDelivered(target.id, userId);
            } else if (isDevLogAlertDispatcher()) {
              logger.info(
                { userId, hasEmergencyContact: true, meetupId, count: pendingRecipients.length },
                '[DEV SAFE HOME] Safe-home notification logged in development mode (no real delivery)'
              );
              safeHomeDeliveryStatus = 'DEV_LOGGED';
              await meetupsRepository.releaseSafeHomeDeliveryAttempt(target.id, userId);
            } else if (typeof alertDispatcher.sendSafeHomeNotification !== 'function') {
              logger.warn(
                { userId, meetupId },
                'Safe-home notification provider capability unavailable; cannot claim delivery'
              );
              safeHomeDeliveryStatus = 'PROVIDER_UNCONFIGURED';
              await meetupsRepository.releaseSafeHomeDeliveryAttempt(target.id, userId);
            } else {
              for (const contact of pendingRecipients) {
                try {
                  await alertDispatcher.sendSafeHomeNotification({
                    toPhone: contact.phone,
                    contactName: contact.name,
                    userName: 'Your contact',
                    meetupId,
                  });
                  await meetupsRepository.recordSafeHomeRecipientResult(
                    target.id,
                    userId,
                    contact.phone,
                    true
                  );
                  safeHomeDeliveredCount += 1;
                } catch (err) {
                  await meetupsRepository.recordSafeHomeRecipientResult(
                    target.id,
                    userId,
                    contact.phone,
                    false
                  );
                  safeHomeFailedCount += 1;
                  logger.warn(
                    { ...summarizeErrorForLog(err), userId, meetupId },
                    'Safe-home notification provider failed'
                  );
                }
              }

              if (safeHomeFailedCount === 0 && safeHomeDeliveredCount > 0) {
                await meetupsRepository.markSafeHomeDelivered(target.id, userId);
                safeHomeDeliveryStatus = 'SENT';
                emergencyContactNotified = true;
              } else if (safeHomeDeliveredCount > 0 && safeHomeFailedCount > 0) {
                await meetupsRepository.releaseSafeHomeDeliveryAttempt(target.id, userId);
                safeHomeDeliveryStatus = 'PARTIAL';
                emergencyContactNotified = false;
              } else {
                await meetupsRepository.releaseSafeHomeDeliveryAttempt(target.id, userId);
                safeHomeDeliveryStatus = 'FAILED';
                emergencyContactNotified = false;
              }
            }
          } catch (err) {
            await meetupsRepository.releaseSafeHomeDeliveryAttempt(target.id, userId);
            throw err;
          }
        }
      }
      return {
        emergencyContactNotified,
        safeHomeDeliveryStatus,
        safeHomeDeliveredCount,
        safeHomeFailedCount,
      };
    };

    const transitioned = await meetupsRepository.endMeetupAtomically(meetupId, {
      reachedHomeSafely: input.reachedHomeSafely,
      ...(input.feltSafe !== undefined ? { feltSafe: input.feltSafe } : {}),
      ...(input.wouldMeetAgain !== undefined
        ? { wouldMeetAgain: input.wouldMeetAgain }
        : {}),
    });

    if (!transitioned) {
      const latest = await meetupsRepository.findById(meetupId);
      if (!latest) {
        throw new NotFoundError('Meetup not found', 'MEETUP_NOT_FOUND');
      }
      if (latest.status !== 'COMPLETED') {
        throw new BadRequestError(
          'Date mode is not active for this meetup',
          'DATE_MODE_NOT_ACTIVE'
        );
      }
      await reconcileCompletionSideEffects(latest);
      const notifyResult = await runCompletionNotifications(latest);
      return {
        meetup: serializeMeetupForParticipant(latest, userId),
        ...notifyResult,
      };
    }

    await reconcileCompletionSideEffects(transitioned);
    const notifyResult = await runCompletionNotifications(transitioned);

    return {
      meetup: serializeMeetupForParticipant(transitioned, userId),
      ...notifyResult,
    };
  },
};
