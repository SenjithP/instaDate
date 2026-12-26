import mongoose, { Schema } from 'mongoose';

const gameParticipantSchema = new Schema(
  {
    sessionId: { type: String, required: true, index: true },
    userId: { type: String, required: true, index: true },
    role: {
      type: String,
      required: true,
      enum: ['HOST', 'PLAYER', 'SPECTATOR'],
      default: 'PLAYER',
    },
    status: {
      type: String,
      required: true,
      enum: ['JOINED', 'READY', 'PLAYING', 'DISCONNECTED', 'LEFT'],
      default: 'JOINED',
    },
    score: { type: Number, required: true, default: 0 },
    answersData: { type: Schema.Types.Mixed, default: {} },
    joinedAt: { type: Date, required: true, default: Date.now },
    lastActiveAt: { type: Date, required: true, default: Date.now },
  },
  { timestamps: true, versionKey: false }
);

gameParticipantSchema.index({ sessionId: 1, userId: 1 }, { unique: true });
gameParticipantSchema.index({ userId: 1, status: 1 });

export const GameParticipantModel = mongoose.model('GameParticipant', gameParticipantSchema);
