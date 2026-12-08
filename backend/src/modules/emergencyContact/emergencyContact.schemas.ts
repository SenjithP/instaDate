import { z } from 'zod';
import { sanitizePromptText } from '../profile/profile.schemas.js';

export const upsertEmergencyContactSchema = z.object({
  name: z
    .string()
    .transform((v) => sanitizePromptText(v))
    .pipe(z.string().min(2, 'Name is required').max(60)),
  phone: z.string().trim().min(6, 'Valid phone number is required').max(24),
  relation: z
    .string()
    .transform((v) => sanitizePromptText(v))
    .pipe(z.string().min(2).max(40))
    .optional(),
});

export type UpsertEmergencyContactInput = z.infer<
  typeof upsertEmergencyContactSchema
>;
