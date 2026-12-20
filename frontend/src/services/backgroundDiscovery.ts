import * as Location from 'expo-location';
import { Platform } from 'react-native';
import { proximityApi } from './proximityApi';
import { isApproximatePermission } from '../utils/locationGate';

export const DISCOVERY_LOCATION_TASK = 'MEETNOW_DISCOVERY_LOCATION_TASK';

type TaskManagerModule = typeof import('expo-task-manager');

function getTaskManager(): TaskManagerModule | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-task-manager') as TaskManagerModule;
  } catch {
    return null;
  }
}

let foregroundPollTimer: ReturnType<typeof setInterval> | null = null;
let lastKnownCoords: { latitude: number; longitude: number } | null = null;
let isActiveDiscovery = false;
const invalidLocationListeners = new Set<() => void>();

export function onBackgroundLocationInvalidated(listener: () => void): () => void {
  invalidLocationListeners.add(listener);
  return () => {
    invalidLocationListeners.delete(listener);
  };
}

function notifyLocationInvalidated() {
  for (const listener of invalidLocationListeners) {
    try {
      listener();
    } catch {
      // Ignore listener errors
    }
  }
}

export function stopCachedCoords() {
  lastKnownCoords = null;
}

export function setIsActiveDiscovery(active: boolean) {
  isActiveDiscovery = active;
}

export function isDiscoveryActive(): boolean {
  return isActiveDiscovery;
}

export function getLastKnownDiscoveryCoords() {
  // TASK 2: Never return cached coordinates when location is denied or GPS has failed.
  // The lastKnownCoords cache should only be used within active Discovery sessions
  // where fresh GPS was successfully obtained. Return null on any permission/GPS failure.
  if (!isActiveDiscovery) return null;
  if (!lastKnownCoords) return null;
  return lastKnownCoords;
}

function isValidCoordinatePair(lat: unknown, lng: unknown): boolean {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

function isValidClientAccuracy(accuracy: unknown): accuracy is number {
  return (
    typeof accuracy === 'number' &&
    Number.isFinite(accuracy) &&
    accuracy >= 0 &&
    accuracy <= 150
  );
}

async function invalidateAndStopDiscovery(): Promise<void> {
  lastKnownCoords = null;
  await stopBackgroundDiscoveryLocation();
  notifyLocationInvalidated();
}

export async function handleBackgroundLocationTask({
  data,
  error,
}: {
  data?: unknown;
  error?: unknown;
}): Promise<void> {
  if (error) {
    await invalidateAndStopDiscovery();
    return;
  }
  if (!isActiveDiscovery) return;

  try {
    const fg = await Location.getForegroundPermissionsAsync();
    if (fg.status !== 'granted' || isApproximatePermission(fg)) {
      await invalidateAndStopDiscovery();
      return;
    }
  } catch {
    await invalidateAndStopDiscovery();
    return;
  }

  const locations = (
    data as { locations?: Location.LocationObject[] } | undefined
  )?.locations;
  const latest = locations?.[0];
  if (!latest) return;

  const bgAccuracy = latest.coords.accuracy;
  if (
    !isValidCoordinatePair(latest.coords.latitude, latest.coords.longitude) ||
    !isValidClientAccuracy(bgAccuracy)
  ) {
    await invalidateAndStopDiscovery();
    return;
  }

  if (
    typeof latest.timestamp !== 'number' ||
    !Number.isFinite(latest.timestamp) ||
    Date.now() - latest.timestamp > 3 * 60_000
  ) {
    await invalidateAndStopDiscovery();
    return;
  }

  const bgCapturedAt = new Date(latest.timestamp).toISOString();
  try {
    await proximityApi.updateLocation({
      latitude: latest.coords.latitude,
      longitude: latest.coords.longitude,
      accuracyMeters: bgAccuracy,
      capturedAt: bgCapturedAt,
    });
    if (isActiveDiscovery) {
      lastKnownCoords = {
        latitude: latest.coords.latitude,
        longitude: latest.coords.longitude,
      };
    }
  } catch (err) {
    const code = (err as { code?: string } | null)?.code;
    if (
      code === 'VALIDATION_ERROR' ||
      code === 'LOCATION_REQUIRED' ||
      code === 'INACCURATE_LOCATION' ||
      code === 'STALE_LOCATION'
    ) {
      await invalidateAndStopDiscovery();
    }
  }
}

if (Platform.OS !== 'web') {
  try {
    const TaskManager = getTaskManager();
    if (TaskManager && !TaskManager.isTaskDefined(DISCOVERY_LOCATION_TASK)) {
      TaskManager.defineTask(DISCOVERY_LOCATION_TASK, handleBackgroundLocationTask);
    }
  } catch {
    // TaskManager unavailable in unsupported runtime
  }
}

export async function pushCurrentLocationOnce(
  highAccuracy = true
): Promise<{
  latitude: number;
  longitude: number;
} | null> {
  try {
    const fg = await Location.getForegroundPermissionsAsync();
    if (fg.status !== 'granted' || isApproximatePermission(fg)) {
      await invalidateAndStopDiscovery();
      return null;
    }

    const pos = await Location.getCurrentPositionAsync({
      accuracy: highAccuracy
        ? Location.Accuracy.BestForNavigation
        : Location.Accuracy.High,
    });
    const accuracy = pos.coords.accuracy;
    // TASK 1: accuracyMeters and coordinates mandatory - reject if invalid, negative, or >150m
    if (
      !isValidCoordinatePair(pos.coords.latitude, pos.coords.longitude) ||
      !isValidClientAccuracy(accuracy)
    ) {
      await invalidateAndStopDiscovery();
      return null;
    }
    // Check timestamp freshness (> 3 min)
    if (Date.now() - pos.timestamp > 3 * 60_000) {
      await invalidateAndStopDiscovery();
      return null;
    }
    lastKnownCoords = {
      latitude: pos.coords.latitude,
      longitude: pos.coords.longitude,
    };
    const capturedAt = new Date(pos.timestamp).toISOString();
    await proximityApi.updateLocation({
      latitude: pos.coords.latitude,
      longitude: pos.coords.longitude,
      accuracyMeters: accuracy,
      capturedAt,
    });
    return lastKnownCoords;
  } catch {
    await invalidateAndStopDiscovery();
    return null;
  }
}

export async function startBackgroundDiscoveryLocation(): Promise<void> {
  const fg = await Location.requestForegroundPermissionsAsync();
  if (fg.status !== 'granted' || isApproximatePermission(fg)) {
    throw new Error('Precise location permission is required to turn Discovery ON.');
  }

  const pos = await Location.getCurrentPositionAsync({
    accuracy: Location.Accuracy.BestForNavigation,
  });

  const accuracy = pos.coords.accuracy;
  if (
    !isValidCoordinatePair(pos.coords.latitude, pos.coords.longitude) ||
    !isValidClientAccuracy(accuracy)
  ) {
    throw new Error('GPS accuracy unavailable or exceeds 150m limit. Move to an open area.');
  }

  if (Date.now() - pos.timestamp > 3 * 60_000) {
    throw new Error('GPS fix is stale (older than 3 minutes). Refresh location.');
  }

  lastKnownCoords = {
    latitude: pos.coords.latitude,
    longitude: pos.coords.longitude,
  };
  const capturedAt = new Date(pos.timestamp).toISOString();
  await proximityApi.updateLocation({
    latitude: pos.coords.latitude,
    longitude: pos.coords.longitude,
    accuracyMeters: accuracy,
    capturedAt,
  });

  setIsActiveDiscovery(true);

  // Foreground interval keeps updates reliable across Android/iOS/Web
  if (!foregroundPollTimer) {
    foregroundPollTimer = setInterval(() => {
      void pushCurrentLocationOnce();
    }, 20_000);
  }

  if (Platform.OS === 'web') return;

  try {
    const bg = await Location.requestBackgroundPermissionsAsync();
    if (bg.status !== 'granted') return;

    const started = await Location.hasStartedLocationUpdatesAsync(
      DISCOVERY_LOCATION_TASK
    );
    if (!started) {
      await Location.startLocationUpdatesAsync(DISCOVERY_LOCATION_TASK, {
        accuracy: Location.Accuracy.Balanced,
        timeInterval: 20_000,
        distanceInterval: 25,
        showsBackgroundLocationIndicator: true,
        foregroundService: {
          notificationTitle: 'InstaDate Discovery is ON',
          notificationBody: 'Discovery is ON — auto-off in 90 min',
          notificationColor: '#55109B',
        },
      });
    }
  } catch {
    // Background task optional in Expo Go / simulator; foreground timer handles updates
  }
}

export async function stopBackgroundDiscoveryLocation(): Promise<void> {
  setIsActiveDiscovery(false);
  stopCachedCoords();

  if (foregroundPollTimer) {
    clearInterval(foregroundPollTimer);
    foregroundPollTimer = null;
  }

  if (Platform.OS === 'web') return;

  try {
    const started = await Location.hasStartedLocationUpdatesAsync(
      DISCOVERY_LOCATION_TASK
    );
    if (started) {
      await Location.stopLocationUpdatesAsync(DISCOVERY_LOCATION_TASK);
    }
  } catch {
    // Ignore stop errors if task wasn't active
  }
}
