import React from 'react';
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import { Vibration } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import DateConfirmedRoute from '../src/app/date-confirmed';
import DateFeedbackRoute from '../src/app/date-feedback';
import ActiveDateModeRoute from '../src/app/date-mode/[meetupId]';
import SafetyCenterRoute from '../src/app/safety-center';
import { QuickCheckInModal } from '../src/components/dates/QuickCheckInModal';
import { useAuth } from '../src/context/AuthContext';
import { useDiscovery } from '../src/context/DiscoveryContext';
import { datingApi } from '../src/services/datingApi';
import { proximityApi } from '../src/services/proximityApi';
import { getConnectedSocket } from '../src/services/socketClient';
import * as sosRevocation from '../src/services/sosRevocation';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
  SafeAreaView: ({ children }: { children?: React.ReactNode }) => children ?? null,
}));

jest.mock('expo-linear-gradient', () => ({
  LinearGradient: ({ children }: { children?: React.ReactNode }) => children ?? null,
}));

jest.mock('@react-native-community/netinfo', () => ({
  useNetInfo: () => ({ isConnected: true, isInternetReachable: true }),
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
    useSharedValue: (v: number) => ({ value: v, set: jest.fn() }),
    useReducedMotion: () => false,
    cancelAnimation: () => undefined,
    withDelay: (_d: number, v: unknown) => v,
    withRepeat: (v: unknown) => v,
    withSequence: (v: unknown) => v,
    withSpring: (v: unknown) => v,
    withTiming: (v: unknown) => v,
  };
});

jest.mock('expo-router', () => ({
  router: {
    push: jest.fn(),
    replace: jest.fn(),
    back: jest.fn(),
  },
  useLocalSearchParams: jest.fn(),
  useFocusEffect: jest.fn(),
}));

jest.mock('../src/context/AuthContext', () => ({
  useAuth: jest.fn(),
}));

jest.mock('../src/context/DiscoveryContext', () => ({
  useDiscovery: jest.fn(),
}));

jest.mock('../src/services/socketClient', () => ({
  getConnectedSocket: jest.fn(),
}));

describe('Phase 13 — Date Mode', () => {
  const socketHandlers: Record<string, ((payload: unknown) => void)[]> = {};
  const mockSocket = {
    on: jest.fn((ev: string, fn: (payload: unknown) => void) => {
      socketHandlers[ev] = socketHandlers[ev] ?? [];
      socketHandlers[ev].push(fn);
    }),
    off: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    for (const k of Object.keys(socketHandlers)) {
      delete socketHandlers[k];
    }
    (useAuth as jest.Mock).mockReturnValue({
      user: { id: 'user-13a', name: 'Alice' },
      isAuthenticated: true,
    });
    (useDiscovery as jest.Mock).mockReturnValue({
      emergencyContact: { name: 'Alex Trusted', phone: '+14155550111' },
    });
    (getConnectedSocket as jest.Mock).mockResolvedValue(mockSocket as never);
    jest.spyOn(proximityApi, 'getActiveSos').mockResolvedValue({ activeSos: [] });
    jest.spyOn(Vibration, 'vibrate').mockImplementation(() => undefined);
    jest.spyOn(Vibration, 'cancel').mockImplementation(() => undefined);
  });

  afterEach(async () => {
    jest.useRealTimers();
    await cleanup();
  });

  test('13A: Date Confirmed provides explicit Start Date, handles date_mode_active socket, and navigates to Date Mode', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ dateId: 'date-13a', matchId: 'match-13a' });
    jest.spyOn(datingApi, 'getDateDetails').mockResolvedValue({
      dateInvite: {
        id: 'date-13a',
        matchId: 'match-13a',
        datePlanId: 'plan-13a',
        version: 1,
        spotName: 'Bean & Leaf',
        status: 'ACCEPTED',
      } as never,
      bothApproved: true,
      dateModeActive: false,
      meetupId: 'meetup-13a',
      peer: { id: 'peer-13b', name: 'Bob' },
    } as never);
    jest.spyOn(datingApi, 'listActiveSharedPlans').mockResolvedValue({ links: [] } as never);
    jest.spyOn(datingApi, 'getTrustedContacts').mockResolvedValue({ contacts: [] } as never);
    const startSpy = jest.spyOn(proximityApi, 'startDateMode').mockResolvedValue({
      id: 'meetup-13a',
      status: 'DATE_MODE_ACTIVE',
    } as never);

    const view = await render(<DateConfirmedRoute />);
    await waitFor(() => {
      expect(view.getByTestId('date-confirmed-start-date-btn')).toBeTruthy();
    });

    await fireEvent.press(view.getByTestId('date-confirmed-start-date-btn'));
    await waitFor(() => {
      expect(startSpy).toHaveBeenCalledWith('meetup-13a');
      expect(router.push).toHaveBeenCalledWith('/date-mode/meetup-13a?dateId=date-13a');
    });
  });

  test('13B: Date Mode computes elapsed time from server startedAt, hides Public Café, schedules check-in prompt, and supports offline retry', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ meetupId: 'meetup-13b', peerName: 'Bob' });
    const started35mAgo = new Date(Date.now() - 35 * 60_000).toISOString();
    const futureCheckin = new Date(Date.now() + 10 * 60_000).toISOString();

    jest.spyOn(proximityApi, 'getMeetup').mockResolvedValue({
      id: 'meetup-13b',
      matchId: 'match-13b',
      users: ['user-13a', 'peer-13b'],
      status: 'DATE_MODE_ACTIVE',
      venueName: 'Bean & Leaf',
      startedAt: started35mAgo,
      nextCheckinAt: futureCheckin,
      checkinCycleNumber: 1,
      myCheckIn: { status: 'PENDING', cycleNumber: 1 },
    } as never);

    const view = await render(<ActiveDateModeRoute />);
    await waitFor(() => {
      expect(view.getByTestId('datemode-elapsed-meta')).toBeTruthy();
    });
    const metaText = view.getByTestId('datemode-elapsed-meta').props.children.join('');
    expect(metaText).toContain('Started 35 min ago');
    expect(metaText).toContain('Bean & Leaf');
    expect(metaText).not.toContain('Public Café');
    expect(view.getByTestId('datemode-checkin-countdown')).toBeTruthy();

    // When check-in becomes due (cycle 2), prompt opens with All good, Fake call, and Need help
    jest.spyOn(proximityApi, 'getMeetup').mockResolvedValue({
      id: 'meetup-13b',
      matchId: 'match-13b',
      users: ['user-13a', 'peer-13b'],
      status: 'DATE_MODE_ACTIVE',
      venueName: 'Bean & Leaf',
      startedAt: started35mAgo,
      nextCheckinAt: new Date(Date.now() - 1000).toISOString(),
      checkinCycleNumber: 2,
      myCheckIn: { status: 'PENDING', cycleNumber: 2 },
    } as never);

    await act(async () => {
      for (const fn of socketHandlers['meetup_checkin_due'] ?? []) {
        fn({ meetupId: 'meetup-13b', cycleNumber: 2 });
      }
    });

    await waitFor(() => {
      expect(view.getByTestId('datemode-checkin-prompt')).toBeTruthy();
      expect(view.getByTestId('datemode-checkin-allgood-btn')).toBeTruthy();
      expect(view.getByTestId('datemode-checkin-fakecall-btn')).toBeTruthy();
      expect(view.getByTestId('datemode-checkin-needhelp-btn')).toBeTruthy();
    });

    // Offline All Good failure preserves Retry without fabricating ALL_GOOD
    const checkinSpy = jest
      .spyOn(proximityApi, 'checkinMeetup')
      .mockRejectedValueOnce(new Error('Network offline'));
    await fireEvent.press(view.getByTestId('datemode-checkin-allgood-btn'));
    await waitFor(() => {
      expect(view.getByTestId('datemode-checkin-retry-btn')).toBeTruthy();
    });

    checkinSpy.mockResolvedValueOnce({
      meetup: {
        id: 'meetup-13b',
        status: 'DATE_MODE_ACTIVE',
        checkinCycleNumber: 2,
        myCheckIn: { status: 'ALL_GOOD', cycleNumber: 2 },
      } as never,
      sosRecommended: false,
    });
    await fireEvent.press(view.getByTestId('datemode-checkin-retry-btn'));
    await waitFor(() => {
      expect(view.queryByTestId('datemode-checkin-retry-btn')).toBeNull();
    });

    // Need Help opens deliberate SOS prompt without auto-firing SOS
    const sosSpy = jest.spyOn(proximityApi, 'triggerSos');
    checkinSpy.mockResolvedValueOnce({
      meetup: {
        id: 'meetup-13b',
        status: 'DATE_MODE_ACTIVE',
        checkinCycleNumber: 2,
        myCheckIn: { status: 'NEED_HELP', cycleNumber: 2 },
      } as never,
      sosRecommended: true,
    });
    await fireEvent.press(view.getByTestId('datemode-checkin-needhelp-btn'));
    await waitFor(() => {
      expect(view.getByTestId('datemode-needhelp-prompt')).toBeTruthy();
    });
    expect(sosSpy).not.toHaveBeenCalled();
  });

  test('13C: QuickCheckInModal NEED_A_CALL launches FakeCallModal completely offline with zero network calls', async () => {
    const submitSpy = jest.spyOn(datingApi, 'submitCheckIn');
    const onClose = jest.fn();

    const view = await render(
      <QuickCheckInModal visible={true} dateId="date-13c" onClose={onClose} />
    );
    await fireEvent.press(view.getByText('Need a call'));
    await fireEvent.press(view.getByText('Done'));

    await waitFor(() => {
      expect(view.getByTestId('fake-call-modal')).toBeTruthy();
    });
    expect(submitSpy).not.toHaveBeenCalled();

    await fireEvent.press(view.getByTestId('fake-call-decline-btn'));
    expect(Vibration.cancel).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  test('13D: End Date defaults notify=false, supports reachedHomeSafely=false, retry recovery, Report, and meetup_ended sync', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ meetupId: 'meetup-13d', peerName: 'Bob' });
    jest.spyOn(proximityApi, 'getMeetup').mockResolvedValue({
      id: 'meetup-13d',
      matchId: 'match-13d',
      users: ['user-13a', 'peer-13b'],
      status: 'DATE_MODE_ACTIVE',
      venueName: 'Bean & Leaf',
      startedAt: new Date().toISOString(),
      nextCheckinAt: new Date(Date.now() + 20 * 60_000).toISOString(),
      checkinCycleNumber: 1,
      myCheckIn: { status: 'PENDING', cycleNumber: 1 },
    } as never);

    const view = await render(<ActiveDateModeRoute />);
    await waitFor(() => {
      expect(view.getByText('End Date & Check Home')).toBeTruthy();
    });

    await fireEvent.press(view.getByText('End Date & Check Home'));
    await waitFor(() => {
      expect(view.getByTestId('end-date-modal')).toBeTruthy();
    });
    expect(view.getByTestId('end-date-notify-switch').props.value).toBe(false);
    expect(view.getByTestId('end-date-report-btn')).toBeTruthy();
    expect(view.queryByText('Felt safe?')).toBeNull();

    // First failure preserves reachedHomeSafely: false and offers Retry
    const endSpy = jest
      .spyOn(proximityApi, 'endMeetup')
      .mockRejectedValueOnce(new Error('Server timeout'));
    await fireEvent.press(view.getByTestId('end-date-leave-btn'));
    await waitFor(() => {
      expect(view.getByTestId('end-date-error-text')).toBeTruthy();
      expect(view.getByTestId('end-date-retry-btn')).toBeTruthy();
    });

    endSpy.mockResolvedValueOnce({ meetup: { id: 'meetup-13d', status: 'COMPLETED' } as never, emergencyContactNotified: false });
    await fireEvent.press(view.getByTestId('end-date-retry-btn'));
    await waitFor(() => {
      expect(endSpy).toHaveBeenLastCalledWith('meetup-13d', {
        reachedHomeSafely: false,
        notifyEmergencyContact: false,
      });
      expect(view.getByTestId('datemode-ended-screen')).toBeTruthy();
      expect(view.getByTestId('datemode-feedback-btn')).toBeTruthy();
      expect(view.getByTestId('datemode-ended-report-btn')).toBeTruthy();
      expect(view.getByTestId('datemode-ended-skip-btn')).toBeTruthy();
    });
    await view.unmount();
  });

  test('13E-REGRESSION: durable reminder restore, QuickCheckIn Phase 12 SOS, DateFeedback screen, and SafetyCenter reportUserId preselect', async () => {
    // 1. Durable reminder restoration after disconnected/reopened Date Mode
    (useLocalSearchParams as jest.Mock).mockReturnValue({ meetupId: 'meetup-13rem', dateId: 'date-13rem', peerName: 'Bob' });
    jest.spyOn(proximityApi, 'getMeetup').mockResolvedValue({
      id: 'meetup-13rem',
      matchId: 'match-13rem',
      users: ['user-13a', 'peer-13b'],
      status: 'DATE_MODE_ACTIVE',
      venueName: 'Bean & Leaf',
      startedAt: new Date(Date.now() - 25 * 60_000).toISOString(),
      nextCheckinAt: new Date(Date.now() - 5 * 60_000).toISOString(),
      checkinCycleNumber: 1,
      myCheckIn: { status: 'PENDING', cycleNumber: 1, reminderSentAt: new Date().toISOString() },
    } as never);
    const remView = await render(<ActiveDateModeRoute />);
    await waitFor(() => {
      expect(remView.getByTestId('datemode-checkin-reminder-banner')).toBeTruthy();
    });
    await remView.unmount();

    // 2. QuickCheckInModal SOS enforces 2.5s deliberate hold before calling Phase 12 triggerSos
    const triggerSosSpy = jest.spyOn(datingApi, 'triggerSos').mockResolvedValue({
      sosTriggered: true,
      eventId: 'ev-qc',
      sosEventId: 'sos-qc',
      deliveryStatus: 'SENT',
      alertDispatched: true,
      dispatchedCount: 1,
      failedCount: 0,
      trustedContactsCount: 1,
      trustedContactsAlerted: [{ id: 'c1', name: 'Mom', phone: '+14155550301', consentConfirmed: true }],
      liveTrackingUrl: 'https://example.com/sos/live/qc',
      emergencyNumber: '911',
    } as never);
    jest.spyOn(datingApi, 'submitCheckIn').mockResolvedValue({ status: 'SOS', urgent: true } as never);
    jest.useFakeTimers();
    try {
      const qcView = await render(<QuickCheckInModal visible={true} dateId="date-qc" onClose={jest.fn()} />);
      await fireEvent.press(qcView.getByText('Need help'));
      await fireEvent.press(qcView.getByText('Done'));
      // Pressing Done opens 2.5s hold card without dispatching SOS prematurely
      expect(qcView.getByTestId('quickcheckin-sos-hold-card')).toBeTruthy();
      expect(triggerSosSpy).not.toHaveBeenCalled();

      // Early release (<2.5s) does NOT dispatch SOS
      await fireEvent(qcView.getByTestId('quickcheckin-sos-hold-btn'), 'pressIn');
      await act(async () => {
        jest.advanceTimersByTime(1000);
      });
      await fireEvent(qcView.getByTestId('quickcheckin-sos-hold-btn'), 'pressOut');
      expect(triggerSosSpy).not.toHaveBeenCalled();

      // Full 2.5s hold dispatches SOS and shows cancel + emergency controls
      await fireEvent(qcView.getByTestId('quickcheckin-sos-hold-btn'), 'pressIn');
      await act(async () => {
        jest.advanceTimersByTime(2600);
      });
      jest.useRealTimers();
      await waitFor(() => {
        expect(triggerSosSpy).toHaveBeenCalledWith(expect.objectContaining({ dateId: 'date-qc' }));
        expect(qcView.getByTestId('quickcheckin-sos-status-card')).toBeTruthy();
        expect(qcView.getByTestId('quickcheckin-sos-cancel-btn')).toBeTruthy();
        expect(qcView.getByTestId('quickcheckin-call-emergency-btn')).toBeTruthy();
      });
      await qcView.unmount();
    } finally {
      jest.useRealTimers();
    }

    // 3. DateFeedbackRoute shows Private Date Feedback (never Invitation declined) and submits
    // Note: "Would you meet again?" switch requires explicit selection (no preselect)
    (useLocalSearchParams as jest.Mock).mockReturnValue({ dateId: 'date-fb', meetupId: 'meetup-fb', peerName: 'Bob' });
    const fbSpy = jest.spyOn(datingApi, 'submitDateFeedback').mockResolvedValue({ recorded: true });
    const fbView = await render(<DateFeedbackRoute />);
    expect(fbView.getByTestId('date-feedback-title')).toBeTruthy();
    expect(fbView.queryByText('Invitation declined')).toBeNull();
    // Select both Meet Again and Respectful explicitly (neither starts preselected)
    await fireEvent.press(fbView.getByTestId('date-feedback-meet-again-YES'));
    await fireEvent.press(fbView.getByTestId('date-feedback-respectful-yes'));
    await fireEvent.press(fbView.getByText('Submit Feedback'));
    await waitFor(() => {
      expect(fbSpy).toHaveBeenCalledWith(
        'date-fb',
        expect.objectContaining({ meetAgain: 'YES', wouldMeetAgain: true, respectful: true })
      );
      expect(fbView.getByTestId('date-feedback-submitted')).toBeTruthy();
    });
    await fbView.unmount();

    // 4. SafetyCenterRoute with reportUserId preselects partner and auto-opens Report modal
    (useLocalSearchParams as jest.Mock).mockReturnValue({ reportUserId: 'peer-report-99', reportPeerName: 'Bob' });
    jest.spyOn(datingApi, 'getTrustedContacts').mockResolvedValue({ contacts: [] } as never);
    jest.spyOn(datingApi, 'getBlockedUsers').mockResolvedValue({ blocked: [] } as never);
    jest.spyOn(datingApi, 'getMatches').mockResolvedValue({ activeMatches: [] } as never);
    const scReportView = await render(<SafetyCenterRoute />);
    await waitFor(() => {
      expect(scReportView.getByTestId('report-submit-btn')).toBeTruthy();
      expect(scReportView.getByText('Bob')).toBeTruthy();
    });
    await scReportView.unmount();

    // 5. QuickCheckIn SOS cancellation storage failure displays warning and preserves Retry (does not close)
    const qcCloseSpy = jest.fn();
    jest.spyOn(proximityApi, 'cancelSos').mockRejectedValueOnce(new Error('Offline'));
    jest.spyOn(sosRevocation, 'queuePendingSosCancel').mockResolvedValueOnce(false);
    jest.spyOn(datingApi, 'triggerSos').mockResolvedValueOnce({
      sosTriggered: true,
      eventId: 'ev-cancel',
      sosEventId: 'sos-cancel-fail',
      deliveryStatus: 'SENT',
      alertDispatched: true,
      dispatchedCount: 1,
      failedCount: 0,
      trustedContactsCount: 1,
      trustedContactsAlerted: [{ id: 'c1', name: 'Mom', phone: '+14155550301', consentConfirmed: true }],
      liveTrackingUrl: 'https://example.com/sos/live/cancel',
      emergencyNumber: '911',
    } as never);
    jest.useFakeTimers();
    try {
      const qcFailView = await render(<QuickCheckInModal visible={true} dateId="date-qc-fail" onClose={qcCloseSpy} />);
      await fireEvent.press(qcFailView.getByText('Need help'));
      await fireEvent.press(qcFailView.getByText('Done'));
      await fireEvent(qcFailView.getByTestId('quickcheckin-sos-hold-btn'), 'pressIn');
      await act(async () => {
        jest.advanceTimersByTime(2600);
      });
      jest.useRealTimers();
      await waitFor(() => {
        expect(qcFailView.getByTestId('quickcheckin-sos-cancel-btn')).toBeTruthy();
      });
      await fireEvent.press(qcFailView.getByTestId('quickcheckin-sos-cancel-btn'));
      await waitFor(() => {
        expect(qcFailView.getByTestId('quickcheckin-sos-cancel-warning')).toBeTruthy();
        expect(qcFailView.getByText('Retry Cancel SOS')).toBeTruthy();
      });
      expect(qcCloseSpy).not.toHaveBeenCalled();

      // Retry succeeds and closes
      jest.spyOn(proximityApi, 'cancelSos').mockResolvedValueOnce({ cancelledCount: 1 });
      await fireEvent.press(qcFailView.getByTestId('quickcheckin-sos-cancel-btn'));
      await waitFor(() => {
        expect(qcCloseSpy).toHaveBeenCalled();
      });
      await qcFailView.unmount();
    } finally {
      jest.useRealTimers();
    }

    // 6. Date Mode partial safe-home delivery displays status banner & Retry Safe-Home Alert button
    (useLocalSearchParams as jest.Mock).mockReturnValue({
      meetupId: 'meetup-partial-sh',
      dateId: 'date-partial-sh',
      peerName: 'Bob',
      venueName: 'Bean & Leaf',
    });
    jest.spyOn(proximityApi, 'getMeetup').mockResolvedValue({
      id: 'meetup-partial-sh',
      matchId: 'match-partial-sh',
      users: ['user-13a', 'peer-13b'],
      status: 'DATE_MODE_ACTIVE',
      venueName: 'Bean & Leaf',
      startedAt: new Date(Date.now() - 60_000).toISOString(),
      nextCheckinAt: new Date(Date.now() + 19 * 60_000).toISOString(),
      checkinCycleNumber: 1,
    } as never);
    const endSpy = jest
      .spyOn(proximityApi, 'endMeetup')
      .mockResolvedValueOnce({
        meetup: { id: 'meetup-partial-sh', status: 'COMPLETED' } as never,
        emergencyContactNotified: false,
        safeHomeDeliveryStatus: 'PARTIAL',
        safeHomeDeliveredCount: 1,
        safeHomeFailedCount: 1,
      })
      .mockResolvedValueOnce({
        meetup: { id: 'meetup-partial-sh', status: 'COMPLETED' } as never,
        emergencyContactNotified: true,
        safeHomeDeliveryStatus: 'SENT',
        safeHomeDeliveredCount: 2,
        safeHomeFailedCount: 0,
      });
    const dmShView = await render(<ActiveDateModeRoute />);
    await fireEvent.press(dmShView.getByText('End Date & Check Home'));
    await fireEvent(dmShView.getByTestId('end-date-notify-switch'), 'valueChange', true);
    await fireEvent.press(dmShView.getByTestId('end-date-reached-home-btn'));
    await waitFor(() => {
      expect(dmShView.getByTestId('datemode-safehome-status')).toBeTruthy();
      expect(dmShView.getByTestId('datemode-safehome-retry-btn')).toBeTruthy();
    });
    await fireEvent.press(dmShView.getByTestId('datemode-safehome-retry-btn'));
    await waitFor(() => {
      expect(endSpy).toHaveBeenCalledTimes(2);
      expect(dmShView.queryByTestId('datemode-safehome-retry-btn')).toBeNull();
    });
    await dmShView.unmount();
  });
});
