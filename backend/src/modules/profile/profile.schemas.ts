import { z } from 'zod';
import { env } from '../../config/env.js';

export const GENDER_OPTIONS = ['Man', 'Women', 'Others'] as const;
export const INTERESTED_IN_OPTIONS = ['Men', 'Women', 'Everyone'] as const;

export const RELATIONSHIP_GOAL_OPTIONS = [
  'Long-term partner',
  'Long-term, open to short',
  'Short-term, open to long',
  'Short-term fun',
  'New friends',
  'Still figuring it out',
] as const;

export const DRINKING_OPTIONS = ['Never', 'Socially', 'Regularly', 'Sober'] as const;
export const SMOKING_OPTIONS = [
  'Non-smoker',
  'Social smoker',
  'Smoker',
  'Trying to quit',
] as const;
export const WORKOUT_OPTIONS = ['Every day', 'Often', 'Sometimes', 'Never'] as const;
export const PETS_OPTIONS = [
  'Dog',
  'Cat',
  'Both',
  'Other pets',
  'Pet-free',
  'Want pets',
] as const;
export const DIET_OPTIONS = ['Veg', 'Non-veg', 'Vegan', 'Eggetarian', 'Other'] as const;
export const PERSONALITY_TYPE_OPTIONS = ['Introvert', 'Extrovert', 'Ambivert'] as const;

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

export const MIN_AGE_YEARS = 18;
export const MAX_AGE_YEARS = 100;
export const PROMPT_MIN_LENGTH = 10;
export const PROMPT_MAX_LENGTH = 250;

const NAME_ALLOWED_REGEX = /^[\p{L}\s'-]+$/u;
const ISO_DATE_PREFIX_REGEX = /^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/;

export function calculateAge(dob: Date, referenceDate: Date = new Date()): number {
  let age = referenceDate.getUTCFullYear() - dob.getUTCFullYear();
  const monthDiff = referenceDate.getUTCMonth() - dob.getUTCMonth();
  if (
    monthDiff < 0 ||
    (monthDiff === 0 && referenceDate.getUTCDate() < dob.getUTCDate())
  ) {
    age -= 1;
  }
  return age;
}

function parseStrictIsoDate(raw: string): Date | null {
  const match = ISO_DATE_PREFIX_REGEX.exec(raw.trim());
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return null;
  }

  return parsed;
}

export const onboardingProfileSchema = z.object({
  name: z
    .string({ required_error: 'Name is required' })
    .trim()
    .min(1, 'Name is required')
    .min(2, 'Name must be at least 2 characters')
    .max(50, 'Name must be 50 characters or fewer')
    .regex(
      NAME_ALLOWED_REGEX,
      'Name can only contain letters, spaces, hyphens, and apostrophes'
    ),

  dateOfBirth: z
    .string({ required_error: 'Date of birth is required' })
    .trim()
    .min(1, 'Date of birth is required')
    .superRefine((val, ctx) => {
      const parsed = parseStrictIsoDate(val);
      if (!parsed) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Please provide a valid date of birth in ISO format (YYYY-MM-DD)',
        });
        return;
      }

      const now = new Date();
      const todayUtc = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
      );

      if (parsed >= todayUtc) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Date of birth must be in the past',
        });
        return;
      }

      const age = calculateAge(parsed, todayUtc);
      if (age < MIN_AGE_YEARS) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `You must be at least ${MIN_AGE_YEARS} years old`,
        });
        return;
      }

      if (age > MAX_AGE_YEARS) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Age must be ${MAX_AGE_YEARS} years or younger`,
        });
      }
    })
    .transform((val) => parseStrictIsoDate(val)!),

  gender: z.enum(GENDER_OPTIONS, {
    required_error: 'Please select your gender',
    invalid_type_error: 'Gender must be Man, Women, or Others',
  }),

  showGenderOnProfile: z.boolean({
    required_error: 'Please choose whether to show your gender on your profile',
    invalid_type_error: 'showGenderOnProfile must be a boolean',
  }),

  interestedIn: z.enum(INTERESTED_IN_OPTIONS, {
    required_error: 'Please select who you are interested in',
    invalid_type_error: 'Interested in must be Men, Women, or Everyone',
  }),
});

export type OnboardingProfileInput = z.infer<typeof onboardingProfileSchema>;

function isMimeCompatible(
  mediaType: 'image' | 'video',
  mimeType: (typeof ALLOWED_MEDIA_MIME_TYPES)[number]
): boolean {
  if (mediaType === 'image') {
    return (IMAGE_MIME_TYPES as readonly string[]).includes(mimeType);
  }
  return (VIDEO_MIME_TYPES as readonly string[]).includes(mimeType);
}

function getMaxBytesForType(mediaType: 'image' | 'video'): number {
  const maxMb =
    mediaType === 'image'
      ? env.MEDIA_MAX_IMAGE_SIZE_MB
      : env.MEDIA_MAX_VIDEO_SIZE_MB;
  return maxMb * 1024 * 1024;
}

export function sanitizePromptText(raw: string): string {
  return raw
    .replace(/<[^>]*>/g, '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function sanitizedTextSchema(label: string, min: number, max: number) {
  return z
    .string({ required_error: `${label} is required` })
    .transform((val) => sanitizePromptText(val))
    .pipe(
      z
        .string()
        .min(min, `${label} must be at least ${min} characters`)
        .max(max, `${label} must be ${max} characters or fewer`)
    );
}

function promptFieldSchema(label: string) {
  return sanitizedTextSchema(label, PROMPT_MIN_LENGTH, PROMPT_MAX_LENGTH);
}

export const aboutMeDetailsSchema = z.object({
  relationshipGoal: z.enum(RELATIONSHIP_GOAL_OPTIONS, {
    required_error: 'Please select your relationship goal',
    invalid_type_error: 'Invalid relationship goal option',
  }),
  drinking: z.enum(DRINKING_OPTIONS, {
    required_error: 'Please select your drinking preference',
    invalid_type_error: 'Invalid drinking option',
  }),
  smoking: z.enum(SMOKING_OPTIONS, {
    required_error: 'Please select your smoking preference',
    invalid_type_error: 'Invalid smoking option',
  }),
  workout: z.enum(WORKOUT_OPTIONS, {
    required_error: 'Please select your workout frequency',
    invalid_type_error: 'Invalid workout option',
  }),
  pets: z.enum(PETS_OPTIONS, {
    required_error: 'Please select your pets preference',
    invalid_type_error: 'Invalid pets option',
  }),
  diet: z
    .enum(DIET_OPTIONS, {
      invalid_type_error: 'Invalid diet option',
    })
    .optional(),
  personalityType: z
    .enum(PERSONALITY_TYPE_OPTIONS, {
      invalid_type_error: 'Invalid personality type option',
    })
    .optional(),
  occupation: sanitizedTextSchema('Occupation', 2, 80),
  livesIn: sanitizedTextSchema('Lives in city', 2, 80),
  languages: z
    .array(sanitizedTextSchema('Language', 2, 40), {
      required_error: 'Please select at least one language',
    })
    .min(1, 'Please select at least 1 language')
    .max(5, 'You can select up to 5 languages')
    .transform((items) => {
      const seen = new Set<string>();
      const unique: string[] = [];
      for (const item of items) {
        const key = item.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          unique.push(item);
        }
      }
      return unique;
    })
    .refine((items) => items.length >= 1, {
      message: 'Please select at least 1 language',
    }),
});

export const mediaUploadSignatureSchema = z
  .object({
    slotIndex: z
      .number({ required_error: 'slotIndex is required' })
      .int('slotIndex must be an integer')
      .min(0, 'slotIndex must be between 0 and 3')
      .max(3, 'slotIndex must be between 0 and 3'),
    mediaType: z.literal('image', {
      errorMap: () => ({ message: 'Only photos (image) are allowed' }),
    }),
    mimeType: z.enum(IMAGE_MIME_TYPES, {
      required_error: 'mimeType is required',
      invalid_type_error:
        'Unsupported mimeType. Allowed: image/jpeg, image/png, image/webp',
    }),
    sizeBytes: z
      .number({ required_error: 'sizeBytes is required' })
      .int('sizeBytes must be an integer')
      .positive('sizeBytes must be greater than 0'),
  })
  .superRefine((data, ctx) => {
    if (!isMimeCompatible(data.mediaType, data.mimeType)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['mimeType'],
        message: `mimeType ${data.mimeType} is not valid for mediaType ${data.mediaType}`,
      });
    }

    const maxBytes = getMaxBytesForType(data.mediaType);
    if (data.sizeBytes > maxBytes) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['sizeBytes'],
        message: `image size must not exceed ${env.MEDIA_MAX_IMAGE_SIZE_MB}MB`,
      });
    }
  });

export type MediaUploadSignatureInput = z.infer<typeof mediaUploadSignatureSchema>;

const mediaItemSchema = z
  .object({
    slotIndex: z.number().int().min(0).max(3),
    publicId: z.string().trim().min(1, 'publicId is required').max(300),
    url: z.string().trim().url('url must be a valid URL'),
    type: z.literal('image', {
      errorMap: () => ({ message: 'Only photos (image) are allowed' }),
    }),
    mimeType: z.enum(IMAGE_MIME_TYPES, {
      invalid_type_error:
        'Unsupported mimeType. Allowed: image/jpeg, image/png, image/webp',
    }),
    sizeBytes: z.number().int().positive(),
  })
  .superRefine((item, ctx) => {
    if (!isMimeCompatible(item.type, item.mimeType)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['mimeType'],
        message: `mimeType ${item.mimeType} is not valid for type ${item.type}`,
      });
    }
    const maxBytes = getMaxBytesForType(item.type);
    if (item.sizeBytes > maxBytes) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['sizeBytes'],
        message: `image size must not exceed ${env.MEDIA_MAX_IMAGE_SIZE_MB}MB`,
      });
    }
  });

export const mediaPromptsSchema = z.object({
  media: z
    .array(mediaItemSchema, { required_error: 'media is required' })
    .length(4, 'Exactly 4 media items are required')
    .superRefine((items, ctx) => {
      const seenSlots = new Set<number>();
      const seenPublicIds = new Set<string>();
      for (const item of items) {
        if (seenSlots.has(item.slotIndex)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['media'],
            message: 'Media items must have unique slotIndex values (0, 1, 2, 3)',
          });
          return;
        }
        if (seenPublicIds.has(item.publicId)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['media'],
            message: 'Duplicate media items are not allowed',
          });
          return;
        }
        seenSlots.add(item.slotIndex);
        seenPublicIds.add(item.publicId);
      }
      for (let i = 0; i < 4; i += 1) {
        if (!seenSlots.has(i)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['media'],
            message: 'Media items must cover all slots 0, 1, 2, and 3',
          });
          return;
        }
      }
    }),
  prompts: z.object(
    {
      about_me: aboutMeDetailsSchema,
      date_vibes: promptFieldSchema('Date vibes'),
      lets_chat_about: promptFieldSchema("Let's chat about"),
    },
    { required_error: 'prompts are required' }
  ),
});

export type MediaPromptsInput = z.infer<typeof mediaPromptsSchema>;
