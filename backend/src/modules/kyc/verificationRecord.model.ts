import mongoose, { Schema, type InferSchemaType } from 'mongoose';

export type VerificationType = 'LIVE_SELFIE' | 'AGE_ASSURANCE';

export type VerificationStatus =
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'APPEALED'
  | 'REVIEWED';

export interface AppealEntry {
  reason: string;
  evidenceUrls: string[];
  submittedAt: Date;
  decision?: string;
  reviewedAt?: Date;
  reviewerNotes?: string;
}

const appealSchema = new Schema(
  {
    reason: { type: String, required: true, trim: true },
    evidenceUrls: { type: [String], default: [] },
    submittedAt: { type: Date, required: true, default: Date.now },
    decision: { type: String, trim: true },
    reviewedAt: { type: Date },
    reviewerNotes: { type: String, trim: true },
  },
  { _id: false }
);

const verificationRecordSchema = new Schema(
  {
    userId: { type: String, required: true, index: true },
    type: {
      type: String,
      required: true,
      enum: ['LIVE_SELFIE', 'AGE_ASSURANCE'],
    },
    provider: { type: String, required: true, trim: true },
    status: {
      type: String,
      required: true,
      enum: ['PENDING', 'APPROVED', 'REJECTED', 'APPEALED', 'REVIEWED'],
      default: 'PENDING',
      index: true,
    },
    confidence: { type: Number, min: 0, max: 1 },
    failureReason: { type: String, trim: true },
    appeal: { type: appealSchema },
    reviewedAt: { type: Date },
    decision: { type: String, trim: true },
    reviewerNotes: { type: String, trim: true },
    mediaUrls: { type: [String], default: [] },
    meta: { type: Schema.Types.Mixed },
    legacySource: { type: String, trim: true },
    legacySourceId: { type: String, trim: true },
  },
  { timestamps: true, versionKey: false }
);

verificationRecordSchema.index({ userId: 1, type: 1, createdAt: -1 });
verificationRecordSchema.index({ userId: 1, type: 1, status: 1 });
verificationRecordSchema.index({ legacySourceId: 1 }, { unique: true, sparse: true });

export type VerificationRecordDocument = InferSchemaType<typeof verificationRecordSchema> & {
  _id: mongoose.Types.ObjectId;
  mediaUrls: string[];
  meta?: Record<string, unknown>;
  decision?: string;
  reviewerNotes?: string;
};

export const VerificationRecordModel = mongoose.model(
  'VerificationRecord',
  verificationRecordSchema
);