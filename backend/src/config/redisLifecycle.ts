import { initCacheAsync, onRedisReady } from './cache.js';
import { logger } from './logger.js';

export async function initializeRedisDependencies(): Promise<void> {
  await initCacheAsync(3_000);
}

export function registerRedisRecoveryHook(
  name: string,
  onReady: () => Promise<void> | void
): () => void {
  return onRedisReady(() => {
    Promise.resolve(onReady()).catch((err) => {
      logger.warn({ err, hook: name }, 'Redis recovery hook failed');
    });
  });
}
