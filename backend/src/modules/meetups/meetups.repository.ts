import { randomUUID } from 'node:crypto';
import { isDatabaseEnabled } from '../../config/database.js';
import { MeetupModel } from './meetup.model.js';

export type MeetupStatus =
  | 'PENDING_CONFIRMATION'
  | 'CONFIRMED'
  | 'DATE_MODE_ACTIVE'
  | 'COMPLETED'
  | 'CANCELLED';

export type ParticipantCheckInStatus = 'PENDING' | 'ALL_GOOD' | 'NEED_HELP' | 'UNANSWERED';

export interface ParticipantCheckInEntry {
  status: ParticipantCheckInStatus;
  respondedAt?: Date;
  dueAt?: Date;
  nextDueAt?: Date;
  dueNotifiedAt?: Date;
  reminderSentAt?: Date;
  reminderPushDeliveredAt?: Date;
  reminderPushInFlight?: boolean;
  reminderPushInFlightAt?: Date;
  cycleNumber?: number;
}

export interface CheckInHistoryEntry {
  cycleNumber: number;
  userId: string;
  status: ParticipantCheckInStatus;
  dueAt?: Date;
  respondedAt?: Date;
  reminderSentAt?: Date;
}

export type SafeHomeDeliveryStatus =
  | 'NOT_REQUESTED'
  | 'NO_CONFIRMED_CONTACTS'
  | 'DEV_LOGGED'
  | 'PROVIDER_UNCONFIGURED'
  | 'SENT'
  | 'PARTIAL'
  | 'FAILED';

export interface CompletionActionState {
  reachedHomeSafely: boolean;
  notifyEmergencyContact: boolean;
  partnerNotifiedAt?: Date;
  safeHomeInFlight?: boolean;
  safeHomeInFlightAt?: Date;
  safeHomeNotifiedAt?: Date;
  safeHomeDeliveredPhones?: string[];
  safeHomeFailedPhones?: string[];
}

export interface MeetupRecord {
  id: string;
  matchId: string;
  users: [string, string];
  status: MeetupStatus;
  version: number;
  datePlanId?: string;
  dateModeSessionId?: string;
  venueId: string;
  venueName: string;
  venueAddress?: string;
  lat: number;
  lng: number;
  confirmations: Record<string, string>; // userId -> venueId
  activatedAt?: Date;
  nextCheckinAt?: Date;
  lastCheckinAt?: Date;
  lastCheckinStatus?: 'ALL_GOOD' | 'NEED_HELP' | 'UNANSWERED';
  checkinCycleNumber?: number;
  participantCheckIns?: Record<string, ParticipantCheckInEntry>;
  checkinHistory?: CheckInHistoryEntry[];
  endedAt?: Date;
  reachedHomeSafely?: boolean;
  safeHomeNotifiedUserIds?: string[];
  completionActions?: Record<string, CompletionActionState>;
  feltSafe?: boolean;
  wouldMeetAgain?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const mockMeetups = new Map<string, MeetupRecord>();

function mapDoc(doc: {
  _id: { toString(): string };
  matchId: string;
  users: string[];
  status: string;
  venueId: string;
  venueName: string;
  venueAddress?: string | null;
  lat: number;
  lng: number;
  confirmations?: Map<string, string> | Record<string, string> | null;
  activatedAt?: Date | null;
  nextCheckinAt?: Date | null;
  lastCheckinAt?: Date | null;
  lastCheckinStatus?: string | null;
  endedAt?: Date | null;
  reachedHomeSafely?: boolean | null;
  feltSafe?: boolean | null;
  wouldMeetAgain?: boolean | null;
  createdAt: Date;
  updatedAt: Date;
}): MeetupRecord {
  let conf: Record<string, string> = {};
  if (doc.confirmations instanceof Map) {
    conf = Object.fromEntries(doc.confirmations.entries());
  } else if (doc.confirmations && typeof doc.confirmations === 'object') {
    conf = { ...doc.confirmations };
  }

  return {
    id: doc._id.toString(),
    matchId: doc.matchId,
    users: [doc.users[0]!, doc.users[1]!],
    status: doc.status as MeetupStatus,
    version: (doc as any).version ?? 1,
    ...((doc as any).datePlanId ? { datePlanId: (doc as any).datePlanId } : {}),
    ...((doc as any).dateModeSessionId ? { dateModeSessionId: (doc as any).dateModeSessionId } : {}),
    venueId: doc.venueId,
    venueName: doc.venueName,
    ...(doc.venueAddress ? { venueAddress: doc.venueAddress } : {}),
    lat: doc.lat,
    lng: doc.lng,
    confirmations: conf,
    ...(doc.activatedAt ? { activatedAt: doc.activatedAt } : {}),
    ...(doc.nextCheckinAt ? { nextCheckinAt: doc.nextCheckinAt } : {}),
    ...(doc.lastCheckinAt ? { lastCheckinAt: doc.lastCheckinAt } : {}),
    ...(doc.lastCheckinStatus
      ? { lastCheckinStatus: doc.lastCheckinStatus as 'ALL_GOOD' | 'NEED_HELP' | 'UNANSWERED' }
      : {}),
    ...((doc as any).checkinCycleNumber !== undefined
      ? { checkinCycleNumber: (doc as any).checkinCycleNumber }
      : {}),
    ...((doc as any).participantCheckIns
      ? { participantCheckIns: (doc as any).participantCheckIns }
      : {}),
    ...(Array.isArray((doc as any).checkinHistory)
      ? { checkinHistory: (doc as any).checkinHistory }
      : {}),
    ...(doc.endedAt ? { endedAt: doc.endedAt } : {}),
    ...(doc.reachedHomeSafely !== undefined && doc.reachedHomeSafely !== null
      ? { reachedHomeSafely: doc.reachedHomeSafely }
      : {}),
    ...(Array.isArray((doc as any).safeHomeNotifiedUserIds)
      ? { safeHomeNotifiedUserIds: (doc as any).safeHomeNotifiedUserIds }
      : {}),
    ...((doc as any).completionActions
      ? { completionActions: (doc as any).completionActions }
      : {}),
    ...(doc.feltSafe !== undefined && doc.feltSafe !== null
      ? { feltSafe: doc.feltSafe }
      : {}),
    ...(doc.wouldMeetAgain !== undefined && doc.wouldMeetAgain !== null
      ? { wouldMeetAgain: doc.wouldMeetAgain }
      : {}),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export const meetupsRepository = {
  async findActiveByMatchId(matchId: string): Promise<MeetupRecord | null> {
    if (!isDatabaseEnabled()) {
      for (const m of mockMeetups.values()) {
        if (
          m.matchId === matchId &&
          (m.status === 'PENDING_CONFIRMATION' ||
            m.status === 'CONFIRMED' ||
            m.status === 'DATE_MODE_ACTIVE')
        ) {
          return m;
        }
      }
      return null;
    }

    const doc = await MeetupModel.findOne({
      matchId,
      status: { $in: ['PENDING_CONFIRMATION', 'CONFIRMED', 'DATE_MODE_ACTIVE'] },
    }).lean();
    return doc ? mapDoc(doc) : null;
  },

  async findActiveDateModeByUserId(userId: string): Promise<MeetupRecord | null> {
    if (!isDatabaseEnabled()) {
      const active = Array.from(mockMeetups.values())
        .filter((m) => m.users.includes(userId) && m.status === 'DATE_MODE_ACTIVE')
        .sort((a, b) => (b.activatedAt?.getTime() ?? b.updatedAt.getTime()) - (a.activatedAt?.getTime() ?? a.updatedAt.getTime()));
      return active[0] ?? null;
    }

    const doc = await MeetupModel.findOne({
      users: userId,
      status: 'DATE_MODE_ACTIVE',
    })
      .sort({ activatedAt: -1, updatedAt: -1 })
      .lean();
    return doc ? mapDoc(doc) : null;
  },

  async findById(meetupId: string): Promise<MeetupRecord | null> {
    if (!isDatabaseEnabled()) {
      return mockMeetups.get(meetupId) ?? null;
    }
    const doc = await MeetupModel.findById(meetupId).lean();
    return doc ? mapDoc(doc) : null;
  },

  async findByDatePlanId(datePlanId: string): Promise<MeetupRecord | null> {
    if (!isDatabaseEnabled()) {
      for (const m of mockMeetups.values()) {
        if (m.datePlanId === datePlanId) return m;
      }
      return null;
    }
    const doc = await MeetupModel.findOne({ datePlanId }).sort({ createdAt: -1 }).lean();
    return doc ? mapDoc(doc) : null;
  },

  async upsertConfirmation(input: {
    matchId: string;
    users: [string, string];
    userId: string;
    venueId: string;
    venueName: string;
    venueAddress?: string;
    lat: number;
    lng: number;
    checkinDelayMs: number;
    expectedVersion?: number;
    expectedDatePlanId?: string;
  }): Promise<MeetupRecord | null> {
    const existing = await this.findActiveByMatchId(input.matchId);
    const now = new Date();

    if (!existing) {
      const confirmations: Record<string, string> = {
        [input.userId]: input.venueId,
      };
      if (!isDatabaseEnabled()) {
        // Synchronous active-meetup guard prevents concurrent mock duplicates
        for (const m of mockMeetups.values()) {
          if (
            m.matchId === input.matchId &&
            (m.status === 'PENDING_CONFIRMATION' ||
              m.status === 'CONFIRMED' ||
              m.status === 'DATE_MODE_ACTIVE')
          ) {
            return null;
          }
        }
        const record: MeetupRecord = {
          id: randomUUID(),
          matchId: input.matchId,
          users: input.users,
          status: 'PENDING_CONFIRMATION',
          version: 1,
          venueId: input.venueId,
          venueName: input.venueName,
          ...(input.venueAddress ? { venueAddress: input.venueAddress } : {}),
          lat: input.lat,
          lng: input.lng,
          confirmations,
          createdAt: now,
          updatedAt: now,
        };
        mockMeetups.set(record.id, record);
        return record;
      }

      try {
        const created = await MeetupModel.create({
          matchId: input.matchId,
          users: input.users,
          status: 'PENDING_CONFIRMATION',
          version: 1,
          venueId: input.venueId,
          venueName: input.venueName,
          ...(input.venueAddress ? { venueAddress: input.venueAddress } : {}),
          lat: input.lat,
          lng: input.lng,
          confirmations,
        });
        return mapDoc(created);
      } catch (err: any) {
        // Handle MongoDB partial unique index race (E11000) cleanly
        if (err?.code === 11000) {
          return null;
        }
        throw err;
      }
    }

    const materiallyChanged =
      existing.venueId !== input.venueId ||
      existing.venueName !== input.venueName ||
      (existing.venueAddress ?? '') !== (input.venueAddress ?? '') ||
      existing.lat !== input.lat ||
      existing.lng !== input.lng;
    // A versionless request may NEVER modify an existing active meetup
    if (input.expectedVersion === undefined) {
      return null;
    }
    if (existing.version !== input.expectedVersion) {
      return null;
    }
    if (
      input.expectedDatePlanId !== undefined &&
      (existing.datePlanId ?? null) !== input.expectedDatePlanId
    ) {
      return null;
    }
    const nextVersion = materiallyChanged ? existing.version + 1 : existing.version;
    const confirmations: Record<string, string> = materiallyChanged
      ? { [input.userId]: input.venueId }
      : { ...existing.confirmations, [input.userId]: input.venueId };
    const [uA, uB] = existing.users;
    const bothMatchSameVenue =
      Boolean(confirmations[uA]) &&
      confirmations[uA] === confirmations[uB] &&
      confirmations[uA] === input.venueId;

    // C3 (1.12): Mutual confirmation moves to CONFIRMED — NEVER auto-activates DATE_MODE_ACTIVE.
    const nextStatus: MeetupStatus = bothMatchSameVenue
      ? 'CONFIRMED'
      : 'PENDING_CONFIRMATION';

    if (!isDatabaseEnabled()) {
      const updated: MeetupRecord = {
        ...existing,
        status: nextStatus,
        version: nextVersion,
        venueId: input.venueId,
        venueName: input.venueName,
        ...(input.venueAddress ? { venueAddress: input.venueAddress } : {}),
        lat: input.lat,
        lng: input.lng,
        confirmations,
        updatedAt: now,
      };
      mockMeetups.set(existing.id, updated);
      return updated;
    }

    const doc = await MeetupModel.findOneAndUpdate(
      {
        _id: existing.id,
        version: input.expectedVersion ?? existing.version,
        status: { $in: ['PENDING_CONFIRMATION', 'CONFIRMED'] },
        ...(input.expectedDatePlanId !== undefined
          ? { datePlanId: input.expectedDatePlanId }
          : {}),
      },
      {
        $set: {
          status: nextStatus,
          version: nextVersion,
          venueId: input.venueId,
          venueName: input.venueName,
          ...(input.venueAddress ? { venueAddress: input.venueAddress } : {}),
          lat: input.lat,
          lng: input.lng,
          confirmations,
        },
      },
      { returnDocument: 'after' }
    ).lean();

    return doc ? mapDoc(doc) : null;
  },

  async rollbackMeetupConfirmation(params: {
    meetupId: string;
    expectedVersion: number;
    expectedStatus: MeetupStatus;
    restore: {
      status: MeetupStatus;
      version: number;
      venueId: string;
      venueName: string;
      venueAddress?: string;
      lat: number;
      lng: number;
      confirmations: Record<string, string>;
    };
  }): Promise<boolean> {
    if (!isDatabaseEnabled()) {
      const existing = mockMeetups.get(params.meetupId);
      if (
        !existing ||
        existing.version !== params.expectedVersion ||
        existing.status !== params.expectedStatus
      ) {
        return false;
      }
      const next: MeetupRecord = {
        ...existing,
        ...params.restore,
        updatedAt: new Date(),
      };
      if (params.restore.venueAddress === undefined) {
        delete next.venueAddress;
      }
      mockMeetups.set(params.meetupId, next);
      return true;
    }

    const setFields: Record<string, unknown> = {
      status: params.restore.status,
      version: params.restore.version,
      venueId: params.restore.venueId,
      venueName: params.restore.venueName,
      lat: params.restore.lat,
      lng: params.restore.lng,
      confirmations: params.restore.confirmations,
    };
    const update: Record<string, unknown> = { $set: setFields };
    if (params.restore.venueAddress !== undefined) {
      setFields.venueAddress = params.restore.venueAddress;
    } else {
      update.$unset = { venueAddress: 1 };
    }
    const res = await MeetupModel.updateOne(
      {
        _id: params.meetupId,
        version: params.expectedVersion,
        status: params.expectedStatus,
      },
      update
    );
    return res.modifiedCount > 0;
  },

  async startDateMode(
    meetupId: string,
    checkinDelayMs: number,
    ids?: { datePlanId?: string; dateModeSessionId?: string }
  ): Promise<MeetupRecord | null> {
    const now = new Date();
    const nextCheckinAt = new Date(now.getTime() + checkinDelayMs);

    if (!isDatabaseEnabled()) {
      const existing = mockMeetups.get(meetupId);
      if (!existing || existing.status !== 'CONFIRMED') return null;
      const participantCheckIns: Record<string, ParticipantCheckInEntry> = {
        [existing.users[0]]: { status: 'PENDING', dueAt: nextCheckinAt, cycleNumber: 1 },
        [existing.users[1]]: { status: 'PENDING', dueAt: nextCheckinAt, cycleNumber: 1 },
      };
      const updated: MeetupRecord = {
        ...existing,
        status: 'DATE_MODE_ACTIVE',
        activatedAt: now,
        nextCheckinAt,
        checkinCycleNumber: 1,
        participantCheckIns,
        checkinHistory: [],
        ...(ids?.datePlanId ? { datePlanId: ids.datePlanId } : {}),
        ...(ids?.dateModeSessionId ? { dateModeSessionId: ids.dateModeSessionId } : {}),
        updatedAt: now,
      };
      mockMeetups.set(meetupId, updated);
      return updated;
    }

    const existing = await MeetupModel.findById(meetupId).lean();
    if (!existing || existing.status !== 'CONFIRMED') return null;
    const participantCheckIns: Record<string, ParticipantCheckInEntry> = {
      [existing.users[0]!]: { status: 'PENDING', dueAt: nextCheckinAt, cycleNumber: 1 },
      [existing.users[1]!]: { status: 'PENDING', dueAt: nextCheckinAt, cycleNumber: 1 },
    };
    const doc = await MeetupModel.findOneAndUpdate(
      { _id: meetupId, status: 'CONFIRMED' },
      {
        $set: {
          status: 'DATE_MODE_ACTIVE',
          activatedAt: now,
          nextCheckinAt,
          checkinCycleNumber: 1,
          participantCheckIns,
          checkinHistory: [],
          ...(ids?.datePlanId ? { datePlanId: ids.datePlanId } : {}),
          ...(ids?.dateModeSessionId ? { dateModeSessionId: ids.dateModeSessionId } : {}),
        },
      },
      { new: true }
    ).lean();
    return doc ? mapDoc(doc) : null;
  },

  async linkCanonicalIds(
    meetupId: string,
    ids: { datePlanId?: string; dateModeSessionId?: string }
  ): Promise<void> {
    if (!isDatabaseEnabled()) {
      const existing = mockMeetups.get(meetupId);
      if (!existing) return;
      mockMeetups.set(meetupId, { ...existing, ...ids });
      return;
    }
    await MeetupModel.findByIdAndUpdate(meetupId, { $set: ids });
  },

  async recordCheckin(
    meetupId: string,
    status: 'ALL_GOOD' | 'NEED_HELP' | 'UNANSWERED',
    _nextCheckinAt?: Date,
    userId?: string,
    expectedCycle?: number
  ): Promise<MeetupRecord | null> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const existing = mockMeetups.get(meetupId);
      if (!existing || existing.status !== 'DATE_MODE_ACTIVE') return null;
      const cycle = existing.checkinCycleNumber ?? 1;
      const nextMap: Record<string, ParticipantCheckInEntry> = {
        ...(existing.participantCheckIns ?? {}),
      };
      if (userId) {
        const prev = nextMap[userId];
        const userCycle = prev?.cycleNumber ?? cycle;
        if (expectedCycle !== undefined && userCycle !== expectedCycle) return null;
        // Never overwrite NEED_HELP with ALL_GOOD or UNANSWERED
        if (prev?.status === 'NEED_HELP' && status !== 'NEED_HELP') {
          return existing;
        }
        nextMap[userId] = {
          status,
          respondedAt: now,
          ...(prev?.dueAt ? { dueAt: prev.dueAt } : existing.nextCheckinAt ? { dueAt: existing.nextCheckinAt } : {}),
          ...(status === 'ALL_GOOD' || status === 'NEED_HELP'
            ? { nextDueAt: new Date(now.getTime() + 20 * 60_000) }
            : {}),
          cycleNumber: userCycle,
        };
      } else if (expectedCycle !== undefined && cycle !== expectedCycle) {
        return null;
      }
      const updated: MeetupRecord = {
        ...existing,
        lastCheckinAt: now,
        lastCheckinStatus: status,
        participantCheckIns: nextMap,
        updatedAt: now,
      };
      mockMeetups.set(meetupId, updated);
      return updated;
    }

    const existing = await MeetupModel.findById(meetupId).lean();
    if (!existing || existing.status !== 'DATE_MODE_ACTIVE') return null;
    const cycle = (existing as any).checkinCycleNumber ?? 1;

    if (userId) {
      const prev = ((existing as any).participantCheckIns ?? {})[userId] as ParticipantCheckInEntry | undefined;
      const userCycle = prev?.cycleNumber ?? cycle;
      if (expectedCycle !== undefined && userCycle !== expectedCycle) return null;
      if (prev?.status === 'NEED_HELP' && status !== 'NEED_HELP') {
        return mapDoc(existing);
      }
      const entry: ParticipantCheckInEntry = {
        status,
        respondedAt: now,
        ...(prev?.dueAt ? { dueAt: prev.dueAt } : existing.nextCheckinAt ? { dueAt: existing.nextCheckinAt } : {}),
        ...(status === 'ALL_GOOD' || status === 'NEED_HELP'
          ? { nextDueAt: new Date(now.getTime() + 20 * 60_000) }
          : {}),
        cycleNumber: userCycle,
      };
      const cycleFilter =
        expectedCycle !== undefined
          ? {
              $or: [
                { [`participantCheckIns.${userId}.cycleNumber`]: expectedCycle },
                ...(expectedCycle === 1
                  ? [{ [`participantCheckIns.${userId}`]: { $exists: false } }]
                  : []),
              ],
            }
          : {};
      const doc = await MeetupModel.findOneAndUpdate(
        {
          _id: meetupId,
          status: 'DATE_MODE_ACTIVE',
          ...cycleFilter,
        },
        {
          $set: {
            [`participantCheckIns.${userId}`]: entry,
            lastCheckinAt: now,
            lastCheckinStatus: status,
          },
        },
        { new: true }
      ).lean();
      return doc ? mapDoc(doc) : null;
    }

    return mapDoc(existing);
  },

  async advanceCheckinCycle(
    meetupId: string,
    now: Date,
    nextCheckinAt: Date,
    expectedCycle: number
  ): Promise<{ advanced: boolean; meetup: MeetupRecord | null }> {
    if (!isDatabaseEnabled()) {
      const existing = mockMeetups.get(meetupId);
      if (
        !existing ||
        existing.status !== 'DATE_MODE_ACTIVE' ||
        !existing.nextCheckinAt ||
        existing.nextCheckinAt > now
      ) {
        return { advanced: false, meetup: existing ?? null };
      }
      const cycle = existing.checkinCycleNumber ?? 1;
      if (cycle !== expectedCycle) {
        return { advanced: false, meetup: existing };
      }

      const historyEntries: CheckInHistoryEntry[] = [...(existing.checkinHistory ?? [])];
      const nextMap: Record<string, ParticipantCheckInEntry> = {};
      for (const uid of existing.users) {
        const cur = existing.participantCheckIns?.[uid];
        const finalStatus: ParticipantCheckInStatus =
          !cur || cur.status === 'PENDING' ? 'UNANSWERED' : cur.status;
        historyEntries.push({
          cycleNumber: cycle,
          userId: uid,
          status: finalStatus,
          ...(cur?.dueAt ? { dueAt: cur.dueAt } : { dueAt: existing.nextCheckinAt }),
          ...(cur?.respondedAt ? { respondedAt: cur.respondedAt } : {}),
        });
        nextMap[uid] = {
          status: 'PENDING',
          dueAt: nextCheckinAt,
          cycleNumber: cycle + 1,
        };
      }

      const updated: MeetupRecord = {
        ...existing,
        checkinCycleNumber: cycle + 1,
        nextCheckinAt,
        lastCheckinAt: now,
        lastCheckinStatus: 'UNANSWERED',
        participantCheckIns: nextMap,
        checkinHistory: historyEntries,
        updatedAt: now,
      };
      mockMeetups.set(meetupId, updated);
      return { advanced: true, meetup: updated };
    }

    const existing = await MeetupModel.findOne({
      _id: meetupId,
      status: 'DATE_MODE_ACTIVE',
      nextCheckinAt: { $lte: now },
      ...(expectedCycle === 1
        ? { $or: [{ checkinCycleNumber: 1 }, { checkinCycleNumber: { $exists: false } }] }
        : { checkinCycleNumber: expectedCycle }),
    }).lean();
    if (!existing) {
      return { advanced: false, meetup: null };
    }

    const cycle = (existing as any).checkinCycleNumber ?? 1;
    const prevMap = ((existing as any).participantCheckIns ?? {}) as Record<string, ParticipantCheckInEntry>;
    const addedHistory: CheckInHistoryEntry[] = [];
    const nextMap: Record<string, ParticipantCheckInEntry> = {};

    for (const uid of existing.users) {
      const cur = prevMap[uid];
      const finalStatus: ParticipantCheckInStatus =
        !cur || cur.status === 'PENDING' ? 'UNANSWERED' : cur.status;
      addedHistory.push({
        cycleNumber: cycle,
        userId: uid,
        status: finalStatus,
        ...(cur?.dueAt ? { dueAt: cur.dueAt } : existing.nextCheckinAt ? { dueAt: existing.nextCheckinAt } : {}),
        ...(cur?.respondedAt ? { respondedAt: cur.respondedAt } : {}),
      });
      nextMap[uid] = {
        status: 'PENDING',
        dueAt: nextCheckinAt,
        cycleNumber: cycle + 1,
      };
    }

    const doc = await MeetupModel.findOneAndUpdate(
      {
        _id: meetupId,
        status: 'DATE_MODE_ACTIVE',
        nextCheckinAt: { $lte: now },
        ...(expectedCycle === 1
          ? { $or: [{ checkinCycleNumber: 1 }, { checkinCycleNumber: { $exists: false } }] }
          : { checkinCycleNumber: expectedCycle }),
      },
      {
        $set: {
          checkinCycleNumber: cycle + 1,
          nextCheckinAt,
          lastCheckinAt: now,
          lastCheckinStatus: 'UNANSWERED',
          participantCheckIns: nextMap,
        },
        $push: {
          checkinHistory: { $each: addedHistory },
        },
      },
      { new: true }
    ).lean();

    if (!doc) {
      return { advanced: false, meetup: null };
    }
    return { advanced: true, meetup: mapDoc(doc) };
  },

  async endMeetupAtomically(
    meetupId: string,
    input: {
      reachedHomeSafely: boolean;
      feltSafe?: boolean;
      wouldMeetAgain?: boolean;
    }
  ): Promise<MeetupRecord | null> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const existing = mockMeetups.get(meetupId);
      if (!existing || existing.status !== 'DATE_MODE_ACTIVE') return null;
      const updated: MeetupRecord = {
        ...existing,
        status: 'COMPLETED',
        endedAt: now,
        reachedHomeSafely: input.reachedHomeSafely,
        ...(input.feltSafe !== undefined ? { feltSafe: input.feltSafe } : {}),
        ...(input.wouldMeetAgain !== undefined
          ? { wouldMeetAgain: input.wouldMeetAgain }
          : {}),
        updatedAt: now,
      };
      delete updated.nextCheckinAt;
      mockMeetups.set(meetupId, updated);
      return updated;
    }

    const doc = await MeetupModel.findOneAndUpdate(
      { _id: meetupId, status: 'DATE_MODE_ACTIVE' },
      {
        $set: {
          status: 'COMPLETED',
          endedAt: now,
          reachedHomeSafely: input.reachedHomeSafely,
          ...(input.feltSafe !== undefined ? { feltSafe: input.feltSafe } : {}),
          ...(input.wouldMeetAgain !== undefined
            ? { wouldMeetAgain: input.wouldMeetAgain }
            : {}),
        },
        $unset: { nextCheckinAt: 1 },
      },
      { new: true }
    ).lean();
    return doc ? mapDoc(doc) : null;
  },

  async claimSafeHomeNotification(meetupId: string, userId: string): Promise<boolean> {
    if (!isDatabaseEnabled()) {
      const existing = mockMeetups.get(meetupId);
      if (!existing) return false;
      const prev = existing.safeHomeNotifiedUserIds ?? [];
      if (prev.includes(userId)) return false;
      mockMeetups.set(meetupId, {
        ...existing,
        safeHomeNotifiedUserIds: [...prev, userId],
      });
      return true;
    }
    const res = await MeetupModel.updateOne(
      { _id: meetupId, safeHomeNotifiedUserIds: { $ne: userId } },
      { $addToSet: { safeHomeNotifiedUserIds: userId } }
    );
    return (res.modifiedCount ?? 0) > 0;
  },

  async updateFeedback(
    meetupId: string,
    input: { wouldMeetAgain?: boolean; feltSafe?: boolean }
  ): Promise<void> {
    if (!isDatabaseEnabled()) {
      const existing = mockMeetups.get(meetupId);
      if (!existing) return;
      mockMeetups.set(meetupId, {
        ...existing,
        ...(input.wouldMeetAgain !== undefined ? { wouldMeetAgain: input.wouldMeetAgain } : {}),
        ...(input.feltSafe !== undefined ? { feltSafe: input.feltSafe } : {}),
        updatedAt: new Date(),
      });
      return;
    }
    await MeetupModel.updateOne(
      { _id: meetupId },
      {
        $set: {
          ...(input.wouldMeetAgain !== undefined ? { wouldMeetAgain: input.wouldMeetAgain } : {}),
          ...(input.feltSafe !== undefined ? { feltSafe: input.feltSafe } : {}),
        },
      }
    );
  },

  async ensureCompletionActionIntent(
    meetupId: string,
    userId: string,
    input: { reachedHomeSafely: boolean; notifyEmergencyContact: boolean }
  ): Promise<CompletionActionState> {
    if (!isDatabaseEnabled()) {
      const existing = mockMeetups.get(meetupId);
      const prev = existing?.completionActions?.[userId];
      if (prev) return prev;
      const next: CompletionActionState = {
        reachedHomeSafely: input.reachedHomeSafely,
        notifyEmergencyContact: input.notifyEmergencyContact,
      };
      if (existing) {
        mockMeetups.set(meetupId, {
          ...existing,
          completionActions: {
            ...(existing.completionActions ?? {}),
            [userId]: next,
          },
        });
      }
      return next;
    }
    const existingDoc = await MeetupModel.findById(meetupId).lean();
    const prev = (existingDoc as any)?.completionActions?.[userId] as CompletionActionState | undefined;
    if (prev) return prev;
    const next: CompletionActionState = {
      reachedHomeSafely: input.reachedHomeSafely,
      notifyEmergencyContact: input.notifyEmergencyContact,
    };
    await MeetupModel.updateOne(
      {
        _id: meetupId,
        [`completionActions.${userId}`]: { $exists: false },
      },
      { $set: { [`completionActions.${userId}`]: next } }
    );
    const refreshed = await MeetupModel.findById(meetupId).lean();
    return ((refreshed as any)?.completionActions?.[userId] as CompletionActionState | undefined) ?? next;
  },

  async claimPartnerEndNotification(meetupId: string, userId: string): Promise<boolean> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const existing = mockMeetups.get(meetupId);
      if (!existing) return false;
      const prev = existing.completionActions?.[userId];
      if (prev?.partnerNotifiedAt) return false;
      mockMeetups.set(meetupId, {
        ...existing,
        completionActions: {
          ...(existing.completionActions ?? {}),
          [userId]: {
            reachedHomeSafely: prev?.reachedHomeSafely ?? existing.reachedHomeSafely ?? true,
            notifyEmergencyContact: prev?.notifyEmergencyContact ?? false,
            ...prev,
            partnerNotifiedAt: now,
          },
        },
      });
      return true;
    }
    const res = await MeetupModel.updateOne(
      {
        _id: meetupId,
        [`completionActions.${userId}.partnerNotifiedAt`]: { $exists: false },
      },
      { $set: { [`completionActions.${userId}.partnerNotifiedAt`]: now } }
    );
    return (res.modifiedCount ?? 0) > 0;
  },

  async claimSafeHomeDeliveryAttempt(meetupId: string, userId: string): Promise<boolean> {
    const now = new Date();
    const staleBefore = new Date(now.getTime() - 30_000);
    if (!isDatabaseEnabled()) {
      const existing = mockMeetups.get(meetupId);
      if (!existing) return false;
      const prev = existing.completionActions?.[userId];
      const isActiveInFlight =
        Boolean(prev?.safeHomeInFlight) &&
        (!prev?.safeHomeInFlightAt || prev.safeHomeInFlightAt > staleBefore);
      if (
        prev?.safeHomeNotifiedAt ||
        isActiveInFlight ||
        existing.safeHomeNotifiedUserIds?.includes(userId)
      ) {
        return false;
      }
      mockMeetups.set(meetupId, {
        ...existing,
        completionActions: {
          ...(existing.completionActions ?? {}),
          [userId]: {
            reachedHomeSafely: prev?.reachedHomeSafely ?? true,
            notifyEmergencyContact: prev?.notifyEmergencyContact ?? true,
            ...prev,
            safeHomeInFlight: true,
            safeHomeInFlightAt: now,
          },
        },
      });
      return true;
    }
    const res = await MeetupModel.updateOne(
      {
        _id: meetupId,
        safeHomeNotifiedUserIds: { $ne: userId },
        [`completionActions.${userId}.safeHomeNotifiedAt`]: { $exists: false },
        $or: [
          { [`completionActions.${userId}.safeHomeInFlight`]: { $ne: true } },
          { [`completionActions.${userId}.safeHomeInFlightAt`]: { $lte: staleBefore } },
          { [`completionActions.${userId}.safeHomeInFlightAt`]: { $exists: false } },
        ],
      },
      {
        $set: {
          [`completionActions.${userId}.safeHomeInFlight`]: true,
          [`completionActions.${userId}.safeHomeInFlightAt`]: now,
        },
      }
    );
    return (res.modifiedCount ?? 0) > 0;
  },

  async recordSafeHomeRecipientResult(
    meetupId: string,
    userId: string,
    phone: string,
    delivered: boolean
  ): Promise<void> {
    if (!isDatabaseEnabled()) {
      const existing = mockMeetups.get(meetupId);
      if (!existing) return;
      const prev = existing.completionActions?.[userId] ?? {
        reachedHomeSafely: true,
        notifyEmergencyContact: true,
      };
      const deliveredSet = new Set(prev.safeHomeDeliveredPhones ?? []);
      const failedSet = new Set(prev.safeHomeFailedPhones ?? []);
      if (delivered) {
        deliveredSet.add(phone);
        failedSet.delete(phone);
      } else if (!deliveredSet.has(phone)) {
        failedSet.add(phone);
      }
      mockMeetups.set(meetupId, {
        ...existing,
        completionActions: {
          ...(existing.completionActions ?? {}),
          [userId]: {
            ...prev,
            safeHomeDeliveredPhones: Array.from(deliveredSet),
            safeHomeFailedPhones: Array.from(failedSet),
          },
        },
      });
      return;
    }
    if (delivered) {
      await MeetupModel.updateOne(
        { _id: meetupId },
        {
          $addToSet: { [`completionActions.${userId}.safeHomeDeliveredPhones`]: phone },
          $pull: { [`completionActions.${userId}.safeHomeFailedPhones`]: phone },
        }
      );
    } else {
      await MeetupModel.updateOne(
        { _id: meetupId },
        {
          $addToSet: { [`completionActions.${userId}.safeHomeFailedPhones`]: phone },
        }
      );
    }
  },

  async markSafeHomeDelivered(meetupId: string, userId: string): Promise<void> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const existing = mockMeetups.get(meetupId);
      if (!existing) return;
      const prev = existing.completionActions?.[userId];
      const notified = existing.safeHomeNotifiedUserIds ?? [];
      mockMeetups.set(meetupId, {
        ...existing,
        safeHomeNotifiedUserIds: notified.includes(userId) ? notified : [...notified, userId],
        completionActions: {
          ...(existing.completionActions ?? {}),
          [userId]: {
            reachedHomeSafely: prev?.reachedHomeSafely ?? true,
            notifyEmergencyContact: prev?.notifyEmergencyContact ?? true,
            ...prev,
            safeHomeInFlight: false,
            safeHomeNotifiedAt: now,
          },
        },
      });
      return;
    }
    await MeetupModel.updateOne(
      { _id: meetupId },
      {
        $addToSet: { safeHomeNotifiedUserIds: userId },
        $set: {
          [`completionActions.${userId}.safeHomeInFlight`]: false,
          [`completionActions.${userId}.safeHomeNotifiedAt`]: now,
        },
      }
    );
  },

  async releaseSafeHomeDeliveryAttempt(meetupId: string, userId: string): Promise<void> {
    if (!isDatabaseEnabled()) {
      const existing = mockMeetups.get(meetupId);
      if (!existing) return;
      const prev = existing.completionActions?.[userId];
      if (!prev) return;
      mockMeetups.set(meetupId, {
        ...existing,
        completionActions: {
          ...(existing.completionActions ?? {}),
          [userId]: { ...prev, safeHomeInFlight: false },
        },
      });
      return;
    }
    await MeetupModel.updateOne(
      { _id: meetupId },
      { $set: { [`completionActions.${userId}.safeHomeInFlight`]: false } }
    );
  },

  async markParticipantDueNotified(
    meetupId: string,
    userId: string,
    cycleNumber: number,
    now: Date
  ): Promise<boolean> {
    if (!isDatabaseEnabled()) {
      const existing = mockMeetups.get(meetupId);
      if (!existing || existing.status !== 'DATE_MODE_ACTIVE') return false;
      const cur = existing.participantCheckIns?.[userId];
      if (!cur || cur.status !== 'PENDING' || cur.dueNotifiedAt || (cur.cycleNumber ?? 1) !== cycleNumber) {
        return false;
      }
      mockMeetups.set(meetupId, {
        ...existing,
        participantCheckIns: {
          ...(existing.participantCheckIns ?? {}),
          [userId]: { ...cur, dueNotifiedAt: now },
        },
      });
      return true;
    }
    const res = await MeetupModel.updateOne(
      {
        _id: meetupId,
        status: 'DATE_MODE_ACTIVE',
        [`participantCheckIns.${userId}.status`]: 'PENDING',
        [`participantCheckIns.${userId}.cycleNumber`]: cycleNumber,
        [`participantCheckIns.${userId}.dueNotifiedAt`]: { $exists: false },
      },
      { $set: { [`participantCheckIns.${userId}.dueNotifiedAt`]: now } }
    );
    return (res.modifiedCount ?? 0) > 0;
  },

  async markParticipantReminderSent(
    meetupId: string,
    userId: string,
    cycleNumber: number,
    now: Date
  ): Promise<boolean> {
    if (!isDatabaseEnabled()) {
      const existing = mockMeetups.get(meetupId);
      if (!existing || existing.status !== 'DATE_MODE_ACTIVE') return false;
      const cur = existing.participantCheckIns?.[userId];
      if (!cur || cur.status !== 'PENDING' || cur.reminderSentAt || (cur.cycleNumber ?? 1) !== cycleNumber) {
        return false;
      }
      mockMeetups.set(meetupId, {
        ...existing,
        participantCheckIns: {
          ...(existing.participantCheckIns ?? {}),
          [userId]: { ...cur, reminderSentAt: now },
        },
      });
      return true;
    }
    const res = await MeetupModel.updateOne(
      {
        _id: meetupId,
        status: 'DATE_MODE_ACTIVE',
        [`participantCheckIns.${userId}.status`]: 'PENDING',
        [`participantCheckIns.${userId}.cycleNumber`]: cycleNumber,
        [`participantCheckIns.${userId}.reminderSentAt`]: { $exists: false },
      },
      { $set: { [`participantCheckIns.${userId}.reminderSentAt`]: now } }
    );
    return (res.modifiedCount ?? 0) > 0;
  },

  async claimParticipantReminderPush(
    meetupId: string,
    userId: string,
    cycleNumber: number,
    now = new Date()
  ): Promise<boolean> {
    const staleBefore = new Date(now.getTime() - 30_000);
    if (!isDatabaseEnabled()) {
      const existing = mockMeetups.get(meetupId);
      if (!existing || existing.status !== 'DATE_MODE_ACTIVE') return false;
      const cur = existing.participantCheckIns?.[userId];
      const isActiveInFlight =
        Boolean(cur?.reminderPushInFlight) &&
        Boolean(cur?.reminderPushInFlightAt && cur.reminderPushInFlightAt > staleBefore);
      if (
        !cur ||
        cur.status !== 'PENDING' ||
        (cur.cycleNumber ?? 1) !== cycleNumber ||
        cur.reminderPushDeliveredAt ||
        isActiveInFlight
      ) {
        return false;
      }
      mockMeetups.set(meetupId, {
        ...existing,
        participantCheckIns: {
          ...(existing.participantCheckIns ?? {}),
          [userId]: { ...cur, reminderPushInFlight: true, reminderPushInFlightAt: now },
        },
      });
      return true;
    }
    const res = await MeetupModel.updateOne(
      {
        _id: meetupId,
        status: 'DATE_MODE_ACTIVE',
        [`participantCheckIns.${userId}.status`]: 'PENDING',
        [`participantCheckIns.${userId}.cycleNumber`]: cycleNumber,
        [`participantCheckIns.${userId}.reminderPushDeliveredAt`]: { $exists: false },
        $or: [
          { [`participantCheckIns.${userId}.reminderPushInFlight`]: { $ne: true } },
          { [`participantCheckIns.${userId}.reminderPushInFlightAt`]: { $lte: staleBefore } },
          { [`participantCheckIns.${userId}.reminderPushInFlightAt`]: { $exists: false } },
        ],
      },
      {
        $set: {
          [`participantCheckIns.${userId}.reminderPushInFlight`]: true,
          [`participantCheckIns.${userId}.reminderPushInFlightAt`]: now,
        },
      }
    );
    return (res.modifiedCount ?? 0) > 0;
  },

  async markParticipantReminderPushDelivered(
    meetupId: string,
    userId: string,
    cycleNumber: number,
    now: Date
  ): Promise<void> {
    if (!isDatabaseEnabled()) {
      const existing = mockMeetups.get(meetupId);
      if (!existing) return;
      const cur = existing.participantCheckIns?.[userId];
      if (!cur || (cur.cycleNumber ?? 1) !== cycleNumber) return;
      const nextEntry: ParticipantCheckInEntry = {
        ...cur,
        reminderPushInFlight: false,
        reminderPushDeliveredAt: now,
      };
      delete nextEntry.reminderPushInFlightAt;
      mockMeetups.set(meetupId, {
        ...existing,
        participantCheckIns: {
          ...(existing.participantCheckIns ?? {}),
          [userId]: nextEntry,
        },
      });
      return;
    }
    await MeetupModel.updateOne(
      {
        _id: meetupId,
        [`participantCheckIns.${userId}.cycleNumber`]: cycleNumber,
      },
      {
        $set: {
          [`participantCheckIns.${userId}.reminderPushInFlight`]: false,
          [`participantCheckIns.${userId}.reminderPushDeliveredAt`]: now,
        },
        $unset: { [`participantCheckIns.${userId}.reminderPushInFlightAt`]: 1 },
      }
    );
  },

  async releaseParticipantReminderPush(
    meetupId: string,
    userId: string,
    cycleNumber: number
  ): Promise<void> {
    if (!isDatabaseEnabled()) {
      const existing = mockMeetups.get(meetupId);
      if (!existing) return;
      const cur = existing.participantCheckIns?.[userId];
      if (!cur || (cur.cycleNumber ?? 1) !== cycleNumber) return;
      const nextEntry: ParticipantCheckInEntry = { ...cur, reminderPushInFlight: false };
      delete nextEntry.reminderPushInFlightAt;
      mockMeetups.set(meetupId, {
        ...existing,
        participantCheckIns: {
          ...(existing.participantCheckIns ?? {}),
          [userId]: nextEntry,
        },
      });
      return;
    }
    await MeetupModel.updateOne(
      {
        _id: meetupId,
        [`participantCheckIns.${userId}.cycleNumber`]: cycleNumber,
      },
      {
        $set: { [`participantCheckIns.${userId}.reminderPushInFlight`]: false },
        $unset: { [`participantCheckIns.${userId}.reminderPushInFlightAt`]: 1 },
      }
    );
  },

  async advanceParticipantCheckin(
    meetupId: string,
    userId: string,
    expectedCycle: number,
    nextDueAt: Date,
    now: Date,
    markUnanswered: boolean
  ): Promise<boolean> {
    if (!isDatabaseEnabled()) {
      const existing = mockMeetups.get(meetupId);
      if (!existing || existing.status !== 'DATE_MODE_ACTIVE') return false;
      const cur = existing.participantCheckIns?.[userId];
      if (!cur || (cur.cycleNumber ?? 1) !== expectedCycle) return false;
      const finalStatus: ParticipantCheckInStatus =
        cur.status === 'PENDING' && markUnanswered ? 'UNANSWERED' : cur.status;
      const historyEntry: CheckInHistoryEntry = {
        cycleNumber: expectedCycle,
        userId,
        status: finalStatus,
        ...(cur.dueAt ? { dueAt: cur.dueAt } : {}),
        ...(cur.respondedAt ? { respondedAt: cur.respondedAt } : {}),
        ...(cur.reminderSentAt ? { reminderSentAt: cur.reminderSentAt } : {}),
      };
      mockMeetups.set(meetupId, {
        ...existing,
        participantCheckIns: {
          ...(existing.participantCheckIns ?? {}),
          [userId]: {
            status: 'PENDING',
            dueAt: nextDueAt,
            cycleNumber: expectedCycle + 1,
          },
        },
        checkinHistory: [...(existing.checkinHistory ?? []), historyEntry],
        updatedAt: now,
      });
      return true;
    }

    const existing = await MeetupModel.findOne({
      _id: meetupId,
      status: 'DATE_MODE_ACTIVE',
      [`participantCheckIns.${userId}.cycleNumber`]: expectedCycle,
    }).lean();
    if (!existing) return false;
    const cur = ((existing as any).participantCheckIns ?? {})[userId] as ParticipantCheckInEntry | undefined;
    if (!cur || (cur.cycleNumber ?? 1) !== expectedCycle) return false;
    const finalStatus: ParticipantCheckInStatus =
      cur.status === 'PENDING' && markUnanswered ? 'UNANSWERED' : cur.status;
    const historyEntry: CheckInHistoryEntry = {
      cycleNumber: expectedCycle,
      userId,
      status: finalStatus,
      ...(cur.dueAt ? { dueAt: cur.dueAt } : {}),
      ...(cur.respondedAt ? { respondedAt: cur.respondedAt } : {}),
      ...(cur.reminderSentAt ? { reminderSentAt: cur.reminderSentAt } : {}),
    };
    const res = await MeetupModel.updateOne(
      {
        _id: meetupId,
        status: 'DATE_MODE_ACTIVE',
        [`participantCheckIns.${userId}.cycleNumber`]: expectedCycle,
      },
      {
        $set: {
          [`participantCheckIns.${userId}`]: {
            status: 'PENDING',
            dueAt: nextDueAt,
            cycleNumber: expectedCycle + 1,
          },
        },
        $push: { checkinHistory: historyEntry },
      }
    );
    return (res.modifiedCount ?? 0) > 0;
  },

  async endMeetup(
    meetupId: string,
    input: {
      reachedHomeSafely: boolean;
      feltSafe?: boolean;
      wouldMeetAgain?: boolean;
    }
  ): Promise<MeetupRecord | null> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const existing = mockMeetups.get(meetupId);
      if (!existing) return null;
      const updated: MeetupRecord = {
        ...existing,
        status: 'COMPLETED',
        endedAt: now,
        reachedHomeSafely: input.reachedHomeSafely,
        ...(input.feltSafe !== undefined ? { feltSafe: input.feltSafe } : {}),
        ...(input.wouldMeetAgain !== undefined
          ? { wouldMeetAgain: input.wouldMeetAgain }
          : {}),
        updatedAt: now,
      };
      delete updated.nextCheckinAt;
      mockMeetups.set(meetupId, updated);
      return updated;
    }

    const doc = await MeetupModel.findByIdAndUpdate(
      meetupId,
      {
        $set: {
          status: 'COMPLETED',
          endedAt: now,
          reachedHomeSafely: input.reachedHomeSafely,
          ...(input.feltSafe !== undefined ? { feltSafe: input.feltSafe } : {}),
          ...(input.wouldMeetAgain !== undefined
            ? { wouldMeetAgain: input.wouldMeetAgain }
            : {}),
        },
        $unset: { nextCheckinAt: 1 },
      },
      { new: true }
    ).lean();
    return doc ? mapDoc(doc) : null;
  },

  async findActiveDateModes(): Promise<MeetupRecord[]> {
    if (!isDatabaseEnabled()) {
      return Array.from(mockMeetups.values()).filter((m) => m.status === 'DATE_MODE_ACTIVE');
    }
    const docs = await MeetupModel.find({ status: 'DATE_MODE_ACTIVE' }).lean();
    return docs.map(mapDoc);
  },

  async markUnansweredReminderSent(
    meetupId: string,
    cycleNumber: number,
    userId: string,
    sentAt: Date
  ): Promise<boolean> {
    if (!isDatabaseEnabled()) {
      const existing = mockMeetups.get(meetupId);
      if (!existing || existing.status !== 'DATE_MODE_ACTIVE') return false;
      let changed = false;
      const updatedHistory = (existing.checkinHistory ?? []).map((entry) => {
        if (
          entry.cycleNumber === cycleNumber &&
          entry.userId === userId &&
          entry.status === 'UNANSWERED' &&
          !entry.reminderSentAt
        ) {
          changed = true;
          return { ...entry, reminderSentAt: sentAt };
        }
        return entry;
      });
      if (!changed) return false;
      mockMeetups.set(meetupId, { ...existing, checkinHistory: updatedHistory, updatedAt: sentAt });
      return true;
    }

    const res = await MeetupModel.updateOne(
      {
        _id: meetupId,
        status: 'DATE_MODE_ACTIVE',
        checkinHistory: {
          $elemMatch: {
            cycleNumber,
            userId,
            status: 'UNANSWERED',
            reminderSentAt: { $exists: false },
          },
        },
      },
      {
        $set: { 'checkinHistory.$.reminderSentAt': sentAt },
      }
    );
    return (res.modifiedCount ?? 0) > 0;
  },

  async findDueCheckins(now = new Date()): Promise<MeetupRecord[]> {
    if (!isDatabaseEnabled()) {
      const due: MeetupRecord[] = [];
      for (const m of mockMeetups.values()) {
        if (
          m.status === 'DATE_MODE_ACTIVE' &&
          m.nextCheckinAt &&
          m.nextCheckinAt <= now
        ) {
          due.push(m);
        }
      }
      return due;
    }

    const docs = await MeetupModel.find({
      status: 'DATE_MODE_ACTIVE',
      nextCheckinAt: { $lte: now },
    }).lean();
    return docs.map(mapDoc);
  },

  async cancelByMatchId(matchId: string): Promise<void> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      for (const [id, m] of mockMeetups.entries()) {
        if (
          m.matchId === matchId &&
          m.status !== 'COMPLETED' &&
          m.status !== 'CANCELLED'
        ) {
          const updated = { ...m, status: 'CANCELLED' as MeetupStatus, endedAt: now, updatedAt: now };
          delete updated.nextCheckinAt;
          mockMeetups.set(id, updated);
        }
      }
      return;
    }
    await MeetupModel.updateMany(
      { matchId, status: { $in: ['PENDING_CONFIRMATION', 'CONFIRMED', 'DATE_MODE_ACTIVE'] } },
      { $set: { status: 'CANCELLED', endedAt: now }, $unset: { nextCheckinAt: 1 } }
    );
  },
};
