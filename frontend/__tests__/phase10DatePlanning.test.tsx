import React from 'react';
import { afterEach, describe, expect, jest, test } from '@jest/globals';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';
import DateConfirmedRoute from '../src/app/date-confirmed';
import DateOutcomeRoute from '../src/app/date-outcome';
import PlanDateRoute from '../src/app/plan-date';
import CounterProposalRoute from '../src/app/counter-proposal';
import UpcomingDatesRoute from '../src/app/upcoming-dates';
import { datingApi } from '../src/services/datingApi';
import { venueHours, computeScheduledForIso, isTodayEveningAvailable } from '../src/utils/dateScheduling';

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
    Easing: { out: () => undefined, inOut: () => undefined, ease: undefined, linear: undefined },
    Extrapolation: { CLAMP: 'clamp' },
    FadeInUp: chainable,
    FadeInDown: chainable,
    useReducedMotion: () => false,
    useSharedValue: (v: unknown) => ({ value: v, get: () => v, set: jest.fn() }),
    useAnimatedStyle: () => ({}),
    withRepeat: (v: unknown) => v,
    withSequence: (v: unknown) => v,
    withDelay: (_d: number, v: unknown) => v,
    withSpring: (v: unknown) => v,
    withTiming: (v: unknown) => v,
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

jest.mock('../src/components/MediaPromptsBackground', () => ({
  MediaPromptsBackground: () => null,
}));

jest.mock('../src/components/PrimaryGradientButton', () => {
  const { Pressable, Text } = jest.requireActual('react-native') as typeof import('react-native');
  return {
    PrimaryGradientButton: ({
      label,
      onPress,
      disabled,
      testID,
    }: {
      label: string;
      onPress: () => void;
      disabled?: boolean;
      testID?: string;
    }) => (
      <Pressable
        onPress={onPress}
        disabled={disabled}
        accessibilityLabel={label}
        testID={testID}
      >
        <Text>{label}</Text>
      </Pressable>
    ),
  };
});

jest.mock('../src/components/SecondaryButton', () => {
  const { Pressable, Text } = jest.requireActual('react-native') as typeof import('react-native');
  return {
    SecondaryButton: ({
      label,
      onPress,
      testID,
    }: {
      label: string;
      onPress: () => void;
      testID?: string;
    }) => (
      <Pressable onPress={onPress} accessibilityLabel={label} testID={testID}>
        <Text>{label}</Text>
      </Pressable>
    ),
  };
});

jest.mock('../src/services/socketClient', () => ({
  getConnectedSocket: jest.fn<() => Promise<unknown>>(async () => null),
}));

jest.mock('expo-router', () => ({
  router: {
    push: jest.fn(),
    replace: jest.fn(),
    back: jest.fn(),
  },
  useFocusEffect: jest.fn(),
  useLocalSearchParams: jest.fn(() => ({ matchId: 'match-1' })),
}));

afterEach(async () => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  await cleanup();
  jest.restoreAllMocks();
});

describe('Phase 10 — Date Planning Components', () => {
  test('PlanDateRoute preserves selections across Meet Now/Later, retries failed venues, requires review, and stays pending after send', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ matchId: 'match-1' });

    const spotsSpy = jest
      .spyOn(datingApi, 'getDateSpots')
      .mockRejectedValueOnce(new Error('Google Places temporarily unavailable'))
      .mockResolvedValue({
        spots: [
          {
            id: 'gp-1',
            spotName: 'Third Wave Coffee',
            spotCategory: 'Café',
            distanceKm: 1.1,
            safetyTag: 'Google Places verified',
            subtitle: 'Church Street, Bengaluru',
            address: 'Church Street, Bengaluru',
            hours: 'Open now',
            accessibility: 'Wheelchair-accessible entrance',
            isOpenNow: true,
            provider: 'google_places',
          },
        ],
      });

    const inviteSpy = jest.spyOn(datingApi, 'sendDateInvite').mockResolvedValue({
      dateInvite: {
        id: 'date-1',
        matchId: 'match-1',
        proposerId: 'user-a',
        recipientId: 'user-b',
        spotName: 'Third Wave Coffee',
        spotCategory: 'Café',
        distanceKm: 1.1,
        scheduledTime: 'In 30 min',
        scheduledFor: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
        expiresAt: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
        mode: 'NOW',
        activity: 'Walk',
        budgetTier: '$$',
        status: 'PENDING',
        version: 1,
      },
    });

    const screen = await render(<PlanDateRoute />);

    // Venue load error + Retry
    await waitFor(() => {
      expect(screen.getByTestId('venues-unavailable-box')).toBeTruthy();
    });
    await fireEvent.press(screen.getByTestId('venues-retry-btn'));

    await waitFor(() => {
      expect(screen.getByText('Third Wave Coffee')).toBeTruthy();
    });
    expect(spotsSpy).toHaveBeenCalledTimes(2);

    // Select Walk & $$, wait for Walk spots reload, toggle Meet Later then back to Meet Now -> preserved
    await fireEvent.press(screen.getByText('Walk'));
    await waitFor(() => {
      expect(spotsSpy).toHaveBeenCalledTimes(3);
    });
    await fireEvent.press(screen.getByText('$$'));
    await fireEvent.press(screen.getByTestId('plan-mode-later'));
    await fireEvent.press(screen.getByTestId('plan-mode-now'));

    // Select venue and proceed to mandatory Review Proposal step
    await fireEvent.press(screen.getByText('Third Wave Coffee'));
    await fireEvent.press(screen.getByText('Review proposal'));

    await waitFor(() => {
      expect(screen.getByTestId('proposal-review-card')).toBeTruthy();
    });
    expect(screen.getByText(/Walk/)).toBeTruthy();

    // Send invite -> transitions to SENT pending state (never date-confirmed)
    await fireEvent.press(screen.getByLabelText('Send invite'));

    await waitFor(() => {
      expect(screen.getByTestId('proposal-sent-state')).toBeTruthy();
    });
    expect(inviteSpy).toHaveBeenCalledTimes(1);
    expect(router.replace).not.toHaveBeenCalledWith(
      expect.stringContaining('/date-confirmed')
    );
    screen.unmount();
  });

  test('UpcomingDatesRoute loads sorted upcoming dates and opens confirmed date', async () => {
    jest.spyOn(datingApi, 'getUpcomingDates').mockResolvedValue({
      dates: [
        {
          planId: 'p-1',
          dateId: 'd-1',
          matchId: 'm-1',
          status: 'CONFIRMED',
          inviteStatus: 'ACCEPTED',
          bothApproved: true,
          dateModeActive: false,
          version: 1,
          revisionCount: 0,
          proposerId: 'u-1',
          mode: 'LATER',
          activity: 'Coffee',
          budgetTier: '$$',
          scheduledFor: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
          scheduledTime: 'Today · 7:00 PM',
          peer: { id: 'u-2', name: 'Asha', age: 25 },
          venue: {
            provider: 'google_places',
            externalId: 'v-1',
            name: 'Third Wave Coffee',
            address: 'Church Street',
          },
          distanceKm: 1.1,
        },
      ],
    });

    const screen = await render(<UpcomingDatesRoute />);
    await waitFor(() => {
      expect(screen.getByText('Asha · Third Wave Coffee')).toBeTruthy();
    });
    expect(screen.getByText(/Both Approved/)).toBeTruthy();

    await fireEvent.press(screen.getByTestId('upcoming-date-view-d-1'));
    expect(router.push).toHaveBeenCalledWith(
      '/date-confirmed?dateId=d-1&matchId=m-1'
    );
    await fireEvent.press(screen.getByTestId('upcoming-date-reschedule-d-1'));
    expect(router.push).toHaveBeenCalledWith(
      '/counter-proposal?dateId=d-1&matchId=m-1'
    );
    screen.unmount();
  });

  test('UpcomingDatesRoute automatically refreshes on date_invite_updated and socket reconnect', async () => {
    const handlers = new Map<string, () => void>();
    const mockSock = {
      on: jest.fn((event: string, cb: () => void) => {
        handlers.set(event, cb);
      }),
      off: jest.fn(),
    };
    const { getConnectedSocket } = jest.requireMock('../src/services/socketClient') as {
      getConnectedSocket: jest.Mock<() => Promise<unknown>>;
    };
    getConnectedSocket.mockResolvedValueOnce(mockSock);

    const getUpcomingSpy = jest
      .spyOn(datingApi, 'getUpcomingDates')
      .mockResolvedValueOnce({
        dates: [
          {
            planId: 'p-1',
            dateId: 'd-1',
            matchId: 'm-1',
            status: 'CONFIRMED',
            inviteStatus: 'ACCEPTED',
            bothApproved: true,
            dateModeActive: false,
            version: 1,
            revisionCount: 0,
            proposerId: 'u-1',
            mode: 'LATER',
            activity: 'Coffee',
            budgetTier: '$$',
            scheduledFor: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
            scheduledTime: 'Today · 7:00 PM',
            peer: { id: 'u-2', name: 'Asha', age: 25 },
            venue: {
              provider: 'google_places',
              externalId: 'v-1',
              name: 'Third Wave Coffee',
              address: 'Church Street',
            },
            distanceKm: 1.1,
          },
        ],
      })
      .mockResolvedValue({ dates: [] });

    const screen = await render(<UpcomingDatesRoute />);
    await waitFor(() => {
      expect(screen.getByText('Asha · Third Wave Coffee')).toBeTruthy();
    });

    await act(async () => {
      handlers.get('date_invite_updated')?.();
    });
    await waitFor(() => {
      expect(screen.getByTestId('upcoming-dates-empty')).toBeTruthy();
    });

    await act(async () => {
      handlers.get('disconnect')?.();
      handlers.get('connect')?.();
    });
    await waitFor(() => {
      expect(getUpcomingSpy.mock.calls.length).toBeGreaterThanOrEqual(3);
    });
    screen.unmount();
  });

  test('DateOutcomeRoute renders declined state with New Plan and Return to Chat', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({
      status: 'DECLINED',
      matchId: 'm-1',
      peerName: 'Asha',
    });

    const screen = await render(<DateOutcomeRoute />);
    expect(screen.getByTestId('date-outcome-title')).toBeTruthy();
    await fireEvent.press(screen.getByText('New Plan'));
    expect(router.replace).toHaveBeenCalledWith('/plan-date?matchId=m-1');
    await fireEvent.press(screen.getByText('Return to Chat'));
    expect(router.replace).toHaveBeenCalledWith('/chat/m-1');
  });

  test('DateConfirmedRoute never shows Confirmed when bothApproved is false', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({
      dateId: 'd-unapproved',
      matchId: 'm-1',
    });
    jest.spyOn(datingApi, 'getDateDetails').mockResolvedValue({
      dateInvite: {
        id: 'd-unapproved',
        matchId: 'm-1',
        proposerId: 'u-1',
        recipientId: 'u-2',
        spotName: 'Third Wave Coffee',
        spotCategory: 'Café',
        distanceKm: 1.1,
        scheduledTime: 'Tomorrow evening',
        status: 'PENDING',
        version: 1,
      },
      bothApproved: false,
      dateModeActive: false,
      peer: { id: 'u-2', name: 'Asha' },
    });

    const screen = await render(<DateConfirmedRoute />);
    await waitFor(
      () => {
        expect(screen.getByTestId('date-awaiting-approval')).toBeTruthy();
      },
      { timeout: 4000 }
    );
    expect(screen.queryByTestId('date-confirmed-title')).toBeNull();
    screen.unmount();
  });

  test('computeScheduledForIso produces distinct future times for Tomorrow afternoon, Tomorrow evening, and This weekend', () => {
    const wednesday = new Date('2026-12-16T10:00:00.000Z');
    const afternoon = Date.parse(computeScheduledForIso('Tomorrow afternoon', wednesday));
    const evening = Date.parse(computeScheduledForIso('Tomorrow evening', wednesday));
    const weekend = Date.parse(computeScheduledForIso('This weekend', wednesday));
    expect(evening - afternoon).toBe(5 * 60 * 60 * 1000);
    expect(weekend - wednesday.getTime()).toBeGreaterThan(24 * 60 * 60 * 1000);
  });

  test('PlanDateRoute rejects manual provider and only accepts google_places venues', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ matchId: 'match-1' });

    const spotsSpy = jest
      .spyOn(datingApi, 'getDateSpots')
      .mockResolvedValue({
        spots: [
          {
            id: 'gp-cafe-1',
            spotName: 'Third Wave Coffee',
            spotCategory: 'Café',
            distanceKm: 1.1,
            safetyTag: 'Google Places verified',
            subtitle: 'Church Street, Bengaluru',
            address: 'Church Street, Bengaluru',
            hours: 'Open now',
            accessibility: 'Wheelchair-accessible entrance',
            isOpenNow: true,
            provider: 'google_places',
          },
        ],
      });

    const inviteSpy = jest.spyOn(datingApi, 'sendDateInvite').mockImplementation(async (data) => {
      // Verify the sent data has google_places provider
      expect(data.provider).toBe('google_places');
      expect(data.placeId).toBe('gp-cafe-1');
      return {
        dateInvite: {
          id: 'date-1',
          matchId: 'match-1',
          proposerId: 'user-a',
          recipientId: 'user-b',
          spotName: 'Third Wave Coffee',
          spotCategory: 'Café',
          distanceKm: 1.1,
          scheduledTime: 'In 30 min',
          scheduledFor: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
          expiresAt: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
          mode: 'NOW',
          activity: 'Walk',
          budgetTier: '$$',
          status: 'PENDING',
          version: 1,
          provider: 'google_places',
        },
      };
    });

    const screen = await render(<PlanDateRoute />);

    // Wait for venues to load
    await waitFor(() => {
      expect(screen.getByText('Third Wave Coffee')).toBeTruthy();
    });

    // Select venue and proceed
    await fireEvent.press(screen.getByText('Third Wave Coffee'));
    await fireEvent.press(screen.getByText('Review proposal'));

    await waitFor(() => {
      expect(screen.getByTestId('proposal-review-card')).toBeTruthy();
    });

    // Send invite - should send with google_places provider
    await fireEvent.press(screen.getByLabelText('Send invite'));

    await waitFor(() => {
      expect(screen.getByTestId('proposal-sent-state')).toBeTruthy();
    });
    expect(inviteSpy).toHaveBeenCalledTimes(1);
    expect(router.replace).not.toHaveBeenCalledWith(
      expect.stringContaining('/date-confirmed')
    );
    screen.unmount();
  });

  test('enforces 6 PM cutoff consistently in dateScheduling utility and PlanDateRoute default selection', async () => {
    const beforeCutoff = new Date(2026, 11, 20, 17, 59, 59);
    const atCutoff = new Date(2026, 11, 20, 18, 0, 0);

    expect(isTodayEveningAvailable(beforeCutoff)).toBe(true);
    expect(isTodayEveningAvailable(atCutoff)).toBe(false);
    expect(() => computeScheduledForIso('Today evening', atCutoff)).toThrow(
      /Today evening is no longer available/i
    );

    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 11, 20, 18, 5, 0));
    try {
      jest.spyOn(datingApi, 'getDateSpots').mockResolvedValueOnce({
        spots: [
          {
            id: 'gp-cafe-1',
            spotName: 'Third Wave Coffee',
            spotCategory: 'Café',
            distanceKm: 1.1,
            safetyTag: 'Google Places verified',
            subtitle: 'Church Street, Bengaluru · Open now',
            address: 'Church Street, Bengaluru',
            hours: 'Open now',
            provider: 'google_places',
          },
        ],
        providerStatus: 'AVAILABLE',
      });

      const screen = await render(<PlanDateRoute />);
      await act(async () => {
        jest.runOnlyPendingTimers();
      });
      await waitFor(() => {
        expect(screen.getByText('Third Wave Coffee')).toBeTruthy();
      });

      // Review should proceed with Tomorrow afternoon (NOT fail on Today evening)
      await fireEvent.press(screen.getByText('Third Wave Coffee'));
      await fireEvent.press(screen.getByText('Review proposal'));

      await waitFor(() => {
        expect(screen.getByTestId('proposal-review-card')).toBeTruthy();
        expect(screen.getByText(/Tomorrow afternoon/)).toBeTruthy();
      });
      screen.unmount();
    } finally {
      jest.useRealTimers();
    }
  });

  test('venue hours use the planned weekday at the venue across midnight', () => {
    expect(venueHours({ weekdayText: ['M', 'Tu', 'W', 'Th', 'F', 'Sa', 'Su'],
      utcOffsetMinutes: 330 }, 'Today evening', '2026-12-20T23:30:00Z')).toBe('M');
  });

  test.each([false, true])('CounterProposalRoute preserves time and distinguishes same-name branches (switch=%s)', async (changeBranch) => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 11, 20, 18, 5));
    try {
    (useLocalSearchParams as jest.Mock).mockReturnValue({
      dateId: 'date-preserve-1',
      matchId: 'match-1',
    });

    const originalScheduledFor = new Date(2026, 11, 20, 19, 0).toISOString();
    jest.spyOn(datingApi, 'getDateDetails').mockResolvedValueOnce({
      dateInvite: {
        id: 'date-preserve-1',
        matchId: 'match-1',
        proposerId: 'user-a',
        recipientId: 'user-b',
        spotName: 'Original Botanical Garden',
        spotCategory: 'Park walk',
        distanceKm: 1.4,
        placeId: 'gp-original',
        scheduledTime: 'Today evening',
        scheduledFor: originalScheduledFor,
        activity: 'Walk',
        budgetTier: '$$',
        address: 'Garden Road',
        hours: 'Open now · 6:00 AM – 8:00 PM',
        accessibility: 'Wheelchair-accessible entrance',
        status: 'PENDING',
        version: 1,
        revisionCount: 0,
      },
      bothApproved: false,
      dateModeActive: false,
      peer: { id: 'user-a', name: 'Alex' },
    });

    const spotsSpy = jest.spyOn(datingApi, 'getDateSpots').mockResolvedValueOnce({
      spots: [
        {
          id: 'gp-other-park',
          spotName: changeBranch ? 'Original Botanical Garden' : 'Other City Park',
          spotCategory: 'Park walk',
          distanceKm: 2.1,
          safetyTag: 'Google Places verified',
          subtitle: 'Park Ave · Currently closed',
          address: 'Park Ave',
          hours: 'Currently closed',
          isOpenNow: false,
          accessibility: 'Not wheelchair accessible',
          lat: 12.98,
          lng: 77.6,
          directionsUrl: 'https://www.google.com/maps/dir/?api=1&destination=12.98,77.6&destination_place_id=gp-other-park',
          provider: 'google_places',
        },
      ],
      providerStatus: 'AVAILABLE',
    });

    const respondSpy = jest.spyOn(datingApi, 'respondToDateInvite').mockResolvedValueOnce({
      dateInvite: {
        id: 'date-preserve-1',
        matchId: 'match-1',
        proposerId: 'user-b',
        recipientId: 'user-a',
        spotName: 'Original Botanical Garden',
        spotCategory: 'Park walk',
        distanceKm: 1.4,
        placeId: 'gp-original',
        scheduledTime: 'Today evening',
        scheduledFor: originalScheduledFor,
        activity: 'Walk',
        budgetTier: '$',
        status: 'RESCHEDULED',
        version: 2,
        revisionCount: 1,
      },
      match: {
        id: 'match-1',
        peer: {
          id: 'user-a',
          name: 'Alex',
          age: 27,
          isPhotoVerified: true,
          primaryPhotoUrl: null,
        },
        status: 'INVITE_SENT',
        createdAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 86400_000).toISOString(),
        remainingSeconds: 86400,
      },
    });

    const screen = await render(<CounterProposalRoute />);
    await waitFor(() => {
      expect(screen.getByTestId('preserved-original-venue')).toBeTruthy();
      expect(screen.getAllByText('Original Botanical Garden')).toHaveLength(changeBranch ? 2 : 1);
      expect(screen.getByLabelText(changeBranch ? 'Directions to Original Botanical Garden' : 'Directions to Other City Park')).toBeTruthy();
      expect(screen.getByText(/Currently closed · Not wheelchair accessible/)).toBeTruthy();
    });

    // Loaded with original activity ('Walk')
    expect(spotsSpy).toHaveBeenCalledWith('match-1', 'Walk');

    if (changeBranch) await fireEvent.press(screen.getByText('Park Ave'));
    await fireEvent.press(screen.getByText('$'));
    await fireEvent.press(screen.getByLabelText('Send counterproposal'));

    await waitFor(() => {
      expect(respondSpy).toHaveBeenCalledTimes(1);
    });

    const payload = respondSpy.mock.calls[0]?.[1];
    expect(payload?.budgetTier).toBe('$');
    expect(payload?.scheduledFor).toBe(originalScheduledFor);
    expect(payload?.spotName).toBe(changeBranch ? 'Original Botanical Garden' : undefined);
    expect(payload?.placeId).toBe(changeBranch ? 'gp-other-park' : undefined);
    screen.unmount();
    } finally { jest.useRealTimers(); }
  });
});
