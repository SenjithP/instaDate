import mongoose, { Schema, type InferSchemaType } from 'mongoose';
import {
  ALL_R1_INTENTIONS,
  AVAILABILITY_WINDOWS,
  RELATIONSHIP_STRUCTURES,
} from './intentAvailability.js';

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
    credentialsRevokedAt: {
      type: Date,
    },
    appleId: { type: String, select: false },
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
      enum: [
        'NONE',
        'PROFILE_BASIC_COMPLETED',
        'MEDIA_PROMPTS_COMPLETED',
        'VERIFIED_COMPLETED',
        'ONBOARDING_COMPLETED',
      ],
      default: 'NONE',
    },
    isOnboardingComplete: {
      type: Boolean,
      default: false,
    },
    onboardingCompletedAt: {
      type: Date,
    },
    isPhotoVerified: {
      type: Boolean,
      default: false,
    },
    photoVerifiedAt: {
      type: Date,
    },
    verifiedPrimaryPhotoId: {
      type: String,
    },
    isAgeVerified: {
      type: Boolean,
      default: false,
    },
    ageVerifiedAt: {
      type: Date,
    },
    communityRulesAcceptedAt: {
      type: Date,
    },
    communityRulesVersion: {
      type: String,
    },
    isUnderageBlocked: {
      type: Boolean,
      default: false,
    },
    legacyEmergencyContactMigratedAt: {
      type: Date,
    },
    permissions: {
      type: new Schema(
        {
          location: { type: Boolean, default: false },
          notifications: { type: Boolean, default: false },
          camera: { type: Boolean, default: false },
        },
        { _id: false }
      ),
    },
    geoLocation: {
      type: new Schema(
        {
          type: { type: String, enum: ['Point'], default: 'Point' },
          coordinates: { type: [Number], required: true }, // [longitude, latitude]
        },
        { _id: false }
      ),
    },
    geoLocationUpdatedAt: {
      type: Date,
    },
    pushToken: {
      type: String,
      trim: true,
      select: false,
    },
    discoveryFilters: {
      type: new Schema(
        {
          maxDistanceKm: { type: Number, default: 3, min: 1, max: 3 },
          minAge: { type: Number, default: 18, min: 18, max: 99 },
          maxAge: { type: Number, default: 45, min: 18, max: 99 },
          freeNowOnly: { type: Boolean, default: false },
          intentions: {
            type: [String],
            enum: ALL_R1_INTENTIONS,
            default: undefined,
          },
        },
        { _id: false }
      ),
    },
    freeNowUntil: {
      type: Date,
    },
    boostedUntil: {
      type: Date,
    },
    isPremium: {
      type: Boolean,
      default: false,
    },
    premiumPlan: {
      type: String,
      enum: ['1m', '3m', '6m'],
    },
    premiumExpiresAt: {
      type: Date,
    },
    isPaused: {
      type: Boolean,
      default: false,
    },
    deletedAt: {
      type: Date,
    },
    exitReason: {
      type: String,
      trim: true,
    },
    accountDeletion: {
      type: new Schema(
        {
          status: {
            type: String,
            enum: ['ACTIVE', 'PENDING_DELETION', 'PURGED'],
            default: 'ACTIVE',
          },
          requestedAt: { type: Date },
          purgeAfterAt: { type: Date },
          personalDataClearedAt: { type: Date },
          exitReason: { type: String, trim: true },
          pendingMediaCleanup: { type: [String], default: [] },
          pendingCleanupTasks: { type: [String], default: [] },
          cleanupAttempts: { type: Number, default: 0 },
          nextCleanupAttemptAt: { type: Date },
        },
        { _id: false }
      ),
    },
    settings: {
      type: new Schema(
        {
          notifications: {
            matches: { type: Boolean, default: true },
            invites: { type: Boolean, default: true },
            messages: { type: Boolean, default: true },
            promotions: { type: Boolean, default: false },
            mutedMatchIds: { type: [String], default: [] },
            quietHours: {
              enabled: { type: Boolean, default: false },
              startHour: { type: Number, default: 22, min: 0, max: 23 },
              startMinute: { type: Number, default: 0, min: 0, max: 59 },
              endHour: { type: Number, default: 7, min: 0, max: 23 },
              endMinute: { type: Number, default: 0, min: 0, max: 59 },
              timezone: { type: String, default: 'UTC', trim: true },
            },
          },
          privacy: {
            hideAge: { type: Boolean, default: false },
            hideDistance: { type: Boolean, default: false },
            incognito: { type: Boolean, default: false },
            invisibleMode: { type: Boolean, default: false },
            visibility: {
              type: String,
              enum: ['public', 'contacts-only', 'hidden'],
              default: 'public',
            },
            showLastActive: { type: Boolean, default: false },
          },
          accessibility: {
            reducedMotion: { type: Boolean, default: false },
            textSize: {
              type: String,
              enum: ['small', 'medium', 'large'],
              default: 'medium',
            },
            highContrast: { type: Boolean, default: false },
            hapticsEnabled: { type: Boolean, default: true },
          },
          verifiedOnly: { type: Boolean, default: false },
          womenFirstOnly: { type: Boolean, default: false },
        },
        { _id: false }
      ),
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
                  required: false,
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
                  required: false,
                  enum: ['Never', 'Socially', 'Regularly', 'Sober'],
                },
                smoking: {
                  type: String,
                  required: false,
                  enum: ['Non-smoker', 'Social smoker', 'Smoker', 'Trying to quit'],
                },
                workout: {
                  type: String,
                  required: false,
                  enum: ['Every day', 'Often', 'Sometimes', 'Never'],
                },
                pets: {
                  type: String,
                  required: false,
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
                occupation: { type: String, required: false, trim: true },
                livesIn: { type: String, required: false, trim: true },
                languages: {
                  type: [String],
                  required: false,
                  default: undefined,
                },
              },
              { _id: false }
            ),
            required: false,
          },
          date_vibes: {
            type: new Schema(
              {
                idealFirstDate: {
                  type: String,
                  required: false,
                  enum: [
                    'Coffee',
                    'Walk',
                    'Dinner',
                    'Live music',
                    'Games night',
                    'Surprise me',
                  ],
                },
                bestTimeOfDay: {
                  type: String,
                  required: false,
                  enum: ['Morning', 'Afternoon', 'Evening', 'Late night'],
                },
                budgetVibe: {
                  type: String,
                  required: false,
                  enum: ['Chill', 'Nice', 'Treat'],
                },
                travelDistance: {
                  type: String,
                  required: false,
                  enum: ['Under 2 km', '2-5 km', '5-10 km', 'Any distance'],
                },
                whoPays: {
                  type: String,
                  required: false,
                  enum: ["I'll pay", 'Split it', 'Take turns', 'Open to talk'],
                },
                meetingPlace: {
                  type: String,
                  required: false,
                  enum: ['Public place', 'Casual spot', 'Outdoors', 'Open to ideas'],
                },
                readyWithin: {
                  type: String,
                  required: false,
                  enum: ['30 min', '1 hour', 'Tonight', 'This week'],
                },
                perfectFirstDate: { type: String, required: false, trim: true },
                goToDateSpot: { type: String, required: false, trim: true },
                winMeOver: { type: String, required: false, trim: true },
              },
              { _id: false }
            ),
            required: false,
          },
          lets_chat_about: {
            type: new Schema(
              {
                topics: {
                  type: [String],
                  required: false,
                  enum: [
                    'Movies',
                    'Music',
                    'Travel',
                    'Startups',
                    'Food',
                    'Fitness',
                    'Books',
                    'Gaming',
                    'Cricket',
                    'Tech',
                    'Art',
                    'Memes',
                  ],
                  default: undefined,
                },
                chatPreference: {
                  type: String,
                  required: false,
                  enum: ['Quick replies', 'Deep talks', 'Voice notes', 'Video first'],
                },
                replySpeed: {
                  type: String,
                  required: false,
                  enum: ['Instantly', 'Within an hour', 'Same day', 'Whenever'],
                },
                humor: {
                  type: String,
                  required: false,
                  enum: ['Dry', 'Silly', 'Sarcastic', 'Wholesome'],
                },
                askMeAbout: { type: String, required: false, trim: true },
                debateMeOn: { type: String, required: false, trim: true },
                talkForHoursAbout: { type: String, required: false, trim: true },
              },
              { _id: false }
            ),
            required: false,
          },
        },
        { _id: false }
      ),
    },
    intentions: {
      type: [String],
      enum: ALL_R1_INTENTIONS,
      default: [],
      index: true,
    },
    relationshipStructure: {
      type: String,
      enum: RELATIONSHIP_STRUCTURES,
    },
    reciprocalPreferences: {
      type: [String],
      enum: RELATIONSHIP_STRUCTURES,
      default: [],
    },
    availabilityWindow: {
      type: String,
      enum: AVAILABILITY_WINDOWS,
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
      enum: ['email', 'google', 'apple', 'whatsapp', 'phone'],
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
userSchema.index({ appleId: 1 }, { unique: true, sparse: true });
userSchema.index({ phoneE164: 1 }, { unique: true, sparse: true });
userSchema.index({ isActive: 1, createdAt: -1 });
userSchema.index({ isActive: 1, isProfileComplete: 1 });
userSchema.index({ onboardingStep: 1 });
userSchema.index({ isActive: 1, onboardingStep: 1 });
userSchema.index({ isProfileComplete: 1, gender: 1, interestedIn: 1 });
userSchema.index({ 'prompts.about_me.relationshipGoal': 1 });
userSchema.index({ 'prompts.about_me.livesIn': 1 });
userSchema.index({ 'prompts.date_vibes.idealFirstDate': 1 });
userSchema.index({ 'prompts.date_vibes.readyWithin': 1 });
userSchema.index({ 'prompts.date_vibes.travelDistance': 1 });
userSchema.index({ 'prompts.lets_chat_about.topics': 1 });
userSchema.index({ geoLocation: '2dsphere' }, { sparse: true });
userSchema.index({ isActive: 1, isPaused: 1, isOnboardingComplete: 1 });
userSchema.index({ freeNowUntil: 1 }, { sparse: true });

export type UserDocument = InferSchemaType<typeof userSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const UserModel = mongoose.model('User', userSchema);
