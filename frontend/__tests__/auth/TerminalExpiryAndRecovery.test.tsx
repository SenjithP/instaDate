import React from 'react';
import './loadNativeControls';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, render, waitFor } from '@testing-library/react-native';
import DeviceSessionsRoute from '../../src/app/device-sessions';
import ChatRoomRoute from '../../src/app/chat/[matchId]';
import { ApiError } from '../../src/services/apiClient';
import { authStorage } from '../../src/services/authStorage';
import { draftStorage } from '../../src/services/draftStorage';

const mockReplace = jest.fn();
const mockPush = jest.fn();
const mockBack = jest.fn();
const mockCanGoBack = jest.fn(() => false);
const mockGetMessages = jest.fn<(id: string) => Promise<{ messages: unknown[] }>>();
const mockSendMessage = jest.fn();
const mockGetSessions = jest.fn<() => Promise<unknown[]>>();
const mockRefreshProfile = jest.fn<() => Promise<void>>();
let mockExpiryActive = false;

let mockAuthState = {
  user: { id: 'user-a', displayName: 'Alice' } as { id: string; displayName: string } | null,
  isAuthenticated: true,
  isLoading: false,
  authStatus: 'authenticated' as 'checking' | 'authenticated' | 'unauthenticated' | 'unavailable',
  refreshProfile: mockRefreshProfile,
  logout: jest.fn(),
  getAllDrafts: jest.fn(async () => ({})),
};

jest.mock('expo-router', () => ({
  router: {
    replace: (href: unknown) => mockReplace(href),
    push: (href: unknown) => mockPush(href),
    back: () => mockBack(),
    canGoBack: () => mockCanGoBack(),
  },
  useLocalSearchParams: () => ({ matchId: 'match-101' }),
  useFocusEffect: () => {},
  Stack: () => null,
}));

jest.mock('expo-secure-store', () => {
  const store = new Map<string, string>();
  return {
    setItemAsync: jest.fn(async (k: string, v: string) => {
      store.set(k, v);
    }),
    getItemAsync: jest.fn(async (k: string) => store.get(k) ?? null),
    deleteItemAsync: jest.fn(async (k: string) => {
      store.delete(k);
    }),
  };
});

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaProvider: ({ children }: { children: React.ReactNode }) => children,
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

jest.mock('../../src/context/AuthContext', () => ({
  useAuth: () => mockAuthState,
  AuthProvider: ({ children }: { children: React.ReactNode }) => children,
}));

jest.mock('../../src/services/apiClient', () => {
  class MockApiError extends Error {
    status: number;
    code: string;
    constructor(message: string, status: number, code: string) {
      super(message);
      this.status = status;
      this.code = code;
    }
  }
  return {
    ApiError: MockApiError,
    isSessionExpiryRedirectActive: () => mockExpiryActive,
    onTerminalSessionExpiry: () => () => {},
    resetSessionExpiryGuard: () => {
      mockExpiryActive = false;
    },
  };
});

jest.mock('../../src/services/datingApi', () => ({
  datingApi: {
    getMessages: (id: string) => mockGetMessages(id),
    sendMessage: (...args: unknown[]) => mockSendMessage(...args),
  },
}));

jest.mock('../../src/services/authApi', () => ({
  authApi: {
    getSessions: () => mockGetSessions(),
    revokeSession: jest.fn(),
    revokeOtherSessions: jest.fn(),
  },
}));

jest.mock('../../src/services/socketClient', () => ({
  getConnectedSocket: async () => null,
}));

jest.mock('../../src/services/localNotifications', () => ({
  setActiveChatMatchId: jest.fn(),
}));

describe('FIX-04 & FIX-05 — Terminal Expiry & Interrupted Chat Draft Restoration', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    mockGetMessages.mockReset();
    mockSendMessage.mockReset();
    mockGetSessions.mockReset();
    mockRefreshProfile.mockReset();
    mockExpiryActive = false;
    mockAuthState = {
      user: { id: 'user-a', displayName: 'Alice' },
      isAuthenticated: true,
      isLoading: false,
      authStatus: 'authenticated',
      refreshProfile: mockRefreshProfile,
      logout: jest.fn(),
      getAllDrafts: jest.fn(async () => ({})),
    };
    mockGetSessions.mockResolvedValue([]);
    await draftStorage.clearRecoveryContext();
    await authStorage.clearTokens();
  });

  describe('FIX-04 — DeviceSessionsRoute hook order and expiry precedence', () => {
    it('transitions cleanly from authenticated to unauthenticated without hook-order crash', async () => {
      const { rerender } = await render(<DeviceSessionsRoute />);
      await waitFor(() => {
        expect(mockGetSessions).toHaveBeenCalledTimes(1);
      });

      mockAuthState = {
        ...mockAuthState,
        user: null,
        isAuthenticated: false,
        authStatus: 'unauthenticated',
      };
      mockExpiryActive = true;

      await act(async () => {
        await rerender(<DeviceSessionsRoute />);
      });

      // Must NOT redirect over the authoritative /session-expiry workflow
      await new Promise((r) => setTimeout(r, 150));
      expect(mockReplace).not.toHaveBeenCalledWith('/?authMethod=email&emailMode=password');
    });

    it('redirects unauthenticated direct access to sign-in when no session expiry is active', async () => {
      mockAuthState = {
        ...mockAuthState,
        user: null,
        isAuthenticated: false,
        authStatus: 'unauthenticated',
      };
      mockExpiryActive = false;

      await render(<DeviceSessionsRoute />);

      await waitFor(
        () => {
          expect(mockReplace).toHaveBeenCalledWith('/?authMethod=email&emailMode=password');
        },
        { timeout: 1000 }
      );
    });
  });

  describe('FIX-05 — Chat recovery acknowledgement and interrupted restoration', () => {
    it('restores draft exactly once and acknowledges completion after destination 200', async () => {
      await draftStorage.saveRecoveryContext({
        userId: 'user-a',
        route: '/chat/match-101',
        conversationId: 'match-101',
        draftText: 'Running 5 min late!',
        pendingRecovery: true,
      });
      mockGetMessages.mockResolvedValueOnce({ messages: [] });

      const { getByPlaceholderText } = await render(<ChatRoomRoute />);

      await waitFor(() => {
        expect(getByPlaceholderText('Type a message...').props.value).toBe('Running 5 min late!');
      });

      await waitFor(async () => {
        const ctx = await draftStorage.getRecoveryContext();
        expect(ctx?.pendingRecovery).toBe(false);
        expect(ctx?.draftText).toBe('Running 5 min late!');
      });
      expect(mockSendMessage).not.toHaveBeenCalled();
    });

    it('keeps pendingRecovery=true on destination HTTP 503 and restores on retry', async () => {
      await draftStorage.saveRecoveryContext({
        userId: 'user-a',
        route: '/chat/match-101',
        conversationId: 'match-101',
        draftText: 'See you at the cafe',
        pendingRecovery: true,
      });
      mockGetMessages
        .mockRejectedValueOnce(new ApiError('Service unavailable', 503, 'SERVICE_UNAVAILABLE'))
        .mockResolvedValueOnce({ messages: [] });

      const { getByPlaceholderText } = await render(<ChatRoomRoute />);

      await waitFor(() => {
        expect(mockGetMessages).toHaveBeenCalledTimes(1);
      });

      const midCtx = await draftStorage.getRecoveryContext();
      expect(midCtx?.pendingRecovery).toBe(true);
      expect(midCtx?.draftText).toBe('See you at the cafe');

      // Simulate browser connectivity restoration triggering retry
      if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
        await act(async () => {
          window.dispatchEvent(new Event('online'));
        });

        await waitFor(() => {
          expect(getByPlaceholderText('Type a message...').props.value).toBe('See you at the cafe');
        });

        const finalCtx = await draftStorage.getRecoveryContext();
        expect(finalCtx?.pendingRecovery).toBe(false);
      }
    });

    it('never reveals another user draft after different-account login', async () => {
      await draftStorage.saveRecoveryContext({
        userId: 'user-other',
        route: '/chat/match-101',
        conversationId: 'match-101',
        draftText: 'Secret draft',
        pendingRecovery: true,
      });
      mockGetMessages.mockResolvedValueOnce({ messages: [] });

      const { getByPlaceholderText } = await render(<ChatRoomRoute />);

      await waitFor(() => {
        expect(mockGetMessages).toHaveBeenCalledTimes(1);
      });
      expect(getByPlaceholderText('Type a message...').props.value).toBe('');
    });

    it('clears recovery context on permanent authz denial (403 blocked)', async () => {
      await draftStorage.saveRecoveryContext({
        userId: 'user-a',
        route: '/chat/match-101',
        conversationId: 'match-101',
        draftText: 'Blocked draft',
        pendingRecovery: true,
      });
      mockGetMessages.mockRejectedValueOnce(new ApiError('Blocked', 403, 'USER_BLOCKED'));

      await render(<ChatRoomRoute />);

      await waitFor(async () => {
        const ctx = await draftStorage.getRecoveryContext();
        expect(ctx).toBeNull();
      });
    });

    it('refuses to clear pendingRecovery when a newer draft replaced the older recovery record', async () => {
      await draftStorage.saveRecoveryContext({
        userId: 'user-a',
        route: '/chat/match-101',
        conversationId: 'match-101',
        draftText: 'Old draft',
        pendingRecovery: true,
      });
      const oldCtx = await draftStorage.getRecoveryContext();
      expect(oldCtx).not.toBeNull();

      // Simulate a newer draft written while the older recovery was in flight
      await new Promise((r) => setTimeout(r, 10));
      await draftStorage.saveRecoveryContext({
        userId: 'user-a',
        route: '/chat/match-101',
        conversationId: 'match-101',
        draftText: 'Newer draft',
        pendingRecovery: true,
      });

      const ack = await draftStorage.acknowledgeRecoveryCompletion({
        userId: oldCtx!.userId,
        route: oldCtx!.route,
        savedAt: oldCtx!.savedAt,
        conversationId: oldCtx!.conversationId,
        draftText: oldCtx!.draftText,
      });
      expect(ack).toBe(false);

      const current = await draftStorage.getRecoveryContext();
      expect(current?.draftText).toBe('Newer draft');
      expect(current?.pendingRecovery).toBe(true);
    });
  });
});
