import { randomUUID } from 'node:crypto';
import { isDatabaseEnabled } from '../../config/database.js';
import { MeetupModel } from './meetup.model.js';

export type MeetupStatus =
  | 'PENDING_CONFIRMATION'
  | 'DATE_MODE_ACTIVE'
  | 'COMPLETED'
  | 'CANCELLED';

export interface MeetupRecord {
  id: string;
  matchId: string;
  users: [string, string];
  status: MeetupStatus;
  venueId: string;
  venueName: string;
  venueAddress?: string;
  lat: number;
  lng: number;
  confirmations: Record<string, string>; // userId -> venueId
  activatedAt?: Date;
  nextCheckinAt?: Date;
  lastCheckinAt?: Date;
  lastCheckinStatus?: 'ALL_GOOD' | 'NEED_HELP';
  endedAt?: Date;
  reachedHomeSafely?: boolean;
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
      ? { lastCheckinStatus: doc.lastCheckinStatus as 'ALL_GOOD' | 'NEED_HELP' }
      : {}),
    ...(doc.endedAt ? { endedAt: doc.endedAt } : {}),
    ...(doc.reachedHomeSafely !== undefined && doc.reachedHomeSafely !== null
      ? { reachedHomeSafely: doc.reachedHomeSafely }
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
          (m.status === 'PENDING_CONFIRMATION' || m.status === 'DATE_MODE_ACTIVE')
        ) {
          return m;
        }
      }
      return null;
    }

    const doc = await MeetupModel.findOne({
      matchId,
      status: { $in: ['PENDING_CONFIRMATION', 'DATE_MODE_ACTIVE'] },
    }).lean();
    return doc ? mapDoc(doc) : null;
  },

  async findById(meetupId: string): Promise<MeetupRecord | null> {
    if (!isDatabaseEnabled()) {
      return mockMeetups.get(meetupId) ?? null;
    }
    const doc = await MeetupModel.findById(meetupId).lean();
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
  }): Promise<MeetupRecord> {
    const existing = await this.findActiveByMatchId(input.matchId);
    const now = new Date();

    if (!existing) {
      const confirmations: Record<string, string> = {
        [input.userId]: input.venueId,
      };
      if (!isDatabaseEnabled()) {
        const record: MeetupRecord = {
          id: randomUUID(),
          matchId: input.matchId,
          users: input.users,
          status: 'PENDING_CONFIRMATION',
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

      const created = await MeetupModel.create({
        matchId: input.matchId,
        users: input.users,
        status: 'PENDING_CONFIRMATION',
        venueId: input.venueId,
        venueName: input.venueName,
        ...(input.venueAddress ? { venueAddress: input.venueAddress } : {}),
        lat: input.lat,
        lng: input.lng,
        confirmations,
      });
      return mapDoc(created);
    }

    const confirmations: Record<string, string> = {
      ...existing.confirmations,
      [input.userId]: input.venueId,
    };
    const [uA, uB] = existing.users;
    const bothMatchSameVenue =
      Boolean(confirmations[uA]) &&
      confirmations[uA] === confirmations[uB] &&
      confirmations[uA] === input.venueId;

    const nextStatus: MeetupStatus = bothMatchSameVenue
      ? 'DATE_MODE_ACTIVE'
      : 'PENDING_CONFIRMATION';
    const nextCheckinAt = bothMatchSameVenue
      ? new Date(now.getTime() + input.checkinDelayMs)
      : undefined;

    if (!isDatabaseEnabled()) {
      const updated: MeetupRecord = {
        ...existing,
        status: nextStatus,
        venueId: input.venueId,
        venueName: input.venueName,
        ...(input.venueAddress ? { venueAddress: input.venueAddress } : {}),
        lat: input.lat,
        lng: input.lng,
        confirmations,
        ...(bothMatchSameVenue && nextCheckinAt
          ? { activatedAt: now, nextCheckinAt }
          : {}),
        updatedAt: now,
      };
      mockMeetups.set(existing.id, updated);
      return updated;
    }

    const doc = await MeetupModel.findByIdAndUpdate(
      existing.id,
      {
        $set: {
          status: nextStatus,
          venueId: input.venueId,
          venueName: input.venueName,
          ...(input.venueAddress ? { venueAddress: input.venueAddress } : {}),
          lat: input.lat,
          lng: input.lng,
          [`confirmations.${input.userId}`]: input.venueId,
          ...(bothMatchSameVenue ? { activatedAt: now, nextCheckinAt } : {}),
        },
      },
      { new: true }
    ).lean();

    return doc ? mapDoc(doc) : existing;
  },

  async recordCheckin(
    meetupId: string,
    status: 'ALL_GOOD' | 'NEED_HELP',
    nextCheckinAt?: Date
  ): Promise<MeetupRecord | null> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const existing = mockMeetups.get(meetupId);
      if (!existing) return null;
      const updated: MeetupRecord = {
        ...existing,
        lastCheckinAt: now,
        lastCheckinStatus: status,
        ...(nextCheckinAt ? { nextCheckinAt } : {}),
        updatedAt: now,
      };
      if (!nextCheckinAt) delete updated.nextCheckinAt;
      mockMeetups.set(meetupId, updated);
      return updated;
    }

    const updateOp = nextCheckinAt
      ? {
          $set: {
            lastCheckinAt: now,
            lastCheckinStatus: status,
            nextCheckinAt,
          },
        }
      : {
          $set: {
            lastCheckinAt: now,
            lastCheckinStatus: status,
          },
          $unset: { nextCheckinAt: 1 },
        };

    const doc = await MeetupModel.findByIdAndUpdate(meetupId, updateOp, {
      new: true,
    }).lean();
    return doc ? mapDoc(doc) : null;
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
};
