import { randomUUID } from 'node:crypto';
import mongoose, { Schema } from 'mongoose';
import { isDatabaseEnabled } from '../../config/database.js';
import { ConflictError } from '../../utils/errors.js';
import { logger } from '../../config/logger.js';
import { DatePlanModel } from './datePlan.model.js';
import { DateInviteModel } from './dateInvite.model.js';

export type PendingOperationType = 'DATE_RESPONSE' | 'MEETUP_CONFIRM' | 'DATE_CREATE';
export type PendingOperationStatus = 'PENDING' | 'RECONCILED' | 'MANUAL_REVIEW';

export interface PendingOperationRecord {
  id: string;
  operationKey: string;
  operationType: PendingOperationType;
  entityId: string;
  matchId: string;
  planId?: string;
  actorId: string;
  expectedVersion: number;
  targetVersion: number;
  action?: string;
  targetPlanStatus?: string;
  targetInviteStatus?: string;
  targetMatchStatus?: string;
  nextProposerId?: string;
  nextRecipientId?: string;
  scheduledTime?: string;
  venueId?: string;
  venueName?: string;
  venueAddress?: string;
  lat?: number;
  lng?: number;
  status: PendingOperationStatus;
  retryCount?: number;
  nextRetryAt?: Date;
  lastAttemptAt?: Date;
  lastError?: string;
  escalatedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const pendingOperationSchema = new Schema(
  {
    operationKey: { type: String, required: true, unique: true, index: true },
    createOwner: String,
    createLeaseUntil: Date,
    operationType: {
      type: String,
      required: true,
      enum: ['DATE_RESPONSE', 'MEETUP_CONFIRM', 'DATE_CREATE'],
    },
    entityId: { type: String, required: true, index: true },
    matchId: { type: String, required: true, index: true },
    planId: { type: String },
    actorId: { type: String, required: true },
    expectedVersion: { type: Number, required: true },
    targetVersion: { type: Number, required: true },
    action: { type: String },
    targetPlanStatus: { type: String },
    targetInviteStatus: { type: String },
    targetMatchStatus: { type: String },
    nextProposerId: { type: String },
    nextRecipientId: { type: String },
    scheduledTime: { type: String },
    venueId: { type: String },
    venueName: { type: String },
    venueAddress: { type: String },
    lat: { type: Number },
    lng: { type: Number },
    status: {
      type: String,
      required: true,
      enum: ['PENDING', 'RECONCILED', 'MANUAL_REVIEW'],
      default: 'PENDING',
      index: true,
    },
    retryCount: { type: Number, default: 0 },
    nextRetryAt: { type: Date },
    lastAttemptAt: { type: Date },
    lastError: { type: String },
    escalatedAt: { type: Date },
  },
  { timestamps: true, versionKey: false }
);

export const PendingOperationModel = mongoose.model(
  'PendingOperation',
  pendingOperationSchema
);

const mockPendingOps = new Map<string, PendingOperationRecord>();
const localCreateOwners = new Set<string>();

type OperationInput = Omit<PendingOperationRecord, 'id' | 'status' | 'createdAt' | 'updatedAt'>;

/** Serialize creation, rollback and repair across API processes using the unique operation row. */
export async function withDateCreateLock<T>(
  input: OperationInput,
  work: (checkOwner: () => Promise<void>) => Promise<T>
): Promise<T> {
  const { operationKey } = input;
  const persistent = isDatabaseEnabled();
  const owner = randomUUID();
  const busy = () => new ConflictError('Proposal is being saved. Please retry.', 'DATE_CREATE_BUSY');
  const leaseUntil = () => new Date(Date.now() + 120_000);
  if (persistent) {
    // Do not reopen completed work until the owner has checked for a replay.
    await PendingOperationModel.updateOne(
      { operationKey },
      { $setOnInsert: { operationKey, operationType: 'DATE_CREATE', entityId: input.entityId,
        actorId: input.actorId, matchId: input.matchId, expectedVersion: 0, targetVersion: 1,
        targetMatchStatus: 'INVITE_SENT', status: 'PENDING', createdAt: new Date(), updatedAt: new Date() } },
      { upsert: true, timestamps: false }
    );
  }
  for (let attempt = 0; ; attempt++) {
    if (persistent) {
      const claimed = await PendingOperationModel.updateOne(
        { operationKey, operationType: 'DATE_CREATE',
          $or: [{ createOwner: { $exists: false } }, { createLeaseUntil: { $lte: new Date() } }] },
        { $set: { createOwner: owner, createLeaseUntil: leaseUntil() } },
        { timestamps: false }
      );
      if (claimed.matchedCount) break;
    } else if (!localCreateOwners.has(operationKey)) {
      localCreateOwners.add(operationKey);
      break;
    }
    if (attempt >= 20) throw busy();
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  const checkOwner = async () => {
    if (!persistent) return;
    const renewed = await PendingOperationModel.updateOne(
      { operationKey, createOwner: owner, createLeaseUntil: { $gt: new Date() } },
      { $set: { createLeaseUntil: leaseUntil() } }, { timestamps: false }
    );
    if (!renewed.matchedCount) throw busy();
  };
  try {
    return await work(checkOwner);
  } finally {
    if (persistent) {
      await PendingOperationModel.updateOne(
        { operationKey, createOwner: owner },
        { $unset: { createOwner: 1, createLeaseUntil: 1 } }, { timestamps: false }
      ).catch(() => logger.warn('Date creation lock release failed; lease will expire'));
    } else {
      localCreateOwners.delete(operationKey);
    }
  }
}

function mapDoc(doc: any): PendingOperationRecord {
  return {
    id: doc._id.toString(),
    operationKey: doc.operationKey,
    operationType: doc.operationType,
    entityId: doc.entityId,
    matchId: doc.matchId,
    ...(doc.planId ? { planId: doc.planId } : {}),
    actorId: doc.actorId,
    expectedVersion: doc.expectedVersion,
    targetVersion: doc.targetVersion,
    ...(doc.action ? { action: doc.action } : {}),
    ...(doc.targetPlanStatus ? { targetPlanStatus: doc.targetPlanStatus } : {}),
    ...(doc.targetInviteStatus ? { targetInviteStatus: doc.targetInviteStatus } : {}),
    ...(doc.targetMatchStatus ? { targetMatchStatus: doc.targetMatchStatus } : {}),
    ...(doc.nextProposerId ? { nextProposerId: doc.nextProposerId } : {}),
    ...(doc.nextRecipientId ? { nextRecipientId: doc.nextRecipientId } : {}),
    ...(doc.scheduledTime ? { scheduledTime: doc.scheduledTime } : {}),
    ...(doc.venueId ? { venueId: doc.venueId } : {}),
    ...(doc.venueName ? { venueName: doc.venueName } : {}),
    ...(doc.venueAddress ? { venueAddress: doc.venueAddress } : {}),
    ...(doc.lat !== undefined && doc.lat !== null ? { lat: doc.lat } : {}),
    ...(doc.lng !== undefined && doc.lng !== null ? { lng: doc.lng } : {}),
    status: doc.status,
    ...(typeof doc.retryCount === 'number' ? { retryCount: doc.retryCount } : {}),
    ...(doc.nextRetryAt ? { nextRetryAt: doc.nextRetryAt } : {}),
    ...(doc.lastAttemptAt ? { lastAttemptAt: doc.lastAttemptAt } : {}),
    ...(doc.lastError ? { lastError: doc.lastError } : {}),
    ...(doc.escalatedAt ? { escalatedAt: doc.escalatedAt } : {}),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export const pendingOperationRepository = {
  async upsertPending(
    input: Omit<PendingOperationRecord, 'id' | 'status' | 'createdAt' | 'updatedAt'>
  ): Promise<PendingOperationRecord> {
    if (!isDatabaseEnabled()) {
      const existing = mockPendingOps.get(input.operationKey);
      if (existing && !(input.operationType === 'DATE_CREATE' &&
          existing.operationType === 'DATE_CREATE' && existing.status === 'RECONCILED')) {
        return existing;
      }
      const now = new Date();
      const rec: PendingOperationRecord = {
        ...input,
        id: randomUUID(),
        status: 'PENDING',
        createdAt: now,
        updatedAt: now,
      };
      mockPendingOps.set(input.operationKey, rec);
      return rec;
    }

    const doc = await PendingOperationModel.findOneAndUpdate(
      { operationKey: input.operationKey },
      { $setOnInsert: { ...input, status: 'PENDING' } },
      { upsert: true, returnDocument: 'after' }
    ).lean();
    // A rolled-back proposal can be submitted again with the same client ID.
    // Never reset the retry budget of an in-flight or escalated operation.
    if (input.operationType === 'DATE_CREATE' && doc.operationType === 'DATE_CREATE' &&
        doc.status === 'RECONCILED') {
      const reopened = await PendingOperationModel.findOneAndUpdate(
        { _id: doc._id, status: 'RECONCILED', updatedAt: doc.updatedAt },
        { $set: { status: 'PENDING', retryCount: 0 },
          $unset: { nextRetryAt: 1, lastError: 1 } },
        { returnDocument: 'after' }
      ).lean();
      const active = reopened ?? await PendingOperationModel.findOne({
        _id: doc._id, status: 'PENDING',
      }).lean();
      if (!active) throw new Error('Date creation recovery changed during retry');
      return mapDoc(active);
    }
    return mapDoc(doc);
  },

  async findPendingByEntity(
    operationType: PendingOperationType,
    entityId: string
  ): Promise<PendingOperationRecord | null> {
    if (!isDatabaseEnabled()) {
      for (const rec of mockPendingOps.values()) {
        if (
          rec.operationType === operationType &&
          rec.entityId === entityId &&
          rec.status === 'PENDING'
        ) {
          return rec;
        }
      }
      return null;
    }
    const doc = await PendingOperationModel.findOne({
      operationType,
      entityId,
      status: 'PENDING',
    })
      .sort({ createdAt: -1 })
      .lean();
    return doc ? mapDoc(doc) : null;
  },

  async findPendingByMatch(
    operationType: PendingOperationType,
    matchId: string
  ): Promise<PendingOperationRecord | null> {
    if (!isDatabaseEnabled()) {
      for (const rec of mockPendingOps.values()) {
        if (
          rec.operationType === operationType &&
          rec.matchId === matchId &&
          rec.status === 'PENDING'
        ) {
          return rec;
        }
      }
      return null;
    }
    const doc = await PendingOperationModel.findOne({
      operationType,
      matchId,
      status: 'PENDING',
    })
      .sort({ createdAt: -1 })
      .lean();
    return doc ? mapDoc(doc) : null;
  },

  async markReconciledByMatchId(matchId: string): Promise<void> {
    if (!isDatabaseEnabled()) {
      const now = new Date();
      for (const [key, rec] of mockPendingOps.entries()) {
        if (rec.matchId === matchId && rec.status === 'PENDING') {
          mockPendingOps.set(key, { ...rec, status: 'RECONCILED', updatedAt: now });
        }
      }
      return;
    }
    await PendingOperationModel.updateMany(
      { matchId, status: 'PENDING' },
      { $set: { status: 'RECONCILED' } }
    );
  },

  // Older competing requests could mark a rollback complete while another
  // request was still inserting the plan. Only inspect untouched proposals
  // linked to a known DATE_CREATE, never imported or manually reviewed plans.
  async listOrphanedDateCreates(now: Date): Promise<PendingOperationRecord[]> {
    const cutoff = new Date(now.getTime() - 120_000);
    if (!isDatabaseEnabled()) {
      const { datePlanRepository } = await import('./datePlan.repository.js');
      const { datesRepository } = await import('./dates.repository.js');
      const orphans: PendingOperationRecord[] = [];
      for (const op of mockPendingOps.values()) {
        if (op.operationType !== 'DATE_CREATE' || op.status !== 'RECONCILED' || op.updatedAt > cutoff) continue;
        const plan = await datePlanRepository.findByLegacySource('dateinvites', op.entityId);
        if (plan?.status === 'PROPOSED' && plan.version === 1 && plan.updatedAt <= cutoff &&
            plan.matchId === op.matchId && plan.proposerId === op.actorId &&
            !(await datesRepository.findById(op.entityId))) orphans.push(op);
        if (orphans.length >= 50) break;
      }
      return orphans;
    }
    const rows = await DatePlanModel.aggregate([
      { $match: { status: 'PROPOSED', version: 1, legacySource: 'dateinvites',
        legacySourceId: /^[a-f0-9]{24}$/, updatedAt: { $lte: cutoff } } },
      { $project: { matchId: 1, proposerId: 1, inviteId: { $toObjectId: '$legacySourceId' },
        key: { $concat: ['date_create:', '$legacySourceId'] } } },
      { $lookup: { from: DateInviteModel.collection.name, localField: 'inviteId', foreignField: '_id', as: 'invite' } },
      { $match: { 'invite.0': { $exists: false } } },
      { $lookup: { from: PendingOperationModel.collection.name, localField: 'key', foreignField: 'operationKey', as: 'op' } },
      { $unwind: '$op' },
      { $match: { 'op.operationType': 'DATE_CREATE', 'op.status': 'RECONCILED',
        'op.updatedAt': { $lte: cutoff }, $expr: { $and: [
          { $eq: ['$matchId', '$op.matchId'] }, { $eq: ['$proposerId', '$op.actorId'] },
          { $eq: [{ $toString: '$inviteId' }, '$op.entityId'] },
        ] } } },
      { $limit: 50 },
      { $replaceRoot: { newRoot: '$op' } },
    ]).option({ maxTimeMS: 5000 });
    return rows.map(mapDoc);
  },

  async listPending(): Promise<PendingOperationRecord[]> {
    if (!isDatabaseEnabled()) {
      return [...mockPendingOps.values()].filter((r) => r.status === 'PENDING');
    }
    const docs = await PendingOperationModel.find({ status: 'PENDING' })
      .sort({ createdAt: 1 })
      .lean();
    return docs.map(mapDoc);
  },

  // Only the request that completes this transition should publish a new invite.
  async completeDateCreate(operationKey: string): Promise<boolean> {
    if (!isDatabaseEnabled()) {
      const op = mockPendingOps.get(operationKey);
      if (op?.operationType !== 'DATE_CREATE' || op.status !== 'PENDING') return false;
      mockPendingOps.set(operationKey, { ...op, status: 'RECONCILED', updatedAt: new Date() });
      return true;
    }
    const result = await PendingOperationModel.updateOne(
      { operationKey, operationType: 'DATE_CREATE', status: 'PENDING' },
      { $set: { status: 'RECONCILED' } }
    );
    return result.modifiedCount === 1;
  },

  async markReconciled(operationKey: string): Promise<void> {
    if (!isDatabaseEnabled()) {
      const existing = mockPendingOps.get(operationKey);
      if (existing) {
        mockPendingOps.set(operationKey, {
          ...existing,
          status: 'RECONCILED',
          updatedAt: new Date(),
        });
      }
      return;
    }
    await PendingOperationModel.updateOne(
      { operationKey },
      { $set: { status: 'RECONCILED' } }
    );
  },

  async recordRetryFailure(
    operationKey: string,
    errorMessage: string,
    now = new Date(),
    maxRetries = 10
  ): Promise<PendingOperationStatus> {
    if (!isDatabaseEnabled()) {
      const existing = mockPendingOps.get(operationKey);
      if (!existing || existing.status !== 'PENDING') return existing?.status ?? 'PENDING';
      const nextCount = (existing.retryCount ?? 0) + 1;
      const escalated = nextCount >= maxRetries;
      const delayMs = Math.min(60_000 * 2 ** Math.min(nextCount - 1, 5), 3_600_000);
      const nextStatus: PendingOperationStatus = escalated ? 'MANUAL_REVIEW' : 'PENDING';
      mockPendingOps.set(operationKey, {
        ...existing,
        retryCount: nextCount,
        lastAttemptAt: now,
        nextRetryAt: new Date(now.getTime() + delayMs),
        lastError: errorMessage.slice(0, 300),
        status: nextStatus,
        ...(escalated ? { escalatedAt: now } : {}),
        updatedAt: now,
      });
      return nextStatus;
    }

    const doc = await PendingOperationModel.findOne({ operationKey }).lean();
    if (!doc || doc.status !== 'PENDING') {
      return (doc?.status as PendingOperationStatus) ?? 'PENDING';
    }
    const nextCount = (typeof doc.retryCount === 'number' ? doc.retryCount : 0) + 1;
    const escalated = nextCount >= maxRetries;
    const delayMs = Math.min(60_000 * 2 ** Math.min(nextCount - 1, 5), 3_600_000);
    const nextStatus: PendingOperationStatus = escalated ? 'MANUAL_REVIEW' : 'PENDING';
    await PendingOperationModel.updateOne(
      { operationKey, status: 'PENDING' },
      {
        $set: {
          retryCount: nextCount,
          lastAttemptAt: now,
          nextRetryAt: new Date(now.getTime() + delayMs),
          lastError: errorMessage.slice(0, 300),
          status: nextStatus,
          ...(escalated ? { escalatedAt: now } : {}),
        },
      }
    );
    return nextStatus;
  },
};
