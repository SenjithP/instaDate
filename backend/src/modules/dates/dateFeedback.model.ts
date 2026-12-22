import mongoose, { Schema, type InferSchemaType } from 'mongoose';

export type MeetAgainChoice = 'YES' | 'MAYBE' | 'NO';

const dateFeedbackSchema = new Schema(
  {
    dateKey: { type: String, required: true, index: true },
    datePlanId: { type: String },
    dateInviteId: { type: String },
    meetupId: { type: String },
    userId: { type: String, required: true, index: true },
    meetAgain: {
      type: String,
      required: true,
      enum: ['YES', 'MAYBE', 'NO'],
    },
    wouldMeetAgain: { type: Boolean, required: true },
    respectful: { type: Boolean, required: true },
    vibeRating: { type: String, trim: true },
    notes: { type: String, trim: true },
  },
  { timestamps: true, versionKey: false }
);

// Enforce at most ONE private feedback submission per participant per date
dateFeedbackSchema.index({ dateKey: 1, userId: 1 }, { unique: true });

export type DateFeedbackDocument = InferSchemaType<typeof dateFeedbackSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const DateFeedbackModel = mongoose.model('DateFeedback', dateFeedbackSchema);
