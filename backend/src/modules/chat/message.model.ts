import mongoose, { Schema } from 'mongoose';

const messageSchema = new Schema(
  {
    matchId: { type: String, required: true, index: true },
    senderId: { type: String, required: true, index: true },
    text: { type: String, required: true, trim: true },
    readBy: { type: [String], default: [] },
    safetyWarning: { type: Boolean, default: false },
    safetyReason: { type: String },
  },
  { timestamps: true, versionKey: false }
);

messageSchema.index({ matchId: 1, createdAt: -1 });

export const MessageModel = mongoose.model('Message', messageSchema);
