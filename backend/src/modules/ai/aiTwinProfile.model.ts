import mongoose, { Schema } from 'mongoose';

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

const aiTwinProfileSchema = new Schema(
  {
    userId: { type: String, required: true, unique: true, index: true },
    interests: { type: [String], default: [] },
    tonePreference: {
      type: String,
      enum: ['WARM', 'PLAYFUL', 'DIRECT', 'THOUGHTFUL'],
      default: 'WARM',
    },
    permittedSyncFields: { type: [String], default: [] },
    memorySummary: { type: String, default: '', maxlength: 500 },
    expiresAt: {
      type: Date,
      default: () => new Date(Date.now() + THIRTY_DAYS_MS),
    },
  },
  { timestamps: true, versionKey: false }
);

aiTwinProfileSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const AiTwinProfileModel = mongoose.model(
  'AiTwinProfile',
  aiTwinProfileSchema
);
