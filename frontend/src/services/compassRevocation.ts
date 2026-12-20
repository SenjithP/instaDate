import { ApiError } from '../services/apiClient';
import { proximityApi, type LocationConsentResponse } from '../services/proximityApi';
import {
  readLocalJson,
  readLocalJsonStrict,
  removeLocalItem,
  writeLocalJson,
  writeMemoryJson,
} from '../utils/localCache';

export interface CompassRevocationFlushResult {
  status: 'none' | 'cleared' | 'queued';
  cleanupPending?: boolean;
  response?: LocationConsentResponse;
  error?: unknown;
}

export interface CompassRevocationEvent {
  userId: string;
  matchId: string;
  status: 'cleared' | 'queued';
  cleanupPending?: boolean;
  response?: LocationConsentResponse;
}

interface PendingStopRecord {
  timestamp: number;
  completedAt?: number;
}

type RevocationListener = (event: CompassRevocationEvent) => void;

const listeners = new Set<RevocationListener>();
const inFlightFlushes = new Map<string, Promise<CompassRevocationFlushResult>>();
const userQueueLocks = new Map<string, Promise<unknown>>();
// Tracks matchIds whose index/record could not be durably written due to temporary storage failure,
// so they are merged back into durable storage as soon as storage recovers.
const memoryOnlyPendingMatches = new Map<string, Set<string>>();

function addMemoryPendingMatch(userId: string, matchId: string): void {
  let set = memoryOnlyPendingMatches.get(userId);
  if (!set) {
    set = new Set<string>();
    memoryOnlyPendingMatches.set(userId, set);
  }
  set.add(matchId);
}

function getMemoryPendingMatches(userId: string): string[] {
  return [...(memoryOnlyPendingMatches.get(userId) ?? [])];
}

function removeMemoryPendingMatch(userId: string, matchId: string): void {
  const set = memoryOnlyPendingMatches.get(userId);
  if (!set) return;
  set.delete(matchId);
  if (set.size === 0) {
    memoryOnlyPendingMatches.delete(userId);
  }
}

async function withUserQueueLock<T>(userId: string, fn: () => Promise<T>): Promise<T> {
  const prev = userQueueLocks.get(userId) ?? Promise.resolve();
  const next = prev.catch(() => undefined).then(fn);
  userQueueLocks.set(userId, next);
  try {
    return await next;
  } finally {
    if (userQueueLocks.get(userId) === next) {
      userQueueLocks.delete(userId);
    }
  }
}

export function subscribeCompassRevocation(listener: RevocationListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notifyRevocationListeners(event: CompassRevocationEvent): void {
  for (const listener of listeners) {
    try {
      listener(event);
    } catch {
      // Ignore listener errors
    }
  }
}

// Stored separately from ordinary user cache (`meetnow_u_`) so pending revocations
// survive logout, session expiry, and account cleanup until resolved for that userId.
function revocationPrefix(userId: string): string {
  const safeUserId = userId.replace(/[^a-zA-Z0-9_-]/g, '_');
  return `meetnow_compass_rev_${safeUserId}_`;
}

function pendingStopsIndexKey(userId: string): string {
  return `${revocationPrefix(userId)}index`;
}

function pendingStopKey(userId: string, matchId: string): string {
  const safeMatchId = matchId.replace(/[^a-zA-Z0-9_-]/g, '_');
  return `${revocationPrefix(userId)}stop_${safeMatchId}`;
}

// 401 UNAUTHORIZED is intentionally NOT permanent here: when a session expires or the
// user logs out, the pending revocation must survive until that user re-authenticates.
function isPermanentNonAuthCompassError(err: unknown): boolean {
  if (!(err instanceof ApiError)) return false;
  return (
    err.status === 400 ||
    err.status === 403 ||
    err.status === 404 ||
    err.status === 409 ||
    err.status === 410
  );
}

async function reconcileRecoveredIndex(userId: string): Promise<string[]> {
  const indexKey = pendingStopsIndexKey(userId);
  const indexRead = await readLocalJsonStrict<string[]>(indexKey);
  const memoryExtras = getMemoryPendingMatches(userId);

  if (!indexRead.ok) {
    const base = indexRead.fallbackValue ?? [];
    return Array.from(new Set([...base, ...memoryExtras]));
  }

  const durableList = indexRead.value ?? [];
  const merged = Array.from(new Set([...durableList, ...memoryExtras]));
  if (memoryExtras.length > 0 && merged.length > 0) {
    const persisted = await writeLocalJson(indexKey, merged);
    if (persisted) {
      for (const id of memoryExtras) {
        const stopRec = await readLocalJson<PendingStopRecord>(pendingStopKey(userId, id));
        const recPersisted = await writeLocalJson(
          pendingStopKey(userId, id),
          stopRec ?? { timestamp: Date.now() }
        );
        if (recPersisted) {
          removeMemoryPendingMatch(userId, id);
        }
      }
    }
  }
  return merged;
}

export async function queuePendingCompassStop(
  userId: string | undefined | null,
  matchId: string
): Promise<boolean> {
  if (!userId || !matchId) return false;
  return withUserQueueLock(userId, async () => {
    const recordPersisted = await writeLocalJson(pendingStopKey(userId, matchId), {
      timestamp: Date.now(),
    } satisfies PendingStopRecord);

    const indexKey = pendingStopsIndexKey(userId);
    const indexRead = await readLocalJsonStrict<string[]>(indexKey);
    if (!indexRead.ok) {
      // Storage read failed: NEVER overwrite durable index (which may hold other pending stops).
      // Track in memoryOnlyPendingMatches so it merges back into durable storage upon recovery.
      addMemoryPendingMatch(userId, matchId);
      const merged = Array.from(new Set([...(indexRead.fallbackValue ?? []), matchId]));
      writeMemoryJson(indexKey, merged);
      return false;
    }

    const memoryExtras = getMemoryPendingMatches(userId);
    const list = indexRead.value ?? [];
    const merged = Array.from(new Set([...list, ...memoryExtras, matchId]));
    let indexPersisted = true;
    if (merged.length !== list.length || !list.includes(matchId)) {
      indexPersisted = await writeLocalJson(indexKey, merged);
    }

    if (!recordPersisted || !indexPersisted) {
      addMemoryPendingMatch(userId, matchId);
      return false;
    }

    removeMemoryPendingMatch(userId, matchId);
    return true;
  });
}

export async function hasPendingCompassStop(
  userId: string | undefined | null,
  matchId: string
): Promise<boolean> {
  if (!userId || !matchId) return false;
  const record = await readLocalJson<PendingStopRecord>(pendingStopKey(userId, matchId));
  // Completed records awaiting local deletion retry must NOT block future Compass activation
  return Boolean(record && record.completedAt == null);
}

export async function clearPendingCompassStop(
  userId: string | undefined | null,
  matchId: string
): Promise<boolean> {
  if (!userId || !matchId) return true;
  return withUserQueueLock(userId, async () => {
    removeMemoryPendingMatch(userId, matchId);
    const stopKey = pendingStopKey(userId, matchId);
    const stopDeleted = await removeLocalItem(stopKey);
    if (!stopDeleted) {
      // Durable delete failed: mark completedAt in memory (and attempt durable write) and retain in index for cleanup retry
      await writeLocalJson(stopKey, {
        timestamp: Date.now(),
        completedAt: Date.now(),
      } satisfies PendingStopRecord);
      return false;
    }

    const indexKey = pendingStopsIndexKey(userId);
    const indexRead = await readLocalJsonStrict<string[]>(indexKey);
    if (!indexRead.ok) {
      // Leave index intact on durable storage if read failed, update memory fallback only
      const fallback = (indexRead.fallbackValue ?? []).filter((id) => id !== matchId);
      writeMemoryJson(indexKey, fallback);
      return false;
    }

    const list = indexRead.value;
    if (list && list.includes(matchId)) {
      const next = list.filter((id) => id !== matchId);
      if (next.length === 0) {
        return removeLocalItem(indexKey);
      }
      return writeLocalJson(indexKey, next);
    }
    return true;
  });
}

export async function flushPendingCompassStop(
  userId: string | undefined | null,
  matchId: string
): Promise<CompassRevocationFlushResult> {
  if (!userId || !matchId) return { status: 'none' };

  const flightKey = `${userId}:${matchId}`;
  const existingFlight = inFlightFlushes.get(flightKey);
  if (existingFlight) {
    return existingFlight;
  }

  const run = (async (): Promise<CompassRevocationFlushResult> => {
    try {
      const record = await readLocalJson<PendingStopRecord>(pendingStopKey(userId, matchId));
      if (!record) return { status: 'none' };

      // If server revocation already succeeded earlier and only local deletion failed, reconcile & retry cleanup
      if (record.completedAt != null) {
        try {
          const consent = await proximityApi.getLocationConsent(matchId);
          const cleaned = await clearPendingCompassStop(userId, matchId);
          notifyRevocationListeners({
            userId,
            matchId,
            status: 'cleared',
            cleanupPending: !cleaned,
            response: consent,
          });
          return { status: 'cleared', cleanupPending: !cleaned, response: consent };
        } catch {
          const cleaned = await clearPendingCompassStop(userId, matchId);
          notifyRevocationListeners({
            userId,
            matchId,
            status: 'cleared',
            cleanupPending: !cleaned,
          });
          return { status: 'cleared', cleanupPending: !cleaned };
        }
      }

      const response = await proximityApi.updateLocationConsent(matchId, false);
      const cleaned = await clearPendingCompassStop(userId, matchId);
      notifyRevocationListeners({
        userId,
        matchId,
        status: 'cleared',
        cleanupPending: !cleaned,
        response,
      });
      return { status: 'cleared', cleanupPending: !cleaned, response };
    } catch (error) {
      if (isPermanentNonAuthCompassError(error)) {
        const cleaned = await clearPendingCompassStop(userId, matchId);
        notifyRevocationListeners({
          userId,
          matchId,
          status: 'cleared',
          cleanupPending: !cleaned,
        });
        return { status: 'cleared', cleanupPending: !cleaned, error };
      }
      notifyRevocationListeners({ userId, matchId, status: 'queued' });
      return { status: 'queued', error };
    } finally {
      inFlightFlushes.delete(flightKey);
    }
  })();

  inFlightFlushes.set(flightKey, run);
  return run;
}

export async function flushAllPendingCompassStops(
  userId: string | undefined | null
): Promise<void> {
  if (!userId) return;
  const list = await withUserQueueLock(userId, () => reconcileRecoveredIndex(userId));
  if (list.length === 0) return;

  for (const matchId of [...list]) {
    await flushPendingCompassStop(userId, matchId);
  }
}
