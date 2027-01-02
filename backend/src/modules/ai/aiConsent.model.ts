import { randomUUID } from 'node:crypto';
import mongoose, { Schema } from 'mongoose';

export type AiConsentStatus = 'OPTED_OUT' | 'OPTED_IN';

const aiConsentSchema = new Schema(
  {
    userId: { type: String, required: true, unique: true, index: true },
    status: {
      type: String,
      required: true,
      enum: ['OPTED_OUT', 'OPTED_IN'],
      default: 'OPTED_OUT',
      index: true,
    },
    consentedAt: { type: Date, default: null },
    withdrawnAt: { type: Date, default: null },
    policyVersion: { type: String, required: true, default: 'r2-ai-v1' },
    syncPreferences: { type: [String], default: [] },
    consentVersion: { type: Number, required: true, default: 1 },
    consentToken: { type: String, required: true, default: () => randomUUID() },
  },
  { timestamps: true, versionKey: false }
);

export const AiConsentModel = mongoose.model('AiConsent', aiConsentSchema);
