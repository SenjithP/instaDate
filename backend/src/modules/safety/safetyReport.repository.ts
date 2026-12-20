import { randomUUID } from 'node:crypto';
import { isDatabaseEnabled } from '../../config/database.js';
import { SafetyReportModel, type SafetyReportDocument, type SafetyReportStatus } from './safetyReport.model.js';

export type SafetyReportStatusType = SafetyReportStatus;

export interface SafetyReportRecord {
  id: string;
  reporterUserId: string;
  reportedUserId: string;
  matchId?: string;
  datePlanId?: string;
  reason: string;
  details?: string;
  evidenceUrls: string[];
  status: SafetyReportStatusType;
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

const mockSafetyReports = new Map<string, SafetyReportRecord>();

function mapDoc(doc: SafetyReportDocument | any): SafetyReportRecord {
  return {
    id: doc._id.toString(),
    reporterUserId: doc.reporterUserId,
    reportedUserId: doc.reportedUserId,
    ...(doc.matchId ? { matchId: doc.matchId } : {}),
    ...(doc.datePlanId ? { datePlanId: doc.datePlanId } : {}),
    reason: doc.reason,
    ...(doc.details ? { details: doc.details } : {}),
    evidenceUrls: doc.evidenceUrls ?? [],
    status: doc.status,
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

export const safetyReportRepository = {
  async create(input: {
    reporterUserId: string;
    reportedUserId: string;
    matchId?: string;
    datePlanId?: string;
    reason: string;
    details?: string;
    evidenceUrls?: string[];
    legacySource?: string;
    legacySourceId?: string;
  }): Promise<SafetyReportRecord> {
    if (!isDatabaseEnabled()) {
      const record: SafetyReportRecord = {
        id: randomUUID(),
        ...input,
        evidenceUrls: input.evidenceUrls ?? [],
        status: 'RECEIVED',
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      mockSafetyReports.set(record.id, record);
      return record;
    }

    const created = await SafetyReportModel.create({
      ...input,
      evidenceUrls: input.evidenceUrls ?? [],
      status: 'RECEIVED',
    });
    return mapDoc(created);
  },

  async findById(reportId: string): Promise<SafetyReportRecord | null> {
    if (!isDatabaseEnabled()) {
      return mockSafetyReports.get(reportId) ?? null;
    }
    const doc = await SafetyReportModel.findById(reportId).lean();
    return doc ? mapDoc(doc) : null;
  },

  async findByReporter(reporterUserId: string): Promise<SafetyReportRecord[]> {
    if (!isDatabaseEnabled()) {
      return [...mockSafetyReports.values()]
        .filter((r) => r.reporterUserId === reporterUserId)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    }
    const docs = await SafetyReportModel.find({ reporterUserId }).sort({ createdAt: -1 }).lean();
    return docs.map(mapDoc);
  },

  async findByReported(reportedUserId: string): Promise<SafetyReportRecord[]> {
    if (!isDatabaseEnabled()) {
      return [...mockSafetyReports.values()]
        .filter((r) => r.reportedUserId === reportedUserId)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    }
    const docs = await SafetyReportModel.find({ reportedUserId }).sort({ createdAt: -1 }).lean();
    return docs.map(mapDoc);
  },

  async findByMatchId(matchId: string): Promise<SafetyReportRecord[]> {
    if (!isDatabaseEnabled()) {
      return [...mockSafetyReports.values()]
        .filter((r) => r.matchId === matchId)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    }
    const docs = await SafetyReportModel.find({ matchId }).sort({ createdAt: -1 }).lean();
    return docs.map(mapDoc);
  },

  async findByDatePlanId(datePlanId: string): Promise<SafetyReportRecord[]> {
    if (!isDatabaseEnabled()) {
      return [...mockSafetyReports.values()]
        .filter((r) => r.datePlanId === datePlanId)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    }
    const docs = await SafetyReportModel.find({ datePlanId }).sort({ createdAt: -1 }).lean();
    return docs.map(mapDoc);
  },

  async findByStatus(status: SafetyReportStatusType): Promise<SafetyReportRecord[]> {
    if (!isDatabaseEnabled()) {
      return [...mockSafetyReports.values()]
        .filter((r) => r.status === status)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    }
    const docs = await SafetyReportModel.find({ status }).sort({ createdAt: -1 }).lean();
    return docs.map(mapDoc);
  },

  async updateStatus(
    reportId: string,
    status: SafetyReportStatusType
  ): Promise<SafetyReportRecord | null> {
    if (!isDatabaseEnabled()) {
      const existing = mockSafetyReports.get(reportId);
      if (!existing) return null;
      const updated: SafetyReportRecord = {
        ...existing,
        status,
        updatedAt: new Date(),
      };
      mockSafetyReports.set(reportId, updated);
      return updated;
    }

    const doc = await SafetyReportModel.findByIdAndUpdate(
      reportId,
      { $set: { status, updatedAt: new Date() } },
      { new: true }
    ).lean();
    return doc ? mapDoc(doc) : null;
  },

  async submitAppeal(
    reportId: string,
    appeal: {
      reason: string;
      evidenceUrls: string[];
      submittedAt: Date;
    }
  ): Promise<SafetyReportRecord | null> {
    if (!isDatabaseEnabled()) {
      const existing = mockSafetyReports.get(reportId);
      if (!existing) return null;
      const updated: SafetyReportRecord = {
        ...existing,
        status: 'APPEALED',
        appeal,
        updatedAt: new Date(),
      };
      mockSafetyReports.set(reportId, updated);
      return updated;
    }

    const doc = await SafetyReportModel.findByIdAndUpdate(
      reportId,
      { $set: { status: 'APPEALED', appeal, updatedAt: new Date() } },
      { new: true }
    ).lean();
    return doc ? mapDoc(doc) : null;
  },

  async resolveAppeal(
    reportId: string,
    decision: string,
    reviewerNotes?: string
  ): Promise<SafetyReportRecord | null> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const existing = mockSafetyReports.get(reportId);
      if (!existing || !existing.appeal) return null;
      const updated: SafetyReportRecord = {
        ...existing,
        status: 'APPEAL_DECIDED',
        appeal: {
          ...existing.appeal,
          decision,
          reviewedAt: now,
          ...(reviewerNotes ? { reviewerNotes } : {}),
        },
        updatedAt: now,
      };
      mockSafetyReports.set(reportId, updated);
      return updated;
    }

    const doc = await SafetyReportModel.findByIdAndUpdate(
      reportId,
      {
        $set: {
          status: 'APPEAL_DECIDED',
          'appeal.decision': decision,
          'appeal.reviewedAt': now,
          ...(reviewerNotes ? { 'appeal.reviewerNotes': reviewerNotes } : {}),
          updatedAt: now,
        },
      },
      { new: true }
    ).lean();
    return doc ? mapDoc(doc) : null;
  },
};