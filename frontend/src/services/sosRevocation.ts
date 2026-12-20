import { ApiError } from '../services/apiClient';
import { proximityApi } from '../services/proximityApi';
import {
  readLocalJson,
  readLocalJsonStrict,
  removeLocalItem,
  writeLocalJson,
  writeMemoryJson,
} from '../utils/localCache';

const userQueueLocks = new Map<string, Promise<unknown>>();
const memoryPendingSosByUser = new Map<string, Set<string>>();

function withUserQueueLock<T>(userId: string, fn: () => Promise<T>): Promise<T> {
  const prev = userQueueLocks.get(userId) ?? Promise.resolve();
  const next = prev.then(fn, fn);
  const settled = next.then(
    () => undefined,
    () => undefined
  );
  userQueueLocks.set(userId, settled);
  return next.finally(() => {
    if (userQueueLocks.get(userId) === settled) {
      userQueueLocks.delete(userId);
    }
  });
}

function addMemoryPendingSos(userId: string, sosId: string): void {
  let set = memoryPendingSosByUser.get(userId);
  if (!set) {
    set = new Set<string>();
    memoryPendingSosByUser.set(userId, set);
  }
  set.add(sosId);
}

function removeMemoryPendingSos(userId: string, sosId: string): void {
  const set = memoryPendingSosByUser.get(userId);
  if (!set) return;
  set.delete(sosId);
  if (set.size === 0) {
    memoryPendingSosByUser.delete(userId);
  }
}

function getMemoryPendingSos(userId: string): string[] {
  return Array.from(memoryPendingSosByUser.get(userId) ?? []);
}

function prefix(userId: string): string {
  return `meetnow_sos_cancel_${userId.replace(/[^a-zA-Z0-9_-]/g, '_')}_`;
}

function indexKey(userId: string): string {
  return `${prefix(userId)}index`;
}

function itemKey(userId: string, sosId: string): string {
  return `${prefix(userId)}id_${sosId.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
}

function isPermanentNonAuthSosError(err: unknown): boolean {
  if (!(err instanceof ApiError)) return false;
  return err.status === 400 || err.status === 403 || err.status === 404 || err.status === 410;
}

async function reconcileRecoveredIndex(userId: string): Promise<string[]> {
  const key = indexKey(userId);
  const idxRead = await readLocalJsonStrict<string[]>(key);
  const memoryExtras = getMemoryPendingSos(userId);

  if (!idxRead.ok) {
    return Array.from(new Set([...(idxRead.fallbackValue ?? []), ...memoryExtras]));
  }

  const stored = idxRead.value ?? [];
  const merged = Array.from(new Set([...stored, ...memoryExtras]));
  if (merged.length > stored.length) {
    const wrote = await writeLocalJson(key, merged);
    if (!wrote) {
      writeMemoryJson(key, merged);
    }
  }
  return merged;
}

export async function queuePendingSosCancel(
  userId: string | undefined | null,
  sosId: string
): Promise<boolean> {
  if (!userId || !sosId) return false;
  return withUserQueueLock(userId, async () => {
    addMemoryPendingSos(userId, sosId);
    const recOk = await writeLocalJson(itemKey(userId, sosId), { timestamp: Date.now() });
    const key = indexKey(userId);
    const idxRead = await readLocalJsonStrict<string[]>(key);
    const memoryExtras = getMemoryPendingSos(userId);
    if (!idxRead.ok) {
      const merged = Array.from(new Set([...(idxRead.fallbackValue ?? []), ...memoryExtras, sosId]));
      writeMemoryJson(key, merged);
      return false;
    }
    const stored = idxRead.value ?? [];
    const merged = Array.from(new Set([...stored, ...memoryExtras, sosId]));
    let idxOk = true;
    if (merged.length !== stored.length || !stored.includes(sosId)) {
      idxOk = await writeLocalJson(key, merged);
      if (!idxOk) {
        writeMemoryJson(key, merged);
      }
    }
    return recOk && idxOk;
  });
}

export async function clearPendingSosCancel(
  userId: string | undefined | null,
  sosId: string
): Promise<void> {
  if (!userId || !sosId) return;
  return withUserQueueLock(userId, async () => {
    removeMemoryPendingSos(userId, sosId);
    await removeLocalItem(itemKey(userId, sosId));
    const key = indexKey(userId);
    const idxRead = await readLocalJsonStrict<string[]>(key);
    if (idxRead.ok && idxRead.value?.includes(sosId)) {
      const next = idxRead.value.filter((id) => id !== sosId);
      if (next.length === 0) {
        await removeLocalItem(key);
      } else {
        await writeLocalJson(key, next);
      }
    } else if (!idxRead.ok && idxRead.fallbackValue?.includes(sosId)) {
      const next = idxRead.fallbackValue.filter((id) => id !== sosId);
      writeMemoryJson(key, next);
    }
  });
}

export async function hasPendingSosCancel(
  userId: string | undefined | null,
  sosId: string
): Promise<boolean> {
  if (!userId || !sosId) return false;
  if (memoryPendingSosByUser.get(userId)?.has(sosId)) return true;
  const rec = await readLocalJson<{ timestamp: number }>(itemKey(userId, sosId));
  return Boolean(rec);
}

export async function flushPendingSosCancels(
  userId: string | undefined | null
): Promise<void> {
  if (!userId) return;
  const list = await withUserQueueLock(userId, () => reconcileRecoveredIndex(userId));
  if (list.length === 0) return;
  for (const sosId of [...list]) {
    try {
      await proximityApi.cancelSos(sosId);
      await clearPendingSosCancel(userId, sosId);
    } catch (err) {
      if (isPermanentNonAuthSosError(err)) {
        await clearPendingSosCancel(userId, sosId);
      }
    }
  }
}
