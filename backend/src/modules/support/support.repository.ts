import mongoose from 'mongoose';
import { BadRequestError, ServiceUnavailableError } from '../../utils/errors.js';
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
  clientSubmissionId?: string;
  resolutionNote?: string;
  statusUpdatedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const ALLOWED_PREVIOUS_STATUSES: Record<SupportTicketStatus, SupportTicketStatus[]> = {
  OPEN: [],
  IN_REVIEW: ['OPEN'],
  IN_PROGRESS: ['OPEN', 'IN_REVIEW'],
  RESOLVED: ['OPEN', 'IN_REVIEW', 'IN_PROGRESS'],
};

function requireTicketDatabase(): void {
  if (SupportTicketModel.db.readyState !== 1) {
    throw new ServiceUnavailableError(
      'Support tickets are temporarily unavailable. Please try again.',
      'SUPPORT_STORAGE_UNAVAILABLE'
    );
  }
}

function toRecord(doc: {
  _id: { toString(): string };
  userId?: string;
  category: SupportTicketCategory;
  contactEmail: string;
  message: string;
  status: SupportTicketStatus;
  clientSubmissionId?: string;
  resolutionNote?: string;
  statusUpdatedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}): SupportTicketRecord {
  return {
    id: doc._id.toString(),
    ...(doc.userId ? { userId: doc.userId } : {}),
    category: doc.category,
    contactEmail: doc.contactEmail,
    message: doc.message,
    status: doc.status,
    ...(doc.clientSubmissionId ? { clientSubmissionId: doc.clientSubmissionId } : {}),
    ...(doc.resolutionNote ? { resolutionNote: doc.resolutionNote } : {}),
    ...(doc.statusUpdatedAt ? { statusUpdatedAt: doc.statusUpdatedAt } : {}),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export const supportRepository = {
  async createTicket(input: {
    userId?: string;
    category: SupportTicketCategory;
    contactEmail: string;
    message: string;
    clientSubmissionId?: string;
  }): Promise<SupportTicketRecord> {
    const result = await this.createTicketIdempotent(input);
    return result.ticket;
  },

  async createTicketIdempotent(input: {
    userId?: string;
    category: SupportTicketCategory;
    contactEmail: string;
    message: string;
    clientSubmissionId?: string;
  }): Promise<{ ticket: SupportTicketRecord; deduplicated: boolean }> {
    requireTicketDatabase();

    const submissionId = input.clientSubmissionId?.trim();
    if (input.userId && submissionId) {
      const existing = await SupportTicketModel.findOne({
        userId: input.userId,
        clientSubmissionId: submissionId,
      }).lean();
      if (existing) {
        return { ticket: toRecord(existing), deduplicated: true };
      }
    }

    try {
      const doc = await SupportTicketModel.create({
        ...(input.userId ? { userId: input.userId } : {}),
        category: input.category,
        contactEmail: input.contactEmail.trim().toLowerCase(),
        message: input.message.trim(),
        status: 'OPEN',
        ...(submissionId ? { clientSubmissionId: submissionId } : {}),
      });
      return { ticket: toRecord(doc), deduplicated: false };
    } catch (err) {
      if (
        typeof err === 'object' &&
        err !== null &&
        'code' in err &&
        (err as { code?: unknown }).code === 11000 &&
        input.userId &&
        submissionId
      ) {
        const raced = await SupportTicketModel.findOne({
          userId: input.userId,
          clientSubmissionId: submissionId,
        }).lean();
        if (raced) {
          return { ticket: toRecord(raced), deduplicated: true };
        }
      }
      throw err;
    }
  },

  async listByUserId(userId: string): Promise<SupportTicketRecord[]> {
    requireTicketDatabase();

    const docs = await SupportTicketModel.find({ userId })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();

    return docs.map(toRecord);
  },

  async findByIdForUser(
    ticketId: string,
    userId: string
  ): Promise<SupportTicketRecord | null> {
    requireTicketDatabase();
    if (!SupportTicketModel.db.base.Types.ObjectId.isValid(ticketId)) {
      return null;
    }
    const doc = await SupportTicketModel.findOne({ _id: ticketId, userId }).lean();
    return doc ? toRecord(doc) : null;
  },

  async updateTicketStatus(
    ticketId: string,
    nextStatus: SupportTicketStatus,
    resolutionNote?: string
  ): Promise<SupportTicketRecord | null> {
    requireTicketDatabase();
    if (!mongoose.Types.ObjectId.isValid(ticketId)) {
      return null;
    }
    const allowedFrom = ALLOWED_PREVIOUS_STATUSES[nextStatus] ?? [];
    const updated = await SupportTicketModel.findOneAndUpdate(
      {
        _id: ticketId,
        status: { $in: allowedFrom },
      },
      {
        $set: {
          status: nextStatus,
          statusUpdatedAt: new Date(),
          ...(resolutionNote?.trim() ? { resolutionNote: resolutionNote.trim() } : {}),
        },
      },
      { returnDocument: 'after' }
    ).lean();
    if (updated) {
      return toRecord(updated);
    }
    const existing = await SupportTicketModel.findById(ticketId).lean();
    if (!existing) {
      return null;
    }
    throw new BadRequestError(
      `Cannot transition support ticket from ${existing.status} to ${nextStatus}`,
      'INVALID_STATUS_TRANSITION'
    );
  },
};
