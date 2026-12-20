import React from 'react';
import { afterEach, describe, expect, jest, test } from '@jest/globals';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import * as Location from 'expo-location';
import { router } from 'expo-router';
import { FiltersModal } from '../src/components/discover/FiltersModal';
import { DiscoverScreen } from '../src/screens/DiscoverScreen';
import { LocationPermissionScreen } from '../src/screens/LocationPermissionScreen';
import { LocationUnavailableScreen } from '../src/screens/LocationUnavailableScreen';
import { ApiError } from '../src/services/apiClient';
import {
  getLastKnownDiscoveryCoords,
  handleBackgroundLocationTask,
  isDiscoveryActive,
  onBackgroundLocationInvalidated,
  pushCurrentLocationOnce,
  setIsActiveDiscovery,
  startBackgroundDiscoveryLocation,
  stopBackgroundDiscoveryLocation,
} from '../src/services/backgroundDiscovery';
import { ExploreProfileScreen } from '../src/screens/ExploreProfileScreen';
import { datingApi } from '../src/services/datingApi';
import { proximityApi } from '../src/services/proximityApi';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
  SafeAreaView: ({ children }: { children?: React.ReactNode }) => children ?? null,
}));

jest.mock('expo-linear-gradient', () => ({
  LinearGradient: ({ children }: { children?: React.ReactNode }) => children ?? null,
}));

jest.mock('react-native-reanimated', () => {
  const RN = jest.requireActual('react-native') as typeof import('react-native');
  const chainable = {
    delay: () => chainable,
    duration: () => chainable,
    easing: () => chainable,
    springify: () => chainable,
    damping: () => chainable,
    stiffness: () => chainable,
  };
  return {
    __esModule: true,
    default: { View: RN.View, Text: RN.Text, Image: RN.Image },
    Easing: { inOut: () => () => 0, out: () => () => 0, cubic: () => 0, sine: () => 0 },
    FadeIn: chainable,
    FadeInDown: chainable,
    FadeInUp: chainable,
    ZoomIn: chainable,
    useAnimatedStyle: () => ({}),
    useReducedMotion: () => false,
    useSharedValue: (v: number) => ({ value: v, set: jest.fn(), get: () => v }),
    withDelay: (_d: number, v: unknown) => v,
    withRepeat: (v: unknown) => v,
    withSequence: (...args: unknown[]) => args[0],
    withSpring: (v: unknown) => v,
    withTiming: (v: unknown) => v,
  };
});

jest.mock('expo-router', () => {
  const actualRouter = {
    push: jest.fn(),
    replace: jest.fn(),
    back: jest.fn(),
    canGoBack: jest.fn(() => false),
  };
  return {
    router: actualRouter,
    useRouter: () => actualRouter,
    useLocalSearchParams: () => ({ userId: 'cand-3000' }),
    useFocusEffect: jest.fn(),
  };
});

jest.mock('../src/components/MediaPromptsBackground', () => ({
  MediaPromptsBackground: () => null,
}));

jest.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'u-1', displayName: 'Tester', isPhotoVerified: true },
  }),
}));

jest.mock('expo-location', () => ({
  Accuracy: { BestForNavigation: 6, High: 5, Balanced: 3 },
  getForegroundPermissionsAsync: jest.fn(),
  requestForegroundPermissionsAsync: jest.fn(),
  hasServicesEnabledAsync: jest.fn(),
  getCurrentPositionAsync: jest.fn(),
}));

afterEach(() => {
  cleanup();
  jest.restoreAllMocks();
});

describe('Phase 5 — Home, Location Permission, Unavailable & 3km Explore (1.020–1.023)', () => {
  test('1.021 LocationPermissionScreen blocks approximate-only GPS and shows settings recovery', async () => {
    const onGranted = jest.fn<() => void>();
    const onUnavailable = jest.fn();
    const onBack = jest.fn();

    (Location.requestForegroundPermissionsAsync as jest.Mock<() => Promise<any>>).mockResolvedValue({
      status: 'granted',
      canAskAgain: false,
      android: { accuracy: 'coarse' },
    });
    (Location.getForegroundPermissionsAsync as jest.Mock<() => Promise<any>>).mockResolvedValue({
      status: 'undetermined',
      canAskAgain: true,
    });

    const screen = await render(
      <LocationPermissionScreen
        onGranted={onGranted}
        onUnavailable={onUnavailable}
        onBack={onBack}
      />
    );

    await fireEvent.press(screen.getByTestId('location-permission-allow'));

    await waitFor(() => {
      expect(screen.getByTestId('location-approximate-warning')).toBeTruthy();
      expect(screen.getByTestId('location-open-settings')).toBeTruthy();
    });
    expect(onGranted).not.toHaveBeenCalled();
  });

  test('1.021 LocationPermissionScreen routes denied permission to LocationUnavailable', async () => {
    const onGranted = jest.fn<() => void>();
    const onUnavailable = jest.fn();
    const onBack = jest.fn();

    (Location.getForegroundPermissionsAsync as jest.Mock<() => Promise<any>>).mockResolvedValue({
      status: 'denied',
      canAskAgain: false,
    });

    const screen = await render(
      <LocationPermissionScreen
        onGranted={onGranted}
        onUnavailable={onUnavailable}
        onBack={onBack}
      />
    );

    await fireEvent.press(screen.getByTestId('location-permission-allow'));

    await waitFor(() => {
      expect(onUnavailable).toHaveBeenCalledWith('denied');
    });
    expect(onGranted).not.toHaveBeenCalled();
  });

  test('1.022 LocationUnavailableScreen keeps Existing Chats accessible and recovers on Retry with fresh <=150m GPS', async () => {
    const onRecovered = jest.fn<() => Promise<void>>().mockResolvedValue(undefined);
    const onChats = jest.fn();
    const onBack = jest.fn();

    (Location.getForegroundPermissionsAsync as jest.Mock<() => Promise<any>>).mockResolvedValue({
      status: 'granted',
      canAskAgain: true,
    });
    (Location.hasServicesEnabledAsync as jest.Mock<() => Promise<any>>).mockResolvedValue(true);
    (Location.getCurrentPositionAsync as jest.Mock<() => Promise<any>>)
      .mockResolvedValueOnce({
        coords: { latitude: 12.9716, longitude: 77.5946, accuracy: 200 },
        timestamp: Date.now(),
      })
      .mockResolvedValueOnce({
        coords: { latitude: 12.9716, longitude: 77.5946, accuracy: 18 },
        timestamp: Date.now(),
      });

    const updateSpy = jest
      .spyOn(proximityApi, 'updateLocation')
      .mockResolvedValue({
        updated: true,
        geohash: 'tdr1y',
        updatedAt: new Date().toISOString(),
      });

    const screen = await render(
      <LocationUnavailableScreen
        initialReason="stale"
        onRecovered={onRecovered}
        onOpenExistingChats={onChats}
        onBack={onBack}
      />
    );

    await fireEvent.press(screen.getByTestId('location-unavailable-chats'));
    expect(onChats).toHaveBeenCalledTimes(1);

    // First retry rejects 200m inaccuracy
    await fireEvent.press(screen.getByTestId('location-unavailable-retry'));
    await waitFor(() => {
      expect(screen.getByTestId('location-unavailable-reason')).toBeTruthy();
    });
    expect(onRecovered).not.toHaveBeenCalled();

    // Second retry with 18m accuracy succeeds
    await fireEvent.press(screen.getByTestId('location-unavailable-retry'));
    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledTimes(1);
      expect(onRecovered).toHaveBeenCalledTimes(1);
    });
  });

  test('1.023 FiltersModal enforces strict <= 3 km distance presets (no >3 km options)', async () => {
    const onApply = jest.fn<() => Promise<void>>().mockResolvedValue(undefined);
    const onClose = jest.fn();

    const screen = await render(
      <FiltersModal
        visible
        initialFilters={{
          maxDistanceKm: 10,
          minAge: 18,
          maxAge: 35,
          freeNowOnly: false,
        }}
        onApply={onApply}
        onClose={onClose}
      />
    );

    expect(screen.getByText('1 km')).toBeTruthy();
    expect(screen.getByText('2 km')).toBeTruthy();
    expect(screen.getByText('3 km')).toBeTruthy();
    expect(screen.queryByText('5 km')).toBeNull();
    expect(screen.queryByText('10 km')).toBeNull();
    expect(screen.queryByText('25 km')).toBeNull();
    expect(screen.queryByText('100 km')).toBeNull();
  });

  test('PD-005 continuous GPS invalidation notifies DiscoveryContext when accuracy >150m or stale', async () => {
    const invalidated = jest.fn();
    const unsub = onBackgroundLocationInvalidated(invalidated);

    (Location.getForegroundPermissionsAsync as jest.Mock<() => Promise<any>>).mockResolvedValue({
      status: 'granted',
      canAskAgain: true,
    });
    (Location.getCurrentPositionAsync as jest.Mock<() => Promise<any>>).mockResolvedValue({
      coords: { latitude: 12.9716, longitude: 77.5946, accuracy: 220 },
      timestamp: Date.now(),
    });

    try {
      const coords = await pushCurrentLocationOnce(true);
      expect(coords).toBeNull();
      expect(invalidated).toHaveBeenCalledTimes(1);
    } finally {
      unsub();
    }
  });

  test('1.023 DiscoverScreen navigates to Explore profile on card press and redirects on GPS loss', async () => {
    const replaceSpy = router.replace as jest.Mock;
    const pushSpy = router.push as jest.Mock;
    replaceSpy.mockClear();
    pushSpy.mockClear();

    jest.spyOn(datingApi, 'getDiscoverFeed').mockResolvedValueOnce({
      profiles: [
        {
          id: 'cand-3000',
          name: 'Priya',
          age: 26,
          distanceBand: '~2.9 km',
          isPhotoVerified: true,
          isFreeNow: false,
          freeNowMinutesLeft: null,
          isBoosted: false,
          media: [
            {
              slotIndex: 0,
              publicId: 'meetnow/profiles/cand-3000/slot-0',
              url: 'https://res.cloudinary.com/demo/image/upload/sample.jpg',
              type: 'image',
              mimeType: 'image/jpeg',
              sizeBytes: 50000,
            },
          ],
          about_me: null,
          date_vibes: null,
          lets_chat_about: null,
        },
      ],
      nextCursor: null,
      appliedFilters: { maxDistanceKm: 3, minAge: 18, maxAge: 45, freeNowOnly: false },
    });

    const screen = await render(<DiscoverScreen />);
    await waitFor(() => {
      expect(screen.getByText(/Priya/)).toBeTruthy();
    });

    await fireEvent.press(screen.getByText(/Priya/));
    expect(pushSpy).toHaveBeenCalledWith('/explore/cand-3000');

    // Simulate GPS loss on reload
    jest
      .spyOn(datingApi, 'getDiscoverFeed')
      .mockRejectedValueOnce(
        new ApiError('Valid location is required', 403, 'LOCATION_REQUIRED')
      );
    await render(<DiscoverScreen />);
    await waitFor(() => {
      expect(replaceSpy).toHaveBeenCalledWith(
        '/location-unavailable?reason=unavailable&target=explore'
      );
    });
  });

  test('PD-005 rejects iOS reduced GPS permission during start and foreground/background tracking', async () => {
    const invalidated = jest.fn();
    const unsub = onBackgroundLocationInvalidated(invalidated);

    (Location.requestForegroundPermissionsAsync as jest.Mock<() => Promise<any>>).mockResolvedValue({
      status: 'granted',
      canAskAgain: true,
      ios: { scope: 'whenInUse', accuracy: 'reduced' },
    });
    (Location.getForegroundPermissionsAsync as jest.Mock<() => Promise<any>>).mockResolvedValue({
      status: 'granted',
      canAskAgain: true,
      ios: { scope: 'whenInUse', accuracy: 'reduced' },
    });

    try {
      await expect(startBackgroundDiscoveryLocation()).rejects.toThrow(
        /Precise location permission is required/i
      );

      setIsActiveDiscovery(true);
      const coords = await pushCurrentLocationOnce(true);
      expect(coords).toBeNull();
      expect(isDiscoveryActive()).toBe(false);
      expect(getLastKnownDiscoveryCoords()).toBeNull();
      expect(invalidated).toHaveBeenCalled();
    } finally {
      await stopBackgroundDiscoveryLocation();
      unsub();
    }
  });

  test('PD-005 a rejected background fix clears the previous fix and stops discovery', async () => {
    const invalidated = jest.fn();
    const unsubscribe = onBackgroundLocationInvalidated(invalidated);
    (Location.getForegroundPermissionsAsync as jest.Mock<() => Promise<any>>).mockResolvedValue({
      status: 'granted',
      ios: { scope: 'whenInUse', accuracy: 'full' },
    });
    const update = jest.spyOn(proximityApi, 'updateLocation')
      .mockResolvedValueOnce({} as never)
      .mockRejectedValueOnce(new ApiError('Invalid location', 400, 'VALIDATION_ERROR'));
    const sendFix = (latitude: number) => handleBackgroundLocationTask({
      data: { locations: [{ coords: { latitude, longitude: 77.6, accuracy: 12 }, timestamp: Date.now() }] },
    });
    try {
      setIsActiveDiscovery(true);
      await sendFix(12.97);
      expect(getLastKnownDiscoveryCoords()).toEqual({ latitude: 12.97, longitude: 77.6 });
      await sendFix(12.98);
      expect(update).toHaveBeenCalledTimes(2);
      expect(getLastKnownDiscoveryCoords()).toBeNull();
      expect(isDiscoveryActive()).toBe(false);
      expect(invalidated).toHaveBeenCalledTimes(1);
    } finally {
      unsubscribe();
      await stopBackgroundDiscoveryLocation();
    }
  });

  test('PD-005 handleBackgroundLocationTask clears invalid cached GPS (>150m) and stops discovery', async () => {
    const invalidated = jest.fn();
    const unsub = onBackgroundLocationInvalidated(invalidated);

    (Location.getForegroundPermissionsAsync as jest.Mock<() => Promise<any>>).mockResolvedValue({
      status: 'granted',
      canAskAgain: true,
      ios: { scope: 'whenInUse', accuracy: 'full' },
    });
    (Location.getCurrentPositionAsync as jest.Mock<() => Promise<any>>).mockResolvedValueOnce({
      coords: { latitude: 12.9716, longitude: 77.5946, accuracy: 12 },
      timestamp: Date.now(),
    });
    jest.spyOn(proximityApi, 'updateLocation').mockResolvedValue({} as never);

    try {
      const validCoords = await pushCurrentLocationOnce(true);
      expect(validCoords).toEqual({ latitude: 12.9716, longitude: 77.5946 });
      setIsActiveDiscovery(true);
      expect(getLastKnownDiscoveryCoords()).toEqual({ latitude: 12.9716, longitude: 77.5946 });

      // Background task receives inaccurate >150m reading -> must NOT cache and must stop discovery
      await handleBackgroundLocationTask({
        data: {
          locations: [
            {
              coords: { latitude: 12.98, longitude: 77.6, accuracy: 260 },
              timestamp: Date.now(),
            },
          ],
        },
      });

      expect(isDiscoveryActive()).toBe(false);
      expect(getLastKnownDiscoveryCoords()).toBeNull();
      expect(invalidated).toHaveBeenCalledTimes(1);
    } finally {
      await stopBackgroundDiscoveryLocation();
      unsub();
    }
  });

  test('1.023 ExploreProfileScreen Back button navigates to /explore', async () => {
    const replaceSpy = router.replace as jest.Mock;
    replaceSpy.mockClear();

    const screen = await render(<ExploreProfileScreen />);
    await fireEvent.press(screen.getByTestId('profile-back'));
    expect(replaceSpy).toHaveBeenCalledWith('/explore');
  });

  test('PD-005 rejects negative accuracy and invalid latitude without caching coordinates', async () => {
    const invalidated = jest.fn();
    const unsub = onBackgroundLocationInvalidated(invalidated);

    (Location.getForegroundPermissionsAsync as jest.Mock<() => Promise<any>>).mockResolvedValue({
      status: 'granted',
      canAskAgain: true,
      ios: { scope: 'whenInUse', accuracy: 'full' },
    });

    try {
      setIsActiveDiscovery(true);
      await handleBackgroundLocationTask({
        data: {
          locations: [
            {
              coords: { latitude: 12.9716, longitude: 77.5946, accuracy: -5 },
              timestamp: Date.now(),
            },
          ],
        },
      });
      expect(isDiscoveryActive()).toBe(false);
      expect(getLastKnownDiscoveryCoords()).toBeNull();

      setIsActiveDiscovery(true);
      await handleBackgroundLocationTask({
        data: {
          locations: [
            {
              coords: { latitude: 95, longitude: 77.5946, accuracy: 10 },
              timestamp: Date.now(),
            },
          ],
        },
      });
      expect(isDiscoveryActive()).toBe(false);
      expect(getLastKnownDiscoveryCoords()).toBeNull();
      expect(invalidated).toHaveBeenCalledTimes(2);
    } finally {
      await stopBackgroundDiscoveryLocation();
      unsub();
    }
  });
});
