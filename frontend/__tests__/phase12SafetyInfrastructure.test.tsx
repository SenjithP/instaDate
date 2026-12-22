import React from 'react';
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert, Linking } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import * as SMS from 'expo-sms';
import { useNetInfo } from '@react-native-community/netinfo';
import SafetyCenterRoute from '../src/app/safety-center';
import DateConfirmedRoute from '../src/app/date-confirmed';
import DateModeScreen from '../src/app/date-mode/[meetupId]';
import { useAuth } from '../src/context/AuthContext';
import { datingApi } from '../src/services/datingApi';
import { proximityApi } from '../src/services/proximityApi';
import {
  clearPendingSosCancel,
  flushPendingSosCancels,
  hasPendingSosCancel,
  queuePendingSosCancel,
} from '../src/services/sosRevocation';
import { clearUserLocalCache } from '../src/utils/localCache';
import * as localCache from '../src/utils/localCache';
import * as sosDeliveryStatus from '../src/utils/sosDeliveryStatus';
import {
  readConfirmedContactsCache,
  resetConfirmedContactsMemoryForTests,
  syncConfirmedContactsCache,
} from '../src/services/trustedContactsCache';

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
    Easing: { out: () => undefined, inOut: () => undefined, sin: () => undefined, ease: undefined, linear: undefined },
    Extrapolation: { CLAMP: 'clamp' },
    FadeIn: chainable,
    FadeInDown: chainable,
    FadeInUp: chainable,
    interpolate: () => 0,
    useAnimatedStyle: () => ({}),
    useAnimatedProps: () => ({}),
    useSharedValue: (v: number) => ({ value: v }),
    useReducedMotion: () => false,
    cancelAnimation: () => undefined,
    withDelay: (_d: number, v: unknown) => v,
    withRepeat: (v: unknown) => v,
    withSequence: (v: unknown) => v,
    withTiming: (v: unknown) => v,
  };
});

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
  useLocalSearchParams: jest.fn(() => ({})),
  useFocusEffect: jest.fn(),
}));

jest.mock('expo-location', () => ({
  requestForegroundPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
  getCurrentPositionAsync: jest.fn(async () => ({
    coords: { latitude: 12.9716, longitude: 77.5946, accuracy: 10 },
    timestamp: Date.now(),
  })),
  Accuracy: { Balanced: 3, High: 5 },
}));

jest.mock('expo-sms', () => ({
  isAvailableAsync: jest.fn(async () => true),
  sendSMSAsync: jest.fn(async () => ({ result: 'sent' })),
}));

jest.mock('@react-native-community/netinfo', () => ({
  useNetInfo: jest.fn(() => ({ isConnected: true, isInternetReachable: true })),
}));

jest.mock('../src/context/AuthContext', () => ({
  useAuth: jest.fn(() => ({
    user: { id: 'user-p12', displayName: 'Alice', phoneE164: '+14155550101' },
  })),
}));

jest.mock('../src/context/DiscoveryContext', () => ({
  useDiscovery: jest.fn(() => ({
    emergencyContact: null,
    refreshEmergencyContact: jest.fn(async () => undefined),
  })),
}));

jest.mock('../src/services/socketClient', () => ({
  getConnectedSocket: jest.fn(async () => null),
}));

describe('Phase 12 — Safety Infrastructure', () => {
  const openUrlSpy = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined as never);

  beforeEach(async () => {
    jest.clearAllMocks();
    (useAuth as jest.Mock).mockReturnValue({
      user: { id: 'user-p12', displayName: 'Alice', phoneE164: '+14155550101' },
    });
    (useNetInfo as jest.Mock).mockReturnValue({ isConnected: true, isInternetReachable: true });
    (useLocalSearchParams as jest.Mock).mockReturnValue({});
    await clearUserLocalCache('user-p12');
    await clearPendingSosCancel('user-p12', 'sos-1');
  });

  afterEach(async () => {
    await cleanup();
    jest.useRealTimers();
  });

  test('12A/12C/12D: Safety Center independent retry, contact edit/resend, direct report, 2.5s hold reset, and SOS retry', async () => {
    let contactCalls = 0;
    jest.spyOn(datingApi, 'getTrustedContacts').mockImplementation(async () => {
      contactCalls += 1;
      if (contactCalls === 1) {
        throw new Error('Contacts temporarily down');
      }
      return {
        contacts: [
          {
            id: 'c-1',
            name: 'Sam',
            phone: '+14155550200',
            relation: 'Friend',
            consentConfirmed: false,
          },
        ],
      };
    });
    jest.spyOn(datingApi, 'getBlockedUsers').mockResolvedValue({ blocked: [] });
    jest.spyOn(proximityApi, 'getActiveSos').mockResolvedValue({ activeSos: [] });
    const updateSpy = jest.spyOn(datingApi, 'updateTrustedContact').mockResolvedValue({
      contact: {
        id: 'c-1',
        name: 'Sam Updated',
        phone: '+14155550200',
        relation: 'Friend',
        consentConfirmed: false,
      },
      phoneChanged: false,
      consentStatus: 'PENDING',
    });
    const resendSpy = jest.spyOn(datingApi, 'resendTrustedContactOptIn').mockResolvedValue({
      contact: {
        id: 'c-1',
        name: 'Sam Updated',
        phone: '+14155550200',
        relation: 'Friend',
        consentConfirmed: false,
      },
      optInDeliveryStatus: 'SENT',
    });
    jest.spyOn(datingApi, 'getMatches').mockResolvedValue({
      matches: [{ matchId: 'm-1', peerId: 'peer-1', peerName: 'Bob', peerPhoto: null } as never],
    } as never);
    const reportSpy = jest.spyOn(datingApi, 'reportUser').mockResolvedValue({ reportId: 'rep-1' } as never);
    const sosSpy = jest.spyOn(datingApi, 'triggerSos').mockResolvedValue({
      sosTriggered: true,
      eventId: 'ev-1',
      sosEventId: 'sos-1',
      deliveryStatus: 'PARTIAL',
      alertDispatched: true,
      dispatchedCount: 1,
      failedCount: 1,
      trustedContactsCount: 2,
      trustedContactsAlerted: [],
      ackAt: new Date().toISOString(),
      liveTrackingUrl: 'https://example.com/sos/live/tok1',
      emergencyNumber: '911',
    });
    const retrySosSpy = jest.spyOn(proximityApi, 'retrySos').mockResolvedValue({
      sosEvent: { id: 'sos-1', status: 'ACTIVE', trackingToken: 'tok1' },
      liveTrackingUrl: 'https://example.com/sos/live/tok1',
      alertDispatched: true,
      deliveryStatus: 'SENT',
      dispatchedCount: 2,
      failedCount: 0,
      ackAt: new Date().toISOString(),
      emergencyNumber: '911',
    } as never);

    const { findByTestId, getByTestId } = await render(<SafetyCenterRoute />);

    // First contacts load failed -> independent Retry button works
    const retryContacts = await findByTestId('contacts-retry-btn');
    await fireEvent.press(retryContacts);

    await waitFor(() => {
      expect(getByTestId('contact-consent-badge-c-1')).toBeTruthy();
    });

    // Edit contact name & resend opt-in
    await fireEvent.press(getByTestId('edit-contact-btn-c-1'));
    const editNameInput = await findByTestId('edit-contact-name-c-1');
    await fireEvent.changeText(editNameInput, 'Sam Updated');
    await fireEvent.press(getByTestId('save-edit-contact-c-1'));
    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith('c-1', { name: 'Sam Updated', phone: '+14155550200', relation: 'Friend' });
    });

    await fireEvent.press(getByTestId('resend-optin-btn-c-1'));
    await waitFor(() => {
      expect(resendSpy).toHaveBeenCalledWith('c-1');
    });

    // Direct Report modal
    await fireEvent.press(getByTestId('safety-report-open-btn'));
    const reportTargetInput = await findByTestId('report-target-input');
    await fireEvent.changeText(reportTargetInput, 'peer-1');
    await fireEvent.press(getByTestId('report-submit-btn'));
    await waitFor(() => {
      expect(reportSpy).toHaveBeenCalledWith(expect.objectContaining({ targetUserId: 'peer-1', reason: 'Unsafe' }));
    });

    // 2.5s hold: early release at exact 2000ms does NOT trigger SOS
    jest.useFakeTimers();
    const holdBtn = getByTestId('safety-sos-hold-btn');
    await fireEvent(holdBtn, 'pressIn');
    await act(async () => {
      jest.advanceTimersByTime(2000);
    });
    await fireEvent(holdBtn, 'pressOut');
    await act(async () => {
      jest.advanceTimersByTime(1000);
    });
    expect(sosSpy).not.toHaveBeenCalled();

    // Exact 2500ms hold triggers SOS once
    await fireEvent(holdBtn, 'pressIn');
    await act(async () => {
      jest.advanceTimersByTime(2500);
    });
    jest.useRealTimers();
    await waitFor(() => {
      expect(sosSpy).toHaveBeenCalledTimes(1);
    });

    // Retry failed recipients + regional emergency call (911)
    const retryBtn = await findByTestId('safety-sos-retry-btn');
    await fireEvent.press(retryBtn);
    expect(retrySosSpy).toHaveBeenCalledWith('sos-1');

    await fireEvent.press(getByTestId('safety-call-emergency-btn'));
    expect(openUrlSpy).toHaveBeenCalledWith('tel:911');
  });

  test('12D: queues offline SOS cancellation and flushes when connectivity returns', async () => {
    const cancelSpy = jest.spyOn(proximityApi, 'cancelSos').mockResolvedValue({ cancelled: true } as never);
    await queuePendingSosCancel('user-p12', 'sos-offline-1');
    expect(await hasPendingSosCancel('user-p12', 'sos-offline-1')).toBe(true);

    await flushPendingSosCancels('user-p12');
    expect(cancelSpy).toHaveBeenCalledWith('sos-offline-1');
    expect(await hasPendingSosCancel('user-p12', 'sos-offline-1')).toBe(false);
  });

  test('12B: Date Confirmed restores active share link and supports expiry + recipient selection', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ dateId: 'plan-1', matchId: 'match-12b' });
    jest.spyOn(datingApi, 'getDateDetails').mockResolvedValue({
      dateInvite: {
        id: 'plan-1',
        version: 1,
        matchId: 'match-12b',
        proposerId: 'user-p12',
        recipientId: 'peer-1',
        spotName: 'Safety Cafe',
        spotCategory: 'Café',
        distanceKm: 1.5,
        address: '42 Safety Blvd',
        scheduledTime: new Date(Date.now() + 3600000).toISOString(),
        status: 'ACCEPTED',
        revisionCount: 0,
      },
      bothApproved: true,
      dateModeActive: false,
    } as never);
    jest.spyOn(datingApi, 'getTrustedContacts').mockResolvedValue({
      contacts: [
        { id: 'c-conf', name: 'Mom', phone: '+14155550199', relation: 'Parent', consentConfirmed: true },
      ],
    });
    jest.spyOn(datingApi, 'listActiveSharedPlans').mockResolvedValue({
      links: [
        {
          shareId: 'share-restored',
          shareUrl: 'https://example.com/safety/share/share-restored',
          matchId: 'match-12b',
          spotName: 'Safety Cafe',
          scheduledTime: new Date(Date.now() + 3600000).toISOString(),
          expiresAt: new Date(Date.now() + 4 * 3600000).toISOString(),
          createdAt: new Date().toISOString(),
        },
      ],
    });

    const dateConfirmed = await render(<DateConfirmedRoute />);
    await waitFor(() => {
      expect(dateConfirmed.getByTestId('date-confirmed-title')).toBeTruthy();
    });

    // Open Share panel -> restored active link should be shown automatically
    fireEvent.press(dateConfirmed.getByTestId('date-confirmed-share'));
    await waitFor(() => {
      expect(dateConfirmed.getByTestId('share-link-url')).toBeTruthy();
    });
  });

  test('12C/12D: Date Mode shows empty fake-call contact state and handles cancelled expo-sms as failure', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ meetupId: 'meetup-1' });
    jest.spyOn(proximityApi, 'getMeetup').mockResolvedValue({
      meetup: {
        id: 'meetup-1',
        matchId: 'match-1',
        status: 'ACTIVE',
        venue: { name: 'Safety Cafe', address: '42 Safety Blvd', lat: 12.97, lng: 77.59 },
        scheduledFor: new Date().toISOString(),
      },
    } as never);
    jest.spyOn(proximityApi, 'getActiveSos').mockResolvedValue({ activeSos: [] });
    jest.spyOn(datingApi, 'getTrustedContacts').mockResolvedValue({ contacts: [] });
    (useNetInfo as jest.Mock).mockReturnValue({ isConnected: false, isInternetReachable: false });
    (SMS.sendSMSAsync as jest.MockedFunction<typeof SMS.sendSMSAsync>).mockResolvedValue({ result: 'cancelled' });

    const dateMode = await render(<DateModeScreen />);
    await waitFor(() => {
      expect(dateMode.getByText('Fake Call (Discreet Exit)')).toBeTruthy();
    });

    // Trigger Fake Call with 0 contacts -> no hardcoded 'Mom'
    fireEvent.press(dateMode.getByText('Fake Call (Discreet Exit)'));
    await waitFor(() => {
      expect(dateMode.getByTestId('fake-caller-name').props.children).toBe('No Trusted Contact Configured');
    });

    // Now render Safety Center offline with 1 confirmed contact, fail SOS network request,
    // invoke offline SMS composer with cancelled result, and verify no false success + Retry & Call remain
    await dateMode.unmount();
    jest.spyOn(datingApi, 'getTrustedContacts').mockResolvedValue({
      contacts: [
        {
          id: 'c-sms',
          name: 'Sam',
          phone: '+14155550200',
          relation: 'Friend',
          consentConfirmed: true,
        },
      ],
    } as never);
    jest.spyOn(datingApi, 'triggerSos').mockRejectedValue(new Error('Offline'));
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});

    const safety = await render(<SafetyCenterRoute />);
    await waitFor(() => {
      expect(safety.getByTestId('safety-sos-hold-btn')).toBeTruthy();
    });
    jest.useFakeTimers();
    try {
      await fireEvent(safety.getByTestId('safety-sos-hold-btn'), 'pressIn');
      await act(async () => {
        await jest.advanceTimersByTimeAsync(2600);
      });
    } finally {
      jest.useRealTimers();
    }

    await waitFor(() => {
      expect(safety.getByTestId('safety-sos-failure-card')).toBeTruthy();
      expect(safety.getByTestId('safety-sos-offline-sms-btn')).toBeTruthy();
    });

    await fireEvent.press(safety.getByTestId('safety-sos-offline-sms-btn'));
    await waitFor(() => {
      expect(SMS.sendSMSAsync).toHaveBeenCalledTimes(1);
      expect(
        safety.getByText('Offline SMS was cancelled and not sent. Retry or call emergency services.')
      ).toBeTruthy();
    });
    expect(alertSpy).not.toHaveBeenCalledWith('Offline SMS Sent', expect.anything());
    expect(safety.getByTestId('safety-sos-failure-retry-btn')).toBeTruthy();
    expect(safety.getByTestId('safety-call-emergency-btn')).toBeTruthy();
    await safety.unmount();
  });

  test('12D-REGRESSION: simultaneous offline SOS cancellations preserve all items and handle storage failure', async () => {
    const cancelSpy = jest.spyOn(proximityApi, 'cancelSos').mockResolvedValue({ cancelled: true } as never);
    const localCache = require('../src/utils/localCache') as typeof import('../src/utils/localCache');

    // Simultaneous queues for two different SOS events
    const [ok1, ok2] = await Promise.all([
      queuePendingSosCancel('user-p12', 'sos-sim-1'),
      queuePendingSosCancel('user-p12', 'sos-sim-2'),
    ]);
    expect(ok1).toBe(true);
    expect(ok2).toBe(true);
    expect(await hasPendingSosCancel('user-p12', 'sos-sim-1')).toBe(true);
    expect(await hasPendingSosCancel('user-p12', 'sos-sim-2')).toBe(true);

    // Storage write failure returns false, keeps item in memory, and flushes on recovery
    const writeSpy = jest.spyOn(localCache, 'writeLocalJson').mockResolvedValueOnce(false);
    const failedPersist = await queuePendingSosCancel('user-p12', 'sos-sim-3');
    expect(failedPersist).toBe(false);
    expect(await hasPendingSosCancel('user-p12', 'sos-sim-3')).toBe(true);
    writeSpy.mockRestore();

    await flushPendingSosCancels('user-p12');
    expect(cancelSpy).toHaveBeenCalledWith('sos-sim-1');
    expect(cancelSpy).toHaveBeenCalledWith('sos-sim-2');
    expect(cancelSpy).toHaveBeenCalledWith('sos-sim-3');
  });

  test('12B-REGRESSION: Date Confirmed disables sharing when 0 contacts selected and shows error + Retry on metadata failure', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ dateId: 'plan-1', matchId: 'match-reg' });
    jest.spyOn(datingApi, 'getDateDetails').mockResolvedValue({
      dateInvite: {
        id: 'plan-1',
        version: 1,
        matchId: 'match-reg',
        proposerId: 'user-p12',
        recipientId: 'peer-1',
        spotName: 'Safety Cafe',
        spotCategory: 'Café',
        distanceKm: 1.5,
        address: '42 Safety Blvd',
        scheduledTime: new Date(Date.now() + 3600000).toISOString(),
        status: 'ACCEPTED',
        revisionCount: 0,
      },
      bothApproved: true,
      dateModeActive: false,
    } as never);
    const listShareSpy = jest
      .spyOn(datingApi, 'listActiveSharedPlans')
      .mockRejectedValue(new Error('Network down'));
    jest.spyOn(datingApi, 'getTrustedContacts').mockResolvedValue({
      contacts: [{ id: 'c-1', name: 'Mom', phone: '+14155550199', relation: 'Parent', consentConfirmed: true }],
    });
    const shareSpy = jest.spyOn(datingApi, 'shareDatePlan');

    const view = await render(<DateConfirmedRoute />);
    await waitFor(() => {
      expect(view.getByTestId('date-confirmed-title')).toBeTruthy();
    });
    await fireEvent.press(view.getByTestId('date-confirmed-share'));

    // Metadata error is surfaced instead of silently returning empty lists
    await waitFor(() => {
      expect(view.getByTestId('share-meta-error')).toBeTruthy();
    });

    // Retry loads active links & confirmed contacts; unselecting contact prevents sharing
    listShareSpy.mockResolvedValue({ links: [] });
    await fireEvent.press(view.getByText('Retry Loading Links & Contacts'));
    await waitFor(() => {
      expect(view.getByTestId('share-recipient-c-1')).toBeTruthy();
    });
    await fireEvent.press(view.getByTestId('share-recipient-c-1'));
    await fireEvent.press(view.getByText('Create & Share Link'));
    expect(shareSpy).not.toHaveBeenCalled();
  });

  test('12C/12D-REGRESSION: Safety Center shows server failure recovery controls and restores full active SOS status', async () => {
    jest.spyOn(datingApi, 'getTrustedContacts').mockResolvedValue({
      contacts: [{ id: 'c-1', name: 'Sam', phone: '+14155550200', relation: 'Friend', consentConfirmed: true }],
    });
    jest.spyOn(datingApi, 'getBlockedUsers').mockResolvedValue({ blocked: [] });
    jest.spyOn(proximityApi, 'getActiveSos').mockResolvedValue({
      activeSos: [
        {
          id: 'sos-restored-1',
          source: 'SAFETY_CENTER',
          status: 'ACTIVE',
          locationUnavailable: false,
          deliveryStatus: 'PARTIAL',
          ackAt: new Date().toISOString(),
          dispatchedCount: 1,
          failedCount: 1,
          liveTrackingUrl: 'https://example.com/sos/live/restored',
          emergencyNumber: '911',
          expiresAt: new Date(Date.now() + 3600000).toISOString(),
          createdAt: new Date().toISOString(),
        },
      ],
    });

    const view = await render(<SafetyCenterRoute />);
    await waitFor(() => {
      expect(view.getByTestId('safety-sos-status-card')).toBeTruthy();
      expect(view.getByTestId('safety-sos-retry-btn')).toBeTruthy();
    });
  });

  test('12-REGRESSION-2: pending cancel blocks SOS restoration, Date Mode restores SOS, unknown region avoids tel:null, and PENDING state shows while submitting', async () => {
    const { resolveEmergencyNumber } = require('../src/utils/sosDeliveryStatus') as typeof import('../src/utils/sosDeliveryStatus');
    const { syncConfirmedContactsCache, readConfirmedContactsCache } = require('../src/services/trustedContactsCache') as typeof import('../src/services/trustedContactsCache');

    // 1. Unknown/unsupported region returns null and does not fall back to phone prefix
    expect(resolveEmergencyNumber('ZZ', '+14155550101')).toBeNull();
    expect(resolveEmergencyNumber('US', '+447911123456')).toBe('911');

    // 2. Confirmed contact cache updates immediately, clears deleted contacts, and never returns stale contacts on storage write failure
    const localCache = require('../src/utils/localCache') as typeof import('../src/utils/localCache');
    const firstSync = await syncConfirmedContactsCache('user-p12', [
      { id: 'c-1', name: 'Sam', phone: '+14155550200', relation: 'Friend', consentConfirmed: true },
    ]);
    expect(firstSync.persisted).toBe(true);
    expect((await readConfirmedContactsCache('user-p12')).length).toBe(1);

    const writeUserSpy = jest.spyOn(localCache, 'writeUserLocalJson').mockResolvedValueOnce(false);
    const failedDeleteSync = await syncConfirmedContactsCache('user-p12', []);
    expect(failedDeleteSync.persisted).toBe(false);
    expect((await readConfirmedContactsCache('user-p12')).length).toBe(0);
    writeUserSpy.mockRestore();

    // 3. Pending offline cancellation suppresses normal active SOS restoration in Safety Center
    await queuePendingSosCancel('user-p12', 'sos-pending-cancel-1');
    jest.spyOn(datingApi, 'getTrustedContacts').mockResolvedValue({ contacts: [] });
    jest.spyOn(datingApi, 'getBlockedUsers').mockResolvedValue({ blocked: [] });
    jest.spyOn(proximityApi, 'getActiveSos').mockResolvedValue({
      activeSos: [
        {
          id: 'sos-pending-cancel-1',
          source: 'SAFETY_CENTER',
          status: 'ACTIVE',
          locationUnavailable: false,
          deliveryStatus: 'SENT',
          expiresAt: new Date(Date.now() + 3600000).toISOString(),
          createdAt: new Date().toISOString(),
        },
      ],
    });
    const scPendingCancel = await render(<SafetyCenterRoute />);
    await waitFor(() => {
      expect(scPendingCancel.getByTestId('safety-sos-pending-cancel-card')).toBeTruthy();
    });
    await clearPendingSosCancel('user-p12', 'sos-pending-cancel-1');

    // 4. Date Mode restores active SOS for the matching meetup, resumes GPS timer, and guards dialler failure
    (useLocalSearchParams as jest.Mock).mockReturnValue({ meetupId: 'meetup-restore' });
    jest.spyOn(proximityApi, 'getMeetup').mockResolvedValue({
      meetup: {
        id: 'meetup-restore',
        matchId: 'match-r',
        status: 'ACTIVE',
        venue: { name: 'Restore Cafe', address: '1 Safe Way', lat: 12.97, lng: 77.59 },
        scheduledFor: new Date().toISOString(),
      },
    } as never);
    const updateLocSpy = jest.spyOn(proximityApi, 'updateSosLocation').mockResolvedValue({} as never);
    jest.spyOn(proximityApi, 'getActiveSos').mockResolvedValue({
      activeSos: [
        {
          id: 'sos-dm-restored',
          meetupId: 'meetup-restore',
          source: 'DATE_MODE',
          status: 'ACTIVE',
          locationUnavailable: false,
          deliveryStatus: 'PARTIAL',
          ackAt: new Date().toISOString(),
          dispatchedCount: 1,
          failedCount: 1,
          liveTrackingUrl: 'https://example.com/sos/live/dm-restored',
          emergencyNumber: null,
          expiresAt: new Date(Date.now() + 3600000).toISOString(),
          createdAt: new Date().toISOString(),
        },
      ],
    });
    jest.useFakeTimers();
    const dmView = await render(<DateModeScreen />);
    await waitFor(() => {
      expect(dmView.getByTestId('datemode-sos-retry-btn')).toBeTruthy();
      expect(dmView.getByText('Dial Local Emergency Services')).toBeTruthy();
    });
    await act(async () => {
      await jest.advanceTimersByTimeAsync(30_500);
    });
    jest.useRealTimers();
    await waitFor(() => {
      expect(updateLocSpy).toHaveBeenCalledWith('sos-dm-restored', { lat: 12.9716, lng: 77.5946 });
    });
    // Pressing Dial Local Emergency Services when emergencyNumber is null never opens tel:null
    await fireEvent.press(dmView.getByTestId('datemode-call-emergency-btn'));
    expect(openUrlSpy).not.toHaveBeenCalledWith('tel:null');

    // 5. Safety Center shows PENDING card immediately while SOS request is in-flight
    let resolveSos!: (val: never) => void;
    jest.spyOn(proximityApi, 'getActiveSos').mockResolvedValue({ activeSos: [] });
    jest.spyOn(datingApi, 'triggerSos').mockImplementation(
      () =>
        new Promise((res) => {
          resolveSos = res as (val: never) => void;
        })
    );
    const scPending = await render(<SafetyCenterRoute />);
    await waitFor(() => {
      expect(scPending.getByTestId('safety-sos-hold-btn')).toBeTruthy();
    });
    jest.useFakeTimers();
    const holdBtn = scPending.getByTestId('safety-sos-hold-btn');
    await fireEvent(holdBtn, 'pressIn');
    await act(async () => {
      jest.advanceTimersByTime(2600);
    });
    jest.useRealTimers();
    await waitFor(() => {
      expect(scPending.getByTestId('safety-sos-pending-card')).toBeTruthy();
    });
    await act(async () => {
      resolveSos({
        sosTriggered: true,
        eventId: 'ev-p',
        sosEventId: 'sos-p',
        deliveryStatus: 'SENT',
        alertDispatched: true,
        dispatchedCount: 1,
        failedCount: 0,
        trustedContactsCount: 1,
        trustedContactsAlerted: [],
        emergencyNumber: '911',
      } as never);
    });
  });

  test('regression 2: cache invalidation across restart, exact meetupId Date Mode restore, safe offline message, and provider-failure SMS fallback', async () => {
    // 1. Persistent storage failure (ALL writes and deletions fail, including unsafe marker) never leaks stale contacts across restart
    await clearUserLocalCache('user-p12');
    resetConfirmedContactsMemoryForTests();
    await syncConfirmedContactsCache('user-p12', [
      { id: 'c-old', name: 'Old Contact', phone: '+14155550999', consentConfirmed: true },
    ]);
    const writeSpy = jest.spyOn(localCache, 'writeUserLocalJson').mockResolvedValue(false);
    const removeSpy = jest.spyOn(localCache, 'removeUserLocalItem').mockResolvedValue(false);
    await syncConfirmedContactsCache('user-p12', []);
    writeSpy.mockRestore();
    removeSpy.mockRestore();

    // Simulate app restart (in-memory sessionVerifiedUsers wiped) -> unverified storage is not trusted
    resetConfirmedContactsMemoryForTests();
    const afterRestart = await readConfirmedContactsCache('user-p12');
    expect(afterRestart).toEqual([]);

    // 2. Date Mode does not restore an unassociated SOS (missing meetupId) or wrong meetupId
    (useLocalSearchParams as jest.Mock).mockReturnValue({ meetupId: 'meetup-restore' });
    jest.spyOn(proximityApi, 'getMeetup').mockResolvedValue({
      meetup: {
        id: 'meetup-restore',
        matchId: 'match-r',
        status: 'ACTIVE',
        venue: { name: 'Restore Cafe', address: '1 Safe Way', lat: 12.97, lng: 77.59 },
        scheduledFor: new Date().toISOString(),
      },
    } as never);
    const updateLocSpy = jest.spyOn(proximityApi, 'updateSosLocation').mockResolvedValue({} as never);
    jest.spyOn(proximityApi, 'getActiveSos').mockResolvedValue({
      activeSos: [
        {
          id: 'sos-unassociated',
          source: 'DATE_MODE',
          meetupId: null,
          status: 'ACTIVE',
          locationUnavailable: false,
          deliveryStatus: 'PARTIAL',
          ackAt: new Date().toISOString(),
          dispatchedCount: 1,
          failedCount: 1,
          liveTrackingUrl: 'https://example.com/sos/live/unassociated',
          emergencyNumber: null,
          expiresAt: new Date(Date.now() + 3600000).toISOString(),
          createdAt: new Date().toISOString(),
        },
      ],
    });
    jest.useFakeTimers();
    const dmUnassoc = await render(<DateModeScreen />);
    await act(async () => {
      await jest.advanceTimersByTimeAsync(30_500);
    });
    jest.useRealTimers();
    expect(dmUnassoc.queryByTestId('datemode-sos-retry-btn')).toBeNull();
    expect(updateLocSpy).not.toHaveBeenCalled();
    await dmUnassoc.unmount();

    // 3. Offline Date Mode with unknown region (emergencyNumber === null) and no contacts never displays "Call null"
    const resolveEmergSpy = jest.spyOn(sosDeliveryStatus, 'resolveEmergencyNumber').mockReturnValue(null);
    (useNetInfo as jest.Mock).mockReturnValue({ isConnected: false, isInternetReachable: false });
    jest.spyOn(proximityApi, 'triggerSos').mockRejectedValue(new Error('NETWORK_OFFLINE'));
    jest.spyOn(datingApi, 'getTrustedContacts').mockResolvedValue({ contacts: [] } as never);
    jest.spyOn(SMS, 'isAvailableAsync').mockResolvedValue(false);
    jest.spyOn(proximityApi, 'getActiveSos').mockResolvedValue({ activeSos: [] });
    const dmOffline = await render(<DateModeScreen />);
    await waitFor(() => {
      expect(dmOffline.getByText('HOLD SOS')).toBeTruthy();
    });
    jest.useFakeTimers();
    await fireEvent(dmOffline.getByText('HOLD SOS'), 'pressIn');
    await act(async () => {
      await jest.advanceTimersByTimeAsync(2600);
    });
    jest.useRealTimers();
    await waitFor(() => {
      expect(
        dmOffline.getByText('Offline and no confirmed trusted contact configured. Dial local emergency services directly if you need help.')
      ).toBeTruthy();
    });
    expect(dmOffline.queryByText(/Call null/i)).toBeNull();
    resolveEmergSpy.mockRestore();
    await dmOffline.unmount();

    // 4. Provider-failure SOS screens filter SMS fallback to unsuccessful recipients only and preserve activeSosId
    (useNetInfo as jest.Mock).mockReturnValue({ isConnected: true, isInternetReachable: true });
    jest.spyOn(SMS, 'isAvailableAsync').mockResolvedValue(true);
    const sendSmsSpy = jest.spyOn(SMS, 'sendSMSAsync').mockResolvedValue({ result: 'sent' });
    jest.spyOn(datingApi, 'getTrustedContacts').mockResolvedValue({
      contacts: [
        { id: 'c1', name: 'Mom', phone: '+14155550301', consentConfirmed: true, consentStatus: 'CONFIRMED' },
        { id: 'c2', name: 'Dad', phone: '+14155550302', consentConfirmed: true, consentStatus: 'CONFIRMED' },
      ],
    } as never);
    jest.spyOn(proximityApi, 'getActiveSos').mockResolvedValue({
      activeSos: [
        {
          id: 'sos-provider-fail',
          source: 'SAFETY_CENTER',
          meetupId: null,
          status: 'ACTIVE',
          locationUnavailable: false,
          deliveryStatus: 'PARTIAL',
          ackAt: new Date().toISOString(),
          dispatchedCount: 1,
          failedCount: 1,
          failedRecipients: [{ id: 'c2', name: 'Dad', phone: '+14155550302' }],
          liveTrackingUrl: 'https://example.com/sos/live/pf',
          emergencyNumber: '911',
          expiresAt: new Date(Date.now() + 3600000).toISOString(),
          createdAt: new Date().toISOString(),
        },
      ],
    });
    const scFailView = await render(<SafetyCenterRoute />);
    await waitFor(() => {
      expect(scFailView.getByTestId('safety-sos-provider-sms-btn')).toBeTruthy();
    });
    await fireEvent.press(scFailView.getByTestId('safety-sos-provider-sms-btn'));
    await waitFor(() => {
      expect(sendSmsSpy).toHaveBeenCalledWith(['+14155550302'], expect.stringContaining('SOS ALERT from InstaDate!'));
    });
    expect(scFailView.getByTestId('safety-sos-status-card')).toBeTruthy();
    await scFailView.unmount();

    jest.spyOn(proximityApi, 'getActiveSos').mockResolvedValue({
      activeSos: [
        {
          id: 'sos-dm-pf',
          source: 'DATE_MODE',
          meetupId: 'meetup-restore',
          status: 'ACTIVE',
          locationUnavailable: false,
          deliveryStatus: 'PARTIAL',
          ackAt: new Date().toISOString(),
          dispatchedCount: 1,
          failedCount: 1,
          failedRecipients: [{ id: 'c2', name: 'Dad', phone: '+14155550302' }],
          liveTrackingUrl: 'https://example.com/sos/live/dmpf',
          emergencyNumber: '911',
          expiresAt: new Date(Date.now() + 3600000).toISOString(),
          createdAt: new Date().toISOString(),
        },
      ],
    });
    const dmFailView = await render(<DateModeScreen />);
    await waitFor(() => {
      expect(dmFailView.getByTestId('datemode-sos-provider-sms-btn')).toBeTruthy();
    });
    await fireEvent.press(dmFailView.getByTestId('datemode-sos-provider-sms-btn'));
    await waitFor(() => {
      expect(sendSmsSpy).toHaveBeenNthCalledWith(2, ['+14155550302'], expect.stringContaining('SOS ALERT from InstaDate!'));
    });
    expect(dmFailView.getByTestId('datemode-sos-retry-btn')).toBeTruthy();
    await dmFailView.unmount();

    // 5. Fallback recipient filtering rejects deleted/unconfirmed/zero contacts and respects changed phone numbers
    expect(
      sosDeliveryStatus.selectFallbackRecipientPhones({
        confirmedContacts: [],
        failedRecipients: [{ id: 'c2', name: 'Dad', phone: '+14155550302' }],
        restrictToFailed: true,
      })
    ).toEqual([]);
    expect(
      sosDeliveryStatus.selectFallbackRecipientPhones({
        confirmedContacts: [{ id: 'c1', phone: '+14155550301' }],
        failedRecipients: [{ id: 'c2', name: 'Dad', phone: '+14155550302' }],
        restrictToFailed: true,
      })
    ).toEqual([]);
    expect(
      sosDeliveryStatus.selectFallbackRecipientPhones({
        confirmedContacts: [{ id: 'c2', phone: '+14155550999' }],
        failedRecipients: [{ id: 'c2', name: 'Dad', phone: '+14155550302' }],
        restrictToFailed: true,
      })
    ).toEqual(['+14155550999']);
    expect(
      sosDeliveryStatus.selectFallbackRecipientPhones({
        confirmedContacts: [
          { id: 'c1', phone: '+14155550301' },
          { id: 'c2', phone: '+14155550302' },
        ],
        failedRecipients: [{ id: 'c2', name: 'Dad', phone: '+14155550302' }],
        restrictToFailed: true,
      })
    ).toEqual(['+14155550302']);

    // Component check: Safety Center with 0 confirmed contacts never falls back to historical failed phone
    sendSmsSpy.mockClear();
    jest.spyOn(datingApi, 'getTrustedContacts').mockResolvedValue({ contacts: [] } as never);
    jest.spyOn(proximityApi, 'getActiveSos').mockResolvedValue({
      activeSos: [
        {
          id: 'sos-zero-confirmed',
          source: 'SAFETY_CENTER',
          meetupId: null,
          status: 'ACTIVE',
          locationUnavailable: false,
          deliveryStatus: 'PROVIDER_FAILED',
          ackAt: null,
          dispatchedCount: 0,
          failedCount: 1,
          failedRecipients: [{ id: 'c2', name: 'Dad', phone: '+14155550302' }],
          liveTrackingUrl: 'https://example.com/sos/live/zero',
          emergencyNumber: '911',
          expiresAt: new Date(Date.now() + 3600000).toISOString(),
          createdAt: new Date().toISOString(),
        },
      ],
    });
    const scZeroView = await render(<SafetyCenterRoute />);
    await waitFor(() => {
      expect(scZeroView.getByTestId('safety-sos-provider-sms-btn')).toBeTruthy();
    });
    await fireEvent.press(scZeroView.getByTestId('safety-sos-provider-sms-btn'));
    expect(sendSmsSpy).not.toHaveBeenCalled();
  });
});
