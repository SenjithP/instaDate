import { randomUUID } from 'node:crypto';
import { isDatabaseEnabled } from '../../config/database.js';
import { env } from '../../config/env.js';
import { ServiceUnavailableError } from '../../utils/errors.js';
import { BillingTransactionModel } from './billing.model.js';

const mockBillingTransactions = new Map<string, any>();

function useInMemoryFallback(): boolean {
  if (isDatabaseEnabled()) {
    return false;
  }
  if (env.isProduction || !env.isMockMode) {
    throw new ServiceUnavailableError(
      'Database is temporarily unavailable. Please try again.',
      'DATABASE_UNAVAILABLE'
    );
  }
  return true;
}

function mapDoc(doc: any): any {
  if (!doc) return null;
  return {
    id: doc._id ? doc._id.toString() : doc.id,
    userId: doc.userId,
    transactionType: doc.transactionType,
    amount: doc.amount,
    currency: doc.currency,
    status: doc.status,
    externalId: doc.externalId,
    metadata: doc.metadata,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export const billingRepository = {
  async createTransaction(input: {
    userId: string;
    transactionType: string;
    amount: number;
    currency: string;
    externalId?: string;
    metadata?: Record<string, unknown>;
  }): Promise<any> {
    const now = new Date();
    const serverStatus = 'PENDING';
    const sandboxMetadata = { ...(input.metadata ?? {}), sandbox: true };

    if (useInMemoryFallback()) {
      const record = {
        id: randomUUID(),
        userId: input.userId,
        transactionType: input.transactionType,
        amount: input.amount,
        currency: input.currency,
        status: serverStatus,
        externalId: input.externalId,
        metadata: sandboxMetadata,
        createdAt: now,
        updatedAt: now,
      };
      mockBillingTransactions.set(record.id, record);
      return record;
    }

    const created = await BillingTransactionModel.create({
      userId: input.userId,
      transactionType: input.transactionType as any,
      amount: input.amount,
      currency: input.currency,
      status: serverStatus,
      externalId: input.externalId as any,
      metadata: sandboxMetadata,
    });

    return mapDoc(created);
  },
};