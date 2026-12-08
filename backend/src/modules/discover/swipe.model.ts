import mongoose, { Schema } from 'mongoose';

const swipeSchema = new Schema(
  {
    swiperId: { type: String, required: true, index: true },
    targetUserId: { type: String, required: true, index: true },
    action: {
      type: String,
      required: true,
      enum: ['LIKE', 'PASS'],
    },
  },
  { timestamps: true, versionKey: false }
);

swipeSchema.index({ swiperId: 1, targetUserId: 1 }, { unique: true });
swipeSchema.index({ targetUserId: 1, action: 1, createdAt: -1 });

export const SwipeModel = mongoose.model('Swipe', swipeSchema);
