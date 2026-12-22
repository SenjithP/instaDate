import mongoose, { Schema, type InferSchemaType } from 'mongoose';

export type SafetyReportStatus =
  | 'RECEIVED'
  | 'UNDER_REVIEW'
  | 'RESOLVED'
  | 'APPEALED'
  | 'APPEAL_DECIDED';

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

const safetyReportSchema = new Schema(
  {
    reporterUserId: { type: String, required: true },
    reportedUserId: { type: String, required: true },
    matchId: { type: String },
    datePlanId: { type: String },
    reason: { type: String, required: true, trim: true },
    details: { type: String, trim: true },
    evidenceUrls: { type: [String], default: [] },
    clientSubmissionId: { type: String, trim: true },
    severity: {
      type: String,
      enum: ['LOW', 'MEDIUM', 'HIGH'],
      default: 'MEDIUM',
    },
    priorityFlagged: { type: Boolean, default: false, index: true },
    status: {
      type: String,
      required: true,
      enum: ['RECEIVED', 'UNDER_REVIEW', 'RESOLVED', 'APPEALED', 'APPEAL_DECIDED'],
      default: 'RECEIVED',
    },
    moderationDecision: {
      type: String,
      enum: ['DISMISSED', 'WARNING_ISSUED', 'CONTENT_REMOVED', 'ACCOUNT_SUSPENDED'],
    },
    moderationNotes: { type: String, trim: true },
    publicExplanation: { type: String, trim: true },
    reviewedBy: { type: String, trim: true },
    reviewStartedAt: { type: Date },
    resolvedAt: { type: Date },
    reviewedAt: { type: Date },
    appealable: { type: Boolean, default: false },
    appeal: { type: appealSchema },
    legacySource: { type: String, trim: true },
    legacySourceId: { type: String, trim: true },
  },
  { timestamps: true, versionKey: false }
);

safetyReportSchema.index({ reporterUserId: 1, createdAt: -1 });
safetyReportSchema.index({ reportedUserId: 1, createdAt: -1 });
safetyReportSchema.index({ status: 1, createdAt: -1 });
safetyReportSchema.index(
  { reporterUserId: 1, clientSubmissionId: 1 },
  { unique: true, sparse: true }
);
safetyReportSchema.index({ legacySourceId: 1 }, { unique: true, sparse: true });

export type SafetyReportDocument = InferSchemaType<typeof safetyReportSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const SafetyReportModel = mongoose.model('SafetyReport', safetyReportSchema);