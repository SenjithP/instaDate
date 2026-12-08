import mongoose, { Schema } from 'mongoose';

const locationPointSchema = new Schema(
  {
    lat: { type: Number, required: true },
    lng: { type: Number, required: true },
    recordedAt: { type: Date, required: true },
  },
  { _id: false }
);

const sosEventSchema = new Schema(
  {
    userId: { type: String, required: true, index: true },
    meetupId: { type: String },
    partnerUserId: { type: String },
    trackingToken: { type: String, required: true, unique: true, index: true },
    status: {
      type: String,
      required: true,
      enum: ['ACTIVE', 'CANCELLED', 'RESOLVED'],
      default: 'ACTIVE',
      index: true,
    },
    latestLat: { type: Number, required: true },
    latestLng: { type: Number, required: true },
    locationHistory: { type: [locationPointSchema], default: [] },
    cancelledAt: { type: Date },
  },
  { timestamps: true, versionKey: false }
);

export const SosEventModel = mongoose.model('SosEvent', sosEventSchema);
