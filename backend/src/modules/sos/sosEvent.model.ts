import mongoose, { Schema } from 'mongoose';

const locationPointSchema = new Schema(
  {
    lat: { type: Number, required: true },
    lng: { type: Number, required: true },
    recordedAt: { type: Date, required: true },
  },
  { _id: false }
);

const dispatchedRecipientSchema = new Schema(
  {
    contactId: { type: String },
    name: { type: String, required: true },
    phoneE164: { type: String, required: true },
    source: {
      type: String,
      enum: ['EMERGENCY_CONTACT', 'TRUSTED_CONTACT'],
      required: true,
    },
    status: {
      type: String,
      enum: ['PENDING', 'SENT', 'FAILED'],
      default: 'PENDING',
    },
    providerMessageId: { type: String },
    ackAt: { type: Date },
    errorCode: { type: String },
  },
  { _id: false }
);

const sosEventSchema = new Schema(
  {
    userId: { type: String, required: true, index: true },
    clientOperationId: { type: String },
    meetupId: { type: String },
    partnerUserId: { type: String },
    source: {
      type: String,
      enum: ['DATE_MODE', 'SAFETY_CENTER'],
      default: 'DATE_MODE',
    },
    dispatchedRecipients: { type: [dispatchedRecipientSchema], default: undefined },
    deliveryStatus: {
      type: String,
      enum: [
        'PENDING',
        'SENT',
        'PARTIAL',
        'DEV_LOGGED',
        'PROVIDER_UNCONFIGURED',
        'NO_CONTACTS',
        'PROVIDER_FAILED',
      ],
      default: 'PENDING',
    },
    ackAt: { type: Date },
    trackingToken: { type: String, required: true, unique: true, index: true },
    status: {
      type: String,
      required: true,
      enum: ['ACTIVE', 'CANCELLED', 'RESOLVED'],
      default: 'ACTIVE',
      index: true,
    },
    latestLat: { type: Number },
    latestLng: { type: Number },
    locationUnavailable: { type: Boolean, default: false },
    locationHistory: { type: [locationPointSchema], default: [] },
    cancelledAt: { type: Date },
    expiresAt: { type: Date, index: true },
    dispatchInFlight: { type: Boolean, default: false },
    dispatchClaimedAt: { type: Date },
    dispatchClaimToken: { type: String },
  },
  { timestamps: true, versionKey: false }
);

sosEventSchema.index(
  { userId: 1, clientOperationId: 1 },
  {
    unique: true,
    partialFilterExpression: { clientOperationId: { $type: 'string' } },
  }
);

export const SosEventModel = mongoose.model('SosEvent', sosEventSchema);

const sosDispatchReceiptSchema = new Schema(
  {
    sosEventId: { type: String, required: true, index: true },
    recipientKey: { type: String, required: true },
    contactId: { type: String },
    name: { type: String, required: true },
    phoneE164: { type: String, required: true },
    source: {
      type: String,
      enum: ['EMERGENCY_CONTACT', 'TRUSTED_CONTACT'],
      required: true,
    },
    status: {
      type: String,
      enum: ['PENDING', 'SENT', 'FAILED'],
      required: true,
    },
    providerMessageId: { type: String },
    ackAt: { type: Date },
    errorCode: { type: String },
  },
  { timestamps: true, versionKey: false }
);

sosDispatchReceiptSchema.index({ sosEventId: 1, recipientKey: 1 }, { unique: true });

export const SosDispatchReceiptModel = mongoose.model(
  'SosDispatchReceipt',
  sosDispatchReceiptSchema
);
