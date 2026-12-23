import React from 'react';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { Text } from 'react-native';
import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import PrivacySettingsRoute from '../src/app/privacy-settings';
import { DiscoveryProvider, useDiscovery } from '../src/context/DiscoveryContext';
import { InterestSentScreen } from '../src/screens/InterestSentScreen';
import { LocationUnavailableScreen } from '../src/screens/LocationUnavailableScreen';
import { ProximityRadarScreen } from '../src/screens/ProximityRadarScreen';
import { resolveApiBaseUrl } from '../src/config/api';
import {
  clearNotifiedMessageIdsForTests,
  markNotificationDelivered,
  shouldDisplayLocalNotification,
} from '../src/services/localNotifications';
import { proximityApi } from '../src/services/proximityApi';

const mockRouter = {
  push: jest.fn(),
  replace: jest.fn(),
  back: jest.fn(),
  canGoBack: jest.fn(() => false),
};

let mockLocalParams: Record<string, string> = {};
const socketHandlers = new Map<string, Set<(payload: any) => void>>();
const mockSocket = {
  on: jest.fn((event: string, cb: (payload: any) => void) => {
    if (!socketHandlers.has(event)) socketHandlers.set(event, new Set());
    socketHandlers.get(event)!.add(cb);
  }),
  off: jest.fn((event: string, cb: (payload: any) => void) => {
    socketHandlers.get(event)?.delete(cb);
  }),
};

function emitMockSocket(event: string, payload: unknown) {
  for (const cb of socketHandlers.get(event) ?? []) {
    cb(payload);
  }
}

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
  SafeAreaView: ({ children }: { children?: React.ReactNode }) => children ?? null,
}));

jest.mock('expo-router', () => ({
  router: mockRouter,
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockLocalParams,
}));

jest.mock('../src/services/socketClient', () => ({
  getConnectedSocket: jest.fn(async () => mockSocket),
}));

jest.mock('../src/services/backgroundDiscovery', () => ({
  onBackgroundLocationInvalidated: jest.fn(() => () => undefined),
  startBackgroundDiscoveryLocation: jest.fn(async () => undefined),
  stopBackgroundDiscoveryLocation: jest.fn(async () => undefined),
}));

jest.mock('../src/services/localNotifications', () => {
  const actual = jest.requireActual('../src/services/localNotifications') as Record<string, unknown>;
  return {
    ...actual,
    initPhoneNotifications: jest.fn(async () => undefined),
    showPhoneNotification: jest.fn(async () => undefined),
  };
});

jest.mock('../src/services/datingApi', () => ({
  datingApi: {
    getTrustedContacts: jest.fn(async () => ({ contacts: [] })),
  },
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

jest.mock('../src/providers/NetworkProvider', () => ({
  useNetwork: () => ({ isOnline: true, reconnectGeneration: 0 }),
}));

jest.mock('../src/utils/locationGate', () => ({
  checkAndSyncPreciseLocation: jest.fn(async () => ({
    ok: true,
    coords: { latitude: 12.9716, longitude: 77.5946, accuracy: 10 },
  })),
}));

jest.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'user-p19', email: 'p19@example.com', isOnboardingComplete: true, onboardingStep: 'ONBOARDING_COMPLETED' },
    isAuthenticated: true,
    isOnboardingComplete: true,
    onboardingStep: 'ONBOARDING_COMPLETED',
  }),
}));

jest.mock('../src/providers/AccessibilityProvider', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    useAccessibility: () => ({
      preferences: {
        highContrast: false,
        reducedMotion: false,
        largeText: false,
        hapticFeedback: true,
      },
      scaledFont: (size: number) => size,
      palette: {
        textPrimary: '#FFFFFF',
        textSecondary: '#D4D0E5',
        surface: '#1D1836',
        border: '#4D3D7B',
        accent: '#A855F7',
        danger: '#F87171',
      },
      triggerHaptic: jest.fn(),
    }),
    AccessibleText: ({ children, ...props }: any) => React.createElement(Text, props, children),
  };
});

jest.mock('../src/components/PurpleToggleSwitch', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { Pressable, Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    PurpleToggleSwitch: ({ value, onValueChange, testID, accessibilityLabel }: any) =>
      React.createElement(
        Pressable,
        {
          testID,
          accessibilityLabel,
          accessibilityRole: 'switch',
          accessibilityState: { checked: Boolean(value) },
          onPress: () => onValueChange(!value),
        },
        React.createElement(Text, null, value ? 'ON' : 'OFF')
      ),
  };
});

jest.mock('react-native-reanimated', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const RN = require('react-native');
  return {
    __esModule: true,
    default: {
      View: RN.View,
      ScrollView: RN.ScrollView,
      Text: RN.Text,
      createAnimatedComponent: (c: unknown) => c,
    },
    Easing: {
      linear: () => 0,
      out: () => () => 0,
      inOut: () => () => 0,
      cubic: () => 0,
      quad: () => 0,
    },
    useSharedValue: (v: unknown) => {
      const sv = { value: v, set: (nv: unknown) => { sv.value = nv; }, get: () => sv.value };
      return sv;
    },
    useAnimatedStyle: () => ({}),
    useAnimatedProps: () => ({}),
    useAnimatedScrollHandler: () => () => {},
    interpolate: () => 0,
    Extrapolation: { CLAMP: 'clamp' },
    useReducedMotion: () => true,
    interpolateColor: (_v: unknown, _i: unknown, o: string[]) => o[0] ?? '#000',
    withTiming: (v: unknown) => v,
    withSpring: (v: unknown) => v,
    withRepeat: (v: unknown) => v,
  };
});

jest.mock('expo-linear-gradient', () => ({
  LinearGradient: ({ children }: { children?: React.ReactNode }) => children ?? null,
}));

jest.mock('../src/components/MediaPromptsBackground', () => ({
  MediaPromptsBackground: () => null,
}));

jest.mock('../src/components/ProfileBackground', () => ({
  ProfileBackground: () => null,
}));

describe('Phase 19 — Frontend Boundary Acceptance Assertions', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockLocalParams = {};
    socketHandlers.clear();
  });

  test('TC-BND-012: LocationUnavailableScreen displays disabled GPS guidance, Retry, and Existing chats', async () => {
    const onOpenChats = jest.fn<() => void>();
    const view = await render(
      <LocationUnavailableScreen
        initialReason="disabled"
        onRecovered={jest.fn<() => void>()}
        onOpenExistingChats={onOpenChats}
        onBack={jest.fn<() => void>()}
      />
    );

    expect(view.getByTestId('location-unavailable-reason').props.children).toContain(
      'Location Services are disabled'
    );
    expect(view.getByTestId('location-unavailable-retry')).toBeTruthy();
    await fireEvent.press(view.getByTestId('location-unavailable-chats'));
    expect(onOpenChats).toHaveBeenCalledTimes(1);
  });

  test('TC-BND-051: PrivacySettings shows error banner on failed save and restores authoritative settings on Retry', async () => {
    const authoritative = {
      settings: {
        notifications: { matches: true, invites: true, messages: true, promotions: false, mutedMatchIds: [] },
        privacy: {
          hideAge: false,
          hideDistance: false,
          incognito: false,
          invisibleMode: false,
          visibility: 'public' as const,
          showLastActive: false,
        },
        accessibility: { reducedMotion: false, textSize: 'medium' as const, highContrast: false, hapticsEnabled: true },
        verifiedOnly: false,
        womenFirstOnly: false,
      },
      isPaused: false,
    };

    jest.spyOn(proximityApi, 'getSettings').mockResolvedValue(authoritative as never);
    const updateSpy = jest
      .spyOn(proximityApi, 'updateSettings')
      .mockRejectedValueOnce(new Error('Network error'))
      .mockResolvedValueOnce({
        ...authoritative,
        settings: {
          ...authoritative.settings,
          privacy: { ...authoritative.settings.privacy, incognito: true, invisibleMode: true },
        },
      } as never);

    const view = await render(<PrivacySettingsRoute />);
    await waitFor(() => {
      expect(view.getByLabelText('Invisible Mode').props.accessibilityState.checked).toBe(false);
    });

    await fireEvent.press(view.getByLabelText('Invisible Mode'));
    await waitFor(() => {
      expect(view.getByTestId('privacy-error-banner')).toBeTruthy();
      expect(view.getByTestId('privacy-retry-btn')).toBeTruthy();
      // Failed save rolls back displayed switch value to authoritative false
      expect(view.getByLabelText('Invisible Mode').props.accessibilityState.checked).toBe(false);
    });

    await fireEvent.press(view.getByTestId('privacy-retry-btn'));
    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledTimes(2);
      // Successful retry persists and displays true
      expect(view.getByLabelText('Invisible Mode').props.accessibilityState.checked).toBe(true);
    });
  });

  test('TC-BND-021: InterestSentScreen transitions to screen 1.035 (/interest-expired) when interest_expired event arrives', async () => {
    mockLocalParams = {
      interestId: 'int-exp-1',
      toUserId: 'peer-exp-1',
      toName: 'Peer One',
      expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
    };
    jest.spyOn(proximityApi, 'getInterestStatus').mockResolvedValue({
      interest: {
        id: 'int-exp-1',
        toUserId: 'peer-exp-1',
        toName: 'Peer One',
        status: 'PENDING',
        expiresAt: mockLocalParams.expiresAt,
      },
    } as never);

    await render(<InterestSentScreen />);
    await waitFor(() => {
      expect(socketHandlers.get('interest_expired')?.size).toBeGreaterThan(0);
    });

    await act(async () => {
      emitMockSocket('interest_expired', { interestId: 'int-exp-1' });
    });

    expect(mockRouter.replace).toHaveBeenCalledWith('/interest-expired');
  });

  test('TC-BND-022: DiscoveryContext clears active Live session and Radar navigates to /live-session-ended?reason=expired on discovery_expired', async () => {
    jest.spyOn(proximityApi, 'getDiscoveryStatus').mockResolvedValue({
      session: {
        id: 'sess-live-90m',
        vibe: 'Coffee now',
        availabilityWindow: 'NOW',
        verifiedOnly: false,
        womenFirstOnly: false,
        expiresAt: new Date(Date.now() + 90 * 60_000).toISOString(),
      },
    } as never);
    jest.spyOn(proximityApi, 'getPendingSentInterests').mockResolvedValue({ interests: [] } as never);
    jest.spyOn(proximityApi, 'getNearby').mockResolvedValue({ nearby: [], recentAreaCount: 0 } as never);
    jest.spyOn(proximityApi, 'updateLocation').mockResolvedValue({ ok: true } as never);

    function Consumer() {
      const { session } = useDiscovery();
      return <Text testID="discovery-session-state">{session ? session.id : 'NO_SESSION'}</Text>;
    }

    const view = await render(
      <DiscoveryProvider>
        <Consumer />
        <ProximityRadarScreen />
      </DiscoveryProvider>
    );

    await waitFor(() => {
      expect(view.getByTestId('discovery-session-state').props.children).toBe('sess-live-90m');
      expect(socketHandlers.get('discovery_expired')?.size).toBeGreaterThan(0);
    });
    expect(mockRouter.replace).not.toHaveBeenCalledWith('/live-session-ended?reason=expired');

    await act(async () => {
      emitMockSocket('discovery_expired', { userId: 'user-p19' });
    });

    await waitFor(() => {
      expect(view.getByTestId('discovery-session-state').props.children).toBe('NO_SESSION');
      expect(mockRouter.replace).toHaveBeenCalledWith('/live-session-ended?reason=expired');
    });
  });

  test('Phase 20: resolveApiBaseUrl requires public HTTPS URL in release builds and allows dev fallback only in dev', () => {
    expect(() =>
      resolveApiBaseUrl({ envApiUrl: '', isDev: false, isTest: false, isIsolatedE2E: false })
    ).toThrow(/EXPO_PUBLIC_API_URL is required/);
    for (const badUrl of [
      'http://localhost:4000',
      'http://10.0.2.2:4000',
      'http://api.meetnow.app',
      'https://[::1]',
      'https://[::1]:4000',
      'https://127.0.0.2',
      'https://192.168.1.1',
      'https://10.0.0.5',
      'https://172.16.0.10',
      'https://169.254.169.254',
      'https://[fe80::1]',
      'https://[fd00::1]',
      'https://backend.local',
      'https://localhost.',
      'https://backend.local.',
      'https://api.internal.',
      'https://singlelabel.',
      'https://[2001:db8::1]',
      'https://[64:ff9b::1]',
      'https://[100::1]',
      'https://[fec0::1]',
      'https://[ff02::1]',
      'https://[::ffff:127.0.0.1]',
      'https://[::ffff:192.168.1.1]',
    ]) {
      expect(() =>
        resolveApiBaseUrl({
          envApiUrl: badUrl,
          isDev: false,
          isTest: false,
          isIsolatedE2E: false,
        })
      ).toThrow(/public HTTPS/);
    }

    expect(
      resolveApiBaseUrl({
        envApiUrl: 'https://api.meetnow.app/',
        isDev: false,
        isTest: false,
        isIsolatedE2E: false,
      })
    ).toBe('https://api.meetnow.app');

    expect(
      resolveApiBaseUrl({
        envApiUrl: 'http://127.0.0.1:51234/',
        isDev: false,
        isTest: false,
        isIsolatedE2E: true,
      })
    ).toBe('http://127.0.0.1:51234');

    const devFallback = resolveApiBaseUrl({
      envApiUrl: '',
      isDev: true,
      isTest: false,
      isIsolatedE2E: false,
    });
    expect(devFallback).toMatch(/^http:\/\/(localhost|10\.0\.2\.2):4000$/);

    // Pre-build CLI script enforces release rules and allows dev/E2E
    const policyScript = path.resolve(process.cwd(), 'scripts/validateReleaseLinks.mjs');
    const links = {
      EXPO_PUBLIC_TERMS_URL: 'https://meetnow.app/terms',
      EXPO_PUBLIC_PRIVACY_URL: 'https://meetnow.app/privacy',
      EXPO_PUBLIC_ACCOUNT_DELETION_URL: 'https://meetnow.app/deletion',
      EXPO_PUBLIC_CHILD_SAFETY_URL: 'https://meetnow.app/safety',
    };
    const validateLinks = (overrides: Record<string, string>) =>
      execFileSync(process.execPath, [policyScript, '--require-release'], {
        env: { ...process.env, ...links, ...overrides }, stdio: 'pipe',
      });
    expect(() => validateLinks({})).not.toThrow();
    for (const key of Object.keys(links)) {
      expect(() => validateLinks({ [key]: '' })).toThrow();
    }
    for (const url of ['https://localhost/policy', 'http://meetnow.app/privacy',
      'https://example.org/privacy', 'https://user:pass@meetnow.app/privacy']) {
      expect(() => validateLinks({ EXPO_PUBLIC_PRIVACY_URL: url })).toThrow();
    }
    const scriptPath = path.resolve(process.cwd(), 'scripts/validateProductionApiUrl.mjs');
    expect(() =>
      execFileSync(process.execPath, [scriptPath, '--require-release'], {
        env: { ...process.env, EXPO_PUBLIC_API_URL: 'https://localhost.' },
        stdio: 'pipe',
      })
    ).toThrow();
    expect(() =>
      execFileSync(process.execPath, [scriptPath, '--require-release'], {
        env: { ...process.env, EXPO_PUBLIC_API_URL: 'https://[2001:db8::1]' },
        stdio: 'pipe',
      })
    ).toThrow();
    expect(() =>
      execFileSync(process.execPath, [scriptPath, '--require-release'], {
        env: { ...process.env, EXPO_PUBLIC_API_URL: 'https://api.meetnow.app' },
        stdio: 'pipe',
      })
    ).not.toThrow();
    expect(() =>
      resolveApiBaseUrl({
        envApiUrl: 'https://api.meetnow.app',
        isDev: false,
        isTest: false,
        isIsolatedE2E: true,
        easProfile: 'production',
      })
    ).toThrow(/EXPO_PUBLIC_ISOLATED_E2E=1 cannot be enabled/);

    expect(() =>
      resolveApiBaseUrl({
        envApiUrl: 'http://10.0.2.2:4000',
        isDev: false,
        isTest: false,
        isIsolatedE2E: true,
        appEnv: 'preview',
      })
    ).toThrow(/EXPO_PUBLIC_ISOLATED_E2E=1 cannot be enabled/);

    expect(() =>
      execFileSync(process.execPath, [scriptPath], {
        env: {
          ...process.env,
          EAS_BUILD_PROFILE: 'production',
          EXPO_PUBLIC_ISOLATED_E2E: '1',
          EXPO_PUBLIC_API_URL: 'https://api.meetnow.app',
        },
        stdio: 'pipe',
      })
    ).toThrow();

    expect(() =>
      execFileSync(process.execPath, [scriptPath], {
        env: {
          ...process.env,
          EAS_BUILD_PROFILE: 'preview',
          EXPO_PUBLIC_ISOLATED_E2E: '1',
          EXPO_PUBLIC_API_URL: 'http://10.0.2.2:4000',
        },
        stdio: 'pipe',
      })
    ).toThrow();

    expect(() =>
      execFileSync(process.execPath, [scriptPath], {
        env: {
          ...process.env,
          EAS_BUILD_PROFILE: 'development',
          NODE_ENV: 'development',
          EXPO_PUBLIC_API_URL: '',
        },
        stdio: 'pipe',
      })
    ).not.toThrow();
  });

  test('Local notification preferences enforce opt-outs, muted matches, quiet hours, and fail-closed null settings', () => {
    expect(shouldDisplayLocalNotification(null, 'messages', { matchId: 'm-1' })).toBe(false);
    expect(shouldDisplayLocalNotification(undefined, 'matches')).toBe(false);
    expect(shouldDisplayLocalNotification({ messages: false }, 'messages')).toBe(false);
    expect(shouldDisplayLocalNotification({ matches: false }, 'matches')).toBe(false);
    expect(shouldDisplayLocalNotification({ invites: false }, 'invites')).toBe(false);
    expect(
      shouldDisplayLocalNotification(
        { messages: true, mutedMatchIds: ['m-muted'] },
        'messages',
        { matchId: 'm-muted' }
      )
    ).toBe(false);
    expect(
      shouldDisplayLocalNotification(
        {
          messages: true,
          quietHours: {
            enabled: true,
            startHour: 22,
            startMinute: 0,
            endHour: 7,
            endMinute: 0,
            timezone: 'UTC',
          },
        },
        'messages',
        { now: new Date('2026-12-22T23:30:00.000Z') }
      )
    ).toBe(false);
    expect(
      shouldDisplayLocalNotification(
        { messages: true, matches: true, invites: true, mutedMatchIds: [] },
        'messages',
        { matchId: 'm-ok', now: new Date('2026-12-22T12:00:00.000Z') }
      )
    ).toBe(true);

    clearNotifiedMessageIdsForTests();
    expect(
      markNotificationDelivered({
        matchId: 'match-dedupe-1',
        notificationId: 'match:match-dedupe-1',
        notificationType: 'MATCH_CREATED',
      })
    ).toBe(true);
    expect(
      markNotificationDelivered({
        matchId: 'match-dedupe-1',
        notificationType: 'MATCH_CREATED',
      })
    ).toBe(false);
    expect(markNotificationDelivered({ messageId: 'msg-1' })).toBe(true);
    expect(markNotificationDelivered({ messageId: 'msg-1' })).toBe(false);
  });
});
