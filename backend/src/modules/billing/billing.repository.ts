import { randomUUID } from 'node:crypto';
import { isDatabaseEnabled } from '../../config/database.js';
import { BillingTransactionModel } from './billing.model.js';

const mockBillingTransactions = new Map<string, any>();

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
    status?: string;
    externalId?: string;
    metadata?: any;
  }): Promise<any> {
    const now = new Date();

    if (!isDatabaseEnabled()) {
      const record = {
        id: randomUUID(),
        userId: input.userId,
        transactionType: input.transactionType,
        amount: input.amount,
        currency: input.currency,
        status: input.status ?? 'PENDING',
        externalId: input.externalId,
        metadata: input.metadata,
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
      status: (input.status ?? 'PENDING') as any,
      externalId: input.externalId as any,
      metadata: input.metadata,
    });

    return mapDoc(created);
  },
};