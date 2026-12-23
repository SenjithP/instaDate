import 'dotenv/config';
import { z } from 'zod';
import { isPublicHttpsUrl } from '../utils/publicUrl.js';

const emptyToUndefined = (val: unknown) => {
  if (typeof val === 'string' && val.trim() === '') {
    return undefined;
  }
  return val;
};

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    CORS_ORIGINS: z.string().default('*'),
    MONITORING_TOKEN: z.preprocess(emptyToUndefined, z.string().min(32).optional()),
    REQUEST_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(15000),

    AUTH_MOCK_MODE: z
      .string()
      .optional()
      .transform((val) => val === 'true'),
    MOCK_OTP_CODE: z
      .string()
      .regex(/^\d{6}$/)
      .default('123456'),

    JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
    JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
    JWT_ACCESS_TTL: z.string().default('15m'),
    JWT_REFRESH_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(30),

    MONGODB_URI: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
    MONGODB_MAX_POOL_SIZE: z.coerce.number().int().min(1).max(200).default(20),
    MONGODB_MIN_POOL_SIZE: z.coerce.number().int().min(0).max(50).default(2),
    AUTO_SYNC_INDEXES_ON_STARTUP: z
      .string()
      .optional()
      .transform((val) => (val === undefined ? undefined : val === 'true')),

    REDIS_URL: z.preprocess(emptyToUndefined, z.string().url().optional()),

    FIREBASE_PROJECT_ID: z.preprocess(emptyToUndefined, z.string().optional()),
    FIREBASE_CLIENT_EMAIL: z.preprocess(emptyToUndefined, z.string().optional()),
    FIREBASE_PRIVATE_KEY: z.preprocess(
      emptyToUndefined,
      z
        .string()
        .transform((val) => val.replace(/\\n/g, '\n'))
        .optional()
    ),

    WHATSAPP_API_TOKEN: z.preprocess(emptyToUndefined, z.string().optional()),
    WHATSAPP_PHONE_NUMBER_ID: z.preprocess(emptyToUndefined, z.string().optional()),
    WHATSAPP_OTP_TEMPLATE_NAME: z.string().default('auth_otp'),
    WHATSAPP_OTP_TEMPLATE_LANG: z.string().default('en_US'),
    WHATSAPP_OTP_HAS_COPY_BUTTON: z
      .string()
      .optional()
      .transform((val) => val !== 'false'),
    WHATSAPP_API_VERSION: z.string().default('v22.0'),

    SMTP_HOST: z.preprocess(emptyToUndefined, z.string().optional()),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
    SMTP_USER: z.preprocess(emptyToUndefined, z.string().optional()),
    SMTP_PASS: z.preprocess(emptyToUndefined, z.string().optional()),
    SMTP_FROM: z.preprocess(emptyToUndefined, z.string().optional()),
    PASSWORD_RESET_TTL_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),
    PASSWORD_RESET_URL_BASE: z.preprocess(
      emptyToUndefined,
      z.string().min(1).default('meetnow://reset-password')
    ),

    TWILIO_ACCOUNT_SID: z.preprocess(emptyToUndefined, z.string().optional()),
    TWILIO_AUTH_TOKEN: z.preprocess(emptyToUndefined, z.string().optional()),
    TWILIO_MESSAGING_SERVICE_SID: z.preprocess(emptyToUndefined, z.string().optional()),
    TWILIO_FROM_NUMBER: z.preprocess(emptyToUndefined, z.string().optional()),

    STORAGE_PROVIDER: z.enum(['cloudinary']).default('cloudinary'),
    CLOUDINARY_CLOUD_NAME: z.preprocess(emptyToUndefined, z.string().optional()),
    CLOUDINARY_API_KEY: z.preprocess(emptyToUndefined, z.string().optional()),
    CLOUDINARY_API_SECRET: z.preprocess(emptyToUndefined, z.string().optional()),
    MEDIA_UPLOAD_SIGNATURE_TTL_SECONDS: z.coerce.number().int().min(30).max(3600).default(300),
    MEDIA_MAX_IMAGE_SIZE_MB: z.coerce.number().int().min(1).max(50).default(10),
    MEDIA_MAX_VIDEO_SIZE_MB: z.coerce.number().int().min(1).max(200).default(50),

    // Live Photo Verification
    FACE_VERIFICATION_PROVIDER: z
      .enum(['local', 'faceplusplus', 'rekognition'])
      .default('local'),
    FACE_MATCH_THRESHOLD: z.coerce.number().min(0.1).max(0.99).default(0.75),
    FACE_MIN_MATCHED_PHOTOS: z.coerce.number().int().min(1).max(4).default(1),
    VERIFICATION_MAX_ATTEMPTS_PER_HOUR: z.coerce.number().int().min(1).max(100).default(5),
    FACEPLUSPLUS_API_KEY: z.preprocess(emptyToUndefined, z.string().optional()),
    FACEPLUSPLUS_API_SECRET: z.preprocess(emptyToUndefined, z.string().optional()),
    AWS_REGION: z.preprocess(emptyToUndefined, z.string().optional()),
    AWS_ACCESS_KEY_ID: z.preprocess(emptyToUndefined, z.string().optional()),
    AWS_SECRET_ACCESS_KEY: z.preprocess(emptyToUndefined, z.string().optional()),

    // Proximity Instant Dating & SOS
    GOOGLE_PLACES_API_KEY: z.preprocess(emptyToUndefined, z.string().optional()),
    GOOGLE_MAPS_ROUTES_API_KEY: z.preprocess(emptyToUndefined, z.string().optional()),
    SOS_TRACKING_BASE_URL: z.preprocess(
      emptyToUndefined,
      z.string().url().default('http://localhost:4000')
    ),

    // Compass sharing duration (minutes)
    COMPASS_SHARE_DURATION_MINUTES: z.coerce.number().int().min(1).max(1440).default(60),

    // Phase 4: Age Verification (Didit) & Appeals Moderation
    DIDIT_API_KEY: z.preprocess(emptyToUndefined, z.string().optional()),
    DIDIT_WEBHOOK_SECRET: z.preprocess(emptyToUndefined, z.string().optional()),
    DIDIT_WEBHOOK_SECRET_PREVIOUS: z.preprocess(emptyToUndefined, z.string().optional()),
    DIDIT_ID_WORKFLOW_ID: z.preprocess(emptyToUndefined, z.string().optional()),
    DIDIT_WORKFLOW_ID: z.preprocess(emptyToUndefined, z.string().optional()),
    DIDIT_API_BASE_URL: z.preprocess(
      emptyToUndefined,
      z.string().url().default('https://verification.didit.me')
    ),
    DIDIT_CALLBACK_URL: z.preprocess(emptyToUndefined, z.string().optional()),
    MODERATOR_API_SECRET: z.preprocess(emptyToUndefined, z.string().optional()),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === 'production' && data.AUTH_MOCK_MODE) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['AUTH_MOCK_MODE'],
        message: 'AUTH_MOCK_MODE=true is strictly forbidden when NODE_ENV=production',
      });
    }
    if ((data.NODE_ENV === 'production' || !data.AUTH_MOCK_MODE) && !data.MONGODB_URI) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['MONGODB_URI'],
        message: 'MONGODB_URI is required when NODE_ENV=production or AUTH_MOCK_MODE=false',
      });
    }
    if (data.NODE_ENV === 'production') {
      for (const field of ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET'] as const) {
        const secret = data[field].trim();
        if (secret.length < 32 || /^(your[_-]|replace[_-]|change[-_]?me|example|placeholder)/i.test(secret) ||
            new Set(secret).size < 8 || data.JWT_ACCESS_SECRET === data.JWT_REFRESH_SECRET) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, path: [field],
            message: 'Production requires independent randomly generated signing keys.' });
        }
      }
      const origins = data.CORS_ORIGINS.split(',')
        .map((o) => o.trim())
        .filter(Boolean);
      if (origins.length === 0 || origins.includes('*')) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['CORS_ORIGINS'],
          message: 'CORS_ORIGINS must specify explicit allowed origins (not "*") when NODE_ENV=production',
        });
      }
      if (!isPublicHttpsUrl(data.SOS_TRACKING_BASE_URL, { requireOriginOnly: true })) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['SOS_TRACKING_BASE_URL'],
          message: 'SOS_TRACKING_BASE_URL must be a valid public HTTPS origin (no path/query/credentials) when NODE_ENV=production',
        });
      }
      if (data.DIDIT_CALLBACK_URL && !isPublicHttpsUrl(data.DIDIT_CALLBACK_URL)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['DIDIT_CALLBACK_URL'],
          message: 'DIDIT_CALLBACK_URL must be a valid public HTTPS URL when NODE_ENV=production',
        });
      }
      if (!isPublicHttpsUrl(data.DIDIT_API_BASE_URL, { requireOriginOnly: true })) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['DIDIT_API_BASE_URL'],
          message: 'DIDIT_API_BASE_URL must be a valid public HTTPS origin when NODE_ENV=production',
        });
      }
    }
  });

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

const PLACEHOLDER_SECRETS = new Set([
  'your_cloud_name_here',
  'your_api_key_here',
  'your_api_secret_here',
  'your_didit_api_key_here',
  'your_didit_webhook_secret_here',
  'your_didit_workflow_id_here',
  'your_didit_id_workflow_id_here',
  'your_moderator_api_secret_here',
]);

export function isConfiguredSecret(value: string | undefined): boolean {
  return Boolean(value && value.trim().length > 0 && !PLACEHOLDER_SECRETS.has(value.trim()));
}

const hasCloudinary =
  isConfiguredSecret(parsed.data.CLOUDINARY_CLOUD_NAME) &&
  isConfiguredSecret(parsed.data.CLOUDINARY_API_KEY) &&
  isConfiguredSecret(parsed.data.CLOUDINARY_API_SECRET);

if (!hasCloudinary) {
  console.warn(
    '[env] Cloudinary credentials are missing or using placeholder values; /api/v1/profile/media/upload-signature will return 503 until configured.'
  );
}

const hasDidit =
  isConfiguredSecret(parsed.data.DIDIT_API_KEY) &&
  isConfiguredSecret(parsed.data.DIDIT_WEBHOOK_SECRET) &&
  isConfiguredSecret(parsed.data.DIDIT_WORKFLOW_ID) &&
  isConfiguredSecret(parsed.data.DIDIT_ID_WORKFLOW_ID) &&
  parsed.data.DIDIT_WORKFLOW_ID !== parsed.data.DIDIT_ID_WORKFLOW_ID;

if (!hasDidit) {
  console.warn(
    '[env] Didit credentials are missing or using placeholder values; age verification will fail closed with 503 until configured.'
  );
}

export const env = {
  ...parsed.data,
  isProduction: parsed.data.NODE_ENV === 'production',
  isMockMode:
    parsed.data.NODE_ENV === 'test'
      ? parsed.data.AUTH_MOCK_MODE
      : parsed.data.NODE_ENV !== 'production' &&
        !parsed.data.MONGODB_URI &&
        parsed.data.AUTH_MOCK_MODE,
  hasDatabase: Boolean(parsed.data.MONGODB_URI),
  autoSyncIndexesOnStartup:
    parsed.data.AUTO_SYNC_INDEXES_ON_STARTUP ?? parsed.data.NODE_ENV === 'production',
  hasRedis: Boolean(parsed.data.REDIS_URL),
  hasFirebaseAdmin: Boolean(
    parsed.data.FIREBASE_PROJECT_ID &&
      parsed.data.FIREBASE_CLIENT_EMAIL &&
      parsed.data.FIREBASE_PRIVATE_KEY
  ),
  hasSmtp: Boolean(
    parsed.data.SMTP_HOST && parsed.data.SMTP_USER && parsed.data.SMTP_PASS
  ),
  hasSms: Boolean(
    parsed.data.TWILIO_ACCOUNT_SID && parsed.data.TWILIO_AUTH_TOKEN && parsed.data.TWILIO_MESSAGING_SERVICE_SID
  ),
  hasWhatsApp: Boolean(
    parsed.data.WHATSAPP_API_TOKEN && parsed.data.WHATSAPP_PHONE_NUMBER_ID
  ),
  hasCloudinary,
  hasDidit,
  hasModeratorSecret: isConfiguredSecret(parsed.data.MODERATOR_API_SECRET),
} as const;
