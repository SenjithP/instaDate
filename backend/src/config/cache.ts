import { Redis } from 'ioredis';
import { LRUCache } from 'lru-cache';
import { env } from './env.js';
import { logger } from './logger.js';

const l1Cache = new LRUCache<string, string>({
  max: 5000,
  ttl: 60_000,
  allowStale: false,
});

let redisClient: Redis | null = null;
let redisReady = false;

export function initCache(): void {
  if (!env.REDIS_URL) {
    logger.info('REDIS_URL not configured; using L1 LRU in-memory cache only');
    return;
  }

  redisClient = new Redis(env.REDIS_URL, {
    maxRetriesPerRequest: 2,
    enableReadyCheck: true,
    lazyConnect: true,
    retryStrategy(times) {
      if (times > 5) return null;
      return Math.min(times * 250, 2000);
    },
  });

  redisClient.on('ready', () => {
    redisReady = true;
    logger.info('Redis L2 cache ready');
  });

  redisClient.on('error', (err: Error) => {
    redisReady = false;
    logger.warn({ err }, 'Redis L2 cache error; falling back to L1 cache');
  });

  redisClient.on('close', () => {
    redisReady = false;
  });

  redisClient.connect().catch((err: Error) => {
    redisReady = false;
    logger.warn({ err }, 'Redis L2 initial connect failed; using L1 fallback');
  });
}

export function getRedisClient(): Redis | null {
  return redisReady ? redisClient : null;
}

export const cache = {
  // Never consume verification challenges from a stale per-process Redis mirror.
  async consumeChallenge<T extends { challengeId: string }>(key: string, id: string): Promise<T | null> {
    if (env.REDIS_URL) {
      if (!redisReady || !redisClient) return null;
      const raw = await redisClient.eval(
        "local v=redis.call('GET',KEYS[1]); if v and cjson.decode(v).challengeId==ARGV[1] then redis.call('DEL',KEYS[1]); return v end; return nil",
        1, key, id
      );
      l1Cache.delete(key);
      return typeof raw === 'string' ? JSON.parse(raw) as T : null;
    }
    const value = l1Cache.get(key);
    const challenge = value ? JSON.parse(value) as T : null;
    if (challenge?.challengeId !== id) return null;
    l1Cache.delete(key);
    return challenge;
  },

  async get<T>(key: string): Promise<T | null> {
    const l1Hit = l1Cache.get(key);
    if (l1Hit !== undefined) {
      return JSON.parse(l1Hit) as T;
    }

    if (redisClient && redisReady) {
      try {
        const l2Hit = await redisClient.get(key);
        if (l2Hit !== null) {
          l1Cache.set(key, l2Hit, { ttl: 30_000 });
          return JSON.parse(l2Hit) as T;
        }
      } catch (err) {
        logger.warn({ err, key }, 'Redis L2 get failed; continuing without L2');
      }
    }

    return null;
  },

  async set<T>(key: string, value: T, ttlSeconds = 60): Promise<void> {
    const serialized = JSON.stringify(value);
    l1Cache.set(key, serialized, { ttl: (env.REDIS_URL ? Math.min(ttlSeconds, 60) : ttlSeconds) * 1000 });

    if (redisClient && redisReady) {
      try {
        await redisClient.set(key, serialized, 'EX', ttlSeconds);
      } catch (err) {
        logger.warn({ err, key }, 'Redis L2 set failed; L1 updated');
      }
    }
  },

  async del(key: string): Promise<void> {
    l1Cache.delete(key);
    if (redisClient && redisReady) {
      try {
        await redisClient.del(key);
      } catch (err) {
        logger.warn({ err, key }, 'Redis L2 del failed');
      }
    }
  },

  async getOrSet<T>(
    key: string,
    ttlSeconds: number,
    fetcher: () => Promise<T>
  ): Promise<T> {
    const cached = await this.get<T>(key);
    if (cached !== null) {
      return cached;
    }
    const fresh = await fetcher();
    if (fresh !== null && fresh !== undefined) {
      await this.set(key, fresh, ttlSeconds);
    }
    return fresh;
  },

  async checkHealth(): Promise<'redis+l1' | 'l1-only' | 'degraded'> {
    if (!env.REDIS_URL) {
      return 'l1-only';
    }
    if (!redisClient || !redisReady) {
      return 'degraded';
    }
    try {
      await redisClient.ping();
      return 'redis+l1';
    } catch {
      return 'degraded';
    }
  },

  async close(): Promise<void> {
    l1Cache.clear();
    if (redisClient) {
      try {
        await redisClient.quit();
      } catch {
        redisClient.disconnect();
      }
      redisClient = null;
      redisReady = false;
    }
  },
};
