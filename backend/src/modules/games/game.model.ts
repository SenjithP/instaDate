import mongoose, { Schema } from 'mongoose';

const gameSchema = new Schema(
  {
    gameId: { type: String, required: true, unique: true, trim: true },
    title: { type: String, required: true, trim: true },
    category: {
      type: String,
      required: true,
      enum: ['ICEBREAKER', 'TRIVIA', 'PSYCHOLOGY', 'ADVENTURE', 'CREATIVE', 'COOP'],
    },
    description: { type: String, required: true, trim: true },
    minParticipants: { type: Number, required: true, default: 2, min: 1, max: 10 },
    maxParticipants: { type: Number, required: true, default: 2, min: 2, max: 10 },
    estimatedDurationMinutes: { type: Number, required: true, default: 10, min: 1 },
    isActive: { type: Boolean, default: true, index: true },
    config: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true, versionKey: false }
);

export const GameModel = mongoose.model('Game', gameSchema);
