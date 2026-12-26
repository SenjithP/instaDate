import { z } from 'zod';
import { env } from '../../config/env.js';
import {
  ALL_R1_INTENTIONS,
  EXTENDED_R1_INTENTIONS,
  MAX_INTENTIONS_SELECTION,
  PRIMARY_R1_INTENTIONS,
  RELATIONSHIP_STRUCTURES,
} from '../users/intentAvailability.js';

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

export const IDEAL_FIRST_DATE_OPTIONS = [
  'Coffee',
  'Walk',
  'Dinner',
  'Live music',
  'Games night',
  'Surprise me',
] as const;
export const BEST_TIME_OF_DAY_OPTIONS = [
  'Morning',
  'Afternoon',
  'Evening',
  'Late night',
] as const;
export const BUDGET_VIBE_OPTIONS = ['Chill', 'Nice', 'Treat'] as const;
export const TRAVEL_DISTANCE_OPTIONS = [
  'Under 2 km',
  '2-5 km',
  '5-10 km',
  'Any distance',
] as const;
export const WHO_PAYS_OPTIONS = [
  "I'll pay",
  'Split it',
  'Take turns',
  'Open to talk',
] as const;
export const MEETING_PLACE_OPTIONS = [
  'Public place',
  'Casual spot',
  'Outdoors',
  'Open to ideas',
] as const;
export const READY_WITHIN_OPTIONS = [
  '30 min',
  '1 hour',
  'Tonight',
  'This week',
] as const;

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
export const CHAT_PREFERENCE_OPTIONS = [
  'Quick replies',
  'Deep talks',
  'Voice notes',
  'Video first',
] as const;
export const REPLY_SPEED_OPTIONS = [
  'Instantly',
  'Within an hour',
  'Same day',
  'Whenever',
] as const;
export const HUMOR_OPTIONS = [
  'Dry',
  'Silly',
  'Sarcastic',
  'Wholesome',
] as const;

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
    .string({ error: issue => issue.input === undefined ? 'Name is required' : undefined })
    .trim()
    .min(1, 'Name is required')
    .min(2, 'Name must be at least 2 characters')
    .max(50, 'Name must be 50 characters or fewer')
    .regex(
      NAME_ALLOWED_REGEX,
      'Name can only contain letters, spaces, hyphens, and apostrophes'
    ),

  dateOfBirth: z
    .string({ error: issue => issue.input === undefined ? 'Date of birth is required' : undefined })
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
    })
    .transform((val) => parseStrictIsoDate(val)!),

  gender: z.enum(GENDER_OPTIONS, {
    error: issue => issue.input === undefined ? 'Please select your gender' : 'Gender must be Man, Women, or Others',
  }),

  showGenderOnProfile: z.boolean({
    error: 'showGenderOnProfile must be a boolean',
  }).optional().default(true),

  interestedIn: z.enum(INTERESTED_IN_OPTIONS, {
    error: issue => issue.input === undefined ? 'Please select who you are interested in' : 'Interested in must be Men, Women, or Everyone',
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
    .string({ error: issue => issue.input === undefined ? `${label} is required` : undefined })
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

function optionalSanitizedTextSchema(
  label: string,
  minLen: number,
  maxLen: number
) {
  return z
    .string()
    .superRefine((raw, ctx) => {
      const rawTrimmed = raw.trim();
      if (rawTrimmed.length === 0) return;
      const sanitized = sanitizePromptText(raw);
      if (sanitized.length === 0 || sanitized.length < minLen) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${label} must be at least ${minLen} characters`,
        });
      } else if (sanitized.length > maxLen) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${label} must be ${maxLen} characters or fewer`,
        });
      }
    })
    .transform((v) => {
      const sanitized = sanitizePromptText(v);
      return sanitized.length === 0 ? undefined : sanitized;
    })
    .optional()
    .nullable()
    .transform((v) => (v === null ? undefined : v));
}

export const aboutMeDetailsSchema = z.object({
  relationshipGoal: z
    .enum(RELATIONSHIP_GOAL_OPTIONS, {
      error: 'Invalid relationship goal option',
    })
    .optional()
    .nullable()
    .transform((v) => (v === null ? undefined : v)),
  drinking: z
    .enum(DRINKING_OPTIONS, {
      error: 'Invalid drinking option',
    })
    .optional()
    .nullable()
    .transform((v) => (v === null ? undefined : v)),
  smoking: z
    .enum(SMOKING_OPTIONS, {
      error: 'Invalid smoking option',
    })
    .optional()
    .nullable()
    .transform((v) => (v === null ? undefined : v)),
  workout: z
    .enum(WORKOUT_OPTIONS, {
      error: 'Invalid workout option',
    })
    .optional()
    .nullable()
    .transform((v) => (v === null ? undefined : v)),
  pets: z
    .enum(PETS_OPTIONS, {
      error: 'Invalid pets option',
    })
    .optional()
    .nullable()
    .transform((v) => (v === null ? undefined : v)),
  diet: z
    .enum(DIET_OPTIONS, {
      error: 'Invalid diet option',
    })
    .optional()
    .nullable()
    .transform((v) => (v === null ? undefined : v)),
  personalityType: z
    .enum(PERSONALITY_TYPE_OPTIONS, {
      error: 'Invalid personality type option',
    })
    .optional()
    .nullable()
    .transform((v) => (v === null ? undefined : v)),
  occupation: optionalSanitizedTextSchema('Occupation', 2, 80),
  livesIn: optionalSanitizedTextSchema('Lives in city', 2, 80),
  languages: z
    .array(sanitizedTextSchema('Language', 2, 40))
    .max(5, 'You can select up to 5 languages')
    .optional()
    .nullable()
    .transform((items) => {
      if (!items) return undefined;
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
    }),
});

export const mediaUploadSignatureSchema = z
  .object({
    slotIndex: z
      .number({ error: issue => issue.input === undefined ? 'slotIndex is required' : undefined })
      .int('slotIndex must be an integer')
      .min(0, 'slotIndex must be between 0 and 3')
      .max(3, 'slotIndex must be between 0 and 3'),
    mediaType: z.literal('image', {
      error: () => ({ message: 'Only photos (image) are allowed' }),
    }),
    mimeType: z.enum(IMAGE_MIME_TYPES, {
      error: issue => issue.input === undefined ? 'mimeType is required' : 'Unsupported mimeType. Allowed: image/jpeg, image/png, image/webp',
    }),
    sizeBytes: z
      .number({ error: issue => issue.input === undefined ? 'sizeBytes is required' : undefined })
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
      error: () => ({ message: 'Only photos (image) are allowed' }),
    }),
    mimeType: z.enum(IMAGE_MIME_TYPES, {
      error:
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

export const dateVibesDetailsSchema = z.object({
  idealFirstDate: z
    .enum(IDEAL_FIRST_DATE_OPTIONS, {
      error: 'Invalid ideal first date option',
    })
    .optional()
    .nullable()
    .transform((v) => (v === null ? undefined : v)),
  bestTimeOfDay: z
    .enum(BEST_TIME_OF_DAY_OPTIONS, {
      error: 'Invalid best time of day option',
    })
    .optional()
    .nullable()
    .transform((v) => (v === null ? undefined : v)),
  budgetVibe: z
    .enum(BUDGET_VIBE_OPTIONS, {
      error: 'Invalid budget vibe option',
    })
    .optional()
    .nullable()
    .transform((v) => (v === null ? undefined : v)),
  travelDistance: z
    .enum(TRAVEL_DISTANCE_OPTIONS, {
      error: 'Invalid travel distance option',
    })
    .optional()
    .nullable()
    .transform((v) => (v === null ? undefined : v)),
  whoPays: z
    .enum(WHO_PAYS_OPTIONS, {
      error: 'Invalid who pays option',
    })
    .optional()
    .nullable()
    .transform((v) => (v === null ? undefined : v)),
  meetingPlace: z
    .enum(MEETING_PLACE_OPTIONS, {
      error: 'Invalid meeting place option',
    })
    .optional()
    .nullable()
    .transform((v) => (v === null ? undefined : v)),
  readyWithin: z
    .enum(READY_WITHIN_OPTIONS, {
      error: 'Invalid ready within option',
    })
    .optional()
    .nullable()
    .transform((v) => (v === null ? undefined : v)),
  perfectFirstDate: optionalSanitizedTextSchema('My perfect first date', 3, 150),
  goToDateSpot: optionalSanitizedTextSchema('My go-to date spot', 2, 120),
  winMeOver: optionalSanitizedTextSchema("You'll win me over if", 3, 150),
});

export const letsChatAboutDetailsSchema = z.object({
  topics: z
    .array(
      z.enum(CHAT_TOPIC_OPTIONS, {
        error: 'Invalid chat topic',
      })
    )
    .max(5, 'You can select up to 5 topics')
    .optional()
    .nullable()
    .superRefine((items, ctx) => {
      if (items && new Set(items).size !== items.length) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Duplicate topics are not allowed',
        });
      }
    })
    .transform((v) => (v === null ? undefined : v)),
  chatPreference: z
    .enum(CHAT_PREFERENCE_OPTIONS, {
      error: 'Invalid chat preference option',
    })
    .optional()
    .nullable()
    .transform((v) => (v === null ? undefined : v)),
  replySpeed: z
    .enum(REPLY_SPEED_OPTIONS, {
      error: 'Invalid reply speed option',
    })
    .optional()
    .nullable()
    .transform((v) => (v === null ? undefined : v)),
  humor: z
    .enum(HUMOR_OPTIONS, {
      error: 'Invalid humor option',
    })
    .optional()
    .nullable()
    .transform((v) => (v === null ? undefined : v)),
  askMeAbout: optionalSanitizedTextSchema('Ask me about', 2, 150),
  debateMeOn: optionalSanitizedTextSchema('Debate me on', 2, 150),
  talkForHoursAbout: optionalSanitizedTextSchema('I could talk for hours about', 2, 150),
});

export const mediaPromptsSchema = z.object({
  media: z
    .array(mediaItemSchema, { error: issue => issue.input === undefined ? 'media is required' : undefined })
    .min(1, 'At least 1 media item is required')
    .max(4, 'At most 4 media items are allowed')
    .superRefine((items, ctx) => {
      const seenSlots = new Set<number>();
      const seenPublicIds = new Set<string>();
      for (const item of items) {
        if (seenSlots.has(item.slotIndex)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['media'],
            message: 'Media items must have unique slotIndex values',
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
    }),
  prompts: z
    .object({
      about_me: aboutMeDetailsSchema.optional(),
      date_vibes: dateVibesDetailsSchema.optional(),
      lets_chat_about: letsChatAboutDetailsSchema.optional(),
    })
    .optional(),
});

export type MediaPromptsInput = z.infer<typeof mediaPromptsSchema>;

export const photoVerificationSubmitSchema = z.object({
  challengeId: z.string().trim().min(10, 'challengeId is required').max(128),
  selfieImageBase64: z
    .string()
    .min(32, 'selfieImageBase64 is required')
    .max(7_000_000, 'Selfie image payload is too large'),
  clientGestureConfidence: z.number().min(0).max(1).optional(),
});

export type PhotoVerificationSubmitInput = z.infer<
  typeof photoVerificationSubmitSchema
>;

export const permissionsCompleteSchema = z.object({
  permissions: z.object(
    {
      location: z.boolean({ error: issue => issue.input === undefined ? 'location permission flag is required' : undefined }),
      notifications: z.boolean({
        error: issue => issue.input === undefined ? 'notifications permission flag is required' : undefined,
      }),
      camera: z.boolean({ error: issue => issue.input === undefined ? 'camera permission flag is required' : undefined }),
    },
    { error: issue => issue.input === undefined ? 'permissions object is required' : undefined }
  ),
  coordinates: z
    .object({
      latitude: z
        .number({ error: 'latitude must be a number' })
        .min(-90, 'latitude must be between -90 and 90')
        .max(90, 'latitude must be between -90 and 90'),
      longitude: z
        .number({ error: 'longitude must be a number' })
        .min(-180, 'longitude must be between -180 and 180')
        .max(180, 'longitude must be between -180 and 180'),
    })
    .optional(),
  pushToken: z
    .string()
    .transform((v) => sanitizePromptText(v))
    .pipe(z.string().min(1, 'pushToken cannot be empty').max(255, 'pushToken is too long'))
    .optional(),
});

export type PermissionsCompleteInput = z.infer<typeof permissionsCompleteSchema>;

export const profileEditSchema = z
  .object({
    displayName: onboardingProfileSchema.shape.name.optional(),
    gender: onboardingProfileSchema.shape.gender.optional(),
    showGenderOnProfile: z
      .boolean({
        error: 'showGenderOnProfile must be a boolean',
      })
      .optional(),
    interestedIn: onboardingProfileSchema.shape.interestedIn.optional(),
    media: mediaPromptsSchema.shape.media.optional(),
    about_me: aboutMeDetailsSchema.nullable().optional(),
    date_vibes: dateVibesDetailsSchema.nullable().optional(),
    lets_chat_about: letsChatAboutDetailsSchema.nullable().optional(),
  })
  .strict()
  .refine(
    (v) =>
      v.displayName !== undefined ||
      v.gender !== undefined ||
      v.showGenderOnProfile !== undefined ||
      v.interestedIn !== undefined ||
      v.media !== undefined ||
      v.about_me !== undefined ||
      v.date_vibes !== undefined ||
      v.lets_chat_about !== undefined,
    { message: 'At least one field must be provided to update' }
  );

export type ProfileEditInput = z.infer<typeof profileEditSchema>;

export const mediaCleanupSchema = z.object({
  publicIds: z.array(z.string().trim().min(1).max(255)).min(1).max(10),
});

export type MediaCleanupInput = z.infer<typeof mediaCleanupSchema>;

export const kycSubmitSchema = z.object({
  docType: z.enum(['DRIVING_LICENCE', 'PASSPORT', 'GOVT_ID']),
});

export type KycSubmitInput = z.infer<typeof kycSubmitSchema>;

export const communityRulesSchema = z.object({
  accepted: z.boolean(),
});

export type CommunityRulesInput = z.infer<typeof communityRulesSchema>;

export const kycSessionSchema = z.object({
  docType: z.enum(['DRIVING_LICENCE', 'PASSPORT', 'GOVT_ID']).optional(),
  method: z.enum(['AGE_ESTIMATION', 'GOVT_ID']).optional(),
  imageBase64: z.string().min(32).max(7_500_000).optional(),
  consentAccepted: z.literal(true, {
    error: () => ({
      message: 'Please accept the age verification privacy notice to continue.',
    }),
  }),
});

export type KycSessionInput = z.infer<typeof kycSessionSchema>;

export const appealEvidenceUploadSignatureSchema = z.object({
  mimeType: z.enum(IMAGE_MIME_TYPES),
  sizeBytes: z
    .number()
    .int()
    .min(1, 'File size must be greater than 0')
    .max(env.MEDIA_MAX_IMAGE_SIZE_MB * 1024 * 1024, 'Image exceeds maximum size'),
});

export const verificationAppealSchema = z.object({
  reason: z
    .string({ error: issue => issue.input === undefined ? 'Appeal reason is required' : undefined })
    .transform((v) => sanitizePromptText(v))
    .pipe(
      z
        .string()
        .min(10, 'Please explain your appeal in at least 10 characters.')
        .max(1000, 'Appeal reason must be 1000 characters or fewer.')
    ),
  evidenceUrls: z
    .array(z.string().url('Evidence URL must be a valid URL'))
    .max(3, 'You can attach up to 3 supporting images.')
    .optional(),
  verificationType: z.enum(['LIVE_SELFIE', 'AGE_ASSURANCE']).optional(),
});

export const appealReviewSchema = z.object({
  decision: z.enum(['APPROVED', 'REJECTED']),
  reviewerNotes: z.string().max(1000).optional(),
  publicReason: z.string().max(500).optional(),
});

const primaryIntentionSet = new Set<string>(PRIMARY_R1_INTENTIONS);
const extendedIntentionSet = new Set<string>(EXTENDED_R1_INTENTIONS);

export const intentionsUpdateSchema = z.object({
  intentions: z
    .array(z.enum(ALL_R1_INTENTIONS), {
      error: issue => issue.input === undefined ? 'intentions must be an array' : undefined,
    })
    .transform((items) => [...new Set(items)])
    .refine(
      (items) =>
        items.filter((item) => primaryIntentionSet.has(item)).length <=
        MAX_INTENTIONS_SELECTION,
      `You can select up to ${MAX_INTENTIONS_SELECTION} primary intentions`
    )
    .refine(
      (items) =>
        items.filter((item) => extendedIntentionSet.has(item)).length <=
        MAX_INTENTIONS_SELECTION,
      `You can select up to ${MAX_INTENTIONS_SELECTION} extended intentions`
    ),
});

export type IntentionsUpdateInput = z.infer<typeof intentionsUpdateSchema>;

export const relationshipPreferencesSchema = z.object({
  relationshipStructure: z
    .enum(RELATIONSHIP_STRUCTURES, {
      error: () => 'Invalid relationship preference',
    })
    .nullable()
    .optional(),
  reciprocalPreferences: z
    .array(z.enum(RELATIONSHIP_STRUCTURES))
    .transform((items) => [...new Set(items)])
    .optional(),
});

export type RelationshipPreferencesInput = z.infer<
  typeof relationshipPreferencesSchema
>;
