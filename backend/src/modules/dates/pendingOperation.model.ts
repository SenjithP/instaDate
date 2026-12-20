import { randomUUID } from 'node:crypto';
import mongoose, { Schema } from 'mongoose';
import { isDatabaseEnabled } from '../../config/database.js';

export type PendingOperationType = 'DATE_RESPONSE' | 'MEETUP_CONFIRM';
export type PendingOperationStatus = 'PENDING' | 'RECONCILED';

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
  createdAt: Date;
  updatedAt: Date;
}

const pendingOperationSchema = new Schema(
  {
    operationKey: { type: String, required: true, unique: true, index: true },
    operationType: {
      type: String,
      required: true,
      enum: ['DATE_RESPONSE', 'MEETUP_CONFIRM'],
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
      enum: ['PENDING', 'RECONCILED'],
      default: 'PENDING',
      index: true,
    },
  },
  { timestamps: true, versionKey: false }
);

export const PendingOperationModel = mongoose.model(
  'PendingOperation',
  pendingOperationSchema
);

const mockPendingOps = new Map<string, PendingOperationRecord>();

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
      if (existing) return existing;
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

  async listPending(): Promise<PendingOperationRecord[]> {
    if (!isDatabaseEnabled()) {
      return [...mockPendingOps.values()].filter((r) => r.status === 'PENDING');
    }
    const docs = await PendingOperationModel.find({ status: 'PENDING' })
      .sort({ createdAt: 1 })
      .lean();
    return docs.map(mapDoc);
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
};
