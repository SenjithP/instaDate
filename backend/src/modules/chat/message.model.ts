import mongoose, { Schema } from 'mongoose';

const messageSchema = new Schema(
  {
    matchId: { type: String, required: true, index: true },
    senderId: { type: String, required: true, index: true },
    text: { type: String, required: true, trim: true },
    clientMessageId: { type: String },
    readBy: { type: [String], default: [] },
    safetyWarning: { type: Boolean, default: false },
    safetyReason: { type: String },
    canvasArtwork: { type: Schema.Types.Mixed, default: null },
    hidden: { type: Boolean, default: false, index: true },
  },
  { timestamps: true, versionKey: false }
);

messageSchema.index({ matchId: 1, createdAt: -1 });
messageSchema.index(
  { matchId: 1, senderId: 1, clientMessageId: 1 },
  { unique: true, sparse: true }
);

export const MessageModel = mongoose.model('Message', messageSchema);
