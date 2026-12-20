import React from 'react';
import { afterEach, describe, expect, jest, test } from '@jest/globals';
import { cleanup, fireEvent, render } from '@testing-library/react-native';
import { MatchModal } from '../src/components/discover/MatchModal';
import { ProximityMatchModal } from '../src/components/proximity/ProximityMatchModal';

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
    Defs: View,
    RadialGradient: View,
    LinearGradient: View,
    Stop: View,
    Rect: View,
    Ellipse: View,
    Polygon: View,
  };
});

jest.mock('../src/components/MediaPromptsBackground', () => ({
  MediaPromptsBackground: () => null,
}));

jest.mock('react-native-reanimated', () => {
  const { View, ScrollView } = jest.requireActual('react-native') as typeof import('react-native');
  const chainable = {
    delay: () => chainable,
    duration: () => chainable,
    springify: () => chainable,
    damping: () => chainable,
    stiffness: () => chainable,
  };
  return {
    __esModule: true,
    default: {
      View,
      ScrollView,
      createAnimatedComponent: (Comp: unknown) => Comp,
    },
    ZoomIn: chainable,
    useAnimatedStyle: () => ({}),
    useReducedMotion: () => true,
    useSharedValue: (init: number) => ({ value: init }),
    withSpring: (val: number) => val,
  };
});

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useFocusEffect: (cb: () => void) => {
    const { useEffect } = jest.requireActual('react') as typeof import('react');
    useEffect(() => cb(), [cb]);
  },
}));

afterEach(() => {
  cleanup();
  jest.restoreAllMocks();
});

describe('Phase 9 — Chat & Communication UI', () => {
  test('MatchModal and ProximityMatchModal show shared interests, Open Chat, Meet Now, and no expiration countdown', async () => {
    const onOpenChat = jest.fn();
    const onMeetNow = jest.fn();
    const onBack = jest.fn();

    const discoverRender = await render(
      <MatchModal
        visible
        matchId="match-1"
        peerName="Priya"
        sharedInterests={['Coffee', 'Walk']}
        onOpenChat={onOpenChat}
        onMeetNow={onMeetNow}
        onBackToDiscover={onBack}
      />
    );

    expect(discoverRender.queryByText(/Expires in/i)).toBeNull();
    expect(discoverRender.queryByText(/30 minutes/i)).toBeNull();
    expect(discoverRender.getByText('Coffee')).toBeTruthy();
    expect(discoverRender.getByText('Open Chat')).toBeTruthy();
    expect(discoverRender.getByText('Meet Now')).toBeTruthy();

    fireEvent.press(discoverRender.getByText('Open Chat'));
    expect(onOpenChat).toHaveBeenCalledWith('match-1');
    fireEvent.press(discoverRender.getByText('Meet Now'));
    expect(onMeetNow).toHaveBeenCalledWith('match-1');

    const proxChat = jest.fn();
    const proxMeet = jest.fn();
    const proxClose = jest.fn();

    const proxRender = await render(
      <ProximityMatchModal
        visible
        matchId="match-2"
        partnerName="Asha"
        sharedInterests={['Hiking']}
        onSendMessage={proxChat}
        onMeetNow={proxMeet}
        onClose={proxClose}
      />
    );

    expect(proxRender.getByText('Hiking')).toBeTruthy();
    expect(proxRender.getByText('Open Chat')).toBeTruthy();
    expect(proxRender.getByText('Meet Now')).toBeTruthy();
    expect(proxRender.getByText('Dismiss')).toBeTruthy();
  });
});
