import mongoose, { Schema } from 'mongoose';

const gameSessionSchema = new Schema(
  {
    gameId: { type: String, required: true, index: true },
    matchId: { type: String, required: true, index: true },
    hostId: { type: String, required: true, index: true },
    status: {
      type: String,
      required: true,
      enum: ['WAITING', 'ACTIVE', 'PAUSED', 'COMPLETED', 'ABANDONED'],
      default: 'WAITING',
      index: true,
    },
    currentRound: { type: Number, required: true, default: 1, min: 1 },
    maxRounds: { type: Number, required: true, default: 5, min: 1 },
    stateData: { type: Schema.Types.Mixed, default: {} },
    startedAt: { type: Date },
    endedAt: { type: Date },
    expiresAt: { type: Date, index: true },
  },
  { timestamps: true, versionKey: false }
);

gameSessionSchema.index({ matchId: 1, status: 1 });
gameSessionSchema.index({ hostId: 1, status: 1 });

export const GameSessionModel = mongoose.model('GameSession', gameSessionSchema);
