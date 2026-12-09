import { createHash } from 'node:crypto';
import rateLimit, { type RateLimitRequestHandler } from 'express-rate-limit';
import { RedisStore } from 'rate-limit-redis';
import { getRedisClient } from '../config/cache.js';
import { env } from '../config/env.js';

interface LimiterOptions {
  windowMs: number;
  max: number;
  prefix: string;
  message: string;
  keyGenerator?: (req: Parameters<RateLimitRequestHandler>[0]) => string;
}

function createLimiter({
  windowMs,
  max,
  prefix,
  message,
  keyGenerator,
}: LimiterOptions): RateLimitRequestHandler {
  const redis = getRedisClient();

  return rateLimit({
    windowMs,
    limit: max,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    ...(keyGenerator ? { keyGenerator } : {}),
    ...(redis
      ? {
          store: new RedisStore({
            prefix,
            sendCommand: (...args: string[]) =>
              redis.call(args[0]!, ...args.slice(1)) as Promise<never>,
          }),
        }
      : {}),
    handler: (_req, res) => {
      res.status(429).json({
        success: false,
        error: {
          code: 'RATE_LIMITED',
          message,
        },
      });
    },
  });
}

export function createRateLimiters() {
  return {
    generalLimiter: createLimiter({
      windowMs: 60_000,
      max: 240,
      prefix: 'rl:gen:',
      message: 'Too many requests, please slow down.',
      keyGenerator: (req) => {
        if (req.auth?.userId) return `u:${req.auth.userId}`;
        const authHeader = req.headers.authorization;
        if (authHeader?.startsWith('Bearer ')) {
          return `tok:${createHash('sha256').update(authHeader.slice(7)).digest('hex').slice(0, 16)}`;
        }
        return req.ip ?? 'anon';
      },
    }),
    authLimiter: createLimiter({
      windowMs: 15 * 60_000,
      max: 40,
      prefix: 'rl:auth:',
      message: 'Too many authentication attempts, please try again later.',
    }),
    otpLimiter: createLimiter({
      windowMs: 15 * 60_000,
      max: 8,
      prefix: 'rl:otp:',
      message: 'Too many OTP requests, please wait before requesting another code.',
    }),
    verificationLimiter: createLimiter({
      windowMs: 60 * 60_000,
      max: env.VERIFICATION_MAX_ATTEMPTS_PER_HOUR,
      prefix: 'rl:verify:',
      message:
        'Too many photo verification attempts. Please wait up to an hour before trying again.',
      keyGenerator: (req) => (req.auth?.userId ? `user:${req.auth.userId}` : 'anon'),
    }),
  };
}
