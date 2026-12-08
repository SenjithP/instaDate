import mongoose, { Schema } from 'mongoose';

const trustedContactSchema = new Schema(
  {
    userId: { type: String, required: true, index: true },
    name: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true },
    relation: { type: String, required: true, trim: true },
  },
  { timestamps: true, versionKey: false }
);

export const TrustedContactModel = mongoose.model(
  'TrustedContact',
  trustedContactSchema
);

const blockReportSchema = new Schema(
  {
    actorUserId: { type: String, required: true, index: true },
    targetUserId: { type: String, required: true, index: true },
    reason: { type: String, trim: true },
    details: { type: String, trim: true },
    isBlocked: { type: Boolean, default: true, index: true },
  },
  { timestamps: true, versionKey: false }
);

blockReportSchema.index({ actorUserId: 1, targetUserId: 1 }, { unique: true });

export const BlockReportModel = mongoose.model(
  'BlockReport',
  blockReportSchema
);

const safetyEventSchema = new Schema(
  {
    userId: { type: String, required: true, index: true },
    type: {
      type: String,
      required: true,
      enum: ['SOS', 'NEED_A_CALL', 'SHARE_DATE'],
    },
    dateId: { type: String },
    coordinates: {
      latitude: { type: Number },
      longitude: { type: Number },
    },
    details: { type: String, trim: true },
  },
  { timestamps: true, versionKey: false }
);

export const SafetyEventModel = mongoose.model(
  'SafetyEvent',
  safetyEventSchema
);
