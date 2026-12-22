import { z } from 'zod';
import { isValidTimeZone } from '../../services/quietHours.service.js';

export const quietHoursSchema = z
  .object({
    enabled: z.boolean(),
    startHour: z.number().int().min(0).max(23),
    startMinute: z.number().int().min(0).max(59),
    endHour: z.number().int().min(0).max(23),
    endMinute: z.number().int().min(0).max(59),
    timezone: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .refine((tz) => isValidTimeZone(tz), {
        message: 'Invalid IANA timezone',
      }),
  })
  .strict();

export const accessibilitySettingsSchema = z
  .object({
    reducedMotion: z.boolean().optional(),
    textSize: z.enum(['small', 'medium', 'large']).optional(),
    highContrast: z.boolean().optional(),
    hapticsEnabled: z.boolean().optional(),
  })
  .strict();

export const updateSettingsSchema = z.object({
  notifications: z
    .object({
      matches: z.boolean().optional(),
      invites: z.boolean().optional(),
      messages: z.boolean().optional(),
      promotions: z.boolean().optional(),
      mutedMatchIds: z.array(z.string()).optional(),
      quietHours: quietHoursSchema.optional(),
    })
    .optional(),
  privacy: z
    .object({
      hideAge: z.boolean().optional(),
      hideDistance: z.boolean().optional(),
      incognito: z.boolean().optional(),
      invisibleMode: z.boolean().optional(),
      visibility: z.enum(['public', 'contacts-only', 'hidden']).optional(),
      showLastActive: z.boolean().optional(),
    })
    .optional(),
  accessibility: accessibilitySettingsSchema.optional(),
  isPaused: z.boolean().optional(),
  verifiedOnly: z.boolean().optional(),
  womenFirstOnly: z.boolean().optional(),
});

export const deleteAccountSchema = z.object({
  reauthToken: z.string().trim().min(1, 'Fresh identity confirmation is required'),
  exitReason: z.string().trim().max(500).optional(),
});

export type UpdateSettingsInput = z.infer<typeof updateSettingsSchema>;
export type DeleteAccountInput = z.infer<typeof deleteAccountSchema>;
