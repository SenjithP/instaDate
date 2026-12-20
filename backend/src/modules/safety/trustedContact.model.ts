import mongoose, { Schema, type InferSchemaType } from 'mongoose';

export type TrustedContactConsentStatus =
  | 'PENDING'
  | 'CONFIRMED'
  | 'DECLINED'
  | 'REVOKED';

const trustedContactSchema = new Schema(
  {
    userId: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    phoneE164: { type: String, trim: true },
    phone: { type: String, trim: true },
    relation: { type: String, trim: true },
    consentStatus: {
      type: String,
      required: true,
      enum: ['PENDING', 'CONFIRMED', 'DECLINED', 'REVOKED'],
      default: 'PENDING',
    },
    consentToken: { type: String },
    confirmedAt: { type: Date },
    legacySource: { type: String, trim: true },
    legacySourceId: { type: String, trim: true },
  },
  { timestamps: true, versionKey: false }
);

trustedContactSchema.index({ userId: 1 });
trustedContactSchema.index({ userId: 1, consentStatus: 1 });
trustedContactSchema.index(
  { userId: 1, phoneE164: 1 },
  { unique: true, partialFilterExpression: { phoneE164: { $type: 'string' } } }
);
trustedContactSchema.index({ consentStatus: 1 });
trustedContactSchema.index({ consentToken: 1 }, { sparse: true, unique: true });
trustedContactSchema.index({ legacySourceId: 1 }, { unique: true, sparse: true });

export type TrustedContactDocument = InferSchemaType<typeof trustedContactSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const TrustedContactModel = mongoose.model('TrustedContact', trustedContactSchema);