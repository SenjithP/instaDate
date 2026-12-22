import { randomUUID } from 'node:crypto';
import { isDatabaseEnabled } from '../../config/database.js';
import { DateInviteModel } from './dateInvite.model.js';

export type ArrivalStatus = 'NONE' | 'EN_ROUTE' | 'ARRIVED' | 'CANCELLED';

export type DateInviteStatus =
  | 'PENDING'
  | 'ACCEPTED'
  | 'DECLINED'
  | 'RESCHEDULED'
  | 'EXPIRED'
  | 'CANCELLED';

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
  scheduledFor?: Date;
  expiresAt?: Date;
  mode?: 'NOW' | 'LATER';
  activity?: string;
  budgetTier?: string;
  address?: string;
  hours?: string;
  accessibility?: string;
  lat?: number;
  lng?: number;
  provider?: string;
  status: DateInviteStatus;
  version: number;
  arrivalStatus?: ArrivalStatus;
  arrivalStatusUserId?: string;
  arrivalStatusAt?: Date;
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
  scheduledFor?: Date | null;
  expiresAt?: Date | null;
  mode?: string | null;
  activity?: string | null;
  budgetTier?: string | null;
  address?: string | null;
  hours?: string | null;
  accessibility?: string | null;
  lat?: number | null;
  lng?: number | null;
  provider?: string | null;
  status: string;
  version?: number | null;
  arrivalStatus?: string | null;
  arrivalStatusUserId?: string | null;
  arrivalStatusAt?: Date | null;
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
    ...(doc.scheduledFor ? { scheduledFor: doc.scheduledFor } : {}),
    ...(doc.expiresAt ? { expiresAt: doc.expiresAt } : {}),
    ...(doc.mode === 'NOW' || doc.mode === 'LATER' ? { mode: doc.mode } : {}),
    ...(doc.activity ? { activity: doc.activity } : {}),
    ...(doc.budgetTier ? { budgetTier: doc.budgetTier } : {}),
    ...(doc.address ? { address: doc.address } : {}),
    ...(doc.hours ? { hours: doc.hours } : {}),
    ...(doc.accessibility ? { accessibility: doc.accessibility } : {}),
    ...(typeof doc.lat === 'number' ? { lat: doc.lat } : {}),
    ...(typeof doc.lng === 'number' ? { lng: doc.lng } : {}),
    ...(doc.provider ? { provider: doc.provider } : {}),
    status: doc.status as DateInviteStatus,
    version: typeof doc.version === 'number' && doc.version >= 1 ? doc.version : 1,
    ...(doc.arrivalStatus ? { arrivalStatus: doc.arrivalStatus as ArrivalStatus } : {}),
    ...(doc.arrivalStatusUserId ? { arrivalStatusUserId: doc.arrivalStatusUserId } : {}),
    ...(doc.arrivalStatusAt ? { arrivalStatusAt: doc.arrivalStatusAt } : {}),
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
  async deletePendingInviteById(id: string): Promise<void> {
    if (!isDatabaseEnabled()) {
      const existing = mockDateInvites.get(id);
      if (existing && existing.status === 'PENDING') {
        mockDateInvites.delete(id);
      }
      return;
    }
    await DateInviteModel.deleteOne({ _id: id, status: 'PENDING' });
  },

  async createInvite(input: {
    matchId: string;
    proposerId: string;
    recipientId: string;
    spotName: string;
    spotCategory: string;
    distanceKm: number;
    scheduledTime: string;
    scheduledFor?: Date;
    expiresAt?: Date;
    mode?: 'NOW' | 'LATER';
    activity?: string;
    budgetTier?: string;
    address?: string;
    hours?: string;
    accessibility?: string;
    lat?: number;
    lng?: number;
    provider?: string;
  }, proposalId?: string): Promise<DateInviteRecord> {
    if (!isDatabaseEnabled()) {
      const now = new Date();
      const prior = proposalId && mockDateInvites.get(proposalId);
      if (prior) return prior;
      const record: DateInviteRecord = {
        id: proposalId ?? randomUUID(),
        ...input,
        status: 'PENDING',
        version: 1,
        checkIns: [],
        feedbacks: [],
        createdAt: now,
        updatedAt: now,
      };
      mockDateInvites.set(record.id, record);
      return record;
    }

    const initial = { ...input, status: 'PENDING' as const, version: 1 };
    if (!proposalId) return mapDateDoc(await DateInviteModel.create(initial));
    // Identical retries share an immutable key, even across workers and restarts.
    const created = await DateInviteModel.findOneAndUpdate(
      { _id: proposalId }, { $setOnInsert: initial },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
    ).lean();
    if (!created) throw new Error('Proposal write failed');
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
    patch: {
      status?: DateInviteStatus;
      scheduledTime?: string;
      scheduledFor?: Date;
      expiresAt?: Date;
      proposerId?: string;
      recipientId?: string;
    }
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
      { returnDocument: 'after' }
    ).lean();
    return doc ? mapDateDoc(doc) : null;
  },

  async transitionInviteAtomically(params: {
    dateId: string;
    expectedVersion: number;
    actorId: string;
    allowedStatuses: DateInviteStatus[];
    nextStatus: DateInviteStatus;
    nextProposerId?: string;
    nextRecipientId?: string;
    scheduledTime?: string;
    scheduledFor?: Date;
    expiresAt?: Date;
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
    incrementVersion?: boolean;
    allowAnyParticipant?: boolean;
  }): Promise<DateInviteRecord | null> {
    if (!isDatabaseEnabled()) {
      // Synchronous check-and-mutate with no await gap ensures exactly one concurrent winner
      const existing = mockDateInvites.get(params.dateId);
      if (!existing) return null;
      if (!params.allowedStatuses.includes(existing.status)) return null;
      if (!params.allowAnyParticipant) {
        if (existing.proposerId === params.actorId) return null;
        if (existing.recipientId !== params.actorId) return null;
      }
      if ((existing.version ?? 1) !== params.expectedVersion) return null;
      const updated: DateInviteRecord = {
        ...existing,
        status: params.nextStatus,
        version: params.incrementVersion
          ? (existing.version ?? 1) + 1
          : (existing.version ?? 1),
        ...(params.nextProposerId ? { proposerId: params.nextProposerId } : {}),
        ...(params.nextRecipientId ? { recipientId: params.nextRecipientId } : {}),
        ...(params.scheduledTime ? { scheduledTime: params.scheduledTime } : {}),
        ...(params.scheduledFor ? { scheduledFor: params.scheduledFor } : {}),
        ...(params.expiresAt ? { expiresAt: params.expiresAt } : {}),
        ...(params.spotName ? { spotName: params.spotName } : {}),
        ...(params.spotCategory ? { spotCategory: params.spotCategory } : {}),
        ...(params.distanceKm !== undefined ? { distanceKm: params.distanceKm } : {}),
        ...(params.activity ? { activity: params.activity } : {}),
        ...(params.budgetTier ? { budgetTier: params.budgetTier } : {}),
        ...(params.address ? { address: params.address } : {}),
        ...(params.hours ? { hours: params.hours } : {}),
        ...(params.accessibility ? { accessibility: params.accessibility } : {}),
        ...(params.lat !== undefined ? { lat: params.lat } : {}),
        ...(params.lng !== undefined ? { lng: params.lng } : {}),
        ...(params.provider ? { provider: params.provider } : {}),
        updatedAt: new Date(),
      };
      mockDateInvites.set(params.dateId, updated);
      return updated;
    }

    const versionFilter =
      params.expectedVersion === 1
        ? { $or: [{ version: 1 }, { version: { $exists: false } }] }
        : { version: params.expectedVersion };

    const setFields: Record<string, unknown> = {
      status: params.nextStatus,
    };
    if (params.nextProposerId) setFields.proposerId = params.nextProposerId;
    if (params.nextRecipientId) setFields.recipientId = params.nextRecipientId;
    if (params.scheduledTime) setFields.scheduledTime = params.scheduledTime;
    if (params.scheduledFor) setFields.scheduledFor = params.scheduledFor;
    if (params.expiresAt) setFields.expiresAt = params.expiresAt;
    if (params.spotName) setFields.spotName = params.spotName;
    if (params.spotCategory) setFields.spotCategory = params.spotCategory;
    if (params.distanceKm !== undefined) setFields.distanceKm = params.distanceKm;
    if (params.activity) setFields.activity = params.activity;
    if (params.budgetTier) setFields.budgetTier = params.budgetTier;
    if (params.address) setFields.address = params.address;
    if (params.hours) setFields.hours = params.hours;
    if (params.accessibility) setFields.accessibility = params.accessibility;
    if (params.lat !== undefined) setFields.lat = params.lat;
    if (params.lng !== undefined) setFields.lng = params.lng;
    if (params.provider) setFields.provider = params.provider;

    const update: Record<string, unknown> = { $set: setFields };
    if (params.incrementVersion) {
      update.$inc = { version: 1 };
    } else if (params.expectedVersion === 1) {
      setFields.version = 1;
    }

    const doc = await DateInviteModel.findOneAndUpdate(
      {
        _id: params.dateId,
        status: { $in: params.allowedStatuses },
        ...(params.allowAnyParticipant
          ? {}
          : {
              proposerId: { $ne: params.actorId },
              recipientId: params.actorId,
            }),
        ...versionFilter,
      },
      update,
      { returnDocument: 'after' }
    ).lean();
    return doc ? mapDateDoc(doc) : null;
  },

  async rollbackInviteTransition(params: {
    dateId: string;
    expectedStatus: DateInviteStatus;
    expectedVersion: number;
    restore: {
      status: DateInviteStatus;
      version: number;
      proposerId: string;
      recipientId: string;
      scheduledTime: string;
    };
  }): Promise<boolean> {
    if (!isDatabaseEnabled()) {
      const existing = mockDateInvites.get(params.dateId);
      if (
        !existing ||
        existing.status !== params.expectedStatus ||
        (existing.version ?? 1) !== params.expectedVersion
      ) {
        return false;
      }
      mockDateInvites.set(params.dateId, {
        ...existing,
        ...params.restore,
        updatedAt: new Date(),
      });
      return true;
    }

    const res = await DateInviteModel.updateOne(
      {
        _id: params.dateId,
        status: params.expectedStatus,
        version: params.expectedVersion,
      },
      { $set: params.restore }
    );
    return res.modifiedCount > 0;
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
      if (existing.feedbacks.some((f) => f.userId === entry.userId)) {
        return existing;
      }
      const updated: DateInviteRecord = {
        ...existing,
        feedbacks: [...existing.feedbacks, entry],
        updatedAt: new Date(),
      };
      mockDateInvites.set(dateId, updated);
      return updated;
    }

    const doc = await DateInviteModel.findOneAndUpdate(
      { _id: dateId, 'feedbacks.userId': { $ne: entry.userId } },
      { $push: { feedbacks: entry } },
      { new: true }
    ).lean();
    return doc ? mapDateDoc(doc) : null;
  },

  async getLatestCheckIn(
    dateId: string,
    userId: string
  ): Promise<DateCheckInEntry | null> {
    if (!isDatabaseEnabled()) {
      const existing = mockDateInvites.get(dateId);
      if (!existing) return null;
      const userCheckIns = existing.checkIns.filter((c) => c.userId === userId);
      if (userCheckIns.length === 0) return null;
      return userCheckIns.reduce((latest, current) =>
        current.createdAt > latest.createdAt ? current : latest
      );
    }

    const doc = await DateInviteModel.findById(dateId).lean();
    if (!doc || !doc.checkIns || doc.checkIns.length === 0) return null;
    const userCheckIns = doc.checkIns.filter((c) => c.userId === userId);
    if (userCheckIns.length === 0) return null;
    return userCheckIns.reduce((latest, current) =>
      current.createdAt > latest.createdAt ? current : latest
    ) as DateCheckInEntry;
  },

  async updateArrivalStatus(
    dateId: string,
    userId: string,
    status: ArrivalStatus
  ): Promise<DateInviteRecord | null> {
    if (!isDatabaseEnabled()) {
      const existing = mockDateInvites.get(dateId);
      if (!existing) return null;
      const updated: DateInviteRecord = {
        ...existing,
        arrivalStatus: status,
        arrivalStatusUserId: userId,
        arrivalStatusAt: new Date(),
        updatedAt: new Date(),
      };
      mockDateInvites.set(dateId, updated);
      return updated;
    }

    const doc = await DateInviteModel.findByIdAndUpdate(
      dateId,
      { $set: { arrivalStatus: status, arrivalStatusUserId: userId, arrivalStatusAt: new Date() } },
      { returnDocument: 'after' }
    ).lean();
    return doc ? mapDateDoc(doc) : null;
  },
};
