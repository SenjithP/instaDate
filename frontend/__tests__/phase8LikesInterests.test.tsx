import React from 'react';
import { afterEach, describe, expect, jest, test } from '@jest/globals';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { InterestExpiredScreen } from '../src/screens/InterestExpiredScreen';
import { InterestSentScreen } from '../src/screens/InterestSentScreen';
import { LikesScreen } from '../src/screens/LikesScreen';
import { datingApi, type DiscoverCard } from '../src/services/datingApi';
import { proximityApi } from '../src/services/proximityApi';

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

jest.mock('../src/components/ProfileBackground', () => ({
  ProfileBackground: () => null,
}));

jest.mock('../src/components/MediaPromptsBackground', () => ({
  MediaPromptsBackground: () => null,
}));

jest.mock('../src/components/proximity/NearbyProfileModal', () => ({
  NearbyProfileModal: () => null,
}));

jest.mock('../src/components/proximity/ProximityMatchModal', () => ({
  ProximityMatchModal: () => null,
}));

jest.mock('../src/services/socketClient', () => ({
  getConnectedSocket: jest.fn(async () => null),
}));

jest.mock('expo-secure-store', () => ({
  setItemAsync: jest.fn(async () => {}),
  getItemAsync: jest.fn(async () => null),
  deleteItemAsync: jest.fn(async () => {}),
}));

jest.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'u1', displayName: 'Alex' },
  }),
}));

const mockExpiresAt = new Date(Date.now() + 14 * 60 * 1000).toISOString();

jest.mock('expo-router', () => {
  const mockRouter = {
    push: jest.fn(),
    replace: jest.fn(),
    back: jest.fn(),
    canGoBack: jest.fn(() => true),
  };
  return {
    router: mockRouter,
    useRouter: () => mockRouter,
    useLocalSearchParams: () => ({
      interestId: 'int-1',
      toUserId: 'peer-1',
      toName: 'Priya',
      expiresAt: mockExpiresAt,
    }),
  };
});

const SAMPLE_LIKE: DiscoverCard = {
  id: 'peer-1',
  name: 'Priya',
  age: 25,
  distanceBand: '~800 m',
  isPhotoVerified: true,
  isFreeNow: true,
  freeNowMinutesLeft: 45,
  isBoosted: false,
  interestId: 'int-1',
  interestExpiresAt: mockExpiresAt,
  media: [
    {
      slotIndex: 0,
      publicId: 'p1',
      url: 'https://example.com/priya.jpg',
      type: 'image',
      mimeType: 'image/jpeg',
      sizeBytes: 12000,
    },
  ],
  about_me: null,
  date_vibes: null,
  lets_chat_about: null,
};

describe('Phase 8 — Likes, Interest Sent & Interest Expired (1.033–1.035)', () => {
  afterEach(async () => {
    await cleanup();
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  test('LikesScreen shows error + Retry on load failure, then renders unblurred free Likes with Like Back & Pass', async () => {
    const getLikesSpy = jest
      .spyOn(datingApi, 'getLikes')
      .mockRejectedValueOnce(new Error('Network offline'))
      .mockResolvedValueOnce({
        isPremium: false,
        totalCount: 1,
        likes: [SAMPLE_LIKE],
      });

    const screen = await render(<LikesScreen />);

    await waitFor(() => {
      expect(screen.getByTestId('likes-load-error')).toBeTruthy();
    });

    await fireEvent.press(screen.getByTestId('likes-load-retry'));

    await waitFor(() => {
      expect(getLikesSpy).toHaveBeenCalledTimes(2);
      expect(screen.getByTestId('like-card-peer-1')).toBeTruthy();
      expect(screen.getByTestId('like-card-like-peer-1')).toBeTruthy();
      expect(screen.getByTestId('like-card-pass-peer-1')).toBeTruthy();
    });

    const respondSpy = jest
      .spyOn(proximityApi, 'respondToInterest')
      .mockRejectedValueOnce(new Error('Timeout'))
      .mockResolvedValueOnce({ status: 'ACCEPTED', match: { id: 'm1', users: ['u1', 'peer-1'], status: 'ACTIVE' } });

    await fireEvent.press(screen.getByTestId('like-card-like-peer-1'));
    await waitFor(() => {
      expect(screen.getByTestId('likes-action-error')).toBeTruthy();
      expect(screen.getByTestId('like-card-peer-1')).toBeTruthy();
    });

    await fireEvent.press(screen.getByTestId('likes-action-retry'));
    await waitFor(() => {
      expect(respondSpy).toHaveBeenCalledTimes(2);
      expect(screen.queryByTestId('like-card-peer-1')).toBeNull();
    });
    await screen.unmount();
  });

  test('InterestSentScreen displays 15-min countdown, confirms Withdraw, and recovers on failure', async () => {
    jest.spyOn(proximityApi, 'getInterestStatus').mockResolvedValue({
      interest: {
        id: 'int-1',
        fromUserId: 'u1',
        toUserId: 'peer-1',
        toName: 'Priya',
        status: 'PENDING',
        expiresAt: mockExpiresAt,
      },
    });
    const withdrawSpy = jest
      .spyOn(proximityApi, 'withdrawInterest')
      .mockRejectedValueOnce(new Error('Withdraw failed'))
      .mockResolvedValueOnce({
        status: 'WITHDRAWN',
        interest: { id: 'int-1', status: 'WITHDRAWN' },
      });

    const screen = await render(<InterestSentScreen />);

    expect(screen.getByText('Interest sent')).toBeTruthy();
    expect(screen.getByText('Waiting for Priya to respond.')).toBeTruthy();
    expect(screen.getByTestId('interest-sent-countdown')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('interest-sent-withdraw-button'));
    expect(screen.getByTestId('interest-sent-confirm-box')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('interest-sent-confirm-withdraw'));
    await waitFor(() => {
      expect(screen.getByTestId('interest-sent-error')).toBeTruthy();
    });

    await fireEvent.press(screen.getByTestId('interest-sent-retry'));
    await waitFor(() => {
      expect(withdrawSpy).toHaveBeenCalledTimes(2);
      expect(router.back).toHaveBeenCalled();
    });
    await screen.unmount();
  });

  test('InterestExpiredScreen renders Explore, Go Live, and Back recovery actions', async () => {
    const screen = await render(<InterestExpiredScreen />);

    expect(screen.getByText('Interest expired')).toBeTruthy();
    expect(
      screen.getByText('No match this time. Discover someone new nearby.')
    ).toBeTruthy();

    await fireEvent.press(screen.getByTestId('interest-expired-explore-button'));
    expect(router.replace).toHaveBeenCalledWith('/explore');

    await fireEvent.press(screen.getByTestId('interest-expired-go-live-button'));
    expect(router.replace).toHaveBeenCalledWith('/go-live/availability');

    await fireEvent.press(screen.getByTestId('interest-expired-back'));
    expect(router.replace).toHaveBeenCalledWith('/(tabs)');
    await screen.unmount();
  });
});
