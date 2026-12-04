import { z } from 'zod';

const normalizePhone = (val: unknown) => {
  if (typeof val !== 'string') return val;
  return val.trim().replace(/[\s()-]+/g, '');
};

const e164PhoneSchema = z.preprocess(
  normalizePhone,
  z
    .string()
    .regex(
      /^\+[1-9]\d{6,14}$/,
      'Enter phone with country code (e.g. +919876543210 or +14155552671)'
    )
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

export const refreshTokenSchema = z.object({
  refreshToken: z.string().trim().min(16, 'Refresh token is required'),
});

export const logoutSchema = z.object({
  refreshToken: z.string().trim().min(16).optional(),
});
