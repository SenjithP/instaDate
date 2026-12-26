import { z } from 'zod';

export const billingCreateTransactionSchema = z.object({
  transactionType: z.enum(['CREDIT', 'DEBIT', 'REFUND']),
  amount: z.number().min(0),
  currency: z.string().default('USD'),
  status: z.enum(['PENDING', 'COMPLETED', 'FAILED']).optional(),
  externalId: z.string().optional(),
  metadata: z.any().optional(),
});

export type BillingCreateTransactionInput = z.infer<typeof billingCreateTransactionSchema>;