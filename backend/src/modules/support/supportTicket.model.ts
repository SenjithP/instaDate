import mongoose, { Schema, type Document } from 'mongoose';

export type SupportTicketCategory =
  | 'AGE_RESTRICTION'
  | 'ACCOUNT_ACCESS'
  | 'SAFETY'
  | 'OTHER';

export type SupportTicketStatus = 'OPEN' | 'IN_REVIEW' | 'IN_PROGRESS' | 'RESOLVED';

export interface ISupportTicket extends Document {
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

const supportTicketSchema = new Schema<ISupportTicket>(
  {
    userId: { type: String, index: true },
    category: {
      type: String,
      enum: ['AGE_RESTRICTION', 'ACCOUNT_ACCESS', 'SAFETY', 'OTHER'],
      required: true,
    },
    contactEmail: { type: String, required: true, trim: true, lowercase: true },
    message: { type: String, required: true, trim: true, maxlength: 2000 },
    status: {
      type: String,
      enum: ['OPEN', 'IN_REVIEW', 'IN_PROGRESS', 'RESOLVED'],
      default: 'OPEN',
    },
    clientSubmissionId: { type: String, trim: true },
    resolutionNote: { type: String, trim: true, maxlength: 1000 },
    statusUpdatedAt: { type: Date },
  },
  { timestamps: true }
);

supportTicketSchema.index(
  { userId: 1, clientSubmissionId: 1 },
  {
    unique: true,
    partialFilterExpression: { clientSubmissionId: { $type: 'string' } },
    name: 'uniq_user_client_submission',
  }
);

export const SupportTicketModel = mongoose.model<ISupportTicket>(
  'SupportTicket',
  supportTicketSchema
);
