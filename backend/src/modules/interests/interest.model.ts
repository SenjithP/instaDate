import mongoose, { Schema } from 'mongoose';

const interestSchema = new Schema(
  {
    fromUserId: { type: String, required: true, index: true },
    toUserId: { type: String, required: true, index: true },
    status: {
      type: String,
      required: true,
      enum: ['PENDING', 'ACCEPTED', 'SKIPPED', 'EXPIRED'],
      default: 'PENDING',
      index: true,
    },
    expiresAt: { type: Date, required: true, index: true },
    respondedAt: { type: Date },
  },
  { timestamps: true, versionKey: false }
);

interestSchema.index({ fromUserId: 1, toUserId: 1, status: 1 });

export const InterestModel = mongoose.model('Interest', interestSchema);
