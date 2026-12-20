import { z } from 'zod';
import { sanitizePromptText } from '../profile/profile.schemas.js';

export const messagesQuerySchema = z.object({
  cursor: z.string().datetime().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

export const sendMessageSchema = z.object({
  text: z
    .string()
    .transform((v) => sanitizePromptText(v))
    .pipe(z.string().min(1, 'Message cannot be empty').max(1000)),
  clientMessageId: z.string().trim().min(1).max(128).optional(),
});
