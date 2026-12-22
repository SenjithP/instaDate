import React from 'react';
import { BackHandler, Linking } from 'react-native';
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { OfflineBanner } from '../src/components/OfflineBanner';
import { NetworkProvider } from '../src/providers/NetworkProvider';
import { useAuth } from '../src/context/AuthContext';
import HelpCenterRoute from '../src/app/help-center';
import SupportTicketRoute from '../src/app/support-ticket';
import SupportTicketsRoute from '../src/app/support-tickets';
import ServiceUnavailableRoute from '../src/app/service-unavailable';
import UpdateRequiredRoute from '../src/app/update-required';
import GoPremiumRoute from '../src/app/premium';
import { DiscoverScreen } from '../src/screens/DiscoverScreen';
import { ProximityRadarScreen } from '../src/screens/ProximityRadarScreen';
import { supportApi, type SupportTicketItem } from '../src/services/supportApi';
import {
  appVersionApi,
  isValidStoreUrl,
} from '../src/services/appVersionApi';
import { pushCurrentLocationOnce } from '../src/services/backgroundDiscovery';
import { datingApi } from '../src/services/datingApi';
import { proximityApi, type NearbyRadarUser } from '../src/services/proximityApi';
import {
  buildReturnRoute,
  checkServiceReadiness,
  setServiceOutageReturnRoute,
} from '../src/services/serviceHealth';

const mockMemoryCache = new Map<string, unknown>();

jest.mock('../src/utils/localCache', () => ({
  readLocalJson: async (key: string) =>
    mockMemoryCache.has(key) ? mockMemoryCache.get(key) : null,
  writeLocalJson: async (key: string, value: unknown) => {
    mockMemoryCache.set(key, value);
    return true;
  },
  removeLocalItem: async (key: string) => {
    mockMemoryCache.delete(key);
    return true;
  },
  readUserLocalJson: async (userId: string | undefined | null, baseKey: string) => {
    if (!userId) return null;
    const key = `meetnow_u_${userId}_${baseKey}`;
    return mockMemoryCache.has(key) ? mockMemoryCache.get(key) : null;
  },
  writeUserLocalJson: async (
    userId: string | undefined | null,
    baseKey: string,
    value: unknown
  ) => {
    if (!userId) return false;
    const key = `meetnow_u_${userId}_${baseKey}`;
    mockMemoryCache.set(key, value);
    return true;
  },
  removeUserLocalItem: async (userId: string | undefined | null, baseKey: string) => {
    if (!userId) return false;
    const key = `meetnow_u_${userId}_${baseKey}`;
    mockMemoryCache.delete(key);
    return true;
  },
}));

jest.mock('../src/providers/AccessibilityProvider', () => ({
  AccessibilityProvider: ({ children }: { children?: React.ReactNode }) => children ?? null,
  useAccessibility: () => ({
    reducedMotion: false,
    textSize: 'medium',
    textScale: 1,
    highContrast: false,
    hapticsEnabled: true,
    syncPending: false,
    updateAccessibility: () => Promise.resolve(),
  }),
}));

jest.mock('../src/hooks/useExploreLocationGuard', () => ({
  useExploreLocationGuard: () => {},
}));

jest.mock('../src/context/DiscoveryContext', () => ({
  useDiscovery: () => ({
    isDiscoveryOn: true,
    remainingSeconds: 5400,
    isLoadingState: false,
    stopDiscovery: async () => {},
  }),
}));

jest.mock('../src/components/ProfileBackground', () => ({
  ProfileBackground: () => null,
}));

jest.mock('../src/components/proximity/EmergencyContactModal', () => ({
  EmergencyContactModal: () => null,
}));

jest.mock('../src/components/proximity/ProximityMatchModal', () => ({
  ProximityMatchModal: () => null,
}));

jest.mock('../src/components/proximity/NearbyProfileModal', () => ({
  NearbyProfileModal: () => null,
}));

jest.mock('../src/components/ui/SurfaceCard', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View } = require('react-native');
  return {
    SurfaceCard: ({ children, style }: { children?: React.ReactNode; style?: unknown }) => (
      <View style={style as never}>{children}</View>
    ),
  };
});

jest.mock('../src/components/ui/AnimatedPressable', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Pressable } = require('react-native');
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

jest.mock('react-native-svg', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View } = require('react-native');
  return {
    __esModule: true,
    default: View,
    Svg: View,
    Circle: View,
    Line: View,
    Path: View,
    Defs: View,
    LinearGradient: View,
    RadialGradient: View,
    Stop: View,
    Rect: View,
    G: View,
  };
});

jest.mock('../src/services/socketClient', () => ({
  getConnectedSocket: async () => null,
}));

jest.mock('../src/services/proximityApi', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { jest: gJest } = require('@jest/globals');
  return {
    proximityApi: {
      getNearby: gJest.fn(async () => ({ nearby: [], recentAreaCount: 0 })),
      getPendingSentInterests: gJest.fn(async () => ({ interests: [] })),
      updateLocation: gJest.fn(async () => ({})),
    },
  };
});

jest.mock('../src/services/backgroundDiscovery', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { jest: gJest } = require('@jest/globals');
  return {
    pushCurrentLocationOnce: gJest.fn(async () => ({ latitude: 12.97, longitude: 77.59 })),
  };
});

jest.mock('../src/services/datingApi', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { jest: gJest } = require('@jest/globals');
  return {
    datingApi: {
      getDiscoverFeed: gJest.fn(async () => ({
        profiles: [],
        nextCursor: null,
        appliedFilters: { maxDistanceKm: 3, minAge: 18, maxAge: 45, freeNowOnly: false },
      })),
      swipe: gJest.fn(),
    },
  };
});

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
  SafeAreaView: ({ children }: { children?: React.ReactNode }) => children ?? null,
}));

jest.mock('react-native-reanimated', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const RN = require('react-native');
  return {
    __esModule: true,
    default: {
      View: RN.View,
      Text: RN.Text,
      createAnimatedComponent: (c: unknown) => c,
    },
    Easing: {
      linear: () => 0,
      sin: () => 0,
      out: () => () => 0,
      inOut: () => () => 0,
      cubic: () => 0,
      quad: () => 0,
    },
    FadeInDown: { duration: () => ({}) },
    FadeInUp: { duration: () => ({ delay: () => ({}) }), delay: () => ({}) },
    useSharedValue: (v: unknown) => {
      const sv = { value: v, set: (nv: unknown) => { sv.value = nv; }, get: () => sv.value };
      return sv;
    },
    useAnimatedStyle: () => ({}),
    useAnimatedProps: () => ({}),
    useReducedMotion: () => true,
    interpolateColor: (_v: unknown, _i: unknown, o: string[]) => o[0] ?? '#000',
    withDelay: (_d: unknown, v: unknown) => v,
    withTiming: (v: unknown) => v,
    withSpring: (v: unknown) => v,
    withRepeat: (v: unknown) => v,
    withSequence: (...args: unknown[]) => args[0],
  };
});

jest.mock('expo-linear-gradient', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View } = require('react-native');
  return {
    LinearGradient: ({ children, ...rest }: { children?: React.ReactNode }) => (
      <View {...rest}>{children}</View>
    ),
  };
});

let netInfoListener: ((state: { isConnected: boolean; isInternetReachable: boolean }) => void) | null = null;

jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  default: {
    addEventListener: (cb: (state: { isConnected: boolean; isInternetReachable: boolean }) => void) => {
      netInfoListener = cb;
      return () => {
        netInfoListener = null;
      };
    },
    fetch: async () => ({
      isConnected: true,
      isInternetReachable: true,
    }),
  },
}));

jest.mock('expo-router', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { jest: gJest } = require('@jest/globals');
  const routerObj = {
    push: gJest.fn(),
    replace: gJest.fn(),
    back: gJest.fn(),
    canGoBack: () => true,
  };
  return {
    router: routerObj,
    useRouter: () => routerObj,
    useLocalSearchParams: gJest.fn(() => ({})),
  };
});

jest.mock('../src/context/AuthContext', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { jest: gJest } = require('@jest/globals');
  return {
    useAuth: gJest.fn(() => ({
      user: { id: 'user-p17-a', email: 'a@example.com' },
      isAuthenticated: true,
    })),
  };
});

jest.mock('../src/services/supportApi', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { jest: gJest } = require('@jest/globals');
  return {
    supportApi: {
      createTicket: gJest.fn(),
      listTickets: gJest.fn(),
      getTicket: gJest.fn(),
    },
  };
});

describe('Phase 17 — Help, Support, Offline, Outage & Forced Update', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockMemoryCache.clear();
    netInfoListener = null;
    (useLocalSearchParams as jest.Mock).mockReturnValue({});
    (useAuth as jest.Mock).mockReturnValue({
      user: { id: 'user-p17-a', email: 'a@example.com' },
      isAuthenticated: true,
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('OfflineBanner appears when disconnected and links to offline safety help', async () => {
    const view = await render(
      <NetworkProvider>
        <OfflineBanner />
      </NetworkProvider>
    );

    expect(netInfoListener).toBeTruthy();
    await act(async () => {
      netInfoListener?.({ isConnected: false, isInternetReachable: false });
    });

    await waitFor(() => {
      expect(view.getByTestId('global-offline-banner')).toBeTruthy();
    });

    await fireEvent.press(view.getByTestId('offline-safety-help-btn'));
    expect(router.push).toHaveBeenCalledWith('/help-center?topic=offline-safety');
  });

  test('DiscoverScreen requires fresh GPS on reconnect and never restores stale swiped card after disconnect', async () => {
    const pushLocMock = pushCurrentLocationOnce as jest.MockedFunction<typeof pushCurrentLocationOnce>;
    const feedMock = datingApi.getDiscoverFeed as jest.MockedFunction<typeof datingApi.getDiscoverFeed>;
    const swipeMock = datingApi.swipe as jest.MockedFunction<typeof datingApi.swipe>;

    feedMock.mockResolvedValue({
      profiles: [
        {
          id: 'peer-1',
          name: 'Alex',
          age: 26,
          gender: 'Women',
          distanceBand: '~500 m',
          isFreeNow: true,
          freeNowMinutesLeft: 45,
          isBoosted: false,
          intentions: ['Casual'],
          isPhotoVerified: true,
          media: [],
          about_me: null,
          date_vibes: null,
          lets_chat_about: null,
        },
      ],
      nextCursor: null,
      appliedFilters: { maxDistanceKm: 3, minAge: 18, maxAge: 45, freeNowOnly: false },
    });

    let rejectSwipe!: (err: Error) => void;
    swipeMock.mockImplementationOnce(
      () =>
        new Promise((_res, rej) => {
          rejectSwipe = rej;
        })
    );

    const view = await render(
      <NetworkProvider>
        <DiscoverScreen />
      </NetworkProvider>
    );

    await waitFor(() => {
      expect(view.getByText(/Alex/)).toBeTruthy();
    });

    // Swipe while online, then go offline before swipe response settles -> card must NOT be restored
    await fireEvent.press(view.getByLabelText('Like'));
    await act(async () => {
      netInfoListener?.({ isConnected: false, isInternetReachable: false });
    });
    await act(async () => {
      rejectSwipe(new Error('Network lost'));
    });
    expect(view.queryByText(/Alex/)).toBeNull();

    // Reconnect when fresh GPS is delayed and fails -> must NOT call getDiscoverFeed even on retry
    feedMock.mockClear();
    let resolveDelayedGps!: (coords: { latitude: number; longitude: number } | null) => void;
    pushLocMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveDelayedGps = resolve;
        })
    );
    await act(async () => {
      netInfoListener?.({ isConnected: true, isInternetReachable: true });
    });
    expect(feedMock).not.toHaveBeenCalled();
    await act(async () => {
      resolveDelayedGps(null);
    });
    await waitFor(() => {
      expect(pushLocMock).toHaveBeenCalledWith(true);
      expect(router.replace).toHaveBeenCalledWith('/location-unavailable?reason=unavailable&target=explore');
    });
    expect(feedMock).not.toHaveBeenCalled();

    // Reconnect when fresh GPS succeeds -> loads feed
    pushLocMock.mockResolvedValueOnce({ latitude: 12.97, longitude: 77.59 });
    await act(async () => {
      netInfoListener?.({ isConnected: false, isInternetReachable: false });
    });
    await act(async () => {
      netInfoListener?.({ isConnected: true, isInternetReachable: true });
    });
    await waitFor(() => {
      expect(feedMock).toHaveBeenCalledTimes(1);
    });
  });

  test('DiscoverScreen rejects stale responses, ignores earlier-generation GPS on rapid reconnect, and enforces fresh GPS after remount', async () => {
    const pushLocMock = pushCurrentLocationOnce as jest.MockedFunction<typeof pushCurrentLocationOnce>;
    const feedMock = datingApi.getDiscoverFeed as jest.MockedFunction<typeof datingApi.getDiscoverFeed>;

    let resolveStaleFeed!: (data: Awaited<ReturnType<typeof datingApi.getDiscoverFeed>>) => void;
    feedMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveStaleFeed = resolve;
        })
    );

    const view = await render(
      <NetworkProvider>
        <DiscoverScreen key="mount-1" />
      </NetworkProvider>
    );

    // Go offline while initial feed is in-flight, then resolve stale feed -> StalePerson must never render
    await act(async () => {
      netInfoListener?.({ isConnected: false, isInternetReachable: false });
    });
    await act(async () => {
      resolveStaleFeed({
        profiles: [
          {
            id: 'stale-peer',
            name: 'StalePerson',
            age: 29,
            gender: 'Women',
            distanceBand: '~500 m',
            isFreeNow: true,
            freeNowMinutesLeft: 30,
            isBoosted: false,
            intentions: ['Casual'],
            isPhotoVerified: true,
            media: [],
            about_me: null,
            date_vibes: null,
            lets_chat_about: null,
          },
        ],
        nextCursor: null,
        appliedFilters: { maxDistanceKm: 3, minAge: 18, maxAge: 45, freeNowOnly: false },
      });
    });
    expect(view.queryByText(/StalePerson/)).toBeNull();

    // Rapid reconnect: gen=1 GPS hangs, disconnect + reconnect to gen=2 where gen=2 GPS fails
    feedMock.mockClear();
    let resolveGen1Gps!: (coords: { latitude: number; longitude: number } | null) => void;
    pushLocMock
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveGen1Gps = resolve;
          })
      )
      .mockResolvedValueOnce(null);

    await act(async () => {
      netInfoListener?.({ isConnected: true, isInternetReachable: true });
    });
    await act(async () => {
      netInfoListener?.({ isConnected: false, isInternetReachable: false });
    });
    await act(async () => {
      netInfoListener?.({ isConnected: true, isInternetReachable: true });
    });
    // Resolve gen=1 GPS with valid coords after gen=2 has started -> must be ignored
    await act(async () => {
      resolveGen1Gps({ latitude: 12.97, longitude: 77.59 });
    });
    expect(feedMock).not.toHaveBeenCalled();

    // Remount DiscoverScreen while gen=2 is still unvalidated -> newly mounted screen must still call pushCurrentLocationOnce
    pushLocMock.mockClear();
    pushLocMock.mockResolvedValueOnce({ latitude: 12.97, longitude: 77.59 });
    feedMock.mockResolvedValueOnce({
      profiles: [],
      nextCursor: null,
      appliedFilters: { maxDistanceKm: 3, minAge: 18, maxAge: 45, freeNowOnly: false },
    });
    await view.rerender(
      <NetworkProvider>
        <DiscoverScreen key="mount-2" />
      </NetworkProvider>
    );
    await waitFor(() => {
      expect(pushLocMock).toHaveBeenCalledWith(true);
      expect(feedMock).toHaveBeenCalledTimes(1);
    });
  });

  test('ProximityRadarScreen clears stale pins on disconnect, blocks polling during delayed GPS, ignores earlier-generation GPS, and recovers after fresh GPS', async () => {
    jest.useFakeTimers();
    try {
      const pushLocMock = pushCurrentLocationOnce as jest.MockedFunction<typeof pushCurrentLocationOnce>;
      const nearbyMock = proximityApi.getNearby as jest.MockedFunction<typeof proximityApi.getNearby>;

      const initialPin: NearbyRadarUser = {
        userId: 'radar-peer-1',
        name: 'Maya',
        age: 26,
        gender: 'Women',
        primaryPhoto: 'https://example.com/maya.jpg',
        isPhotoVerified: true,
        distanceBand: '~200 m',
        approximateAngleDeg: 45,
        sharedTopicsCount: 1,
        intentions: ['Casual'],
      };
      const recoveredPin: NearbyRadarUser = {
        ...initialPin,
        userId: 'radar-peer-2',
        name: 'Elena',
      };

      nearbyMock.mockResolvedValueOnce({ nearby: [initialPin], recentAreaCount: 0 });

      const view = await render(
        <NetworkProvider>
          <ProximityRadarScreen />
        </NetworkProvider>
      );

      // Switch to View People (LIST mode) to inspect visible nearby profiles
      await fireEvent.press(view.getByTestId('radar-view-people-button'));

      // Initial mount loads pin
      await act(async () => {
        await jest.advanceTimersByTimeAsync(50);
      });
      await waitFor(() => {
        expect(view.getByText(/Maya/)).toBeTruthy();
      });

      // Disconnect immediately clears stale pin
      await act(async () => {
        netInfoListener?.({ isConnected: false, isInternetReachable: false });
      });
      await waitFor(() => {
        expect(view.queryByText(/Maya/)).toBeNull();
      });

      // Rapid reconnect with delayed gen=1 GPS -> gen=2 GPS hangs; 15s polling must NOT call getNearby before GPS succeeds
      nearbyMock.mockClear();
      let resolveGen1Gps!: (coords: { latitude: number; longitude: number } | null) => void;
      let resolveGen2Gps!: (coords: { latitude: number; longitude: number } | null) => void;
      pushLocMock
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              resolveGen1Gps = resolve;
            })
        )
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              resolveGen2Gps = resolve;
            })
        );

      await act(async () => {
        netInfoListener?.({ isConnected: true, isInternetReachable: true });
      });
      await act(async () => {
        netInfoListener?.({ isConnected: false, isInternetReachable: false });
      });
      await act(async () => {
        netInfoListener?.({ isConnected: true, isInternetReachable: true });
      });

      // Resolve gen=1 GPS after gen=2 started -> ignored
      await act(async () => {
        resolveGen1Gps({ latitude: 12.97, longitude: 77.59 });
      });
      // Advance 15s polling interval while gen=2 GPS is still pending -> getNearby must NOT be called
      await act(async () => {
        await jest.advanceTimersByTimeAsync(15_000);
      });
      expect(nearbyMock).not.toHaveBeenCalled();

      // Resolve gen=2 GPS -> fresh Radar pin loads
      nearbyMock.mockResolvedValue({ nearby: [recoveredPin], recentAreaCount: 0 });
      await act(async () => {
        resolveGen2Gps({ latitude: 12.97, longitude: 77.59 });
        await jest.advanceTimersByTimeAsync(50);
      });
      await waitFor(() => {
        expect(nearbyMock).toHaveBeenCalled();
        expect(view.getByText(/Elena/)).toBeTruthy();
      });
    } finally {
      jest.useRealTimers();
    }
  });

  test('HelpCenter renders offline safety guidance, interactive FAQs, and unified age-restriction entry', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ topic: 'age-restriction' });
    const view = await render(<HelpCenterRoute />);

    expect(view.getByTestId('help-offline-safety-card')).toBeTruthy();
    expect(view.getByTestId('help-faq-list')).toBeTruthy();
    expect(view.getByTestId('help-age-eligibility-card')).toBeTruthy();

    await fireEvent.press(view.getByTestId('help-age-support-btn'));
    expect(router.push).toHaveBeenCalledWith(
      '/support-ticket?category=AGE_RESTRICTION&returnTo=%2Fhelp-center%3Ftopic%3Dage-restriction'
    );

    await fireEvent.press(view.getByTestId('help-faq-faq-safety-sos'));
    expect(view.getByText(/Press and hold the SOS button for 2\.5 seconds/i)).toBeTruthy();
  });

  test('SupportTicket preserves user-scoped draft without overwrite race, supports AGE_RESTRICTION, and reuses clientSubmissionId', async () => {
    // Seed an unrelated general support draft to verify Eligibility mode does not overwrite or load it
    mockMemoryCache.set('meetnow_u_user-p17-a_support_ticket_draft', {
      category: 'ACCOUNT_ACCESS',
      contactEmail: 'general@example.com',
      message: 'Unrelated general draft message',
      clientSubmissionId: 'sub_general_1',
    });
    (useLocalSearchParams as jest.Mock).mockReturnValue({
      category: 'AGE_RESTRICTION',
      returnTo: '/age-restriction',
    });
    const createMock = supportApi.createTicket as jest.MockedFunction<typeof supportApi.createTicket>;
    createMock.mockRejectedValueOnce(new Error('Network unavailable'));
    createMock.mockResolvedValueOnce({
      deduplicated: false,
      ticket: {
        id: 'ticket-123',
        category: 'AGE_RESTRICTION',
        contactEmail: 'a@example.com',
        message: 'Entered wrong birth year during onboarding.',
        status: 'OPEN',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    });

    const firstMount = await render(<SupportTicketRoute />);
    await waitFor(() => {
      expect(firstMount.getByTestId('support-ticket-message-input')).toBeTruthy();
    });

    await fireEvent.press(firstMount.getByTestId('support-ticket-back-btn'));
    expect(router.replace).toHaveBeenCalledWith('/age-restriction');

    await fireEvent.changeText(firstMount.getByTestId('support-ticket-email-input'), 'a@example.com');
    await fireEvent.changeText(
      firstMount.getByTestId('support-ticket-message-input'),
      'Entered wrong birth year during onboarding.'
    );
    await firstMount.unmount();

    // Remounting for same user restores draft without overwriting it
    const secondMount = await render(<SupportTicketRoute />);
    await waitFor(() => {
      expect(secondMount.getByTestId('support-ticket-message-input').props.value).toBe(
        'Entered wrong birth year during onboarding.'
      );
    });

    // First attempt fails -> keeps draft & error
    await fireEvent.press(secondMount.getByTestId('support-ticket-submit-btn'));
    await waitFor(() => {
      expect(secondMount.getByTestId('support-ticket-error')).toBeTruthy();
    });

    // Retry uses identical clientSubmissionId & clears draft on success
    await fireEvent.press(secondMount.getByTestId('support-ticket-submit-btn'));
    await waitFor(() => {
      expect(secondMount.getByTestId('support-ticket-confirmation')).toBeTruthy();
    });
    expect(createMock).toHaveBeenCalledTimes(2);
    expect(createMock.mock.calls[0][0].category).toBe('AGE_RESTRICTION');
    expect(createMock.mock.calls[0][0].clientSubmissionId).toBe(
      createMock.mock.calls[1][0].clientSubmissionId
    );
    expect(mockMemoryCache.has('meetnow_u_user-p17-a_support_ticket_draft_eligibility')).toBe(false);
    expect(mockMemoryCache.has('meetnow_u_user-p17-a_support_ticket_draft')).toBe(true);
  });

  test('SupportTickets lists submitted tickets with status badges', async () => {
    const listMock = supportApi.listTickets as jest.MockedFunction<typeof supportApi.listTickets>;
    const sampleTickets: SupportTicketItem[] = [
      {
        id: 'ticket-abc',
        category: 'SAFETY',
        contactEmail: 'a@example.com',
        message: 'Testing status tracking',
        status: 'IN_REVIEW',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ];
    listMock.mockResolvedValueOnce({ tickets: sampleTickets });

    const view = await render(<SupportTicketsRoute />);

    await waitFor(() => {
      expect(view.getByText('Testing status tracking')).toBeTruthy();
      expect(view.getByText('IN_REVIEW')).toBeTruthy();
    });
  });

  test('ServiceUnavailable preserves full route with query params and restores it on readiness recovery', async () => {
    const fullRoute = buildReturnRoute('/help-center', { topic: 'age-restriction' });
    expect(fullRoute).toBe('/help-center?topic=age-restriction');
    setServiceOutageReturnRoute(fullRoute);

    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ status: 'ready' }),
    } as unknown as Response);

    const view = await render(<ServiceUnavailableRoute />);

    await fireEvent.press(view.getByTestId('service-unavailable-retry-btn'));
    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/help-center?topic=age-restriction');
    });
    expect(fetchSpy).toHaveBeenCalled();

    // Direct checkServiceReadiness handles 503 safely
    fetchSpy.mockResolvedValueOnce({
      ok: false,
      status: 503,
      json: async () => ({ status: 'degraded' }),
    } as unknown as Response);
    const result = await checkServiceReadiness();
    expect(result.ready).toBe(false);
    expect(result.status).toBe('degraded');
  });

  test('UpdateRequired blocks hardware back, restricts store URLs to trusted HTTPS domains, handles recheck failure, and exits when supported', async () => {
    expect(isValidStoreUrl('https://apps.apple.com/app/meetnow', 'ios')).toBe(true);
    expect(isValidStoreUrl('https://play.google.com/store/apps/details?id=com.meetnow.app', 'android')).toBe(true);
    expect(isValidStoreUrl('https://meetnow.app', 'web')).toBe(true);
    expect(isValidStoreUrl('http://meetnow.app', 'web')).toBe(false);
    expect(isValidStoreUrl('https://evil.example.com/app', 'ios')).toBe(false);
    expect(isValidStoreUrl('https://play.google.com/store/apps/details?id=com.meetnow.app', 'ios')).toBe(false);

    const backSpy = jest.spyOn(BackHandler, 'addEventListener');
    (useLocalSearchParams as jest.Mock).mockReturnValue({
      minVersion: '2.0.0',
      storeUrl: 'https://evil.example.com/phish',
    });

    const invalidView = await render(<UpdateRequiredRoute />);
    expect(backSpy).toHaveBeenCalledWith('hardwareBackPress', expect.any(Function));
    await fireEvent.press(invalidView.getByTestId('update-required-store-btn'));
    expect(invalidView.getByTestId('update-required-error')).toBeTruthy();
    await invalidView.unmount();

    (useLocalSearchParams as jest.Mock).mockReturnValue({
      minVersion: '2.0.0',
      storeUrl: 'https://apps.apple.com/app/meetnow',
    });
    const canOpenSpy = jest.spyOn(Linking, 'canOpenURL').mockResolvedValue(true);
    const openUrlSpy = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined as never);

    const view = await render(<UpdateRequiredRoute />);
    await fireEvent.press(view.getByTestId('update-required-store-btn'));
    await waitFor(() => {
      expect(canOpenSpy).toHaveBeenCalledWith('https://apps.apple.com/app/meetnow');
      expect(openUrlSpy).toHaveBeenCalledWith('https://apps.apple.com/app/meetnow');
    });

    // Offline / failed recheck shows error and never forces update
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('Offline'));
    await fireEvent.press(view.getByTestId('update-required-recheck-btn'));
    await waitFor(() => {
      expect(view.getByTestId('update-required-error')).toBeTruthy();
    });
    expect(await appVersionApi.checkMinimumVersion()).toBeNull();

    // Supported recheck exits mandatory update screen
    fetchSpy.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        data: {
          platform: 'web',
          minSupportedVersion: '1.0.0',
          latestVersion: '1.0.0',
          storeUrl: 'https://meetnow.app',
          updateRequired: false,
        },
      }),
    } as unknown as Response);
    await fireEvent.press(view.getByTestId('update-required-recheck-btn'));
    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/');
    });
  });

  test('GoPremium renders honest research preview without fake signup and Dismiss navigates back', async () => {
    const view = await render(<GoPremiumRoute />);

    expect(view.getByTestId('premium-research-preview-card')).toBeTruthy();
    expect(view.queryByTestId('premium-preview-join-btn')).toBeNull();

    await fireEvent.press(view.getByTestId('premium-preview-dismiss-btn'));
    expect(router.back).toHaveBeenCalled();
  });
});
