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

export interface UserPromptsPayload {
  about_me: AboutMeDetails;
  date_vibes: string;
  lets_chat_about: string;
}

export function formatAboutMePreview(aboutMe?: AboutMeDetails | null): string {
  if (!aboutMe) return '';
  const langPreview =
    aboutMe.languages.length > 0 ? aboutMe.languages[0] : undefined;
  return [aboutMe.relationshipGoal, aboutMe.livesIn, langPreview]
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
  relationshipGoal: z.enum(RELATIONSHIP_GOAL_OPTIONS, {
    error: 'Please select your relationship goal',
  }),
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

const promptAnswerSchema = z
  .string()
  .transform((v) => v.trim())
  .pipe(
    z
      .string()
      .min(PROMPT_MIN_LENGTH, `Please write at least ${PROMPT_MIN_LENGTH} characters`)
      .max(PROMPT_MAX_LENGTH, `Keep it under ${PROMPT_MAX_LENGTH} characters`)
  );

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
    .length(4, 'Please upload all 4 photos'),
  prompts: z.object({
    about_me: aboutMeDetailsSchema,
    date_vibes: promptAnswerSchema,
    lets_chat_about: promptAnswerSchema,
  }),
});

export type MediaPromptsFormOutput = z.infer<typeof mediaPromptsFormSchema>;
