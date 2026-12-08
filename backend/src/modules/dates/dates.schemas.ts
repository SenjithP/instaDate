import { z } from 'zod';
import { sanitizePromptText } from '../profile/profile.schemas.js';

export const spotsQuerySchema = z.object({
  matchId: z.string().trim().min(1, 'matchId is required'),
});

export const createDateInviteSchema = z.object({
  matchId: z.string().trim().min(1, 'matchId is required'),
  spotName: z
    .string()
    .transform((v) => sanitizePromptText(v))
    .pipe(z.string().min(2).max(120)),
  spotCategory: z
    .string()
    .transform((v) => sanitizePromptText(v))
    .pipe(z.string().min(2).max(60)),
  distanceKm: z.number().min(0).max(100),
  scheduledTime: z
    .string()
    .transform((v) => sanitizePromptText(v))
    .pipe(z.string().min(2).max(80)),
});

export const respondDateInviteSchema = z
  .object({
    action: z.enum(['ACCEPT', 'DECLINE', 'RESCHEDULE']),
    scheduledTime: z
      .string()
      .transform((v) => sanitizePromptText(v))
      .pipe(z.string().min(2).max(80))
      .optional(),
  })
  .refine(
    (v) => v.action !== 'RESCHEDULE' || Boolean(v.scheduledTime),
    {
      message: 'scheduledTime is required when rescheduling',
      path: ['scheduledTime'],
    }
  );

export const dateCheckInSchema = z.object({
  status: z.enum(['GOING_GREAT', 'NEED_A_CALL', 'SOS']),
});

export const dateFeedbackSchema = z.object({
  wouldMeetAgain: z.boolean(),
  vibeRating: z
    .string()
    .transform((v) => sanitizePromptText(v))
    .pipe(z.string().min(2).max(60)),
  notes: z
    .string()
    .transform((v) => sanitizePromptText(v))
    .pipe(z.string().max(400))
    .optional(),
});
