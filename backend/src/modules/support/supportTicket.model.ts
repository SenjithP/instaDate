import mongoose, { Schema, type Document } from 'mongoose';

export type SupportTicketCategory =
  | 'AGE_RESTRICTION'
  | 'ACCOUNT_ACCESS'
  | 'SAFETY'
  | 'OTHER';

export type SupportTicketStatus = 'OPEN' | 'IN_REVIEW' | 'RESOLVED';

export interface ISupportTicket extends Document {
  userId?: string;
  category: SupportTicketCategory;
  contactEmail: string;
  message: string;
  status: SupportTicketStatus;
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
      enum: ['OPEN', 'IN_REVIEW', 'RESOLVED'],
      default: 'OPEN',
    },
  },
  { timestamps: true }
);

export const SupportTicketModel = mongoose.model<ISupportTicket>(
  'SupportTicket',
  supportTicketSchema
);
