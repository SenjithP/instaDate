import mongoose, { Schema } from 'mongoose';

const kycVerificationSchema = new Schema(
  {
    userId: { type: String, required: true, index: true },
    docType: {
      type: String,
      required: true,
      enum: ['DRIVING_LICENCE', 'PASSPORT', 'GOVT_ID'],
    },
    result: {
      type: String,
      required: true,
      enum: ['VERIFIED', 'PENDING', 'REJECTED'],
    },
    reviewedAt: { type: Date, required: true },
  },
  { timestamps: true, versionKey: false }
);

export const KycVerificationModel = mongoose.model(
  'KycVerification',
  kycVerificationSchema
);
