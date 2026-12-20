import React from 'react';
import { afterEach, describe, expect, jest, test } from '@jest/globals';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import { ChatsListScreen } from '../src/screens/ChatsListScreen';
import { datingApi, type ChatConversation } from '../src/services/datingApi';
import { draftStorage } from '../src/services/draftStorage';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
  SafeAreaView: ({ children }: { children?: React.ReactNode }) => children ?? null,
}));

jest.mock('expo-linear-gradient', () => ({
  LinearGradient: ({ children }: { children?: React.ReactNode }) => children ?? null,
}));

jest.mock('../src/components/MediaPromptsBackground', () => ({
  MediaPromptsBackground: () => null,
}));

jest.mock('react-native-reanimated', () => {
  const { View, ScrollView } = jest.requireActual('react-native') as typeof import('react-native');
  return {
    __esModule: true,
    default: {
      View,
      ScrollView,
      createAnimatedComponent: (Comp: unknown) => Comp,
    },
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

jest.mock('@react-native-community/netinfo', () => ({
  useNetInfo: () => ({ isConnected: false }),
}));

let mockUserId = 'user-1';
jest.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({ user: { id: mockUserId } }),
}));

jest.mock('../src/services/socketClient', () => ({
  getConnectedSocket: jest.fn(async () => null),
}));

afterEach(() => {
  cleanup();
  jest.restoreAllMocks();
  mockUserId = 'user-1';
});

describe('Phase 9 — ChatsListScreen Offline Cache & Isolation', () => {
  test('an empty server response on retry replaces a cached conversation', async () => {
    jest.spyOn(datingApi, 'getChats')
      .mockRejectedValueOnce(new Error('Offline'))
      .mockResolvedValue({ conversations: [] });
    jest.spyOn(draftStorage, 'getItem').mockResolvedValue(JSON.stringify([{
      matchId: 'previous-match',
      peer: { id: 'peer', name: 'Previous match' },
      lastMessage: { text: 'Cached preview' },
      unreadCount: 0,
    }]));
    const write = jest.spyOn(draftStorage, 'setItem').mockResolvedValue(undefined);
    const screen = await render(<ChatsListScreen />);
    await screen.findByText('Cached preview');
    await fireEvent.press(await screen.findByText('Retry'));
    await screen.findByText('No matches yet');
    expect(screen.queryByText('Cached preview')).toBeNull();
    expect(write).toHaveBeenCalledWith('cachedChatsList_user-1', '[]');
  });

  test('displays user-scoped offline cached conversations and isolates accounts', async () => {
    const aliceChats: ChatConversation[] = [
      {
        matchId: 'match-alice-1',
        status: 'PENDING_DATE',
        remainingSeconds: 0,
        peer: {
          id: 'peer-1',
          name: 'AlicePeer',
          age: 26,
          isPhotoVerified: true,
          primaryPhotoUrl: null,
        },
        unreadCount: 1,
        lastMessage: {
          id: 'm1',
          senderId: 'peer-1',
          text: 'See you at 5!',
          createdAt: new Date().toISOString(),
        },
      },
    ];

    jest.spyOn(datingApi, 'getChats').mockRejectedValue(new Error('Network offline'));
    jest.spyOn(draftStorage, 'getItem').mockImplementation(async (key: string) => {
      if (key === 'cachedChatsList_user-1') {
        return JSON.stringify(aliceChats);
      }
      return null;
    });

    const { getByText, queryByText, rerender } = await render(<ChatsListScreen />);

    await waitFor(() => {
      expect(getByText("You're offline — showing cached conversations")).toBeTruthy();
      expect(getByText('See you at 5!')).toBeTruthy();
    });

    mockUserId = 'user-2';
    await rerender(<ChatsListScreen />);

    await waitFor(() => {
      expect(queryByText('See you at 5!')).toBeNull();
    });
  });
});
