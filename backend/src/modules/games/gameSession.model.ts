import mongoose, { Schema } from 'mongoose';

const gameSessionSchema = new Schema(
  {
    gameId: { type: String, required: true, index: true },
    matchId: { type: String, required: true, index: true },
    hostId: { type: String, required: true, index: true },
    invitationId: { type: String },
    isRematch: { type: Boolean, required: true, default: false },
    rematchFromSessionId: { type: String, default: null },
    mode: {
      type: String,
      required: true,
      enum: ['LIVE', 'ASYNC'],
      default: 'LIVE',
    },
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
    hockeySnapshot: { type: Schema.Types.Mixed, default: null },
    towerSnapshot: { type: Schema.Types.Mixed, default: null },
    duelSnapshot: { type: Schema.Types.Mixed, default: null },
    drawSnapshot: { type: Schema.Types.Mixed, default: null },
    canvasSnapshot: { type: Schema.Types.Mixed, default: null },
    fourSnapshot: { type: Schema.Types.Mixed, default: null },
    treasureSnapshot: { type: Schema.Types.Mixed, default: null },
    diceSnapshot: { type: Schema.Types.Mixed, default: null },
    disconnectedUserId: { type: String, default: null },
    graceEndsAt: { type: Date, default: null, index: true },
    rematchVotes: { type: Schema.Types.Mixed, default: {} },
    rematchSessionId: { type: String, default: null },
    highlightConsentByUser: { type: Schema.Types.Mixed, default: {} },
    sharedHighlight: { type: Schema.Types.Mixed, default: null },
    finalSummary: { type: Schema.Types.Mixed, default: null },
    winnerId: { type: String, default: null },
    startedAt: { type: Date },
    endedAt: { type: Date },
    lastActivityAt: { type: Date, default: Date.now },
    expiresAt: { type: Date, default: null, index: true },
  },
  { timestamps: true, versionKey: false }
);

gameSessionSchema.index({ matchId: 1, status: 1 });
gameSessionSchema.index({ hostId: 1, status: 1 });
gameSessionSchema.index(
  { invitationId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      invitationId: { $type: 'string' },
      isRematch: false,
    },
  }
);
gameSessionSchema.index(
  { rematchFromSessionId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      rematchFromSessionId: { $type: 'string' },
      isRematch: true,
    },
  }
);

export const GameSessionModel = mongoose.model('GameSession', gameSessionSchema);
