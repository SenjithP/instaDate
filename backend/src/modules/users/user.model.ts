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
    onboardingStep: {
      type: String,
      enum: ['NONE', 'PROFILE_BASIC_COMPLETED', 'MEDIA_PROMPTS_COMPLETED'],
      default: 'NONE',
    },
    media: {
      type: [
        new Schema(
          {
            slotIndex: { type: Number, required: true, min: 0, max: 3 },
            publicId: { type: String, required: true, trim: true },
            url: { type: String, required: true, trim: true },
            type: { type: String, required: true, enum: ['image', 'video'] },
            mimeType: { type: String, required: true, trim: true },
            sizeBytes: { type: Number, required: true, min: 1 },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
    prompts: {
      type: new Schema(
        {
          about_me: {
            type: new Schema(
              {
                relationshipGoal: {
                  type: String,
                  required: true,
                  enum: [
                    'Long-term partner',
                    'Long-term, open to short',
                    'Short-term, open to long',
                    'Short-term fun',
                    'New friends',
                    'Still figuring it out',
                  ],
                },
                drinking: {
                  type: String,
                  required: true,
                  enum: ['Never', 'Socially', 'Regularly', 'Sober'],
                },
                smoking: {
                  type: String,
                  required: true,
                  enum: ['Non-smoker', 'Social smoker', 'Smoker', 'Trying to quit'],
                },
                workout: {
                  type: String,
                  required: true,
                  enum: ['Every day', 'Often', 'Sometimes', 'Never'],
                },
                pets: {
                  type: String,
                  required: true,
                  enum: ['Dog', 'Cat', 'Both', 'Other pets', 'Pet-free', 'Want pets'],
                },
                diet: {
                  type: String,
                  enum: ['Veg', 'Non-veg', 'Vegan', 'Eggetarian', 'Other'],
                },
                personalityType: {
                  type: String,
                  enum: ['Introvert', 'Extrovert', 'Ambivert'],
                },
                occupation: { type: String, required: true, trim: true },
                livesIn: { type: String, required: true, trim: true },
                languages: {
                  type: [String],
                  required: true,
                  default: [],
                },
              },
              { _id: false }
            ),
            required: true,
          },
          date_vibes: { type: String, required: true, trim: true },
          lets_chat_about: { type: String, required: true, trim: true },
        },
        { _id: false }
      ),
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
userSchema.index({ onboardingStep: 1 });
userSchema.index({ isActive: 1, onboardingStep: 1 });
userSchema.index({ isProfileComplete: 1, gender: 1, interestedIn: 1 });
userSchema.index({ 'prompts.about_me.relationshipGoal': 1 });
userSchema.index({ 'prompts.about_me.livesIn': 1 });

export type UserDocument = InferSchemaType<typeof userSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const UserModel = mongoose.model('User', userSchema);
