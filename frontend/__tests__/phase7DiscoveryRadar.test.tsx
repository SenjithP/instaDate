import React from 'react';
import { afterEach, describe, expect, jest, test } from '@jest/globals';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { FiltersModal } from '../src/components/discover/FiltersModal';
import { NearbyProfileModal } from '../src/components/proximity/NearbyProfileModal';
import { LiveSessionEndedScreen } from '../src/screens/LiveSessionEndedScreen';
import { ProximityRadarScreen } from '../src/screens/ProximityRadarScreen';
import { proximityApi, type NearbyRadarUser } from '../src/services/proximityApi';
import { checkAndSyncPreciseLocation } from '../src/utils/locationGate';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
  SafeAreaView: ({ children }: { children?: React.ReactNode }) => children ?? null,
}));

jest.mock('expo-linear-gradient', () => ({
  LinearGradient: ({ children }: { children?: React.ReactNode }) => children ?? null,
}));

jest.mock('react-native-svg', () => {
  const { View } = jest.requireActual('react-native') as typeof import('react-native');
  return {
    __esModule: true,
    default: View,
    Svg: View,
    Circle: View,
    Line: View,
    Path: View,
  };
});

jest.mock('react-native-reanimated', () => {
  const { View, ScrollView } = jest.requireActual('react-native') as typeof import('react-native');
  const chainable = {
    delay: () => chainable,
    duration: () => chainable,
    springify: () => chainable,
    damping: () => chainable,
  };
  return {
    __esModule: true,
    default: {
      View,
      ScrollView,
      createAnimatedComponent: (Comp: unknown) => Comp,
    },
    Easing: { out: () => undefined, ease: undefined, linear: undefined },
    Extrapolation: { CLAMP: 'clamp' },
    FadeInUp: chainable,
    FadeInDown: chainable,
    interpolate: () => 0,
    useAnimatedScrollHandler: () => () => {},
    useAnimatedStyle: () => ({}),
    useReducedMotion: () => true,
    useSharedValue: (init: number) => ({
      value: init,
      set: (next: number) => {
        void next;
      },
    }),
    withRepeat: (v: unknown) => v,
    withSpring: (v: unknown) => v,
    withTiming: (v: unknown) => v,
  };
});

jest.mock('../src/components/ui/SurfaceCard', () => {
  const { View } = jest.requireActual('react-native') as typeof import('react-native');
  return {
    SurfaceCard: ({
      children,
      style,
    }: {
      children?: React.ReactNode;
      style?: unknown;
    }) => <View style={style as never}>{children}</View>,
  };
});

jest.mock('../src/components/ui/AnimatedPressable', () => {
  const { Pressable } = jest.requireActual('react-native') as typeof import('react-native');
  return {
    AnimatedPressable: ({
      children,
      onPress,
      disabled,
      testID,
      style,
    }: {
      children?: React.ReactNode;
      onPress?: () => void;
      disabled?: boolean;
      testID?: string;
      style?: unknown;
    }) => (
      <Pressable onPress={onPress} disabled={disabled} testID={testID} style={style as never}>
        {children}
      </Pressable>
    ),
  };
});

jest.mock('expo-router', () => {
  const mockRouter = {
    push: jest.fn(),
    replace: jest.fn(),
    back: jest.fn(),
  };
  return {
    router: mockRouter,
    useRouter: () => mockRouter,
    useLocalSearchParams: () => ({ reason: 'expired' }),
  };
});

jest.mock('../src/components/ProfileBackground', () => ({
  ProfileBackground: () => null,
}));

jest.mock('../src/components/MediaPromptsBackground', () => ({
  MediaPromptsBackground: () => null,
}));

jest.mock('../src/components/proximity/EmergencyContactModal', () => ({
  EmergencyContactModal: () => null,
}));

jest.mock('../src/components/proximity/ProximityMatchModal', () => ({
  ProximityMatchModal: () => null,
}));

jest.mock('../src/services/socketClient', () => ({
  getConnectedSocket: jest.fn(async () => null),
}));

jest.mock('../src/utils/safeHaptics', () => ({
  safeImpact: jest.fn(async () => {}),
}));

jest.mock('../src/utils/locationGate', () => ({
  checkAndSyncPreciseLocation: jest.fn(async () => ({ ok: true })),
}));

const mockStopDiscovery = jest.fn(async () => {});

jest.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({
    user: {
      id: 'user-1',
      displayName: 'Alex',
      isPaused: false,
      communityRulesAccepted: true,
      communityRulesAcceptedAt: '2026-01-01T00:00:00.000Z',
      isAgeVerified: true,
      ageVerificationStatus: 'VERIFIED',
      isPhotoVerified: true,
      photoVerificationStatus: 'VERIFIED',
      onboardingStep: 'ONBOARDING_COMPLETED',
    },
  }),
}));

jest.mock('../src/context/DiscoveryContext', () => ({
  useDiscovery: () => ({
    isDiscoveryOn: true,
    remainingSeconds: 5400,
    isLoadingState: false,
    stopDiscovery: mockStopDiscovery,
  }),
}));

const SAMPLE_PERSON: NearbyRadarUser = {
  userId: 'peer-1',
  name: 'Maya',
  age: 26,
  gender: 'Women',
  primaryPhoto: 'https://example.com/maya.jpg',
  isPhotoVerified: true,
  vibe: 'Coffee now',
  availabilityWindow: '15M',
  intentions: ['Friendship', 'Romance'],
  relationshipStructure: 'Monogamous',
  distanceBand: '~1200 m',
  approximateAngleDeg: 45,
  sharedTopicsCount: 2,
};

describe('Phase 7 — Discovery & Live Radar (1.028–1.032)', () => {
  afterEach(async () => {
    await cleanup();
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  test('renders 3 km Radar rings (500 m, 1.5 km, 3 km) and R1 empty state actions', async () => {
    jest.spyOn(proximityApi, 'getPendingSentInterests').mockResolvedValue({ interests: [] });
    jest.spyOn(proximityApi, 'getNearby').mockResolvedValue({
      nearby: [],
      recentAreaCount: 0,
    });

    const screen = await render(<ProximityRadarScreen />);

    await waitFor(() => {
      expect(screen.getByText('500 m')).toBeTruthy();
      expect(screen.getByText('1.5 km')).toBeTruthy();
      expect(screen.getByText('3 km')).toBeTruthy();
      expect(screen.getByTestId('radar-empty-adjust-filters')).toBeTruthy();
      expect(screen.getByTestId('radar-empty-future-plans')).toBeTruthy();
      expect(screen.getByTestId('radar-empty-existing-chats')).toBeTruthy();
    });

    await fireEvent.press(screen.getByTestId('radar-empty-future-plans'));
    expect(router.push).toHaveBeenCalledWith('/explore');

    await fireEvent.press(screen.getByTestId('radar-empty-existing-chats'));
    expect(router.push).toHaveBeenCalledWith('/(tabs)/chats');
    await screen.unmount();
  });

  test('clears stale profiles and shows Retry when Radar refresh fails, then recovers on Retry', async () => {
    jest.spyOn(proximityApi, 'getPendingSentInterests').mockResolvedValue({ interests: [] });
    const getNearbySpy = jest
      .spyOn(proximityApi, 'getNearby')
      .mockRejectedValue(new Error('Network offline'));

    const screen = await render(<ProximityRadarScreen />);

    await waitFor(() => {
      expect(screen.getByTestId('radar-error-banner')).toBeTruthy();
    });
    expect(screen.queryByText('Maya')).toBeNull();

    // Keep all automatic refreshes offline until the explicit retry.
    const beforeRetry = getNearbySpy.mock.calls.length;
    getNearbySpy.mockResolvedValue({ nearby: [SAMPLE_PERSON], recentAreaCount: 0 });
    await fireEvent.press(screen.getByTestId('radar-retry-button'));

    await waitFor(() => {
      expect(getNearbySpy.mock.calls.length).toBeGreaterThan(beforeRetry);
      expect(screen.queryByTestId('radar-error-banner')).toBeNull();
    });
    await screen.unmount();
  });

  test('NearbyProfileModal keeps profile open and shows plain-English error + Retry on failure', async () => {
    const onSkip = jest.fn(async () => {});
    const onInterested = jest
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(new Error('Connection timed out'))
      .mockResolvedValueOnce(undefined);

    const screen = await render(
      <NearbyProfileModal
        visible={true}
        person={SAMPLE_PERSON}
        onClose={jest.fn()}
        onSkip={onSkip}
        onInterested={onInterested}
      />
    );

    expect(screen.getAllByText('Available in 15 min').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Friendship').length).toBeGreaterThan(0);

    // Let mount reset timer flush before user interaction
    await new Promise((resolve) => setTimeout(resolve, 20));
    await fireEvent.press(screen.getByTestId('nearby-profile-interested-button'));

    await waitFor(() => {
      expect(onInterested).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('nearby-profile-action-error')).toBeTruthy();
      expect(screen.getByText('Connection timed out')).toBeTruthy();
    });

    await fireEvent.press(screen.getByTestId('nearby-profile-retry-button'));

    await waitFor(() => {
      expect(onInterested).toHaveBeenCalledTimes(2);
      expect(screen.queryByTestId('nearby-profile-action-error')).toBeNull();
    });
    await screen.unmount();
  });

  test('LiveSessionEndedScreen supports Restart Live (rechecking GPS) and Remain Offline', async () => {
    const screen = await render(<LiveSessionEndedScreen />);

    expect(screen.getByText('Your Live session has ended')).toBeTruthy();
    expect(
      screen.getByText('Your 90-minute Live Radar session has finished. You are now offline.')
    ).toBeTruthy();

    await fireEvent.press(screen.getByTestId('live-session-restart-button'));

    await waitFor(() => {
      expect(checkAndSyncPreciseLocation).toHaveBeenCalled();
      expect(router.replace).toHaveBeenCalledWith('/go-live/intentions');
    });

    await fireEvent.press(screen.getByTestId('live-session-remain-offline-button'));
    expect(router.replace).toHaveBeenCalledWith('/(tabs)');
    await screen.unmount();
  });

  test('FiltersModal Retry submits latest edited selections and supports Help/Exit', async () => {
    const onClose = jest.fn();
    const onApply = jest
      .fn<(filters: unknown) => Promise<void>>()
      .mockRejectedValueOnce(new Error('Save failed'))
      .mockResolvedValueOnce(undefined);

    const screen = await render(
      <FiltersModal
        visible={true}
        initialFilters={{
          maxDistanceKm: 3,
          minAge: 18,
          maxAge: 45,
          freeNowOnly: false,
        }}
        onApply={onApply}
        onClose={onClose}
      />
    );

    await fireEvent.press(screen.getByText('1 km'));
    await fireEvent.press(screen.getByText('Romance'));
    await fireEvent.press(screen.getByTestId('filters-apply-button'));

    await waitFor(() => {
      expect(screen.getByTestId('filters-error-banner')).toBeTruthy();
    });

    // Retry must submit the latest edited selections (maxDistanceKm=1, intentions=['Romance'])
    await fireEvent.press(screen.getByTestId('filters-retry-button'));
    await waitFor(() => {
      expect(onApply).toHaveBeenCalledTimes(2);
      expect(onApply).toHaveBeenLastCalledWith(
        expect.objectContaining({
          maxDistanceKm: 1,
          intentions: ['Romance'],
        })
      );
      expect(onClose).toHaveBeenCalled();
    });

    await fireEvent.press(screen.getByTestId('filters-help-button'));
    expect(router.push).toHaveBeenCalledWith('/help-center');
    await fireEvent.press(screen.getByTestId('filters-exit-button'));
    expect(router.replace).toHaveBeenCalledWith('/(tabs)');
    await screen.unmount();
  });

  test('NearbyProfileModal exposes Help and Exit actions', async () => {
    const onClose = jest.fn();
    const screen = await render(
      <NearbyProfileModal
        visible={true}
        person={SAMPLE_PERSON}
        onClose={onClose}
        onSkip={jest.fn(async () => {})}
        onInterested={jest.fn(async () => {})}
      />
    );

    await fireEvent.press(screen.getByTestId('nearby-profile-help-button'));
    expect(onClose).toHaveBeenCalled();
    expect(router.push).toHaveBeenCalledWith('/help-center');

    await fireEvent.press(screen.getByTestId('nearby-profile-exit-button'));
    expect(router.replace).toHaveBeenCalledWith('/(tabs)');
    await screen.unmount();
  });
});
