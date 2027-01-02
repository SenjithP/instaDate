import { z } from 'zod';

export const SANDBOX_PLAN_CATALOG = {
  PLUS_MONTHLY: { amount: 0, displayAmountUsd: 9.99, currency: 'USD', durationDays: 30 },
  PLUS_ANNUAL: { amount: 0, displayAmountUsd: 79.99, currency: 'USD', durationDays: 365 },
  BOOST_PACK: { amount: 0, displayAmountUsd: 4.99, currency: 'USD', durationDays: 7 },
} as const;

export type SandboxPlanId = keyof typeof SANDBOX_PLAN_CATALOG;

export const billingCreateTransactionSchema = z.object({
  planId: z.enum(['PLUS_MONTHLY', 'PLUS_ANNUAL', 'BOOST_PACK']),
  transactionType: z.enum(['CREDIT', 'DEBIT', 'REFUND']).default('DEBIT'),
});

export type BillingCreateTransactionInput = z.infer<typeof billingCreateTransactionSchema>;