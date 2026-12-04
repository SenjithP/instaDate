import mongoose, { Schema, type InferSchemaType } from 'mongoose';

const authChallengeSchema = new Schema(
  {
    channel: {
      type: String,
      enum: ['whatsapp', 'email'],
      required: true,
    },
    target: {
      type: String,
      required: true,
      trim: true,
    },
    codeHash: {
      type: String,
      required: true,
    },
    attempts: {
      type: Number,
      default: 0,
    },
    maxAttempts: {
      type: Number,
      default: 5,
    },
    consumed: {
      type: Boolean,
      default: false,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

authChallengeSchema.index({ channel: 1, target: 1, consumed: 1, expiresAt: -1 });
authChallengeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type AuthChallengeDocument = InferSchemaType<typeof authChallengeSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const AuthChallengeModel = mongoose.model('AuthChallenge', authChallengeSchema);
