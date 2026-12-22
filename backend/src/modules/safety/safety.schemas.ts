import { z } from 'zod';
import { sanitizePromptText } from '../profile/profile.schemas.js';

export const addTrustedContactSchema = z.object({
  name: z
    .string()
    .transform((v) => sanitizePromptText(v))
    .pipe(z.string().min(2).max(60)),
  phone: z
    .string()
    .trim()
    .min(6, 'Valid phone number is required')
    .max(24),
  relation: z
    .string()
    .transform((v) => sanitizePromptText(v))
    .pipe(z.string().min(2).max(40)),
});

export const updateTrustedContactSchema = z
  .object({
    name: z
      .string()
      .transform((v) => sanitizePromptText(v))
      .pipe(z.string().min(2).max(60))
      .optional(),
    phone: z
      .string()
      .trim()
      .min(6, 'Valid phone number is required')
      .max(24)
      .optional(),
    relation: z
      .string()
      .transform((v) => sanitizePromptText(v))
      .pipe(z.string().min(2).max(40))
      .optional(),
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.phone !== undefined ||
      data.relation !== undefined,
    { message: 'At least one field must be provided' }
  );

export const shareDateSchema = z.object({
  planId: z.string().trim().min(1).max(64),
  planVersion: z.number().int().positive(),
  matchId: z.string().trim().min(1),
  spotName: z
    .string()
    .transform((v) => sanitizePromptText(v))
    .pipe(z.string().min(2).max(120)),
  scheduledTime: z
    .string()
    .transform((v) => sanitizePromptText(v))
    .pipe(z.string().min(2).max(80)),
  expiryHours: z.union([z.literal(1), z.literal(4), z.literal(8), z.literal(24)]).optional(),
  recipientContactIds: z
    .array(z.string().trim().min(1))
    .min(1, 'Select at least one confirmed trusted contact')
    .max(3),
});

export const sosSchema = z.object({
  dateId: z.string().trim().optional(),
  clientOperationId: z.string().trim().min(1).max(120).optional(),
  coordinates: z
    .object({
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
    })
    .optional(),
  notes: z
    .string()
    .transform((v) => sanitizePromptText(v))
    .pipe(z.string().max(300))
    .optional(),
});

// Legacy endpoint - combined report and block
// blockUser: true = block AND report; false = report only; undefined = report only (no automatic block)
export const reportBlockSchema = z.object({
  targetUserId: z.string().trim().min(1, 'targetUserId is required'),
  reason: z.enum(['Fake profile', 'Rude', 'Unsafe', 'Spam', 'Other']),
  details: z
    .string()
    .transform((v) => sanitizePromptText(v))
    .pipe(z.string().max(500))
    .optional(),
  blockUser: z.boolean().optional(),
});

// New independent report endpoint
export const reportSchema = z.object({
  targetUserId: z.string().trim().min(1, 'targetUserId is required'),
  matchId: z.string().trim().min(1).optional(),
  datePlanId: z.string().trim().min(1).optional(),
  clientSubmissionId: z.string().trim().min(1).max(120).optional(),
  reason: z.enum(['Fake profile', 'Rude', 'Unsafe', 'Spam', 'Other']),
  details: z
    .string()
    .transform((v) => sanitizePromptText(v))
    .pipe(z.string().max(500))
    .optional(),
  evidenceUrls: z
    .array(z.string().url())
    .max(5, 'At most 5 evidence files may be attached')
    .optional(),
});

export const evidenceSignatureSchema = z.object({
  category: z.enum(['safety-evidence', 'moderation-appeals']).default('safety-evidence'),
});

export const moderationReviewSchema = z.object({
  status: z.enum(['UNDER_REVIEW', 'RESOLVED']),
  decision: z
    .enum(['DISMISSED', 'WARNING_ISSUED', 'CONTENT_REMOVED', 'ACCOUNT_SUSPENDED'])
    .optional(),
  notes: z
    .string()
    .transform((v) => sanitizePromptText(v))
    .pipe(z.string().max(500))
    .optional(),
  publicExplanation: z
    .string()
    .transform((v) => sanitizePromptText(v))
    .pipe(z.string().max(500))
    .optional(),
  appealable: z.boolean().optional(),
});

export const submitAppealSchema = z.object({
  reportId: z.string().trim().min(1, 'reportId is required'),
  clientAppealId: z.string().trim().min(1).max(120).optional(),
  reason: z
    .string()
    .transform((v) => sanitizePromptText(v))
    .pipe(z.string().min(5, 'Appeal reason must be at least 5 characters').max(800)),
  evidenceUrls: z
    .array(z.string().url())
    .max(5, 'At most 5 evidence files may be attached')
    .optional(),
});

export const decideAppealSchema = z.object({
  outcome: z.enum(['UPHELD', 'OVERTURNED']),
  notes: z
    .string()
    .transform((v) => sanitizePromptText(v))
    .pipe(z.string().max(500))
    .optional(),
});

// New independent block endpoint
export const blockSchema = z.object({
  targetUserId: z.string().trim().min(1, 'targetUserId is required'),
  reason: z
    .string()
    .transform((v) => sanitizePromptText(v))
    .pipe(z.string().max(100))
    .optional(),
});
