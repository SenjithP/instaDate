import { z } from 'zod';

export type MediaType = 'image' | 'video';

export const IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export const VIDEO_MIME_TYPES = [
  'video/mp4',
  'video/quicktime',
  'video/webm',
] as const;

export const ALLOWED_MEDIA_MIME_TYPES = [
  ...IMAGE_MIME_TYPES,
  ...VIDEO_MIME_TYPES,
] as const;

export const MAX_IMAGE_SIZE_BYTES = 10 * 1024 * 1024;
export const MAX_VIDEO_SIZE_BYTES = 50 * 1024 * 1024;
export const PROMPT_MIN_LENGTH = 10;
export const PROMPT_MAX_LENGTH = 250;

export type PromptKey = 'about_me' | 'date_vibes' | 'lets_chat_about';

export const RELATIONSHIP_GOAL_OPTIONS = [
  'Long-term partner',
  'Long-term, open to short',
  'Short-term, open to long',
  'Short-term fun',
  'New friends',
  'Still figuring it out',
] as const;
export type RelationshipGoalOption = (typeof RELATIONSHIP_GOAL_OPTIONS)[number];

export const DRINKING_OPTIONS = [
  'Never',
  'Socially',
  'Regularly',
  'Sober',
] as const;
export type DrinkingOption = (typeof DRINKING_OPTIONS)[number];

export const SMOKING_OPTIONS = [
  'Non-smoker',
  'Social smoker',
  'Smoker',
  'Trying to quit',
] as const;
export type SmokingOption = (typeof SMOKING_OPTIONS)[number];

export const WORKOUT_OPTIONS = [
  'Every day',
  'Often',
  'Sometimes',
  'Never',
] as const;
export type WorkoutOption = (typeof WORKOUT_OPTIONS)[number];

export const PETS_OPTIONS = [
  'Dog',
  'Cat',
  'Both',
  'Other pets',
  'Pet-free',
  'Want pets',
] as const;
export type PetsOption = (typeof PETS_OPTIONS)[number];

export const DIET_OPTIONS = [
  'Veg',
  'Non-veg',
  'Vegan',
  'Eggetarian',
  'Other',
] as const;
export type DietOption = (typeof DIET_OPTIONS)[number];

export const PERSONALITY_TYPE_OPTIONS = [
  'Introvert',
  'Extrovert',
  'Ambivert',
] as const;
export type PersonalityTypeOption = (typeof PERSONALITY_TYPE_OPTIONS)[number];

export const IDEAL_FIRST_DATE_OPTIONS = [
  'Coffee',
  'Walk',
  'Dinner',
  'Live music',
  'Games night',
  'Surprise me',
] as const;
export type IdealFirstDateOption = (typeof IDEAL_FIRST_DATE_OPTIONS)[number];

export const BEST_TIME_OF_DAY_OPTIONS = [
  'Morning',
  'Afternoon',
  'Evening',
  'Late night',
] as const;
export type BestTimeOfDayOption = (typeof BEST_TIME_OF_DAY_OPTIONS)[number];

export const BUDGET_VIBE_OPTIONS = ['Chill', 'Nice', 'Treat'] as const;
export type BudgetVibeOption = (typeof BUDGET_VIBE_OPTIONS)[number];

export const TRAVEL_DISTANCE_OPTIONS = [
  'Under 2 km',
  '2-5 km',
  '5-10 km',
  'Any distance',
] as const;
export type TravelDistanceOption = (typeof TRAVEL_DISTANCE_OPTIONS)[number];

export const WHO_PAYS_OPTIONS = [
  "I'll pay",
  'Split it',
  'Take turns',
  'Open to talk',
] as const;
export type WhoPaysOption = (typeof WHO_PAYS_OPTIONS)[number];

export const MEETING_PLACE_OPTIONS = [
  'Public place',
  'Casual spot',
  'Outdoors',
  'Open to ideas',
] as const;
export type MeetingPlaceOption = (typeof MEETING_PLACE_OPTIONS)[number];

export const READY_WITHIN_OPTIONS = [
  '30 min',
  '1 hour',
  'Tonight',
  'This week',
] as const;
export type ReadyWithinOption = (typeof READY_WITHIN_OPTIONS)[number];

export const CHAT_TOPIC_OPTIONS = [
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
] as const;
export type ChatTopicOption = (typeof CHAT_TOPIC_OPTIONS)[number];

export const CHAT_PREFERENCE_OPTIONS = [
  'Quick replies',
  'Deep talks',
  'Voice notes',
  'Video first',
] as const;
export type ChatPreferenceOption = (typeof CHAT_PREFERENCE_OPTIONS)[number];

export const REPLY_SPEED_OPTIONS = [
  'Instantly',
  'Within an hour',
  'Same day',
  'Whenever',
] as const;
export type ReplySpeedOption = (typeof REPLY_SPEED_OPTIONS)[number];

export const HUMOR_OPTIONS = [
  'Dry',
  'Silly',
  'Sarcastic',
  'Wholesome',
] as const;
export type HumorOption = (typeof HUMOR_OPTIONS)[number];

export const PRESET_LANGUAGE_OPTIONS = [
  'English',
  'Hindi',
  'Malayalam',
  'Kannada',
  'Tamil',
  'Telugu',
  'Spanish',
  'French',
] as const;

export interface AboutMeDetails {
  relationshipGoal?: RelationshipGoalOption;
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

export interface AboutMeDraft {
  relationshipGoal?: RelationshipGoalOption;
  drinking?: DrinkingOption;
  smoking?: SmokingOption;
  workout?: WorkoutOption;
  pets?: PetsOption;
  diet?: DietOption;
  personalityType?: PersonalityTypeOption;
  occupation: string;
  livesIn: string;
  languages: string[];
}

export interface PromptConfig {
  key: PromptKey;
  title: string;
  subtitle: string;
  placeholder: string;
}

export const PROMPT_CONFIGS: readonly PromptConfig[] = [
  {
    key: 'about_me',
    title: 'About me',
    subtitle: 'Tell us a bit about yourself.',
    placeholder: '',
  },
  {
    key: 'date_vibes',
    title: 'Date vibes',
    subtitle: "What's your ideal date like?",
    placeholder: 'Sunset walk, street tacos, cozy cafe, or spontaneous road trip...',
  },
  {
    key: 'lets_chat_about',
    title: 'Lets chat about',
    subtitle: 'What do you love to talk about?',
    placeholder: 'Favorite travel memories, playlists, movies, or late-night food...',
  },
] as const;

export interface MediaItemPayload {
  slotIndex: 0 | 1 | 2 | 3;
  publicId: string;
  url: string;
  type: MediaType;
  mimeType: string;
  sizeBytes: number;
}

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

export interface DateVibesDraft {
  idealFirstDate?: IdealFirstDateOption;
  bestTimeOfDay?: BestTimeOfDayOption;
  budgetVibe?: BudgetVibeOption;
  travelDistance?: TravelDistanceOption;
  whoPays?: WhoPaysOption;
  meetingPlace?: MeetingPlaceOption;
  readyWithin?: ReadyWithinOption;
  perfectFirstDate: string;
  goToDateSpot: string;
  winMeOver: string;
}

export interface LetsChatAboutDetails {
  topics: ChatTopicOption[];
  chatPreference: ChatPreferenceOption;
  replySpeed: ReplySpeedOption;
  humor: HumorOption;
  askMeAbout: string;
  debateMeOn: string;
  talkForHoursAbout: string;
}

export interface LetsChatAboutDraft {
  topics: ChatTopicOption[];
  chatPreference?: ChatPreferenceOption;
  replySpeed?: ReplySpeedOption;
  humor?: HumorOption;
  askMeAbout: string;
  debateMeOn: string;
  talkForHoursAbout: string;
}

export interface UserPromptsPayload {
  about_me: AboutMeDetails;
  date_vibes: DateVibesDetails;
  lets_chat_about: LetsChatAboutDetails;
}

export function formatAboutMePreview(aboutMe?: AboutMeDetails | null): string {
  if (!aboutMe) return '';
  const langPreview =
    aboutMe.languages.length > 0 ? aboutMe.languages[0] : undefined;
  return [aboutMe.relationshipGoal, aboutMe.livesIn, langPreview]
    .filter(Boolean)
    .join(' • ');
}

export function formatDateVibesPreview(dateVibes?: DateVibesDetails | null): string {
  if (!dateVibes) return '';
  return [
    dateVibes.idealFirstDate,
    dateVibes.bestTimeOfDay,
    dateVibes.readyWithin,
  ]
    .filter(Boolean)
    .join(' • ');
}

export function formatLetsChatAboutPreview(
  letsChatAbout?: LetsChatAboutDetails | null
): string {
  if (!letsChatAbout) return '';
  const topicsSummary = letsChatAbout.topics.slice(0, 3).join(', ');
  return [topicsSummary, letsChatAbout.chatPreference]
    .filter(Boolean)
    .join(' • ');
}

export function inferMimeTypeFromAsset(
  uri: string,
  assetMimeType: string | null | undefined,
  mediaType: MediaType
): string {
  if (
    assetMimeType &&
    (ALLOWED_MEDIA_MIME_TYPES as readonly string[]).includes(assetMimeType)
  ) {
    return assetMimeType;
  }

  const lower = uri.toLowerCase();
  if (mediaType === 'image') {
    if (lower.endsWith('.png')) return 'image/png';
    if (lower.endsWith('.webp')) return 'image/webp';
    return 'image/jpeg';
  }
  if (lower.endsWith('.mov')) return 'video/quicktime';
  if (lower.endsWith('.webm')) return 'video/webm';
  return 'video/mp4';
}

export function validateLocalMediaAsset(input: {
  mediaType: MediaType;
  mimeType: string;
  sizeBytes: number;
}): { valid: true } | { valid: false; message: string } {
  if (input.mediaType !== 'image') {
    return {
      valid: false,
      message: 'Only photos (JPEG, PNG, WEBP) are allowed.',
    };
  }

  if (!(IMAGE_MIME_TYPES as readonly string[]).includes(input.mimeType)) {
    return {
      valid: false,
      message: 'Please choose a JPEG, PNG, or WEBP photo.',
    };
  }

  if (input.sizeBytes <= 0) {
    return { valid: false, message: 'Selected photo appears to be empty.' };
  }
  if (input.sizeBytes > MAX_IMAGE_SIZE_BYTES) {
    return {
      valid: false,
      message: 'Photo must be 10MB or smaller.',
    };
  }

  return { valid: true };
}

export const aboutMeDetailsSchema = z.object({
  relationshipGoal: z
    .enum(RELATIONSHIP_GOAL_OPTIONS, {
      error: 'Please select your relationship goal',
    })
    .optional(),
  drinking: z.enum(DRINKING_OPTIONS, {
    error: 'Please select your drinking preference',
  }),
  smoking: z.enum(SMOKING_OPTIONS, {
    error: 'Please select your smoking preference',
  }),
  workout: z.enum(WORKOUT_OPTIONS, {
    error: 'Please select your workout frequency',
  }),
  pets: z.enum(PETS_OPTIONS, {
    error: 'Please select your pets preference',
  }),
  diet: z.enum(DIET_OPTIONS).optional(),
  personalityType: z.enum(PERSONALITY_TYPE_OPTIONS).optional(),
  occupation: z
    .string()
    .transform((v) => v.trim())
    .pipe(
      z
        .string()
        .min(2, 'Occupation must be at least 2 characters')
        .max(80, 'Occupation must be 80 characters or fewer')
    ),
  livesIn: z
    .string()
    .transform((v) => v.trim())
    .pipe(
      z
        .string()
        .min(2, 'City must be at least 2 characters')
        .max(80, 'City must be 80 characters or fewer')
    ),
  languages: z
    .array(
      z
        .string()
        .transform((v) => v.trim())
        .pipe(z.string().min(2).max(40))
    )
    .min(1, 'Select at least 1 language')
    .max(5, 'Select up to 5 languages'),
});

export const dateVibesDetailsSchema = z.object({
  idealFirstDate: z.enum(IDEAL_FIRST_DATE_OPTIONS, {
    error: 'Please select your ideal first date',
  }),
  bestTimeOfDay: z.enum(BEST_TIME_OF_DAY_OPTIONS, {
    error: 'Please select your best time of day',
  }),
  budgetVibe: z.enum(BUDGET_VIBE_OPTIONS, {
    error: 'Please select your budget vibe',
  }),
  travelDistance: z.enum(TRAVEL_DISTANCE_OPTIONS, {
    error: 'Please select how far you will travel',
  }),
  whoPays: z.enum(WHO_PAYS_OPTIONS, {
    error: 'Please select who pays',
  }),
  meetingPlace: z.enum(MEETING_PLACE_OPTIONS, {
    error: 'Please select where you like to meet',
  }),
  readyWithin: z.enum(READY_WITHIN_OPTIONS, {
    error: 'Please select when you are ready for a date',
  }),
  perfectFirstDate: z
    .string()
    .transform((v) => v.trim())
    .pipe(
      z
        .string()
        .min(3, 'Please write at least 3 characters')
        .max(150, 'Keep it under 150 characters')
    ),
  goToDateSpot: z
    .string()
    .transform((v) => v.trim())
    .pipe(
      z
        .string()
        .min(2, 'Please write at least 2 characters')
        .max(120, 'Keep it under 120 characters')
    ),
  winMeOver: z
    .string()
    .transform((v) => v.trim())
    .pipe(
      z
        .string()
        .min(3, 'Please write at least 3 characters')
        .max(150, 'Keep it under 150 characters')
    ),
});

export const letsChatAboutDetailsSchema = z.object({
  topics: z
    .array(
      z.enum(CHAT_TOPIC_OPTIONS, {
        error: 'Please select valid chat topics',
      })
    )
    .min(1, 'Pick at least 1 topic')
    .max(5, 'Pick up to 5 topics')
    .refine((items) => new Set(items).size === items.length, {
      message: 'Topics must be unique',
    }),
  chatPreference: z.enum(CHAT_PREFERENCE_OPTIONS, {
    error: 'Please select how you like to chat',
  }),
  replySpeed: z.enum(REPLY_SPEED_OPTIONS, {
    error: 'Please select how fast you reply',
  }),
  humor: z.enum(HUMOR_OPTIONS, {
    error: 'Please select your humor style',
  }),
  askMeAbout: z
    .string()
    .transform((v) => v.trim())
    .pipe(
      z
        .string()
        .min(2, 'Please write at least 2 characters')
        .max(150, 'Keep it under 150 characters')
    ),
  debateMeOn: z
    .string()
    .transform((v) => v.trim())
    .pipe(
      z
        .string()
        .min(2, 'Please write at least 2 characters')
        .max(150, 'Keep it under 150 characters')
    ),
  talkForHoursAbout: z
    .string()
    .transform((v) => v.trim())
    .pipe(
      z
        .string()
        .min(2, 'Please write at least 2 characters')
        .max(150, 'Keep it under 150 characters')
    ),
});

export const mediaPromptsFormSchema = z.object({
  media: z
    .array(
      z.object({
        slotIndex: z.union([
          z.literal(0),
          z.literal(1),
          z.literal(2),
          z.literal(3),
        ]),
        publicId: z.string().min(1),
        url: z.string().url(),
        type: z.literal('image'),
        mimeType: z.enum(IMAGE_MIME_TYPES),
        sizeBytes: z.number().int().positive(),
      })
    )
    .min(1, 'Please upload at least 1 photo')
    .max(4, 'You can upload up to 4 photos'),
  prompts: z
    .object({
      about_me: aboutMeDetailsSchema.optional(),
      date_vibes: dateVibesDetailsSchema.optional(),
      lets_chat_about: letsChatAboutDetailsSchema.optional(),
    })
    .optional(),
});

export type MediaPromptsFormOutput = z.infer<typeof mediaPromptsFormSchema>;
