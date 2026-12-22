import mongoose, { Schema, type InferSchemaType } from 'mongoose';

export type ModerationAppealStatus = 'SUBMITTED' | 'UNDER_REVIEW' | 'UPHELD' | 'OVERTURNED';

const moderationAppealSchema = new Schema(
  {
    reportId: { type: String, required: true, index: true },
    appellantUserId: { type: String, required: true, index: true },
    reason: { type: String, required: true, trim: true },
    evidenceUrls: { type: [String], default: [] },
    status: {
      type: String,
      required: true,
      enum: ['SUBMITTED', 'UNDER_REVIEW', 'UPHELD', 'OVERTURNED'],
      default: 'SUBMITTED',
      index: true,
    },
    clientAppealId: { type: String, trim: true },
    slaDeadlineAt: { type: Date, required: true, index: true },
    reportSyncPending: { type: Boolean, default: false, index: true },
    targetReportStatus: { type: String, enum: ['APPEALED', 'APPEAL_DECIDED'] },
    reportSyncVersion: { type: Number, default: 0 },
    decisionNotes: { type: String, trim: true },
    reviewedBy: { type: String, trim: true },
    reviewedAt: { type: Date },
  },
  { timestamps: true, versionKey: false }
);

// Enforce at most one active appeal per report + appellant
moderationAppealSchema.index(
  { reportId: 1, appellantUserId: 1 },
  {
    name: 'uniq_active_moderation_appeal',
    unique: true,
    partialFilterExpression: {
      status: { $in: ['SUBMITTED', 'UNDER_REVIEW'] },
    },
  }
);

// Idempotent appeal retry protection per appellant + clientAppealId
moderationAppealSchema.index(
  { appellantUserId: 1, clientAppealId: 1 },
  {
    name: 'uniq_appellant_client_appeal_id',
    unique: true,
    sparse: true,
  }
);

export type ModerationAppealDocument = InferSchemaType<typeof moderationAppealSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const ModerationAppealModel = mongoose.model('ModerationAppeal', moderationAppealSchema);
