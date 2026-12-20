import mongoose, { Schema, type InferSchemaType } from 'mongoose';

export type DatePlanStatus =
  | 'PROPOSED'
  | 'COUNTERED'
  | 'CONFIRMED'
  | 'DECLINED'
  | 'EXPIRED'
  | 'CANCELLED'
  | 'COMPLETED'
  | 'NO_SHOW';

export type ArrivalStatus = 'NONE' | 'EN_ROUTE' | 'ARRIVED' | 'CANCELLED';

export interface Venue {
  provider: string;
  externalId: string;
  name: string;
  address?: string | undefined;
  lat?: number | undefined;
  lng?: number | undefined;
  hours?: string | undefined;
  accessibility?: string | undefined;
  verifiedStatus?: string | undefined;
}

export interface ApprovalEntry {
  approved: boolean;
  version: number;
  approvedAt: Date;
}

export interface ArrivalEntry {
  status: ArrivalStatus;
  updatedAt: Date;
}

const venueSchema = new Schema(
  {
    provider: { type: String, required: true, trim: true },
    externalId: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    address: { type: String, trim: true },
    lat: { type: Number },
    lng: { type: Number },
    hours: { type: String, trim: true },
    accessibility: { type: String, trim: true },
    verifiedStatus: { type: String, trim: true },
  },
  { _id: false }
);

const approvalSchema = new Schema(
  {
    approved: { type: Boolean, required: true },
    version: { type: Number, required: true },
    approvedAt: { type: Date, required: true },
  },
  { _id: false }
);

const arrivalSchema = new Schema(
  {
    status: {
      type: String,
      required: true,
      enum: ['NONE', 'EN_ROUTE', 'ARRIVED', 'CANCELLED'],
      default: 'NONE',
    },
    updatedAt: { type: Date, required: true },
  },
  { _id: false }
);

const datePlanSchema = new Schema(
  {
    matchId: { type: String, required: true, index: true },
    users: { type: [String], required: true, validate: (v: string[]) => v.length === 2, index: true },
    proposerId: { type: String, required: true, index: true },
    status: {
      type: String,
      required: true,
      enum: ['PROPOSED', 'COUNTERED', 'CONFIRMED', 'DECLINED', 'EXPIRED', 'CANCELLED', 'COMPLETED', 'NO_SHOW'],
      default: 'PROPOSED',
      index: true,
    },
    version: { type: Number, required: true, default: 1 },
    scheduledFor: { type: Date, required: true, index: true },
    activity: { type: String, required: true, trim: true },
    budgetTier: { type: String, trim: true },
    venue: { type: venueSchema, required: true },
    approvals: { type: Map, of: approvalSchema, default: {} },
    revisionCount: { type: Number, default: 0 },
    arrivalStatus: { type: Map, of: arrivalSchema, default: {} },
    needsSync: { type: Boolean, default: false },
    expiresAt: { type: Date, index: true },
    legacySource: { type: String, trim: true },
    legacySourceId: { type: String, trim: true },
  },
  { timestamps: true, versionKey: false }
);

datePlanSchema.index({ needsSync: 1 }, { partialFilterExpression: { needsSync: true } });
datePlanSchema.index({ matchId: 1, status: 1, scheduledFor: 1 });
datePlanSchema.index({ users: 1, status: 1, scheduledFor: -1 });
datePlanSchema.index({ legacySourceId: 1 }, { unique: true, sparse: true });

export type DatePlanDocument = InferSchemaType<typeof datePlanSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const DatePlanModel = mongoose.model('DatePlan', datePlanSchema);