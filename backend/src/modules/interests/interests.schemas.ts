import { z } from 'zod';

export const sendInterestSchema = z.object({
  toUserId: z.string().trim().min(1, 'toUserId is required'),
  action: z.enum(['INTERESTED', 'SKIP']),
});

export const respondInterestSchema = z.object({
  action: z.enum(['ACCEPT', 'SKIP']),
});

export type SendInterestInput = z.infer<typeof sendInterestSchema>;
export type RespondInterestInput = z.infer<typeof respondInterestSchema>;
