import mongoose, { Schema } from 'mongoose';

const gameInvitationSchema = new Schema(
  {
    gameId: { type: String, required: true, index: true },
    matchId: { type: String, required: true, index: true },
    inviterId: { type: String, required: true, index: true },
    inviteeId: { type: String, required: true, index: true },
    status: {
      type: String,
      required: true,
      enum: ['PENDING', 'ACCEPTED', 'DECLINED', 'CANCELLED', 'EXPIRED'],
      default: 'PENDING',
      index: true,
    },
    respondedAt: { type: Date },
    expiresAt: { type: Date, required: true, index: true },
    legacySource: { type: String, trim: true },
    legacySourceId: { type: String, trim: true },
  },
  { timestamps: true, versionKey: false }
);

gameInvitationSchema.index({ matchId: 1, status: 1 });
gameInvitationSchema.index({ inviterId: 1, status: 1, createdAt: -1 });
gameInvitationSchema.index({ inviteeId: 1, status: 1, createdAt: -1 });

export const GameInvitationModel = mongoose.model('GameInvitation', gameInvitationSchema);
