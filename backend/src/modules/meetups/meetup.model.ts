import mongoose, { Schema } from 'mongoose';

const meetupSchema = new Schema(
  {
    matchId: { type: String, required: true, index: true },
    users: { type: [String], required: true, index: true },
    status: {
      type: String,
      required: true,
      enum: ['PENDING_CONFIRMATION', 'DATE_MODE_ACTIVE', 'COMPLETED', 'CANCELLED'],
      default: 'PENDING_CONFIRMATION',
      index: true,
    },
    venueId: { type: String, required: true },
    venueName: { type: String, required: true },
    venueAddress: { type: String },
    lat: { type: Number, required: true },
    lng: { type: Number, required: true },
    confirmations: { type: Map, of: String, default: {} },
    activatedAt: { type: Date },
    nextCheckinAt: { type: Date, index: true },
    lastCheckinAt: { type: Date },
    lastCheckinStatus: { type: String, enum: ['ALL_GOOD', 'NEED_HELP'] },
    endedAt: { type: Date },
    reachedHomeSafely: { type: Boolean },
    feltSafe: { type: Boolean },
    wouldMeetAgain: { type: Boolean },
  },
  { timestamps: true, versionKey: false }
);

export const MeetupModel = mongoose.model('Meetup', meetupSchema);
