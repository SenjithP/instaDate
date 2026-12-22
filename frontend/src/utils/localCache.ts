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

const userIndexLocks = new Map<string, Promise<void>>();
const pendingUserKeysMemory = new Map<string, Set<string>>();

function trackMemoryUserKey(safeUserId: string, fullKey: string) {
  let set = pendingUserKeysMemory.get(safeUserId);
  if (!set) {
    set = new Set<string>();
    pendingUserKeysMemory.set(safeUserId, set);
  }
  set.add(fullKey);
}

function untrackMemoryUserKey(safeUserId: string, fullKey: string) {
  const set = pendingUserKeysMemory.get(safeUserId);
  if (!set) return;
  set.delete(fullKey);
  if (set.size === 0) {
    pendingUserKeysMemory.delete(safeUserId);
  }
}

async function withUserIndexLock<T>(
  safeUserId: string,
  task: () => Promise<T>
): Promise<T> {
  const prev = userIndexLocks.get(safeUserId) ?? Promise.resolve();
  let release!: () => void;
  const next = new Promise<void>((resolve) => {
    release = resolve;
  });
  const chained = prev.then(() => next, () => next);
  userIndexLocks.set(safeUserId, chained);
  await prev;
  try {
    return await task();
  } finally {
    release();
    if (userIndexLocks.get(safeUserId) === chained) {
      userIndexLocks.delete(safeUserId);
    }
  }
}

export interface LegacyUserContextIds {
  matchIds?: string[];
  peerIds?: string[];
  dateIds?: string[];
  meetupIds?: string[];
  reportIds?: string[];
}

const PENDING_CLEANUP_USERS_KEY = 'meetnow_u_cleanup_users';
const USER_LEGACY_CTX_PREFIX = 'meetnow_u_ctx_';
const USER_LEGACY_CUTOFF_PREFIX = 'meetnow_u_legacy_cutoff_';
const failedLegacyCutoffMemory = new Set<string>();

export type LegacyCutoffStatus =
  | { status: 'none' }
  | { status: 'active'; clearedAt: number }
  | { status: 'uncertain' };

export async function getUserLegacyCutoffStatus(
  userId: string | undefined | null
): Promise<LegacyCutoffStatus> {
  if (!userId) return { status: 'none' };
  const safeUserId = userId.replace(/[^a-zA-Z0-9_-]/g, '_');
  if (failedLegacyCutoffMemory.has(safeUserId)) {
    return { status: 'uncertain' };
  }
  const [res, pendingRes] = await Promise.all([
    readLocalJsonStrict<{ clearedAt: number }>(
      `${USER_LEGACY_CUTOFF_PREFIX}${safeUserId}`
    ),
    readLocalJsonStrict<string[]>(PENDING_CLEANUP_USERS_KEY),
  ]);
  if (!res.ok) {
    if (typeof res.fallbackValue?.clearedAt === 'number') {
      return { status: 'active', clearedAt: res.fallbackValue.clearedAt };
    }
    return { status: 'uncertain' };
  }
  if (!pendingRes.ok) {
    return { status: 'uncertain' };
  }
  if (pendingRes.value?.includes(userId)) {
    return { status: 'uncertain' };
  }
  if (typeof res.value?.clearedAt === 'number') {
    return { status: 'active', clearedAt: res.value.clearedAt };
  }
  return { status: 'none' };
}

export async function getUserLegacyCutoff(
  userId: string | undefined | null
): Promise<number | null> {
  const status = await getUserLegacyCutoffStatus(userId);
  return status.status === 'active' ? status.clearedAt : null;
}

function mergeLegacyContextIds(
  a?: LegacyUserContextIds | null,
  b?: LegacyUserContextIds | null
): LegacyUserContextIds {
  const uniq = (x?: string[], y?: string[]) =>
    Array.from(new Set([...(x ?? []), ...(y ?? [])].filter(Boolean)));
  return {
    matchIds: uniq(a?.matchIds, b?.matchIds),
    peerIds: uniq(a?.peerIds, b?.peerIds),
    dateIds: uniq(a?.dateIds, b?.dateIds),
    meetupIds: uniq(a?.meetupIds, b?.meetupIds),
    reportIds: uniq(a?.reportIds, b?.reportIds),
  };
}

export async function recordUserLegacyContextIds(
  userId: string | undefined | null,
  ids: LegacyUserContextIds
): Promise<void> {
  if (!userId) return;
  const safeUserId = userId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const ctxKey = `${USER_LEGACY_CTX_PREFIX}${safeUserId}`;
  await withUserIndexLock(safeUserId, async () => {
    const existingRead = await readLocalJsonStrict<LegacyUserContextIds>(ctxKey);
    if (!existingRead.ok) {
      // Preserve existing context on read failure instead of overwriting with partial IDs.
      return;
    }
    const merged = mergeLegacyContextIds(existingRead.value, ids);
    await writeLocalJson(ctxKey, merged);
  });
}

export async function readUserLocalJson<T>(
  userId: string | undefined | null,
  baseKey: string
): Promise<T | null> {
  if (!userId) return null;
  const pending = await readLocalJsonStrict<string[]>(PENDING_CLEANUP_USERS_KEY);
  if (pending.ok && pending.value?.includes(userId)) {
    return null;
  }
  return readLocalJson<T>(userScopedKey(userId, baseKey));
}

export async function writeUserLocalJson(
  userId: string | undefined | null,
  baseKey: string,
  value: unknown
): Promise<boolean> {
  if (!userId) return false;
  const safeUserId = userId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const fullKey = userScopedKey(userId, baseKey);
  const indexKey = `${USER_INDEX_PREFIX}${safeUserId}`;

  return withUserIndexLock(safeUserId, async () => {
    const existingRead = await readLocalJsonStrict<string[]>(indexKey);
    if (!existingRead.ok) {
      // Preserve existing index on read failure; keep value in session memory only so nothing is orphaned on disk.
      try {
        memoryCache.set(fullKey, JSON.stringify(value));
      } catch {
        // ignore serialization error
      }
      trackMemoryUserKey(safeUserId, fullKey);
      return false;
    }
    const existing = existingRead.value ?? [];
    if (!existing.includes(fullKey)) {
      const indexWritten = await writeLocalJson(indexKey, [...existing, fullKey]);
      if (!indexWritten) {
        // Never persist to SecureStore without durable cleanup tracking; keep in session memory only.
        try {
          memoryCache.set(fullKey, JSON.stringify(value));
        } catch {
          // ignore serialization error
        }
        trackMemoryUserKey(safeUserId, fullKey);
        return false;
      }
    }

    const persisted = await writeLocalJson(fullKey, value);
    trackMemoryUserKey(safeUserId, fullKey);
    return persisted;
  });
}

export async function removeUserLocalItem(
  userId: string | undefined | null,
  baseKey: string
): Promise<boolean> {
  if (!userId) return false;
  const safeUserId = userId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const fullKey = userScopedKey(userId, baseKey);
  const indexKey = `${USER_INDEX_PREFIX}${safeUserId}`;

  return withUserIndexLock(safeUserId, async () => {
    const removed = await removeLocalItem(fullKey);
    if (!removed) {
      trackMemoryUserKey(safeUserId, fullKey);
      return false;
    }
    untrackMemoryUserKey(safeUserId, fullKey);
    const existingRead = await readLocalJsonStrict<string[]>(indexKey);
    if (existingRead.ok && existingRead.value?.includes(fullKey)) {
      await writeLocalJson(
        indexKey,
        existingRead.value.filter((k) => k !== fullKey)
      );
    }
    return true;
  });
}

function buildLegacyKeysForUser(
  rawUserId: string,
  safeUserId: string,
  legacyContextIds?: LegacyUserContextIds
): string[] {
  const keys = new Set<string>([
    'support_ticket_draft',
    'support_ticket_draft_eligibility',
    `support_ticket_draft_${safeUserId}`,
    `support_ticket_draft_age_restriction_${safeUserId}`,
    `draft_support_ticket_${safeUserId}`,
    `draft_support_ticket_age_restriction_${safeUserId}`,
    `draft_age_restriction_${safeUserId}`,
  ]);

  const userVariants = Array.from(new Set([rawUserId, safeUserId]));
  const matchIds = legacyContextIds?.matchIds ?? [];
  const peerIds = legacyContextIds?.peerIds ?? [];
  const dateIds = legacyContextIds?.dateIds ?? [];
  const meetupIds = legacyContextIds?.meetupIds ?? [];
  const reportIds = legacyContextIds?.reportIds ?? [];

  for (const uid of userVariants) {
    for (const tid of [...dateIds, ...meetupIds]) {
      if (!tid) continue;
      keys.add(`draft_feedback_${uid}_${tid}`);
      keys.add(`draft_modal_feedback_${uid}_${tid}`);
    }
    for (const cid of [...matchIds, ...peerIds]) {
      if (!cid) continue;
      keys.add(`draft_chat_report_${uid}_${cid}`);
    }
    for (const pid of peerIds) {
      if (!pid) continue;
      keys.add(`draft_report_${uid}_${pid}`);
      keys.add(`draft_report_${pid}`);
      for (const ctx of ['none', ...dateIds, ...matchIds]) {
        if (ctx) keys.add(`draft_safety_report_${uid}_${pid}_${ctx}`);
      }
    }
  }
  for (const rid of reportIds) {
    if (rid) keys.add(`draft_moderation_appeal_${rid}`);
  }
  return Array.from(keys);
}

async function recordPendingCleanupUser(rawUserId: string): Promise<void> {
  const existing = (await readLocalJson<string[]>(PENDING_CLEANUP_USERS_KEY)) ?? [];
  if (!existing.includes(rawUserId)) {
    await writeLocalJson(PENDING_CLEANUP_USERS_KEY, [...existing, rawUserId]);
  }
}

async function clearPendingCleanupUser(rawUserId: string): Promise<void> {
  const existing = await readLocalJsonStrict<string[]>(PENDING_CLEANUP_USERS_KEY);
  if (!existing.ok || !existing.value) return;
  const remaining = existing.value.filter((id) => id !== rawUserId);
  if (remaining.length === 0) {
    await removeLocalItem(PENDING_CLEANUP_USERS_KEY);
  } else if (remaining.length !== existing.value.length) {
    await writeLocalJson(PENDING_CLEANUP_USERS_KEY, remaining);
  }
}

export async function clearUserLocalCache(
  userId: string | undefined | null,
  legacyContextIds?: LegacyUserContextIds
): Promise<void> {
  if (!userId) return;
  const safeUserId = userId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const indexKey = `${USER_INDEX_PREFIX}${safeUserId}`;

  await withUserIndexLock(safeUserId, async () => {
    const ctxKey = `${USER_LEGACY_CTX_PREFIX}${safeUserId}`;
    const cutoffKey = `${USER_LEGACY_CUTOFF_PREFIX}${safeUserId}`;
    // Record legacy invalidation watermark so any unenumerable historical native drafts
    // become permanently unreadable/invalidated on future access even if offline or missing IDs.
    const cutoffWritten = await writeLocalJson(cutoffKey, { clearedAt: Date.now() });
    const cutoffWriteFailed = !cutoffWritten;

    const [existingRead, storedCtxRead] = await Promise.all([
      readLocalJsonStrict<string[]>(indexKey),
      readLocalJsonStrict<LegacyUserContextIds>(ctxKey),
    ]);
    const indexReadFailed = !existingRead.ok;
    const ctxReadFailed = !storedCtxRead.ok;
    const indexed = existingRead.ok
      ? (existingRead.value ?? [])
      : (existingRead.fallbackValue ?? []);
    const storedCtx = storedCtxRead.ok
      ? storedCtxRead.value
      : storedCtxRead.fallbackValue;
    const mergedContextIds = mergeLegacyContextIds(storedCtx, legacyContextIds);
    const memoryTracked = Array.from(pendingUserKeysMemory.get(safeUserId) ?? []);
    const legacyKeys = buildLegacyKeysForUser(userId, safeUserId, mergedContextIds);

    const keysToRemove = Array.from(
      new Set([
        ...indexed,
        ...memoryTracked,
        ...legacyKeys,
        ...(ctxReadFailed ? [] : [ctxKey]),
      ])
    );

    const results = await Promise.all(keysToRemove.map((k) => removeLocalItem(k)));
    const failedKeys: string[] = [];
    for (let i = 0; i < keysToRemove.length; i += 1) {
      const key = keysToRemove[i];
      if (results[i]) {
        untrackMemoryUserKey(safeUserId, key);
      } else {
        trackMemoryUserKey(safeUserId, key);
        failedKeys.push(key);
      }
    }

    if (cutoffWriteFailed) {
      failedLegacyCutoffMemory.add(safeUserId);
    } else {
      failedLegacyCutoffMemory.delete(safeUserId);
    }

    if (indexReadFailed || ctxReadFailed || cutoffWriteFailed) {
      // Preserve indexKey/ctxKey intact when reading failed or cutoff write failed, and mark pending cleanup for restart retry.
      await recordPendingCleanupUser(userId);
    } else if (failedKeys.length > 0) {
      await writeLocalJson(indexKey, failedKeys);
      await recordPendingCleanupUser(userId);
    } else {
      await removeLocalItem(indexKey);
      await clearPendingCleanupUser(userId);
    }

    // Also sweep any matching web/memory keys with this user's prefix
    // Note: pending Compass revocations use `meetnow_compass_rev_` and are intentionally preserved across logout/expiry
    const prefix = `meetnow_u_${safeUserId}_`;
    const legacyUserDraftMarker = `_${safeUserId}_`;
    const matchesUserKey = (k: string) =>
      k.startsWith(prefix) || (k.startsWith('draft_') && k.includes(legacyUserDraftMarker));
    for (const key of Array.from(memoryCache.keys())) {
      if (matchesUserKey(key) && !failedKeys.includes(key)) {
        memoryCache.delete(key);
      }
    }
    const webStorage = getWebStorage();
    if (webStorage) {
      const webKeysToRemove: string[] = [];
      for (let i = 0; i < webStorage.length; i += 1) {
        const k = webStorage.key(i);
        if (k && matchesUserKey(k) && !failedKeys.includes(k)) {
          webKeysToRemove.push(k);
        }
      }
      webKeysToRemove.forEach((k) => webStorage.removeItem(k));
    }
  });
}

export async function retryPendingUserCleanups(): Promise<boolean> {
  const pendingRead = await readLocalJsonStrict<string[]>(PENDING_CLEANUP_USERS_KEY);
  if (!pendingRead.ok) {
    return false;
  }
  if (!pendingRead.value || pendingRead.value.length === 0) {
    return true;
  }
  for (const uid of pendingRead.value) {
    await clearUserLocalCache(uid);
  }
  const afterRead = await readLocalJsonStrict<string[]>(PENDING_CLEANUP_USERS_KEY);
  return afterRead.ok && (!afterRead.value || afterRead.value.length === 0);
}
