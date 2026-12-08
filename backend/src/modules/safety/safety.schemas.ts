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

export const shareDateSchema = z.object({
  matchId: z.string().trim().min(1),
  spotName: z
    .string()
    .transform((v) => sanitizePromptText(v))
    .pipe(z.string().min(2).max(120)),
  scheduledTime: z
    .string()
    .transform((v) => sanitizePromptText(v))
    .pipe(z.string().min(2).max(80)),
});

export const sosSchema = z.object({
  dateId: z.string().trim().optional(),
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

export const reportBlockSchema = z.object({
  targetUserId: z.string().trim().min(1, 'targetUserId is required'),
  reason: z.enum(['Fake profile', 'Rude', 'Unsafe', 'Spam', 'Other']),
  details: z
    .string()
    .transform((v) => sanitizePromptText(v))
    .pipe(z.string().max(500))
    .optional(),
  blockUser: z.boolean().default(true),
});
