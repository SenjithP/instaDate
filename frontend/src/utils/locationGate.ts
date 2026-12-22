import * as Location from 'expo-location';
import { proximityApi } from '../services/proximityApi';
import { acquireBoundedLocation, withLocationTimeout } from '../services/safeLocation';

export const MAX_GPS_AGE_MS = 3 * 60_000;
export const MAX_GPS_ACCURACY_METERS = 150;

export type LocationGateReason =
  | 'undetermined'
  | 'denied'
  | 'approximate'
  | 'disabled'
  | 'stale'
  | 'inaccurate'
  | 'unavailable';

export type LocationGateResult =
  | {
      ok: true;
      latitude: number;
      longitude: number;
      accuracyMeters: number;
      capturedAt: string;
    }
  | {
      ok: false;
      reason: LocationGateReason;
      canAskAgain: boolean;
      message: string;
    };

export function isApproximatePermission(
  perm: Location.LocationPermissionResponse
): boolean {
  // TASK 3: Detect approximate/reduced accuracy permissions
  // Android: check if accuracy is 'coarse'
  const androidAcc = (perm as { android?: { accuracy?: string } }).android
    ?.accuracy;

  // iOS: detect reduced accuracy via ios.accuracy === 'reduced'
  // This covers both iOS 14 (scope: 'reduced') and iOS 15.2+ (accuracy: 'reduced')
  const iosScope = (perm as { ios?: { scope?: string } }).ios?.scope;
  const iosAcc = (perm as { ios?: { accuracy?: string } }).ios?.accuracy;
  const isApproximateIos = iosScope === 'reduced' || iosAcc === 'reduced';

  return androidAcc === 'coarse' || androidAcc === 'none' || isApproximateIos;
}

export async function checkAndSyncPreciseLocation(options: {
  requestIfUndetermined?: boolean;
} = {}): Promise<LocationGateResult> {
  try {
    let fg = await withLocationTimeout(Location.getForegroundPermissionsAsync(), 5_000);
    if (!fg) {
      return {
        ok: false,
        reason: 'unavailable',
        canAskAgain: true,
        message: 'Location permission check timed out. Tap Retry or open Settings.',
      };
    }

    if (fg.status !== 'granted') {
      if (
        options.requestIfUndetermined &&
        (fg.status === 'undetermined' || fg.canAskAgain)
      ) {
        const requested = await withLocationTimeout(
          Location.requestForegroundPermissionsAsync(),
          8_000
        );
        if (!requested) {
          return {
            ok: false,
            reason: 'unavailable',
            canAskAgain: true,
            message: 'Location permission request timed out. Tap Retry or open Settings.',
          };
        }
        fg = requested;
      }
    }

    if (fg.status !== 'granted') {
      return {
        ok: false,
        reason: fg.status === 'undetermined' ? 'undetermined' : 'denied',
        canAskAgain: fg.canAskAgain ?? false,
        message:
          'Precise location permission is required to enforce the 3 km discovery radius.',
      };
    }

    if (isApproximatePermission(fg)) {
      return {
        ok: false,
        reason: 'approximate',
        canAskAgain: false,
        message:
          'Approximate location is enabled. Please enable Precise location in Settings to use the 3 km radius.',
      };
    }

    const servicesEnabled = await Location.hasServicesEnabledAsync().catch(
      () => true
    );
    if (!servicesEnabled) {
      return {
        ok: false,
        reason: 'disabled',
        canAskAgain: false,
        message:
          'Device GPS / Location Services are turned off. Enable Location Services to discover nearby people.',
      };
    }

    const pos = await acquireBoundedLocation({
      timeoutMs: 8_000,
      accuracy: Location.Accuracy.BestForNavigation,
      requireForegroundPermission: false,
    });
    if (!pos) {
      return {
        ok: false,
        reason: 'unavailable',
        canAskAgain: true,
        message: 'GPS location timed out or is unavailable. Move to an open area and tap Retry.',
      };
    }

    const ageMs = Date.now() - pos.timestamp;
    if (!Number.isFinite(pos.timestamp) || ageMs > MAX_GPS_AGE_MS) {
      return {
        ok: false,
        reason: 'stale',
        canAskAgain: true,
        message:
          'Your GPS fix is older than 3 minutes. Tap Retry to get a fresh location.',
      };
    }

    const accuracy = pos.accuracy;
    if (typeof accuracy !== 'number' || !Number.isFinite(accuracy)) {
      return {
        ok: false,
        reason: 'inaccurate',
        canAskAgain: true,
        message: 'GPS accuracy metadata is unavailable. Move to an open area and tap Retry.',
      };
    }
    if (accuracy > MAX_GPS_ACCURACY_METERS) {
      return {
        ok: false,
        reason: 'inaccurate',
        canAskAgain: true,
        message: `Current GPS accuracy (${Math.round(accuracy)} m) exceeds the 150 m limit. Move to an open area and tap Retry.`,
      };
    }

    const capturedAt = new Date(pos.timestamp).toISOString();
    await proximityApi.updateLocation({
      latitude: pos.latitude,
      longitude: pos.longitude,
      accuracyMeters: accuracy,
      capturedAt,
    });

    return {
      ok: true,
      latitude: pos.latitude,
      longitude: pos.longitude,
      accuracyMeters: accuracy,
      capturedAt,
    };
  } catch {
    return {
      ok: false,
      reason: 'unavailable',
      canAskAgain: true,
      message:
        'Unable to read your current GPS location right now. Existing chats remain available.',
    };
  }
}
