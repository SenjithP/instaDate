import rateLimit, { type RateLimitRequestHandler } from 'express-rate-limit';
import { RedisStore } from 'rate-limit-redis';
import { getRedisClient } from '../config/cache.js';

interface LimiterOptions {
  windowMs: number;
  max: number;
  prefix: string;
  message: string;
}

function createLimiter({
  windowMs,
  max,
  prefix,
  message,
}: LimiterOptions): RateLimitRequestHandler {
  const redis = getRedisClient();

  return rateLimit({
    windowMs,
    limit: max,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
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
      max: 120,
      prefix: 'rl:gen:',
      message: 'Too many requests, please slow down.',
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
  };
}
