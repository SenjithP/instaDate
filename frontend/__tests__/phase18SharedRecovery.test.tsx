import React from 'react';
import { Linking } from 'react-native';
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { EmptyState } from '../src/components/recovery/EmptyState';
import { ErrorState, sanitizeRecoveryErrorMessage } from '../src/components/recovery/ErrorState';
import { LoadingState } from '../src/components/recovery/LoadingState';
import { PermissionDeniedState } from '../src/components/recovery/PermissionDeniedState';
import { SuccessState } from '../src/components/recovery/SuccessState';
import BlockedUsersRoute from '../src/app/blocked-users';
import ChatOptionsRoute from '../src/app/chat-options';
import DateFeedbackRoute from '../src/app/date-feedback';
import NotificationSettingsRoute from '../src/app/notification-settings';
import PrivacySettingsRoute from '../src/app/privacy-settings';
import SupportTicketsRoute from '../src/app/support-tickets';
import { DateFeedbackModal } from '../src/components/dates/DateFeedbackModal';
import { sanitizeDraftForPersistence, useRecoverableDraft } from '../src/hooks/useRecoverableDraft';
import { useSafeSubmission } from '../src/hooks/useSafeSubmission';
import { LocationUnavailableScreen } from '../src/screens/LocationUnavailableScreen';
import { datingApi } from '../src/services/datingApi';
import { proximityApi } from '../src/services/proximityApi';
import { supportApi } from '../src/services/supportApi';
import { clearUserLocalCache } from '../src/utils/localCache';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

jest.mock('react-native-reanimated', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const RN = require('react-native');
  return {
    __esModule: true,
    default: {
      View: RN.View,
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
    useReducedMotion: () => true,
    interpolateColor: (_v: unknown, _i: unknown, o: string[]) => o[0] ?? '#000',
    withTiming: (v: unknown) => v,
    withSpring: (v: unknown) => v,
  };
});

jest.mock('expo-linear-gradient', () => ({
  LinearGradient: ({ children }: { children?: React.ReactNode }) => children ?? null,
}));

jest.mock('../src/components/MediaPromptsBackground', () => ({
  MediaPromptsBackground: () => null,
}));

jest.mock('../src/components/safety/EvidenceUploader', () => ({
  EvidenceUploader: () => null,
}));

jest.mock('../src/components/PurpleToggleSwitch', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Pressable, Text } = require('react-native');
  return {
    PurpleToggleSwitch: ({
      value,
      onValueChange,
      accessibilityLabel,
    }: {
      value: boolean;
      onValueChange: (v: boolean) => void;
      accessibilityLabel?: string;
    }) => (
      <Pressable accessibilityLabel={accessibilityLabel} onPress={() => onValueChange(!value)}>
        <Text>{value ? 'ON' : 'OFF'}</Text>
      </Pressable>
    ),
  };
});

jest.mock('../src/providers/AccessibilityProvider', () => ({
  AccessibilityProvider: ({ children }: { children?: React.ReactNode }) => children ?? null,
  useAccessibility: () => ({
    reducedMotion: false,
    textSize: 'medium',
    textScale: 1,
    highContrast: false,
    hapticsEnabled: true,
    syncPending: false,
    updateAccessibility: () => Promise.resolve(),
  }),
}));

jest.mock('expo-router', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { jest: gJest } = require('@jest/globals');
  return {
    router: {
      push: gJest.fn(),
      replace: gJest.fn(),
      back: gJest.fn(),
      canGoBack: () => true,
    },
    useLocalSearchParams: gJest.fn(() => ({
      matchId: 'match-1',
      peerId: 'peer-1',
      peerName: 'Jordan',
    })),
  };
});

jest.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'user-p18', email: 'p18@example.com' },
    isAuthenticated: true,
  }),
}));

const mockCache = new Map<string, unknown>();
let mockReadOverride: ((key: string) => Promise<unknown>) | null = null;
let mockWriteShouldFail = false;
let mockLegacyCutoff: number | null = null;
let mockLegacyCutoffUncertain = false;

jest.mock('../src/utils/localCache', () => ({
  getUserLegacyCutoff: async () => mockLegacyCutoff,
  getUserLegacyCutoffStatus: async () =>
    mockLegacyCutoffUncertain
      ? { status: 'uncertain' as const }
      : mockLegacyCutoff !== null
        ? { status: 'active' as const, clearedAt: mockLegacyCutoff }
        : { status: 'none' as const },
  readLocalJson: async (key: string) =>
    mockReadOverride
      ? mockReadOverride(key)
      : mockCache.has(key)
        ? mockCache.get(key)
        : null,
  writeLocalJson: async (key: string, val: unknown) => {
    if (mockWriteShouldFail) return false;
    mockCache.set(key, val);
    return true;
  },
  removeLocalItem: async (key: string) => {
    mockCache.delete(key);
    return true;
  },
  readUserLocalJson: async (userId: string, key: string) => {
    const scoped = `meetnow_u_${userId}_${key}`;
    if (mockReadOverride) return mockReadOverride(scoped);
    return mockCache.has(scoped) ? mockCache.get(scoped) : null;
  },
  writeUserLocalJson: async (userId: string, key: string, val: unknown) => {
    if (mockWriteShouldFail) return false;
    mockCache.set(`meetnow_u_${userId}_${key}`, val);
    return true;
  },
  removeUserLocalItem: async (userId: string, key: string) => {
    mockCache.delete(`meetnow_u_${userId}_${key}`);
    return true;
  },
  clearUserLocalCache: async (userId: string) => {
    for (const k of Array.from(mockCache.keys())) {
      if (k.startsWith(`meetnow_u_${userId}_`) || k.includes(`_${userId}_`)) {
        mockCache.delete(k);
      }
    }
  },
}));

describe('Phase 18 — Shared Recovery States & UI Consistency', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCache.clear();
    mockReadOverride = null;
    mockWriteShouldFail = false;
    mockLegacyCutoff = null;
    mockLegacyCutoffUncertain = false;
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('Shared recovery components render Loading, Error (sanitized), Empty, PermissionDenied, and Success with Undo', async () => {
    const onCancel = jest.fn();
    const loadingView = await render(
      <LoadingState message="Saving profile..." canCancel onCancel={onCancel} />
    );
    await fireEvent.press(loadingView.getByTestId('shared-loading-state-cancel-btn'));
    expect(onCancel).toHaveBeenCalledTimes(1);

    expect(sanitizeRecoveryErrorMessage('TypeError: undefined is not an object at foo.ts:10')).toBe(
      'Something went wrong. Your progress is safe — please try again.'
    );
    const onRetry = jest.fn();
    const onBack = jest.fn();
    const errorView = await render(
      <ErrorState
        message="TypeError: stack leaked at line 1"
        onRetry={onRetry}
        onBack={onBack}
      />
    );
    expect(
      errorView.getByText('Something went wrong. Your progress is safe — please try again.')
    ).toBeTruthy();
    await fireEvent.press(errorView.getByTestId('shared-error-state-retry-btn'));
    await fireEvent.press(errorView.getByTestId('shared-error-state-back-btn'));
    await fireEvent.press(errorView.getByTestId('shared-error-state-help-btn'));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(router.push).toHaveBeenCalledWith('/help-center');

    const emptyAction = jest.fn();
    const emptyView = await render(
      <EmptyState
        title="No matches yet"
        description="Adjust filters to see more people."
        actions={[{ label: 'Adjust Filters', onPress: emptyAction, testID: 'empty-adjust-btn' }]}
      />
    );
    await fireEvent.press(emptyView.getByTestId('empty-adjust-btn'));
    expect(emptyAction).toHaveBeenCalledTimes(1);

    const openSettingsSpy = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined as never);
    const deniedView = await render(
      <PermissionDeniedState
        title="Location required"
        description="Enable precise location in Settings."
      />
    );
    await fireEvent.press(deniedView.getByTestId('shared-permission-denied-state-settings-btn'));
    expect(openSettingsSpy).toHaveBeenCalledTimes(1);

    const onUndo = jest.fn();
    const onDone = jest.fn();
    const successView = await render(
      <SuccessState message="Muted chat" onUndo={onUndo} onDone={onDone} />
    );
    await fireEvent.press(successView.getByTestId('shared-success-state-undo-btn'));
    await fireEvent.press(successView.getByTestId('shared-success-state-done-btn'));
    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  test('useSafeSubmission prevents duplicate submissions on 3 rapid taps and releases lock after failure', async () => {
    let rejectFirst!: (err: Error) => void;
    const apiMock = jest
      .fn<() => Promise<string>>()
      .mockImplementationOnce(
        () =>
          new Promise((_res, rej) => {
            rejectFirst = rej;
          })
      )
      .mockResolvedValueOnce('ok');

    function Harness() {
      const { submit, isSubmitting } = useSafeSubmission(apiMock);
      const ReactNative = require('react-native');
      return (
        <ReactNative.Pressable
          testID="safe-submit-btn"
          disabled={isSubmitting}
          onPress={() => void submit()}
        >
          <ReactNative.Text>{isSubmitting ? 'Submitting' : 'Submit'}</ReactNative.Text>
        </ReactNative.Pressable>
      );
    }

    const view = await render(<Harness />);
    // 3 rapid taps -> only 1 call
    await fireEvent.press(view.getByTestId('safe-submit-btn'));
    await fireEvent.press(view.getByTestId('safe-submit-btn'));
    await fireEvent.press(view.getByTestId('safe-submit-btn'));
    expect(apiMock).toHaveBeenCalledTimes(1);

    // Reject first attempt -> lock releases for retry
    await act(async () => {
      rejectFirst(new Error('500 Server Error'));
    });
    await fireEvent.press(view.getByTestId('safe-submit-btn'));
    expect(apiMock).toHaveBeenCalledTimes(2);
  });

  test('useRecoverableDraft strips sensitive inputs (password, otp, token) from persisted drafts', async () => {
    const cleaned = sanitizeDraftForPersistence({
      note: 'Safe feedback text',
      password: 'SecretPassword!',
      otp: '123456',
      token: 'tok-xyz',
    });
    expect(cleaned).toEqual({ note: 'Safe feedback text' });

    function DraftHarness() {
      const { draft, setDraft } = useRecoverableDraft('draft_p18_test', {
        note: '',
        password: '',
        otp: '',
      });
      const ReactNative = require('react-native');
      return (
        <ReactNative.Pressable
          testID="write-draft-btn"
          onPress={() => setDraft({ note: 'Hello', password: 'pw', otp: '9999' })}
        >
          <ReactNative.Text>{draft.note}</ReactNative.Text>
        </ReactNative.Pressable>
      );
    }

    const view = await render(<DraftHarness />);
    await waitFor(() => {
      expect(view.getByTestId('write-draft-btn')).toBeTruthy();
    });
    await fireEvent.press(view.getByTestId('write-draft-btn'));
    expect(mockCache.get('draft_p18_test')).toEqual({ note: 'Hello' });
  });

  test('NotificationSettings blocks duplicate Quiet Hours saves and retries the failed save patch', async () => {
    const baseSettings = {
      settings: {
        notifications: {
          matches: true,
          invites: true,
          messages: true,
          promotions: false,
          mutedMatchIds: [],
          quietHours: {
            enabled: false,
            startHour: 22,
            startMinute: 0,
            endHour: 7,
            endMinute: 0,
            timezone: 'UTC',
          },
        },
        privacy: {
          hideAge: false,
          hideDistance: false,
          incognito: false,
          invisibleMode: false,
          visibility: 'public' as const,
          showLastActive: false,
        },
        accessibility: {
          reducedMotion: false,
          textSize: 'medium' as const,
          highContrast: false,
          hapticsEnabled: true,
        },
        verifiedOnly: false,
        womenFirstOnly: false,
      },
      isPaused: false,
    };

    jest.spyOn(proximityApi, 'getSettings').mockResolvedValue(baseSettings as never);
    let rejectSave!: (err: Error) => void;
    const updateSpy = jest
      .spyOn(proximityApi, 'updateSettings')
      .mockImplementationOnce(
        () =>
          new Promise((_res, rej) => {
            rejectSave = rej;
          })
      )
      .mockResolvedValueOnce(baseSettings as never);

    const view = await render(<NotificationSettingsRoute />);
    await waitFor(() => {
      expect(view.getByTestId('quiet-hours-save-btn')).toBeTruthy();
    });

    // 3 rapid taps on Quiet Hours Save -> exactly 1 submission
    await fireEvent.press(view.getByTestId('quiet-hours-save-btn'));
    await fireEvent.press(view.getByTestId('quiet-hours-save-btn'));
    await fireEvent.press(view.getByTestId('quiet-hours-save-btn'));
    expect(updateSpy).toHaveBeenCalledTimes(1);

    await act(async () => {
      rejectSave(new Error('Save failed'));
    });

    await waitFor(() => {
      expect(view.getByTestId('notifications-retry-btn')).toBeTruthy();
    });

    // Retry re-submits the failed save patch (not getSettings)
    await fireEvent.press(view.getByTestId('notifications-retry-btn'));
    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledTimes(2);
    });
  });

  test('PrivacySettings Retry re-attempts failed save patch rather than reloading', async () => {
    const baseSettings = {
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

    const getSpy = jest.spyOn(proximityApi, 'getSettings').mockResolvedValue(baseSettings as never);
    const updateSpy = jest
      .spyOn(proximityApi, 'updateSettings')
      .mockRejectedValueOnce(new Error('Save failed'))
      .mockResolvedValueOnce(baseSettings as never);

    const view = await render(<PrivacySettingsRoute />);
    await waitFor(() => {
      expect(view.getByText('Hidden')).toBeTruthy();
    });

    await fireEvent.press(view.getByText('Hidden'));
    await waitFor(() => {
      expect(view.getByTestId('privacy-retry-btn')).toBeTruthy();
    });
    const getCountBeforeRetry = getSpy.mock.calls.length;
    await fireEvent.press(view.getByTestId('privacy-retry-btn'));
    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledTimes(2);
    });
    expect(getSpy.mock.calls.length).toBe(getCountBeforeRetry);
  });

  test('BlockedUsers renders Error and Empty states mutually exclusively', async () => {
    jest.spyOn(datingApi, 'getBlockedUsers').mockRejectedValueOnce(new Error('Server down'));
    const view = await render(<BlockedUsersRoute />);
    await waitFor(() => {
      expect(view.getByTestId('blocked-users-error-box')).toBeTruthy();
    });
    expect(view.queryByText('No blocked users.')).toBeNull();
  });

  test('ChatOptions shows confirmed SuccessState with Undo after mute toggle', async () => {
    jest.spyOn(datingApi, 'getMatches').mockResolvedValue({
      activeMatches: [{ id: 'match-1', peer: { id: 'peer-1', name: 'Jordan' } }],
      confirmedDates: [],
    } as never);
    jest.spyOn(datingApi, 'getSettings').mockResolvedValue({
      settings: { notifications: { mutedMatchIds: [] } },
    } as never);
    const updateSpy = jest.spyOn(datingApi, 'updateSettings').mockResolvedValue({
      settings: { notifications: { mutedMatchIds: ['match-1'] } },
    } as never);

    const view = await render(<ChatOptionsRoute />);
    await waitFor(() => {
      expect(view.getByTestId('chat-options-mute-switch')).toBeTruthy();
    });

    await fireEvent(view.getByTestId('chat-options-mute-switch'), 'valueChange', true);
    await waitFor(() => {
      expect(view.getByTestId('chat-options-success-state')).toBeTruthy();
      expect(view.getByTestId('chat-options-success-state-undo-btn')).toBeTruthy();
    });

    await fireEvent.press(view.getByTestId('chat-options-success-state-undo-btn'));
    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledTimes(2);
    });

    // Re-mute and press Done -> navigates back
    await fireEvent(view.getByTestId('chat-options-mute-switch'), 'valueChange', true);
    await waitFor(() => {
      expect(view.getByTestId('chat-options-success-state-done-btn')).toBeTruthy();
    });
    await fireEvent.press(view.getByTestId('chat-options-success-state-done-btn'));
    expect(router.back).toHaveBeenCalledTimes(1);
  });

  test('useRecoverableDraft strips nested sensitive inputs recursively, preserves dirty edits over delayed hydration, and surfaces draftSaveError', async () => {
    const nestedCleaned = sanitizeDraftForPersistence({
      note: 'Safe outer',
      nested: {
        reason: 'Keep me',
        password: 'SecretPassword!',
        otp: '123456',
      },
      items: [
        { label: 'step-1', token: 'tok-xyz' },
        { label: 'step-2', secret: 'shh' },
      ],
    });
    expect(nestedCleaned).toEqual({
      note: 'Safe outer',
      nested: { reason: 'Keep me' },
      items: [{ label: 'step-1' }, { label: 'step-2' }],
    });

    let resolveHydration!: (val: unknown) => void;
    mockReadOverride = () =>
      new Promise((res) => {
        resolveHydration = res;
      });

    function DelayedDraftHarness() {
      const { draft, setDraft, draftSaveError } = useRecoverableDraft(
        'draft_p18_delayed',
        { note: '' },
        { userId: 'user-p18' }
      );
      const ReactNative = require('react-native');
      return (
        <ReactNative.View>
          <ReactNative.Text testID="delayed-draft-note">{draft.note}</ReactNative.Text>
          {draftSaveError ? (
            <ReactNative.Text testID="delayed-draft-error">{draftSaveError}</ReactNative.Text>
          ) : null}
          <ReactNative.Pressable
            testID="delayed-draft-edit-btn"
            onPress={() => setDraft({ note: 'Newer user edit' })}
          >
            <ReactNative.Text>Edit</ReactNative.Text>
          </ReactNative.Pressable>
        </ReactNative.View>
      );
    }

    const view = await render(<DelayedDraftHarness />);
    // User edits before async hydration resolves
    await fireEvent.press(view.getByTestId('delayed-draft-edit-btn'));
    expect(view.getByTestId('delayed-draft-note').props.children).toBe('Newer user edit');

    // Delayed hydration resolves with older persisted draft -> must NOT overwrite dirty edit
    await act(async () => {
      resolveHydration({ note: 'Stale persisted draft' });
    });
    expect(view.getByTestId('delayed-draft-note').props.children).toBe('Newer user edit');

    // Storage write failure surfaces draftSaveError
    mockWriteShouldFail = true;
    await fireEvent.press(view.getByTestId('delayed-draft-edit-btn'));
    await waitFor(() => {
      expect(view.getByTestId('delayed-draft-error')).toBeTruthy();
    });
  });

  test('LocationUnavailableScreen renders PermissionDeniedState on denied reason', async () => {
    const onOpenChats = jest.fn();
    const view = await render(
      <LocationUnavailableScreen
        initialReason="denied"
        onRecovered={jest.fn<() => void>()}
        onOpenExistingChats={onOpenChats}
        onBack={jest.fn<() => void>()}
      />
    );
    expect(view.getByTestId('location-unavailable-permission-state')).toBeTruthy();
    await fireEvent.press(view.getByTestId('location-unavailable-chats'));
    expect(onOpenChats).toHaveBeenCalledTimes(1);
  });

  test('SupportTickets renders Loading, Error with Retry, and Empty shared recovery states', async () => {
    const listSpy = jest
      .spyOn(supportApi, 'listTickets')
      .mockRejectedValueOnce(new Error('Network down'))
      .mockResolvedValueOnce({ tickets: [] } as never);

    const view = await render(<SupportTicketsRoute />);
    await waitFor(() => {
      expect(view.getByTestId('support-tickets-error')).toBeTruthy();
    });
    await fireEvent.press(view.getByTestId('support-tickets-retry-btn'));
    await waitFor(() => {
      expect(view.getByTestId('support-tickets-empty')).toBeTruthy();
    });
    expect(listSpy).toHaveBeenCalledTimes(2);
  });

  test('PrivacySettings allows unrelated toggle while another privacy request is in flight', async () => {
    const baseSettings = {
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

    jest.spyOn(proximityApi, 'getSettings').mockResolvedValue(baseSettings as never);
    let resolveVisibility!: (val: unknown) => void;
    const updateSpy = jest
      .spyOn(proximityApi, 'updateSettings')
      .mockImplementationOnce(
        () =>
          new Promise((res) => {
            resolveVisibility = res as (val: unknown) => void;
          })
      )
      .mockResolvedValueOnce(baseSettings as never);

    const view = await render(<PrivacySettingsRoute />);
    await waitFor(() => {
      expect(view.getByText('Hidden')).toBeTruthy();
    });

    // Start 'visibility' request (kept pending), then toggle unrelated 'Hide Age'
    await fireEvent.press(view.getByText('Hidden'));
    await fireEvent(view.getByLabelText('Hide Age'), 'valueChange', true);
    expect(updateSpy).toHaveBeenCalledTimes(2);

    await act(async () => {
      resolveVisibility(baseSettings);
    });
  });

  test('DateFeedbackRoute and DateFeedbackModal store user-scoped drafts cleared on logout and surface draftSaveError', async () => {
    const { useLocalSearchParams } = require('expo-router');
    useLocalSearchParams.mockReturnValue({ dateId: 'date-p18', peerName: 'Jordan' });

    const feedbackView = await render(<DateFeedbackRoute />);
    await fireEvent.press(feedbackView.getByTestId('date-feedback-meet-again-YES'));
    expect(mockCache.has('meetnow_u_user-p18_draft_feedback_user-p18_date-p18')).toBe(true);

    await clearUserLocalCache('user-p18');
    expect(mockCache.has('meetnow_u_user-p18_draft_feedback_user-p18_date-p18')).toBe(false);

    mockWriteShouldFail = true;
    await fireEvent.press(feedbackView.getByTestId('date-feedback-respectful-yes'));
    await waitFor(() => {
      expect(feedbackView.getByTestId('date-feedback-draft-warning')).toBeTruthy();
    });

    const modalView = await render(
      <DateFeedbackModal visible dateId="date-modal-p18" onClose={jest.fn<() => void>()} />
    );
    await fireEvent.press(modalView.getByText('Maybe'));
    await waitFor(() => {
      expect(modalView.getByTestId('date-feedback-modal-draft-warning')).toBeTruthy();
    });
  });

  test('PrivacySettings retains failed retry patch when another concurrent settings change succeeds', async () => {
    const baseSettings = {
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

    jest.spyOn(proximityApi, 'getSettings').mockResolvedValue(baseSettings as never);
    let rejectVisibility!: (err: Error) => void;
    const updateSpy = jest
      .spyOn(proximityApi, 'updateSettings')
      .mockImplementationOnce(
        () =>
          new Promise((_res, rej) => {
            rejectVisibility = rej;
          })
      )
      .mockResolvedValueOnce(baseSettings as never)
      .mockResolvedValueOnce(baseSettings as never);

    const view = await render(<PrivacySettingsRoute />);
    await waitFor(() => {
      expect(view.getByText('Hidden')).toBeTruthy();
    });

    // Start 'visibility' (kept pending), then complete 'Hide Age' successfully, then fail 'visibility'
    await fireEvent.press(view.getByText('Hidden'));
    await fireEvent(view.getByLabelText('Hide Age'), 'valueChange', true);
    await act(async () => {
      rejectVisibility(new Error('Visibility save failed'));
    });

    await waitFor(() => {
      expect(view.getByTestId('privacy-retry-btn')).toBeTruthy();
    });

    await fireEvent.press(view.getByTestId('privacy-retry-btn'));
    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledTimes(3);
    });
    expect(updateSpy.mock.calls[2]?.[0]).toEqual({ privacy: { visibility: 'hidden' } });
  });

  test('useRecoverableDraft fails closed on unverified legacy unscoped keys and purges them instead of migrating', async () => {
    mockCache.set('draft_legacy_key', { note: 'Legacy note', password: 'secret' });

    function LegacyHarness() {
      const { draft } = useRecoverableDraft(
        'draft_legacy_key',
        { note: '' },
        { userId: 'user-p18' }
      );
      const ReactNative = require('react-native');
      return <ReactNative.Text testID="legacy-note">{draft.note}</ReactNative.Text>;
    }

    const view = await render(<LegacyHarness />);
    await waitFor(() => {
      expect(mockCache.has('draft_legacy_key')).toBe(false);
    });
    expect(view.getByTestId('legacy-note').props.children).toBe('');
    expect(mockCache.has('meetnow_u_user-p18_draft_legacy_key')).toBe(false);
  });

  test('useRecoverableDraft invalidates and deletes unmigrated legacy drafts after a logout cutoff', async () => {
    mockLegacyCutoff = Date.now();
    mockCache.set('draft_feedback_user-p18_unknown-date', { note: 'Pre-logout legacy draft' });

    function InvalidatedHarness() {
      const { draft } = useRecoverableDraft(
        'draft_feedback_user-p18_unknown-date',
        { note: '' },
        { userId: 'user-p18' }
      );
      const ReactNative = require('react-native');
      return <ReactNative.Text testID="invalidated-note">{draft.note}</ReactNative.Text>;
    }

    const view = await render(<InvalidatedHarness />);
    await waitFor(() => {
      expect(mockCache.has('draft_feedback_user-p18_unknown-date')).toBe(false);
    });
    expect(view.getByTestId('invalidated-note').props.children).toBe('');
    expect(mockCache.has('meetnow_u_user-p18_draft_feedback_user-p18_unknown-date')).toBe(false);
  });

  test('useRecoverableDraft refuses to restore or migrate legacy drafts when cutoff status is uncertain', async () => {
    mockLegacyCutoffUncertain = true;
    mockCache.set('draft_feedback_user-p18_uncertain', { note: 'Must not reappear' });

    function UncertainHarness() {
      const { draft } = useRecoverableDraft(
        'draft_feedback_user-p18_uncertain',
        { note: '' },
        { userId: 'user-p18' }
      );
      const ReactNative = require('react-native');
      return <ReactNative.Text testID="uncertain-note">{draft.note}</ReactNative.Text>;
    }

    const view = await render(<UncertainHarness />);
    await new Promise((r) => setTimeout(r, 30));
    expect(view.getByTestId('uncertain-note').props.children).toBe('');
    expect(mockCache.has('meetnow_u_user-p18_draft_feedback_user-p18_uncertain')).toBe(false);
  });
});
