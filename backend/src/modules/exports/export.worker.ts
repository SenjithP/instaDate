import { randomUUID } from 'node:crypto';
import { isDatabaseEnabled } from '../../config/database.js';
import { safetyRepository } from '../safety/safety.repository.js';
import { userRepository } from '../users/user.repository.js';
import {
  DataExportRequestModel,
  type DataExportRequestDoc,
  type ExportStatus,
} from './export.model.js';

export interface ExportRecord {
  id: string;
  userId: string;
  status: ExportStatus;
  downloadToken: string;
  payloadJson?: string;
  expiresAt: Date;
  attempts: number;
  processingLeaseExpiresAt?: Date;
  processingOwnerId?: string;
  errorMessage?: string;
  createdAt: Date;
  updatedAt: Date;
}

const mockExports = new Map<string, ExportRecord>();
const EXPORT_EXPIRY_MS = 7 * 24 * 60 * 60 * 1000; // PD-022: 7 days
export const EXPORT_LEASE_MS = 60_000;
export const MAX_EXPORT_ATTEMPTS = 3;

function toExportRecord(doc: DataExportRequestDoc & { _id: { toString(): string } }): ExportRecord {
  return {
    id: doc._id.toString(),
    userId: doc.userId,
    status: doc.status,
    downloadToken: doc.downloadToken,
    ...(doc.payloadJson ? { payloadJson: doc.payloadJson } : {}),
    expiresAt: doc.expiresAt,
    attempts: doc.attempts,
    ...(doc.processingLeaseExpiresAt
      ? { processingLeaseExpiresAt: doc.processingLeaseExpiresAt }
      : {}),
    ...(doc.processingOwnerId ? { processingOwnerId: doc.processingOwnerId } : {}),
    ...(doc.errorMessage ? { errorMessage: doc.errorMessage } : {}),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function isDuplicateKeyError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: unknown }).code === 11000
  );
}

export const exportRepository = {
  async findActiveByUserId(userId: string): Promise<ExportRecord | null> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      for (const rec of mockExports.values()) {
        if (
          rec.userId === userId &&
          rec.expiresAt > now &&
          (rec.status === 'PENDING' ||
            rec.status === 'PROCESSING' ||
            rec.status === 'READY')
        ) {
          return rec;
        }
      }
      return null;
    }

    const doc = await DataExportRequestModel.findOne({
      userId,
      expiresAt: { $gt: now },
      status: { $in: ['PENDING', 'PROCESSING', 'READY'] },
    })
      .sort({ createdAt: -1 })
      .lean();
    return doc ? toExportRecord(doc) : null;
  },

  async create(userId: string): Promise<ExportRecord> {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + EXPORT_EXPIRY_MS);
    const downloadToken = randomUUID();

    if (!isDatabaseEnabled()) {
      const rec: ExportRecord = {
        id: randomUUID(),
        userId,
        status: 'PENDING',
        downloadToken,
        expiresAt,
        attempts: 0,
        createdAt: now,
        updatedAt: now,
      };
      mockExports.set(rec.id, rec);
      return rec;
    }

    const doc = await DataExportRequestModel.create({
      userId,
      status: 'PENDING',
      downloadToken,
      expiresAt,
      attempts: 0,
    });
    return toExportRecord(doc);
  },

  async createOrGetActive(
    userId: string
  ): Promise<{ record: ExportRecord; created: boolean }> {
    const now = new Date();

    if (!isDatabaseEnabled()) {
      for (const rec of mockExports.values()) {
        if (
          rec.userId === userId &&
          rec.expiresAt > now &&
          (rec.status === 'PENDING' ||
            rec.status === 'PROCESSING' ||
            rec.status === 'READY')
        ) {
          return { record: rec, created: false };
        }
      }
      const created = await this.create(userId);
      return { record: created, created: true };
    }

    // Expire any stale active export for this user so it does not block a fresh one
    await DataExportRequestModel.updateMany(
      {
        userId,
        expiresAt: { $lte: now },
        status: { $in: ['PENDING', 'PROCESSING', 'READY'] },
      },
      { $set: { status: 'EXPIRED' }, $unset: { payloadJson: 1 } }
    );

    const existing = await this.findActiveByUserId(userId);
    if (existing) {
      return { record: existing, created: false };
    }

    try {
      const created = await this.create(userId);
      return { record: created, created: true };
    } catch (err) {
      if (isDuplicateKeyError(err)) {
        const raced = await this.findActiveByUserId(userId);
        if (raced) {
          return { record: raced, created: false };
        }
      }
      throw err;
    }
  },

  async findById(id: string): Promise<ExportRecord | null> {
    if (!isDatabaseEnabled()) {
      return mockExports.get(id) ?? null;
    }
    const doc = await DataExportRequestModel.findById(id).lean();
    return doc ? toExportRecord(doc) : null;
  },

  async updateById(
    id: string,
    patch: Partial<
      Pick<
        ExportRecord,
        | 'status'
        | 'payloadJson'
        | 'attempts'
        | 'processingLeaseExpiresAt'
        | 'processingOwnerId'
        | 'errorMessage'
      >
    >
  ): Promise<ExportRecord | null> {
    if (!isDatabaseEnabled()) {
      const existing = mockExports.get(id);
      if (!existing) return null;
      const updated = { ...existing, ...patch, updatedAt: new Date() };
      mockExports.set(id, updated);
      return updated;
    }
    const doc = await DataExportRequestModel.findByIdAndUpdate(
      id,
      { $set: patch },
      { new: true }
    ).lean();
    return doc ? toExportRecord(doc) : null;
  },

  async claimForProcessing(
    id: string,
    now: Date = new Date()
  ): Promise<ExportRecord | null> {
    const leaseExpiresAt = new Date(now.getTime() + EXPORT_LEASE_MS);
    const ownerId = randomUUID();

    if (!isDatabaseEnabled()) {
      const existing = mockExports.get(id);
      if (!existing || existing.attempts >= MAX_EXPORT_ATTEMPTS) {
        return null;
      }
      const isClaimable =
        existing.status === 'PENDING' ||
        existing.status === 'FAILED' ||
        (existing.status === 'PROCESSING' &&
          (!existing.processingLeaseExpiresAt ||
            existing.processingLeaseExpiresAt <= now));
      if (!isClaimable) {
        return null;
      }
      const claimed: ExportRecord = {
        ...existing,
        status: 'PROCESSING',
        attempts: existing.attempts + 1,
        processingLeaseExpiresAt: leaseExpiresAt,
        processingOwnerId: ownerId,
        updatedAt: now,
      };
      mockExports.set(id, claimed);
      return claimed;
    }

    const doc = await DataExportRequestModel.findOneAndUpdate(
      {
        _id: id,
        attempts: { $lt: MAX_EXPORT_ATTEMPTS },
        $or: [
          { status: { $in: ['PENDING', 'FAILED'] } },
          {
            status: 'PROCESSING',
            $or: [
              { processingLeaseExpiresAt: { $lte: now } },
              { processingLeaseExpiresAt: { $exists: false } },
              { processingLeaseExpiresAt: null },
            ],
          },
        ],
      },
      {
        $set: {
          status: 'PROCESSING',
          processingLeaseExpiresAt: leaseExpiresAt,
          processingOwnerId: ownerId,
        },
        $inc: { attempts: 1 },
      },
      { new: true }
    ).lean();
    return doc ? toExportRecord(doc) : null;
  },

  async finishWithLease(
    id: string,
    ownerId: string,
    patch: { status: 'READY' | 'FAILED'; payloadJson?: string; errorMessage?: string }
  ): Promise<ExportRecord | null> {
    if (!isDatabaseEnabled()) {
      const existing = mockExports.get(id);
      if (!existing || existing.processingOwnerId !== ownerId) {
        return null;
      }
      const next: ExportRecord = {
        ...existing,
        status: patch.status,
        ...(patch.payloadJson !== undefined ? { payloadJson: patch.payloadJson } : {}),
        ...(patch.errorMessage !== undefined ? { errorMessage: patch.errorMessage } : {}),
        updatedAt: new Date(),
      };
      delete next.processingLeaseExpiresAt;
      delete next.processingOwnerId;
      mockExports.set(id, next);
      return next;
    }

    const doc = await DataExportRequestModel.findOneAndUpdate(
      { _id: id, processingOwnerId: ownerId },
      {
        $set: patch,
        $unset: { processingLeaseExpiresAt: 1, processingOwnerId: 1 },
      },
      { new: true }
    ).lean();
    return doc ? toExportRecord(doc) : null;
  },

  async findPendingOrRetryableIds(
    limit = 20,
    now: Date = new Date()
  ): Promise<string[]> {
    if (!isDatabaseEnabled()) {
      for (const [id, rec] of mockExports.entries()) {
        if (
          rec.status === 'PROCESSING' &&
          rec.attempts >= MAX_EXPORT_ATTEMPTS &&
          (!rec.processingLeaseExpiresAt || rec.processingLeaseExpiresAt <= now)
        ) {
          const failed: ExportRecord = {
            ...rec,
            status: 'FAILED',
            errorMessage: 'Export exceeded maximum retry attempts after interruption',
            updatedAt: now,
          };
          delete failed.processingLeaseExpiresAt;
          delete failed.processingOwnerId;
          mockExports.set(id, failed);
        }
      }
      return [...mockExports.values()]
        .filter(
          (r) =>
            r.expiresAt > now &&
            r.attempts < MAX_EXPORT_ATTEMPTS &&
            (r.status === 'PENDING' ||
              r.status === 'FAILED' ||
              (r.status === 'PROCESSING' &&
                (!r.processingLeaseExpiresAt || r.processingLeaseExpiresAt <= now)))
        )
        .slice(0, limit)
        .map((r) => r.id);
    }

    // Fail bounded-retry exhausted jobs whose processing lease expired
    await DataExportRequestModel.updateMany(
      {
        status: 'PROCESSING',
        attempts: { $gte: MAX_EXPORT_ATTEMPTS },
        $or: [
          { processingLeaseExpiresAt: { $lte: now } },
          { processingLeaseExpiresAt: { $exists: false } },
          { processingLeaseExpiresAt: null },
        ],
      },
      {
        $set: {
          status: 'FAILED',
          errorMessage: 'Export exceeded maximum retry attempts after interruption',
        },
        $unset: { processingLeaseExpiresAt: 1, processingOwnerId: 1 },
      }
    );

    const docs = await DataExportRequestModel.find({
      expiresAt: { $gt: now },
      attempts: { $lt: MAX_EXPORT_ATTEMPTS },
      $or: [
        { status: { $in: ['PENDING', 'FAILED'] } },
        {
          status: 'PROCESSING',
          $or: [
            { processingLeaseExpiresAt: { $lte: now } },
            { processingLeaseExpiresAt: { $exists: false } },
            { processingLeaseExpiresAt: null },
          ],
        },
      ],
    })
      .select('_id')
      .limit(limit)
      .lean();
    return docs.map((d) => d._id.toString());
  },

  async expireAndClearPayloads(now = new Date()): Promise<number> {
    if (!isDatabaseEnabled()) {
      let count = 0;
      for (const [id, rec] of mockExports.entries()) {
        if (rec.expiresAt <= now && rec.status !== 'EXPIRED') {
          const next = { ...rec, status: 'EXPIRED' as const, updatedAt: now };
          delete next.payloadJson;
          delete next.processingLeaseExpiresAt;
          delete next.processingOwnerId;
          mockExports.set(id, next);
          count += 1;
        }
      }
      return count;
    }
    const res = await DataExportRequestModel.updateMany(
      { expiresAt: { $lte: now }, status: { $ne: 'EXPIRED' } },
      {
        $set: { status: 'EXPIRED' },
        $unset: {
          payloadJson: 1,
          processingLeaseExpiresAt: 1,
          processingOwnerId: 1,
        },
      }
    );
    return res.modifiedCount;
  },
};

export async function processExportJob(exportId: string): Promise<void> {
  const claimed = await exportRepository.claimForProcessing(exportId);
  if (!claimed || !claimed.processingOwnerId) {
    return;
  }
  const ownerId = claimed.processingOwnerId;
  const record = claimed;

  try {
    const user = await userRepository.findById(record.userId);
    if (!user) {
      throw new Error('User not found for export');
    }

    const trustedContacts = await safetyRepository.listTrustedContacts(
      record.userId
    );
    const blocks = await safetyRepository.listBlocksByActor(record.userId);

    // Explicitly include only permitted owner data; exclude secrets, moderator notes, and peer data.
    const exportPayload = {
      exportedAt: new Date().toISOString(),
      exportId: record.id,
      expiresAt: record.expiresAt.toISOString(),
      profile: {
        id: user.id,
        email: user.email ?? null,
        phoneE164: user.phoneE164 ?? null,
        displayName: user.displayName ?? null,
        dateOfBirth: user.dateOfBirth ? user.dateOfBirth.toISOString() : null,
        gender: user.gender ?? null,
        interestedIn: user.interestedIn ?? null,
        intentions: user.intentions ?? [],
        relationshipStructure: user.relationshipStructure ?? null,
        prompts: user.prompts ?? {},
        media: (user.media ?? []).map((m) => ({
          slotIndex: m.slotIndex,
          type: m.type,
          url: m.url,
        })),
        createdAt: user.createdAt.toISOString(),
      },
      settings: user.settings ?? {},
      trustedContacts: trustedContacts.map((c) => ({
        name: c.name,
        phone: c.phoneE164,
        status: c.consentStatus,
      })),
      blockedUsersCount: blocks.length,
    };

    await exportRepository.finishWithLease(exportId, ownerId, {
      status: 'READY',
      payloadJson: JSON.stringify(exportPayload, null, 2),
    });
  } catch (err) {
    await exportRepository.finishWithLease(exportId, ownerId, {
      status: 'FAILED',
      errorMessage: err instanceof Error ? err.message : 'Export generation failed',
    });
  }
}

export async function processPendingExports(
  now: Date = new Date()
): Promise<{
  processed: number;
  expired: number;
}> {
  const expired = await exportRepository.expireAndClearPayloads(now);
  const ids = await exportRepository.findPendingOrRetryableIds(20, now);
  for (const id of ids) {
    await processExportJob(id);
  }
  return { processed: ids.length, expired };
}
