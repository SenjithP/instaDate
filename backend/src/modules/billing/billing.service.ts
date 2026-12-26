import { billingRepository } from './billing.repository.js';

export const billingService = {
  async createTransaction(input: {
    userId: string;
    transactionType: string;
    amount: number;
    currency: string;
    status?: string;
    externalId?: string;
    metadata?: any;
  }): Promise<any> {
    const transaction = await billingRepository.createTransaction(input);
    return transaction;
  },
};