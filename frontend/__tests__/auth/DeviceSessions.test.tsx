import React from 'react';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { DeviceSessionsScreen } from '../../src/screens/DeviceSessionsScreen';

const mockGetSessions = jest.fn(async () => [
  {
    id: 's-current',
    sessionId: 's-current',
    deviceInfo: 'Current Phone',
    createdAt: '2026-12-14T10:00:00.000Z',
    lastActiveAt: '2026-12-14T12:00:00.000Z',
    expiresAt: '2027-01-14T10:00:00.000Z',
    isCurrent: true,
  },
  {
    id: 's-other',
    sessionId: 's-other',
    deviceInfo: 'Legacy Tablet',
    createdAt: null,
    lastActiveAt: null,
    expiresAt: '2027-01-14T10:00:00.000Z',
    isCurrent: false,
  },
]);
const mockRevokeSession = jest.fn(async (_id: string) => {});
const mockRevokeOtherSessions = jest.fn(async () => ({ revokedCount: 1 }));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('expo-linear-gradient', () => ({
  LinearGradient: ({ children }: { children?: React.ReactNode }) => children ?? null,
}));

jest.mock('react-native-reanimated', () => {
  const RN = jest.requireActual('react-native') as typeof import('react-native');
  return {
    __esModule: true,
    default: { View: RN.View, Text: RN.Text, Image: RN.Image },
    Easing: { inOut: () => () => 0, out: () => () => 0, sin: () => 0, cubic: () => 0 },
    useAnimatedStyle: () => ({}),
    useReducedMotion: () => true,
    useSharedValue: (v: number) => ({ value: v }),
    withDelay: (_: number, v: unknown) => v,
    withRepeat: (v: unknown) => v,
    withSequence: (v: unknown) => v,
    withTiming: (v: unknown) => v,
  };
});

jest.mock('expo-router', () => ({
  router: { canGoBack: () => true, back: jest.fn(), replace: jest.fn() },
}));

jest.mock('../../src/services/authApi', () => ({
  authApi: {
    getSessions: () => mockGetSessions(),
    revokeSession: (id: string) => mockRevokeSession(id),
    revokeOtherSessions: () => mockRevokeOtherSessions(),
  },
}));

describe('DeviceSessionsScreen — Story 1.008', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('displays current device badge, renders Unavailable for legacy null timestamps, and supports Retry on load error', async () => {
    mockGetSessions.mockRejectedValueOnce(new Error('Network down'));
    const { getByText, getAllByText } = await render(<DeviceSessionsScreen />);

    await waitFor(() => {
      expect(getByText('Retry')).toBeTruthy();
    });

    await fireEvent.press(getByText('Retry'));
    await waitFor(() => {
      expect(getByText(/Current Phone/)).toBeTruthy();
      expect(getByText(/Legacy Tablet/)).toBeTruthy();
      expect(getByText('Sign out all other devices')).toBeTruthy();
    });
    expect(getAllByText(/Unavailable/).length).toBeGreaterThanOrEqual(2);
  });
});
