import React from 'react';
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import * as Location from 'expo-location';
import * as SecureStore from 'expo-secure-store';
import { useNetInfo } from '@react-native-community/netinfo';
import DirectionsScreen from '../src/app/directions';
import ArrivalStatusScreen from '../src/app/arrival-status';
import LocationShareCompassRoute from '../src/app/location-share/[matchId]';
import { ApiError } from '../src/services/apiClient';
import {
  clearPendingCompassStop,
  flushAllPendingCompassStops,
  flushPendingCompassStop,
  hasPendingCompassStop,
  queuePendingCompassStop,
} from '../src/services/compassRevocation';
import { datingApi } from '../src/services/datingApi';
import { proximityApi } from '../src/services/proximityApi';
import { getConnectedSocket } from '../src/services/socketClient';
import {
  clearUserLocalCache,
  readUserLocalJson,
  writeUserLocalJson,
} from '../src/utils/localCache';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
  SafeAreaView: ({ children }: { children?: React.ReactNode }) => children ?? null,
}));

jest.mock('expo-linear-gradient', () => ({
  LinearGradient: ({ children }: { children?: React.ReactNode }) => children ?? null,
}));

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
    Easing: { out: () => undefined, inOut: () => undefined, ease: undefined, linear: undefined },
    Extrapolation: { CLAMP: 'clamp' },
    FadeIn: chainable,
    FadeInDown: chainable,
    FadeInUp: chainable,
    interpolate: () => 0,
    useAnimatedStyle: () => ({}),
    useReducedMotion: () => true,
    useSharedValue: (v: number) => ({ value: v }),
    withSpring: (v: number) => v,
    withTiming: (v: number) => v,
  };
});

jest.mock('react-native-svg', () => {
  const { View } = jest.requireActual('react-native') as typeof import('react-native');
  return {
    __esModule: true,
    default: View,
    Circle: View,
    Polygon: View,
    Path: View,
    Svg: View,
    Defs: View,
    RadialGradient: View,
    Stop: View,
    Rect: View,
    Line: View,
  };
});

jest.mock('../src/components/ProfileBackground', () => ({
  ProfileBackground: ({ children }: { children?: React.ReactNode }) => children ?? null,
}));

jest.mock('expo-router', () => ({
  router: {
    push: jest.fn(),
    replace: jest.fn(),
    back: jest.fn(),
    canGoBack: () => true,
  },
  useLocalSearchParams: jest.fn(),
}));

jest.mock('expo-clipboard', () => ({
  setStringAsync: jest.fn(async () => true),
}));

jest.mock('expo-location', () => ({
  requestForegroundPermissionsAsync: jest.fn(),
  getCurrentPositionAsync: jest.fn(),
  watchHeadingAsync: jest.fn(),
  Accuracy: { Balanced: 3 },
}));

const mockSecureStore = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async (key: string) => mockSecureStore.get(key) ?? null),
  setItemAsync: jest.fn(async (key: string, val: string) => {
    mockSecureStore.set(key, val);
  }),
  deleteItemAsync: jest.fn(async (key: string) => {
    mockSecureStore.delete(key);
  }),
}));

jest.mock('@react-native-community/netinfo', () => ({
  useNetInfo: jest.fn(() => ({ isConnected: true })),
}));

let mockAuthUser = { id: 'user-a', email: 'a@example.com' };

jest.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({ user: mockAuthUser }),
}));

jest.mock('../src/services/socketClient', () => ({
  getConnectedSocket: jest.fn(async () => null),
}));

jest.mock('../src/services/backgroundDiscovery', () => ({
  pushCurrentLocationOnce: jest.fn(async () => true),
}));

describe('Phase 11 — Directions, Arrival Status & Compass Components', () => {
  afterEach(async () => {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    await cleanup();
    jest.restoreAllMocks();
  });

  beforeEach(async () => {
    jest.restoreAllMocks();
    mockAuthUser = { id: 'user-a', email: 'a@example.com' };
    (useNetInfo as jest.Mock).mockReturnValue({ isConnected: true });
    await clearUserLocalCache('user-a');
    await clearUserLocalCache('user-b');
  });

  test('DirectionsScreen handles missing dateId without infinite loading and shows venue card on GPS denial', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({});
    const missingScreen = await render(<DirectionsScreen />);
    await waitFor(() => {
      expect(missingScreen.getByText(/Date identifier is missing/i)).toBeTruthy();
      expect(missingScreen.getByTestId('directions-back-btn')).toBeTruthy();
    });
    await cleanup();

    (useLocalSearchParams as jest.Mock).mockReturnValue({ dateId: 'date-11' });
    jest.spyOn(datingApi, 'getDateDetails').mockResolvedValueOnce({
      dateInvite: {
        id: 'date-11',
        matchId: 'match-11',
        proposerId: 'user-a',
        recipientId: 'user-b',
        spotName: 'Third Wave Coffee',
        spotCategory: 'Café',
        distanceKm: 1.2,
        scheduledTime: 'Tomorrow evening',
        address: 'Church Street, Bengaluru',
        lat: 12.975,
        lng: 77.605,
        placeId: 'gp-cafe-1',
        status: 'ACCEPTED',
        version: 1,
        revisionCount: 0,
      },
      bothApproved: true,
      dateModeActive: false,
      peer: { id: 'user-b', name: 'Priya' },
    });
    (Location.requestForegroundPermissionsAsync as jest.Mock).mockResolvedValueOnce({
      status: 'denied',
    } as never);

    const deniedScreen = await render(<DirectionsScreen />);
    await waitFor(() => {
      expect(deniedScreen.getByTestId('directions-venue-card')).toBeTruthy();
      expect(deniedScreen.getByText('Third Wave Coffee')).toBeTruthy();
      expect(deniedScreen.getByText('Church Street, Bengaluru')).toBeTruthy();
      expect(deniedScreen.getByTestId('directions-open-maps')).toBeTruthy();
      expect(deniedScreen.getByTestId('directions-copy-address')).toBeTruthy();
      expect(deniedScreen.getByTestId('directions-retry')).toBeTruthy();
    });
    await cleanup();
  });

  test('ArrivalStatusScreen restores persisted statuses, requires Update button, and marks offline updates as Queued', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ dateId: 'date-11' });
    jest.spyOn(datingApi, 'getDateDetails').mockResolvedValueOnce({
      dateInvite: {
        id: 'date-11',
        matchId: 'match-11',
        proposerId: 'user-a',
        recipientId: 'user-b',
        spotName: 'Third Wave Coffee',
        spotCategory: 'Café',
        distanceKm: 1.2,
        scheduledTime: 'Tomorrow evening',
        address: 'Church Street',
        status: 'ACCEPTED',
        version: 1,
        revisionCount: 0,
      },
      bothApproved: true,
      dateModeActive: false,
      myArrivalStatus: 'EN_ROUTE',
      peerArrivalStatus: 'ARRIVED',
      peer: { id: 'user-b', name: 'Priya' },
    });
    const updateSpy = jest
      .spyOn(datingApi, 'updateArrivalStatus')
      .mockResolvedValue({ status: 'ARRIVED', duplicate: false });

    const screen = await render(<ArrivalStatusScreen />);
    await waitFor(() => {
      expect(screen.getByTestId('peer-arrival-badge').props.children).toBe('I have arrived');
      expect(screen.getByTestId('my-arrival-confirmed-badge').props.children).toBe('Confirmed: On the way');
    });

    // Tapping ARRIVED selects it WITHOUT submitting until pressing Update
    await fireEvent.press(screen.getByTestId('arrival-option-arrived'));
    expect(updateSpy).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId('arrival-update-btn'));
    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith('date-11', 'ARRIVED');
      expect(screen.getByTestId('my-arrival-confirmed-badge').props.children).toBe('Confirmed: I have arrived');
    });
    await cleanup();

    // Offline update queues visibly instead of falsely showing Confirmed
    (useNetInfo as jest.Mock).mockReturnValue({ isConnected: false });
    jest.spyOn(datingApi, 'getDateDetails').mockResolvedValueOnce({
      dateInvite: {
        id: 'date-11',
        matchId: 'match-11',
        proposerId: 'user-a',
        recipientId: 'user-b',
        spotName: 'Third Wave Coffee',
        spotCategory: 'Café',
        distanceKm: 1.2,
        scheduledTime: 'Tomorrow evening',
        status: 'ACCEPTED',
        version: 1,
        revisionCount: 0,
      },
      bothApproved: true,
      dateModeActive: false,
      myArrivalStatus: 'NONE',
      peerArrivalStatus: 'NONE',
      peer: { id: 'user-b', name: 'Priya' },
    });
    const offlineScreen = await render(<ArrivalStatusScreen />);
    await waitFor(() => {
      expect(offlineScreen.getByTestId('arrival-option-en-route')).toBeTruthy();
    });
    await fireEvent.press(offlineScreen.getByTestId('arrival-option-en-route'));
    await waitFor(() => {
      expect(offlineScreen.getByTestId('arrival-update-btn').props.accessibilityState?.disabled).toBeFalsy();
    });
    await fireEvent.press(offlineScreen.getByTestId('arrival-update-btn'));
    await waitFor(() => {
      expect(offlineScreen.getByTestId('my-arrival-confirmed-badge').props.children).toBe('Queued: On the way');
      expect(offlineScreen.getByTestId('arrival-retry-sync')).toBeTruthy();
    });
    await cleanup();
  });

  test('LocationShareCompassRoute blocks offline activation, shows countdown from expiresAt, and handles sensor fallback', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({
      matchId: 'match-11',
      peerName: 'Priya',
    });
    jest.spyOn(proximityApi, 'getLocationConsent').mockResolvedValueOnce({
      active: true,
      compassAvailable: true,
      myConsent: true,
      peerConsent: true,
      expiresAt: new Date(Date.now() + 25 * 60 * 1000).toISOString(),
      bearingDeg: 0,
      cardinalDirection: 'N',
    });
    (Location.watchHeadingAsync as jest.Mock).mockRejectedValueOnce(new Error('No sensor') as never);

    const screen = await render(<LocationShareCompassRoute />);
    await waitFor(() => {
      expect(screen.getByTestId('compass-headline').props.children).toBe('Priya is N of you');
      expect(screen.getByTestId('compass-countdown')).toBeTruthy();
    });
    await cleanup();

    // Offline activation must stay locked (no optimistic sharing)
    (useNetInfo as jest.Mock).mockReturnValue({ isConnected: false });
    await clearUserLocalCache('user-a');
    jest.spyOn(proximityApi, 'getLocationConsent').mockRejectedValueOnce(new Error('Offline'));
    const offlineToggleSpy = jest.spyOn(proximityApi, 'updateLocationConsent');

    const offlineScreen = await render(<LocationShareCompassRoute />);
    await waitFor(() => {
      expect(offlineScreen.getByText(/Compass is locked/i)).toBeTruthy();
      expect(offlineScreen.getByText(/Compass temporarily unavailable/i)).toBeTruthy();
    });
    expect(offlineToggleSpy).not.toHaveBeenCalled();
    await cleanup();
  });

  test('Native clipboard copies address, permanent arrival errors do not queue, socket cleanup is scoped, pending stop overrides server refresh, and cache is account-isolated', async () => {
    // 1. Native Clipboard test on DirectionsScreen
    (useLocalSearchParams as jest.Mock).mockReturnValue({ dateId: 'date-clip' });
    jest.spyOn(datingApi, 'getDateDetails').mockResolvedValueOnce({
      dateInvite: {
        id: 'date-clip',
        matchId: 'match-clip',
        proposerId: 'user-a',
        recipientId: 'user-b',
        spotName: 'Equator Cafe',
        spotCategory: 'Café',
        distanceKm: 0.5,
        scheduledTime: 'Tonight',
        address: '100 Main St',
        lat: 0,
        lng: 0,
        status: 'ACCEPTED',
        version: 1,
        revisionCount: 0,
      },
      bothApproved: true,
      dateModeActive: false,
      peer: { id: 'user-b', name: 'Priya' },
    });
    (Location.requestForegroundPermissionsAsync as jest.Mock).mockResolvedValueOnce({ status: 'denied' } as never);

    const dirScreen = await render(<DirectionsScreen />);
    await waitFor(() => {
      expect(dirScreen.getByTestId('directions-copy-address')).toBeTruthy();
    });
    await fireEvent.press(dirScreen.getByTestId('directions-copy-address'));
    await waitFor(() => {
      expect(Clipboard.setStringAsync).toHaveBeenCalledWith('Equator Cafe, 100 Main St');
    });
    await cleanup();

    // 2. Account-scoped cache isolation: user-a's cached venue is NOT visible to user-b
    expect(await readUserLocalJson('user-a', 'confirmed_venue_date-clip')).toBeTruthy();
    expect(await readUserLocalJson('user-b', 'confirmed_venue_date-clip')).toBeNull();
    await writeUserLocalJson('user-a', 'pending_arrival_date-other', { status: 'EN_ROUTE', timestamp: 1 });
    expect(await readUserLocalJson('user-b', 'pending_arrival_date-other')).toBeNull();

    // 3. Permanent arrival error (400 INVALID_DATE_STATUS) does NOT queue and clears stale queue + scoped socket.off
    const fakeSocket = {
      on: jest.fn(),
      off: jest.fn(),
      emit: jest.fn(),
    };
    (getConnectedSocket as jest.Mock).mockResolvedValue(fakeSocket as never);
    (useLocalSearchParams as jest.Mock).mockReturnValue({ dateId: 'date-perm' });
    jest.spyOn(datingApi, 'getDateDetails').mockResolvedValueOnce({
      dateInvite: {
        id: 'date-perm',
        matchId: 'match-perm',
        proposerId: 'user-a',
        recipientId: 'user-b',
        spotName: 'Cancelled Spot',
        spotCategory: 'Café',
        distanceKm: 1.0,
        scheduledTime: 'Tonight',
        status: 'ACCEPTED',
        version: 1,
        revisionCount: 0,
      },
      bothApproved: true,
      dateModeActive: false,
      myArrivalStatus: 'NONE',
      peerArrivalStatus: 'NONE',
      peer: { id: 'user-b', name: 'Priya' },
    });
    jest
      .spyOn(datingApi, 'updateArrivalStatus')
      .mockRejectedValue(
        new ApiError('Arrival status can only be updated for confirmed dates.', 400, 'INVALID_DATE_STATUS')
      );

    const arrScreen = await render(<ArrivalStatusScreen />);
    await waitFor(() => {
      expect(arrScreen.getByTestId('arrival-option-en-route')).toBeTruthy();
    });
    await fireEvent.press(arrScreen.getByTestId('arrival-option-en-route'));
    await waitFor(() => {
      expect(arrScreen.getByTestId('arrival-update-btn').props.accessibilityState?.disabled).toBeFalsy();
    });
    await fireEvent.press(arrScreen.getByTestId('arrival-update-btn'));
    await waitFor(() => {
      expect(arrScreen.getByTestId('arrival-permanent-nav')).toBeTruthy();
      expect(arrScreen.queryByTestId('arrival-retry-sync')).toBeNull();
    });
    expect(await readUserLocalJson('user-a', 'pending_arrival_date-perm')).toBeNull();

    await cleanup();
    // Specific handler references passed to socket.off (never bare socket.off('connect'))
    const offCalls = fakeSocket.off.mock.calls;
    expect(offCalls.length).toBeGreaterThanOrEqual(2);
    for (const call of offCalls) {
      expect(typeof call[1]).toBe('function');
    }

    // 4. Pending Compass stop overrides server refresh returning active:true, and app-level flush revokes off-screen
    await queuePendingCompassStop('user-a', 'match-stop');
    (useLocalSearchParams as jest.Mock).mockReturnValue({ matchId: 'match-stop', peerName: 'Priya' });
    (useNetInfo as jest.Mock).mockReturnValue({ isConnected: false });
    jest.spyOn(proximityApi, 'getLocationConsent').mockResolvedValue({
      active: true,
      compassAvailable: true,
      myConsent: true,
      peerConsent: true,
      expiresAt: new Date(Date.now() + 25 * 60 * 1000).toISOString(),
      bearingDeg: 90,
      cardinalDirection: 'E',
    });

    const stopScreen = await render(<LocationShareCompassRoute />);
    await waitFor(() => {
      expect(stopScreen.getByText(/Compass is locked/i)).toBeTruthy();
    });
    expect(stopScreen.queryByTestId('compass-headline')).toBeNull();
    await cleanup();

    // Off-screen app-level recovery flushes pending stop when back online
    const revokeSpy = jest.spyOn(proximityApi, 'updateLocationConsent').mockResolvedValueOnce({
      active: false,
      compassAvailable: false,
      myConsent: false,
      peerConsent: true,
      expiresAt: null,
    });
    await flushAllPendingCompassStops('user-a');
    expect(revokeSpy).toHaveBeenCalledWith('match-stop', false);
    expect(await hasPendingCompassStop('user-a', 'match-stop')).toBe(false);
  });

  test('Revocation survives logout/401, switch stays disabled while stop pending, Maps failure & cancelled cache clearing work, and SecureStore failure surfaces warning', async () => {
    // 1. Revocation survives logout (clearUserLocalCache) and 401 session expiry, then flushes after auth restore
    await clearPendingCompassStop('user-a', 'match-logout');
    await queuePendingCompassStop('user-a', 'match-logout');
    await clearUserLocalCache('user-a');
    expect(await hasPendingCompassStop('user-a', 'match-logout')).toBe(true);

    jest
      .spyOn(proximityApi, 'updateLocationConsent')
      .mockRejectedValueOnce(new ApiError('Session expired', 401, 'UNAUTHORIZED'))
      .mockResolvedValueOnce({
        active: false,
        compassAvailable: false,
        myConsent: false,
        peerConsent: true,
        expiresAt: null,
      });
    await flushAllPendingCompassStops('user-a');
    expect(await hasPendingCompassStop('user-a', 'match-logout')).toBe(true);
    await flushAllPendingCompassStops('user-a');
    expect(await hasPendingCompassStop('user-a', 'match-logout')).toBe(false);

    // 2. Compass Enable switch is disabled while revocation is pending, and late polling cannot reactivate
    jest.useFakeTimers();
    try {
      await queuePendingCompassStop('user-a', 'match-poll');
      (useLocalSearchParams as jest.Mock).mockReturnValue({ matchId: 'match-poll', peerName: 'Priya' });
      (useNetInfo as jest.Mock).mockReturnValue({ isConnected: false });
      jest.spyOn(proximityApi, 'getLocationConsent').mockResolvedValue({
        active: true,
        compassAvailable: true,
        myConsent: true,
        peerConsent: true,
        expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
        bearingDeg: 45,
        cardinalDirection: 'NE',
      });

      const pollScreen = await render(<LocationShareCompassRoute />);
      await act(async () => {
        jest.advanceTimersByTime(6_000);
      });
      await waitFor(() => {
        expect(pollScreen.getByTestId('compass-consent-switch').props.disabled).toBe(true);
        expect(pollScreen.getByText(/Compass is locked/i)).toBeTruthy();
      });
      expect(pollScreen.queryByTestId('compass-headline')).toBeNull();
      await cleanup();
      await clearPendingCompassStop('user-a', 'match-poll');
    } finally {
      jest.useRealTimers();
    }

    // 3. Open Maps failure shows recovery error + keeps Copy Address/Retry, and cancelled date clears cached venue
    (useNetInfo as jest.Mock).mockReturnValue({ isConnected: true });
    (useLocalSearchParams as jest.Mock).mockReturnValue({ dateId: 'date-maps-err' });
    await writeUserLocalJson('user-a', 'confirmed_venue_date-maps-err', {
      name: 'Old Cached Cafe',
      address: 'Old St',
    });
    jest.spyOn(datingApi, 'getDateDetails').mockResolvedValueOnce({
      dateInvite: {
        id: 'date-maps-err',
        matchId: 'match-m',
        proposerId: 'user-a',
        recipientId: 'user-b',
        spotName: 'Maps Fail Cafe',
        spotCategory: 'Café',
        distanceKm: 1,
        scheduledTime: 'Tonight',
        address: '200 Park Ave',
        lat: 12.9,
        lng: 77.6,
        status: 'ACCEPTED',
        version: 1,
        revisionCount: 0,
      },
      bothApproved: true,
      dateModeActive: false,
      peer: { id: 'user-b', name: 'Priya' },
    });
    (Location.requestForegroundPermissionsAsync as jest.Mock).mockResolvedValueOnce({ status: 'denied' } as never);
    jest.spyOn(Linking, 'canOpenURL').mockResolvedValueOnce(false);

    const mapsScreen = await render(<DirectionsScreen />);
    await waitFor(() => {
      expect(mapsScreen.getByTestId('directions-open-maps')).toBeTruthy();
    });
    await fireEvent.press(mapsScreen.getByTestId('directions-open-maps'));
    await waitFor(() => {
      expect(mapsScreen.getByText(/No maps application is available/i)).toBeTruthy();
      expect(mapsScreen.getByTestId('directions-copy-address')).toBeTruthy();
      expect(mapsScreen.getByTestId('directions-retry')).toBeTruthy();
    });
    await cleanup();

    // Cancelled date clears cached venue instead of displaying stale venue
    jest
      .spyOn(datingApi, 'getDateDetails')
      .mockRejectedValueOnce(new ApiError('Date has been cancelled', 400, 'DATE_NOT_CONFIRMED'));
    const cancelledDirScreen = await render(<DirectionsScreen />);
    await waitFor(() => {
      expect(cancelledDirScreen.getByText(/Date has been cancelled/i)).toBeTruthy();
    });
    expect(cancelledDirScreen.queryByTestId('directions-venue-card')).toBeNull();
    expect(await readUserLocalJson('user-a', 'confirmed_venue_date-maps-err')).toBeNull();
    await cleanup();

    // 4. Native SecureStore failure falls back to memoryCache for reads and surfaces warning on Arrival
    (SecureStore.setItemAsync as jest.Mock).mockRejectedValue(new Error('Keychain locked') as never);
    (SecureStore.getItemAsync as jest.Mock).mockRejectedValue(new Error('Keychain locked') as never);
    const wrote = await writeUserLocalJson('user-a', 'fallback_probe', { ok: true });
    expect(wrote).toBe(false);
    expect(await readUserLocalJson<{ ok: boolean }>('user-a', 'fallback_probe')).toEqual({ ok: true });

    (useLocalSearchParams as jest.Mock).mockReturnValue({ dateId: 'date-sec-fail' });
    (useNetInfo as jest.Mock).mockReturnValue({ isConnected: false });
    jest.spyOn(datingApi, 'getDateDetails').mockResolvedValueOnce({
      dateInvite: {
        id: 'date-sec-fail',
        matchId: 'match-sec',
        proposerId: 'user-a',
        recipientId: 'user-b',
        spotName: 'Storage Cafe',
        spotCategory: 'Café',
        distanceKm: 1,
        scheduledTime: 'Tonight',
        status: 'ACCEPTED',
        version: 1,
        revisionCount: 0,
      },
      bothApproved: true,
      dateModeActive: false,
      myArrivalStatus: 'NONE',
      peerArrivalStatus: 'NONE',
      peer: { id: 'user-b', name: 'Priya' },
    });

    const secScreen = await render(<ArrivalStatusScreen />);
    await waitFor(() => {
      expect(secScreen.getByTestId('arrival-option-en-route')).toBeTruthy();
    });
    await fireEvent.press(secScreen.getByTestId('arrival-option-en-route'));
    await waitFor(() => {
      expect(secScreen.getByTestId('arrival-update-btn').props.accessibilityState?.disabled).toBeFalsy();
    });
    await fireEvent.press(secScreen.getByTestId('arrival-update-btn'));
    await waitFor(() => {
      expect(secScreen.getByText(/Queued in memory only/i)).toBeTruthy();
    });
    await cleanup();

    // Restore SecureStore mock for any subsequent tests
    (SecureStore.setItemAsync as jest.Mock).mockImplementation(async (key: unknown, val: unknown) => {
      mockSecureStore.set(String(key), String(val));
    });
    (SecureStore.getItemAsync as jest.Mock).mockImplementation(async (key: unknown) => {
      return mockSecureStore.get(String(key)) ?? null;
    });
  });

  test('Offline Compass Stop surfaces SecureStore write failure warning and synchronizes simultaneous background/screen retries to unlock switch', async () => {
    // 1. Storage failure during offline Stop Sharing surfaces explicit memory-only warning + Retry
    (SecureStore.setItemAsync as jest.Mock).mockRejectedValue(new Error('Keychain locked') as never);
    (useLocalSearchParams as jest.Mock).mockReturnValue({ matchId: 'match-sec-stop', peerName: 'Priya' });
    (useNetInfo as jest.Mock).mockReturnValue({ isConnected: true });
    jest.spyOn(proximityApi, 'getLocationConsent').mockResolvedValue({
      active: true,
      compassAvailable: true,
      myConsent: true,
      peerConsent: true,
      expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
      bearingDeg: 0,
      cardinalDirection: 'N',
    });

    const secStopScreen = await render(<LocationShareCompassRoute />);
    await waitFor(() => {
      expect(secStopScreen.getByTestId('compass-headline')).toBeTruthy();
    });

    (useNetInfo as jest.Mock).mockReturnValue({ isConnected: false });
    await secStopScreen.rerender(<LocationShareCompassRoute />);
    await fireEvent(secStopScreen.getByTestId('compass-consent-switch'), 'valueChange', false);
    await waitFor(() => {
      expect(secStopScreen.getByText(/device storage is unavailable|stopped in memory only/i)).toBeTruthy();
      expect(secStopScreen.getByTestId('compass-retry-btn')).toBeTruthy();
    });
    await cleanup();

    // Restore SecureStore mock
    (SecureStore.setItemAsync as jest.Mock).mockImplementation(async (key: unknown, val: unknown) => {
      mockSecureStore.set(String(key), String(val));
    });
    (SecureStore.getItemAsync as jest.Mock).mockImplementation(async (key: unknown) => {
      return mockSecureStore.get(String(key)) ?? null;
    });
    await clearPendingCompassStop('user-a', 'match-sec-stop');

    // 2. Simultaneous background + screen-level retries deduplicate and unlock the Compass switch
    await queuePendingCompassStop('user-a', 'match-sync');
    (useLocalSearchParams as jest.Mock).mockReturnValue({ matchId: 'match-sync', peerName: 'Priya' });
    (useNetInfo as jest.Mock).mockReturnValue({ isConnected: false });
    jest.spyOn(proximityApi, 'getLocationConsent').mockResolvedValue({
      active: false,
      compassAvailable: false,
      myConsent: false,
      peerConsent: false,
      expiresAt: null,
    });

    const syncScreen = await render(<LocationShareCompassRoute />);
    await waitFor(() => {
      expect(syncScreen.getByTestId('compass-consent-switch').props.disabled).toBe(true);
    });

    let resolveStop!: (val: {
      active: boolean;
      compassAvailable: boolean;
      myConsent: boolean;
      peerConsent: boolean;
      expiresAt: null;
    }) => void;
    const stopSpy = jest.spyOn(proximityApi, 'updateLocationConsent').mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveStop = resolve;
        })
    );

    // Fire background (_layout.tsx) and screen-level flush simultaneously
    const pBg = flushAllPendingCompassStops('user-a');
    const pUi = flushPendingCompassStop('user-a', 'match-sync');
    await waitFor(() => {
      expect(stopSpy).toHaveBeenCalledTimes(1);
    });

    await act(async () => {
      resolveStop({
        active: false,
        compassAvailable: false,
        myConsent: false,
        peerConsent: false,
        expiresAt: null,
      });
      await Promise.all([pBg, pUi]);
    });
    expect(stopSpy).toHaveBeenCalledTimes(1);

    await waitFor(() => {
      expect(syncScreen.getByTestId('compass-consent-switch').props.disabled).toBe(false);
    });
    await cleanup();
  });

  test('Empty flush (none) does not block subsequent Stop Sharing, and simultaneous offline stops for different matches are all preserved', async () => {
    // 1. Earlier empty flush returning 'none' must still clear inFlightFlushes so a subsequent Stop reaches the server
    const emptyRes = await flushPendingCompassStop('user-a', 'match-empty-first');
    expect(emptyRes.status).toBe('none');

    await queuePendingCompassStop('user-a', 'match-empty-first');
    const consentSpy = jest.spyOn(proximityApi, 'updateLocationConsent').mockResolvedValue({
      active: false,
      compassAvailable: false,
      myConsent: false,
      peerConsent: false,
      expiresAt: null,
    });
    const afterEmptyRes = await flushPendingCompassStop('user-a', 'match-empty-first');
    expect(afterEmptyRes.status).toBe('cleared');
    expect(consentSpy).toHaveBeenCalledWith('match-empty-first', false);

    // 2. Simultaneous offline stops for different matches must all remain in the retry queue and flush cleanly
    consentSpy.mockClear();
    await Promise.all([
      queuePendingCompassStop('user-a', 'match-sim-1'),
      queuePendingCompassStop('user-a', 'match-sim-2'),
      queuePendingCompassStop('user-a', 'match-sim-3'),
    ]);
    expect(await hasPendingCompassStop('user-a', 'match-sim-1')).toBe(true);
    expect(await hasPendingCompassStop('user-a', 'match-sim-2')).toBe(true);
    expect(await hasPendingCompassStop('user-a', 'match-sim-3')).toBe(true);

    await flushAllPendingCompassStops('user-a');
    expect(consentSpy).toHaveBeenCalledTimes(3);
    expect(consentSpy).toHaveBeenCalledWith('match-sim-1', false);
    expect(consentSpy).toHaveBeenCalledWith('match-sim-2', false);
    expect(consentSpy).toHaveBeenCalledWith('match-sim-3', false);
    expect(await hasPendingCompassStop('user-a', 'match-sim-1')).toBe(false);
    expect(await hasPendingCompassStop('user-a', 'match-sim-2')).toBe(false);
    expect(await hasPendingCompassStop('user-a', 'match-sim-3')).toBe(false);
  });

  test('Storage read failure preserves existing retry list, and deletion failure retains cleanup for retry without blocking Compass re-enable', async () => {
    // 1. Existing pending stop in durable storage must NOT be overwritten when getItemAsync fails,
    // AND when storage recovers, memory-only new stops merge into durable storage and both flush
    await queuePendingCompassStop('user-a', 'match-existing');
    const indexKey = 'meetnow_compass_rev_user-a_index';
    expect(JSON.parse(mockSecureStore.get(indexKey) ?? '[]')).toEqual(['match-existing']);

    (SecureStore.getItemAsync as jest.Mock).mockRejectedValueOnce(new Error('Read error') as never);
    const savedOnReadErr = await queuePendingCompassStop('user-a', 'match-new');
    expect(savedOnReadErr).toBe(false);
    // Durable index still holds 'match-existing' untouched
    expect(JSON.parse(mockSecureStore.get(indexKey) ?? '[]')).toEqual(['match-existing']);

    // Restore read mock: first flush while offline/500 merges 'match-new' into durable storage (survives restart),
    // then next flush online processes BOTH 'match-existing' and 'match-new'
    (SecureStore.getItemAsync as jest.Mock).mockImplementation(async (key: unknown) => {
      return mockSecureStore.get(String(key)) ?? null;
    });
    const mergeFlushSpy = jest
      .spyOn(proximityApi, 'updateLocationConsent')
      .mockRejectedValueOnce(new Error('Still offline'))
      .mockRejectedValueOnce(new Error('Still offline'))
      .mockResolvedValue({
        active: false,
        compassAvailable: false,
        myConsent: false,
        peerConsent: false,
        expiresAt: null,
      });

    await flushAllPendingCompassStops('user-a');
    // Merged list is now durably persisted in SecureStore before/for future retries (survives restart)
    expect(JSON.parse(mockSecureStore.get(indexKey) ?? '[]')).toEqual([
      'match-existing',
      'match-new',
    ]);

    await flushAllPendingCompassStops('user-a');
    expect(mergeFlushSpy).toHaveBeenCalledWith('match-existing', false);
    expect(mergeFlushSpy).toHaveBeenCalledWith('match-new', false);
    expect(mockSecureStore.has(indexKey)).toBe(false);

    // 2. Deletion failure retains cleanupPending and reconciles without blocking future Compass activation
    await queuePendingCompassStop('user-a', 'match-del-fail');
    (SecureStore.deleteItemAsync as jest.Mock).mockRejectedValueOnce(new Error('Delete error') as never);
    jest.spyOn(proximityApi, 'updateLocationConsent').mockResolvedValueOnce({
      active: false,
      compassAvailable: false,
      myConsent: false,
      peerConsent: false,
      expiresAt: null,
    });

    const delFailRes = await flushPendingCompassStop('user-a', 'match-del-fail');
    expect(delFailRes.status).toBe('cleared');
    expect(delFailRes.cleanupPending).toBe(true);
    // Completed stop awaiting cleanup must NOT block future Compass activation
    expect(await hasPendingCompassStop('user-a', 'match-del-fail')).toBe(false);
    // Index still retains match-del-fail for cleanup retry
    expect(JSON.parse(mockSecureStore.get(indexKey) ?? '[]')).toContain('match-del-fail');

    // Restore delete mock and run background flush -> reconciles via getLocationConsent and deletes record
    (SecureStore.deleteItemAsync as jest.Mock).mockImplementation(async (key: unknown) => {
      mockSecureStore.delete(String(key));
    });
    const getConsentSpy = jest.spyOn(proximityApi, 'getLocationConsent').mockResolvedValueOnce({
      active: false,
      compassAvailable: false,
      myConsent: false,
      peerConsent: false,
      expiresAt: null,
    });
    await flushAllPendingCompassStops('user-a');
    expect(getConsentSpy).toHaveBeenCalledWith('match-del-fail');
    expect(mockSecureStore.has(indexKey)).toBe(false);
  });
});
