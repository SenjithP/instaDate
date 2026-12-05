import { z } from 'zod';

export const GENDER_OPTIONS = ['Man', 'Women', 'Others'] as const;
export const INTERESTED_IN_OPTIONS = ['Men', 'Women', 'Everyone'] as const;

export const MIN_AGE_YEARS = 18;
export const MAX_AGE_YEARS = 100;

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
