import mongoose, { Schema } from 'mongoose';

const questCheckpointSchema = new Schema(
  {
    title: { type: String, required: true },
    description: { type: String },
    completionCriteria: { type: String, required: true },
    rewardType: { type: String, enum: ['XP', 'COIN', 'ITEM', 'ACHIEVEMENT'], required: true },
    rewardAmount: { type: Number, required: true },
    rewardItemId: { type: String },
    isCompleted: { type: Boolean, default: false },
    isUnlocked: { type: Boolean, default: false },
    order: { type: Number, required: true },
  },
  { _id: false, timestamps: true }
);

const questSchema = new Schema(
  {
    title: { type: String, required: true },
    description: { type: String, required: true },
    category: { type: String, enum: ['DAILY', 'WEEKLY', 'MONTHLY', 'ACHIEVEMENT'], required: true },
    rewardType: { type: String, enum: ['XP', 'COIN', 'ITEM', 'ACHIEVEMENT'], required: true },
    rewardAmount: { type: Number, required: true },
    rewardItemId: { type: String },
    expiresAt: { type: Date },
    isRepeatable: { type: Boolean, default: false },
    checkpoints: { type: [questCheckpointSchema], default: [] },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true, versionKey: false }
);

questSchema.index({ category: 1, isActive: 1 });

export const QuestModel = mongoose.model('Quest', questSchema);

export type TreasureHuntRole = 'EXPLORER' | 'TREASURE';
export type TreasureHuntStatus =
  | 'INVITED'
  | 'AREA_AGREEMENT'
  | 'CLUE_EDITING'
  | 'CLUE_REVIEW'
  | 'IN_PROGRESS'
  | 'FINAL_MEETING'
  | 'COMPLETED'
  | 'WITHDRAWN'
  | 'EXPIRED'
  | 'ABANDONED';

const areaProposalSchema = new Schema(
  {
    venueName: { type: String, required: true },
    boundaryDescription: { type: String, required: true },
    scheduledWindow: { type: String, required: true },
    proposedBy: { type: String, required: true },
    revision: { type: Number, default: 1 },
    updatedAt: { type: Date, default: Date.now },
    approvals: { type: Schema.Types.Mixed, default: {} },
  },
  { _id: false }
);

const finalMeetingPointSchema = new Schema(
  {
    venueName: { type: String, default: '' },
    notes: { type: String, default: '' },
    consentByUser: { type: Schema.Types.Mixed, default: {} },
    revealed: { type: Boolean, default: false },
    revealedAt: { type: Date, default: null },
  },
  { _id: false }
);

const treasureHuntSchema = new Schema(
  {
    matchId: { type: String, required: true, index: true },
    initiatorId: { type: String, required: true, index: true },
    peerId: { type: String, required: true, index: true },
    roles: { type: Schema.Types.Mixed, default: {} },
    status: {
      type: String,
      required: true,
      enum: [
        'INVITED',
        'AREA_AGREEMENT',
        'CLUE_EDITING',
        'CLUE_REVIEW',
        'IN_PROGRESS',
        'FINAL_MEETING',
        'COMPLETED',
        'WITHDRAWN',
        'EXPIRED',
        'ABANDONED',
      ],
      default: 'INVITED',
    },
    areaProposal: { type: areaProposalSchema, required: true },
    finalMeetingPoint: { type: finalMeetingPointSchema, default: () => ({}) },
    accessibleMode: { type: Boolean, default: false },
    expiresAt: { type: Date, required: true, index: true },
    completedAt: { type: Date, default: null },
    endedReason: { type: String, default: null },
  },
  { timestamps: true, versionKey: false }
);

treasureHuntSchema.index({ matchId: 1, status: 1 });

export const TreasureHuntModel = mongoose.model(
  'TreasureHunt',
  treasureHuntSchema
);