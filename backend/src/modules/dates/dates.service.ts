import { isDatabaseEnabled } from '../../config/database.js';
import { cache } from '../../config/cache.js';
import { logger, summarizeErrorForLog } from '../../config/logger.js';
import { emitToMatchAndUsers } from '../../realtime/socket.js';
import { shouldSendNotification } from '../../services/notificationPreferences.service.js';
import { sendExpoPushNotification } from '../../services/pushNotifications.js';
import { throwIfRequestAborted } from '../../utils/requestDeadline.js';
import {
  AppError,
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../utils/errors.js';
import { DateFeedbackModel, type MeetAgainChoice } from './dateFeedback.model.js';

const mockDateFeedbacks = new Map<
  string,
  {
    dateKey: string;
    userId: string;
    meetAgain: MeetAgainChoice;
    wouldMeetAgain: boolean;
    respectful: boolean;
    vibeRating: string;
    notes?: string;
    createdAt: Date;
  }
>();
import { haversineDistanceKm } from '../discover/discover.service.js';
import { matchesRepository } from '../matches/matches.repository.js';
import { ensureActiveMatch } from '../matches/matches.service.js';
import {
  formatOpeningHoursLabel,
  buildGoogleDirectionsUrl,
  placesService,
  validateGooglePlaceId,
  type VerifiedPlace,
} from '../meetups/meetups.service.js';
import { meetupsRepository } from '../meetups/meetups.repository.js';
import { radarRepository } from '../radar/radar.repository.js';
import { haversineMeters } from '../radar/radar.service.js';
import { safetyRepository } from '../safety/safety.repository.js';
import { userRepository } from '../users/user.repository.js';
import { createHash, randomUUID } from 'node:crypto';
import { datePlanRepository, type DatePlanRecord } from './datePlan.repository.js';
import { datesRepository, type CheckInStatus, type ArrivalStatus } from './dates.repository.js';
import {
  pendingOperationRepository,
  withDateCreateLock,
  type PendingOperationRecord,
} from './pendingOperation.model.js';
import { type Venue } from './datePlan.model.js';
import { routesService, type RouteResult } from './routing.service.js';

async function readChecked<T>(
  fn: () => Promise<T>
): Promise<{ ok: true; value: T } | { ok: false; error: unknown }> {
  try {
    return { ok: true, value: await fn() };
  } catch (error) {
    return { ok: false, error };
  }
}

export async function reconcilePendingDateOperation(
  op: PendingOperationRecord
): Promise<'RECONCILED_FORWARD' | 'RECONCILED_NONE' | 'STILL_UNKNOWN'> {
  if (!op.planId) return 'STILL_UNKNOWN';

  const [planRes, invRes, matchRes] = await Promise.all([
    readChecked(() => datePlanRepository.findById(op.planId!)),
    readChecked(() => datesRepository.findById(op.entityId)),
    readChecked(() => matchesRepository.findById(op.matchId)),
  ]);
  if (!planRes.ok || !invRes.ok || !matchRes.ok) {
    return 'STILL_UNKNOWN';
  }

  const plan = planRes.value;
  const inv = invRes.value;
  const match = matchRes.value;
  if (!plan || !inv || !match) {
    await pendingOperationRepository.markReconciled(op.operationKey);
    return 'RECONCILED_NONE';
  }

  // SAFETY PRECEDENCE: Never reactivate an UNMATCHED/EXPIRED match or bypass bidirectional blocking.
  if (
    match.status === 'UNMATCHED' ||
    match.status === 'EXPIRED' ||
    !match.users.includes(op.actorId)
  ) {
    await pendingOperationRepository.markReconciled(op.operationKey);
    return 'RECONCILED_NONE';
  }
  const blockedRead = await readChecked(() =>
    safetyRepository.getAllBlockedPeerIds(match.users[0])
  );
  if (!blockedRead.ok) {
    return 'STILL_UNKNOWN';
  }
  if (blockedRead.value.includes(match.users[1])) {
    await pendingOperationRepository.markReconciled(op.operationKey);
    return 'RECONCILED_NONE';
  }

  // A delayed retry must never revive a superseded or terminal invitation.
  if (plan.matchId !== match.id || inv.matchId !== match.id ||
      !plan.users.includes(op.actorId) || plan.version > op.targetVersion ||
      inv.version > op.targetVersion || ['CANCELLED', 'EXPIRED', 'COMPLETED', 'NO_SHOW'].includes(plan.status) ||
      ['CANCELLED', 'EXPIRED'].includes(inv.status)) {
    await pendingOperationRepository.markReconciled(op.operationKey);
    return 'RECONCILED_NONE';
  }

  const planCommitted =
    plan.status === op.targetPlanStatus &&
    plan.version === op.targetVersion &&
    (op.action === 'RESCHEDULE'
      ? plan.proposerId === op.actorId
      : op.action === 'DECLINE' ||
        (plan.approvals?.[op.actorId]?.approved === true &&
          plan.approvals?.[op.actorId]?.version === op.targetVersion));

  const invCommitted =
    inv.status === op.targetInviteStatus &&
    (inv.version ?? 1) === op.targetVersion &&
    (op.action !== 'RESCHEDULE' || inv.proposerId === op.actorId);

  const matchCommitted =
    !op.targetMatchStatus || match.status === op.targetMatchStatus;

  if (!planCommitted && !invCommitted) {
    await pendingOperationRepository.markReconciled(op.operationKey);
    return 'RECONCILED_NONE';
  }

  // At least one authoritative doc committed the intended transition -> reconcile remaining docs forward
  // ONLY if they are still at the prior expected version/status (never overwrite a newer legitimate change).
  if (!planCommitted && plan.version === op.expectedVersion && ['PROPOSED', 'COUNTERED'].includes(plan.status)) {
    const patch: Record<string, unknown> = { status: op.targetPlanStatus };
    if (op.action === 'ACCEPT') {
      patch.approvals = {
        ...plan.approvals,
        [op.actorId]: { approved: true, version: op.targetVersion, approvedAt: new Date() },
      };
    } else if (op.action === 'RESCHEDULE') {
      patch.proposerId = op.actorId;
      patch.approvals = {
        [op.actorId]: { approved: true, version: op.targetVersion, approvedAt: new Date() },
      };
    }
    const repairedPlan = await datePlanRepository.transitionPlanAtomically({
      planId: plan.id,
      expectedVersion: op.expectedVersion,
      allowedStatuses: ['PROPOSED', 'COUNTERED'],
      excludeProposerId: op.actorId,
      set: patch,
      ...(op.action === 'RESCHEDULE'
        ? { incrementVersion: true, incrementRevisionCount: true }
        : {}),
    });
    if (!repairedPlan) return 'STILL_UNKNOWN';
  } else if (!planCommitted) {
    return 'STILL_UNKNOWN';
  }

  const confirmedEdit = op.action === 'RESCHEDULE' && inv.status === 'ACCEPTED';
  if (!invCommitted && (inv.version ?? 1) === op.expectedVersion &&
      (confirmedEdit || ['PENDING', 'RESCHEDULED'].includes(inv.status))) {
    const repairedInvite = await datesRepository.transitionInviteAtomically({
      dateId: inv.id,
      expectedVersion: op.expectedVersion,
      actorId: op.actorId,
      allowedStatuses: confirmedEdit ? ['ACCEPTED'] : ['PENDING', 'RESCHEDULED'],
      allowAnyParticipant: confirmedEdit,
      ...(op.action === 'RESCHEDULE' ? {
        scheduledFor: plan.scheduledFor,
        spotName: plan.venue.name,
        activity: plan.activity,
        ...(plan.budgetTier ? { budgetTier: plan.budgetTier } : {}),
        ...(plan.expiresAt ? { expiresAt: plan.expiresAt } : {}),
        ...(plan.venue.address ? { address: plan.venue.address } : {}),
        ...(plan.venue.hours ? { hours: plan.venue.hours } : {}),
        ...(plan.venue.accessibility ? { accessibility: plan.venue.accessibility } : {}),
        ...(plan.venue.lat !== undefined ? { lat: plan.venue.lat } : {}),
        ...(plan.venue.lng !== undefined ? { lng: plan.venue.lng } : {}),
      } : {}),
      nextStatus: op.targetInviteStatus as any,
      ...(op.nextProposerId ? { nextProposerId: op.nextProposerId } : {}),
      ...(op.nextRecipientId ? { nextRecipientId: op.nextRecipientId } : {}),
      ...(op.scheduledTime ? { scheduledTime: op.scheduledTime } : {}),
      ...(op.action === 'RESCHEDULE' ? { incrementVersion: true } : {}),
    });
    if (!repairedInvite) return 'STILL_UNKNOWN';
  } else if (!invCommitted) {
    return 'STILL_UNKNOWN';
  }

  if (!matchCommitted && op.targetMatchStatus) {
    const updatedMatch = await matchesRepository.updateStatusIfActive(
      match.id,
      op.targetMatchStatus as any,
      op.targetMatchStatus === 'CONFIRMED' ? { confirmedAt: new Date() } : undefined
    );
    if (!updatedMatch || updatedMatch.status !== op.targetMatchStatus) {
      const currentMatch = await matchesRepository.findById(match.id).catch(() => null);
      if (!currentMatch || currentMatch.status !== op.targetMatchStatus) {
        return 'STILL_UNKNOWN';
      }
    }
  }

  await pendingOperationRepository.markReconciled(op.operationKey);
  return 'RECONCILED_FORWARD';
}

export async function reconcilePendingDateCreateOperation(
  op: PendingOperationRecord
): Promise<'RECONCILED_FORWARD' | 'RECONCILED_NONE' | 'STILL_UNKNOWN'> {
  return withDateCreateLock(op, async (checkOwner) => {
    const [invite, plan] = await Promise.all([
      datesRepository.findById(op.entityId),
      datePlanRepository.findByLegacySource('dateinvites', op.entityId),
    ]);
    await checkOwner();
    // Recheck scan results under the same lease used by creation. A retry
    // may have restored the invitation since the scan.
    if (op.status === 'RECONCILED' && (invite || !plan)) return 'RECONCILED_NONE';
    if (!invite && plan) {
      // An interrupted legacy rollback may have removed the invite only.
      // Retire only an untouched proposal. Never undo a confirmed or edited plan.
      if (plan.matchId !== op.matchId || plan.proposerId !== op.actorId) return 'STILL_UNKNOWN';
      if (op.status === 'RECONCILED') {
        const reopened = await pendingOperationRepository.upsertPending({
          operationKey: op.operationKey, operationType: 'DATE_CREATE', entityId: op.entityId,
          matchId: op.matchId, actorId: op.actorId, expectedVersion: 0, targetVersion: 1,
          targetMatchStatus: 'INVITE_SENT',
        });
        if (reopened.status !== 'PENDING') return 'STILL_UNKNOWN';
      }
      const cancelled = plan.status === 'CANCELLED' ? plan :
        await datePlanRepository.transitionPlanAtomically({
          planId: plan.id, expectedVersion: 1, allowedStatuses: ['PROPOSED'],
          set: { status: 'CANCELLED', needsSync: true }, incrementVersion: true,
        });
      if (!cancelled) return 'STILL_UNKNOWN';
      if (cancelled.needsSync) await reconcileTerminalPlan(cancelled);
      const active = await datePlanRepository.findActiveByMatchId(op.matchId);
      const match = await matchesRepository.findById(op.matchId);
      if (!active && match?.status === 'INVITE_SENT') return 'STILL_UNKNOWN';
    }
    if (!invite) {
      await pendingOperationRepository.markReconciled(op.operationKey);
      return 'RECONCILED_NONE';
    }
    if (!plan) {
      if (invite.status === 'PENDING') {
        await datesRepository.deletePendingInviteById(invite.id);
        const remaining = await datesRepository.findById(invite.id);
        if (remaining) {
          return 'STILL_UNKNOWN';
        }
        await pendingOperationRepository.markReconciled(op.operationKey);
        return 'RECONCILED_NONE';
      }
      return 'STILL_UNKNOWN';
    }
    if (plan.status === 'PROPOSED' && op.targetMatchStatus) {
      const updatedMatch = await matchesRepository.updateStatusIfActive(
        op.matchId,
        op.targetMatchStatus as any
      );
      if (!updatedMatch || updatedMatch.status !== op.targetMatchStatus) {
        const currentMatch = await matchesRepository.findById(op.matchId).catch(() => null);
        if (!currentMatch || currentMatch.status !== op.targetMatchStatus) {
          return 'STILL_UNKNOWN';
        }
      }
    }
    await pendingOperationRepository.markReconciled(op.operationKey);
    return 'RECONCILED_FORWARD';
  });
}

export async function reconcilePendingDateOperations(): Promise<{
  checked: number;
  reconciledForward: number;
  reconciledNone: number;
  stillUnknown: number;
}> {
  const ops = await pendingOperationRepository.listPending();
  let reconciledForward = 0;
  let reconciledNone = 0;
  let stillUnknown = 0;
  for (const op of ops) {
    if (op.operationType !== 'DATE_RESPONSE') continue;
    const outcome = await reconcilePendingDateOperation(op);
    if (outcome === 'RECONCILED_FORWARD') reconciledForward += 1;
    else if (outcome === 'RECONCILED_NONE') reconciledNone += 1;
    else stillUnknown += 1;
  }
  return { checked: ops.length, reconciledForward, reconciledNone, stillUnknown };
}

export interface CuratedDateSpot {
  id: string;
  spotName: string;
  spotCategory: string;
  address: string;
  hours: string;
  utcOffsetMinutes?: number;
  weekdayText?: string[];
  directionsUrl?: string;
  verifiedStatus?: string;
  isOpenNow?: boolean;
  accessibility?: string;
  distanceKm: number;
  safetyTag: string;
  lat: number;
  lng: number;
  provider: string;
  subtitle: string;
}

const MAX_COUNTER_REVISIONS = 3; // PD-009
const MEET_NOW_EXPIRY_MS = 2 * 60 * 60 * 1000; // PD-008: 2 hours
const MEET_LATER_EXPIRY_MS = 24 * 60 * 60 * 1000; // PD-008: 24 hours

export function computeInviteExpiresAt(
  mode: 'NOW' | 'LATER',
  scheduledFor: Date,
  now = new Date()
): Date {
  const ttlMs = mode === 'NOW' ? MEET_NOW_EXPIRY_MS : MEET_LATER_EXPIRY_MS;
  const rawExpiryMs = now.getTime() + ttlMs;
  const scheduledMs = scheduledFor.getTime();
  if (scheduledMs > now.getTime() && scheduledMs < rawExpiryMs) {
    return new Date(scheduledMs);
  }
  return new Date(rawExpiryMs);
}

function mapActivityToCategory(activity?: string): 'cafe' | 'restaurant' | 'park' {
  const lower = (activity ?? '').toLowerCase();
  if (lower.includes('walk') || lower.includes('park')) return 'park';
  if (lower.includes('bite') || lower.includes('dinner') || lower.includes('food')) {
    return 'restaurant';
  }
  return 'cafe';
}

// Cutoff hour (user-local timezone) after which "Today evening" is no longer available.
// Matches frontend TODAY_EVENING_CUTOFF_HOUR = 18 (6 PM).
export const TODAY_EVENING_CUTOFF_HOUR = 18;

function toUserLocalWallClock(now: Date, timezoneOffsetMinutes?: number): Date {
  if (typeof timezoneOffsetMinutes !== 'number' || !Number.isFinite(timezoneOffsetMinutes)) {
    return now;
  }
  return new Date(now.getTime() - timezoneOffsetMinutes * 60_000);
}

function fromUserLocalWallClock(
  localWall: Date,
  timezoneOffsetMinutes?: number
): Date {
  if (typeof timezoneOffsetMinutes !== 'number' || !Number.isFinite(timezoneOffsetMinutes)) {
    return localWall;
  }
  return new Date(localWall.getTime() + timezoneOffsetMinutes * 60_000);
}

export function isTodayEveningAvailableServer(
  now = new Date(),
  timezoneOffsetMinutes?: number
): boolean {
  if (typeof timezoneOffsetMinutes === 'number' && Number.isFinite(timezoneOffsetMinutes)) {
    return toUserLocalWallClock(now, timezoneOffsetMinutes).getUTCHours() < TODAY_EVENING_CUTOFF_HOUR;
  }
  return now.getHours() < TODAY_EVENING_CUTOFF_HOUR;
}

function formatSpotCategory(verifiedPlace: VerifiedPlace, fallbackActivity?: string): string {
  const cat = verifiedPlace.category ?? mapActivityToCategory(fallbackActivity);
  if (cat === 'park') return 'Park walk';
  if (cat === 'restaurant') return 'Bistro';
  return 'Café';
}

async function computeAuthoritativeDistanceKm(
  userId: string,
  venueLat?: number,
  venueLng?: number
): Promise<number> {
  if (typeof venueLat !== 'number' || typeof venueLng !== 'number' || !Number.isFinite(venueLat) || !Number.isFinite(venueLng)) {
    return 0;
  }
  const [me, myRadar] = await Promise.all([
    userRepository.findById(userId),
    radarRepository.findByUserId(userId),
  ]);
  const myLat = myRadar?.exactLat ?? me?.geoLocation?.coordinates?.[1];
  const myLng = myRadar?.exactLng ?? me?.geoLocation?.coordinates?.[0];
  if (typeof myLat !== 'number' || typeof myLng !== 'number' || !Number.isFinite(myLat) || !Number.isFinite(myLng)) {
    return 0;
  }
  const distMeters = haversineMeters(myLat, myLng, venueLat, venueLng);
  return Number(Math.max(0.1, distMeters / 1000).toFixed(1));
}

function parseScheduledFor(
  scheduledForIso?: string,
  scheduledTime?: string,
  now = new Date(),
  timezoneOffsetMinutes?: number
): Date {
  const lower = (scheduledTime ?? '').toLowerCase();
  const isTodayEveningLabel = lower.includes('today evening') || lower.includes('tonight');
  if (isTodayEveningLabel && !isTodayEveningAvailableServer(now, timezoneOffsetMinutes)) {
    throw new BadRequestError(
      'Today evening is no longer available. Please select another time.',
      'TODAY_EVENING_EXPIRED'
    );
  }

  let parsed: Date | null = null;
  if (scheduledForIso) {
    const ms = Date.parse(scheduledForIso);
    if (Number.isNaN(ms)) {
      throw new BadRequestError('Invalid scheduledFor timestamp.', 'INVALID_SCHEDULED_TIME');
    }
    parsed = new Date(ms);
  } else if (scheduledTime && !Number.isNaN(Date.parse(scheduledTime))) {
    parsed = new Date(Date.parse(scheduledTime));
  } else {
    const hasTz = typeof timezoneOffsetMinutes === 'number' && Number.isFinite(timezoneOffsetMinutes);
    if (lower.includes('15 min')) {
      parsed = new Date(now.getTime() + 15 * 60 * 1000);
    } else if (lower.includes('30 min')) {
      parsed = new Date(now.getTime() + 30 * 60 * 1000);
    } else if (lower.includes('1 hour') || lower.includes('60 min')) {
      parsed = new Date(now.getTime() + 60 * 60 * 1000);
    } else if (isTodayEveningLabel) {
      let target: Date;
      if (hasTz) {
        const wall = toUserLocalWallClock(now, timezoneOffsetMinutes);
        wall.setUTCHours(19, 0, 0, 0);
        target = fromUserLocalWallClock(wall, timezoneOffsetMinutes);
      } else {
        target = new Date(now);
        target.setHours(19, 0, 0, 0);
      }
      // SECURITY: Reject if 7 PM user-local today has already passed (or is within 30 min) or past cutoff.
      if (!isTodayEveningAvailableServer(now, timezoneOffsetMinutes) || target.getTime() <= now.getTime() + 30 * 60 * 1000) {
        throw new BadRequestError(
          'Today evening is no longer available. Please select another time.',
          'TODAY_EVENING_EXPIRED'
        );
      }
      parsed = target;
    } else if (lower.includes('tomorrow afternoon')) {
      if (hasTz) {
        const wall = toUserLocalWallClock(now, timezoneOffsetMinutes);
        wall.setUTCDate(wall.getUTCDate() + 1);
        wall.setUTCHours(14, 0, 0, 0);
        parsed = fromUserLocalWallClock(wall, timezoneOffsetMinutes);
      } else {
        const target = new Date(now);
        target.setDate(target.getDate() + 1);
        target.setHours(14, 0, 0, 0);
        parsed = target;
      }
    } else if (lower.includes('tomorrow evening')) {
      if (hasTz) {
        const wall = toUserLocalWallClock(now, timezoneOffsetMinutes);
        wall.setUTCDate(wall.getUTCDate() + 1);
        wall.setUTCHours(19, 0, 0, 0);
        parsed = fromUserLocalWallClock(wall, timezoneOffsetMinutes);
      } else {
        const target = new Date(now);
        target.setDate(target.getDate() + 1);
        target.setHours(19, 0, 0, 0);
        parsed = target;
      }
    } else if (lower.includes('tomorrow')) {
      const target = new Date(now);
      target.setDate(target.getDate() + 1);
      target.setHours(18, 0, 0, 0);
      parsed = target;
    } else if (lower.includes('weekend')) {
      const target = new Date(now);
      const day = target.getDay(); // 0=Sun, 6=Sat
      let daysUntilSat = (6 - day + 7) % 7;
      if (daysUntilSat === 0 && target.getHours() >= 14) {
        daysUntilSat = 1; // Sunday
      }
      target.setDate(target.getDate() + daysUntilSat);
      target.setHours(15, 0, 0, 0);
      if (target.getTime() <= now.getTime() + 60 * 60 * 1000) {
        target.setDate(target.getDate() + 7);
      }
      parsed = target;
    } else {
      parsed = new Date(now.getTime() + 60 * 60 * 1000);
    }
  }

  if (parsed.getTime() <= now.getTime()) {
    throw new BadRequestError(
      'Scheduled date and time must be in the future.',
      'INVALID_SCHEDULED_TIME'
    );
  }
  return parsed;
}

function withScheduledHours(place: VerifiedPlace, when: Date): VerifiedPlace {
  if (place.utcOffsetMinutes === undefined || !place.weekdayText?.length) return place;
  return { ...place, hours: formatOpeningHoursLabel(undefined, place.weekdayText, when, place.utcOffsetMinutes) };
}

// The terminal status and the work marker are committed in one document write.
// A crash after that point leaves a replayable operation for the next sweep.
async function reconcileTerminalPlan(plan: DatePlanRecord) {
  const cancelled = plan.status === 'CANCELLED';
  if (cancelled) await safetyRepository.revokePlanLinks(plan.matchId, plan.id);
  const invite = plan.legacySource === 'dateinvites' && plan.legacySourceId
    ? await datesRepository.updateInvite(plan.legacySourceId, { status: cancelled ? 'CANCELLED' : 'EXPIRED' })
    : null;
  const active = await datePlanRepository.findActiveByMatchId(plan.matchId);
  const match = await matchesRepository.findById(plan.matchId);
  if (!active) {
    if (cancelled) await meetupsRepository.cancelByMatchId(plan.matchId);
    if (match?.status === 'INVITE_SENT' || (cancelled && match?.status === 'CONFIRMED')) {
      await matchesRepository.updateStatusIfActive(plan.matchId, 'PENDING_DATE');
    }
  }
  emitToMatchAndUsers(plan.matchId, plan.users, 'date_invite_updated', {
    matchId: plan.matchId,
    dateInvite: { ...invite, id: plan.legacySourceId ?? plan.id, status: plan.status,
      version: plan.version, datePlanId: plan.id },
    ...(active ? {} : { matchStatus: 'PENDING_DATE' }),
  });
  await datePlanRepository.finishSync(plan.id);
}

export async function expireStaleProposals(now = new Date()): Promise<number> {
  const due = await datePlanRepository.findDueExpiry(now);
  const pending = await datePlanRepository.pendingTerminalSync();
  const requestId = randomUUID();
  let expiredCount = 0;
  for (const plan of [...due, ...pending]) {
    try {
      const updated = plan.needsSync ? plan : await datePlanRepository.transitionPlanAtomically({
        planId: plan.id, expectedVersion: plan.version, allowedStatuses: ['PROPOSED', 'COUNTERED'],
        set: { status: 'EXPIRED', needsSync: true },
      });
      if (!updated) continue;
      if (!plan.needsSync) expiredCount++;
      await reconcileTerminalPlan(updated);
    } catch (error) {
      logger.error({ requestId, job: 'terminalPlanSync', ...summarizeErrorForLog(error) },
        'Plan update deferred to the next sweep');
    }
  }
  return expiredCount;
}

export const datesService = {
  async getSuggestedSpots(
    userId: string,
    matchId: string,
    activity?: string
  ): Promise<{ spots: CuratedDateSpot[]; providerStatus: 'AVAILABLE' }> {
    const match = await ensureActiveMatch(matchId, userId);
    const peerId = match.users[0] === userId ? match.users[1] : match.users[0];

    const [me, peer, myRadar, peerRadar] = await Promise.all([
      userRepository.findById(userId),
      userRepository.findById(peerId),
      radarRepository.findByUserId(userId),
      radarRepository.findByUserId(peerId),
    ]);

    const myLat = myRadar?.exactLat ?? me?.geoLocation?.coordinates?.[1];
    const myLng = myRadar?.exactLng ?? me?.geoLocation?.coordinates?.[0];
    const peerLat = peerRadar?.exactLat ?? peer?.geoLocation?.coordinates?.[1];
    const peerLng = peerRadar?.exactLng ?? peer?.geoLocation?.coordinates?.[0];

    if (
      typeof myLat !== 'number' ||
      typeof myLng !== 'number' ||
      typeof peerLat !== 'number' ||
      typeof peerLng !== 'number'
    ) {
      throw new BadRequestError(
        'Participant locations are required to fetch live public venues.',
        'VENUES_UNAVAILABLE'
      );
    }

    const midLat = (myLat + peerLat) / 2;
    const midLng = (myLng + peerLng) / 2;
    const category = mapActivityToCategory(activity);

    let venues: Awaited<ReturnType<typeof placesService.findPublicMidpointVenues>>;
    try {
      venues = await placesService.findPublicMidpointVenues(midLat, midLng, category);
    } catch {
      throw new AppError(
        'Live venues are temporarily unavailable. Please retry.',
        503,
        'VENUES_UNAVAILABLE'
      );
    }
    if (!venues || venues.length === 0) {
      throw new AppError(
        'No live public venues were found nearby. Please retry or adjust your activity.',
        503,
        'VENUES_UNAVAILABLE'
      );
    }

    const spots: CuratedDateSpot[] = venues.map((v) => {
      const distMeters = haversineMeters(myLat, myLng, v.lat, v.lng);
      const distKm = Number(Math.max(0.1, distMeters / 1000).toFixed(1));
      const hoursLabel =
        v.hours ??
        (v.isOpenNow === true
          ? 'Open now'
          : v.isOpenNow === false
            ? 'Currently closed'
            : 'Hours not provided');
      const safetyLabel =
        v.verifiedStatus === 'OPERATIONAL'
          ? 'Google Places verified'
          : 'Google Places listing';
      return {
        id: v.venueId,
        spotName: v.name,
        spotCategory: v.category === 'park' ? 'Park walk' : v.category === 'restaurant' ? 'Bistro' : 'Café',
        address: v.address,
        hours: hoursLabel,
        ...(v.utcOffsetMinutes !== undefined ? { utcOffsetMinutes: v.utcOffsetMinutes } : {}),
        ...(Array.isArray(v.weekdayText) && v.weekdayText.length > 0
          ? { weekdayText: v.weekdayText }
          : {}),
        directionsUrl:
          v.directionsUrl ?? buildGoogleDirectionsUrl(v.lat, v.lng, v.venueId, v.name),
        ...(v.verifiedStatus ? { verifiedStatus: v.verifiedStatus } : {}),
        ...(typeof v.isOpenNow === 'boolean' ? { isOpenNow: v.isOpenNow } : {}),
        ...(v.accessibility ? { accessibility: v.accessibility } : {}),
        distanceKm: distKm,
        safetyTag: safetyLabel,
        lat: v.lat,
        lng: v.lng,
        provider: v.provider ?? 'google_places',
        subtitle: `${v.address} · ${hoursLabel}`,
      };
    });

    return { spots, providerStatus: 'AVAILABLE' };
  },

  async createInvite(
    userId: string,
    input: {
      clientProposalId?: string;
      matchId: string;
      spotName: string;
      spotCategory?: string;
      distanceKm?: number;
      scheduledTime: string;
      scheduledFor?: string;
      timezoneOffsetMinutes?: number;
      mode?: 'NOW' | 'LATER';
      activity?: string;
      budgetTier?: string;
      address?: string;
      hours?: string;
      accessibility?: string;
      lat?: number;
      lng?: number;
      provider?: string;
      placeId?: string;
      rescheduleConfirmed?: boolean;
    }
  ) {
    const match = await ensureActiveMatch(input.matchId, userId);
    const recipientId =
      match.users[0] === userId ? match.users[1] : match.users[0];

    // SECURITY: Provider must be 'google_places' if specified.
    if (input.provider !== undefined && input.provider !== 'google_places') {
      throw new BadRequestError(
        'Only Google Places venues are supported.',
        'UNVERIFIED_VENUE'
      );
    }

    // SECURITY: Validate Google Places venue proposals.
    // Only accept verified placeId from Google Places API.
    // Reject: any request without a verified placeId (would allow fabricating venues).
    let verifiedPlace: VerifiedPlace | null = null;
    if (input.placeId) {
      verifiedPlace = await validateGooglePlaceId(input.placeId);
    }

    // SECURITY: A verified Google Place ID is always required.
    if (!verifiedPlace) {
      throw new BadRequestError(
        'A verified Google Place ID is required for all venue proposals.',
        'PLACE_ID_REQUIRED'
      );
    }

    const now = new Date();
    const mode = input.mode ?? 'LATER';
    const scheduledFor = parseScheduledFor(
      input.scheduledFor,
      input.scheduledTime,
      now,
      input.timezoneOffsetMinutes
    );
    const expiresAt = computeInviteExpiresAt(mode, scheduledFor, now);
    verifiedPlace = withScheduledHours(verifiedPlace, scheduledFor);
    const authoritativeCategory = formatSpotCategory(verifiedPlace, input.activity);
    const authoritativeDistanceKm = await computeAuthoritativeDistanceKm(
      userId,
      verifiedPlace.lat,
      verifiedPlace.lng
    );

    const proposalId = input.clientProposalId
      ? createHash('sha256')
          .update(JSON.stringify([input.clientProposalId, match.id, userId]))
          .digest('hex')
          .slice(0, 24)
      : createHash('sha256')
          .update(
            JSON.stringify([
              randomUUID(),
              match.id,
              userId,
              verifiedPlace.placeId,
              scheduledFor.toISOString(),
              mode,
              input.activity,
              input.budgetTier,
            ])
          )
          .digest('hex')
          .slice(0, 24);
    throwIfRequestAborted();
    const createOpKey = `date_create:${proposalId}`;
    const operation = {
      operationKey: createOpKey,
      operationType: 'DATE_CREATE' as const,
      entityId: proposalId,
      matchId: match.id,
      actorId: userId,
      expectedVersion: 0,
      targetVersion: 1,
      targetMatchStatus: 'INVITE_SENT',
    };
    return withDateCreateLock(operation, async (checkOwner) => {
      // An acknowledged write may have lost its HTTP response. Replay the saved
      // result without reopening recovery, changing the match or notifying again.
      if (input.clientProposalId) {
        const previous = await datesRepository.findById(proposalId);
        if (previous) {
          if (previous.status !== 'PENDING' || previous.matchId !== match.id ||
              previous.proposerId !== userId) {
            throw new AppError('This proposal was already handled. Refresh the chat.', 409, 'STALE_PLAN');
          }
          const plan = await datePlanRepository.findByLegacySource('dateinvites', proposalId);
          if (plan && (plan.status !== 'PROPOSED' || plan.version !== 1 ||
              plan.proposerId !== userId || plan.matchId !== match.id)) {
            throw new AppError('This proposal was already handled. Refresh the chat.', 409, 'STALE_PLAN');
          }
          if (plan && match.status === 'INVITE_SENT') {
            return {
              ...previous,
              version: plan.version,
              revisionCount: plan.revisionCount,
              datePlanId: plan.id,
              expiresAt: (plan.expiresAt ?? previous.expiresAt ?? expiresAt).toISOString(),
              scheduledFor: plan.scheduledFor.toISOString(),
            };
          }
        }
      }
      throwIfRequestAborted();
      await checkOwner();
      const recovery = await pendingOperationRepository.upsertPending(operation);
      if (recovery.status !== 'PENDING') {
        throw new AppError('Date creation needs review before retrying.', 409, 'DATE_CREATE_UNRESOLVED');
      }

      let invite;
      try {
        invite = await datesRepository.createInvite({
          matchId: match.id,
          proposerId: userId,
          recipientId,
          spotName: verifiedPlace.name,
          spotCategory: authoritativeCategory,
          distanceKm: authoritativeDistanceKm,
          scheduledTime: input.scheduledTime,
          scheduledFor,
          expiresAt,
          mode,
          ...(input.activity ? { activity: input.activity } : {}),
          ...(input.budgetTier ? { budgetTier: input.budgetTier } : {}),
          ...(verifiedPlace.address ? { address: verifiedPlace.address } : {}),
          ...(verifiedPlace.hours ? { hours: verifiedPlace.hours } : {}),
          ...(verifiedPlace.accessibility ? { accessibility: verifiedPlace.accessibility } : {}),
          ...(verifiedPlace.lat !== undefined ? { lat: verifiedPlace.lat } : {}),
          ...(verifiedPlace.lng !== undefined ? { lng: verifiedPlace.lng } : {}),
          provider: 'google_places',
        }, proposalId);
      } catch (err) {
        const existingInvite = await datesRepository.findById(proposalId).catch(() => 'unknown' as const);
        if (existingInvite === null) {
          await pendingOperationRepository.markReconciled(createOpKey).catch(() => undefined);
        }
        throw err;
      }
      if (invite.status !== 'PENDING' || invite.proposerId !== userId || invite.matchId !== match.id) {
        throw new AppError('This proposal was already handled. Refresh the chat.', 409, 'STALE_PLAN');
      }

      let createdPlan;
      try {
        throwIfRequestAborted();
        await checkOwner();
        createdPlan =
          (await datePlanRepository.findByLegacySource('dateinvites', invite.id)) ??
          (await datePlanRepository.createPlan(
            {
              matchId: match.id,
              users: match.users,
              proposerId: userId,
              scheduledFor,
              expiresAt,
              activity: input.activity ?? authoritativeCategory,
              ...(input.budgetTier ? { budgetTier: input.budgetTier } : {}),
              venue: {
                provider: 'google_places',
                externalId: verifiedPlace.placeId,
                name: verifiedPlace.name,
                ...(verifiedPlace.address ? { address: verifiedPlace.address } : {}),
                ...(verifiedPlace.hours ? { hours: verifiedPlace.hours } : {}),
                ...(verifiedPlace.accessibility ? { accessibility: verifiedPlace.accessibility } : {}),
                ...(verifiedPlace.lat !== undefined ? { lat: verifiedPlace.lat } : {}),
                ...(verifiedPlace.lng !== undefined ? { lng: verifiedPlace.lng } : {}),
              },
              legacySource: 'dateinvites',
              legacySourceId: invite.id,
            },
            true
          ));
      } catch (err) {
        let hasPlan: boolean | 'unknown' = 'unknown';
        try {
          hasPlan = Boolean(await datePlanRepository.findByLegacySource('dateinvites', invite.id));
        } catch {
          hasPlan = 'unknown';
        }
        if (hasPlan === false) {
          let rollbackConfirmed = false;
          try {
            await checkOwner();
            await datesRepository.deletePendingInviteById(invite.id);
            const remaining = await datesRepository.findById(invite.id);
            rollbackConfirmed = !remaining;
          } catch {
            rollbackConfirmed = false;
          }
          if (rollbackConfirmed) {
            await pendingOperationRepository.markReconciled(createOpKey).catch(() => undefined);
          }
        }
        throw err;
      }
      if (createdPlan.status !== 'PROPOSED' || createdPlan.proposerId !== userId ||
          createdPlan.matchId !== match.id || createdPlan.version !== 1) {
        throw new AppError('This proposal was already handled. Refresh the chat.', 409, 'STALE_PLAN');
      }
      throwIfRequestAborted();
      await checkOwner();
      const updatedMatch = await matchesRepository.updateStatusIfActive(match.id, 'INVITE_SENT');
      if (!updatedMatch || updatedMatch.status !== 'INVITE_SENT') {
        throw new ForbiddenError('Match unavailable', 'MATCH_UNAVAILABLE');
      }
      const authoritativeInvite = {
        ...invite,
        version: createdPlan.version,
        revisionCount: createdPlan.revisionCount,
        datePlanId: createdPlan.id,
        expiresAt: (createdPlan.expiresAt ?? expiresAt).toISOString(),
        scheduledFor: createdPlan.scheduledFor.toISOString(),
      };

      await checkOwner();
      if (!(await pendingOperationRepository.completeDateCreate(createOpKey))) {
        return authoritativeInvite;
      }
      emitToMatchAndUsers(match.id, match.users, 'date_invite_updated', {
        matchId: match.id,
        dateInvite: authoritativeInvite,
        matchStatus: 'INVITE_SENT',
      });

      const peerId = match.users.find((id) => id !== userId);
      if (peerId) {
        void Promise.all([
          userRepository.findById(userId),
          userRepository.findById(peerId),
        ])
          .then(([proposerUser, peerUser]) => {
            if (shouldSendNotification(peerUser, 'invites', { matchId: match.id })) {
              return sendExpoPushNotification({
                pushToken: peerUser!.pushToken!,
                title: 'New Date Invitation',
                body: `${proposerUser?.displayName ?? 'Your match'} invited you to ${authoritativeInvite.spotName}.`,
                data: {
                  matchId: match.id,
                  datePlanId: createdPlan.id,
                  notificationType: 'DATE_INVITE',
                },
              });
            }
            return false;
          })
          .catch((err) => {
            logger.warn(
              { ...summarizeErrorForLog(err), matchId: match.id },
              'Failed to dispatch date invite push notification'
            );
          });
      }

      return authoritativeInvite;
    });
  },

  async respondToInvite(
    userId: string,
    dateId: string,
    input: {
      action: 'ACCEPT' | 'DECLINE' | 'RESCHEDULE' | 'CANCEL';
      version?: number;
      scheduledTime?: string;
      scheduledFor?: string;
      timezoneOffsetMinutes?: number;
      spotName?: string;
      spotCategory?: string;
      distanceKm?: number;
      activity?: string;
      budgetTier?: string;
      address?: string;
      hours?: string;
      accessibility?: string;
      lat?: number;
      lng?: number;
      provider?: string;
      placeId?: string;
      rescheduleConfirmed?: boolean;
    }
  ) {
    if (input.action === 'CANCEL') {
      return this.cancelDate(userId, dateId);
    }

    if (input.version === undefined) {
      throw new BadRequestError(
        'Proposal version is required when responding to a date invitation.',
        'VERSION_REQUIRED'
      );
    }

    await expireStaleProposals();

    const inviteBefore = await datesRepository.findById(dateId);
    if (!inviteBefore) {
      throw new NotFoundError('Date invite not found', 'DATE_INVITE_NOT_FOUND');
    }
    // Verify active match & bidirectional blocking BEFORE running any pending reconciliation
    const match = await ensureActiveMatch(inviteBefore.matchId, userId);

    const pendingOp = await pendingOperationRepository.findPendingByEntity(
      'DATE_RESPONSE',
      dateId
    );
    if (pendingOp && pendingOp.actorId === userId) {
      await reconcilePendingDateOperation(pendingOp);
    }

    const invite = (await datesRepository.findById(dateId)) ?? inviteBefore;
    if (invite.status === 'EXPIRED') {
      throw new BadRequestError(
        'This date invitation has expired.',
        'INVITE_EXPIRED'
      );
    }
    const isReschedulingConfirmed =
      input.action === 'RESCHEDULE' &&
      invite.status === 'ACCEPTED' &&
      input.rescheduleConfirmed === true;
    if (!isReschedulingConfirmed) {
      if (invite.proposerId === userId) {
        throw new ForbiddenError(
          'You cannot accept or respond to your own proposal or counterproposal',
          'SELF_APPROVAL_FORBIDDEN'
        );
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
    }

    const activePlan = await datePlanRepository.findByLegacySource('dateinvites', dateId);
    if (!activePlan) {
      throw new BadRequestError(
        'Canonical date plan is missing for this invitation. Please refresh or create a new proposal.',
        'CANONICAL_PLAN_MISSING'
      );
    }

    const matchUsersKey = [...match.users].sort().join(':');
    const planUsersKey = [...activePlan.users].sort().join(':');
    if (activePlan.matchId !== invite.matchId || planUsersKey !== matchUsersKey) {
      throw new BadRequestError(
        'Date plan relationship is inconsistent with this invitation.',
        'CANONICAL_PLAN_CONFLICT'
      );
    }

    if (!isReschedulingConfirmed &&
        (activePlan.status === 'EXPIRED' || (activePlan.expiresAt && activePlan.expiresAt <= new Date()))) {
      throw new BadRequestError('This date invitation has expired.', 'INVITE_EXPIRED');
    }
    if (input.version !== activePlan.version || input.version !== (invite.version ?? 1)) {
      throw new BadRequestError(
        'Date plan has been updated; review the latest version before responding.',
        'STALE_APPROVAL'
      );
    }
    if (!isReschedulingConfirmed) {
      if (activePlan.proposerId === userId) {
        throw new ForbiddenError(
          'You cannot accept your own counterproposal',
          'SELF_APPROVAL_FORBIDDEN'
        );
      }
      if (activePlan.status !== 'PROPOSED' && activePlan.status !== 'COUNTERED') {
        throw new BadRequestError(
          'This date plan has already been handled',
          'INVITE_ALREADY_HANDLED'
        );
      }
    }

    const previousPlanSnapshot = {
      status: activePlan.status,
      version: activePlan.version,
      revisionCount: activePlan.revisionCount ?? 0,
      proposerId: activePlan.proposerId,
      scheduledFor: activePlan.scheduledFor,
      activity: activePlan.activity,
      venue: activePlan.venue,
      ...(activePlan.expiresAt !== undefined ? { expiresAt: activePlan.expiresAt } : {}),
      ...(activePlan.budgetTier !== undefined ? { budgetTier: activePlan.budgetTier } : {}),
      approvals: activePlan.approvals,
    };
    const previousInviteSnapshot = {
      status: invite.status,
      version: invite.version ?? 1,
      proposerId: invite.proposerId,
      recipientId: invite.recipientId,
      scheduledTime: invite.scheduledTime,
    };

    const rollbackPlanSafely = async (
      expectedStatus: 'CONFIRMED' | 'DECLINED' | 'COUNTERED',
      expectedVersion: number
    ) => {
      const restored = await datePlanRepository.rollbackPlanTransition({
        planId: activePlan.id,
        expectedStatus,
        expectedVersion,
        restore: previousPlanSnapshot,
      });
      if (!restored) {
        logger.error(
          {
            planId: activePlan.id,
            expectedStatus,
            expectedVersion,
          },
          'Conditional DatePlan rollback did not restore record; newer version or concurrent change may exist'
        );
      }
      return restored;
    };

    const rollbackInviteAndPlanSafely = async (
      inviteExpectedStatus: 'ACCEPTED' | 'DECLINED' | 'RESCHEDULED',
      inviteExpectedVersion: number,
      planExpectedStatus: 'CONFIRMED' | 'DECLINED' | 'COUNTERED',
      planExpectedVersion: number
    ) => {
      const errors: unknown[] = [];
      try {
        const invOk = await datesRepository.rollbackInviteTransition({
          dateId,
          expectedStatus: inviteExpectedStatus,
          expectedVersion: inviteExpectedVersion,
          restore: previousInviteSnapshot,
        });
        if (!invOk) {
          logger.error(
            { dateId, inviteExpectedStatus, inviteExpectedVersion },
            'Conditional DateInvite rollback did not restore record'
          );
        }
      } catch (rbErr) {
        logger.error(
          { ...summarizeErrorForLog(rbErr), dateId },
          'DateInvite rollback threw an error'
        );
        errors.push(rbErr);
      }
      try {
        await rollbackPlanSafely(planExpectedStatus, planExpectedVersion);
      } catch (rbErr) {
        logger.error(
          { ...summarizeErrorForLog(rbErr), planId: activePlan.id },
          'DatePlan rollback threw an error'
        );
        errors.push(rbErr);
      }
      if (errors.length > 0) {
        throw new Error(
          'Cross-document transition failed and recovery encountered an error'
        );
      }
    };

    const operationKey = `date_resp:${dateId}:v${input.version}:${input.action}`;
    const targetVersion =
      input.action === 'RESCHEDULE' ? activePlan.version + 1 : activePlan.version;
    const targetPlanStatus =
      input.action === 'ACCEPT'
        ? 'CONFIRMED'
        : input.action === 'DECLINE'
          ? 'DECLINED'
          : 'COUNTERED';
    const targetInviteStatus =
      input.action === 'ACCEPT'
        ? 'ACCEPTED'
        : input.action === 'DECLINE'
          ? 'DECLINED'
          : 'RESCHEDULED';
    const targetMatchStatus =
      input.action === 'ACCEPT'
        ? 'CONFIRMED'
        : input.action === 'DECLINE'
          ? 'PENDING_DATE'
          : undefined;

    await pendingOperationRepository.upsertPending({
      operationKey,
      operationType: 'DATE_RESPONSE',
      entityId: dateId,
      matchId: match.id,
      planId: activePlan.id,
      actorId: userId,
      expectedVersion: input.version,
      targetVersion,
      action: input.action,
      targetPlanStatus,
      targetInviteStatus,
      ...(targetMatchStatus ? { targetMatchStatus } : {}),
      ...(input.action === 'RESCHEDULE'
        ? { nextProposerId: userId, nextRecipientId: match.users[0] === userId ? match.users[1] : match.users[0] }
        : {}),
      ...(input.scheduledTime ? { scheduledTime: input.scheduledTime } : {}),
    });

    if (input.action === 'ACCEPT') {
      const proposerApproval = activePlan.approvals[activePlan.proposerId];
      if (!proposerApproval?.approved || proposerApproval.version !== activePlan.version) {
        throw new BadRequestError(
          'Proposer approval for the current version is missing.',
          'MISSING_PROPOSER_APPROVAL'
        );
      }

      let updatedPlan = null;
      try {
        updatedPlan = await datePlanRepository.transitionPlanAtomically({
          planId: activePlan.id,
          expectedVersion: input.version,
          allowedStatuses: ['PROPOSED', 'COUNTERED'],
          excludeProposerId: userId,
          set: {
            status: 'CONFIRMED',
            approvals: {
              ...activePlan.approvals,
              [userId]: {
                approved: true,
                version: activePlan.version,
                approvedAt: new Date(),
              },
            },
          },
        });
      } catch (err) {
        const currentPlan = await datePlanRepository.findById(activePlan.id).catch(() => null);
        if (
          currentPlan &&
          currentPlan.status === 'CONFIRMED' &&
          currentPlan.version === input.version &&
          currentPlan.approvals[userId]?.approved === true &&
          currentPlan.approvals[userId]?.version === input.version
        ) {
          updatedPlan = currentPlan;
        } else {
          throw err;
        }
      }
      if (!updatedPlan) {
        throw new BadRequestError(
          'Date plan has already been updated or handled; review the latest version.',
          'STALE_APPROVAL'
        );
      }

      let updatedInvite = null;
      try {
        updatedInvite = await datesRepository.transitionInviteAtomically({
          dateId,
          expectedVersion: input.version,
          actorId: userId,
          allowedStatuses: isReschedulingConfirmed
          ? ['PENDING', 'RESCHEDULED', 'ACCEPTED']
          : ['PENDING', 'RESCHEDULED'],
          nextStatus: 'ACCEPTED',
        });
      } catch (err) {
        // Distinguish committed vs not-committed vs UNKNOWN (failed verification read)
        const inviteRead = await readChecked(() => datesRepository.findById(dateId));
        if (!inviteRead.ok) {
          // Outcome UNKNOWN: keep durable PendingOperation PENDING; do NOT blindly roll back!
          throw err;
        }
        const currentInvite = inviteRead.value;
        if (
          currentInvite &&
          currentInvite.status === 'ACCEPTED' &&
          (currentInvite.version ?? 1) === updatedPlan.version
        ) {
          updatedInvite = currentInvite;
        } else {
          try {
            await rollbackPlanSafely('CONFIRMED', updatedPlan.version);
            await pendingOperationRepository.markReconciled(operationKey);
          } catch (rbErr) {
            logger.error(
              { ...summarizeErrorForLog(rbErr), planId: activePlan.id },
              'DatePlan rollback failed after DateInvite write exception'
            );
            throw rbErr;
          }
          throw err;
        }
      }
      if (!updatedInvite) {
        await rollbackPlanSafely('CONFIRMED', updatedPlan.version);
        await pendingOperationRepository.markReconciled(operationKey);
        throw new BadRequestError(
          'Date invite has already been updated or handled; review the latest version.',
          'STALE_APPROVAL'
        );
      }

      let updatedMatch;
      try {
        updatedMatch = await matchesRepository.updateStatus(
          match.id,
          'CONFIRMED',
          { confirmedAt: new Date() }
        );
      } catch (err) {
        const matchRead = await readChecked(() => matchesRepository.findById(match.id));
        if (!matchRead.ok) {
          // Outcome UNKNOWN: keep durable PendingOperation PENDING; do NOT blindly roll back!
          throw err;
        }
        const currentMatch = matchRead.value;
        if (currentMatch && currentMatch.status === 'CONFIRMED') {
          updatedMatch = currentMatch;
        } else {
          await rollbackInviteAndPlanSafely(
            'ACCEPTED',
            updatedInvite.version,
            'CONFIRMED',
            updatedPlan.version
          );
          await pendingOperationRepository.markReconciled(operationKey);
          throw err;
        }
      }

      await pendingOperationRepository.markReconciled(operationKey);

      const authoritativeInvite = {
        ...updatedInvite,
        version: updatedPlan.version,
        datePlanId: updatedPlan.id,
      };

      emitToMatchAndUsers(match.id, match.users, 'date_invite_updated', {
        matchId: match.id,
        dateInvite: authoritativeInvite,
        matchStatus: 'CONFIRMED',
      });

      return { dateInvite: authoritativeInvite, match: updatedMatch };
    }

    if (input.action === 'DECLINE') {
      let updatedPlan = null;
      try {
        updatedPlan = await datePlanRepository.transitionPlanAtomically({
          planId: activePlan.id,
          expectedVersion: input.version,
          allowedStatuses: ['PROPOSED', 'COUNTERED'],
          excludeProposerId: userId,
          set: { status: 'DECLINED' },
        });
      } catch (err) {
        const currentPlan = await datePlanRepository.findById(activePlan.id).catch(() => null);
        if (
          currentPlan &&
          currentPlan.status === 'DECLINED' &&
          currentPlan.version === input.version
        ) {
          updatedPlan = currentPlan;
        } else {
          throw err;
        }
      }
      if (!updatedPlan) {
        throw new BadRequestError(
          'Date plan has already been updated or handled; review the latest version.',
          'STALE_APPROVAL'
        );
      }

      let updatedInvite = null;
      try {
        updatedInvite = await datesRepository.transitionInviteAtomically({
          dateId,
          expectedVersion: input.version,
          actorId: userId,
          allowedStatuses: isReschedulingConfirmed
          ? ['PENDING', 'RESCHEDULED', 'ACCEPTED']
          : ['PENDING', 'RESCHEDULED'],
          nextStatus: 'DECLINED',
        });
      } catch (err) {
        const inviteRead = await readChecked(() => datesRepository.findById(dateId));
        if (!inviteRead.ok) {
          throw err;
        }
        const currentInvite = inviteRead.value;
        if (
          currentInvite &&
          currentInvite.status === 'DECLINED' &&
          (currentInvite.version ?? 1) === updatedPlan.version
        ) {
          updatedInvite = currentInvite;
        } else {
          try {
            await rollbackPlanSafely('DECLINED', updatedPlan.version);
            await pendingOperationRepository.markReconciled(operationKey);
          } catch (rbErr) {
            logger.error(
              { ...summarizeErrorForLog(rbErr), planId: activePlan.id },
              'DatePlan rollback failed after DECLINE write exception'
            );
            throw rbErr;
          }
          throw err;
        }
      }
      if (!updatedInvite) {
        await rollbackPlanSafely('DECLINED', updatedPlan.version);
        await pendingOperationRepository.markReconciled(operationKey);
        throw new BadRequestError(
          'Date invite has already been updated or handled; review the latest version.',
          'STALE_APPROVAL'
        );
      }

      let updatedMatch;
      try {
        updatedMatch = await matchesRepository.updateStatus(
          match.id,
          'PENDING_DATE'
        );
      } catch (err) {
        const matchRead = await readChecked(() => matchesRepository.findById(match.id));
        if (!matchRead.ok) {
          throw err;
        }
        const currentMatch = matchRead.value;
        if (currentMatch && currentMatch.status === 'PENDING_DATE') {
          updatedMatch = currentMatch;
        } else {
          await rollbackInviteAndPlanSafely(
            'DECLINED',
            updatedInvite.version,
            'DECLINED',
            updatedPlan.version
          );
          await pendingOperationRepository.markReconciled(operationKey);
          throw err;
        }
      }

      await pendingOperationRepository.markReconciled(operationKey);

      const authoritativeInvite = {
        ...updatedInvite,
        version: updatedPlan.version,
        datePlanId: updatedPlan.id,
      };

      emitToMatchAndUsers(match.id, match.users, 'date_invite_updated', {
        matchId: match.id,
        dateInvite: authoritativeInvite,
        matchStatus: 'PENDING_DATE',
      });

      return { dateInvite: authoritativeInvite, match: updatedMatch };
    }

    // RESCHEDULE: enforce PD-009 revision limit (max 3), atomic version increment, swap proposer/recipient, reset stale approvals
    if ((activePlan.revisionCount ?? 0) >= MAX_COUNTER_REVISIONS) {
      throw new BadRequestError(
        `Maximum of ${MAX_COUNTER_REVISIONS} counterproposals reached for this date.`,
        'MAX_REVISIONS_EXCEEDED'
      );
    }

    const otherUserId =
      match.users[0] === userId ? match.users[1] : match.users[0];
    const nextVersion = activePlan.version + 1;
    const now = new Date();
    const preserveTime = input.scheduledFor &&
      Date.parse(input.scheduledFor) === activePlan.scheduledFor.getTime() &&
      input.scheduledTime === invite.scheduledTime;
    const nextScheduledFor =
      !preserveTime && (input.scheduledFor || input.scheduledTime)
        ? parseScheduledFor(
            input.scheduledFor,
            input.scheduledTime,
            now,
            input.timezoneOffsetMinutes
          )
        : activePlan.scheduledFor;
    if (nextScheduledFor <= now) {
      throw new BadRequestError('Choose a future time.', 'INVALID_SCHEDULED_TIME');
    }
    const mode = invite.mode ?? 'LATER';
    const nextExpiresAt = computeInviteExpiresAt(mode, nextScheduledFor, now);

    // Provider must be 'google_places' if specified
    if (input.provider !== undefined && input.provider !== 'google_places') {
      throw new BadRequestError(
        'Only Google Places venues are supported.',
        'UNVERIFIED_VENUE'
      );
    }

    // Validate the placeId against Google Places API if provided for counterproposal
    let verifiedPlaceForCounter: VerifiedPlace | null = null;
    if (input.placeId) {
      verifiedPlaceForCounter = withScheduledHours(await validateGooglePlaceId(input.placeId), nextScheduledFor);
    } else if (nextScheduledFor.getTime() !== activePlan.scheduledFor.getTime() && activePlan.venue.provider === 'google_places') {
      verifiedPlaceForCounter = withScheduledHours(await validateGooglePlaceId(activePlan.venue.externalId), nextScheduledFor);
    }

    // SECURITY: When proposing a new venue (input.spotName), we must verify it via Google Places.
    // No fallback to manual data is allowed - that would allow fabricating venues.
    if (input.spotName && !verifiedPlaceForCounter) {
      throw new BadRequestError(
        'A verified Google Place ID is required when proposing a new venue.',
        'PLACE_ID_REQUIRED'
      );
    }

    const counterSpotCategory =
      input.spotName && verifiedPlaceForCounter
        ? formatSpotCategory(verifiedPlaceForCounter, input.activity ?? invite.activity)
        : undefined;
    const counterDistanceKm =
      input.spotName && verifiedPlaceForCounter
        ? await computeAuthoritativeDistanceKm(
            userId,
            verifiedPlaceForCounter.lat,
            verifiedPlaceForCounter.lng
          )
        : undefined;

    const nextVenue: Venue = {
      ...activePlan.venue,
      ...(verifiedPlaceForCounter ? { hours: verifiedPlaceForCounter.hours } : {}),
      ...(input.spotName && verifiedPlaceForCounter
        ? {
            name: verifiedPlaceForCounter.name,
            provider: 'google_places',
            externalId: verifiedPlaceForCounter.placeId,
            address: verifiedPlaceForCounter.address,
            hours: verifiedPlaceForCounter.hours,
            accessibility: verifiedPlaceForCounter.accessibility,
            lat: verifiedPlaceForCounter.lat,
            lng: verifiedPlaceForCounter.lng,
          }
        : {}),
    };

    let updatedPlan = null;
    try {
      updatedPlan = await datePlanRepository.transitionPlanAtomically({
        planId: activePlan.id,
        expectedVersion: input.version,
        allowedStatuses: isReschedulingConfirmed
          ? ['PROPOSED', 'COUNTERED', 'CONFIRMED']
          : ['PROPOSED', 'COUNTERED'],
        ...(isReschedulingConfirmed ? {} : { excludeProposerId: userId }),
        incrementVersion: true,
        incrementRevisionCount: true,
        set: {
          status: 'COUNTERED',
          proposerId: userId,
          scheduledFor: nextScheduledFor,
          expiresAt: nextExpiresAt,
          ...(input.activity ? { activity: input.activity } : {}),
          ...(input.budgetTier ? { budgetTier: input.budgetTier } : {}),
          venue: nextVenue,
          approvals: {
            [userId]: {
              approved: true,
              version: nextVersion,
              approvedAt: now,
            },
          },
        },
      });
    } catch (err) {
      const currentPlan = await datePlanRepository.findById(activePlan.id).catch(() => null);
      if (
        currentPlan &&
        currentPlan.status === 'COUNTERED' &&
        currentPlan.version === nextVersion &&
        currentPlan.proposerId === userId
      ) {
        updatedPlan = currentPlan;
      } else {
        throw err;
      }
    }
    if (!updatedPlan) {
      throw new BadRequestError(
        'Date plan has already been updated or handled; review the latest version.',
        'STALE_APPROVAL'
      );
    }

    let updatedInvite = null;
    try {
      updatedInvite = await datesRepository.transitionInviteAtomically({
        dateId,
        expectedVersion: input.version,
        actorId: userId,
        allowedStatuses: isReschedulingConfirmed
          ? ['PENDING', 'RESCHEDULED', 'ACCEPTED']
          : ['PENDING', 'RESCHEDULED'],
        nextStatus: 'RESCHEDULED',
        nextProposerId: userId,
        nextRecipientId: otherUserId,
        ...(input.scheduledTime ? { scheduledTime: input.scheduledTime } : {}),
        scheduledFor: nextScheduledFor,
        expiresAt: nextExpiresAt,
        ...(input.spotName && verifiedPlaceForCounter
          ? {
              spotName: verifiedPlaceForCounter.name,
              ...(counterSpotCategory ? { spotCategory: counterSpotCategory } : {}),
              ...(counterDistanceKm !== undefined ? { distanceKm: counterDistanceKm } : {}),
            }
          : {}),
        ...(input.activity ? { activity: input.activity } : {}),
        ...(input.budgetTier ? { budgetTier: input.budgetTier } : {}),
        ...(verifiedPlaceForCounter?.address ? { address: verifiedPlaceForCounter.address } : {}),
        ...(verifiedPlaceForCounter?.hours ? { hours: verifiedPlaceForCounter.hours } : {}),
        ...(verifiedPlaceForCounter?.accessibility ? { accessibility: verifiedPlaceForCounter.accessibility } : {}),
        ...(verifiedPlaceForCounter?.lat !== undefined ? { lat: verifiedPlaceForCounter.lat } : {}),
        ...(verifiedPlaceForCounter?.lng !== undefined ? { lng: verifiedPlaceForCounter.lng } : {}),
        ...(verifiedPlaceForCounter?.provider ? { provider: verifiedPlaceForCounter.provider } : { provider: 'google_places' }),
        incrementVersion: true,
        allowAnyParticipant: isReschedulingConfirmed,
      });
    } catch (err) {
      const inviteRead = await readChecked(() => datesRepository.findById(dateId));
      if (!inviteRead.ok) {
        throw err;
      }
      const currentInvite = inviteRead.value;
      if (
        currentInvite &&
        currentInvite.status === 'RESCHEDULED' &&
        (currentInvite.version ?? 1) === updatedPlan.version &&
        currentInvite.proposerId === userId
      ) {
        updatedInvite = currentInvite;
      } else {
        try {
          await rollbackPlanSafely('COUNTERED', updatedPlan.version);
          await pendingOperationRepository.markReconciled(operationKey);
        } catch (rbErr) {
          logger.error(
            { ...summarizeErrorForLog(rbErr), planId: activePlan.id },
            'DatePlan rollback failed after RESCHEDULE write exception'
          );
          throw rbErr;
        }
        throw err;
      }
    }
    if (!updatedInvite) {
      await rollbackPlanSafely('COUNTERED', updatedPlan.version);
      await pendingOperationRepository.markReconciled(operationKey);
      throw new BadRequestError(
        'Date invite has already been updated or handled; review the latest version.',
        'STALE_APPROVAL'
      );
    }
    if (isReschedulingConfirmed) {
      await meetupsRepository.cancelByMatchId(match.id);
    }

    await pendingOperationRepository.markReconciled(operationKey);

    const authoritativeInvite = {
      ...updatedInvite,
      version: updatedPlan.version,
      revisionCount: updatedPlan.revisionCount,
      datePlanId: updatedPlan.id,
      expiresAt: nextExpiresAt.toISOString(),
      scheduledFor: nextScheduledFor.toISOString(),
    };

    emitToMatchAndUsers(match.id, match.users, 'date_invite_updated', {
      matchId: match.id,
      dateInvite: authoritativeInvite,
      matchStatus: match.status,
    });

    return { dateInvite: authoritativeInvite, match };
  },

  async cancelDate(userId: string, dateId: string) {
    const invite = await datesRepository.findById(dateId);
    if (!invite) {
      throw new NotFoundError('Date invite not found', 'DATE_INVITE_NOT_FOUND');
    }
    const match = await ensureActiveMatch(invite.matchId, userId);
    if (invite.proposerId !== userId && invite.recipientId !== userId) {
      throw new ForbiddenError('Not authorized for this date', 'FORBIDDEN');
    }
    if (invite.status === 'CANCELLED') {
      return { dateInvite: invite, match };
    }
    if (invite.status === 'EXPIRED' || invite.status === 'DECLINED') {
      throw new BadRequestError(
        'This date has already ended or expired',
        'INVITE_ALREADY_HANDLED'
      );
    }

    const plan = await datePlanRepository.findByLegacySource('dateinvites', dateId);
    if (plan && ['PROPOSED', 'COUNTERED', 'CONFIRMED'].includes(plan.status)) {
      const cancelled = await datePlanRepository.transitionPlanAtomically({
        planId: plan.id,
        expectedVersion: plan.version,
        allowedStatuses: ['PROPOSED', 'COUNTERED', 'CONFIRMED'],
        set: { status: 'CANCELLED', needsSync: true },
      });
      if (!cancelled) throw new AppError('Refresh the date and retry.', 409, 'STALE_PLAN');
    } else if (plan && plan.status !== 'CANCELLED') {
      throw new BadRequestError('This date has ended.', 'INVITE_ALREADY_HANDLED');
    }
    await safetyRepository.revokePlanLinks(match.id, plan?.id ?? dateId);

    const updatedInvite =
      (await datesRepository.updateInvite(dateId, { status: 'CANCELLED' })) ??
      invite;

    await meetupsRepository.cancelByMatchId(match.id);

    const updatedMatch =
      match.status === 'CONFIRMED' || match.status === 'INVITE_SENT'
        ? (await matchesRepository.updateStatusIfActive(match.id, 'PENDING_DATE')) ?? match
        : match;

    const authoritativeInvite = {
      ...updatedInvite,
      version: plan?.version ?? updatedInvite.version,
      ...(plan ? { datePlanId: plan.id } : {}),
    };

    emitToMatchAndUsers(match.id, match.users, 'date_invite_updated', {
      matchId: match.id,
      dateInvite: authoritativeInvite,
      matchStatus: updatedMatch.status,
    });

    if (plan) await datePlanRepository.finishSync(plan.id);
    return { dateInvite: authoritativeInvite, match: updatedMatch };
  },

  async getDateDetails(userId: string, dateId: string) {
    await expireStaleProposals();
    const invite = await datesRepository.findById(dateId);
    if (!invite) {
      throw new NotFoundError('Date not found', 'DATE_INVITE_NOT_FOUND');
    }
    const match = await ensureActiveMatch(invite.matchId, userId);
    const peerId = match.users[0] === userId ? match.users[1] : match.users[0];
    const [plan, peer, meetup] = await Promise.all([
      datePlanRepository.findByLegacySource('dateinvites', dateId),
      userRepository.findById(peerId),
      meetupsRepository.findActiveByMatchId(match.id),
    ]);

    const arrivalStatuses = plan?.arrivalStatus ?? {};
    const myArrivalEntry = arrivalStatuses[userId];
    const peerArrivalEntry = arrivalStatuses[peerId];

    return {
      dateInvite: {
        ...invite,
        version: plan?.version ?? invite.version,
        revisionCount: plan?.revisionCount ?? 0,
        ...(plan ? { datePlanId: plan.id } : {}),
        ...(plan?.expiresAt ? { expiresAt: plan.expiresAt.toISOString() } : {}),
        ...(plan?.venue.externalId ? { placeId: plan.venue.externalId } : {}),
        ...(plan?.scheduledFor ? { scheduledFor: plan.scheduledFor.toISOString() } : {}),
      },
      bothApproved: plan?.status === 'CONFIRMED' && invite.status === 'ACCEPTED',
      dateModeActive: meetup?.status === 'DATE_MODE_ACTIVE',
      meetupId: meetup?.id ?? null,
      dateModeSessionId: meetup?.dateModeSessionId ?? null,
      dateModeStatus: meetup?.status ?? null,
      startedAt: meetup?.activatedAt?.toISOString() ?? null,
      arrivalStatuses: Object.fromEntries(
        Object.entries(arrivalStatuses).map(([uid, entry]) => [
          uid,
          {
            status: entry.status as ArrivalStatus,
            updatedAt:
              entry.updatedAt instanceof Date
                ? entry.updatedAt.toISOString()
                : String(entry.updatedAt),
          },
        ])
      ),
      myArrivalStatus: (myArrivalEntry?.status as ArrivalStatus | undefined) ?? 'NONE',
      peerArrivalStatus: (peerArrivalEntry?.status as ArrivalStatus | undefined) ?? 'NONE',
      peer: {
        id: peerId,
        name: peer?.displayName ?? 'Match',
      },
    };
  },

  async getUpcomingDates(userId: string) {
    await expireStaleProposals();
    const [plans, blockedIds] = await Promise.all([
      datePlanRepository.findForUser(userId),
      safetyRepository.getAllBlockedPeerIds(userId),
    ]);
    const blockedSet = new Set(blockedIds);

    const activePlans = plans.filter((p) =>
      ['PROPOSED', 'COUNTERED', 'CONFIRMED'].includes(p.status)
    );

    const items = await Promise.all(
      activePlans.map(async (plan) => {
        const peerId = plan.users[0] === userId ? plan.users[1] : plan.users[0];
        if (blockedSet.has(peerId)) return null;
        const match = await matchesRepository.findById(plan.matchId);
        if (!match || match.status === 'UNMATCHED' || match.status === 'EXPIRED') {
          return null;
        }
        const [peer, invite, meetup] = await Promise.all([
          userRepository.findById(peerId),
          plan.legacySource === 'dateinvites' && plan.legacySourceId
            ? datesRepository.findById(plan.legacySourceId)
            : Promise.resolve(null),
          meetupsRepository.findActiveByMatchId(plan.matchId),
        ]);
        if (!peer || !peer.isActive || peer.deletedAt) return null;

        return {
          planId: plan.id,
          dateId: invite?.id ?? plan.legacySourceId ?? plan.id,
          matchId: plan.matchId,
          status: plan.status,
          inviteStatus: invite?.status ?? (plan.status === 'CONFIRMED' ? 'ACCEPTED' : 'PENDING'),
          bothApproved: plan.status === 'CONFIRMED',
          dateModeActive: meetup?.status === 'DATE_MODE_ACTIVE',
          meetupId: meetup?.id ?? null,
          dateModeSessionId: meetup?.dateModeSessionId ?? null,
          dateModeStatus: meetup?.status ?? null,
          startedAt: meetup?.activatedAt?.toISOString() ?? null,
          version: plan.version,
          revisionCount: plan.revisionCount ?? 0,
          proposerId: plan.proposerId,
          mode: invite?.mode ?? 'LATER',
          activity: plan.activity,
          budgetTier: plan.budgetTier ?? invite?.budgetTier ?? '$$',
          scheduledFor: plan.scheduledFor.toISOString(),
          scheduledTime: invite?.scheduledTime ?? plan.scheduledFor.toLocaleString(),
          ...(plan.expiresAt ? { expiresAt: plan.expiresAt.toISOString() } : {}),
          venue: plan.venue,
          distanceKm: invite?.distanceKm ?? 1.0,
          peer: {
            id: peer.id,
            name: peer.displayName ?? 'Match',
            age: peer.dateOfBirth
              ? Math.floor((Date.now() - new Date(peer.dateOfBirth).getTime()) / (365.25 * 24 * 60 * 60 * 1000))
              : null,
            city: peer.prompts?.about_me?.livesIn,
          },
        };
      })
    );

    const filtered = items
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort(
        (a, b) =>
          new Date(a.scheduledFor).getTime() - new Date(b.scheduledFor).getTime()
      );

    return { dates: filtered };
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

    if (status === 'NEED_A_CALL') {
      // Fake Call is a purely local client-side action; never create a safety/SOS event or claim contact notification.
      return { status, urgent: false };
    }

    if (status === 'SOS') {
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

  async getDateHistory(userId: string) {
    await expireStaleProposals();
    const plans = await datePlanRepository.findForUser(userId);
    const historicalPlans = plans.filter((p) =>
      ['COMPLETED', 'CANCELLED', 'EXPIRED', 'NO_SHOW'].includes(p.status)
    );

    const feedbackKeys = new Set<string>();
    if (!isDatabaseEnabled()) {
      for (const fb of mockDateFeedbacks.values()) {
        if (fb.userId === userId) feedbackKeys.add(fb.dateKey);
      }
    } else {
      const fbs = await DateFeedbackModel.find({ userId }).select('dateKey').lean();
      for (const fb of fbs) {
        feedbackKeys.add((fb as any).dateKey);
      }
    }

    const items = await Promise.all(
      historicalPlans.map(async (plan) => {
        const peerId = plan.users[0] === userId ? plan.users[1] : plan.users[0];
        const [peer, invite, match] = await Promise.all([
          userRepository.findById(peerId),
          plan.legacySource === 'dateinvites' && plan.legacySourceId
            ? datesRepository.findById(plan.legacySourceId)
            : Promise.resolve(null),
          matchesRepository.findById(plan.matchId),
        ]);
        const myFeedbackSubmitted =
          feedbackKeys.has(plan.id) ||
          (invite ? feedbackKeys.has(invite.id) || invite.feedbacks.some((f) => f.userId === userId) : false);

        const derivedStatus =
          plan.status === 'EXPIRED' && invite?.status === 'ACCEPTED'
            ? 'NO_SHOW'
            : plan.status;

        return {
          planId: plan.id,
          dateId: invite?.id ?? plan.legacySourceId ?? plan.id,
          matchId: plan.matchId,
          matchStatus: match?.status ?? null,
          peerUserId: peerId,
          peerName: peer?.displayName ?? 'Match',
          spotName: plan.venue.name,
          activity: plan.activity,
          budgetTier: plan.budgetTier ?? invite?.budgetTier ?? '$$',
          scheduledFor: plan.scheduledFor.toISOString(),
          scheduledTime: invite?.scheduledTime ?? plan.scheduledFor.toISOString(),
          status: derivedStatus,
          myFeedbackSubmitted,
          canLeaveFeedback: plan.status === 'COMPLETED' && !myFeedbackSubmitted,
          canReport: true,
        };
      })
    );

    return items.sort(
      (a, b) => new Date(b.scheduledFor).getTime() - new Date(a.scheduledFor).getTime()
    );
  },

  async submitFeedback(
    userId: string,
    dateId: string,
    input: {
      meetAgain?: MeetAgainChoice;
      wouldMeetAgain?: boolean;
      respectful?: boolean;
      vibeRating?: string;
      notes?: string;
    }
  ) {
    let invite = await datesRepository.findById(dateId);
    let plan = invite
      ? await datePlanRepository.findByLegacySource('dateinvites', invite.id)
      : await datePlanRepository.findById(dateId);
    let meetup = await meetupsRepository.findById(dateId);

    if (!invite && meetup) {
      if (!meetup.users.includes(userId)) {
        throw new ForbiddenError('Not authorized for this date', 'FORBIDDEN');
      }
      plan = meetup.datePlanId
        ? await datePlanRepository.findById(meetup.datePlanId)
        : (await datePlanRepository.findForUser(userId)).find(
            (p) => p.matchId === meetup!.matchId && p.legacySource === 'dateinvites' && p.legacySourceId
          ) ?? null;
      if (plan?.legacySource === 'dateinvites' && plan.legacySourceId) {
        invite = await datesRepository.findById(plan.legacySourceId);
      }
    }

    if (!invite && !plan && !meetup) {
      throw new NotFoundError('Date not found', 'DATE_INVITE_NOT_FOUND');
    }

    const participants: string[] = invite
      ? [invite.proposerId, invite.recipientId]
      : plan
        ? plan.users
        : meetup!.users;
    if (!participants.includes(userId)) {
      throw new ForbiddenError('Not authorized for this date', 'FORBIDDEN');
    }

    if (!meetup && plan) {
      meetup = await meetupsRepository.findByDatePlanId(plan.id).catch(() => null);
    }

    const isCompleted =
      plan?.status === 'COMPLETED' || meetup?.status === 'COMPLETED';
    if (!isCompleted) {
      throw new BadRequestError(
        'Private feedback can only be submitted after a date is completed',
        'DATE_NOT_COMPLETED'
      );
    }

    const dateKey = plan?.id ?? invite?.id ?? meetup!.id;
    const meetAgain: MeetAgainChoice =
      input.meetAgain ?? (input.wouldMeetAgain ? 'YES' : 'NO');
    const wouldMeetAgain = meetAgain === 'YES';
    const respectful =
      input.respectful !== undefined
        ? input.respectful
        : input.vibeRating !== 'Not a match';
    const vibeRating =
      input.vibeRating ?? (respectful ? 'Respectful' : 'Not respectful');

    if (!isDatabaseEnabled()) {
      const key = `${dateKey}:${userId}`;
      if (mockDateFeedbacks.has(key)) {
        throw new ConflictError(
          'You have already submitted private feedback for this date',
          'FEEDBACK_ALREADY_SUBMITTED'
        );
      }
      mockDateFeedbacks.set(key, {
        dateKey,
        userId,
        meetAgain,
        wouldMeetAgain,
        respectful,
        vibeRating,
        ...(input.notes ? { notes: input.notes } : {}),
        createdAt: new Date(),
      });
    } else {
      try {
        await DateFeedbackModel.create({
          dateKey,
          ...(plan ? { datePlanId: plan.id } : {}),
          ...(invite ? { dateInviteId: invite.id } : {}),
          ...(meetup ? { meetupId: meetup.id } : {}),
          userId,
          meetAgain,
          wouldMeetAgain,
          respectful,
          vibeRating,
          ...(input.notes ? { notes: input.notes } : {}),
        });
      } catch (err: any) {
        if (err?.code === 11000) {
          throw new ConflictError(
            'You have already submitted private feedback for this date',
            'FEEDBACK_ALREADY_SUBMITTED'
          );
        }
        throw err;
      }
    }

    if (invite) {
      await datesRepository.addFeedback(invite.id, {
        userId,
        wouldMeetAgain,
        vibeRating,
        ...(input.notes ? { notes: input.notes } : {}),
        createdAt: new Date(),
      });
    }
    if (meetup) {
      await meetupsRepository.updateFeedback(meetup.id, { wouldMeetAgain });
    }

    return {
      recorded: true,
      dateKey,
      meetAgain,
      wouldMeetAgain,
      respectful,
    };
  },

  async updateArrivalStatus(
    userId: string,
    dateId: string,
    input: { status: ArrivalStatus }
  ) {
    const invite = await datesRepository.findById(dateId);
    if (!invite) {
      throw new NotFoundError('Date not found', 'DATE_INVITE_NOT_FOUND');
    }
    if (invite.proposerId !== userId && invite.recipientId !== userId) {
      throw new ForbiddenError('Not authorized for this date', 'FORBIDDEN');
    }

    // Validate active match and blocking BEFORE any database write
    const match = await ensureActiveMatch(invite.matchId, userId);

    const plan = await datePlanRepository.findByLegacySource('dateinvites', dateId);
    if (!plan || plan.status !== 'CONFIRMED' || invite.status !== 'ACCEPTED') {
      throw new BadRequestError(
        'Arrival status can only be updated for confirmed dates.',
        'INVALID_DATE_STATUS'
      );
    }

    // Check per-user duplicate submission protection using canonical DatePlan.arrivalStatus[userId]
    const existingUserEntry = plan.arrivalStatus?.[userId];
    if (existingUserEntry?.status === input.status) {
      return {
        status: input.status,
        duplicate: true,
        arrivalStatuses: plan.arrivalStatus,
      };
    }

    // Persist atomically per-user on canonical DatePlan.arrivalStatus[userId] while enforcing CONFIRMED + participant + non-duplicate
    const updatedPlan = await datePlanRepository.setArrivalStatus(
      plan.id,
      userId,
      input.status
    );
    if (!updatedPlan) {
      const latestPlan = await datePlanRepository.findById(plan.id);
      if (
        latestPlan &&
        latestPlan.status === 'CONFIRMED' &&
        latestPlan.users.includes(userId) &&
        latestPlan.arrivalStatus?.[userId]?.status === input.status
      ) {
        return {
          status: input.status,
          duplicate: true,
          arrivalStatuses: latestPlan.arrivalStatus,
        };
      }
      throw new BadRequestError(
        'Arrival status can only be updated for confirmed dates.',
        'INVALID_DATE_STATUS'
      );
    }

    const timestamp = new Date().toISOString();

    // Emit real-time arrival status update to both users
    emitToMatchAndUsers(match.id, match.users, 'arrival_status_updated', {
      matchId: match.id,
      dateId,
      userId,
      status: input.status,
      timestamp,
    });

    return {
      status: input.status,
      duplicate: false,
      arrivalStatuses: updatedPlan.arrivalStatus,
    };
  },

  async getDirections(
    userId: string,
    dateId: string,
    input: { originLat: number; originLng: number; travelMode?: 'DRIVING' | 'WALKING' | 'TRANSIT' | 'BICYCLING'; arrivalTime?: string }
  ): Promise<RouteResult & {
    venue: {
      name: string;
      address?: string;
      lat: number;
      lng: number;
      placeId?: string;
      directionsUrl: string;
    };
  }> {
    const invite = await datesRepository.findById(dateId);
    if (!invite) {
      throw new NotFoundError('Date not found', 'DATE_INVITE_NOT_FOUND');
    }
    if (invite.proposerId !== userId && invite.recipientId !== userId) {
      throw new ForbiddenError('Not authorized for this date', 'FORBIDDEN');
    }

    await ensureActiveMatch(invite.matchId, userId);

    const plan = await datePlanRepository.findByLegacySource('dateinvites', dateId);
    if (!plan || plan.status !== 'CONFIRMED' || invite.status !== 'ACCEPTED') {
      throw new BadRequestError(
        'Directions are only available for confirmed dates.',
        'DATE_NOT_CONFIRMED'
      );
    }
    if (
      typeof plan.venue.lat !== 'number' ||
      !Number.isFinite(plan.venue.lat) ||
      plan.venue.lat < -90 ||
      plan.venue.lat > 90 ||
      typeof plan.venue.lng !== 'number' ||
      !Number.isFinite(plan.venue.lng) ||
      plan.venue.lng < -180 ||
      plan.venue.lng > 180
    ) {
      throw new BadRequestError('Venue location not available for this date', 'VENUE_LOCATION_MISSING');
    }

    const arrivalTime = input.arrivalTime ? new Date(input.arrivalTime) : plan.scheduledFor;

    const route = await routesService.computeRoute({
      originLat: input.originLat,
      originLng: input.originLng,
      destinationLat: plan.venue.lat,
      destinationLng: plan.venue.lng,
      destinationPlaceId: plan.venue.externalId,
      travelMode: input.travelMode ?? 'DRIVING',
      arrivalTime,
    });

    return {
      ...route,
      venue: {
        name: plan.venue.name,
        ...(plan.venue.address ? { address: plan.venue.address } : {}),
        lat: plan.venue.lat,
        lng: plan.venue.lng,
        ...(plan.venue.externalId ? { placeId: plan.venue.externalId } : {}),
        directionsUrl: buildGoogleDirectionsUrl(
          plan.venue.lat,
          plan.venue.lng,
          plan.venue.externalId,
          plan.venue.name
        ),
      },
    };
  },
};
