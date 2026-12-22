import { randomUUID } from 'node:crypto';
import { isDatabaseEnabled } from '../../config/database.js';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../utils/errors.js';
import { evidenceService } from './evidence.service.js';
import { ModerationAppealModel, type ModerationAppealStatus } from './moderationAppeal.model.js';
import { safetyRepository } from './safety.repository.js';

export const APPEAL_SLA_HOURS = 48;
export const APPEAL_SLA_MS = APPEAL_SLA_HOURS * 60 * 60 * 1000;

export interface ModerationAppealRecord {
  id: string;
  reportId: string;
  appellantUserId: string;
  reason: string;
  evidenceUrls: string[];
  status: ModerationAppealStatus;
  clientAppealId?: string;
  slaDeadlineAt: Date;
  isOverdue: boolean;
  reportSyncPending?: boolean;
  targetReportStatus?: 'APPEALED' | 'APPEAL_DECIDED';
  reportSyncVersion?: number;
  decisionNotes?: string;
  reviewedBy?: string;
  reviewedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const mockAppeals = new Map<string, ModerationAppealRecord>();

function computeOverdue(status: ModerationAppealStatus, slaDeadlineAt: Date, now = new Date()): boolean {
  return (
    (status === 'SUBMITTED' || status === 'UNDER_REVIEW') &&
    slaDeadlineAt.getTime() <= now.getTime()
  );
}

function mapAppealDoc(doc: any, now = new Date()): ModerationAppealRecord {
  const status = doc.status as ModerationAppealStatus;
  const slaDeadlineAt = doc.slaDeadlineAt
    ? new Date(doc.slaDeadlineAt)
    : new Date((doc.createdAt ? new Date(doc.createdAt).getTime() : Date.now()) + APPEAL_SLA_MS);
  return {
    id: doc._id.toString(),
    reportId: doc.reportId,
    appellantUserId: doc.appellantUserId,
    reason: doc.reason,
    evidenceUrls: Array.isArray(doc.evidenceUrls) ? doc.evidenceUrls : [],
    status,
    ...(doc.clientAppealId ? { clientAppealId: doc.clientAppealId } : {}),
    slaDeadlineAt,
    isOverdue: computeOverdue(status, slaDeadlineAt, now),
    ...(doc.reportSyncPending !== undefined ? { reportSyncPending: Boolean(doc.reportSyncPending) } : {}),
    ...(doc.targetReportStatus ? { targetReportStatus: doc.targetReportStatus } : {}),
    ...(doc.reportSyncVersion !== undefined ? { reportSyncVersion: Number(doc.reportSyncVersion) } : {}),
    ...(doc.decisionNotes ? { decisionNotes: doc.decisionNotes } : {}),
    ...(doc.reviewedBy ? { reviewedBy: doc.reviewedBy } : {}),
    ...(doc.reviewedAt ? { reviewedAt: doc.reviewedAt } : {}),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function allowedFromForTarget(targetStatus: 'APPEALED' | 'APPEAL_DECIDED') {
  return targetStatus === 'APPEALED'
    ? (['RESOLVED'] as const)
    : (['RESOLVED', 'APPEALED'] as const);
}

export const appealService = {
  async reconcilePendingReportSync(now = new Date()): Promise<{ reconciledCount: number; overdueCount: number }> {
    let reconciledCount = 0;
    let overdueCount = 0;

    if (!isDatabaseEnabled()) {
      for (const [id, appeal] of mockAppeals.entries()) {
        if (computeOverdue(appeal.status, appeal.slaDeadlineAt, now)) {
          overdueCount += 1;
        }
        if (appeal.reportSyncPending && appeal.targetReportStatus) {
          const targetStatus = appeal.targetReportStatus;
          const syncVersion = appeal.reportSyncVersion ?? 0;
          await safetyRepository.updateSafetyReportStatus(
            appeal.reportId,
            targetStatus,
            [...allowedFromForTarget(targetStatus)]
          );
          const latest = mockAppeals.get(id);
          if (
            latest &&
            latest.reportSyncPending &&
            latest.targetReportStatus === targetStatus &&
            (latest.reportSyncVersion ?? 0) === syncVersion
          ) {
            mockAppeals.set(id, { ...latest, reportSyncPending: false, updatedAt: now });
          }
          reconciledCount += 1;
        }
      }
      return { reconciledCount, overdueCount };
    }

    const pending = await ModerationAppealModel.find({
      reportSyncPending: true,
      targetReportStatus: { $in: ['APPEALED', 'APPEAL_DECIDED'] },
    }).lean();

    for (const doc of pending) {
      const targetStatus = (doc as any).targetReportStatus as 'APPEALED' | 'APPEAL_DECIDED';
      const syncVersion = Number((doc as any).reportSyncVersion ?? 0);
      await safetyRepository.updateSafetyReportStatus(
        doc.reportId,
        targetStatus,
        [...allowedFromForTarget(targetStatus)]
      );
      await ModerationAppealModel.updateOne(
        {
          _id: doc._id,
          reportSyncPending: true,
          targetReportStatus: targetStatus,
          reportSyncVersion: syncVersion,
        },
        { $set: { reportSyncPending: false } }
      );
      reconciledCount += 1;
    }

    overdueCount = await ModerationAppealModel.countDocuments({
      status: { $in: ['SUBMITTED', 'UNDER_REVIEW'] },
      slaDeadlineAt: { $lte: now },
    });

    return { reconciledCount, overdueCount };
  },

  async submitAppeal(
    userId: string,
    input: {
      reportId: string;
      reason: string;
      evidenceUrls?: string[];
      clientAppealId?: string;
    }
  ): Promise<ModerationAppealRecord> {
    await this.reconcilePendingReportSync().catch(() => {});

    if (input.clientAppealId) {
      if (!isDatabaseEnabled()) {
        for (const existing of mockAppeals.values()) {
          if (
            existing.appellantUserId === userId &&
            existing.clientAppealId === input.clientAppealId
          ) {
            return existing;
          }
        }
      } else {
        const existing = await ModerationAppealModel.findOne({
          appellantUserId: userId,
          clientAppealId: input.clientAppealId,
        }).lean();
        if (existing) {
          return mapAppealDoc(existing);
        }
      }
    }

    const report = await safetyRepository.findSafetyReport(input.reportId);
    if (!report) {
      throw new NotFoundError('Safety report not found', 'REPORT_NOT_FOUND');
    }
    if (report.reportedUserId !== userId) {
      throw new ForbiddenError(
        'Only the affected user may appeal a moderation decision',
        'FORBIDDEN'
      );
    }
    if (isDatabaseEnabled()) {
      const existingActive = await ModerationAppealModel.findOne({
        reportId: input.reportId,
        appellantUserId: userId,
        status: { $in: ['SUBMITTED', 'UNDER_REVIEW'] },
      }).lean();
      if (existingActive) {
        throw new ConflictError(
          'An active appeal already exists for this moderation decision',
          'ACTIVE_APPEAL_EXISTS'
        );
      }
    }
    if (report.status !== 'RESOLVED' || report.appealable === false) {
      throw new BadRequestError(
        'This moderation decision is not eligible for appeal',
        'APPEAL_NOT_ELIGIBLE'
      );
    }

    const validatedEvidence = await evidenceService.validateEvidenceUrls(
      userId,
      input.evidenceUrls,
      'moderation-appeals'
    );

    const now = new Date();
    const slaDeadlineAt = new Date(now.getTime() + APPEAL_SLA_MS);

    if (!isDatabaseEnabled()) {
      for (const existing of mockAppeals.values()) {
        if (
          existing.reportId === input.reportId &&
          existing.appellantUserId === userId &&
          (existing.status === 'SUBMITTED' || existing.status === 'UNDER_REVIEW')
        ) {
          throw new ConflictError(
            'An active appeal already exists for this moderation decision',
            'ACTIVE_APPEAL_EXISTS'
          );
        }
      }
      const record: ModerationAppealRecord = {
        id: randomUUID(),
        reportId: input.reportId,
        appellantUserId: userId,
        reason: input.reason,
        evidenceUrls: validatedEvidence,
        status: 'SUBMITTED',
        slaDeadlineAt,
        isOverdue: false,
        reportSyncPending: true,
        targetReportStatus: 'APPEALED',
        reportSyncVersion: 1,
        ...(input.clientAppealId ? { clientAppealId: input.clientAppealId } : {}),
        createdAt: now,
        updatedAt: now,
      };
      mockAppeals.set(record.id, record);
      await safetyRepository.updateSafetyReportStatus(input.reportId, 'APPEALED', ['RESOLVED']);
      const latest = mockAppeals.get(record.id);
      if (latest && latest.targetReportStatus === 'APPEALED' && latest.reportSyncVersion === 1) {
        const synced = { ...latest, reportSyncPending: false };
        mockAppeals.set(record.id, synced);
        return synced;
      }
      return latest ?? record;
    }

    let created;
    try {
      created = await ModerationAppealModel.create({
        reportId: input.reportId,
        appellantUserId: userId,
        reason: input.reason,
        evidenceUrls: validatedEvidence,
        status: 'SUBMITTED',
        slaDeadlineAt,
        reportSyncPending: true,
        targetReportStatus: 'APPEALED',
        reportSyncVersion: 1,
        ...(input.clientAppealId ? { clientAppealId: input.clientAppealId } : {}),
      });
    } catch (err: any) {
      if (err?.code === 11000) {
        if (input.clientAppealId) {
          const existing = await ModerationAppealModel.findOne({
            appellantUserId: userId,
            clientAppealId: input.clientAppealId,
          }).lean();
          if (existing) return mapAppealDoc(existing);
        }
        throw new ConflictError(
          'An active appeal already exists for this moderation decision',
          'ACTIVE_APPEAL_EXISTS'
        );
      }
      throw err;
    }

    await safetyRepository.updateSafetyReportStatus(input.reportId, 'APPEALED', ['RESOLVED']);
    await ModerationAppealModel.updateOne(
      {
        _id: created._id,
        reportSyncPending: true,
        targetReportStatus: 'APPEALED',
        reportSyncVersion: 1,
      },
      { $set: { reportSyncPending: false } }
    );
    return mapAppealDoc({ ...(created.toObject ? created.toObject() : created), reportSyncPending: false });
  },

  async listMyAppeals(userId: string): Promise<ModerationAppealRecord[]> {
    await this.reconcilePendingReportSync().catch(() => {});
    const now = new Date();
    if (!isDatabaseEnabled()) {
      return [...mockAppeals.values()]
        .filter((a) => a.appellantUserId === userId)
        .map((a) => ({ ...a, isOverdue: computeOverdue(a.status, a.slaDeadlineAt, now) }))
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    }
    const docs = await ModerationAppealModel.find({ appellantUserId: userId })
      .sort({ createdAt: -1 })
      .lean();
    return docs.map((d) => mapAppealDoc(d, now));
  },

  async listModerationAppeals(options?: {
    status?: ModerationAppealStatus;
    overdueOnly?: boolean;
  }): Promise<ModerationAppealRecord[]> {
    await this.reconcilePendingReportSync().catch(() => {});
    const now = new Date();
    if (!isDatabaseEnabled()) {
      let list = [...mockAppeals.values()].map((a) => ({
        ...a,
        isOverdue: computeOverdue(a.status, a.slaDeadlineAt, now),
      }));
      if (options?.status) list = list.filter((a) => a.status === options.status);
      if (options?.overdueOnly) list = list.filter((a) => a.isOverdue);
      return list.sort((a, b) => a.slaDeadlineAt.getTime() - b.slaDeadlineAt.getTime());
    }
    const query: any = {};
    if (options?.status) query.status = options.status;
    if (options?.overdueOnly) {
      query.status = { $in: ['SUBMITTED', 'UNDER_REVIEW'] };
      query.slaDeadlineAt = { $lte: now };
    }
    const docs = await ModerationAppealModel.find(query)
      .sort({ slaDeadlineAt: 1, createdAt: 1 })
      .lean();
    return docs.map((d) => mapAppealDoc(d, now));
  },

  async getModerationAppealById(appealId: string): Promise<ModerationAppealRecord> {
    await this.reconcilePendingReportSync().catch(() => {});
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const found = mockAppeals.get(appealId);
      if (!found) throw new NotFoundError('Appeal not found', 'APPEAL_NOT_FOUND');
      return { ...found, isOverdue: computeOverdue(found.status, found.slaDeadlineAt, now) };
    }
    const doc = await ModerationAppealModel.findById(appealId).lean();
    if (!doc) throw new NotFoundError('Appeal not found', 'APPEAL_NOT_FOUND');
    return mapAppealDoc(doc, now);
  },

  async decideAppeal(
    reviewerId: string,
    appealId: string,
    input: { outcome: 'UPHELD' | 'OVERTURNED'; notes?: string }
  ): Promise<ModerationAppealRecord> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const existing = mockAppeals.get(appealId);
      if (!existing) {
        throw new NotFoundError('Appeal not found', 'APPEAL_NOT_FOUND');
      }
      if (existing.status !== 'SUBMITTED' && existing.status !== 'UNDER_REVIEW') {
        throw new BadRequestError('Appeal has already been decided', 'APPEAL_ALREADY_DECIDED');
      }
      const nextVersion = (existing.reportSyncVersion ?? 0) + 1;
      const updated: ModerationAppealRecord = {
        ...existing,
        status: input.outcome,
        isOverdue: false,
        reportSyncPending: true,
        targetReportStatus: 'APPEAL_DECIDED',
        reportSyncVersion: nextVersion,
        reviewedBy: reviewerId,
        reviewedAt: now,
        ...(input.notes ? { decisionNotes: input.notes } : {}),
        updatedAt: now,
      };
      mockAppeals.set(appealId, updated);
      await safetyRepository.updateSafetyReportStatus(
        existing.reportId,
        'APPEAL_DECIDED',
        ['RESOLVED', 'APPEALED']
      );
      const latest = mockAppeals.get(appealId);
      if (
        latest &&
        latest.targetReportStatus === 'APPEAL_DECIDED' &&
        latest.reportSyncVersion === nextVersion
      ) {
        const synced = { ...latest, reportSyncPending: false };
        mockAppeals.set(appealId, synced);
        return synced;
      }
      return latest ?? updated;
    }

    const updatedDoc = await ModerationAppealModel.findOneAndUpdate(
      { _id: appealId, status: { $in: ['SUBMITTED', 'UNDER_REVIEW'] } },
      {
        $set: {
          status: input.outcome,
          reportSyncPending: true,
          targetReportStatus: 'APPEAL_DECIDED',
          reviewedBy: reviewerId,
          reviewedAt: now,
          ...(input.notes ? { decisionNotes: input.notes } : {}),
        },
        $inc: { reportSyncVersion: 1 },
      },
      { new: true }
    ).lean();
    if (!updatedDoc) {
      const exists = await ModerationAppealModel.findById(appealId).lean();
      if (!exists) throw new NotFoundError('Appeal not found', 'APPEAL_NOT_FOUND');
      throw new BadRequestError('Appeal has already been decided', 'APPEAL_ALREADY_DECIDED');
    }
    const syncVersion = Number((updatedDoc as any).reportSyncVersion ?? 0);
    await safetyRepository.updateSafetyReportStatus(
      updatedDoc.reportId,
      'APPEAL_DECIDED',
      ['RESOLVED', 'APPEALED']
    );
    await ModerationAppealModel.updateOne(
      {
        _id: appealId,
        reportSyncPending: true,
        targetReportStatus: 'APPEAL_DECIDED',
        reportSyncVersion: syncVersion,
      },
      { $set: { reportSyncPending: false } }
    );
    return mapAppealDoc({ ...updatedDoc, reportSyncPending: false }, now);
  },
};
