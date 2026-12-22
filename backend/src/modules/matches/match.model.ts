import mongoose, { Schema } from 'mongoose';

const matchSchema = new Schema(
  {
    users: {
      type: [String],
      required: true,
      index: true,
    },
    userPairKey: {
      type: String,
      required: true,
      unique: true,
    },
    status: {
      type: String,
      required: true,
      enum: ['PENDING_DATE', 'INVITE_SENT', 'CONFIRMED', 'EXPIRED', 'UNMATCHED'],
      default: 'PENDING_DATE',
      index: true,
    },
    expiresAt: {
      type: Date,
      index: true,
    },
    confirmedAt: {
      type: Date,
    },
    firstMessageSentAt: {
      type: Date,
    },
    unmatchedBy: {
      type: String,
    },
    unmatchReason: {
      type: String,
      trim: true,
    },
    unmatchedAt: {
      type: Date,
    },
    locationConsent: {
      type: Map,
      of: Boolean,
      default: {},
    },
    locationShareExpiresAt: {
      type: Date,
    },
    consentVersion: {
      type: Number,
      default: 0,
    },
  },
  { timestamps: true, versionKey: false }
);

export const MatchModel = mongoose.model('Match', matchSchema);
