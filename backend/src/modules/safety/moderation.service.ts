import { BadRequestError, NotFoundError } from '../../utils/errors.js';
import { safetyRepository, type SafetyReportRecord } from './safety.repository.js';
import type { SafetyReportStatus } from './safetyReport.model.js';

export type ModerationDecision =
  | 'DISMISSED'
  | 'WARNING_ISSUED'
  | 'CONTENT_REMOVED'
  | 'ACCOUNT_SUSPENDED';

const ALLOWED_TRANSITIONS: Record<SafetyReportStatus, SafetyReportStatus[]> = {
  RECEIVED: ['UNDER_REVIEW', 'RESOLVED'],
  UNDER_REVIEW: ['RESOLVED'],
  RESOLVED: [],
  APPEALED: ['APPEAL_DECIDED'],
  APPEAL_DECIDED: [],
};

const DEFAULT_PUBLIC_EXPLANATIONS: Record<ModerationDecision, string> = {
  DISMISSED: 'After review, no policy action was taken on your account.',
  WARNING_ISSUED:
    'Our safety team issued a community-guidelines warning on your account. You may submit an appeal within 48 hours.',
  CONTENT_REMOVED:
    'Content on your profile was removed for violating community guidelines. You may submit an appeal within 48 hours.',
  ACCOUNT_SUSPENDED:
    'Your account has been restricted due to a community-guidelines violation. You may submit an appeal within 48 hours.',
};

export const moderationService = {
  async listQueue(status?: SafetyReportStatus): Promise<SafetyReportRecord[]> {
    return safetyRepository.listAllReportsForModeration(status);
  },

  async reviewReport(
    reviewerId: string,
    reportId: string,
    input: {
      status: 'UNDER_REVIEW' | 'RESOLVED';
      decision?: ModerationDecision;
      notes?: string;
      publicExplanation?: string;
      appealable?: boolean;
    }
  ): Promise<SafetyReportRecord> {
    const existing = await safetyRepository.findSafetyReport(reportId);
    if (!existing) {
      throw new NotFoundError('Safety report not found', 'REPORT_NOT_FOUND');
    }

    const allowed = ALLOWED_TRANSITIONS[existing.status] ?? [];
    if (!allowed.includes(input.status)) {
      throw new BadRequestError(
        `Cannot transition report from ${existing.status} to ${input.status}`,
        'INVALID_MODERATION_TRANSITION'
      );
    }

    if (input.status === 'RESOLVED' && !input.decision) {
      throw new BadRequestError(
        'A moderation decision is required when resolving a report',
        'MODERATION_DECISION_REQUIRED'
      );
    }

    const resolvedPublicExplanation =
      input.publicExplanation ??
      (input.decision ? DEFAULT_PUBLIC_EXPLANATIONS[input.decision] : undefined);

    const now = new Date();
    const updated = await safetyRepository.applyModerationReview(reportId, {
      status: input.status,
      reviewedBy: reviewerId,
      ...(input.status === 'UNDER_REVIEW'
        ? { reviewStartedAt: existing.reviewStartedAt ?? now }
        : { resolvedAt: now, reviewedAt: now }),
      ...(input.decision ? { moderationDecision: input.decision } : {}),
      ...(input.notes ? { moderationNotes: input.notes } : {}),
      ...(resolvedPublicExplanation
        ? { publicExplanation: resolvedPublicExplanation }
        : {}),
      ...(input.appealable !== undefined
        ? { appealable: input.appealable }
        : input.decision
          ? { appealable: input.decision !== 'DISMISSED' }
          : {}),
    });

    if (!updated) {
      throw new NotFoundError('Safety report not found', 'REPORT_NOT_FOUND');
    }
    return updated;
  },
};
