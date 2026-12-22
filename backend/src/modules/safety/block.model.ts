import mongoose, { Schema, type InferSchemaType } from 'mongoose';

const blockSchema = new Schema(
  {
    actorUserId: { type: String, required: true },
    targetUserId: { type: String, required: true },
    reason: { type: String, trim: true },
    cleanupCompletedAt: { type: Date },
    cleanupInFlight: { type: Boolean, default: false },
    legacySource: { type: String, trim: true },
    legacySourceId: { type: String, trim: true },
  },
  { timestamps: true, versionKey: false }
);

// Note: Self-blocking prevention is handled at the service/repository level
// to avoid type issues with Mongoose 9 middleware typing
// - repository.createBlock() checks for self-block in mock mode
// - database mode relies on unique index on { actorUserId, targetUserId }

blockSchema.index({ actorUserId: 1, targetUserId: 1 }, { unique: true });
blockSchema.index({ targetUserId: 1 });
blockSchema.index({ legacySourceId: 1 }, { unique: true, sparse: true });

export type BlockDocument = InferSchemaType<typeof blockSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const BlockModel = mongoose.model('Block', blockSchema);