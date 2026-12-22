import * as Location from 'expo-location';

export interface BoundedLocationOptions {
  timeoutMs?: number;
  accuracy?: Location.Accuracy;
  maxAgeMs?: number;
  maxAccuracyMeters?: number;
  requireForegroundPermission?: boolean;
}

export interface BoundedLocationResult {
  latitude: number;
  longitude: number;
  accuracy: number | null;
  timestamp: number;
}

export async function acquireBoundedLocation(
  options: BoundedLocationOptions = {}
): Promise<BoundedLocationResult | null> {
  const {
    timeoutMs = 3500,
    accuracy = Location.Accuracy.Balanced,
    maxAgeMs,
    maxAccuracyMeters,
    requireForegroundPermission = true,
  } = options;

  let timer: ReturnType<typeof setTimeout> | undefined;
  let timedOut = false;

  try {
    if (requireForegroundPermission) {
      const perm = await Promise.race([
        Location.requestForegroundPermissionsAsync(),
        new Promise<null>((resolve) => {
          timer = setTimeout(() => {
            timedOut = true;
            resolve(null);
          }, timeoutMs);
        }),
      ]);
      if (timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
      }
      if (timedOut || !perm || perm.status !== 'granted') {
        return null;
      }
    }

    const pos = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy }),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => {
          timedOut = true;
          resolve(null);
        }, timeoutMs);
      }),
    ]);

    if (timedOut || !pos) {
      return null;
    }

    const lat = pos.coords?.latitude;
    const lng = pos.coords?.longitude;
    if (typeof lat !== 'number' || !Number.isFinite(lat) || typeof lng !== 'number' || !Number.isFinite(lng)) {
      return null;
    }

    const posAccuracy = pos.coords?.accuracy ?? null;
    if (
      maxAccuracyMeters !== undefined &&
      (typeof posAccuracy !== 'number' || !Number.isFinite(posAccuracy) || posAccuracy > maxAccuracyMeters)
    ) {
      return null;
    }

    const ts = pos.timestamp;
    if (maxAgeMs !== undefined && (!Number.isFinite(ts) || Date.now() - ts > maxAgeMs)) {
      return null;
    }

    return {
      latitude: lat,
      longitude: lng,
      accuracy: typeof posAccuracy === 'number' && Number.isFinite(posAccuracy) ? posAccuracy : null,
      timestamp: Number.isFinite(ts) ? ts : Date.now(),
    };
  } catch {
    return null;
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

export function generateClientOperationId(prefix = 'op'): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export async function withLocationTimeout<T>(
  promise: Promise<T>,
  timeoutMs = 5_000
): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), timeoutMs);
      }),
    ]);
  } catch {
    return null;
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}
