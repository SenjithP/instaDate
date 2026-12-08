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
      required: true,
      index: true,
    },
    confirmedAt: {
      type: Date,
    },
    firstMessageExpiresAt: {
      type: Date,
      index: true,
    },
    firstMessageSentAt: {
      type: Date,
    },
    unmatchedBy: {
      type: String,
    },
    locationConsent: {
      type: Map,
      of: Boolean,
      default: {},
    },
    locationShareExpiresAt: {
      type: Date,
    },
  },
  { timestamps: true, versionKey: false }
);

export const MatchModel = mongoose.model('Match', matchSchema);
