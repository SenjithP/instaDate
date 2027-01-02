import { randomUUID } from 'node:crypto';
import { isValidObjectId } from 'mongoose';
import { isDatabaseEnabled } from '../../config/database.js';
import type {
  AvailabilityWindowOption,
  R1IntentionOption,
  RelationshipStructureOption,
} from './intentAvailability.js';
import { UserModel } from './user.model.js';

export type AuthProvider = 'email' | 'google' | 'apple' | 'whatsapp' | 'phone';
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
  intentions?: R1IntentionOption[];
}

export type PremiumPlan = '1m' | '3m' | '6m';

export interface QuietHoursSettings {
  enabled: boolean;
  startHour: number;
  startMinute: number;
  endHour: number;
  endMinute: number;
  timezone: string;
}

export interface AccessibilitySettings {
  reducedMotion: boolean;
  textSize: 'small' | 'medium' | 'large';
  highContrast: boolean;
  hapticsEnabled: boolean;
}

export interface AccountDeletionRecord {
  status: 'ACTIVE' | 'PENDING_DELETION' | 'PURGED';
  requestedAt?: Date;
  purgeAfterAt?: Date;
  exitReason?: string;
  pendingMediaCleanup?: string[];
  pendingCleanupTasks?: string[];
}

export interface UserSettings {
  notifications: {
    matches: boolean;
    invites: boolean;
    messages: boolean;
    promotions?: boolean;
    mutedMatchIds: string[];
    quietHours?: QuietHoursSettings;
  };
  privacy: {
    hideAge: boolean;
    hideDistance: boolean;
    incognito: boolean;
    invisibleMode?: boolean;
    visibility: 'public' | 'contacts-only' | 'hidden';
    showLastActive: boolean;
  };
  accessibility?: AccessibilitySettings;
  verifiedOnly?: boolean;
  womenFirstOnly?: boolean;
}
export type MediaType = 'image' | 'video';

export function encodeMediaCleanupEntry(publicId: string, type: MediaType = 'image'): string {
  return type === 'video' ? `video:${publicId}` : publicId;
}

export function decodeMediaCleanupEntry(entry: string): {
  publicId: string;
  resourceType: MediaType;
} {
  if (entry.startsWith('video:')) {
    return { publicId: entry.slice('video:'.length), resourceType: 'video' };
  }
  if (entry.startsWith('image:')) {
    return { publicId: entry.slice('image:'.length), resourceType: 'image' };
  }
  return { publicId: entry, resourceType: 'image' };
}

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
  relationshipGoal?: RelationshipGoalOption;
  drinking?: DrinkingOption;
  smoking?: SmokingOption;
  workout?: WorkoutOption;
  pets?: PetsOption;
  diet?: DietOption;
  personalityType?: PersonalityTypeOption;
  occupation?: string;
  livesIn?: string;
  languages?: string[];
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
  idealFirstDate?: IdealFirstDateOption;
  bestTimeOfDay?: BestTimeOfDayOption;
  budgetVibe?: BudgetVibeOption;
  travelDistance?: TravelDistanceOption;
  whoPays?: WhoPaysOption;
  meetingPlace?: MeetingPlaceOption;
  readyWithin?: ReadyWithinOption;
  perfectFirstDate?: string;
  goToDateSpot?: string;
  winMeOver?: string;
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
  topics?: ChatTopicOption[];
  chatPreference?: ChatPreferenceOption;
  replySpeed?: ReplySpeedOption;
  humor?: HumorOption;
  askMeAbout?: string;
  debateMeOn?: string;
  talkForHoursAbout?: string;
}

export interface UserPrompts {
  about_me?: AboutMeDetails;
  date_vibes?: DateVibesDetails;
  lets_chat_about?: LetsChatAboutDetails;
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
  verifiedPrimaryPhotoId?: string;
  isAgeVerified?: boolean;
  ageVerifiedAt?: Date;
  communityRulesAcceptedAt?: Date;
  communityRulesVersion?: string;
  isUnderageBlocked?: boolean;
  legacyEmergencyContactMigratedAt?: Date;
  permissions?: UserPermissions;
  geoLocation?: UserGeoLocation;
  geoLocationUpdatedAt?: Date;
  pushToken?: string;
  discoveryFilters?: DiscoveryFilters;
  freeNowUntil?: Date;
  boostedUntil?: Date;
  isPremium?: boolean;
  premiumPlan?: PremiumPlan;
  premiumExpiresAt?: Date;
  isPaused?: boolean;
  deletedAt?: Date;
  accountDeletion?: AccountDeletionRecord;
  settings?: UserSettings;
  media?: UserMediaItem[];
  prompts?: UserPrompts;
  intentions?: R1IntentionOption[];
  relationshipStructure?: RelationshipStructureOption;
  reciprocalPreferences?: RelationshipStructureOption[];
  availabilityWindow?: AvailabilityWindowOption;
  profileCompletedAt?: Date;
  avatarUrl?: string;
  providers: AuthProvider[];
  isActive: boolean;
  lastLoginAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateUserInput {
  appleId?: string;
  email?: string;
  emailVerified?: boolean;
  passwordHash?: string;
  credentialsRevokedAt?: Date;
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
  verifiedPrimaryPhotoId?: string | null;
  isAgeVerified?: boolean;
  ageVerifiedAt?: Date;
  communityRulesAcceptedAt?: Date;
  communityRulesVersion?: string;
  isUnderageBlocked?: boolean;
  legacyEmergencyContactMigratedAt?: Date;
  permissions?: UserPermissions;
  geoLocation?: UserGeoLocation;
  geoLocationUpdatedAt?: Date;
  pushToken?: string;
  discoveryFilters?: DiscoveryFilters;
  freeNowUntil?: Date | null;
  boostedUntil?: Date | null;
  isPremium?: boolean;
  premiumPlan?: PremiumPlan;
  premiumExpiresAt?: Date;
  isPaused?: boolean;
  deletedAt?: Date;
  accountDeletion?: AccountDeletionRecord;
  settings?: UserSettings;
  media?: UserMediaItem[];
  prompts?: UserPrompts;
  intentions?: R1IntentionOption[];
  relationshipStructure?: RelationshipStructureOption | null;
  reciprocalPreferences?: RelationshipStructureOption[];
  availabilityWindow?: AvailabilityWindowOption;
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
  verifiedPrimaryPhotoId?: string | null;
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
    intentions?: string[] | null;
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
      invisibleMode?: boolean | null;
      visibility?: string | null;
      showLastActive?: boolean | null;
    } | null;
    accessibility?: {
      reducedMotion?: boolean | null;
      textSize?: string | null;
      highContrast?: boolean | null;
      hapticsEnabled?: boolean | null;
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
    about_me?: {
      relationshipGoal?: string | null;
      drinking?: string | null;
      smoking?: string | null;
      workout?: string | null;
      pets?: string | null;
      diet?: string | null;
      personalityType?: string | null;
      occupation?: string | null;
      livesIn?: string | null;
      languages?: string[] | null;
    } | null;
    date_vibes?: {
      idealFirstDate?: string | null;
      bestTimeOfDay?: string | null;
      budgetVibe?: string | null;
      travelDistance?: string | null;
      whoPays?: string | null;
      meetingPlace?: string | null;
      readyWithin?: string | null;
      perfectFirstDate?: string | null;
      goToDateSpot?: string | null;
      winMeOver?: string | null;
    } | null;
    lets_chat_about?: {
      topics?: string[] | null;
      chatPreference?: string | null;
      replySpeed?: string | null;
      humor?: string | null;
      askMeAbout?: string | null;
      debateMeOn?: string | null;
      talkForHoursAbout?: string | null;
    } | null;
  } | null;
  intentions?: string[] | null;
  relationshipStructure?: string | null;
  reciprocalPreferences?: string[] | null;
  availabilityWindow?: string | null;
  profileCompletedAt?: Date | null;
  avatarUrl?: string | null;
  providers: string[];
  isActive: boolean;
  lastLoginAt?: Date | null;
  legacyEmergencyContactMigratedAt?: Date | null;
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
    ...(doc.legacyEmergencyContactMigratedAt
      ? { legacyEmergencyContactMigratedAt: doc.legacyEmergencyContactMigratedAt }
      : {}),
    isProfileComplete: doc.isProfileComplete ?? false,
    onboardingStep: (doc.onboardingStep as OnboardingStep | undefined) ?? 'NONE',
    isOnboardingComplete: doc.isOnboardingComplete ?? false,
    ...(doc.onboardingCompletedAt
      ? { onboardingCompletedAt: doc.onboardingCompletedAt }
      : {}),
    isPhotoVerified: doc.isPhotoVerified ?? false,
    ...(doc.photoVerifiedAt ? { photoVerifiedAt: doc.photoVerifiedAt } : {}),
    ...(doc.verifiedPrimaryPhotoId
      ? { verifiedPrimaryPhotoId: doc.verifiedPrimaryPhotoId }
      : {}),
    isAgeVerified: (doc as any).isAgeVerified ?? false,
    ...((doc as any).ageVerifiedAt ? { ageVerifiedAt: (doc as any).ageVerifiedAt } : {}),
    ...((doc as any).communityRulesAcceptedAt
      ? { communityRulesAcceptedAt: (doc as any).communityRulesAcceptedAt }
      : {}),
    ...((doc as any).communityRulesVersion
      ? { communityRulesVersion: (doc as any).communityRulesVersion }
      : {}),
    isUnderageBlocked: (doc as any).isUnderageBlocked ?? false,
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
    ...((doc as any).geoLocationUpdatedAt
      ? { geoLocationUpdatedAt: (doc as any).geoLocationUpdatedAt }
      : {}),
    ...(doc.discoveryFilters
      ? {
          discoveryFilters: {
            maxDistanceKm: doc.discoveryFilters.maxDistanceKm ?? 3,
            minAge: doc.discoveryFilters.minAge ?? 18,
            maxAge: doc.discoveryFilters.maxAge ?? 45,
            freeNowOnly: Boolean(doc.discoveryFilters.freeNowOnly),
            ...(doc.discoveryFilters.intentions &&
            doc.discoveryFilters.intentions.length > 0
              ? {
                  intentions: doc.discoveryFilters.intentions as R1IntentionOption[],
                }
              : {}),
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
              matches: (doc.settings.notifications as any)?.matches === true,
              invites: (doc.settings.notifications as any)?.invites === true,
              messages: (doc.settings.notifications as any)?.messages === true,
              promotions: (doc.settings.notifications as any)?.promotions ?? false,
              mutedMatchIds: (doc.settings.notifications as any)?.mutedMatchIds ?? [],
              ...((doc.settings.notifications as any)?.quietHours
                ? { quietHours: (doc.settings.notifications as any).quietHours }
                : {}),
            },
            privacy: {
              hideAge: doc.settings.privacy?.hideAge ?? false,
              hideDistance: doc.settings.privacy?.hideDistance ?? false,
              incognito: doc.settings.privacy?.incognito ?? false,
              invisibleMode:
                doc.settings.privacy?.invisibleMode ??
                doc.settings.privacy?.incognito ??
                false,
              visibility:
                (doc.settings.privacy?.visibility as
                  | 'public'
                  | 'contacts-only'
                  | 'hidden'
                  | undefined) ?? 'public',
              showLastActive: doc.settings.privacy?.showLastActive ?? false,
            },
            ...(doc.settings.accessibility
              ? {
                  accessibility: {
                    reducedMotion: doc.settings.accessibility.reducedMotion ?? false,
                    textSize:
                      (doc.settings.accessibility.textSize as
                        | 'small'
                        | 'medium'
                        | 'large'
                        | undefined) ?? 'medium',
                    highContrast: doc.settings.accessibility.highContrast ?? false,
                    hapticsEnabled: doc.settings.accessibility.hapticsEnabled ?? true,
                  },
                }
              : {}),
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
            ...(doc.prompts.about_me
              ? {
                  about_me: {
                    ...(doc.prompts.about_me.relationshipGoal
                      ? {
                          relationshipGoal: doc.prompts.about_me
                            .relationshipGoal as RelationshipGoalOption,
                        }
                      : {}),
                    ...(doc.prompts.about_me.drinking
                      ? { drinking: doc.prompts.about_me.drinking as DrinkingOption }
                      : {}),
                    ...(doc.prompts.about_me.smoking
                      ? { smoking: doc.prompts.about_me.smoking as SmokingOption }
                      : {}),
                    ...(doc.prompts.about_me.workout
                      ? { workout: doc.prompts.about_me.workout as WorkoutOption }
                      : {}),
                    ...(doc.prompts.about_me.pets
                      ? { pets: doc.prompts.about_me.pets as PetsOption }
                      : {}),
                    ...(doc.prompts.about_me.diet
                      ? { diet: doc.prompts.about_me.diet as DietOption }
                      : {}),
                    ...(doc.prompts.about_me.personalityType
                      ? {
                          personalityType: doc.prompts.about_me
                            .personalityType as PersonalityTypeOption,
                        }
                      : {}),
                    ...(doc.prompts.about_me.occupation
                      ? { occupation: doc.prompts.about_me.occupation }
                      : {}),
                    ...(doc.prompts.about_me.livesIn
                      ? { livesIn: doc.prompts.about_me.livesIn }
                      : {}),
                    ...(Array.isArray(doc.prompts.about_me.languages)
                      ? { languages: [...doc.prompts.about_me.languages] }
                      : {}),
                  },
                }
              : {}),
            ...(doc.prompts.date_vibes
              ? {
                  date_vibes: {
                    ...(doc.prompts.date_vibes.idealFirstDate
                      ? {
                          idealFirstDate: doc.prompts.date_vibes
                            .idealFirstDate as IdealFirstDateOption,
                        }
                      : {}),
                    ...(doc.prompts.date_vibes.bestTimeOfDay
                      ? {
                          bestTimeOfDay: doc.prompts.date_vibes
                            .bestTimeOfDay as BestTimeOfDayOption,
                        }
                      : {}),
                    ...(doc.prompts.date_vibes.budgetVibe
                      ? {
                          budgetVibe: doc.prompts.date_vibes
                            .budgetVibe as BudgetVibeOption,
                        }
                      : {}),
                    ...(doc.prompts.date_vibes.travelDistance
                      ? {
                          travelDistance: doc.prompts.date_vibes
                            .travelDistance as TravelDistanceOption,
                        }
                      : {}),
                    ...(doc.prompts.date_vibes.whoPays
                      ? { whoPays: doc.prompts.date_vibes.whoPays as WhoPaysOption }
                      : {}),
                    ...(doc.prompts.date_vibes.meetingPlace
                      ? {
                          meetingPlace: doc.prompts.date_vibes
                            .meetingPlace as MeetingPlaceOption,
                        }
                      : {}),
                    ...(doc.prompts.date_vibes.readyWithin
                      ? {
                          readyWithin: doc.prompts.date_vibes
                            .readyWithin as ReadyWithinOption,
                        }
                      : {}),
                    ...(doc.prompts.date_vibes.perfectFirstDate
                      ? { perfectFirstDate: doc.prompts.date_vibes.perfectFirstDate }
                      : {}),
                    ...(doc.prompts.date_vibes.goToDateSpot
                      ? { goToDateSpot: doc.prompts.date_vibes.goToDateSpot }
                      : {}),
                    ...(doc.prompts.date_vibes.winMeOver
                      ? { winMeOver: doc.prompts.date_vibes.winMeOver }
                      : {}),
                  },
                }
              : {}),
            ...(doc.prompts.lets_chat_about
              ? {
                  lets_chat_about: {
                    ...(Array.isArray(doc.prompts.lets_chat_about.topics)
                      ? {
                          topics: [
                            ...doc.prompts.lets_chat_about.topics,
                          ] as ChatTopicOption[],
                        }
                      : {}),
                    ...(doc.prompts.lets_chat_about.chatPreference
                      ? {
                          chatPreference: doc.prompts.lets_chat_about
                            .chatPreference as ChatPreferenceOption,
                        }
                      : {}),
                    ...(doc.prompts.lets_chat_about.replySpeed
                      ? {
                          replySpeed: doc.prompts.lets_chat_about
                            .replySpeed as ReplySpeedOption,
                        }
                      : {}),
                    ...(doc.prompts.lets_chat_about.humor
                      ? {
                          humor: doc.prompts.lets_chat_about.humor as HumorOption,
                        }
                      : {}),
                    ...(doc.prompts.lets_chat_about.askMeAbout
                      ? { askMeAbout: doc.prompts.lets_chat_about.askMeAbout }
                      : {}),
                    ...(doc.prompts.lets_chat_about.debateMeOn
                      ? { debateMeOn: doc.prompts.lets_chat_about.debateMeOn }
                      : {}),
                    ...(doc.prompts.lets_chat_about.talkForHoursAbout
                      ? {
                          talkForHoursAbout:
                            doc.prompts.lets_chat_about.talkForHoursAbout,
                        }
                      : {}),
                  },
                }
              : {}),
          },
        }
      : {}),
    ...(Array.isArray(doc.intentions)
      ? { intentions: doc.intentions as R1IntentionOption[] }
      : {}),
    ...(doc.relationshipStructure
      ? {
          relationshipStructure:
            doc.relationshipStructure as RelationshipStructureOption,
        }
      : {}),
    ...(Array.isArray(doc.reciprocalPreferences)
      ? {
          reciprocalPreferences:
            doc.reciprocalPreferences as RelationshipStructureOption[],
        }
      : {}),
    ...(doc.availabilityWindow
      ? {
          availabilityWindow:
            doc.availabilityWindow as AvailabilityWindowOption,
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
  'email emailVerified googleId phoneE164 phoneVerified displayName dateOfBirth gender showGenderOnProfile interestedIn isProfileComplete onboardingStep isOnboardingComplete onboardingCompletedAt isPhotoVerified photoVerifiedAt verifiedPrimaryPhotoId isAgeVerified ageVerifiedAt communityRulesAcceptedAt communityRulesVersion isUnderageBlocked permissions geoLocation geoLocationUpdatedAt discoveryFilters freeNowUntil boostedUntil isPremium premiumPlan premiumExpiresAt isPaused deletedAt settings media prompts intentions relationshipStructure reciprocalPreferences availabilityWindow profileCompletedAt avatarUrl providers isActive lastLoginAt createdAt updatedAt';

export const userRepository = {
  async findById(id: string): Promise<UserRecord | null> {
    if (!isDatabaseEnabled()) {
      return mockUsers.get(id) ?? null;
    }
    const doc = await UserModel.findById(id).select(PUBLIC_PROJECTION).lean();
    return doc ? mapDoc(doc) : null;
  },

  async findByIdWithSecrets(id: string): Promise<UserRecord | null> {
    if (!isDatabaseEnabled()) {
      return mockUsers.get(id) ?? null;
    }
    const doc = await UserModel.findById(id)
      .select(`${PUBLIC_PROJECTION} +passwordHash`)
      .lean();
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

  async findByEmail(email: string): Promise<UserRecord | null> {
    const normalized = email.trim().toLowerCase();
    if (!isDatabaseEnabled()) {
      for (const user of mockUsers.values()) {
        if (user.email === normalized) return user;
      }
      return null;
    }
    const doc = await UserModel.findOne({ email: normalized })
      .select(PUBLIC_PROJECTION)
      .lean();
    return doc ? mapDoc(doc) : null;
  },

  async findByAppleId(appleId: string): Promise<UserRecord | null> {
    if (!isDatabaseEnabled()) return null;
    const doc = await UserModel.findOne({ appleId }).select(PUBLIC_PROJECTION).lean();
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

  async getPushNotificationTarget(
    id: string
  ): Promise<{
    notificationsEnabled: boolean;
    pushToken?: string;
    isActive: boolean;
    deletedAt?: Date;
    settings?: UserSettings;
  } | null> {
    if (!isDatabaseEnabled()) {
      const user = mockUsers.get(id);
      if (!user) return null;
      return {
        notificationsEnabled: Boolean(user.permissions?.notifications),
        ...(user.pushToken ? { pushToken: user.pushToken } : {}),
        isActive: user.isActive,
        ...(user.deletedAt ? { deletedAt: user.deletedAt } : {}),
        ...(user.settings ? { settings: user.settings } : {}),
      };
    }
    if (!isValidObjectId(id)) return null;
    const doc = await UserModel.findById(id)
      .select('permissions pushToken isActive deletedAt settings')
      .lean();
    if (!doc) return null;
    const raw = doc as any;
    return {
      notificationsEnabled: Boolean(raw.permissions?.notifications),
      ...(raw.pushToken ? { pushToken: String(raw.pushToken) } : {}),
      isActive: raw.isActive ?? false,
      ...(raw.deletedAt ? { deletedAt: new Date(raw.deletedAt) } : {}),
      ...(raw.settings ? { settings: raw.settings as UserSettings } : {}),
    };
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
        verifiedPrimaryPhotoId: nextVerifiedPrimaryPhotoId,
        relationshipStructure: nextRelationshipStructure,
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
      if (nextRelationshipStructure === null) {
        delete updated.relationshipStructure;
      } else if (nextRelationshipStructure !== undefined) {
        updated.relationshipStructure = nextRelationshipStructure;
      }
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
      if (nextVerifiedPrimaryPhotoId === null) {
        delete updated.verifiedPrimaryPhotoId;
      } else if (nextVerifiedPrimaryPhotoId !== undefined) {
        updated.verifiedPrimaryPhotoId = nextVerifiedPrimaryPhotoId;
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
    if (input.verifiedPrimaryPhotoId === null) {
      delete setFields.verifiedPrimaryPhotoId;
      unsetFields.verifiedPrimaryPhotoId = 1;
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

  async updateSettingsAtomic(
    id: string,
    atomicSet: Record<string, unknown>,
    fallbackSettings: UserSettings,
    isPaused?: boolean
  ): Promise<UserRecord | null> {
    if (!isDatabaseEnabled()) {
      const existing = mockUsers.get(id);
      if (!existing) return null;
      const updated: UserRecord = {
        ...existing,
        settings: fallbackSettings,
        ...(isPaused !== undefined ? { isPaused } : {}),
        updatedAt: new Date(),
      };
      mockUsers.set(id, updated);
      return updated;
    }

    if (Object.keys(atomicSet).length === 0) {
      return this.findById(id);
    }

    const doc = await UserModel.findByIdAndUpdate(
      id,
      { $set: atomicSet },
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
          (u.media?.length ?? 0) >= 1
      );
    }

    const docs = await UserModel.find({
      _id: { $nin: excludeIds },
      isActive: true,
      isPaused: { $ne: true },
      deletedAt: { $exists: false },
      isProfileComplete: true,
      'media.0': { $exists: true },
    })
      .select(PUBLIC_PROJECTION)
      .limit(200)
      .lean();

    return docs.map(mapDoc);
  },

  async softDeleteById(
    id: string,
    options?: {
      exitReason?: string;
      purgeAfterAt?: Date;
      pendingMediaCleanup?: string[];
      pendingCleanupTasks?: string[];
    }
  ): Promise<boolean> {
    const now = new Date();
    const accountDeletion: AccountDeletionRecord = {
      status: 'PENDING_DELETION',
      requestedAt: now,
      purgeAfterAt:
        options?.purgeAfterAt ??
        new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
      ...(options?.exitReason ? { exitReason: options.exitReason } : {}),
      ...(options?.pendingMediaCleanup
        ? { pendingMediaCleanup: options.pendingMediaCleanup }
        : { pendingMediaCleanup: [] }),
      ...(options?.pendingCleanupTasks
        ? { pendingCleanupTasks: options.pendingCleanupTasks }
        : { pendingCleanupTasks: [] }),
    };

    if (!isDatabaseEnabled()) {
      const existing = mockUsers.get(id);
      if (!existing) return false;
      const next: UserRecord = {
        ...existing,
        isActive: false,
        isPaused: true,
        deletedAt: now,
        accountDeletion,
        media: [],
        updatedAt: now,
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
        deletedAt: now,
        accountDeletion,
        media: [],
      },
      $unset: { pushToken: 1, freeNowUntil: 1, boostedUntil: 1 },
    });
    return Boolean(res);
  },

  async updatePendingMediaCleanup(
    id: string,
    pendingMediaCleanup: string[]
  ): Promise<void> {
    if (!isDatabaseEnabled()) {
      const existing = mockUsers.get(id);
      if (!existing || !existing.accountDeletion) return;
      mockUsers.set(id, {
        ...existing,
        accountDeletion: {
          ...existing.accountDeletion,
          pendingMediaCleanup,
        },
      });
      return;
    }
    await UserModel.updateOne(
      { _id: id },
      { $set: { 'accountDeletion.pendingMediaCleanup': pendingMediaCleanup } }
    );
  },

  async removePendingMediaCleanup(id: string, entries: string[]): Promise<void> {
    if (entries.length === 0) return;
    if (!isDatabaseEnabled()) {
      const existing = mockUsers.get(id);
      if (!existing || !existing.accountDeletion) return;
      const removeSet = new Set(entries);
      mockUsers.set(id, {
        ...existing,
        accountDeletion: {
          ...existing.accountDeletion,
          pendingMediaCleanup: (
            existing.accountDeletion.pendingMediaCleanup ?? []
          ).filter((e) => !removeSet.has(e)),
        },
      });
      return;
    }
    await UserModel.updateOne(
      { _id: id },
      { $pull: { 'accountDeletion.pendingMediaCleanup': { $in: entries } } }
    );
  },

  async purgeExpiredDeletedAccount(id: string): Promise<boolean> {
    if (!isDatabaseEnabled()) {
      const existing = mockUsers.get(id);
      if (!existing) return false;
      const next: UserRecord = {
        ...existing,
        displayName: 'Deleted User',
        media: [],
        providers: [],
        isActive: false,
        isPaused: true,
        accountDeletion: {
          ...(existing.accountDeletion ?? { status: 'PURGED' }),
          status: 'PURGED',
          pendingMediaCleanup: [],
        },
        updatedAt: new Date(),
      };
      delete next.email;
      delete next.phoneE164;
      delete next.googleId;
      delete next.passwordHash;
      delete next.dateOfBirth;
      delete next.gender;
      delete next.prompts;
      delete next.geoLocation;
      delete next.pushToken;
      delete next.settings;
      for (const key of ['interestedIn', 'intentions', 'relationshipStructure', 'reciprocalPreferences',
        'availabilityWindow', 'discoveryFilters', 'avatarUrl', 'verifiedPrimaryPhotoId',
        'permissions', 'geoLocationUpdatedAt', 'lastLoginAt']) {
        Reflect.deleteProperty(next, key);
      }
      if (next.accountDeletion) delete next.accountDeletion.exitReason;
      mockUsers.set(id, next);
      return true;
    }

    const res = await UserModel.updateOne(
      { _id: id, 'accountDeletion.status': { $in: ['PENDING_DELETION', 'PURGED'] },
        'accountDeletion.personalDataClearedAt': { $exists: false } },
      {
        $set: {
          displayName: 'Deleted User',
          media: [],
          providers: [],
          isActive: false,
          isPaused: true,
          'accountDeletion.status': 'PURGED',
          'accountDeletion.personalDataClearedAt': new Date(),
          'accountDeletion.pendingMediaCleanup': [],
        },
        $unset: {
          email: 1,
          phoneE164: 1,
          googleId: 1,
          appleId: 1,
          passwordHash: 1,
          dateOfBirth: 1,
          gender: 1,
          prompts: 1,
          geoLocation: 1,
          pushToken: 1,
          settings: 1,
          exitReason: 1,
          'accountDeletion.exitReason': 1,
          interestedIn: 1,
          intentions: 1,
          relationshipStructure: 1,
          reciprocalPreferences: 1,
          availabilityWindow: 1,
          discoveryFilters: 1,
          avatarUrl: 1,
          verifiedPrimaryPhotoId: 1,
          permissions: 1,
          geoLocationUpdatedAt: 1,
          lastLoginAt: 1,
        },
      }
    );
    return res.modifiedCount > 0;
  },
};
