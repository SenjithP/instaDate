import * as Location from 'expo-location';
import { Platform } from 'react-native';
import { proximityApi } from './proximityApi';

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

export function getLastKnownDiscoveryCoords() {
  return lastKnownCoords;
}

if (Platform.OS !== 'web') {
  try {
    const TaskManager = getTaskManager();
    if (TaskManager && !TaskManager.isTaskDefined(DISCOVERY_LOCATION_TASK)) {
      TaskManager.defineTask(DISCOVERY_LOCATION_TASK, async ({ data, error }) => {
        if (error) return;
        const locations = (
          data as { locations?: Location.LocationObject[] } | undefined
        )?.locations;
        const latest = locations?.[0];
        if (!latest) return;
        lastKnownCoords = {
          latitude: latest.coords.latitude,
          longitude: latest.coords.longitude,
        };
        try {
          await proximityApi.updateLocation(lastKnownCoords);
        } catch {
          // Best-effort background ping
        }
      });
    }
  } catch {
    // TaskManager unavailable in unsupported runtime
  }
}

export async function pushCurrentLocationOnce(
  highAccuracy = false
): Promise<{
  latitude: number;
  longitude: number;
} | null> {
  try {
    const fg = await Location.getForegroundPermissionsAsync();
    if (fg.status !== 'granted') return lastKnownCoords;

    const pos = await Location.getCurrentPositionAsync({
      accuracy: highAccuracy
        ? Location.Accuracy.BestForNavigation
        : Location.Accuracy.Balanced,
    });
    lastKnownCoords = {
      latitude: pos.coords.latitude,
      longitude: pos.coords.longitude,
    };
    await proximityApi.updateLocation(lastKnownCoords);
    return lastKnownCoords;
  } catch {
    return lastKnownCoords;
  }
}

export async function startBackgroundDiscoveryLocation(): Promise<void> {
  const fg = await Location.requestForegroundPermissionsAsync();
  if (fg.status !== 'granted') {
    throw new Error('Location permission is required to turn Discovery ON.');
  }

  await pushCurrentLocationOnce();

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
