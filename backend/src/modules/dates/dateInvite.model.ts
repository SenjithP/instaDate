import mongoose, { Schema } from 'mongoose';

const dateInviteSchema = new Schema(
  {
    matchId: { type: String, required: true, index: true },
    proposerId: { type: String, required: true, index: true },
    recipientId: { type: String, required: true, index: true },
    spotName: { type: String, required: true, trim: true },
    spotCategory: { type: String, required: true, trim: true },
    distanceKm: { type: Number, required: true, min: 0 },
    scheduledTime: { type: String, required: true, trim: true },
    scheduledFor: { type: Date },
    expiresAt: { type: Date, index: true },
    mode: { type: String, enum: ['NOW', 'LATER'], default: 'LATER' },
    activity: { type: String, trim: true },
    budgetTier: { type: String, trim: true },
    address: { type: String, trim: true },
    hours: { type: String, trim: true },
    accessibility: { type: String, trim: true },
    lat: { type: Number },
    lng: { type: Number },
    provider: { type: String, trim: true },
    status: {
      type: String,
      required: true,
      enum: ['PENDING', 'ACCEPTED', 'DECLINED', 'RESCHEDULED', 'EXPIRED', 'CANCELLED'],
      default: 'PENDING',
    },
    version: { type: Number, required: true, default: 1, min: 1 },
    checkIns: {
      type: [
        new Schema(
          {
            userId: { type: String, required: true },
            status: {
              type: String,
              required: true,
              enum: ['GOING_GREAT', 'NEED_A_CALL', 'SOS'],
            },
            createdAt: { type: Date, default: Date.now },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
    feedbacks: {
      type: [
        new Schema(
          {
            userId: { type: String, required: true },
            wouldMeetAgain: { type: Boolean, required: true },
            vibeRating: { type: String, required: true, trim: true },
            notes: { type: String, trim: true },
            createdAt: { type: Date, default: Date.now },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
  },
  { timestamps: true, versionKey: false }
);

export const DateInviteModel = mongoose.model('DateInvite', dateInviteSchema);
