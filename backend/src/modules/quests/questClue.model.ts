import mongoose, { Schema } from 'mongoose';

export type QuestClueModerationStatus =
  | 'DRAFT'
  | 'PENDING_REVIEW'
  | 'APPROVED'
  | 'REJECTED'
  | 'PUBLISHED';

const questClueSchema = new Schema(
  {
    huntId: { type: String, required: true, index: true },
    authorId: { type: String, required: true, index: true },
    order: { type: Number, required: true },
    type: { type: String, enum: ['TEXT', 'PHOTO'], default: 'TEXT' },
    clueText: { type: String, required: true },
    photoUrl: { type: String, default: null },
    hint: { type: String, default: '' },
    publicLandmark: { type: String, required: true },
    moderationStatus: {
      type: String,
      required: true,
      enum: ['DRAFT', 'PENDING_REVIEW', 'APPROVED', 'REJECTED', 'PUBLISHED'],
      default: 'PENDING_REVIEW',
    },
    moderationFlags: { type: [String], default: [] },
    rejectionReason: { type: String, default: null },
    checkpointTokenHash: { type: String, required: true },
    accessibleCodeHash: { type: String, required: true },
    isUnlocked: { type: Boolean, default: false },
    isCompleted: { type: Boolean, default: false },
    completedBy: { type: String, default: null, index: true },
    completedAt: { type: Date, default: null },
    verificationMethod: {
      type: String,
      enum: ['QR', 'MANUAL_ACCESSIBLE', null],
      default: null,
    },
  },
  { timestamps: true, versionKey: false }
);

questClueSchema.index({ huntId: 1, order: 1 }, { unique: true });

export const QuestClueModel = mongoose.model('QuestClue', questClueSchema);
