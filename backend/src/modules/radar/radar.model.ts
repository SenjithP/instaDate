import mongoose, { Schema } from 'mongoose';

const userLiveLocationSchema = new Schema(
  {
    userId: { type: String, required: true, unique: true, index: true },
    fuzzedLat: { type: Number, required: true },
    fuzzedLng: { type: Number, required: true },
    exactLat: { type: Number, required: true, select: false },
    exactLng: { type: Number, required: true, select: false },
    accuracyMeters: { type: Number, min: 0 },
    capturedAt: { type: Date },
    geohash: { type: String, required: true, index: true },
    updatedAt: { type: Date, required: true, index: true },
  },
  { versionKey: false }
);

export const UserLiveLocationModel = mongoose.model(
  'UserLiveLocation',
  userLiveLocationSchema
);
