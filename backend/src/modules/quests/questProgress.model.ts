import mongoose, { Schema } from 'mongoose';

export type QuestProgressStatus =
  | 'AVAILABLE'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'EXPIRED';

const questProgressSchema = new Schema(
  {
    questId: { type: String, required: true, index: true },
    userId: { type: String, required: true, index: true },
    status: {
      type: String,
      required: true,
      enum: ['AVAILABLE', 'IN_PROGRESS', 'COMPLETED', 'EXPIRED'],
      default: 'IN_PROGRESS',
    },
    completedCheckpoints: { type: [Number], default: [] },
    rewardsGranted: { type: Number, default: 0 },
    grantedCheckpointRewards: { type: [Number], default: [] },
    startedAt: { type: Date, default: Date.now },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true, versionKey: false }
);

questProgressSchema.index({ questId: 1, userId: 1 }, { unique: true });

export const QuestProgressModel = mongoose.model(
  'QuestProgress',
  questProgressSchema
);
