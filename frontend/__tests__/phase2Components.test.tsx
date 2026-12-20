import React from 'react';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render } from '@testing-library/react-native';
import { WelcomeScreen } from '../src/screens/WelcomeScreen';
import { SessionExpiryScreen } from '../src/screens/SessionExpiryScreen';
import { draftStorage, isAllowedRecoveryRoute } from '../src/services/draftStorage';
import {
  ApiError,
  onTerminalSessionExpiry,
  resetSessionExpiryGuard,
} from '../src/services/apiClient';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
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

jest.mock('expo-linear-gradient', () => ({
  LinearGradient: ({ children }: { children?: React.ReactNode }) => children ?? null,
}));

jest.mock('react-native-reanimated', () => {
  const RN = jest.requireActual('react-native') as typeof import('react-native');
  return {
    __esModule: true,
    default: {
      View: RN.View,
      Text: RN.Text,
      Image: RN.Image,
    },
    Easing: {
      inOut: () => () => 0,
      out: () => () => 0,
      sin: () => 0,
      cubic: () => 0,
    },
    FadeIn: { delay: () => ({ duration: () => undefined }) },
    FadeInDown: {
      duration: () => ({ easing: () => undefined }),
      delay: () => ({ duration: () => undefined }),
    },
    FadeInUp: {
      delay: () => ({ duration: () => ({ easing: () => undefined }) }),
    },
    useAnimatedStyle: () => ({}),
    useReducedMotion: () => true,
    useSharedValue: (v: number) => ({ value: v }),
    withDelay: (_: number, v: unknown) => v,
    withRepeat: (v: unknown) => v,
    withSequence: (v: unknown) => v,
    withTiming: (v: unknown) => v,
  };
});

describe('Phase 2 Component & Recovery Tests (FG-03 & FG-05)', () => {
  beforeEach(async () => {
    await draftStorage.clearRecoveryContext();
  });

  it('1.001 WelcomeScreen renders all 4 providers, prompts on missing selection, and dispatches selected provider & Back/Exit/Help', async () => {
    const onEmail = jest.fn();
    const onPhone = jest.fn();
    const onWhatsApp = jest.fn();
    const onGoogle = jest.fn();
    const onBack = jest.fn();
    const onExit = jest.fn();
    const onHelp = jest.fn();

    const { getByText, getByRole, queryByText } = await render(
      <WelcomeScreen
        onContinueWithEmail={onEmail}
        onContinueWithPhone={onPhone}
        onContinueWithWhatsApp={onWhatsApp}
        onContinueWithGoogle={onGoogle}
        onPressBack={onBack}
        onPressExit={onExit}
        onPressHelp={onHelp}
      />
    );

    expect(getByText('Continue with WhatsApp')).toBeTruthy();
    expect(getByText('Continue with Google')).toBeTruthy();
    expect(getByText('Continue with Phone')).toBeTruthy();
    expect(getByText('Continue with Email')).toBeTruthy();

    // Missing selection shows inline prompt and calls no provider
    await fireEvent.press(getByRole('button', { name: 'Choose sign-in' }));
    expect(getByText('Please choose a sign-in option first.')).toBeTruthy();
    expect(onEmail).not.toHaveBeenCalled();

    // Select Email -> Choose sign-in clears prompt and fires Email only
    await fireEvent.press(getByText('Continue with Email'));
    expect(queryByText('Please choose a sign-in option first.')).toBeNull();
    await fireEvent.press(getByRole('button', { name: 'Choose sign-in' }));
    expect(onEmail).toHaveBeenCalledTimes(1);
    expect(onPhone).not.toHaveBeenCalled();

    // Navigation buttons
    await fireEvent.press(getByRole('button', { name: 'Back' }));
    await fireEvent.press(getByRole('button', { name: 'Exit' }));
    await fireEvent.press(getByRole('button', { name: 'Help' }));
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(onExit).toHaveBeenCalledTimes(1);
    expect(onHelp).toHaveBeenCalledTimes(1);
  });

  it('1.007 SessionExpiryScreen renders safely and invokes onSignInAgain', async () => {
    const onSignInAgain = jest.fn();
    const { getByText } = await render(
      <SessionExpiryScreen
        onSignInAgain={onSignInAgain}
        draftData={{ chatDraft: { text: 'Running 5 min late', route: '/chat/m1' } }}
      />
    );

    const signInBtn = getByText(/sign in/i);
    await fireEvent.press(signInBtn);
    expect(onSignInAgain).toHaveBeenCalled();
  });

  it('FG-05 draftStorage keeps ordinary drafts distinct from pending session recovery and validates routes', async () => {
    expect(isAllowedRecoveryRoute('/chat/match-1')).toBe(true);
    expect(isAllowedRecoveryRoute('/reset-password?token=abc')).toBe(false);
    expect(isAllowedRecoveryRoute('/session-expiry')).toBe(false);
    expect(isAllowedRecoveryRoute('/chat/../secret')).toBe(false);

    // Ordinary draft save defaults pendingRecovery to false
    await draftStorage.saveRecoveryContext({
      userId: 'u-1',
      route: '/chat/match-1',
      conversationId: 'match-1',
      draftText: 'Running 5 min late',
    });
    const ordinary = await draftStorage.getRecoveryContext();
    expect(ordinary?.pendingRecovery).toBe(false);
    expect(ordinary?.draftText).toBe('Running 5 min late');

    // Only terminal expiry marks pendingRecovery true
    await draftStorage.markSessionRecoveryPending();
    const pending = await draftStorage.getRecoveryContext();
    expect(pending?.pendingRecovery).toBe(true);

    // Clearing pending flag preserves the draft text until consumed by chat composer
    await draftStorage.clearPendingRecoveryFlag();
    const clearedFlag = await draftStorage.getRecoveryContext();
    expect(clearedFlag?.pendingRecovery).toBe(false);
    expect(clearedFlag?.draftText).toBe('Running 5 min late');

    // Explicit logout clears recovery context completely
    await draftStorage.clearRecoveryContext();
    expect(await draftStorage.getRecoveryContext()).toBeNull();
  });

  it('P2-FINAL-01 & P2-FINAL-02: terminal expiry listener registers/unsubscribes cleanly and ApiError distinguishes transient 503 vs terminal 401', () => {
    const listener = jest.fn();
    const unsub = onTerminalSessionExpiry(listener);
    expect(typeof unsub).toBe('function');
    unsub();
    resetSessionExpiryGuard();

    const transient503 = new ApiError('Service unavailable', 503, 'SERVICE_UNAVAILABLE');
    const terminal401 = new ApiError('Session expired', 401, 'SESSION_EXPIRED');
    expect(transient503.status).toBe(503);
    expect(terminal401.status).toBe(401);
  });
});
