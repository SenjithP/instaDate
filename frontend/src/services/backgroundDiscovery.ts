import * as Location from 'expo-location';
import { Alert, Platform } from 'react-native';
import { proximityApi } from './proximityApi';
import { acquireBoundedLocation, withLocationTimeout } from './safeLocation';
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
let pushLocationInFlight: Promise<{ latitude: number; longitude: number } | null> | null = null;
let isActiveDiscovery = false;
let discoverySessionEpoch = 0;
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
  if (isActiveDiscovery !== active || !active) {
    discoverySessionEpoch += 1;
  }
  isActiveDiscovery = active;
  if (!active) {
    pushLocationInFlight = null;
  }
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
  const epoch = discoverySessionEpoch;

  try {
    const fg = await withLocationTimeout(Location.getForegroundPermissionsAsync(), 5_000);
    if (epoch !== discoverySessionEpoch || !isActiveDiscovery) return;
    if (!fg || fg.status !== 'granted' || isApproximatePermission(fg)) {
      await invalidateAndStopDiscovery();
      return;
    }
  } catch {
    if (epoch === discoverySessionEpoch) {
      await invalidateAndStopDiscovery();
    }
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

  if (epoch !== discoverySessionEpoch || !isActiveDiscovery) return;

  const bgCapturedAt = new Date(latest.timestamp).toISOString();
  try {
    await proximityApi.updateLocation({
      latitude: latest.coords.latitude,
      longitude: latest.coords.longitude,
      accuracyMeters: bgAccuracy,
      capturedAt: bgCapturedAt,
    });
    if (isActiveDiscovery && epoch === discoverySessionEpoch) {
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
  if (pushLocationInFlight) {
    return pushLocationInFlight;
  }

  const epoch = discoverySessionEpoch;
  let run!: Promise<{ latitude: number; longitude: number } | null>;
  run = (async () => {
    try {
      const fg = await withLocationTimeout(Location.getForegroundPermissionsAsync(), 5_000);
      if (epoch !== discoverySessionEpoch) return null;
      if (!fg || fg.status !== 'granted' || isApproximatePermission(fg)) {
        await invalidateAndStopDiscovery();
        return null;
      }

      const pos = await acquireBoundedLocation({
        timeoutMs: 8_000,
        accuracy: highAccuracy
          ? Location.Accuracy.BestForNavigation
          : Location.Accuracy.High,
        requireForegroundPermission: false,
      });
      if (epoch !== discoverySessionEpoch) return null;
      if (!pos) {
        await invalidateAndStopDiscovery();
        return null;
      }
      const accuracy = pos.accuracy;
      // TASK 1: accuracyMeters and coordinates mandatory - reject if invalid, negative, or >150m
      if (
        !isValidCoordinatePair(pos.latitude, pos.longitude) ||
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

      // Recheck permission and active session before submitting coordinates
      const fgRecheck = await withLocationTimeout(Location.getForegroundPermissionsAsync(), 3_000);
      if (
        epoch !== discoverySessionEpoch ||
        !fgRecheck ||
        fgRecheck.status !== 'granted' ||
        isApproximatePermission(fgRecheck)
      ) {
        return null;
      }

      lastKnownCoords = {
        latitude: pos.latitude,
        longitude: pos.longitude,
      };
      const capturedAt = new Date(pos.timestamp).toISOString();
      await proximityApi.updateLocation({
        latitude: pos.latitude,
        longitude: pos.longitude,
        accuracyMeters: accuracy,
        capturedAt,
      });
      return lastKnownCoords;
    } catch {
      if (epoch === discoverySessionEpoch) {
        await invalidateAndStopDiscovery();
      }
      return null;
    } finally {
      if (pushLocationInFlight === run) {
        pushLocationInFlight = null;
      }
    }
  })();

  pushLocationInFlight = run;
  return run;
}

export async function startBackgroundDiscoveryLocation(explicitStart = false): Promise<void> {
  const startEpoch = discoverySessionEpoch;
  const fg = await withLocationTimeout(Location.requestForegroundPermissionsAsync(), 8_000);
  if (!fg || fg.status !== 'granted' || isApproximatePermission(fg)) {
    throw new Error('Precise location permission is required to turn Discovery ON.');
  }

  const pos = await acquireBoundedLocation({
    timeoutMs: 8_000,
    accuracy: Location.Accuracy.BestForNavigation,
    requireForegroundPermission: false,
  });
  if (startEpoch !== discoverySessionEpoch) return;
  if (!pos) {
    throw new Error('GPS location timed out or is unavailable. Move to an open area and try again.');
  }

  const accuracy = pos.accuracy;
  if (
    !isValidCoordinatePair(pos.latitude, pos.longitude) ||
    !isValidClientAccuracy(accuracy)
  ) {
    throw new Error('GPS accuracy unavailable or exceeds 150m limit. Move to an open area.');
  }

  if (Date.now() - pos.timestamp > 3 * 60_000) {
    throw new Error('GPS fix is stale (older than 3 minutes). Refresh location.');
  }

  if (startEpoch !== discoverySessionEpoch) return;
  lastKnownCoords = {
    latitude: pos.latitude,
    longitude: pos.longitude,
  };
  const capturedAt = new Date(pos.timestamp).toISOString();
  await proximityApi.updateLocation({
    latitude: pos.latitude,
    longitude: pos.longitude,
    accuracyMeters: accuracy,
    capturedAt,
  });

  if (startEpoch !== discoverySessionEpoch) return;
  setIsActiveDiscovery(true);
  const activeEpoch = discoverySessionEpoch;

  // Foreground interval keeps updates reliable across Android/iOS/Web
  if (!foregroundPollTimer) {
    foregroundPollTimer = setInterval(() => {
      void pushCurrentLocationOnce();
    }, 20_000);
  }

  if (Platform.OS === 'web') return;

  try {
    // Never prompt during automatic session restoration. Existing foreground
    // polling remains usable if the optional native permission is declined.
    let bg = await withLocationTimeout(Location.getBackgroundPermissionsAsync(), 8_000);
    if (bg?.status !== 'granted') {
      if (!explicitStart || !bg?.canAskAgain || activeEpoch !== discoverySessionEpoch) return;
      const allow = await new Promise<boolean>((resolve) => {
        Alert.alert('Keep Live discovery running?',
          'MeetNow collects your precise location even when the app is closed or not in use during Live discovery (up to 90 minutes). It sends updates to MeetNow to find people within 3 km. Nearby members see proximity, not your GPS coordinates. Stop Live to stop updates.',
          [{ text: 'Foreground only', style: 'cancel', onPress: () => resolve(false) },
           { text: 'Continue', onPress: () => resolve(true) }],
          { cancelable: true, onDismiss: () => resolve(false) });
      });
      if (!allow || !isActiveDiscovery || activeEpoch !== discoverySessionEpoch) return;
      bg = await withLocationTimeout(Location.requestBackgroundPermissionsAsync(), 8_000);
    }
    if (!bg || bg.status !== 'granted' || !isActiveDiscovery || activeEpoch !== discoverySessionEpoch) {
      return;
    }

    const started = await withLocationTimeout(
      Location.hasStartedLocationUpdatesAsync(DISCOVERY_LOCATION_TASK),
      5_000
    );
    if (!isActiveDiscovery || activeEpoch !== discoverySessionEpoch) return;
    if (started === false) {
      await Location.startLocationUpdatesAsync(DISCOVERY_LOCATION_TASK, {
        accuracy: Location.Accuracy.Balanced,
        timeInterval: 20_000,
        distanceInterval: 25,
        showsBackgroundLocationIndicator: true,
        foregroundService: {
          notificationTitle: 'MeetNow Discovery is ON',
          notificationBody: 'Discovery is ON — auto-off in 90 min',
          notificationColor: '#55109B',
        },
      });
      // If Discovery was stopped while native startup was awaiting, stop it immediately
      // without disrupting a newer active session.
      if (!isActiveDiscovery) {
        await Location.stopLocationUpdatesAsync(DISCOVERY_LOCATION_TASK).catch(() => {});
      }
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
