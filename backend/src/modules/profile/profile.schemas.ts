import { z } from 'zod';
import { env } from '../../config/env.js';
import {
  ALL_R1_INTENTIONS,
  MAX_INTENTIONS_SELECTION,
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
    })
    .transform((val) => parseStrictIsoDate(val)!),

  gender: z.enum(GENDER_OPTIONS, {
    required_error: 'Please select your gender',
    invalid_type_error: 'Gender must be Man, Women, or Others',
  }),

  showGenderOnProfile: z.boolean({
    invalid_type_error: 'showGenderOnProfile must be a boolean',
  }).optional().default(true),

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
  relationshipGoal: z
    .enum(RELATIONSHIP_GOAL_OPTIONS, {
      invalid_type_error: 'Invalid relationship goal option',
    })
    .optional(),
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

export const dateVibesDetailsSchema = z.object({
  idealFirstDate: z.enum(IDEAL_FIRST_DATE_OPTIONS, {
    required_error: 'Please select your ideal first date',
    invalid_type_error: 'Invalid ideal first date option',
  }),
  bestTimeOfDay: z.enum(BEST_TIME_OF_DAY_OPTIONS, {
    required_error: 'Please select your best time of day',
    invalid_type_error: 'Invalid best time of day option',
  }),
  budgetVibe: z.enum(BUDGET_VIBE_OPTIONS, {
    required_error: 'Please select your budget vibe',
    invalid_type_error: 'Invalid budget vibe option',
  }),
  travelDistance: z.enum(TRAVEL_DISTANCE_OPTIONS, {
    required_error: 'Please select how far you will travel',
    invalid_type_error: 'Invalid travel distance option',
  }),
  whoPays: z.enum(WHO_PAYS_OPTIONS, {
    required_error: 'Please select who pays',
    invalid_type_error: 'Invalid who pays option',
  }),
  meetingPlace: z.enum(MEETING_PLACE_OPTIONS, {
    required_error: 'Please select where you like to meet',
    invalid_type_error: 'Invalid meeting place option',
  }),
  readyWithin: z.enum(READY_WITHIN_OPTIONS, {
    required_error: 'Please select when you are ready for a date',
    invalid_type_error: 'Invalid ready within option',
  }),
  perfectFirstDate: sanitizedTextSchema('My perfect first date', 3, 150),
  goToDateSpot: sanitizedTextSchema('My go-to date spot', 2, 120),
  winMeOver: sanitizedTextSchema("You'll win me over if", 3, 150),
});

export const letsChatAboutDetailsSchema = z.object({
  topics: z
    .array(
      z.enum(CHAT_TOPIC_OPTIONS, {
        invalid_type_error: 'Invalid chat topic',
      }),
      { required_error: 'Please select at least 1 topic' }
    )
    .min(1, 'Please select at least 1 topic')
    .max(5, 'You can select up to 5 topics')
    .superRefine((items, ctx) => {
      if (new Set(items).size !== items.length) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Duplicate topics are not allowed',
        });
      }
    }),
  chatPreference: z.enum(CHAT_PREFERENCE_OPTIONS, {
    required_error: 'Please select your chat preference',
    invalid_type_error: 'Invalid chat preference option',
  }),
  replySpeed: z.enum(REPLY_SPEED_OPTIONS, {
    required_error: 'Please select your reply speed',
    invalid_type_error: 'Invalid reply speed option',
  }),
  humor: z.enum(HUMOR_OPTIONS, {
    required_error: 'Please select your humor style',
    invalid_type_error: 'Invalid humor option',
  }),
  askMeAbout: sanitizedTextSchema('Ask me about', 2, 150),
  debateMeOn: sanitizedTextSchema('Debate me on', 2, 150),
  talkForHoursAbout: sanitizedTextSchema('I could talk for hours about', 2, 150),
});

export const mediaPromptsSchema = z.object({
  media: z
    .array(mediaItemSchema, { required_error: 'media is required' })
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
      location: z.boolean({ required_error: 'location permission flag is required' }),
      notifications: z.boolean({
        required_error: 'notifications permission flag is required',
      }),
      camera: z.boolean({ required_error: 'camera permission flag is required' }),
    },
    { required_error: 'permissions object is required' }
  ),
  coordinates: z
    .object({
      latitude: z
        .number({ invalid_type_error: 'latitude must be a number' })
        .min(-90, 'latitude must be between -90 and 90')
        .max(90, 'latitude must be between -90 and 90'),
      longitude: z
        .number({ invalid_type_error: 'longitude must be a number' })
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
    media: mediaPromptsSchema.shape.media.optional(),
    about_me: aboutMeDetailsSchema.optional(),
    date_vibes: dateVibesDetailsSchema.optional(),
    lets_chat_about: letsChatAboutDetailsSchema.optional(),
  })
  .refine(
    (v) =>
      Boolean(v.media || v.about_me || v.date_vibes || v.lets_chat_about),
    { message: 'At least one field must be provided to update' }
  );

export type ProfileEditInput = z.infer<typeof profileEditSchema>;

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
  consentAccepted: z.literal(true, {
    errorMap: () => ({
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
    .string({ required_error: 'Appeal reason is required' })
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

export const intentionsUpdateSchema = z.object({
  intentions: z
    .array(z.enum(ALL_R1_INTENTIONS), {
      required_error: 'Please select at least 1 intention',
    })
    .min(1, 'Please select at least 1 intention')
    .max(
      MAX_INTENTIONS_SELECTION,
      `You can select up to ${MAX_INTENTIONS_SELECTION} intentions`
    )
    .transform((items) => [...new Set(items)]),
});

export type IntentionsUpdateInput = z.infer<typeof intentionsUpdateSchema>;

export const relationshipPreferencesSchema = z.object({
  relationshipStructure: z.enum(RELATIONSHIP_STRUCTURES, {
    required_error: 'Please select your relationship preference',
    invalid_type_error: 'Invalid relationship preference',
  }),
  reciprocalPreferences: z
    .array(z.enum(RELATIONSHIP_STRUCTURES), {
      required_error: 'Please select at least 1 reciprocal preference',
    })
    .min(1, 'Please select at least 1 reciprocal preference')
    .transform((items) => [...new Set(items)]),
});

export type RelationshipPreferencesInput = z.infer<
  typeof relationshipPreferencesSchema
>;
