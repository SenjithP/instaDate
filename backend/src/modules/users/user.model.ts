import mongoose, { Schema, type InferSchemaType } from 'mongoose';

const userSchema = new Schema(
  {
    email: {
      type: String,
      lowercase: true,
      trim: true,
    },
    emailVerified: {
      type: Boolean,
      default: false,
    },
    passwordHash: {
      type: String,
      select: false,
    },
    googleId: {
      type: String,
      trim: true,
    },
    phoneE164: {
      type: String,
      trim: true,
    },
    phoneVerified: {
      type: Boolean,
      default: false,
    },
    displayName: {
      type: String,
      trim: true,
    },
    dateOfBirth: {
      type: Date,
    },
    gender: {
      type: String,
      enum: ['Man', 'Women', 'Others'],
    },
    showGenderOnProfile: {
      type: Boolean,
    },
    interestedIn: {
      type: String,
      enum: ['Men', 'Women', 'Everyone'],
    },
    isProfileComplete: {
      type: Boolean,
      default: false,
    },
    profileCompletedAt: {
      type: Date,
    },
    avatarUrl: {
      type: String,
      trim: true,
    },
    providers: {
      type: [String],
      enum: ['email', 'google', 'whatsapp'],
      default: [],
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    lastLoginAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

userSchema.index({ email: 1 }, { unique: true, sparse: true });
userSchema.index({ googleId: 1 }, { unique: true, sparse: true });
userSchema.index({ phoneE164: 1 }, { unique: true, sparse: true });
userSchema.index({ isActive: 1, createdAt: -1 });
userSchema.index({ isActive: 1, isProfileComplete: 1 });
userSchema.index({ isProfileComplete: 1, gender: 1, interestedIn: 1 });

export type UserDocument = InferSchemaType<typeof userSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const UserModel = mongoose.model('User', userSchema);
