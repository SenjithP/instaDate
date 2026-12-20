import mongoose, { Schema } from 'mongoose';

const interestSchema = new Schema(
  {
    fromUserId: { type: String, required: true, index: true },
    toUserId: { type: String, required: true, index: true },
    pairKey: { type: String, required: true },
    status: {
      type: String,
      required: true,
      enum: ['PENDING', 'ACCEPTED', 'SKIPPED', 'EXPIRED', 'WITHDRAWN'],
      default: 'PENDING',
      index: true,
    },
    expiresAt: { type: Date, required: true, index: true },
    respondedAt: { type: Date },
  },
  { timestamps: true, versionKey: false }
);

interestSchema.index({ fromUserId: 1, toUserId: 1, status: 1 });
interestSchema.index(
  { pairKey: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: 'PENDING',
      pairKey: { $type: 'string' },
    },
  }
);

export const InterestModel = mongoose.model('Interest', interestSchema);
