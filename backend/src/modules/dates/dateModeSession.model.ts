import mongoose, { Schema, type InferSchemaType } from 'mongoose';

export type DateModeSessionStatus = 'ACTIVE' | 'ENDED';

export type CheckInStatus = 'PENDING' | 'ALL_GOOD' | 'NEED_HELP' | 'UNANSWERED';

export interface CheckInEntry {
  userId: string;
  cycleNumber: number;
  dueAt: Date;
  status: CheckInStatus;
  respondedAt?: Date;
}

export interface ReachedHomeEntry {
  userId: string;
  reachedHomeSafely: boolean;
  updatedAt: Date;
}

const checkInSchema = new Schema(
  {
    userId: { type: String, required: true },
    cycleNumber: { type: Number, required: true, default: 1 },
    dueAt: { type: Date, required: true, index: true },
    status: {
      type: String,
      required: true,
      enum: ['PENDING', 'ALL_GOOD', 'NEED_HELP', 'UNANSWERED'],
      default: 'PENDING',
    },
    respondedAt: { type: Date },
  },
  { _id: false }
);

const reachedHomeSchema = new Schema(
  {
    userId: { type: String, required: true },
    reachedHomeSafely: { type: Boolean, required: true },
    updatedAt: { type: Date, required: true },
  },
  { _id: false }
);

const dateModeSessionSchema = new Schema(
  {
    datePlanId: { type: String, required: true, unique: true, index: true },
    matchId: { type: String, required: true, index: true },
    users: { type: [String], required: true, validate: (v: string[]) => v.length === 2 },
    startedByUserId: { type: String, required: true },
    startedAt: { type: Date, required: true, default: Date.now },
    status: {
      type: String,
      required: true,
      enum: ['ACTIVE', 'ENDED'],
      default: 'ACTIVE',
      index: true,
    },
    currentCycleNumber: { type: Number, default: 1 },
    checkIns: { type: [checkInSchema], default: [] },
    endedByUserId: { type: String },
    endedAt: { type: Date },
    reachedHome: { type: [reachedHomeSchema], default: [] },
    legacySource: { type: String, trim: true },
    legacySourceId: { type: String, trim: true },
  },
  { timestamps: true, versionKey: false }
);

dateModeSessionSchema.index({ status: 1, 'checkIns.dueAt': 1 });
dateModeSessionSchema.index({ matchId: 1, status: 1 });
dateModeSessionSchema.index({ legacySourceId: 1 }, { unique: true, sparse: true });

export type DateModeSessionDocument = InferSchemaType<typeof dateModeSessionSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const DateModeSessionModel = mongoose.model('DateModeSession', dateModeSessionSchema);