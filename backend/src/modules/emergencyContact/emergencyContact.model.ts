import mongoose, { Schema } from 'mongoose';

const emergencyContactSchema = new Schema(
  {
    userId: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true },
    relation: { type: String, trim: true },
    consentToken: { type: String, index: true },
    consentConfirmed: { type: Boolean, default: false },
    confirmedAt: { type: Date },
  },
  { timestamps: true, versionKey: false }
);

export const EmergencyContactModel = mongoose.model(
  'EmergencyContact',
  emergencyContactSchema
);
