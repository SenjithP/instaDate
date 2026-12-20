import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const memoryCache = new Map<string, string>();
const USER_INDEX_PREFIX = 'meetnow_u_index_';

function getWebStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

export type StrictReadResult<T> =
  | { ok: true; value: T | null }
  | { ok: false; error: unknown; fallbackValue: T | null };

export async function readLocalJsonStrict<T>(key: string): Promise<StrictReadResult<T>> {
  let raw: string | null = null;
  try {
    if (Platform.OS === 'web') {
      const storage = getWebStorage();
      if (!storage) {
        const mem = memoryCache.get(key);
        return {
          ok: false,
          error: new Error('Web localStorage unavailable'),
          fallbackValue: mem ? (JSON.parse(mem) as T) : null,
        };
      }
      raw = storage.getItem(key) ?? memoryCache.get(key) ?? null;
    } else {
      raw = (await SecureStore.getItemAsync(key)) ?? memoryCache.get(key) ?? null;
    }
  } catch (error) {
    const mem = memoryCache.get(key);
    let fallbackValue: T | null = null;
    if (mem) {
      try {
        fallbackValue = JSON.parse(mem) as T;
      } catch {
        fallbackValue = null;
      }
    }
    return { ok: false, error, fallbackValue };
  }

  if (!raw) return { ok: true, value: null };
  try {
    return { ok: true, value: JSON.parse(raw) as T };
  } catch (error) {
    return { ok: false, error, fallbackValue: null };
  }
}

export async function readLocalJson<T>(key: string): Promise<T | null> {
  const res = await readLocalJsonStrict<T>(key);
  return res.ok ? res.value : res.fallbackValue;
}

export function writeMemoryJson(key: string, value: unknown): void {
  memoryCache.set(key, JSON.stringify(value));
}

export async function writeLocalJson(key: string, value: unknown): Promise<boolean> {
  const raw = JSON.stringify(value);
  memoryCache.set(key, raw);
  try {
    if (Platform.OS === 'web') {
      const storage = getWebStorage();
      if (!storage) return false;
      storage.setItem(key, raw);
      return true;
    }
    await SecureStore.setItemAsync(key, raw);
    return true;
  } catch {
    return false;
  }
}

export async function removeLocalItem(key: string): Promise<boolean> {
  memoryCache.delete(key);
  try {
    if (Platform.OS === 'web') {
      const storage = getWebStorage();
      if (!storage) return false;
      storage.removeItem(key);
      return true;
    }
    await SecureStore.deleteItemAsync(key);
    return true;
  } catch {
    return false;
  }
}

export function userScopedKey(userId: string, baseKey: string): string {
  const safeUserId = userId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeBaseKey = baseKey.replace(/[^a-zA-Z0-9_-]/g, '_');
  return `meetnow_u_${safeUserId}_${safeBaseKey}`;
}

export async function readUserLocalJson<T>(
  userId: string | undefined | null,
  baseKey: string
): Promise<T | null> {
  if (!userId) return null;
  return readLocalJson<T>(userScopedKey(userId, baseKey));
}

export async function writeUserLocalJson(
  userId: string | undefined | null,
  baseKey: string,
  value: unknown
): Promise<boolean> {
  if (!userId) return false;
  const fullKey = userScopedKey(userId, baseKey);
  const persisted = await writeLocalJson(fullKey, value);
  const indexKey = `${USER_INDEX_PREFIX}${userId.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
  const existingRead = await readLocalJsonStrict<string[]>(indexKey);
  if (existingRead.ok) {
    const existing = existingRead.value ?? [];
    if (!existing.includes(fullKey)) {
      await writeLocalJson(indexKey, [...existing, fullKey]);
    }
  }
  return persisted;
}

export async function removeUserLocalItem(
  userId: string | undefined | null,
  baseKey: string
): Promise<boolean> {
  if (!userId) return false;
  const fullKey = userScopedKey(userId, baseKey);
  const removed = await removeLocalItem(fullKey);
  const indexKey = `${USER_INDEX_PREFIX}${userId.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
  const existingRead = await readLocalJsonStrict<string[]>(indexKey);
  if (removed && existingRead.ok && existingRead.value?.includes(fullKey)) {
    await writeLocalJson(
      indexKey,
      existingRead.value.filter((k) => k !== fullKey)
    );
  }
  return removed;
}

export async function clearUserLocalCache(userId: string | undefined | null): Promise<void> {
  if (!userId) return;
  const safeUserId = userId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const indexKey = `${USER_INDEX_PREFIX}${safeUserId}`;
  const existing = (await readLocalJson<string[]>(indexKey)) ?? [];
  await Promise.allSettled(existing.map((k) => removeLocalItem(k)));
  await removeLocalItem(indexKey);

  // Also sweep any matching web/memory keys with this user's prefix
  // Note: pending Compass revocations use `meetnow_compass_rev_` and are intentionally preserved across logout/expiry
  const prefix = `meetnow_u_${safeUserId}_`;
  for (const key of Array.from(memoryCache.keys())) {
    if (key.startsWith(prefix)) {
      memoryCache.delete(key);
    }
  }
  const webStorage = getWebStorage();
  if (webStorage) {
    const keysToRemove: string[] = [];
    for (let i = 0; i < webStorage.length; i += 1) {
      const k = webStorage.key(i);
      if (k && k.startsWith(prefix)) keysToRemove.push(k);
    }
    keysToRemove.forEach((k) => webStorage.removeItem(k));
  }
}
