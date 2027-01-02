import { env } from '../../config/env.js';
import { ForbiddenError } from '../../utils/errors.js';
import { billingRepository } from './billing.repository.js';
import {
  SANDBOX_PLAN_CATALOG,
  type BillingCreateTransactionInput,
} from './billing.schemas.js';

export const billingService = {
  async createTransaction(
    input: BillingCreateTransactionInput & { userId: string }
  ): Promise<any> {
    if (env.isProduction) {
      throw new ForbiddenError(
        'Billing is restricted to sandbox mode only in Release 2',
        'SANDBOX_ONLY'
      );
    }

    const plan = SANDBOX_PLAN_CATALOG[input.planId];
    const transaction = await billingRepository.createTransaction({
      userId: input.userId,
      transactionType: input.transactionType,
      amount: plan.amount,
      currency: plan.currency,
      metadata: {
        sandbox: true,
        realCharge: false,
        planId: input.planId,
        displayAmountUsd: plan.displayAmountUsd,
        durationDays: plan.durationDays,
      },
    });
    return transaction;
  },
};