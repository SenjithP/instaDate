import mongoose, { Schema } from 'mongoose';

const sharedDateLinkSchema = new Schema(
  {
    shareId: { type: String, required: true, unique: true, index: true },
    planId: { type: String, index: true },
    planVersion: Number,
    matchId: { type: String, required: true, index: true },
    ownerUserId: { type: String, required: true, index: true },
    ownerFirstName: { type: String, required: true },
    matchFirstName: { type: String, required: true },
    spotName: { type: String, required: true },
    scheduledTime: { type: String, required: true },
    expiresAt: { type: Date, required: true, index: true },
    revokedAt: { type: Date, default: null },
  },
  { timestamps: true, versionKey: false }
);

export const SharedDateLinkModel = mongoose.model(
  'SharedDateLink',
  sharedDateLinkSchema
);
