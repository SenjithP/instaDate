import { z } from 'zod';

export const updateSettingsSchema = z.object({
  notifications: z
    .object({
      matches: z.boolean().optional(),
      invites: z.boolean().optional(),
      messages: z.boolean().optional(),
      mutedMatchIds: z.array(z.string()).optional(),
    })
    .optional(),
  privacy: z
    .object({
      hideAge: z.boolean().optional(),
      hideDistance: z.boolean().optional(),
      incognito: z.boolean().optional(),
    })
    .optional(),
  isPaused: z.boolean().optional(),
  verifiedOnly: z.boolean().optional(),
  womenFirstOnly: z.boolean().optional(),
});

export const deleteAccountSchema = z.object({
  exitReason: z.string().trim().max(500).optional(),
});

export type UpdateSettingsInput = z.infer<typeof updateSettingsSchema>;
export type DeleteAccountInput = z.infer<typeof deleteAccountSchema>;
