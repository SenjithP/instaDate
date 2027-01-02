import mongoose, { Schema } from 'mongoose';

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

const aiInteractionSchema = new Schema(
  {
    userId: { type: String, required: true, index: true },
    featureType: { type: String, required: true, index: true, enum: ['ICEBREAKER', 'VIBE_CHECK', 'DATING_COACH', 'DEEP_DIVE'] },
    prompt: { type: String, required: true, maxlength: 1000 },
    response: { type: String, required: true, maxlength: 2000 },
    provider: { type: String, required: true, default: 'gemini' },
    tokensUsed: { type: Number, default: 0 },
    costUsd: { type: Number, default: 0 },
    status: { type: String, required: true, enum: ['SUCCESS', 'FAILED', 'CACHED'], default: 'SUCCESS' },
    expiresAt: {
      type: Date,
      default: () => new Date(Date.now() + THIRTY_DAYS_MS),
    },
  },
  { timestamps: true, versionKey: false }
);

aiInteractionSchema.index({ userId: 1, createdAt: -1 });
aiInteractionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const AiInteractionModel = mongoose.model('AiInteraction', aiInteractionSchema);
