import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { isDatabaseEnabled } from '../../config/database.js';
import { TrustedContactModel } from './trustedContact.model.js';
import { BlockModel, type BlockDocument } from './block.model.js';
import { SafetyReportModel, type SafetyReportDocument, type SafetyReportStatus } from './safetyReport.model.js';
import { SharedDateLinkModel } from './sharedDateLink.model.js';
import { SafetyEventModel } from './safety.models.js';

export interface SharedDateLinkRecord {
  planId?: string;
  planVersion?: number;
  shareId: string;
  matchId: string;
  ownerUserId: string;
  ownerFirstName: string;
  matchFirstName: string;
  spotName: string;
  scheduledTime: string;
  expiresAt: Date;
  revokedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const mockSharedDateLinks = new Map<string, SharedDateLinkRecord>();

export type TrustedContactConsentStatus =
  | 'PENDING'
  | 'CONFIRMED'
  | 'DECLINED'
  | 'REVOKED';

export interface TrustedContactRecord {
  id: string;
  userId: string;
  name: string;
  phoneE164: string;
  relation?: string;
  consentStatus: TrustedContactConsentStatus;
  consentToken?: string;
  confirmedAt?: Date;
  legacySource?: string;
  legacySourceId?: string;
  createdAt: Date;
  updatedAt: Date;
}

// Public response fields for TrustedContact (excludes sensitive internal fields)
export interface PublicTrustedContact {
  id: string;
  name: string;
  phone: string;
  relation?: string;
  consentConfirmed?: boolean;
  confirmedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface BlockRecord {
  id: string;
  actorUserId: string;
  targetUserId: string;
  reason?: string;
  cleanupCompletedAt?: Date;
  cleanupInFlight?: boolean;
  legacySource?: string;
  legacySourceId?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface SafetyReportRecord {
  id: string;
  reporterUserId: string;
  reportedUserId: string;
  matchId?: string;
  datePlanId?: string;
  clientSubmissionId?: string;
  reason: string;
  details?: string;
  evidenceUrls: string[];
  severity?: 'LOW' | 'MEDIUM' | 'HIGH';
  priorityFlagged?: boolean;
  status: SafetyReportStatus;
  moderationDecision?: string;
  moderationNotes?: string;
  publicExplanation?: string;
  reviewedBy?: string;
  reviewStartedAt?: Date;
  resolvedAt?: Date;
  reviewedAt?: Date;
  appealable?: boolean;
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

export interface SafetyEventRecord {
  id: string;
  userId: string;
  type: 'SOS' | 'NEED_A_CALL' | 'SHARE_DATE';
  dateId?: string;
  coordinates?: { latitude: number; longitude: number };
  details?: string;
  createdAt: Date;
}

const mockContacts = new Map<string, TrustedContactRecord[]>();
const mockBlocks = new Map<string, BlockRecord>();
const mockReports = new Map<string, SafetyReportRecord>();
const mockEvents: SafetyEventRecord[] = [];

function mapBlockDoc(doc: BlockDocument | any): BlockRecord {
  return {
    id: doc._id.toString(),
    actorUserId: doc.actorUserId,
    targetUserId: doc.targetUserId,
    reason: doc.reason,
    ...(doc.cleanupCompletedAt ? { cleanupCompletedAt: doc.cleanupCompletedAt } : {}),
    legacySource: doc.legacySource,
    legacySourceId: doc.legacySourceId,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function mapReportDoc(doc: SafetyReportDocument | any): SafetyReportRecord {
  return {
    id: doc._id.toString(),
    reporterUserId: doc.reporterUserId,
    reportedUserId: doc.reportedUserId,
    matchId: doc.matchId,
    datePlanId: doc.datePlanId,
    ...(doc.clientSubmissionId ? { clientSubmissionId: doc.clientSubmissionId } : {}),
    reason: doc.reason,
    details: doc.details,
    evidenceUrls: doc.evidenceUrls ?? [],
    ...(doc.severity ? { severity: doc.severity } : {}),
    ...(doc.priorityFlagged !== undefined ? { priorityFlagged: Boolean(doc.priorityFlagged) } : {}),
    status: doc.status,
    ...(doc.moderationDecision ? { moderationDecision: doc.moderationDecision } : {}),
    ...(doc.moderationNotes ? { moderationNotes: doc.moderationNotes } : {}),
    ...(doc.publicExplanation ? { publicExplanation: doc.publicExplanation } : {}),
    ...(doc.reviewedBy ? { reviewedBy: doc.reviewedBy } : {}),
    ...(doc.reviewStartedAt ? { reviewStartedAt: doc.reviewStartedAt } : {}),
    ...(doc.resolvedAt ? { resolvedAt: doc.resolvedAt } : {}),
    ...(doc.reviewedAt ? { reviewedAt: doc.reviewedAt } : {}),
    ...(doc.appealable !== undefined ? { appealable: Boolean(doc.appealable) } : {}),
    appeal: doc.appeal,
    legacySource: doc.legacySource,
    legacySourceId: doc.legacySourceId,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function mapContactDoc(doc: any): TrustedContactRecord {
  // Handle legacy documents that may have 'phone' instead of 'phoneE164'
  // Historical contacts store phone in 'phone' field, canonical stores in 'phoneE164'
  const phoneE164 = doc.phoneE164 ?? doc.phone;
  return {
    id: doc._id.toString(),
    userId: doc.userId,
    name: doc.name,
    phoneE164: phoneE164,
    relation: doc.relation,
    consentStatus: doc.consentStatus,
    consentToken: doc.consentToken,
    confirmedAt: doc.confirmedAt,
    legacySource: doc.legacySource,
    legacySourceId: doc.legacySourceId,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export const safetyRepository = {
  // Expose mocks for testing
  mockContacts,
  mockBlocks,
  mockReports,
  mockEvents,

  async listTrustedContacts(userId: string): Promise<TrustedContactRecord[]> {
    if (!isDatabaseEnabled()) {
      return [...(mockContacts.get(userId) ?? [])].sort(
        (a, b) => a.createdAt.getTime() - b.createdAt.getTime()
      );
    }
    const docs = await TrustedContactModel.find({ userId }).sort({ createdAt: 1 }).lean();
    return docs.map(mapContactDoc);
  },

  async addTrustedContact(input: {
    userId: string;
    name: string;
    phoneE164: string;
    relation?: string;
  }): Promise<TrustedContactRecord> {
    if (!isDatabaseEnabled()) {
      const record: TrustedContactRecord = {
        id: randomUUID(),
        ...input,
        consentStatus: 'PENDING',
        consentToken: randomUUID(),
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      const existing = mockContacts.get(input.userId) ?? [];
      mockContacts.set(input.userId, [...existing, record]);
      return record;
    }

    const created = await TrustedContactModel.create({
      ...input,
      consentStatus: 'PENDING',
      consentToken: randomUUID(),
    });
    return mapContactDoc(created);
  },

  async deleteTrustedContact(
    userId: string,
    contactId: string
  ): Promise<boolean> {
    if (!isDatabaseEnabled()) {
      const existing = mockContacts.get(userId) ?? [];
      const next = existing.filter((c) => c.id !== contactId);
      if (next.length === existing.length) return false;
      mockContacts.set(userId, next);
      return true;
    }

    const res = await TrustedContactModel.findOneAndDelete({
      _id: contactId,
      userId,
    });
    return Boolean(res);
  },

  async confirmTrustedContactByToken(
    token: string
  ): Promise<TrustedContactRecord | null> {
    if (!token || token.trim().length === 0) return null;
    const now = new Date();
    if (!isDatabaseEnabled()) {
      for (const [uid, contacts] of mockContacts.entries()) {
        const idx = contacts.findIndex(
          (c) => c.consentToken === token && c.consentStatus === 'PENDING'
        );
        if (idx !== -1) {
          const updated: TrustedContactRecord = {
            ...contacts[idx]!,
            consentStatus: 'CONFIRMED',
            confirmedAt: now,
            updatedAt: now,
          };
          // Single-use token: remove immediately upon consumption
          delete updated.consentToken;
          const next = [...contacts];
          next[idx] = updated;
          mockContacts.set(uid, next);
          return updated;
        }
      }
      return null;
    }

    const doc = await TrustedContactModel.findOneAndUpdate(
      { consentToken: token, consentStatus: 'PENDING' },
      {
        $set: { consentStatus: 'CONFIRMED', confirmedAt: now, updatedAt: now },
        $unset: { consentToken: 1 },
      },
      { returnDocument: 'after' }
    ).lean();
    return doc ? mapContactDoc(doc) : null;
  },

  async updateTrustedContactConsentById(
    userId: string,
    contactId: string,
    consentStatus: TrustedContactConsentStatus
  ): Promise<TrustedContactRecord | null> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const contacts = mockContacts.get(userId) ?? [];
      const idx = contacts.findIndex((c) => c.id === contactId);
      if (idx === -1) return null;
      const updated: TrustedContactRecord = {
        ...contacts[idx]!,
        consentStatus,
        ...(consentStatus === 'CONFIRMED' ? { confirmedAt: now } : {}),
        updatedAt: now,
      };
      if (consentStatus !== 'CONFIRMED') delete updated.confirmedAt;
      if (consentStatus !== 'PENDING') delete updated.consentToken;
      const next = [...contacts];
      next[idx] = updated;
      mockContacts.set(userId, next);
      return updated;
    }

    const update =
      consentStatus === 'CONFIRMED'
        ? {
            $set: { consentStatus, confirmedAt: now, updatedAt: now },
            $unset: { consentToken: 1 },
          }
        : consentStatus === 'PENDING'
          ? {
              $set: { consentStatus, updatedAt: now },
              $unset: { confirmedAt: 1 },
            }
          : {
              $set: { consentStatus, updatedAt: now },
              $unset: { confirmedAt: 1, consentToken: 1 },
            };
    const doc = await TrustedContactModel.findOneAndUpdate(
      { _id: contactId, userId },
      update,
      { returnDocument: 'after' }
    ).lean();
    return doc ? mapContactDoc(doc) : null;
  },

  async findTrustedContactById(
    userId: string,
    contactId: string
  ): Promise<TrustedContactRecord | null> {
    if (!isDatabaseEnabled()) {
      const contacts = mockContacts.get(userId) ?? [];
      return contacts.find((c) => c.id === contactId) ?? null;
    }
    const doc = await TrustedContactModel.findOne({ _id: contactId, userId }).lean();
    return doc ? mapContactDoc(doc) : null;
  },

  async updateTrustedContact(
    userId: string,
    contactId: string,
    input: { name?: string; phoneE164?: string; relation?: string }
  ): Promise<{ record: TrustedContactRecord; phoneChanged: boolean } | null> {
    const existing = await this.findTrustedContactById(userId, contactId);
    if (!existing) return null;

    const now = new Date();
    const phoneChanged =
      input.phoneE164 !== undefined && input.phoneE164 !== existing.phoneE164;
    const newToken = phoneChanged ? randomUUID() : existing.consentToken;

    if (!isDatabaseEnabled()) {
      const contacts = mockContacts.get(userId) ?? [];
      const idx = contacts.findIndex((c) => c.id === contactId);
      if (idx === -1) return null;
      const updated: TrustedContactRecord = {
        ...contacts[idx]!,
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.phoneE164 !== undefined ? { phoneE164: input.phoneE164 } : {}),
        ...(input.relation !== undefined ? { relation: input.relation } : {}),
        ...(phoneChanged
          ? {
              consentStatus: 'PENDING' as const,
              consentToken: newToken!,
            }
          : {}),
        updatedAt: now,
      };
      if (phoneChanged) {
        delete updated.confirmedAt;
      }
      const next = [...contacts];
      next[idx] = updated;
      mockContacts.set(userId, next);
      return { record: updated, phoneChanged };
    }

    const setFields: Record<string, unknown> = { updatedAt: now };
    if (input.name !== undefined) setFields.name = input.name;
    if (input.phoneE164 !== undefined) setFields.phoneE164 = input.phoneE164;
    if (input.relation !== undefined) setFields.relation = input.relation;
    if (phoneChanged) {
      setFields.consentStatus = 'PENDING';
      setFields.consentToken = newToken;
    }

    const updateQuery: Record<string, unknown> = { $set: setFields };
    if (phoneChanged) {
      updateQuery.$unset = { confirmedAt: 1 };
    }

    const doc = await TrustedContactModel.findOneAndUpdate(
      { _id: contactId, userId },
      updateQuery,
      { returnDocument: 'after' }
    ).lean();
    return doc ? { record: mapContactDoc(doc), phoneChanged } : null;
  },

  async refreshTrustedContactToken(
    userId: string,
    contactId: string
  ): Promise<TrustedContactRecord | null> {
    const now = new Date();
    const newToken = randomUUID();
    if (!isDatabaseEnabled()) {
      const contacts = mockContacts.get(userId) ?? [];
      const idx = contacts.findIndex((c) => c.id === contactId);
      if (idx === -1) return null;
      const updated: TrustedContactRecord = {
        ...contacts[idx]!,
        consentStatus: 'PENDING',
        consentToken: newToken,
        updatedAt: now,
      };
      delete updated.confirmedAt;
      const next = [...contacts];
      next[idx] = updated;
      mockContacts.set(userId, next);
      return updated;
    }

    const doc = await TrustedContactModel.findOneAndUpdate(
      { _id: contactId, userId },
      {
        $set: { consentStatus: 'PENDING', consentToken: newToken, updatedAt: now },
        $unset: { confirmedAt: 1 },
      },
      { returnDocument: 'after' }
    ).lean();
    return doc ? mapContactDoc(doc) : null;
  },

  async updateTrustedContactPhone(
    userId: string,
    contactId: string,
    phoneE164: string
  ): Promise<TrustedContactRecord | null> {
    const now = new Date();
    const newToken = randomUUID();
    if (!isDatabaseEnabled()) {
      const contacts = mockContacts.get(userId) ?? [];
      const idx = contacts.findIndex((c) => c.id === contactId);
      if (idx === -1) return null;
      const updated: TrustedContactRecord = {
        ...contacts[idx]!,
        phoneE164,
        consentStatus: 'PENDING',
        consentToken: newToken,
        updatedAt: now,
      };
      delete updated.confirmedAt;
      const next = [...contacts];
      next[idx] = updated;
      mockContacts.set(userId, next);
      return updated;
    }

    const doc = await TrustedContactModel.findOneAndUpdate(
      { _id: contactId, userId },
      {
        $set: {
          phoneE164,
          consentStatus: 'PENDING',
          consentToken: newToken,
          updatedAt: now,
        },
        $unset: { confirmedAt: 1 },
      },
      { returnDocument: 'after' }
    ).lean();
    return doc ? mapContactDoc(doc) : null;
  },

  // Legacy compatibility method - creates both report and block as a coupled unit
  // For new code, use createSafetyReport and blockUser separately
  //
  // Semantics:
  // - blockUser === true: Create block AND report (combined action)
  // - blockUser === false: Report only (explicit)
  // - blockUser is undefined: Report only (no automatic block)
  // - Existing blocks are preserved (never auto-unblocked)
  async upsertReportBlock(input: {
    actorUserId: string;
    targetUserId: string;
    reason?: string;
    details?: string;
    blockUser?: boolean;
  }): Promise<
    { block: BlockRecord | null; report: SafetyReportRecord | null; blockCreated: boolean }
  > {
    // Always create the safety report
    const report = await this.createSafetyReport({
      reporterUserId: input.actorUserId,
      reportedUserId: input.targetUserId,
      reason: input.reason ?? 'Other',
      ...(input.details ? { details: input.details } : {}),
    });

    // Only create block if explicitly requested (blockUser === true)
    // blockUser === false or undefined means: report only, do not modify existing block status
    let block: BlockRecord | null = null;
    let blockCreated = false;
    if (input.blockUser === true) {
      // Use atomic createBlockWithStatus to prevent race conditions
      const result = await this.createBlockWithStatus({
        actorUserId: input.actorUserId,
        targetUserId: input.targetUserId,
        ...(input.reason ? { reason: input.reason } : {}),
      });
      block = result.block;
      blockCreated = result.created;
    }
    // If blockUser is false or undefined, do not touch existing blocks

    return { block, report, blockCreated };
  },

  // === NEW BLOCK OPERATIONS (separate from reports) ===

  async createBlockWithStatus(input: {
    actorUserId: string;
    targetUserId: string;
    reason?: string;
    legacySourceId?: string;
  }): Promise<{ block: BlockRecord | null; created: boolean }> {
    // Prevent self-blocking
    if (input.actorUserId === input.targetUserId) {
      return { block: null, created: false };
    }

    if (!isDatabaseEnabled()) {
      // Synchronous check-then-set with no await gap prevents concurrent mock duplicates
      const key = `${input.actorUserId}:${input.targetUserId}`;
      const existing = mockBlocks.get(key);
      if (existing) {
        return { block: existing, created: false };
      }
      const record: BlockRecord = {
        id: randomUUID(),
        ...input,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      mockBlocks.set(key, record);
      return { block: record, created: true };
    }

    try {
      const res = (await BlockModel.findOneAndUpdate(
        { actorUserId: input.actorUserId, targetUserId: input.targetUserId },
        { $setOnInsert: { ...input } },
        {
          upsert: true,
          returnDocument: 'after',
          includeResultMetadata: true,
          setDefaultsOnInsert: true,
        }
      ).lean()) as any;

      if (!res?.value) {
        const fallback = await this.findBlock(input.actorUserId, input.targetUserId);
        return { block: fallback, created: false };
      }

      const wasExisting = Boolean(res.lastErrorObject?.updatedExisting);
      return { block: mapBlockDoc(res.value), created: !wasExisting };
    } catch (err: any) {
      // Handle rare MongoDB duplicate-key race on concurrent upserts
      if (err?.code === 11000) {
        const existing = await this.findBlock(input.actorUserId, input.targetUserId);
        return { block: existing, created: false };
      }
      throw err;
    }
  },

  async createBlock(input: {
    actorUserId: string;
    targetUserId: string;
    reason?: string;
    legacySourceId?: string;
  }): Promise<BlockRecord | null> {
    const result = await this.createBlockWithStatus(input);
    return result.block;
  },

  async claimBlockCleanup(blockId: string): Promise<boolean> {
    if (!isDatabaseEnabled()) {
      for (const [key, block] of mockBlocks.entries()) {
        if (block.id === blockId) {
          if (block.cleanupCompletedAt || block.cleanupInFlight) return false;
          mockBlocks.set(key, { ...block, cleanupInFlight: true });
          return true;
        }
      }
      return false;
    }
    const res = await BlockModel.updateOne(
      {
        _id: blockId,
        cleanupCompletedAt: { $exists: false },
        cleanupInFlight: { $ne: true },
      },
      { $set: { cleanupInFlight: true } }
    );
    return (res.modifiedCount ?? 0) > 0;
  },

  async releaseBlockCleanup(blockId: string): Promise<void> {
    if (!isDatabaseEnabled()) {
      for (const [key, block] of mockBlocks.entries()) {
        if (block.id === blockId) {
          mockBlocks.set(key, { ...block, cleanupInFlight: false });
          break;
        }
      }
      return;
    }
    await BlockModel.updateOne(
      { _id: blockId },
      { $set: { cleanupInFlight: false } }
    );
  },

  async markBlockCleanupCompleted(blockId: string): Promise<void> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      for (const [key, block] of mockBlocks.entries()) {
        if (block.id === blockId) {
          mockBlocks.set(key, {
            ...block,
            cleanupInFlight: false,
            cleanupCompletedAt: now,
            updatedAt: now,
          });
          break;
        }
      }
      return;
    }
    await BlockModel.updateOne(
      { _id: blockId },
      { $set: { cleanupInFlight: false, cleanupCompletedAt: now } }
    );
  },

  async findBlock(
    actorUserId: string,
    targetUserId: string
  ): Promise<BlockRecord | null> {
    if (!isDatabaseEnabled()) {
      const key = `${actorUserId}:${targetUserId}`;
      return mockBlocks.get(key) ?? null;
    }
    const doc = await BlockModel.findOne({ actorUserId, targetUserId }).lean();
    if (doc) return mapBlockDoc(doc);

    const legacyModel = mongoose.models.BlockReport_Legacy;
    if (legacyModel) {
      const legacyDoc = await legacyModel
        .findOne({ actorUserId, targetUserId, isBlocked: true })
        .lean();
      if (legacyDoc) {
        return mapBlockDoc({ ...legacyDoc, legacySource: 'blockreports', legacySourceId: legacyDoc._id.toString() });
      }
    }
    return null;
  },

  async deleteBlock(
    actorUserId: string,
    targetUserId: string
  ): Promise<boolean> {
    if (!isDatabaseEnabled()) {
      const key = `${actorUserId}:${targetUserId}`;
      const existed = mockBlocks.has(key);
      mockBlocks.delete(key);
      return existed;
    }
    const result = await BlockModel.deleteOne({ actorUserId, targetUserId });
    let legacyUpdated = false;
    const legacyModel = mongoose.models.BlockReport_Legacy;
    if (legacyModel) {
      const legacyRes = await legacyModel.updateMany(
        { actorUserId, targetUserId, isBlocked: true },
        { $set: { isBlocked: false } }
      );
      legacyUpdated = (legacyRes.modifiedCount ?? 0) > 0;
    }
    return result.deletedCount > 0 || legacyUpdated;
  },

  async listBlocksByActor(actorUserId: string): Promise<BlockRecord[]> {
    if (!isDatabaseEnabled()) {
      return [...mockBlocks.values()]
        .filter((b) => b.actorUserId === actorUserId)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    }
    const docs = await BlockModel.find({ actorUserId }).sort({ createdAt: -1 }).lean();
    const mapped = docs.map(mapBlockDoc);
    const seen = new Set(mapped.map((b) => `${b.actorUserId}:${b.targetUserId}`));
    const legacyModel = mongoose.models.BlockReport_Legacy;
    if (legacyModel) {
      const legacyDocs = await legacyModel.find({ actorUserId, isBlocked: true }).sort({ createdAt: -1 }).lean();
      for (const ldoc of legacyDocs as any[]) {
        const key = `${ldoc.actorUserId}:${ldoc.targetUserId}`;
        if (!seen.has(key)) {
          seen.add(key);
          mapped.push(mapBlockDoc({ ...ldoc, legacySource: 'blockreports', legacySourceId: ldoc._id.toString() }));
        }
      }
    }
    return mapped;
  },

  async listBlocksByTarget(targetUserId: string): Promise<BlockRecord[]> {
    if (!isDatabaseEnabled()) {
      return [...mockBlocks.values()]
        .filter((b) => b.targetUserId === targetUserId)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    }
    const docs = await BlockModel.find({ targetUserId }).sort({ createdAt: -1 }).lean();
    const mapped = docs.map(mapBlockDoc);
    const seen = new Set(mapped.map((b) => `${b.actorUserId}:${b.targetUserId}`));
    const legacyModel = mongoose.models.BlockReport_Legacy;
    if (legacyModel) {
      const legacyDocs = await legacyModel.find({ targetUserId, isBlocked: true }).sort({ createdAt: -1 }).lean();
      for (const ldoc of legacyDocs as any[]) {
        const key = `${ldoc.actorUserId}:${ldoc.targetUserId}`;
        if (!seen.has(key)) {
          seen.add(key);
          mapped.push(mapBlockDoc({ ...ldoc, legacySource: 'blockreports', legacySourceId: ldoc._id.toString() }));
        }
      }
    }
    return mapped;
  },

  async countBlocksByTarget(targetUserId: string): Promise<number> {
    if (!isDatabaseEnabled()) {
      return [...mockBlocks.values()].filter((b) => b.targetUserId === targetUserId).length;
    }
    return BlockModel.countDocuments({ targetUserId });
  },

  // === NEW SAFETY REPORT OPERATIONS (separate from blocks) ===

  async createSafetyReport(input: {
    reporterUserId: string;
    reportedUserId: string;
    matchId?: string;
    datePlanId?: string;
    clientSubmissionId?: string;
    reason: string;
    details?: string;
    evidenceUrls?: string[];
    legacySourceId?: string;
  }): Promise<SafetyReportRecord> {
    if (input.clientSubmissionId) {
      if (!isDatabaseEnabled()) {
        for (const existing of mockReports.values()) {
          if (
            existing.reporterUserId === input.reporterUserId &&
            existing.clientSubmissionId === input.clientSubmissionId
          ) {
            return existing;
          }
        }
      } else {
        const existing = await SafetyReportModel.findOne({
          reporterUserId: input.reporterUserId,
          clientSubmissionId: input.clientSubmissionId,
        }).lean();
        if (existing) {
          return mapReportDoc(existing);
        }
      }
    }

    const severity: 'LOW' | 'MEDIUM' | 'HIGH' =
      input.reason === 'Unsafe' ? 'HIGH' : 'MEDIUM';
    const priorityFlagged = severity === 'HIGH';

    if (!isDatabaseEnabled()) {
      const record: SafetyReportRecord = {
        id: randomUUID(),
        ...input,
        severity,
        priorityFlagged,
        evidenceUrls: input.evidenceUrls ?? [],
        status: 'RECEIVED',
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      mockReports.set(record.id, record);
      return record;
    }

    try {
      const created = await SafetyReportModel.create({
        ...input,
        severity,
        priorityFlagged,
        evidenceUrls: input.evidenceUrls ?? [],
        status: 'RECEIVED',
      });
      return mapReportDoc(created);
    } catch (err: any) {
      if (err?.code === 11000 && input.clientSubmissionId) {
        const existing = await SafetyReportModel.findOne({
          reporterUserId: input.reporterUserId,
          clientSubmissionId: input.clientSubmissionId,
        }).lean();
        if (existing) return mapReportDoc(existing);
      }
      throw err;
    }
  },

  async findSafetyReport(
    reportId: string
  ): Promise<SafetyReportRecord | null> {
    if (!isDatabaseEnabled()) {
      return mockReports.get(reportId) ?? null;
    }
    const doc = await SafetyReportModel.findById(reportId).lean();
    return doc ? mapReportDoc(doc) : null;
  },

  async listSafetyReportsByReporter(
    reporterUserId: string,
    status?: SafetyReportStatus
  ): Promise<SafetyReportRecord[]> {
    if (!isDatabaseEnabled()) {
      let filtered = [...mockReports.values()].filter(
        (r) => r.reporterUserId === reporterUserId
      );
      if (status) {
        filtered = filtered.filter((r) => r.status === status);
      }
      return filtered.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    }
    const query: any = { reporterUserId };
    if (status) query.status = status;
    const docs = await SafetyReportModel.find(query).sort({ createdAt: -1 }).lean();
    return docs.map(mapReportDoc);
  },

  async listSafetyReportsByReported(
    reportedUserId: string,
    status?: SafetyReportStatus
  ): Promise<SafetyReportRecord[]> {
    if (!isDatabaseEnabled()) {
      let filtered = [...mockReports.values()].filter(
        (r) => r.reportedUserId === reportedUserId
      );
      if (status) {
        filtered = filtered.filter((r) => r.status === status);
      }
      return filtered.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    }
    const query: any = { reportedUserId };
    if (status) query.status = status;
    const docs = await SafetyReportModel.find(query).sort({ createdAt: -1 }).lean();
    return docs.map(mapReportDoc);
  },

  async updateSafetyReportStatus(
    reportId: string,
    status: SafetyReportStatus,
    allowedFromStatuses?: SafetyReportStatus[]
  ): Promise<SafetyReportRecord | null> {
    if (!isDatabaseEnabled()) {
      const existing = mockReports.get(reportId);
      if (!existing) return null;
      if (allowedFromStatuses && !allowedFromStatuses.includes(existing.status)) {
        return null;
      }
      const updated: SafetyReportRecord = { ...existing, status, updatedAt: new Date() };
      mockReports.set(reportId, updated);
      return updated;
    }

    const filter: Record<string, unknown> = { _id: reportId };
    if (allowedFromStatuses && allowedFromStatuses.length > 0) {
      filter.status = { $in: allowedFromStatuses };
    }
    const doc = await SafetyReportModel.findOneAndUpdate(
      filter,
      { $set: { status, updatedAt: new Date() } },
      { new: true }
    ).lean();
    return doc ? mapReportDoc(doc) : null;
  },

  async listAllReportsForModeration(
    status?: SafetyReportStatus
  ): Promise<SafetyReportRecord[]> {
    if (!isDatabaseEnabled()) {
      let filtered = [...mockReports.values()];
      if (status) filtered = filtered.filter((r) => r.status === status);
      return filtered.sort((a, b) => {
        const priDiff = Number(Boolean(b.priorityFlagged)) - Number(Boolean(a.priorityFlagged));
        if (priDiff !== 0) return priDiff;
        return b.createdAt.getTime() - a.createdAt.getTime();
      });
    }
    const query: any = status ? { status } : {};
    const docs = await SafetyReportModel.find(query)
      .sort({ priorityFlagged: -1, createdAt: -1 })
      .lean();
    return docs.map(mapReportDoc);
  },

  async applyModerationReview(
    reportId: string,
    patch: {
      status: SafetyReportStatus;
      reviewedBy: string;
      reviewStartedAt?: Date;
      resolvedAt?: Date;
      reviewedAt?: Date;
      moderationDecision?: string;
      moderationNotes?: string;
      publicExplanation?: string;
      appealable?: boolean;
    }
  ): Promise<SafetyReportRecord | null> {
    if (!isDatabaseEnabled()) {
      const existing = mockReports.get(reportId);
      if (!existing) return null;
      const updated: SafetyReportRecord = {
        ...existing,
        ...patch,
        updatedAt: new Date(),
      };
      mockReports.set(reportId, updated);
      return updated;
    }
    const doc = await SafetyReportModel.findByIdAndUpdate(
      reportId,
      { $set: { ...patch, updatedAt: new Date() } },
      { new: true }
    ).lean();
    return doc ? mapReportDoc(doc) : null;
  },

  // === LEGACY METHODS (for backward compatibility) ===

  async listBlockedByUser(actorUserId: string): Promise<BlockRecord[]> {
    return this.listBlocksByActor(actorUserId);
  },

  async unblockUser(actorUserId: string, targetUserId: string): Promise<boolean> {
    return this.deleteBlock(actorUserId, targetUserId);
  },

  async getAllBlockedPeerIds(userId: string): Promise<string[]> {
    if (!isDatabaseEnabled()) {
      const peers = new Set<string>();
      for (const b of mockBlocks.values()) {
        if (b.actorUserId === userId) peers.add(b.targetUserId);
        if (b.targetUserId === userId) peers.add(b.actorUserId);
      }
      return [...peers];
    }

    const docs = await BlockModel.find({
      $or: [{ actorUserId: userId }, { targetUserId: userId }],
    })
      .select('actorUserId targetUserId')
      .lean();

    const peers = new Set<string>();
    for (const d of docs) {
      if (d.actorUserId === userId) peers.add(d.targetUserId);
      else peers.add(d.actorUserId);
    }
    const legacyModel = mongoose.models.BlockReport_Legacy;
    if (legacyModel) {
      const legacyDocs = await legacyModel
        .find({
          isBlocked: true,
          $or: [{ actorUserId: userId }, { targetUserId: userId }],
        })
        .select('actorUserId targetUserId')
        .lean();
      for (const d of legacyDocs as any[]) {
        if (d.actorUserId === userId) peers.add(d.targetUserId);
        else peers.add(d.actorUserId);
      }
    }
    return [...peers];
  },

  async logSafetyEvent(input: {
    userId: string;
    type: 'SOS' | 'NEED_A_CALL' | 'SHARE_DATE';
    dateId?: string;
    coordinates?: { latitude: number; longitude: number };
    details?: string;
  }): Promise<SafetyEventRecord> {
    if (!isDatabaseEnabled()) {
      const record: SafetyEventRecord = {
        id: randomUUID(),
        ...input,
        createdAt: new Date(),
      };
      mockEvents.push(record);
      return record;
    }

    const doc = await SafetyEventModel.create(input);
    return {
      id: doc._id.toString(),
      userId: doc.userId,
      type: doc.type as SafetyEventRecord['type'],
      ...(doc.dateId ? { dateId: doc.dateId } : {}),
      ...(doc.coordinates?.latitude !== undefined &&
      doc.coordinates?.latitude !== null &&
      doc.coordinates?.longitude !== undefined &&
      doc.coordinates?.longitude !== null
        ? {
            coordinates: {
              latitude: doc.coordinates.latitude,
              longitude: doc.coordinates.longitude,
            },
          }
        : {}),
      ...(doc.details ? { details: doc.details } : {}),
      createdAt: doc.createdAt,
    };
  },

  async revokePlanLinks(matchId: string, planId: string, now = new Date()) {
    if (!isDatabaseEnabled()) {
      for (const link of mockSharedDateLinks.values()) {
        if (link.matchId === matchId && (!link.planId || link.planId === planId) && !link.revokedAt) {
          link.revokedAt = now;
        }
      }
      return;
    }
    await SharedDateLinkModel.updateMany(
      { matchId, revokedAt: null, $or: [{ planId }, { planId: { $exists: false } }] },
      { $set: { revokedAt: now } }
    );
  },

  async findActiveSharedDateLinksByMatch(
    ownerUserId: string,
    matchId: string
  ): Promise<SharedDateLinkRecord[]> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      return [...mockSharedDateLinks.values()]
        .filter(
          (l) =>
            l.ownerUserId === ownerUserId &&
            l.matchId === matchId &&
            !l.revokedAt &&
            l.expiresAt.getTime() > now.getTime()
        )
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    }
    const docs = await SharedDateLinkModel.find({
      ownerUserId,
      matchId,
      revokedAt: null,
      expiresAt: { $gt: now },
    })
      .sort({ createdAt: -1 })
      .lean();
    return docs.map((doc) => ({
      ...(doc.planId ? { planId: doc.planId } : {}),
      ...(doc.planVersion !== undefined && doc.planVersion !== null
        ? { planVersion: doc.planVersion }
        : {}),
      shareId: doc.shareId,
      matchId: doc.matchId,
      ownerUserId: doc.ownerUserId,
      ownerFirstName: doc.ownerFirstName,
      matchFirstName: doc.matchFirstName,
      spotName: doc.spotName,
      scheduledTime: doc.scheduledTime,
      expiresAt: doc.expiresAt,
      revokedAt: doc.revokedAt ?? null,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    }));
  },

  async createSharedDateLink(input: {
    planId?: string;
    planVersion?: number;
    shareId: string;
    matchId: string;
    ownerUserId: string;
    ownerFirstName: string;
    matchFirstName: string;
    spotName: string;
    scheduledTime: string;
    expiresAt: Date;
  }): Promise<SharedDateLinkRecord> {
    if (!isDatabaseEnabled()) {
      const now = new Date();
      const record: SharedDateLinkRecord = {
        ...input,
        revokedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      mockSharedDateLinks.set(record.shareId, record);
      return record;
    }

    const doc = await SharedDateLinkModel.create({
      ...input,
      revokedAt: null,
    });
    return {
      shareId: doc.shareId,
      ...(doc.planId ? { planId: doc.planId } : {}),
      ...(doc.planVersion ? { planVersion: doc.planVersion } : {}),
      matchId: doc.matchId,
      ownerUserId: doc.ownerUserId,
      ownerFirstName: doc.ownerFirstName,
      matchFirstName: doc.matchFirstName,
      spotName: doc.spotName,
      scheduledTime: doc.scheduledTime,
      expiresAt: doc.expiresAt,
      revokedAt: doc.revokedAt ?? null,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    };
  },

  async findSharedDateLink(shareId: string): Promise<SharedDateLinkRecord | null> {
    if (!isDatabaseEnabled()) {
      return mockSharedDateLinks.get(shareId) ?? null;
    }

    const doc = await SharedDateLinkModel.findOne({ shareId }).lean();
    if (!doc) return null;
    return {
      shareId: doc.shareId,
      ...(doc.planId ? { planId: doc.planId } : {}),
      ...(doc.planVersion ? { planVersion: doc.planVersion } : {}),
      matchId: doc.matchId,
      ownerUserId: doc.ownerUserId,
      ownerFirstName: doc.ownerFirstName,
      matchFirstName: doc.matchFirstName,
      spotName: doc.spotName,
      scheduledTime: doc.scheduledTime,
      expiresAt: doc.expiresAt,
      revokedAt: doc.revokedAt ?? null,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    };
  },

  async revokeSharedDateLink(
    shareId: string,
    ownerUserId: string,
    revokedAt = new Date()
  ): Promise<SharedDateLinkRecord | null> {
    if (!isDatabaseEnabled()) {
      const existing = mockSharedDateLinks.get(shareId);
      if (!existing || existing.ownerUserId !== ownerUserId) return null;
      const updated: SharedDateLinkRecord = {
        ...existing,
        revokedAt: existing.revokedAt ?? revokedAt,
        updatedAt: revokedAt,
      };
      mockSharedDateLinks.set(shareId, updated);
      return updated;
    }

    const existing = await SharedDateLinkModel.findOne({ shareId, ownerUserId }).lean();
    if (!existing) return null;
    const finalRevokedAt = existing.revokedAt ?? revokedAt;
    const doc = await SharedDateLinkModel.findOneAndUpdate(
      { shareId, ownerUserId },
      { $set: { revokedAt: finalRevokedAt } },
      { new: true }
    ).lean();
    if (!doc) return null;
    return {
      shareId: doc.shareId,
      ...(doc.planId ? { planId: doc.planId } : {}),
      ...(doc.planVersion ? { planVersion: doc.planVersion } : {}),
      matchId: doc.matchId,
      ownerUserId: doc.ownerUserId,
      ownerFirstName: doc.ownerFirstName,
      matchFirstName: doc.matchFirstName,
      spotName: doc.spotName,
      scheduledTime: doc.scheduledTime,
      expiresAt: doc.expiresAt,
      revokedAt: doc.revokedAt ?? null,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    };
  },
};
