import { randomUUID } from 'node:crypto';
import { isDatabaseEnabled } from '../../config/database.js';
import { VerificationRecordModel, type VerificationRecordDocument, type VerificationType, type VerificationStatus } from './verificationRecord.model.js';

export type VerificationRecordTypeType = VerificationType;
export type VerificationRecordStatusType = VerificationStatus;

export interface VerificationRecordRecord {
  id: string;
  userId: string;
  type: VerificationRecordTypeType;
  provider?: string;
  status: VerificationRecordStatusType;
  confidence?: number;
  failureReason?: string;
  submittedAt: Date;
  reviewedAt?: Date;
  decision?: string;
  reviewerNotes?: string;
  mediaUrls: string[];
  meta?: Record<string, unknown>;
  appeal?: {
    reason: string;
    evidenceUrls: string[];
    submittedAt: Date;
    decision?: string;
    reviewedAt?: Date;
    reviewerNotes?: string;
  };
  legacySource?: string;
  legacySourceId?: string;
  createdAt: Date;
  updatedAt: Date;
}

const mockVerificationRecords = new Map<string, VerificationRecordRecord>();

function mapDoc(doc: VerificationRecordDocument | any): VerificationRecordRecord {
  return {
    id: doc._id.toString(),
    userId: doc.userId,
    type: doc.type,
    ...(doc.provider ? { provider: doc.provider } : {}),
    status: doc.status,
    ...(typeof doc.confidence === 'number' ? { confidence: doc.confidence } : {}),
    ...(doc.failureReason ? { failureReason: doc.failureReason } : {}),
    submittedAt: doc.createdAt, // Use createdAt as submittedAt
    ...(doc.reviewedAt ? { reviewedAt: doc.reviewedAt } : {}),
    ...(doc.decision ? { decision: doc.decision } : {}),
    ...(doc.reviewerNotes ? { reviewerNotes: doc.reviewerNotes } : {}),
    mediaUrls: doc.mediaUrls ?? [],
    ...(doc.meta ? { meta: doc.meta } : {}),
    ...(doc.appeal
      ? {
          appeal: {
            reason: doc.appeal.reason,
            evidenceUrls: doc.appeal.evidenceUrls ?? [],
            submittedAt: doc.appeal.submittedAt,
            ...(doc.appeal.decision ? { decision: doc.appeal.decision } : {}),
            ...(doc.appeal.reviewedAt ? { reviewedAt: doc.appeal.reviewedAt } : {}),
            ...(doc.appeal.reviewerNotes ? { reviewerNotes: doc.appeal.reviewerNotes } : {}),
          },
        }
      : {}),
    ...(doc.legacySource ? { legacySource: doc.legacySource } : {}),
    ...(doc.legacySourceId ? { legacySourceId: doc.legacySourceId } : {}),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export const verificationRecordRepository = {
  async finishAgeAssurance(
    id: string,
    status: 'APPROVED' | 'REJECTED',
    decision: string,
    failureReason?: string
  ) {
    const changes = { status, decision, reviewedAt: new Date(), ...(failureReason ? { failureReason } : {}) };
    if (!isDatabaseEnabled()) {
      const row = mockVerificationRecords.get(id);
      if (!row || row.status !== 'PENDING') return false;
      mockVerificationRecords.set(id, { ...row, ...changes });
      return true;
    }
    const result = await VerificationRecordModel.updateOne(
      { _id: id, status: 'PENDING' }, { $set: changes }
    );
    return result.modifiedCount === 1;
  },

  async listPendingAgeAssurances(limit = 50): Promise<VerificationRecordRecord[]> {
    if (!isDatabaseEnabled()) {
      return [...mockVerificationRecords.values()]
        .filter((r) => r.type === 'AGE_ASSURANCE' && r.status === 'PENDING')
        .sort((a, b) => a.submittedAt.getTime() - b.submittedAt.getTime())
        .slice(0, limit);
    }
    const docs = await VerificationRecordModel.find({
      type: 'AGE_ASSURANCE',
      status: 'PENDING',
    })
      .sort({ submittedAt: 1 })
      .limit(limit)
      .lean();
    return docs.map(mapDoc);
  },

  async resolvePendingAgeAssurance(
    id: string,
    decision: 'APPROVED' | 'REJECTED',
    reviewerNotes?: string,
    publicReason?: string
  ): Promise<VerificationRecordRecord | null> {
    const now = new Date();
    const changes = {
      status: decision,
      decision,
      reviewedAt: now,
      ...(reviewerNotes ? { reviewerNotes } : {}),
      ...(decision === 'REJECTED' && publicReason ? { failureReason: publicReason } : {}),
    };
    if (!isDatabaseEnabled()) {
      const existing = mockVerificationRecords.get(id);
      if (!existing || existing.status !== 'PENDING') return null;
      const updated: VerificationRecordRecord = { ...existing, ...changes, updatedAt: now };
      mockVerificationRecords.set(id, updated);
      return updated;
    }
    const doc = await VerificationRecordModel.findOneAndUpdate(
      { _id: id, type: 'AGE_ASSURANCE', status: 'PENDING' },
      { $set: changes },
      { returnDocument: 'after' }
    ).lean();
    return doc ? mapDoc(doc) : null;
  },

  async create(input: {
    userId: string;
    type: VerificationRecordTypeType;
    provider?: string;
    mediaUrls: string[];
    meta?: Record<string, unknown>;
    legacySource?: string;
    legacySourceId?: string;
  }): Promise<VerificationRecordRecord> {
    const provider = input.provider ?? 'system';
    if (!isDatabaseEnabled()) {
      const record: VerificationRecordRecord = {
        id: randomUUID(),
        ...input,
        status: 'PENDING',
        submittedAt: new Date(),
        mediaUrls: input.mediaUrls ?? [],
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      mockVerificationRecords.set(record.id, record);
      return record;
    }

    const created = await VerificationRecordModel.create({
      ...input,
      provider,
      status: 'PENDING',
      mediaUrls: input.mediaUrls ?? [],
    });
    return mapDoc(created);
  },

  async findById(recordId: string): Promise<VerificationRecordRecord | null> {
    if (!isDatabaseEnabled()) {
      return mockVerificationRecords.get(recordId) ?? null;
    }
    const doc = await VerificationRecordModel.findById(recordId).lean();
    return doc ? mapDoc(doc) : null;
  },

  async findByUserId(userId: string): Promise<VerificationRecordRecord[]> {
    if (!isDatabaseEnabled()) {
      return [...mockVerificationRecords.values()].reverse()
        .filter((r) => r.userId === userId)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    }
    const docs = await VerificationRecordModel.find({ userId }).sort({ createdAt: -1, _id: -1 }).lean();
    return docs.map(mapDoc);
  },

  async findByUserIdAndType(userId: string, type: VerificationRecordTypeType): Promise<VerificationRecordRecord[]> {
    if (!isDatabaseEnabled()) {
      return [...mockVerificationRecords.values()].reverse()
        .filter((r) => r.userId === userId && r.type === type)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    }
    const docs = await VerificationRecordModel.find({ userId, type }).sort({ createdAt: -1, _id: -1 }).lean();
    return docs.map(mapDoc);
  },

  async findLatestByUserIdAndType(userId: string, type: VerificationRecordTypeType): Promise<VerificationRecordRecord | null> {
    if (!isDatabaseEnabled()) {
      const records = [...mockVerificationRecords.values()].reverse()
        .filter((r) => r.userId === userId && r.type === type)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      return records[0] ?? null;
    }
    const doc = await VerificationRecordModel.findOne({ userId, type }).sort({ createdAt: -1, _id: -1 }).lean();
    return doc ? mapDoc(doc) : null;
  },

  async findByStatus(status: VerificationRecordStatusType): Promise<VerificationRecordRecord[]> {
    if (!isDatabaseEnabled()) {
      return [...mockVerificationRecords.values()].reverse()
        .filter((r) => r.status === status)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    }
    const docs = await VerificationRecordModel.find({ status }).sort({ createdAt: -1, _id: -1 }).lean();
    return docs.map(mapDoc);
  },

  async findPending(): Promise<VerificationRecordRecord[]> {
    return this.findByStatus('PENDING');
  },

  async updateStatus(
    recordId: string,
    status: VerificationRecordStatusType,
    decision?: string,
    reviewerNotes?: string,
    extra?: { failureReason?: string; confidence?: number }
  ): Promise<VerificationRecordRecord | null> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const existing = mockVerificationRecords.get(recordId);
      if (!existing) return null;
      const updated: VerificationRecordRecord = {
        ...existing,
        status,
        reviewedAt: now,
        ...(decision ? { decision } : {}),
        ...(reviewerNotes ? { reviewerNotes } : {}),
        ...(extra?.failureReason ? { failureReason: extra.failureReason } : {}),
        ...(typeof extra?.confidence === 'number' ? { confidence: extra.confidence } : {}),
        updatedAt: now,
      };
      mockVerificationRecords.set(recordId, updated);
      return updated;
    }

    const doc = await VerificationRecordModel.findByIdAndUpdate(
      recordId,
      {
        $set: {
          status,
          reviewedAt: now,
          ...(decision ? { decision } : {}),
          ...(reviewerNotes ? { reviewerNotes } : {}),
          ...(extra?.failureReason ? { failureReason: extra.failureReason } : {}),
          ...(typeof extra?.confidence === 'number' ? { confidence: extra.confidence } : {}),
          updatedAt: now,
        },
      },
      { returnDocument: 'after' }
    ).lean();
    return doc ? mapDoc(doc) : null;
  },

  async submitAppeal(
    recordId: string,
    appeal: {
      reason: string;
      evidenceUrls: string[];
      submittedAt: Date;
    }
  ): Promise<VerificationRecordRecord | null> {
    if (!isDatabaseEnabled()) {
      const existing = mockVerificationRecords.get(recordId);
      if (!existing || existing.status !== 'REJECTED' || existing.appeal) return null;
      const updated: VerificationRecordRecord = {
        ...existing,
        status: 'APPEALED',
        appeal,
        updatedAt: new Date(),
      };
      mockVerificationRecords.set(recordId, updated);
      return updated;
    }

    const doc = await VerificationRecordModel.findOneAndUpdate(
      { _id: recordId, status: 'REJECTED', appeal: { $exists: false } },
      { $set: { status: 'APPEALED', appeal, updatedAt: new Date() } },
      { returnDocument: 'after' }
    ).lean();
    return doc ? mapDoc(doc) : null;
  },

  async resolveAppeal(
    recordId: string,
    decision: string,
    reviewerNotes?: string,
    failureReason?: string
  ): Promise<VerificationRecordRecord | null> {
    const now = new Date();
    const resolvedStatus: VerificationRecordStatusType =
      decision === 'APPROVED'
        ? 'APPROVED'
        : decision === 'REJECTED'
          ? 'REJECTED'
          : 'REVIEWED';

    if (!isDatabaseEnabled()) {
      const existing = mockVerificationRecords.get(recordId);
      if (!existing || existing.status !== 'APPEALED' || !existing.appeal) return null;
      const updated: VerificationRecordRecord = {
        ...existing,
        status: resolvedStatus,
        reviewedAt: now,
        decision,
        ...(failureReason ? { failureReason } : {}),
        appeal: {
          ...existing.appeal,
          decision,
          reviewedAt: now,
          ...(reviewerNotes ? { reviewerNotes } : {}),
        },
        updatedAt: now,
      };
      mockVerificationRecords.set(recordId, updated);
      return updated;
    }

    const doc = await VerificationRecordModel.findOneAndUpdate(
      { _id: recordId, status: 'APPEALED', 'appeal.reviewedAt': { $exists: false } },
      {
        $set: {
          status: resolvedStatus,
          reviewedAt: now,
          decision,
          ...(failureReason ? { failureReason } : {}),
          'appeal.decision': decision,
          'appeal.reviewedAt': now,
          ...(reviewerNotes ? { 'appeal.reviewerNotes': reviewerNotes } : {}),
          updatedAt: now,
        },
      },
      { returnDocument: 'after' }
    ).lean();
    return doc ? mapDoc(doc) : null;
  },

  async findByLegacySource(legacySource: string, legacySourceId: string): Promise<VerificationRecordRecord | null> {
    if (!isDatabaseEnabled()) {
      return [...mockVerificationRecords.values()].find(
        (r) => r.legacySource === legacySource && r.legacySourceId === legacySourceId
      ) ?? null;
    }
    const doc = await VerificationRecordModel.findOne({ legacySource, legacySourceId }).lean();
    return doc ? mapDoc(doc) : null;
  },
};