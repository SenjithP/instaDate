import { z } from 'zod';

export const subscribePremiumSchema = z.object({
  plan: z.enum(['1m', '3m', '6m']),
  provider: z.enum(['mock', 'revenuecat', 'stripe']).default('mock'),
  receiptToken: z.string().trim().max(255).optional(),
});

export type SubscribePremiumInput = z.infer<typeof subscribePremiumSchema>;
