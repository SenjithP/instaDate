import mongoose, { Schema } from 'mongoose';

const aiInteractionSchema = new Schema(
  {
    userId: { type: String, required: true, index: true },
    featureType: { type: String, required: true, index: true, enum: ['ICEBREAKER', 'VIBE_CHECK', 'DATING_COACH', 'DEEP_DIVE'] },
    prompt: { type: String, required: true },
    response: { type: String, required: true },
    provider: { type: String, required: true, default: 'anthropic' },
    tokensUsed: { type: Number, default: 0 },
    costUsd: { type: Number, default: 0 },
    status: { type: String, required: true, enum: ['SUCCESS', 'FAILED', 'CACHED'], default: 'SUCCESS' },
  },
  { timestamps: true, versionKey: false }
);

aiInteractionSchema.index({ userId: 1, createdAt: -1 });

export const AiInteractionModel = mongoose.model('AiInteraction', aiInteractionSchema);
