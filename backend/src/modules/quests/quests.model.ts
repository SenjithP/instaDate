import mongoose, { Schema } from 'mongoose';

const questCheckpointSchema = new Schema(
  {
    title: { type: String, required: true },
    description: { type: String },
    completionCriteria: { type: String, required: true },
    rewardType: { type: String, enum: ['XP', 'COIN', 'ITEM', 'ACHIEVEMENT'], required: true },
    rewardAmount: { type: Number, required: true },
    rewardItemId: { type: String },
    isCompleted: { type: Boolean, default: false },
    isUnlocked: { type: Boolean, default: false },
    order: { type: Number, required: true },
  },
  { _id: false, timestamps: true }
);

const questSchema = new Schema(
  {
    title: { type: String, required: true },
    description: { type: String, required: true },
    category: { type: String, enum: ['DAILY', 'WEEKLY', 'MONTHLY', 'ACHIEVEMENT'], required: true },
    rewardType: { type: String, enum: ['XP', 'COIN', 'ITEM', 'ACHIEVEMENT'], required: true },
    rewardAmount: { type: Number, required: true },
    rewardItemId: { type: String },
    expiresAt: { type: Date },
    isRepeatable: { type: Boolean, default: false },
    checkpoints: { type: [questCheckpointSchema], default: [] },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true, versionKey: false }
);

questSchema.index({ category: 1, isActive: 1 });

export const QuestModel = mongoose.model('Quest', questSchema);