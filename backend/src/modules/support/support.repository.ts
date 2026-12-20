import { ServiceUnavailableError } from '../../utils/errors.js';
import {
  SupportTicketModel,
  type SupportTicketCategory,
  type SupportTicketStatus,
} from './supportTicket.model.js';

export interface SupportTicketRecord {
  id: string;
  userId?: string;
  category: SupportTicketCategory;
  contactEmail: string;
  message: string;
  status: SupportTicketStatus;
  createdAt: Date;
  updatedAt: Date;
}

function requireTicketDatabase(): void {
  if (SupportTicketModel.db.readyState !== 1) {
    throw new ServiceUnavailableError(
      'Support tickets are temporarily unavailable. Please try again.',
      'SUPPORT_STORAGE_UNAVAILABLE'
    );
  }
}

export const supportRepository = {
  async createTicket(input: {
    userId?: string;
    category: SupportTicketCategory;
    contactEmail: string;
    message: string;
  }): Promise<SupportTicketRecord> {
    requireTicketDatabase();

    const doc = await SupportTicketModel.create({
      ...(input.userId ? { userId: input.userId } : {}),
      category: input.category,
      contactEmail: input.contactEmail.trim().toLowerCase(),
      message: input.message.trim(),
      status: 'OPEN',
    });

    return {
      id: doc._id.toString(),
      ...(doc.userId ? { userId: doc.userId } : {}),
      category: doc.category,
      contactEmail: doc.contactEmail,
      message: doc.message,
      status: doc.status,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    };
  },

  async listByUserId(userId: string): Promise<SupportTicketRecord[]> {
    requireTicketDatabase();

    const docs = await SupportTicketModel.find({ userId })
      .sort({ createdAt: -1 })
      .limit(20)
      .lean();

    return docs.map((doc) => ({
      id: doc._id.toString(),
      ...(doc.userId ? { userId: doc.userId } : {}),
      category: doc.category,
      contactEmail: doc.contactEmail,
      message: doc.message,
      status: doc.status,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    }));
  },
};
