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
    status: {
      type: String,
      required: true,
      enum: ['PENDING', 'ACCEPTED', 'DECLINED', 'RESCHEDULED'],
      default: 'PENDING',
    },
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
