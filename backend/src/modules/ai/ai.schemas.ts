import { z } from 'zod';

export const aiGenerateResponseSchema = z.object({
  featureType: z.enum(['ICEBREAKER', 'VIBE_CHECK', 'DATING_COACH', 'DEEP_DIVE']),
  prompt: z.string().min(1).max(4000),
  provider: z.enum(['openai', 'anthropic']).optional(),
});

export type AiGenerateResponseInput = z.infer<typeof aiGenerateResponseSchema>;
