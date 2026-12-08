import { randomUUID } from 'node:crypto';
import { isDatabaseEnabled } from '../../config/database.js';
import { DateInviteModel } from './dateInvite.model.js';

export type DateInviteStatus =
  | 'PENDING'
  | 'ACCEPTED'
  | 'DECLINED'
  | 'RESCHEDULED';

export type CheckInStatus = 'GOING_GREAT' | 'NEED_A_CALL' | 'SOS';

export interface DateCheckInEntry {
  userId: string;
  status: CheckInStatus;
  createdAt: Date;
}

export interface DateFeedbackEntry {
  userId: string;
  wouldMeetAgain: boolean;
  vibeRating: string;
  notes?: string;
  createdAt: Date;
}

export interface DateInviteRecord {
  id: string;
  matchId: string;
  proposerId: string;
  recipientId: string;
  spotName: string;
  spotCategory: string;
  distanceKm: number;
  scheduledTime: string;
  status: DateInviteStatus;
  checkIns: DateCheckInEntry[];
  feedbacks: DateFeedbackEntry[];
  createdAt: Date;
  updatedAt: Date;
}

const mockDateInvites = new Map<string, DateInviteRecord>();

function mapDateDoc(doc: {
  _id: { toString(): string };
  matchId: string;
  proposerId: string;
  recipientId: string;
  spotName: string;
  spotCategory: string;
  distanceKm: number;
  scheduledTime: string;
  status: string;
  checkIns?: Array<{ userId: string; status: string; createdAt: Date }>;
  feedbacks?: Array<{
    userId: string;
    wouldMeetAgain: boolean;
    vibeRating: string;
    notes?: string | null;
    createdAt: Date;
  }>;
  createdAt: Date;
  updatedAt: Date;
}): DateInviteRecord {
  return {
    id: doc._id.toString(),
    matchId: doc.matchId,
    proposerId: doc.proposerId,
    recipientId: doc.recipientId,
    spotName: doc.spotName,
    spotCategory: doc.spotCategory,
    distanceKm: doc.distanceKm,
    scheduledTime: doc.scheduledTime,
    status: doc.status as DateInviteStatus,
    checkIns: (doc.checkIns ?? []).map((c) => ({
      userId: c.userId,
      status: c.status as CheckInStatus,
      createdAt: c.createdAt,
    })),
    feedbacks: (doc.feedbacks ?? []).map((f) => ({
      userId: f.userId,
      wouldMeetAgain: f.wouldMeetAgain,
      vibeRating: f.vibeRating,
      ...(f.notes ? { notes: f.notes } : {}),
      createdAt: f.createdAt,
    })),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export const datesRepository = {
  async createInvite(input: {
    matchId: string;
    proposerId: string;
    recipientId: string;
    spotName: string;
    spotCategory: string;
    distanceKm: number;
    scheduledTime: string;
  }): Promise<DateInviteRecord> {
    if (!isDatabaseEnabled()) {
      const now = new Date();
      const record: DateInviteRecord = {
        id: randomUUID(),
        ...input,
        status: 'PENDING',
        checkIns: [],
        feedbacks: [],
        createdAt: now,
        updatedAt: now,
      };
      mockDateInvites.set(record.id, record);
      return record;
    }

    const created = await DateInviteModel.create({
      ...input,
      status: 'PENDING',
    });
    return mapDateDoc(created);
  },

  async findById(dateId: string): Promise<DateInviteRecord | null> {
    if (!isDatabaseEnabled()) {
      return mockDateInvites.get(dateId) ?? null;
    }
    const doc = await DateInviteModel.findById(dateId).lean();
    return doc ? mapDateDoc(doc) : null;
  },

  async updateInvite(
    dateId: string,
    patch: { status?: DateInviteStatus; scheduledTime?: string }
  ): Promise<DateInviteRecord | null> {
    if (!isDatabaseEnabled()) {
      const existing = mockDateInvites.get(dateId);
      if (!existing) return null;
      const updated: DateInviteRecord = {
        ...existing,
        ...patch,
        updatedAt: new Date(),
      };
      mockDateInvites.set(dateId, updated);
      return updated;
    }

    const doc = await DateInviteModel.findByIdAndUpdate(
      dateId,
      { $set: patch },
      { new: true }
    ).lean();
    return doc ? mapDateDoc(doc) : null;
  },

  async addCheckIn(
    dateId: string,
    entry: DateCheckInEntry
  ): Promise<DateInviteRecord | null> {
    if (!isDatabaseEnabled()) {
      const existing = mockDateInvites.get(dateId);
      if (!existing) return null;
      const updated: DateInviteRecord = {
        ...existing,
        checkIns: [...existing.checkIns, entry],
        updatedAt: new Date(),
      };
      mockDateInvites.set(dateId, updated);
      return updated;
    }

    const doc = await DateInviteModel.findByIdAndUpdate(
      dateId,
      { $push: { checkIns: entry } },
      { new: true }
    ).lean();
    return doc ? mapDateDoc(doc) : null;
  },

  async addFeedback(
    dateId: string,
    entry: DateFeedbackEntry
  ): Promise<DateInviteRecord | null> {
    if (!isDatabaseEnabled()) {
      const existing = mockDateInvites.get(dateId);
      if (!existing) return null;
      const updated: DateInviteRecord = {
        ...existing,
        feedbacks: [...existing.feedbacks, entry],
        updatedAt: new Date(),
      };
      mockDateInvites.set(dateId, updated);
      return updated;
    }

    const doc = await DateInviteModel.findByIdAndUpdate(
      dateId,
      { $push: { feedbacks: entry } },
      { new: true }
    ).lean();
    return doc ? mapDateDoc(doc) : null;
  },
};
