import type { IncomingMessage, ServerResponse } from 'node:http';
import { AsyncLocalStorage } from 'node:async_hooks';
import pino from 'pino';
import { pinoHttp } from 'pino-http';
import { env } from './env.js';

const SENSITIVE_QUERY_KEYS = new Set([
  'token',
  'trackingtoken',
  'shareid',
  'consenttoken',
  'confirmurl',
  'phone',
  'code',
  'otp',
  'lat',
  'lng',
  'latitude',
  'longitude',
]);

export function redactUrlForLog(rawUrl: string | undefined): string | undefined {
  if (!rawUrl) return rawUrl;
  let sanitized = rawUrl
    .replace(/(\/sos\/live\/)([^/?#]+)/gi, '$1[REDACTED]')
    .replace(/(\/share-date\/)([^/?#]+)/gi, '$1[REDACTED]')
    .replace(/(\/safety\/share\/)([^/?#]+)/gi, '$1[REDACTED]')
    .replace(/(\/emergency-contact\/confirm\/)([^/?#]+)/gi, '$1[REDACTED]')
    .replace(/(\/trusted-contacts\/confirm\/)([^/?#]+)/gi, '$1[REDACTED]');

  const qIdx = sanitized.indexOf('?');
  if (qIdx !== -1) {
    const base = sanitized.slice(0, qIdx);
    const query = sanitized.slice(qIdx + 1);
    const params = new URLSearchParams(query);
    let mutated = false;
    for (const key of params.keys()) {
      if (SENSITIVE_QUERY_KEYS.has(key.toLowerCase())) {
        params.set(key, '[REDACTED]');
        mutated = true;
      }
    }
    if (mutated) {
      sanitized = `${base}?${params.toString()}`;
    }
  }
  return sanitized;
}

export const LOG_REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
  'key',
  'email',
  'shareId',
  'rawBody',
  'userId',
  'peerId',
  'ownerUserId',
  'matchId',
  'dateId',
  'target',
  '*.email',
  '*.shareId',
  '*.userId',
  'password',
  'passwordHash',
  'otp',
  'code',
  'token',
  'trackingToken',
  'consentToken',
  'confirmUrl',
  'devConfirmUrl',
  'accessToken',
  'refreshToken',
  'idToken',
  'secret',
  'phone',
  'phoneE164',
  'toPhone',
  'contactPhone',
  'liveTrackingUrl',
  'coordinates',
  'lat',
  'lng',
  'latestLat',
  'latestLng',
  '*.password',
  '*.passwordHash',
  '*.otp',
  '*.code',
  '*.token',
  '*.trackingToken',
  '*.consentToken',
  '*.confirmUrl',
  '*.devConfirmUrl',
  '*.accessToken',
  '*.refreshToken',
  '*.idToken',
  '*.secret',
  '*.phone',
  '*.phoneE164',
  '*.toPhone',
  '*.contactPhone',
  '*.liveTrackingUrl',
  '*.coordinates',
  '*.lat',
  '*.lng',
  '*.latestLat',
  '*.latestLng',
];

export function summarizeErrorForLog(err: unknown): {
  errorType: string;
  errorCode?: string;
} {
  const errorType =
    err instanceof Error
      ? err.name || 'Error'
      : err && typeof err === 'object' && 'name' in err
        ? String((err as { name?: unknown }).name)
        : typeof err;
  const rawCode =
    err && typeof err === 'object' && 'code' in err
      ? (err as { code?: unknown }).code
      : undefined;
  const errorCode =
    typeof rawCode === 'string' || typeof rawCode === 'number'
      ? String(rawCode)
      : undefined;
  return {
    errorType,
    ...(errorCode ? { errorCode } : {}),
  };
}

export const requestContext = new AsyncLocalStorage<string>();

export const logger = pino({
  mixin() {
    const requestId = requestContext.getStore();
    return requestId ? { requestId } : {};
  },
  serializers: { err: summarizeErrorForLog },
  level: env.isProduction ? 'info' : 'debug',
  redact: {
    paths: LOG_REDACT_PATHS,
    censor: '[REDACTED]',
  },
  base: {
    service: 'meetnow-backend',
    env: env.NODE_ENV,
  },
  timestamp: pino.stdTimeFunctions.isoTime,
});

export const httpLogger = pinoHttp({
  logger,
  genReqId: (_req: IncomingMessage, res: ServerResponse) => {
    const id = crypto.randomUUID();
    res.setHeader('X-Request-ID', id);
    return id;
  },
  customLogLevel: (_req: IncomingMessage, res: ServerResponse, err?: Error) => {
    if (err || res.statusCode >= 500) return 'error';
    if (res.statusCode >= 400) return 'warn';
    return 'info';
  },
  serializers: {
    req(req) {
      return {
        id: req.id,
        method: req.method,
        url: redactUrlForLog(req.url?.split('?')[0]),
      };
    },
    res(res) {
      return {
        statusCode: res.statusCode,
      };
    },
  },
});
