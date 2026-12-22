import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { AppState, Platform } from 'react-native';

type NotificationHandlerFn = (notification: {
  request: { identifier: string; content: { data?: Record<string, unknown> } };
}) => Promise<{
  shouldShowBanner: boolean;
  shouldShowList: boolean;
  shouldPlaySound: boolean;
  shouldSetBadge: boolean;
}>;

type ReceivedListenerFn = (notification: {
  request: { identifier: string; content: { data?: Record<string, unknown> } };
}) => void;

let mockRegisteredHandler: NotificationHandlerFn | null = null;
let mockReceivedListener: ReceivedListenerFn | null = null;
let mockPermissionsGranted = true;
let mockShouldRejectSchedule = false;
let mockSeq = 0;

const mockScheduleSpy = jest.fn(
  async (req: { content: { title: string; body: string; data?: Record<string, unknown> } }) => {
    if (mockShouldRejectSchedule) {
      throw new Error('Schedule failed');
    }
    mockSeq += 1;
    const id = `local-${mockSeq}`;
    if (mockRegisteredHandler) {
      return {
        id,
        decision: await mockRegisteredHandler({
          request: { identifier: id, content: { data: req.content.data } },
        }),
      };
    }
    return { id };
  }
);

jest.mock('expo-modules-core', () => ({
  requireOptionalNativeModule: jest.fn(() => ({})),
}));

jest.mock('expo-notifications', () => ({
  AndroidImportance: { MAX: 5 },
  setNotificationHandler: jest.fn((cfg: { handleNotification: NotificationHandlerFn }) => {
    mockRegisteredHandler = cfg.handleNotification;
  }),
  addNotificationReceivedListener: jest.fn((cb: ReceivedListenerFn) => {
    mockReceivedListener = cb;
    return { remove: jest.fn() };
  }),
  setNotificationChannelAsync: jest.fn(async () => undefined),
  getPermissionsAsync: jest.fn(async () => ({ granted: mockPermissionsGranted })),
  scheduleNotificationAsync: (req: {
    content: { title: string; body: string; data?: Record<string, unknown> };
  }) => mockScheduleSpy(req),
}));

import {
  LOCAL_DELIVERY_WAIT_TIMEOUT_MS,
  clearNotifiedMessageIdsForTests,
  initPhoneNotifications,
  setActiveChatMatchId,
  shouldDisplayLocalNotification,
  showPhoneNotification,
} from '../src/services/localNotifications';

describe('Notification Delivery Lifecycle & Deduplication', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    clearNotifiedMessageIdsForTests();
    mockRegisteredHandler = null;
    mockReceivedListener = null;
    mockPermissionsGranted = true;
    mockShouldRejectSchedule = false;
    setActiveChatMatchId(null);
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    Object.defineProperty(AppState, 'currentState', { value: 'background', configurable: true });
  });

  test('local-first message displays once and suppresses subsequent remote duplicate', async () => {
    await showPhoneNotification({
      title: 'Alice',
      body: 'Hey there!',
      data: { matchId: 'match-1', messageId: 'msg-100' },
    });

    expect(mockScheduleSpy).toHaveBeenCalledTimes(1);
    const firstResult = (await mockScheduleSpy.mock.results[0]!.value) as {
      id: string;
      decision?: Awaited<ReturnType<NotificationHandlerFn>>;
    };
    expect(firstResult.decision).toEqual({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
    });

    // Subsequent remote push for the same messageId is suppressed
    const remoteDecision = await mockRegisteredHandler!({
      request: {
        identifier: 'remote-1',
        content: { data: { matchId: 'match-1', messageId: 'msg-100' } },
      },
    });
    expect(remoteDecision.shouldShowBanner).toBe(false);
    expect(remoteDecision.shouldShowList).toBe(false);
  });

  test('remote-first message displays once even if received listener fires before handler, and suppresses subsequent local notification', async () => {
    await initPhoneNotifications();
    expect(mockRegisteredHandler).not.toBeNull();
    expect(mockReceivedListener).not.toBeNull();

    const remoteReq = {
      request: {
        identifier: 'remote-2',
        content: { data: { matchId: 'match-2', messageId: 'msg-200' } },
      },
    };
    // Listener fires before handleNotification
    mockReceivedListener!(remoteReq);
    const remoteDecision = await mockRegisteredHandler!(remoteReq);
    expect(remoteDecision.shouldShowBanner).toBe(true);

    // Subsequent local socket notification is suppressed without scheduling
    await showPhoneNotification({
      title: 'Bob',
      body: 'Hi!',
      data: { matchId: 'match-2', messageId: 'msg-200' },
    });
    expect(mockScheduleSpy).not.toHaveBeenCalled();
  });

  test('match notifications display exactly once regardless of local-first or remote-first order', async () => {
    // Local-first match
    await showPhoneNotification({
      title: "It's a Match!",
      body: 'You matched!',
      data: {
        matchId: 'match-3',
        notificationId: 'match:match-3',
        notificationType: 'MATCH_CREATED',
      },
    });
    expect(mockScheduleSpy).toHaveBeenCalledTimes(1);
    const localResult = (await mockScheduleSpy.mock.results[0]!.value) as {
      id: string;
      decision?: Awaited<ReturnType<NotificationHandlerFn>>;
    };
    expect(localResult.decision?.shouldShowBanner).toBe(true);

    const dupRemote = await mockRegisteredHandler!({
      request: {
        identifier: 'remote-match-3',
        content: {
          data: {
            matchId: 'match-3',
            notificationId: 'match:match-3',
            notificationType: 'MATCH_CREATED',
          },
        },
      },
    });
    expect(dupRemote.shouldShowBanner).toBe(false);

    // Remote-first match
    clearNotifiedMessageIdsForTests();
    await initPhoneNotifications();
    const remoteMatchDecision = await mockRegisteredHandler!({
      request: {
        identifier: 'remote-match-4',
        content: {
          data: {
            matchId: 'match-4',
            notificationId: 'match:match-4',
            notificationType: 'MATCH_CREATED',
          },
        },
      },
    });
    expect(remoteMatchDecision.shouldShowBanner).toBe(true);

    await showPhoneNotification({
      title: "It's a Match!",
      body: 'You matched!',
      data: {
        matchId: 'match-4',
        notificationId: 'match:match-4',
        notificationType: 'MATCH_CREATED',
      },
    });
    expect(mockScheduleSpy).toHaveBeenCalledTimes(1);
  });

  test('scheduling failure and permission denial do not mark notification delivered', async () => {
    mockShouldRejectSchedule = true;
    await showPhoneNotification({
      title: 'Alice',
      body: 'Retryable',
      data: { matchId: 'match-5', messageId: 'msg-500' },
    });
    expect(mockScheduleSpy).toHaveBeenCalledTimes(1);

    // Permission denied also does not poison dedupe key
    mockShouldRejectSchedule = false;
    mockPermissionsGranted = false;
    await showPhoneNotification({
      title: 'Alice',
      body: 'Retryable',
      data: { matchId: 'match-5', messageId: 'msg-500' },
    });
    expect(mockScheduleSpy).toHaveBeenCalledTimes(1);

    // Subsequent remote push can still display
    await initPhoneNotifications();
    const decision = await mockRegisteredHandler!({
      request: {
        identifier: 'remote-500',
        content: { data: { matchId: 'match-5', messageId: 'msg-500' } },
      },
    });
    expect(decision.shouldShowBanner).toBe(true);
  });

  test('enforces muted matches, disabled categories, quiet hours, and fail-closed null settings', () => {
    expect(shouldDisplayLocalNotification(null, 'messages', { matchId: 'm1' })).toBe(false);
    expect(shouldDisplayLocalNotification({ messages: false }, 'messages')).toBe(false);
    expect(shouldDisplayLocalNotification({ matches: false }, 'matches')).toBe(false);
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
        { now: new Date('2026-12-22T23:15:00.000Z') }
      )
    ).toBe(false);
  });

  test('suppresses remote push arriving while local notification scheduling is in flight (message & match)', async () => {
    await initPhoneNotifications();
    let releaseSchedule!: () => void;
    const scheduleGate = new Promise<void>((resolve) => {
      releaseSchedule = resolve;
    });

    mockScheduleSpy.mockImplementationOnce(async (req) => {
      await scheduleGate;
      mockSeq += 1;
      const id = `local-${mockSeq}`;
      return {
        id,
        decision: await mockRegisteredHandler!({
          request: { identifier: id, content: { data: req.content.data } },
        }),
      };
    });

    const localPromise = showPhoneNotification({
      title: 'Alice',
      body: 'In-flight message',
      data: { matchId: 'match-c1', messageId: 'msg-c1' },
    });

    // Yield microtasks so showPhoneNotification reaches scheduleNotificationAsync
    await Promise.resolve();
    await Promise.resolve();

    // Remote push arrives while local scheduling is still pending
    mockReceivedListener!({
      request: {
        identifier: 'remote-c1',
        content: { data: { matchId: 'match-c1', messageId: 'msg-c1' } },
      },
    });
    const remotePromise = mockRegisteredHandler!({
      request: {
        identifier: 'remote-c1',
        content: { data: { matchId: 'match-c1', messageId: 'msg-c1' } },
      },
    });

    releaseSchedule();
    const [, remoteDecision] = await Promise.all([localPromise, remotePromise]);
    expect(remoteDecision.shouldShowBanner).toBe(false);
    expect(remoteDecision.shouldShowList).toBe(false);
    expect(mockScheduleSpy).toHaveBeenCalledTimes(1);
    const localResult = (await mockScheduleSpy.mock.results[0]!.value) as {
      id: string;
      decision?: Awaited<ReturnType<NotificationHandlerFn>>;
    };
    expect(localResult.decision?.shouldShowBanner).toBe(true);
  });

  test('displays pending remote notification as fallback when overlapping local scheduling fails (message & match)', async () => {
    for (const payload of [
      {
        title: 'Alice',
        body: 'Message fallback',
        data: { matchId: 'match-fb-1', messageId: 'msg-fb-1' },
        remoteId: 'remote-fb-msg',
      },
      {
        title: "It's a Match!",
        body: 'Match fallback',
        data: {
          matchId: 'match-fb-2',
          notificationId: 'match:match-fb-2',
          notificationType: 'MATCH_CREATED',
        },
        remoteId: 'remote-fb-match',
      },
    ]) {
      clearNotifiedMessageIdsForTests();
      await initPhoneNotifications();

      let failSchedule!: (err: Error) => void;
      const scheduleGate = new Promise<never>((_resolve, reject) => {
        failSchedule = reject;
      });
      mockScheduleSpy.mockImplementationOnce(async () => scheduleGate);

      const localPromise = showPhoneNotification({
        title: payload.title,
        body: payload.body,
        data: payload.data,
      });

      await Promise.resolve();
      await Promise.resolve();

      mockReceivedListener!({
        request: { identifier: payload.remoteId, content: { data: payload.data } },
      });
      const remotePromise = mockRegisteredHandler!({
        request: { identifier: payload.remoteId, content: { data: payload.data } },
      });

      failSchedule(new Error('Native schedule failed'));
      const [, remoteDecision] = await Promise.all([localPromise, remotePromise]);
      expect(remoteDecision.shouldShowBanner).toBe(true);
      expect(remoteDecision.shouldShowList).toBe(true);

      // Subsequent duplicate remote push is still suppressed
      const dupDecision = await mockRegisteredHandler!({
        request: { identifier: `${payload.remoteId}-dup`, content: { data: payload.data } },
      });
      expect(dupDecision.shouldShowBanner).toBe(false);
    }
  });

  test('bounds remote handler wait below 3s and suppresses late local completion (message & match)', async () => {
    expect(LOCAL_DELIVERY_WAIT_TIMEOUT_MS).toBeLessThan(3000);
    jest.useFakeTimers();
    try {
      for (const payload of [
        {
          title: 'Alice',
          body: 'Slow local message',
          data: { matchId: 'match-to-1', messageId: 'msg-to-1' },
          remoteId: 'remote-to-msg',
        },
        {
          title: "It's a Match!",
          body: 'Slow local match',
          data: {
            matchId: 'match-to-2',
            notificationId: 'match:match-to-2',
            notificationType: 'MATCH_CREATED',
          },
          remoteId: 'remote-to-match',
        },
      ]) {
        clearNotifiedMessageIdsForTests();
        mockScheduleSpy.mockClear();
        await initPhoneNotifications();

        let releaseSlowSchedule!: () => void;
        const slowGate = new Promise<void>((resolve) => {
          releaseSlowSchedule = resolve;
        });

        mockScheduleSpy.mockImplementationOnce(async (req) => {
          await slowGate;
          mockSeq += 1;
          const id = `local-${mockSeq}`;
          return {
            id,
            decision: await mockRegisteredHandler!({
              request: { identifier: id, content: { data: req.content.data } },
            }),
          };
        });

        const localPromise = showPhoneNotification({
          title: payload.title,
          body: payload.body,
          data: payload.data,
        });

        await Promise.resolve();
        await Promise.resolve();

        mockReceivedListener!({
          request: { identifier: payload.remoteId, content: { data: payload.data } },
        });
        const remotePromise = mockRegisteredHandler!({
          request: { identifier: payload.remoteId, content: { data: payload.data } },
        });

        // Bounded timeout resolves remote handler before Expo's 3s deadline
        await jest.advanceTimersByTimeAsync(LOCAL_DELIVERY_WAIT_TIMEOUT_MS);
        const remoteDecision = await remotePromise;
        expect(remoteDecision.shouldShowBanner).toBe(true);
        expect(remoteDecision.shouldShowList).toBe(true);

        // Late local completion is suppressed so only one notification is displayed
        releaseSlowSchedule();
        await localPromise;
        const lateLocalResult = (await mockScheduleSpy.mock.results[0]!.value) as {
          id: string;
          decision?: Awaited<ReturnType<NotificationHandlerFn>>;
        };
        expect(lateLocalResult.decision?.shouldShowBanner).toBe(false);
        expect(lateLocalResult.decision?.shouldShowList).toBe(false);
      }
    } finally {
      jest.useRealTimers();
    }
  });

  test('allows first display callback when scheduleNotificationAsync resolves before handleNotification, and suppresses subsequent duplicates (message & match)', async () => {
    for (const payload of [
      {
        title: 'Alice',
        body: 'Async display message',
        data: { matchId: 'match-post-1', messageId: 'msg-post-1' },
        localId: 'local-post-msg',
        remoteId: 'remote-post-msg',
      },
      {
        title: "It's a Match!",
        body: 'Async display match',
        data: {
          matchId: 'match-post-2',
          notificationId: 'match:match-post-2',
          notificationType: 'MATCH_CREATED',
        },
        localId: 'local-post-match',
        remoteId: 'remote-post-match',
      },
    ]) {
      clearNotifiedMessageIdsForTests();
      mockScheduleSpy.mockClear();
      await initPhoneNotifications();

      let scheduledData: Record<string, unknown> | undefined;
      mockScheduleSpy.mockImplementationOnce(async (req) => {
        scheduledData = req.content.data;
        return { id: payload.localId };
      });

      // Scheduling completes BEFORE Expo invokes handleNotification
      await showPhoneNotification({
        title: payload.title,
        body: payload.body,
        data: payload.data,
      });
      expect(mockScheduleSpy).toHaveBeenCalledTimes(1);
      expect(scheduledData?.__localScheduled).toBe(true);

      // First legitimate display callback must be allowed
      const firstDisplay = await mockRegisteredHandler!({
        request: { identifier: payload.localId, content: { data: scheduledData } },
      });
      expect(firstDisplay.shouldShowBanner).toBe(true);
      expect(firstDisplay.shouldShowList).toBe(true);

      // Subsequent local or remote duplicates must be suppressed
      const secondLocalDisplay = await mockRegisteredHandler!({
        request: { identifier: `${payload.localId}-2`, content: { data: scheduledData } },
      });
      expect(secondLocalDisplay.shouldShowBanner).toBe(false);

      const remoteDup = await mockRegisteredHandler!({
        request: { identifier: payload.remoteId, content: { data: payload.data } },
      });
      expect(remoteDup.shouldShowBanner).toBe(false);
    }
  });

  test('suppresses remote fallback on timeout when local notification was already approved for display (message & match)', async () => {
    jest.useFakeTimers();
    try {
      for (const payload of [
        {
          title: 'Alice',
          body: 'Displayed before delayed resolve (message)',
          data: { matchId: 'match-delay-1', messageId: 'msg-delay-1' },
          remoteId: 'remote-delay-msg',
        },
        {
          title: "It's a Match!",
          body: 'Displayed before delayed resolve (match)',
          data: {
            matchId: 'match-delay-2',
            notificationId: 'match:match-delay-2',
            notificationType: 'MATCH_CREATED',
          },
          remoteId: 'remote-delay-match',
        },
      ]) {
        clearNotifiedMessageIdsForTests();
        mockScheduleSpy.mockClear();
        await initPhoneNotifications();

        let finishScheduleResolve!: () => void;
        const postDisplayDelay = new Promise<void>((resolve) => {
          finishScheduleResolve = resolve;
        });

        mockScheduleSpy.mockImplementationOnce(async (req) => {
          mockSeq += 1;
          const id = `local-${mockSeq}`;
          // Display callback succeeds immediately, but scheduleNotificationAsync takes >1.5s to resolve
          const decision = await mockRegisteredHandler!({
            request: { identifier: id, content: { data: req.content.data } },
          });
          await postDisplayDelay;
          return { id, decision };
        });

        const localPromise = showPhoneNotification({
          title: payload.title,
          body: payload.body,
          data: payload.data,
        });

        await Promise.resolve();
        await Promise.resolve();

        // Overlapping remote push arrives while scheduleNotificationAsync has not yet resolved
        mockReceivedListener!({
          request: { identifier: payload.remoteId, content: { data: payload.data } },
        });
        const remotePromise = mockRegisteredHandler!({
          request: { identifier: payload.remoteId, content: { data: payload.data } },
        });

        await jest.advanceTimersByTimeAsync(LOCAL_DELIVERY_WAIT_TIMEOUT_MS);
        const remoteDecision = await remotePromise;
        // Remote fallback MUST be suppressed because local display was already approved
        expect(remoteDecision.shouldShowBanner).toBe(false);
        expect(remoteDecision.shouldShowList).toBe(false);

        finishScheduleResolve();
        await localPromise;
        const localResult = (await mockScheduleSpy.mock.results[0]!.value) as {
          id: string;
          decision?: Awaited<ReturnType<NotificationHandlerFn>>;
        };
        expect(localResult.decision?.shouldShowBanner).toBe(true);
      }
    } finally {
      jest.useRealTimers();
    }
  });

  test('simultaneous local showPhoneNotification calls schedule only once and release pending key on failure', async () => {
    await initPhoneNotifications();
    const matchData = {
      matchId: 'match-c2',
      notificationId: 'match:match-c2',
      notificationType: 'MATCH_CREATED',
    };

    // Simultaneous local calls for the same match
    await Promise.all([
      showPhoneNotification({ title: "It's a Match!", body: 'First', data: matchData }),
      showPhoneNotification({ title: "It's a Match!", body: 'Second', data: matchData }),
    ]);
    expect(mockScheduleSpy).toHaveBeenCalledTimes(1);

    // Concurrent failure releases pending key so subsequent retry/remote succeeds
    clearNotifiedMessageIdsForTests();
    await initPhoneNotifications();
    mockShouldRejectSchedule = true;
    await Promise.all([
      showPhoneNotification({
        title: 'Bob',
        body: 'Fails',
        data: { matchId: 'match-c3', messageId: 'msg-c3' },
      }),
      showPhoneNotification({
        title: 'Bob',
        body: 'Fails',
        data: { matchId: 'match-c3', messageId: 'msg-c3' },
      }),
    ]);
    expect(mockScheduleSpy).toHaveBeenCalledTimes(2);

    mockShouldRejectSchedule = false;
    await showPhoneNotification({
      title: 'Bob',
      body: 'Retry succeeds',
      data: { matchId: 'match-c3', messageId: 'msg-c3' },
    });
    expect(mockScheduleSpy).toHaveBeenCalledTimes(3);
  });
});
