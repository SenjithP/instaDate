import { z } from 'zod';

export const GENDER_OPTIONS = ['Man', 'Women', 'Others'] as const;
export type GenderOption = (typeof GENDER_OPTIONS)[number];

export const SHOW_GENDER_OPTIONS = ['Yes', 'No'] as const;
export type ShowGenderOption = (typeof SHOW_GENDER_OPTIONS)[number];

export const INTERESTED_IN_OPTIONS = ['Men', 'Women', 'Everyone'] as const;
export type InterestedInOption = (typeof INTERESTED_IN_OPTIONS)[number];

export const MIN_AGE_YEARS = 18;
export const MAX_AGE_YEARS = 100;

const NAME_ALLOWED_REGEX = /^[\p{L}\s'-]+$/u;

/**
 * Calculates exact age in full years for a given birth date.
 */
export function calculateAge(dob: Date, referenceDate: Date = new Date()): number {
  let age = referenceDate.getFullYear() - dob.getFullYear();
  const monthDiff = referenceDate.getMonth() - dob.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && referenceDate.getDate() < dob.getDate())) {
    age -= 1;
  }
  return age;
}

/**
 * Earliest selectable date of birth (100 years ago from today).
 */
export function getMinBirthDate(referenceDate: Date = new Date()): Date {
  return new Date(
    referenceDate.getFullYear() - MAX_AGE_YEARS,
    referenceDate.getMonth(),
    referenceDate.getDate()
  );
}

/**
 * Latest selectable date in the picker (today, preventing future dates).
 */
export function getMaxSelectableDate(referenceDate: Date = new Date()): Date {
  return new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );
}

/**
 * Default initial date shown when opening the date picker (18 years ago).
 */
export function getDefaultPickerDate(referenceDate: Date = new Date()): Date {
  return new Date(
    referenceDate.getFullYear() - MIN_AGE_YEARS,
    referenceDate.getMonth(),
    referenceDate.getDate()
  );
}

/**
 * Formats a Date for display in the pill input (e.g., "15 May 2002").
 */
export function formatBirthDate(date: Date): string {
  return date.toLocaleDateString('en-US', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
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
          const normalized = new Date(
            date.getFullYear(),
            date.getMonth(),
            date.getDate()
          );
          return normalized < today;
        },
        {
          message: 'Date of birth must be in the past',
        }
      )
      .refine((date) => calculateAge(date) >= MIN_AGE_YEARS, {
        message: `You must be at least ${MIN_AGE_YEARS} years old`,
      })
      .refine((date) => calculateAge(date) <= MAX_AGE_YEARS, {
        message: `Age must be ${MAX_AGE_YEARS} years or younger`,
      }),
    'Date of birth is required'
  ),

  gender: requiredSelection(
    z.enum(GENDER_OPTIONS, {
      error: 'Please select your gender',
    }),
    'Please select your gender'
  ),

  showGender: requiredSelection(
    z.enum(SHOW_GENDER_OPTIONS, {
      error: 'Please choose whether to show your gender',
    }),
    'Please choose whether to show your gender'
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
  showGenderOnProfile: boolean;
  interestedIn: InterestedInOption;
}

export function toCompletedProfileData(
  values: ProfileSetupFormOutput
): CompletedProfileData {
  return {
    name: values.name,
    dateOfBirth: values.dateOfBirth.toISOString().split('T')[0],
    gender: values.gender,
    showGenderOnProfile: values.showGender === 'Yes',
    interestedIn: values.interestedIn,
  };
}
