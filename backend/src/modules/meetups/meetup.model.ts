import mongoose, { Schema } from 'mongoose';

const meetupSchema = new Schema(
  {
    matchId: { type: String, required: true },
    users: { type: [String], required: true, index: true },
    status: {
      type: String,
      required: true,
      enum: ['PENDING_CONFIRMATION', 'CONFIRMED', 'DATE_MODE_ACTIVE', 'COMPLETED', 'CANCELLED'],
      default: 'PENDING_CONFIRMATION',
      index: true,
    },
    version: { type: Number, default: 1 },
    datePlanId: { type: String },
    dateModeSessionId: { type: String },
    venueId: { type: String, required: true },
    venueName: { type: String, required: true },
    venueAddress: { type: String },
    lat: { type: Number, required: true },
    lng: { type: Number, required: true },
    confirmations: { type: Map, of: String, default: {} },
    activatedAt: { type: Date },
    nextCheckinAt: { type: Date, index: true },
    lastCheckinAt: { type: Date },
    lastCheckinStatus: { type: String, enum: ['ALL_GOOD', 'NEED_HELP', 'UNANSWERED'] },
    checkinCycleNumber: { type: Number, default: 1 },
    participantCheckIns: { type: Schema.Types.Mixed, default: {} },
    checkinHistory: { type: [Schema.Types.Mixed], default: [] },
    endedAt: { type: Date },
    reachedHomeSafely: { type: Boolean },
    safeHomeNotifiedUserIds: { type: [String], default: [] },
    completionActions: { type: Schema.Types.Mixed, default: {} },
    feltSafe: { type: Boolean },
    wouldMeetAgain: { type: Boolean },
  },
  { timestamps: true, versionKey: false }
);

// Enforce at most ONE active meetup per match while preserving unlimited COMPLETED/CANCELLED history
meetupSchema.index(
  { matchId: 1 },
  {
    name: 'uniq_active_meetup_per_match',
    unique: true,
    partialFilterExpression: {
      status: { $in: ['PENDING_CONFIRMATION', 'CONFIRMED', 'DATE_MODE_ACTIVE'] },
    },
  }
);

export const MeetupModel = mongoose.model('Meetup', meetupSchema);
