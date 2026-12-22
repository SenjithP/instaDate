import { createHash } from 'node:crypto';
import rateLimit, {
  MemoryStore,
  type ClientRateLimitInfo,
  type Options as RateLimitOptions,
  type RateLimitRequestHandler,
  type Store,
} from 'express-rate-limit';
import { RedisStore } from 'rate-limit-redis';
import { getRedisClient } from '../config/cache.js';
import { registerRedisRecoveryHook } from '../config/redisLifecycle.js';
import { env } from '../config/env.js';

interface LimiterOptions {
  windowMs: number;
  max: number;
  prefix: string;
  message: string;
  keyGenerator?: (req: Parameters<RateLimitRequestHandler>[0]) => string;
}

class DynamicRedisRateLimitStore implements Store {
  private readonly fallback = new MemoryStore();
  private redisStore: RedisStore | null = null;
  private initOptions: RateLimitOptions | null = null;
  readonly prefix: string;

  constructor(prefix: string) {
    this.prefix = prefix;
    this.tryAttachRedis();
    registerRedisRecoveryHook(`rate-limit:${prefix}`, () => {
      this.tryAttachRedis();
    });
  }

  private tryAttachRedis(): void {
    const redis = getRedisClient();
    if (!redis || this.redisStore) return;
    const store = new RedisStore({
      prefix: this.prefix,
      sendCommand: (...args: string[]) =>
        redis.call(args[0]!, ...args.slice(1)) as Promise<never>,
    });
    if (this.initOptions) {
      store.init?.(this.initOptions);
    }
    this.redisStore = store;
  }

  init(options: RateLimitOptions): void {
    this.initOptions = options;
    this.fallback.init(options);
    this.redisStore?.init?.(options);
  }

  async increment(key: string): Promise<ClientRateLimitInfo> {
    if (getRedisClient() && this.redisStore) {
      try {
        return await this.redisStore.increment(key);
      } catch {
        // Fallback to in-memory store on transient Redis failure
      }
    }
    return this.fallback.increment(key);
  }

  async decrement(key: string): Promise<void> {
    if (getRedisClient() && this.redisStore) {
      try {
        await this.redisStore.decrement(key);
        return;
      } catch {
        // ignore
      }
    }
    await this.fallback.decrement(key);
  }

  async resetKey(key: string): Promise<void> {
    if (getRedisClient() && this.redisStore) {
      try {
        await this.redisStore.resetKey(key);
      } catch {
        // ignore
      }
    }
    await this.fallback.resetKey(key);
  }
}

function createLimiter({
  windowMs,
  max,
  prefix,
  message,
  keyGenerator,
}: LimiterOptions): RateLimitRequestHandler {
  return rateLimit({
    windowMs,
    limit: max,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    ...(keyGenerator ? { keyGenerator } : {}),
    store: new DynamicRedisRateLimitStore(prefix),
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
