import mongoose, { Schema } from 'mongoose';

// Legacy schemas for backward compatibility during migration
// The canonical models are in separate files:
// - trustedContact.model.ts -> TrustedContactModel
// - block.model.ts -> BlockModel
// - safetyReport.model.ts -> SafetyReportModel

// Legacy TrustedContact kept for migration reference only
// Maps to historical 'trustedcontacts' collection (not 'trustedcontact_legacies')
const legacyTrustedContactSchema = new Schema(
  {
    userId: { type: String, required: true, index: true },
    name: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true },
    relation: { type: String, required: true, trim: true },
  },
  { timestamps: true, versionKey: false, collection: 'trustedcontacts' }
);

// Export legacy model only if not already compiled (for migration scripts)
if (!mongoose.models.TrustedContact_Legacy) {
  mongoose.model('TrustedContact_Legacy', legacyTrustedContactSchema);
}

// Legacy BlockReport - kept for migration reference only
// Maps to historical 'blockreports' collection (not 'blockreport_legacies')
const legacyBlockReportSchema = new Schema(
  {
    actorUserId: { type: String, required: true, index: true },
    targetUserId: { type: String, required: true, index: true },
    reason: { type: String, trim: true },
    details: { type: String, trim: true },
    isBlocked: { type: Boolean, default: true, index: true },
  },
  { timestamps: true, versionKey: false, collection: 'blockreports' }
);

legacyBlockReportSchema.index({ actorUserId: 1, targetUserId: 1 }, { unique: true });

if (!mongoose.models.BlockReport_Legacy) {
  mongoose.model('BlockReport_Legacy', legacyBlockReportSchema);
}

// SafetyEvent is still active in the codebase
const safetyEventSchema = new Schema(
  {
    userId: { type: String, required: true, index: true },
    type: {
      type: String,
      required: true,
      enum: ['SOS', 'NEED_A_CALL', 'SHARE_DATE'],
    },
    dateId: { type: String },
    coordinates: {
      latitude: { type: Number },
      longitude: { type: Number },
    },
    details: { type: String, trim: true },
  },
  { timestamps: true, versionKey: false }
);

export const SafetyEventModel = mongoose.model(
  'SafetyEvent',
  safetyEventSchema
);
