import { env, isConfiguredSecret } from '../config/env.js';
import { isPublicHttpsUrl } from '../utils/publicUrl.js';

export interface ProductionCheckItem {
  key: string;
  mandatory: boolean;
  configured: boolean;
  detail: string;
}

export interface ProductionPreflightReport {
  ok: boolean;
  checks: ProductionCheckItem[];
}

function isNonPlaceholder(value: string | undefined): boolean {
  if (!isConfiguredSecret(value)) return false;
  const trimmed = value!.trim();
  return !/^(your-|placeholder|changeme|example|test-)/i.test(trimmed);
}

export function evaluateProductionConfig(
  sourceEnv: NodeJS.ProcessEnv = process.env
): ProductionPreflightReport {
  const diditWorkflow = sourceEnv.DIDIT_WORKFLOW_ID?.trim();
  const diditIdWorkflow = sourceEnv.DIDIT_ID_WORKFLOW_ID?.trim();
  const diditBaseUrl = sourceEnv.DIDIT_API_BASE_URL?.trim() || 'https://verification.didit.me';
  const diditCallbackUrl = sourceEnv.DIDIT_CALLBACK_URL?.trim();
  const diditConfigured =
    isNonPlaceholder(sourceEnv.DIDIT_API_KEY) &&
    isNonPlaceholder(sourceEnv.DIDIT_WEBHOOK_SECRET) &&
    isNonPlaceholder(diditWorkflow) &&
    isNonPlaceholder(diditIdWorkflow) &&
    diditWorkflow !== diditIdWorkflow &&
    isPublicHttpsUrl(diditBaseUrl, { requireOriginOnly: true }) &&
    isPublicHttpsUrl(diditCallbackUrl);

  const safetyUrlConfigured = isPublicHttpsUrl(sourceEnv.SOS_TRACKING_BASE_URL, {
    requireOriginOnly: true,
  });

  const twilioConfigured =
    isNonPlaceholder(sourceEnv.TWILIO_ACCOUNT_SID) &&
    isNonPlaceholder(sourceEnv.TWILIO_AUTH_TOKEN) &&
    isNonPlaceholder(sourceEnv.TWILIO_MESSAGING_SERVICE_SID);

  const whatsappConfigured =
    isNonPlaceholder(sourceEnv.WHATSAPP_API_TOKEN) &&
    isNonPlaceholder(sourceEnv.WHATSAPP_PHONE_NUMBER_ID);

  const jwtAccess = sourceEnv.JWT_ACCESS_SECRET?.trim() ?? '';
  const jwtRefresh = sourceEnv.JWT_REFRESH_SECRET?.trim() ?? '';
  const jwtConfigured =
    isNonPlaceholder(jwtAccess) &&
    isNonPlaceholder(jwtRefresh) &&
    jwtAccess.length >= 32 &&
    jwtRefresh.length >= 32 &&
    jwtAccess !== jwtRefresh;

  const moderatorSecret = sourceEnv.MODERATOR_API_SECRET?.trim() ?? '';
  const moderatorConfigured =
    isNonPlaceholder(moderatorSecret) && moderatorSecret.length >= 32;

  const checks: ProductionCheckItem[] = [
    {
      key: 'NODE_ENV',
      mandatory: true,
      configured: sourceEnv.NODE_ENV === 'production',
      detail: `NODE_ENV=${sourceEnv.NODE_ENV ?? 'unset'}`,
    },
    {
      key: 'AUTH_MOCK_MODE',
      mandatory: true,
      configured: (sourceEnv.AUTH_MOCK_MODE ?? 'false').toLowerCase() === 'false',
      detail: `AUTH_MOCK_MODE=${sourceEnv.AUTH_MOCK_MODE ?? 'unset'}`,
    },
    {
      key: 'MONGODB_URI',
      mandatory: true,
      configured: isNonPlaceholder(sourceEnv.MONGODB_URI),
      detail: isNonPlaceholder(sourceEnv.MONGODB_URI) ? 'Configured' : 'Missing or placeholder',
    },
    {
      key: 'JWT_SIGNING_KEYS',
      mandatory: true,
      configured: jwtConfigured,
      detail: jwtConfigured
        ? 'Configured'
        : 'Requires distinct non-placeholder JWT_ACCESS_SECRET and JWT_REFRESH_SECRET (>= 32 chars)',
    },
    {
      key: 'REDIS_URL',
      mandatory: true,
      configured: isNonPlaceholder(sourceEnv.REDIS_URL),
      detail: isNonPlaceholder(sourceEnv.REDIS_URL) ? 'Configured' : 'Missing or placeholder',
    },
    {
      key: 'CLOUDINARY',
      mandatory: true,
      configured:
        isNonPlaceholder(sourceEnv.CLOUDINARY_CLOUD_NAME) &&
        isNonPlaceholder(sourceEnv.CLOUDINARY_API_KEY) &&
        isNonPlaceholder(sourceEnv.CLOUDINARY_API_SECRET),
      detail:
        isNonPlaceholder(sourceEnv.CLOUDINARY_CLOUD_NAME) &&
        isNonPlaceholder(sourceEnv.CLOUDINARY_API_KEY) &&
        isNonPlaceholder(sourceEnv.CLOUDINARY_API_SECRET)
          ? 'Configured'
          : 'Missing or placeholder Cloudinary credentials',
    },
    {
      key: 'SMTP_EMAIL',
      mandatory: true,
      configured:
        isNonPlaceholder(sourceEnv.SMTP_HOST) &&
        isNonPlaceholder(sourceEnv.SMTP_USER) &&
        isNonPlaceholder(sourceEnv.SMTP_PASS),
      detail:
        isNonPlaceholder(sourceEnv.SMTP_HOST) &&
        isNonPlaceholder(sourceEnv.SMTP_USER) &&
        isNonPlaceholder(sourceEnv.SMTP_PASS)
          ? 'Configured'
          : 'Missing or placeholder SMTP credentials',
    },
    {
      key: 'GOOGLE_PLACES_AND_ROUTES',
      mandatory: true,
      configured:
        isNonPlaceholder(sourceEnv.GOOGLE_PLACES_API_KEY) &&
        isNonPlaceholder(sourceEnv.GOOGLE_MAPS_ROUTES_API_KEY),
      detail:
        isNonPlaceholder(sourceEnv.GOOGLE_PLACES_API_KEY) &&
        isNonPlaceholder(sourceEnv.GOOGLE_MAPS_ROUTES_API_KEY)
          ? 'Configured'
          : 'Missing or placeholder Google Places/Routes API keys',
    },
    {
      key: 'DIDIT_AGE_VERIFICATION',
      mandatory: true,
      configured: diditConfigured,
      detail: diditConfigured
        ? 'Configured'
        : 'Requires non-placeholder DIDIT_API_KEY, DIDIT_WEBHOOK_SECRET, distinct DIDIT_WORKFLOW_ID / DIDIT_ID_WORKFLOW_ID, and public HTTPS DIDIT_CALLBACK_URL / DIDIT_API_BASE_URL',
    },
    {
      key: 'SAFETY_TRACKING_BASE_URL',
      mandatory: true,
      configured: safetyUrlConfigured,
      detail: safetyUrlConfigured
        ? 'Configured'
        : 'Requires public HTTPS SOS_TRACKING_BASE_URL for SOS, contact opt-in, and shared date links',
    },
    {
      key: 'TWILIO_SMS',
      mandatory: true,
      configured: twilioConfigured,
      detail: twilioConfigured
        ? 'Configured'
        : 'Requires TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_MESSAGING_SERVICE_SID',
    },
    {
      key: 'WHATSAPP_OTP',
      mandatory: true,
      configured: whatsappConfigured,
      detail: whatsappConfigured
        ? 'Configured'
        : 'Requires WHATSAPP_API_TOKEN and WHATSAPP_PHONE_NUMBER_ID',
    },
    {
      key: 'FIREBASE_ADMIN',
      mandatory: true,
      configured:
        isNonPlaceholder(sourceEnv.FIREBASE_PROJECT_ID) &&
        isNonPlaceholder(sourceEnv.FIREBASE_CLIENT_EMAIL) &&
        isNonPlaceholder(sourceEnv.FIREBASE_PRIVATE_KEY),
      detail:
        isNonPlaceholder(sourceEnv.FIREBASE_PROJECT_ID) &&
        isNonPlaceholder(sourceEnv.FIREBASE_CLIENT_EMAIL) &&
        isNonPlaceholder(sourceEnv.FIREBASE_PRIVATE_KEY)
          ? 'Configured'
          : 'Missing or placeholder Firebase Admin credentials',
    },
    {
      key: 'MODERATOR_API_SECRET',
      mandatory: true,
      configured: moderatorConfigured,
      detail: moderatorConfigured
        ? 'Configured'
        : 'Missing or placeholder MODERATOR_API_SECRET (>= 32 chars)',
    },
  ];

  const ok = checks.every((c) => !c.mandatory || c.configured);
  return { ok, checks };
}

export function evaluateReleaseConfig(source = process.env): ProductionPreflightReport {
  const { checks } = evaluateProductionConfig(source);
  function requireLink(key: string, valid: (url: URL) => boolean) {
    let configured = false;
    try {
      const url = new URL(source[key]?.trim() ?? '');
      configured = !url.username && !url.password && !url.port &&
        (key === 'PASSWORD_RESET_URL_BASE' || url.protocol === 'https:') && valid(url);
    } catch {
      // Never include the supplied value in logs.
    }
    checks.push({ key, configured, mandatory: true, detail: configured ? 'Configured' : 'Missing or invalid link' });
  }
  requireLink('STORE_URL_IOS', url =>
    url.origin === 'https://apps.apple.com' && /\/id[1-9]\d*\/?$/.test(url.pathname));
  requireLink('STORE_URL_ANDROID', url =>
    url.origin === 'https://play.google.com' && url.pathname === '/store/apps/details' &&
    /^[a-zA-Z]\w*(\.[a-zA-Z]\w*)+$/.test(url.searchParams.get('id') ?? ''));
  requireLink('STORE_URL_WEB', url =>
    ['https://meetnow.app', 'https://www.meetnow.app'].includes(url.origin));
  requireLink('PASSWORD_RESET_URL_BASE', url =>
    !url.search && !url.hash && (url.protocol === 'https:'
      ? isPublicHttpsUrl(url.href)
      : /^[a-z][a-z0-9+.-]*:\/\/reset-password\/?$/i.test(url.href) &&
        !['http:', 'file:', 'javascript:', 'data:'].includes(url.protocol)));
  return { checks, ok: checks.every(c => !c.mandatory || c.configured) };
}

const isDirect =
  Boolean(process.argv[1]) &&
  (process.argv[1]!.endsWith('verifyProductionConfig.ts') ||
    process.argv[1]!.endsWith('verifyProductionConfig.js'));

if (isDirect) {
  const report = evaluateReleaseConfig();
  console.log(JSON.stringify({ env: env.NODE_ENV, ...report }, null, 2));
  if (!report.ok) {
    process.exitCode = 1;
  }
}
