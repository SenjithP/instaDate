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
  },
  { timestamps: true, versionKey: false }
);

export const SosEventModel = mongoose.model('SosEvent', sosEventSchema);
