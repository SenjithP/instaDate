import { z } from 'zod';

const normalizePhone = (val: unknown) => {
  if (typeof val !== 'string') return val;
  return val.trim().replace(/[\s()-]+/g, '');
};

const COUNTRY_NATIONAL_LENGTHS: Array<{ prefix: string; lengths: number[]; firstDigit?: RegExp }> = [
  { prefix: '+91', lengths: [10], firstDigit: /^[6-9]/ },
  { prefix: '+1', lengths: [10] },
  { prefix: '+44', lengths: [10] },
  { prefix: '+61', lengths: [9] },
  { prefix: '+65', lengths: [8] },
  { prefix: '+971', lengths: [9] },
  { prefix: '+49', lengths: [10, 11] },
  { prefix: '+33', lengths: [9] },
];

export function isValidCountryAwareE164(phone: string): boolean {
  if (!/^\+[1-9]\d{6,14}$/.test(phone)) return false;
  for (const rule of COUNTRY_NATIONAL_LENGTHS) {
    if (phone.startsWith(rule.prefix)) {
      const national = phone.slice(rule.prefix.length);
      if (!rule.lengths.includes(national.length)) return false;
      if (rule.firstDigit && !rule.firstDigit.test(national)) return false;
      return true;
    }
  }
  // General E.164 minimum length safeguard for other country codes
  return phone.length >= 9 && phone.length <= 16;
}

const e164PhoneSchema = z.preprocess(
  normalizePhone,
  z
    .string()
    .regex(
      /^\+[1-9]\d{6,14}$/,
      'Enter phone with country code (e.g. +919876543210 or +14155552671)'
    )
    .refine(isValidCountryAwareE164, 'Enter a valid phone number for the selected country code')
);

const otpCodeSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/, 'Verification code must be 6 digits');

export const emailRegisterSchema = z.object({
  email: z.string().trim().email('Invalid email address').toLowerCase(),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password is too long'),
  displayName: z.string().trim().min(1).max(80).optional(),
});

export const emailLoginSchema = z.object({
  email: z.string().trim().email('Invalid email address').toLowerCase(),
  password: z.string().min(1, 'Password is required').max(128),
});

export const emailRequestOtpSchema = z.object({
  email: z.string().trim().email('Invalid email address').toLowerCase(),
});

export const emailVerifyOtpSchema = z.object({
  email: z.string().trim().email('Invalid email address').toLowerCase(),
  code: otpCodeSchema,
});

export const appleSignInSchema = z.object({
  idToken: z.string().trim().min(10).max(8192),
});

export const googleSignInSchema = z.object({
  idToken: z.string().trim().min(10, 'Google ID token is required'),
});

export const whatsappRequestOtpSchema = z.object({
  phone: e164PhoneSchema,
});

export const whatsappVerifyOtpSchema = z.object({
  phone: e164PhoneSchema,
  code: otpCodeSchema,
});

export const phoneRequestOtpSchema = z.object({
  phone: e164PhoneSchema,
});

export const phoneVerifyOtpSchema = z.object({
  phone: e164PhoneSchema,
  code: otpCodeSchema,
});

export const refreshTokenSchema = z.object({
  refreshToken: z.string().trim().min(16, 'Refresh token is required'),
});

export const logoutSchema = z.object({
  refreshToken: z.string().trim().min(16).optional(),
});

export const passwordRequestResetSchema = z.object({
  email: z.string().trim().email('Invalid email address').toLowerCase(),
});

export const passwordResetValidateSchema = z.object({
  token: z.string().trim().min(16, 'Invalid or missing password reset link'),
});

export const passwordResetSchema = z
  .object({
    token: z.string().trim().min(16, 'Invalid or missing password reset link'),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .max(128, 'Password is too long')
      .optional(),
    newPassword: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .max(128, 'Password is too long')
      .optional(),
    confirmPassword: z.string().optional(),
  })
  .refine((v) => Boolean(v.password || v.newPassword), {
    message: 'Password must be at least 8 characters',
    path: ['password'],
  })
  .refine(
    (v) => {
      if (v.confirmPassword === undefined) return true;
      return (v.password ?? v.newPassword) === v.confirmPassword;
    },
    {
      message: 'Passwords do not match',
      path: ['confirmPassword'],
    }
  );

export const reauthRequestOtpSchema = z.object({
  action: z.enum(['EXPORT_DATA', 'DELETE_ACCOUNT']),
});

export const reauthenticateSchema = z.object({
  action: z.enum(['EXPORT_DATA', 'DELETE_ACCOUNT']),
  password: z.string().min(1).max(128).optional(),
  otpCode: z.string().trim().min(4).max(12).optional(),
  googleIdToken: z.string().trim().min(1).optional(),
});
