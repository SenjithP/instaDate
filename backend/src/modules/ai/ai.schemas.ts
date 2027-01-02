import { z } from 'zod';

export const aiGenerateResponseSchema = z.object({
  featureType: z.enum(['ICEBREAKER', 'VIBE_CHECK', 'DATING_COACH', 'DEEP_DIVE']),
  prompt: z
    .string()
    .trim()
    .min(1, 'Prompt is required')
    .max(500, 'Prompt must be at most 500 characters'),
});

export const aiConsentUpdateSchema = z.object({
  optedIn: z.boolean(),
  syncPreferences: z.array(z.string().trim().min(1).max(64)).max(20).optional(),
});

export type AiGenerateResponseInput = z.infer<typeof aiGenerateResponseSchema>;
export type AiConsentUpdateInput = z.infer<typeof aiConsentUpdateSchema>;
