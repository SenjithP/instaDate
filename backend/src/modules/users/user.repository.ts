import { randomUUID } from 'node:crypto';
import { isDatabaseEnabled } from '../../config/database.js';
import { UserModel } from './user.model.js';

export type AuthProvider = 'email' | 'google' | 'whatsapp';
export type GenderOption = 'Man' | 'Women' | 'Others';
export type InterestedInOption = 'Men' | 'Women' | 'Everyone';
export type OnboardingStep =
  | 'NONE'
  | 'PROFILE_BASIC_COMPLETED'
  | 'MEDIA_PROMPTS_COMPLETED'
  | 'VERIFIED_COMPLETED'
  | 'ONBOARDING_COMPLETED';

export interface UserPermissions {
  location: boolean;
  notifications: boolean;
  camera: boolean;
}

export interface UserGeoLocation {
  type: 'Point';
  coordinates: [number, number]; // [longitude, latitude]
}

export interface DiscoveryFilters {
  maxDistanceKm: number;
  minAge: number;
  maxAge: number;
  freeNowOnly: boolean;
}

export type PremiumPlan = '1m' | '3m' | '6m';

export interface UserSettings {
  notifications: {
    matches: boolean;
    invites: boolean;
    messages: boolean;
  };
  privacy: {
    hideAge: boolean;
    hideDistance: boolean;
    incognito: boolean;
  };
  verifiedOnly?: boolean;
  womenFirstOnly?: boolean;
}
export type MediaType = 'image' | 'video';

export interface UserMediaItem {
  slotIndex: number;
  publicId: string;
  url: string;
  type: MediaType;
  mimeType: string;
  sizeBytes: number;
}

export type RelationshipGoalOption =
  | 'Long-term partner'
  | 'Long-term, open to short'
  | 'Short-term, open to long'
  | 'Short-term fun'
  | 'New friends'
  | 'Still figuring it out';

export type DrinkingOption = 'Never' | 'Socially' | 'Regularly' | 'Sober';
export type SmokingOption =
  | 'Non-smoker'
  | 'Social smoker'
  | 'Smoker'
  | 'Trying to quit';
export type WorkoutOption = 'Every day' | 'Often' | 'Sometimes' | 'Never';
export type PetsOption =
  | 'Dog'
  | 'Cat'
  | 'Both'
  | 'Other pets'
  | 'Pet-free'
  | 'Want pets';
export type DietOption = 'Veg' | 'Non-veg' | 'Vegan' | 'Eggetarian' | 'Other';
export type PersonalityTypeOption = 'Introvert' | 'Extrovert' | 'Ambivert';

export interface AboutMeDetails {
  relationshipGoal: RelationshipGoalOption;
  drinking: DrinkingOption;
  smoking: SmokingOption;
  workout: WorkoutOption;
  pets: PetsOption;
  diet?: DietOption;
  personalityType?: PersonalityTypeOption;
  occupation: string;
  livesIn: string;
  languages: string[];
}

export type IdealFirstDateOption =
  | 'Coffee'
  | 'Walk'
  | 'Dinner'
  | 'Live music'
  | 'Games night'
  | 'Surprise me';
export type BestTimeOfDayOption =
  | 'Morning'
  | 'Afternoon'
  | 'Evening'
  | 'Late night';
export type BudgetVibeOption = 'Chill' | 'Nice' | 'Treat';
export type TravelDistanceOption =
  | 'Under 2 km'
  | '2-5 km'
  | '5-10 km'
  | 'Any distance';
export type WhoPaysOption =
  | "I'll pay"
  | 'Split it'
  | 'Take turns'
  | 'Open to talk';
export type MeetingPlaceOption =
  | 'Public place'
  | 'Casual spot'
  | 'Outdoors'
  | 'Open to ideas';
export type ReadyWithinOption =
  | '30 min'
  | '1 hour'
  | 'Tonight'
  | 'This week';

export interface DateVibesDetails {
  idealFirstDate: IdealFirstDateOption;
  bestTimeOfDay: BestTimeOfDayOption;
  budgetVibe: BudgetVibeOption;
  travelDistance: TravelDistanceOption;
  whoPays: WhoPaysOption;
  meetingPlace: MeetingPlaceOption;
  readyWithin: ReadyWithinOption;
  perfectFirstDate: string;
  goToDateSpot: string;
  winMeOver: string;
}

export type ChatTopicOption =
  | 'Movies'
  | 'Music'
  | 'Travel'
  | 'Startups'
  | 'Food'
  | 'Fitness'
  | 'Books'
  | 'Gaming'
  | 'Cricket'
  | 'Tech'
  | 'Art'
  | 'Memes';
export type ChatPreferenceOption =
  | 'Quick replies'
  | 'Deep talks'
  | 'Voice notes'
  | 'Video first';
export type ReplySpeedOption =
  | 'Instantly'
  | 'Within an hour'
  | 'Same day'
  | 'Whenever';
export type HumorOption = 'Dry' | 'Silly' | 'Sarcastic' | 'Wholesome';

export interface LetsChatAboutDetails {
  topics: ChatTopicOption[];
  chatPreference: ChatPreferenceOption;
  replySpeed: ReplySpeedOption;
  humor: HumorOption;
  askMeAbout: string;
  debateMeOn: string;
  talkForHoursAbout: string;
}

export interface UserPrompts {
  about_me: AboutMeDetails;
  date_vibes: DateVibesDetails;
  lets_chat_about: LetsChatAboutDetails;
}

export interface UserRecord {
  id: string;
  email?: string;
  emailVerified: boolean;
  passwordHash?: string;
  googleId?: string;
  phoneE164?: string;
  phoneVerified: boolean;
  displayName?: string;
  dateOfBirth?: Date;
  gender?: GenderOption;
  showGenderOnProfile?: boolean;
  interestedIn?: InterestedInOption;
  isProfileComplete: boolean;
  onboardingStep: OnboardingStep;
  isOnboardingComplete: boolean;
  onboardingCompletedAt?: Date;
  isPhotoVerified: boolean;
  photoVerifiedAt?: Date;
  permissions?: UserPermissions;
  geoLocation?: UserGeoLocation;
  pushToken?: string;
  discoveryFilters?: DiscoveryFilters;
  freeNowUntil?: Date;
  boostedUntil?: Date;
  isPremium?: boolean;
  premiumPlan?: PremiumPlan;
  premiumExpiresAt?: Date;
  isPaused?: boolean;
  deletedAt?: Date;
  settings?: UserSettings;
  media?: UserMediaItem[];
  prompts?: UserPrompts;
  profileCompletedAt?: Date;
  avatarUrl?: string;
  providers: AuthProvider[];
  isActive: boolean;
  lastLoginAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateUserInput {
  email?: string;
  emailVerified?: boolean;
  passwordHash?: string;
  googleId?: string;
  phoneE164?: string;
  phoneVerified?: boolean;
  displayName?: string;
  avatarUrl?: string;
  providers: AuthProvider[];
}

export type UpdateUserInput = Partial<CreateUserInput> & {
  lastLoginAt?: Date;
  dateOfBirth?: Date;
  gender?: GenderOption;
  showGenderOnProfile?: boolean;
  interestedIn?: InterestedInOption;
  isProfileComplete?: boolean;
  onboardingStep?: OnboardingStep;
  isOnboardingComplete?: boolean;
  onboardingCompletedAt?: Date;
  isPhotoVerified?: boolean;
  photoVerifiedAt?: Date;
  permissions?: UserPermissions;
  geoLocation?: UserGeoLocation;
  pushToken?: string;
  discoveryFilters?: DiscoveryFilters;
  freeNowUntil?: Date | null;
  boostedUntil?: Date | null;
  isPremium?: boolean;
  premiumPlan?: PremiumPlan;
  premiumExpiresAt?: Date;
  isPaused?: boolean;
  deletedAt?: Date;
  settings?: UserSettings;
  media?: UserMediaItem[];
  prompts?: UserPrompts;
  profileCompletedAt?: Date;
};

// In-memory store used only when MONGODB_URI is not configured in dev mock mode
const mockUsers = new Map<string, UserRecord>();

function mapDoc(doc: {
  _id: { toString(): string };
  email?: string | null;
  emailVerified: boolean;
  passwordHash?: string | null;
  googleId?: string | null;
  phoneE164?: string | null;
  phoneVerified: boolean;
  displayName?: string | null;
  dateOfBirth?: Date | null;
  gender?: string | null;
  showGenderOnProfile?: boolean | null;
  interestedIn?: string | null;
  isProfileComplete?: boolean | null;
  onboardingStep?: string | null;
  isOnboardingComplete?: boolean | null;
  onboardingCompletedAt?: Date | null;
  isPhotoVerified?: boolean | null;
  photoVerifiedAt?: Date | null;
  permissions?: {
    location?: boolean | null;
    notifications?: boolean | null;
    camera?: boolean | null;
  } | null;
  geoLocation?: {
    type?: string | null;
    coordinates?: number[] | null;
  } | null;
  discoveryFilters?: {
    maxDistanceKm?: number | null;
    minAge?: number | null;
    maxAge?: number | null;
    freeNowOnly?: boolean | null;
  } | null;
  freeNowUntil?: Date | null;
  boostedUntil?: Date | null;
  isPremium?: boolean | null;
  premiumPlan?: string | null;
  premiumExpiresAt?: Date | null;
  isPaused?: boolean | null;
  deletedAt?: Date | null;
  settings?: {
    notifications?: {
      matches?: boolean | null;
      invites?: boolean | null;
      messages?: boolean | null;
    } | null;
    privacy?: {
      hideAge?: boolean | null;
      hideDistance?: boolean | null;
      incognito?: boolean | null;
    } | null;
    verifiedOnly?: boolean | null;
    womenFirstOnly?: boolean | null;
  } | null;
  media?: Array<{
    slotIndex: number;
    publicId: string;
    url: string;
    type: string;
    mimeType: string;
    sizeBytes: number;
  }> | null;
  prompts?: {
    about_me: {
      relationshipGoal: string;
      drinking: string;
      smoking: string;
      workout: string;
      pets: string;
      diet?: string | null;
      personalityType?: string | null;
      occupation: string;
      livesIn: string;
      languages: string[];
    };
    date_vibes: {
      idealFirstDate: string;
      bestTimeOfDay: string;
      budgetVibe: string;
      travelDistance: string;
      whoPays: string;
      meetingPlace: string;
      readyWithin: string;
      perfectFirstDate: string;
      goToDateSpot: string;
      winMeOver: string;
    };
    lets_chat_about: {
      topics: string[];
      chatPreference: string;
      replySpeed: string;
      humor: string;
      askMeAbout: string;
      debateMeOn: string;
      talkForHoursAbout: string;
    };
  } | null;
  profileCompletedAt?: Date | null;
  avatarUrl?: string | null;
  providers: string[];
  isActive: boolean;
  lastLoginAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}): UserRecord {
  return {
    id: doc._id.toString(),
    ...(doc.email ? { email: doc.email } : {}),
    emailVerified: doc.emailVerified,
    ...(doc.passwordHash ? { passwordHash: doc.passwordHash } : {}),
    ...(doc.googleId ? { googleId: doc.googleId } : {}),
    ...(doc.phoneE164 ? { phoneE164: doc.phoneE164 } : {}),
    phoneVerified: doc.phoneVerified,
    ...(doc.displayName ? { displayName: doc.displayName } : {}),
    ...(doc.dateOfBirth ? { dateOfBirth: doc.dateOfBirth } : {}),
    ...(doc.gender ? { gender: doc.gender as GenderOption } : {}),
    ...(doc.showGenderOnProfile !== undefined && doc.showGenderOnProfile !== null
      ? { showGenderOnProfile: doc.showGenderOnProfile }
      : {}),
    ...(doc.interestedIn ? { interestedIn: doc.interestedIn as InterestedInOption } : {}),
    isProfileComplete: doc.isProfileComplete ?? false,
    onboardingStep: (doc.onboardingStep as OnboardingStep | undefined) ?? 'NONE',
    isOnboardingComplete: doc.isOnboardingComplete ?? false,
    ...(doc.onboardingCompletedAt
      ? { onboardingCompletedAt: doc.onboardingCompletedAt }
      : {}),
    isPhotoVerified: doc.isPhotoVerified ?? false,
    ...(doc.photoVerifiedAt ? { photoVerifiedAt: doc.photoVerifiedAt } : {}),
    ...(doc.permissions
      ? {
          permissions: {
            location: Boolean(doc.permissions.location),
            notifications: Boolean(doc.permissions.notifications),
            camera: Boolean(doc.permissions.camera),
          },
        }
      : {}),
    ...(doc.geoLocation &&
    Array.isArray(doc.geoLocation.coordinates) &&
    doc.geoLocation.coordinates.length === 2
      ? {
          geoLocation: {
            type: 'Point' as const,
            coordinates: [
              doc.geoLocation.coordinates[0]!,
              doc.geoLocation.coordinates[1]!,
            ],
          },
        }
      : {}),
    ...(doc.discoveryFilters
      ? {
          discoveryFilters: {
            maxDistanceKm: doc.discoveryFilters.maxDistanceKm ?? 10,
            minAge: doc.discoveryFilters.minAge ?? 18,
            maxAge: doc.discoveryFilters.maxAge ?? 45,
            freeNowOnly: Boolean(doc.discoveryFilters.freeNowOnly),
          },
        }
      : {}),
    ...(doc.freeNowUntil ? { freeNowUntil: doc.freeNowUntil } : {}),
    ...(doc.boostedUntil ? { boostedUntil: doc.boostedUntil } : {}),
    isPremium: doc.isPremium ?? false,
    ...(doc.premiumPlan ? { premiumPlan: doc.premiumPlan as PremiumPlan } : {}),
    ...(doc.premiumExpiresAt ? { premiumExpiresAt: doc.premiumExpiresAt } : {}),
    isPaused: doc.isPaused ?? false,
    ...(doc.deletedAt ? { deletedAt: doc.deletedAt } : {}),
    ...(doc.settings
      ? {
          settings: {
            notifications: {
              matches: doc.settings.notifications?.matches ?? true,
              invites: doc.settings.notifications?.invites ?? true,
              messages: doc.settings.notifications?.messages ?? true,
            },
            privacy: {
              hideAge: doc.settings.privacy?.hideAge ?? false,
              hideDistance: doc.settings.privacy?.hideDistance ?? false,
              incognito: doc.settings.privacy?.incognito ?? false,
            },
            verifiedOnly: doc.settings.verifiedOnly ?? false,
            womenFirstOnly: doc.settings.womenFirstOnly ?? false,
          },
        }
      : {}),
    ...(doc.media && doc.media.length > 0
      ? {
          media: doc.media.map((m) => ({
            slotIndex: m.slotIndex,
            publicId: m.publicId,
            url: m.url,
            type: m.type as MediaType,
            mimeType: m.mimeType,
            sizeBytes: m.sizeBytes,
          })),
        }
      : {}),
    ...(doc.prompts
      ? {
          prompts: {
            about_me: {
              relationshipGoal: doc.prompts.about_me
                .relationshipGoal as RelationshipGoalOption,
              drinking: doc.prompts.about_me.drinking as DrinkingOption,
              smoking: doc.prompts.about_me.smoking as SmokingOption,
              workout: doc.prompts.about_me.workout as WorkoutOption,
              pets: doc.prompts.about_me.pets as PetsOption,
              ...(doc.prompts.about_me.diet
                ? { diet: doc.prompts.about_me.diet as DietOption }
                : {}),
              ...(doc.prompts.about_me.personalityType
                ? {
                    personalityType: doc.prompts.about_me
                      .personalityType as PersonalityTypeOption,
                  }
                : {}),
              occupation: doc.prompts.about_me.occupation,
              livesIn: doc.prompts.about_me.livesIn,
              languages: [...doc.prompts.about_me.languages],
            },
            date_vibes: {
              idealFirstDate: doc.prompts.date_vibes
                .idealFirstDate as IdealFirstDateOption,
              bestTimeOfDay: doc.prompts.date_vibes
                .bestTimeOfDay as BestTimeOfDayOption,
              budgetVibe: doc.prompts.date_vibes.budgetVibe as BudgetVibeOption,
              travelDistance: doc.prompts.date_vibes
                .travelDistance as TravelDistanceOption,
              whoPays: doc.prompts.date_vibes.whoPays as WhoPaysOption,
              meetingPlace: doc.prompts.date_vibes
                .meetingPlace as MeetingPlaceOption,
              readyWithin: doc.prompts.date_vibes
                .readyWithin as ReadyWithinOption,
              perfectFirstDate: doc.prompts.date_vibes.perfectFirstDate,
              goToDateSpot: doc.prompts.date_vibes.goToDateSpot,
              winMeOver: doc.prompts.date_vibes.winMeOver,
            },
            lets_chat_about: {
              topics: [...doc.prompts.lets_chat_about.topics] as ChatTopicOption[],
              chatPreference: doc.prompts.lets_chat_about
                .chatPreference as ChatPreferenceOption,
              replySpeed: doc.prompts.lets_chat_about
                .replySpeed as ReplySpeedOption,
              humor: doc.prompts.lets_chat_about.humor as HumorOption,
              askMeAbout: doc.prompts.lets_chat_about.askMeAbout,
              debateMeOn: doc.prompts.lets_chat_about.debateMeOn,
              talkForHoursAbout: doc.prompts.lets_chat_about.talkForHoursAbout,
            },
          },
        }
      : {}),
    ...(doc.profileCompletedAt ? { profileCompletedAt: doc.profileCompletedAt } : {}),
    ...(doc.avatarUrl ? { avatarUrl: doc.avatarUrl } : {}),
    providers: doc.providers as AuthProvider[],
    isActive: doc.isActive,
    ...(doc.lastLoginAt ? { lastLoginAt: doc.lastLoginAt } : {}),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

const PUBLIC_PROJECTION =
  'email emailVerified googleId phoneE164 phoneVerified displayName dateOfBirth gender showGenderOnProfile interestedIn isProfileComplete onboardingStep isOnboardingComplete onboardingCompletedAt isPhotoVerified photoVerifiedAt permissions geoLocation discoveryFilters freeNowUntil boostedUntil isPremium premiumPlan premiumExpiresAt isPaused deletedAt settings media prompts profileCompletedAt avatarUrl providers isActive lastLoginAt createdAt updatedAt';

export const userRepository = {
  async findById(id: string): Promise<UserRecord | null> {
    if (!isDatabaseEnabled()) {
      return mockUsers.get(id) ?? null;
    }
    const doc = await UserModel.findById(id).select(PUBLIC_PROJECTION).lean();
    return doc ? mapDoc(doc) : null;
  },

  async findByEmailWithPassword(email: string): Promise<UserRecord | null> {
    const normalized = email.trim().toLowerCase();
    if (!isDatabaseEnabled()) {
      for (const user of mockUsers.values()) {
        if (user.email === normalized) return user;
      }
      return null;
    }
    const doc = await UserModel.findOne({ email: normalized })
      .select(`${PUBLIC_PROJECTION} +passwordHash`)
      .lean();
    return doc ? mapDoc(doc) : null;
  },

  async findByGoogleIdOrEmail(
    googleId: string,
    email?: string
  ): Promise<UserRecord | null> {
    const normalizedEmail = email?.trim().toLowerCase();
    if (!isDatabaseEnabled()) {
      for (const user of mockUsers.values()) {
        if (user.googleId === googleId) return user;
      }
      if (normalizedEmail) {
        for (const user of mockUsers.values()) {
          if (user.email === normalizedEmail) return user;
        }
      }
      return null;
    }

    const filter = normalizedEmail
      ? { $or: [{ googleId }, { email: normalizedEmail }] }
      : { googleId };
    const doc = await UserModel.findOne(filter).select(PUBLIC_PROJECTION).lean();
    return doc ? mapDoc(doc) : null;
  },

  async findByPhone(phoneE164: string): Promise<UserRecord | null> {
    if (!isDatabaseEnabled()) {
      for (const user of mockUsers.values()) {
        if (user.phoneE164 === phoneE164) return user;
      }
      return null;
    }
    const doc = await UserModel.findOne({ phoneE164 })
      .select(PUBLIC_PROJECTION)
      .lean();
    return doc ? mapDoc(doc) : null;
  },

  async create(input: CreateUserInput): Promise<UserRecord> {
    if (!isDatabaseEnabled()) {
      const now = new Date();
      const record: UserRecord = {
        id: randomUUID(),
        ...(input.email ? { email: input.email.trim().toLowerCase() } : {}),
        emailVerified: input.emailVerified ?? false,
        ...(input.passwordHash ? { passwordHash: input.passwordHash } : {}),
        ...(input.googleId ? { googleId: input.googleId } : {}),
        ...(input.phoneE164 ? { phoneE164: input.phoneE164 } : {}),
        phoneVerified: input.phoneVerified ?? false,
        ...(input.displayName ? { displayName: input.displayName } : {}),
        ...(input.avatarUrl ? { avatarUrl: input.avatarUrl } : {}),
        isProfileComplete: false,
        onboardingStep: 'NONE',
        isOnboardingComplete: false,
        isPhotoVerified: false,
        isPremium: false,
        isPaused: false,
        providers: [...new Set(input.providers)],
        isActive: true,
        lastLoginAt: now,
        createdAt: now,
        updatedAt: now,
      };
      mockUsers.set(record.id, record);
      return record;
    }

    const created = await UserModel.create({
      ...input,
      ...(input.email ? { email: input.email.trim().toLowerCase() } : {}),
      providers: [...new Set(input.providers)],
      lastLoginAt: new Date(),
    });
    return mapDoc(created);
  },

  async updateById(id: string, input: UpdateUserInput): Promise<UserRecord | null> {
    if (!isDatabaseEnabled()) {
      const existing = mockUsers.get(id);
      if (!existing) return null;
      const {
        freeNowUntil: nextFreeNow,
        boostedUntil: nextBoosted,
        ...restInput
      } = input;
      const updated: UserRecord = {
        ...existing,
        ...restInput,
        providers: input.providers
          ? [...new Set(input.providers)]
          : existing.providers,
        updatedAt: new Date(),
      };
      if (nextFreeNow === null) {
        delete updated.freeNowUntil;
      } else if (nextFreeNow !== undefined) {
        updated.freeNowUntil = nextFreeNow;
      }
      if (nextBoosted === null) {
        delete updated.boostedUntil;
      } else if (nextBoosted !== undefined) {
        updated.boostedUntil = nextBoosted;
      }
      mockUsers.set(id, updated);
      return updated;
    }

    const unsetFields: Record<string, 1> = {};
    const setFields: Record<string, unknown> = { ...input };
    if (input.freeNowUntil === null) {
      delete setFields.freeNowUntil;
      unsetFields.freeNowUntil = 1;
    }
    if (input.boostedUntil === null) {
      delete setFields.boostedUntil;
      unsetFields.boostedUntil = 1;
    }
    if (input.providers) {
      setFields.providers = [...new Set(input.providers)];
    }

    const doc = await UserModel.findByIdAndUpdate(
      id,
      {
        $set: setFields,
        ...(Object.keys(unsetFields).length > 0 ? { $unset: unsetFields } : {}),
      },
      { new: true }
    )
      .select(PUBLIC_PROJECTION)
      .lean();

    return doc ? mapDoc(doc) : null;
  },

  async findByIds(ids: string[]): Promise<UserRecord[]> {
    const unique = [...new Set(ids)];
    if (unique.length === 0) return [];
    if (!isDatabaseEnabled()) {
      return unique
        .map((id) => mockUsers.get(id))
        .filter((u): u is UserRecord => Boolean(u));
    }
    const docs = await UserModel.find({ _id: { $in: unique } })
      .select(PUBLIC_PROJECTION)
      .lean();
    return docs.map(mapDoc);
  },

  async findDiscoverCandidates(excludeIds: string[]): Promise<UserRecord[]> {
    const excluded = new Set(excludeIds);
    if (!isDatabaseEnabled()) {
      return [...mockUsers.values()].filter(
        (u) =>
          !excluded.has(u.id) &&
          u.isActive &&
          !u.isPaused &&
          !u.deletedAt &&
          u.isProfileComplete &&
          (u.media?.length ?? 0) === 4
      );
    }

    const docs = await UserModel.find({
      _id: { $nin: excludeIds },
      isActive: true,
      isPaused: { $ne: true },
      deletedAt: { $exists: false },
      isProfileComplete: true,
      'media.3': { $exists: true },
    })
      .select(PUBLIC_PROJECTION)
      .limit(200)
      .lean();

    return docs.map(mapDoc);
  },

  async softDeleteById(id: string): Promise<boolean> {
    if (!isDatabaseEnabled()) {
      const existing = mockUsers.get(id);
      if (!existing) return false;
      const next: UserRecord = {
        ...existing,
        isActive: false,
        isPaused: true,
        deletedAt: new Date(),
        media: [],
        updatedAt: new Date(),
      };
      delete next.pushToken;
      delete next.freeNowUntil;
      delete next.boostedUntil;
      mockUsers.set(id, next);
      return true;
    }

    const res = await UserModel.findByIdAndUpdate(id, {
      $set: {
        isActive: false,
        isPaused: true,
        deletedAt: new Date(),
        media: [],
      },
      $unset: { pushToken: 1, freeNowUntil: 1, boostedUntil: 1 },
    });
    return Boolean(res);
  },
};
