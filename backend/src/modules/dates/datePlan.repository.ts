import { randomUUID } from 'node:crypto';
import { isDatabaseEnabled } from '../../config/database.js';
import { DatePlanModel, type DatePlanDocument, type DatePlanStatus, type Venue } from './datePlan.model.js';

export interface DatePlanRecord {
  id: string;
  matchId: string;
  users: [string, string];
  proposerId: string;
  status: DatePlanStatus;
  version: number;
  scheduledFor: Date;
  activity: string;
  budgetTier?: string;
  venue: Venue;
  approvals: Record<string, { approved: boolean; version: number; approvedAt: Date }>;
  revisionCount: number;
  arrivalStatus: Record<string, { status: string; updatedAt: Date }>;
  needsSync?: boolean;
  expiresAt?: Date;
  legacySource?: string;
  legacySourceId?: string;
  createdAt: Date;
  updatedAt: Date;
}

const mockDatePlans = new Map<string, DatePlanRecord>();

function mapDatePlanDoc(doc: DatePlanDocument | any): DatePlanRecord {
  const approvals: Record<string, { approved: boolean; version: number; approvedAt: Date }> = {};
  if (doc.approvals) {
    const approvalsMap = doc.approvals instanceof Map ? doc.approvals : new Map(Object.entries(doc.approvals));
    for (const [key, value] of approvalsMap) {
      approvals[key] = { approved: value.approved, version: value.version, approvedAt: value.approvedAt };
    }
  }

  const arrivalStatus: Record<string, { status: string; updatedAt: Date }> = {};
  if (doc.arrivalStatus) {
    const arrivalMap = doc.arrivalStatus instanceof Map ? doc.arrivalStatus : new Map(Object.entries(doc.arrivalStatus));
    for (const [key, value] of arrivalMap) {
      arrivalStatus[key] = { status: value.status, updatedAt: value.updatedAt };
    }
  }

  return {
    id: doc._id.toString(),
    matchId: doc.matchId,
    users: [doc.users[0]!, doc.users[1]!],
    proposerId: doc.proposerId,
    status: doc.status,
    version: doc.version,
    scheduledFor: doc.scheduledFor,
    activity: doc.activity,
    ...(doc.budgetTier ? { budgetTier: doc.budgetTier } : {}),
    venue: {
      provider: doc.venue.provider,
      externalId: doc.venue.externalId,
      name: doc.venue.name,
      ...(doc.venue.address ? { address: doc.venue.address } : {}),
      ...(doc.venue.lat !== undefined && doc.venue.lat !== null ? { lat: doc.venue.lat } : {}),
      ...(doc.venue.lng !== undefined && doc.venue.lng !== null ? { lng: doc.venue.lng } : {}),
      ...(doc.venue.hours ? { hours: doc.venue.hours } : {}),
      ...(doc.venue.accessibility ? { accessibility: doc.venue.accessibility } : {}),
      ...(doc.venue.verifiedStatus ? { verifiedStatus: doc.venue.verifiedStatus } : {}),
    },
    approvals,
    revisionCount: doc.revisionCount,
    needsSync: Boolean(doc.needsSync),
    arrivalStatus,
    ...(doc.expiresAt ? { expiresAt: doc.expiresAt } : {}),
    ...(doc.legacySource ? { legacySource: doc.legacySource } : {}),
    ...(doc.legacySourceId ? { legacySourceId: doc.legacySourceId } : {}),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export const datePlanRepository = {
  async createPlan(input: {
    matchId: string;
    users: [string, string];
    proposerId: string;
    scheduledFor: Date;
    activity: string;
    budgetTier?: string;
    venue: {
      provider: string;
      externalId: string;
      name: string;
      address?: string;
      lat?: number;
      lng?: number;
      hours?: string;
      accessibility?: string;
      verifiedStatus?: string;
    };
    expiresAt?: Date;
    legacySource?: string;
    legacySourceId?: string;
  }, approveProposer = false): Promise<DatePlanRecord> {
    const approvals = approveProposer
      ? { [input.proposerId]: { approved: true, version: 1, approvedAt: new Date() } }
      : {};
    if (!isDatabaseEnabled()) {
      if (approveProposer && input.legacySource && input.legacySourceId) {
        for (const plan of mockDatePlans.values()) {
          if (plan.legacySource === input.legacySource && plan.legacySourceId === input.legacySourceId) return plan;
        }
      }
      const now = new Date();
      const record: DatePlanRecord = {
        id: randomUUID(),
        ...input,
        status: 'PROPOSED',
        version: 1,
        approvals,
        revisionCount: 0,
        arrivalStatus: {},
        createdAt: now,
        updatedAt: now,
      };
      mockDatePlans.set(record.id, record);
      return record;
    }

    try {
      const created = await DatePlanModel.create({
        ...input,
        status: 'PROPOSED',
        version: 1,
        approvals,
        revisionCount: 0,
        arrivalStatus: {},
      });
      return mapDatePlanDoc(created);
    } catch (err: any) {
      // RC-01: handle concurrent duplicate-key race on legacySourceId_1 idempotently ONLY when
      // the winning canonical DatePlan matches the exact same legacy source, match, and participants.
      const isLegacyDupKey =
        err?.code === 11000 &&
        Boolean(input.legacySource && input.legacySourceId) &&
        (Boolean(err?.keyPattern?.legacySourceId) ||
          String(err?.message ?? '').includes('legacySourceId'));
      if (isLegacyDupKey && input.legacySource && input.legacySourceId) {
        const winner = await DatePlanModel.findOne({
          legacySource: input.legacySource,
          legacySourceId: input.legacySourceId,
        }).lean();
        if (winner) {
          const expectedUsers = [...input.users].sort().join(':');
          const actualUsers = [...(winner.users ?? [])].sort().join(':');
          if (winner.matchId === input.matchId && actualUsers === expectedUsers) {
            return mapDatePlanDoc(winner);
          }
        }
      }
      throw err;
    }
  },

  async findById(planId: string): Promise<DatePlanRecord | null> {
    if (!isDatabaseEnabled()) {
      return mockDatePlans.get(planId) ?? null;
    }
    if (!/^[a-f0-9]{24}$/i.test(planId)) return null;
    const doc = await DatePlanModel.findById(planId).lean();
    return doc ? mapDatePlanDoc(doc) : null;
  },

  async findByLegacySource(
    legacySource: string,
    legacySourceId: string
  ): Promise<DatePlanRecord | null> {
    if (!isDatabaseEnabled()) {
      for (const p of mockDatePlans.values()) {
        if (p.legacySource === legacySource && p.legacySourceId === legacySourceId) {
          return p;
        }
      }
      return null;
    }
    const doc = await DatePlanModel.findOne({
      legacySource,
      legacySourceId,
    }).lean();
    return doc ? mapDatePlanDoc(doc) : null;
  },

  async findByMatchId(matchId: string): Promise<DatePlanRecord[]> {
    if (!isDatabaseEnabled()) {
      return [...mockDatePlans.values()].filter((p) => p.matchId === matchId);
    }
    const docs = await DatePlanModel.find({ matchId }).sort({ createdAt: -1 }).lean();
    return docs.map(mapDatePlanDoc);
  },

  async findActiveByMatchId(matchId: string): Promise<DatePlanRecord | null> {
    if (!isDatabaseEnabled()) {
      for (const p of mockDatePlans.values()) {
        if (
          p.matchId === matchId &&
          ['PROPOSED', 'COUNTERED', 'CONFIRMED'].includes(p.status)
        ) {
          return p;
        }
      }
      return null;
    }
    const doc = await DatePlanModel.findOne({
      matchId,
      status: { $in: ['PROPOSED', 'COUNTERED', 'CONFIRMED'] },
    }).lean();
    return doc ? mapDatePlanDoc(doc) : null;
  },

  async findConfirmedByMatchId(matchId: string): Promise<DatePlanRecord | null> {
    if (!isDatabaseEnabled()) {
      for (const p of mockDatePlans.values()) {
        if (p.matchId === matchId && p.status === 'CONFIRMED') {
          return p;
        }
      }
      return null;
    }
    const doc = await DatePlanModel.findOne({ matchId, status: 'CONFIRMED' }).lean();
    return doc ? mapDatePlanDoc(doc) : null;
  },

  async updatePlan(
    planId: string,
    patch: Partial<DatePlanRecord> & { version?: number }
  ): Promise<DatePlanRecord | null> {
    if (!isDatabaseEnabled()) {
      const existing = mockDatePlans.get(planId);
      if (!existing) return null;
      const updated: DatePlanRecord = {
        ...existing,
        ...patch,
        updatedAt: new Date(),
      };
      mockDatePlans.set(planId, updated);
      return updated;
    }

    const doc = await DatePlanModel.findByIdAndUpdate(planId, { $set: patch }, { returnDocument: 'after' }).lean();
    return doc ? mapDatePlanDoc(doc) : null;
  },

  async transitionPlanAtomically(params: {
    planId: string;
    expectedVersion: number;
    allowedStatuses: DatePlanStatus[];
    excludeProposerId?: string;
    set: Partial<DatePlanRecord>;
    incrementVersion?: boolean;
    incrementRevisionCount?: boolean;
  }): Promise<DatePlanRecord | null> {
    if (!isDatabaseEnabled()) {
      const existing = mockDatePlans.get(params.planId);
      if (!existing) return null;
      if (existing.version !== params.expectedVersion) return null;
      if (!params.allowedStatuses.includes(existing.status)) return null;
      if (params.excludeProposerId && existing.proposerId === params.excludeProposerId) {
        return null;
      }
      const updated: DatePlanRecord = {
        ...existing,
        ...params.set,
        version: params.incrementVersion ? existing.version + 1 : existing.version,
        revisionCount: params.incrementRevisionCount
          ? (existing.revisionCount ?? 0) + 1
          : (existing.revisionCount ?? 0),
        updatedAt: new Date(),
      };
      mockDatePlans.set(params.planId, updated);
      return updated;
    }

    const filter: Record<string, unknown> = {
      _id: params.planId,
      version: params.expectedVersion,
      status: { $in: params.allowedStatuses },
    };
    if (params.excludeProposerId) {
      filter.proposerId = { $ne: params.excludeProposerId };
    }

    const incFields: Record<string, number> = {};
    if (params.incrementVersion) incFields.version = 1;
    if (params.incrementRevisionCount) incFields.revisionCount = 1;

    const update: Record<string, unknown> = { $set: params.set };
    if (Object.keys(incFields).length > 0) {
      update.$inc = incFields;
    }

    const doc = await DatePlanModel.findOneAndUpdate(filter, update, {
      returnDocument: 'after',
    }).lean();
    return doc ? mapDatePlanDoc(doc) : null;
  },

  async rollbackPlanTransition(params: {
    planId: string;
    expectedStatus: DatePlanStatus;
    expectedVersion: number;
    restore: {
      status: DatePlanStatus;
      version: number;
      revisionCount: number;
      proposerId: string;
      scheduledFor: Date;
      activity: string;
      venue: Venue;
      budgetTier?: string;
      expiresAt?: Date;
      approvals: Record<string, { approved: boolean; version: number; approvedAt: Date }>;
    };
  }): Promise<boolean> {
    if (!isDatabaseEnabled()) {
      const existing = mockDatePlans.get(params.planId);
      if (
        !existing ||
        existing.status !== params.expectedStatus ||
        existing.version !== params.expectedVersion
      ) {
        return false;
      }
      const restored = { ...existing, ...params.restore, updatedAt: new Date() };
      if (params.restore.budgetTier === undefined) delete restored.budgetTier;
      if (params.restore.expiresAt === undefined) delete restored.expiresAt;
      mockDatePlans.set(params.planId, restored);
      return true;
    }

    const res = await DatePlanModel.updateOne(
      {
        _id: params.planId,
        status: params.expectedStatus,
        version: params.expectedVersion,
      },
      {
        $set: params.restore,
        $unset: {
          ...(params.restore.budgetTier === undefined ? { budgetTier: 1 } : {}),
          ...(params.restore.expiresAt === undefined ? { expiresAt: 1 } : {}),
        },
      }
    );
    return res.modifiedCount > 0;
  },

  async addApproval(
    planId: string,
    userId: string,
    version: number
  ): Promise<DatePlanRecord | null> {
    const approval = { approved: true, version, approvedAt: new Date() };
    if (!isDatabaseEnabled()) {
      const existing = mockDatePlans.get(planId);
      if (!existing) return null;
      const updated: DatePlanRecord = {
        ...existing,
        approvals: { ...existing.approvals, [userId]: approval },
        updatedAt: new Date(),
      };
      mockDatePlans.set(planId, updated);
      return updated;
    }

    const doc = await DatePlanModel.findByIdAndUpdate(
      planId,
      { $set: { [`approvals.${userId}`]: approval } },
      { new: true }
    ).lean();
    return doc ? mapDatePlanDoc(doc) : null;
  },

  async setArrivalStatus(
    planId: string,
    userId: string,
    status: string
  ): Promise<DatePlanRecord | null> {
    const arrivalEntry = { status, updatedAt: new Date() };
    if (!isDatabaseEnabled()) {
      const existing = mockDatePlans.get(planId);
      if (
        !existing ||
        existing.status !== 'CONFIRMED' ||
        !existing.users.includes(userId) ||
        existing.arrivalStatus?.[userId]?.status === status
      ) {
        return null;
      }
      const updated: DatePlanRecord = {
        ...existing,
        arrivalStatus: { ...existing.arrivalStatus, [userId]: arrivalEntry },
        updatedAt: new Date(),
      };
      mockDatePlans.set(planId, updated);
      return updated;
    }

    const doc = await DatePlanModel.findOneAndUpdate(
      {
        _id: planId,
        status: 'CONFIRMED',
        users: userId,
        [`arrivalStatus.${userId}.status`]: { $ne: status },
      },
      { $set: { [`arrivalStatus.${userId}`]: arrivalEntry } },
      { returnDocument: 'after' }
    ).lean();
    return doc ? mapDatePlanDoc(doc) : null;
  },

  async incrementRevision(planId: string): Promise<DatePlanRecord | null> {
    if (!isDatabaseEnabled()) {
      const existing = mockDatePlans.get(planId);
      if (!existing) return null;
      const updated: DatePlanRecord = {
        ...existing,
        version: existing.version + 1,
        revisionCount: existing.revisionCount + 1,
        status: 'COUNTERED',
        updatedAt: new Date(),
      };
      mockDatePlans.set(planId, updated);
      return updated;
    }

    const doc = await DatePlanModel.findByIdAndUpdate(
      planId,
      { $inc: { version: 1, revisionCount: 1 }, $set: { status: 'COUNTERED' } },
      { new: true }
    ).lean();
    return doc ? mapDatePlanDoc(doc) : null;
  },

  async pendingTerminalSync(): Promise<DatePlanRecord[]> {
    if (!isDatabaseEnabled()) return [...mockDatePlans.values()].filter(p => p.needsSync);
    const docs = await DatePlanModel.find({ needsSync: true, status: { $in: ['EXPIRED', 'CANCELLED'] } }).lean();
    return docs.map(mapDatePlanDoc);
  },

  async finishSync(id: string) {
    if (!isDatabaseEnabled()) {
      const plan = mockDatePlans.get(id);
      if (plan) plan.needsSync = false;
      return;
    }
    await DatePlanModel.updateOne({ _id: id, needsSync: true }, { $set: { needsSync: false } });
  },

  async findDueExpiry(now = new Date()): Promise<DatePlanRecord[]> {
    if (!isDatabaseEnabled()) {
      const due: DatePlanRecord[] = [];
      for (const p of mockDatePlans.values()) {
        if (
          p.expiresAt &&
          p.expiresAt <= now &&
          ['PROPOSED', 'COUNTERED'].includes(p.status)
        ) {
          due.push(p);
        }
      }
      return due;
    }

    const docs = await DatePlanModel.find({
      expiresAt: { $lte: now },
      status: { $in: ['PROPOSED', 'COUNTERED'] },
    }).lean();
    return docs.map(mapDatePlanDoc);
  },

  async findForUser(userId: string): Promise<DatePlanRecord[]> {
    if (!isDatabaseEnabled()) {
      const list: DatePlanRecord[] = [];
      for (const p of mockDatePlans.values()) {
        if (p.users.includes(userId)) {
          list.push(p);
        }
      }
      return list.sort((a, b) => a.scheduledFor.getTime() - b.scheduledFor.getTime());
    }

    const docs = await DatePlanModel.find({ users: userId })
      .sort({ scheduledFor: 1 })
      .lean();
    return docs.map(mapDatePlanDoc);
  },
};