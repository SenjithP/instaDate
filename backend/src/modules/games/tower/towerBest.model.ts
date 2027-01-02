import mongoose, { Schema } from 'mongoose';

const towerBestSchema = new Schema(
  {
    matchId: { type: String, required: true, unique: true, index: true },
    bestHeight: { type: Number, required: true, default: 0, min: 0 },
    achievedBySessionId: { type: String, default: null },
    participantIds: { type: [String], default: [] },
    achievedAt: { type: Date, default: Date.now },
  },
  { timestamps: true, versionKey: false }
);

export const TowerBestModel = mongoose.model('TowerBest', towerBestSchema);
