import mongoose, { Schema } from 'mongoose';

const discoverySessionSchema = new Schema(
  {
    userId: { type: String, required: true, index: true },
    vibe: {
      type: String,
      enum: ['Coffee now', 'Walk', 'Just chat', 'Quick bite'],
      default: 'Coffee now',
    },
    verifiedOnly: { type: Boolean, default: false },
    womenFirstOnly: { type: Boolean, default: false },
    skippedUserIds: { type: [String], default: [] },
    isActive: { type: Boolean, default: true, index: true },
    expiresAt: { type: Date, required: true, index: true },
    warned10Min: { type: Boolean, default: false },
    stoppedAt: { type: Date },
  },
  { timestamps: true, versionKey: false }
);

export const DiscoverySessionModel = mongoose.model(
  'DiscoverySession',
  discoverySessionSchema
);

const areaNotifySchema = new Schema(
  {
    userId: { type: String, required: true, unique: true },
    geohashPrefix: { type: String, required: true, index: true },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true, versionKey: false }
);

export const AreaNotifyModel = mongoose.model('AreaNotify', areaNotifySchema);
