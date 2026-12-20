import mongoose, { Schema, type InferSchemaType } from 'mongoose';

// Keep issuance independent of challenge TTL cleanup. The unique key also serializes
// concurrent requests handled by different application workers.
const issuanceSchema = new Schema({
  _id: { type: String, required: true },
  until: { type: Date, required: true, expires: 0 },
}, { versionKey: false });
export const OtpIssuanceModel = mongoose.model('OtpIssuance', issuanceSchema);

const authChallengeSchema = new Schema(
  {
    channel: {
      type: String,
      enum: ['whatsapp', 'email', 'phone_sms', 'password_reset'],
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
