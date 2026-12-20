import { z } from 'zod';

export const GENDER_OPTIONS = ['Man', 'Women', 'Others'] as const;
export type GenderOption = (typeof GENDER_OPTIONS)[number];

export const INTERESTED_IN_OPTIONS = ['Men', 'Women', 'Everyone'] as const;
export type InterestedInOption = (typeof INTERESTED_IN_OPTIONS)[number];

export const MIN_AGE_YEARS = 18;
export const MIN_BIRTH_YEAR = 1900;

const NAME_ALLOWED_REGEX = /^[\p{L}\s'-]+$/u;

/**
 * Calculates exact age in full years for a given birth date using UTC.
 */
export function calculateAge(dob: Date, referenceDate: Date = new Date()): number {
  let age = referenceDate.getUTCFullYear() - dob.getUTCFullYear();
  const monthDiff = referenceDate.getUTCMonth() - dob.getUTCMonth();
  if (monthDiff < 0 || (monthDiff === 0 && referenceDate.getUTCDate() < dob.getUTCDate())) {
    age -= 1;
  }
  return age;
}

/**
 * Earliest selectable date of birth (Jan 1, 1900 UTC — no 100-year max-age cap).
 */
export function getMinBirthDate(): Date {
  return new Date(Date.UTC(MIN_BIRTH_YEAR, 0, 1));
}

/**
 * Latest selectable date in the picker (today UTC, preventing future dates).
 */
export function getMaxSelectableDate(referenceDate: Date = new Date()): Date {
  return new Date(Date.UTC(
    referenceDate.getUTCFullYear(),
    referenceDate.getUTCMonth(),
    referenceDate.getUTCDate()
  ));
}

/**
 * Default initial date shown when opening the date picker (18 years ago, UTC).
 */
export function getDefaultPickerDate(referenceDate: Date = new Date()): Date {
  return new Date(Date.UTC(
    referenceDate.getUTCFullYear() - MIN_AGE_YEARS,
    referenceDate.getUTCMonth(),
    referenceDate.getUTCDate()
  ));
}

/**
 * Formats a Date in UTC for display in the pill input (e.g., "15 May 2002").
 */
export function formatBirthDate(date: Date): string {
  return date.toLocaleDateString('en-US', {
    timeZone: 'UTC',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function toUtcIsoDateString(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function requiredSelection<T>(
  schema: z.ZodType<T, Awaited<T>>,
  requiredMessage: string
) {
  return z
    .custom<T | undefined>((val) => val !== undefined, {
      message: requiredMessage,
    })
    .transform((val) => val as T)
    .pipe(schema);
}

export const profileSetupSchema = z.object({
  name: z
    .string({ error: 'Name is required' })
    .transform((val) => val.trim())
    .pipe(
      z
        .string()
        .min(1, 'Name is required')
        .min(2, 'Name must be at least 2 characters')
        .max(50, 'Name must be 50 characters or fewer')
        .regex(
          NAME_ALLOWED_REGEX,
          'Name can only contain letters, spaces, hyphens, and apostrophes'
        )
    ),

  dateOfBirth: requiredSelection(
    z
      .date({ error: 'Date of birth is required' })
      .refine((date) => !Number.isNaN(date.getTime()), {
        message: 'Please select a valid date of birth',
      })
      .refine(
        (date) => {
          const today = getMaxSelectableDate();
          const normalizedUtc = Date.UTC(
            date.getUTCFullYear(),
            date.getUTCMonth(),
            date.getUTCDate()
          );
          return normalizedUtc < today.getTime();
        },
        {
          message: 'Date of birth must be in the past',
        }
      ),
    'Date of birth is required'
  ),

  gender: requiredSelection(
    z.enum(GENDER_OPTIONS, {
      error: 'Please select your gender',
    }),
    'Please select your gender'
  ),

  interestedIn: requiredSelection(
    z.enum(INTERESTED_IN_OPTIONS, {
      error: 'Please select who you are interested in',
    }),
    'Please select who you are interested in'
  ),
});

export type ProfileSetupFormValues = z.input<typeof profileSetupSchema>;
export type ProfileSetupFormOutput = z.infer<typeof profileSetupSchema>;

export interface CompletedProfileData {
  name: string;
  dateOfBirth: string;
  gender: GenderOption;
  showGenderOnProfile?: boolean;
  interestedIn: InterestedInOption;
}

export function toCompletedProfileData(
  values: ProfileSetupFormOutput
): CompletedProfileData {
  return {
    name: values.name,
    dateOfBirth: toUtcIsoDateString(values.dateOfBirth),
    gender: values.gender,
    interestedIn: values.interestedIn,
  };
}
