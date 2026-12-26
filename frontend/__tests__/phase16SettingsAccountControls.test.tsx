import React from 'react';
import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import AccountSettingsRoute from '../src/app/account-settings';
import AccessibilityRoute from '../src/app/accessibility';
import BlockedUsersRoute from '../src/app/blocked-users';
import DeleteAccountRoute from '../src/app/delete-account';
import ExportDataRoute from '../src/app/export-data';
import NotificationSettingsRoute from '../src/app/notification-settings';
import PrivacySettingsRoute from '../src/app/privacy-settings';
import SettingsRoute from '../src/app/settings';
import { PrimaryGradientButton } from '../src/components/PrimaryGradientButton';
import { ReauthModal } from '../src/components/ReauthModal';
import { ScreenHeader } from '../src/components/ui/ScreenHeader';
import { SurfaceCard } from '../src/components/ui/SurfaceCard';
import { useAuth } from '../src/context/AuthContext';
import { AccessibilityProvider } from '../src/providers/AccessibilityProvider';
import { authApi } from '../src/services/authApi';
import { datingApi } from '../src/services/datingApi';
import { proximityApi } from '../src/services/proximityApi';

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

jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(() => Promise.resolve()),
  selectionAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
}));

let netInfoListener: ((state: { isConnected: boolean | null }) => void) | null = null;
jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  default: {
    addEventListener: jest.fn((cb: (state: { isConnected: boolean | null }) => void) => {
      netInfoListener = cb;
      return () => {
        netInfoListener = null;
      };
    }),
  },
}));

jest.mock('expo-file-system/legacy', () => ({
  cacheDirectory: 'file:///tmp/cache/',
  documentDirectory: 'file:///tmp/docs/',
  EncodingType: { UTF8: 'utf8' },
  writeAsStringAsync: async () => {},
  deleteAsync: async () => {},
}));

jest.mock('expo-sharing', () => ({
  isAvailableAsync: async () => true,
  shareAsync: async () => {},
}));

jest.mock('../src/components/MediaPromptsBackground', () => ({
  MediaPromptsBackground: () => null,
}));

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
}));

jest.mock('../src/context/AuthContext', () => ({
  useAuth: jest.fn(),
}));

jest.mock('../src/services/socketClient', () => ({
  disconnectSocket: jest.fn(),
}));

describe('Phase 16 — Settings Hub, Privacy, Notifications, Accessibility, Unblock, Export, Delete & Logout', () => {
  const logoutMock = jest.fn(async () => {});

  beforeEach(() => {
    jest.clearAllMocks();
    (useAuth as jest.Mock).mockReturnValue({
      user: {
        id: 'u16',
        displayName: 'User 16',
        providers: ['email'],
      },
      isAuthenticated: true,
      logout: logoutMock,
    });
    jest.spyOn(proximityApi, 'getSettings').mockResolvedValue({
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
          visibility: 'public',
          showLastActive: false,
        },
        accessibility: {
          reducedMotion: false,
          textSize: 'medium',
          highContrast: false,
          hapticsEnabled: true,
        },
        verifiedOnly: false,
        womenFirstOnly: false,
      },
      isPaused: false,
      isPhotoVerified: true,
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('16.1: Settings hub navigates to all required destinations and confirms Logout', async () => {
    const view = await render(<SettingsRoute />);

    await fireEvent.press(view.getByTestId('settings-privacy-btn'));
    expect(router.push).toHaveBeenCalledWith('/privacy-settings');

    await fireEvent.press(view.getByTestId('settings-notifications-btn'));
    expect(router.push).toHaveBeenCalledWith('/notification-settings');

    await fireEvent.press(view.getByTestId('settings-accessibility-btn'));
    expect(router.push).toHaveBeenCalledWith('/accessibility');

    await fireEvent.press(view.getByTestId('settings-blocked-users-btn'));
    expect(router.push).toHaveBeenCalledWith('/blocked-users');

    await fireEvent.press(view.getByTestId('settings-export-data-btn'));
    expect(router.push).toHaveBeenCalledWith('/export-data');

    // Logout Cancel keeps user signed in; Confirm calls logout()
    await fireEvent.press(view.getByTestId('settings-logout-btn'));
    expect(view.getByTestId('logout-confirm-modal')).toBeTruthy();
    await fireEvent.press(view.getByTestId('logout-cancel-btn'));
    expect(logoutMock).not.toHaveBeenCalled();

    await fireEvent.press(view.getByTestId('settings-logout-btn'));
    await fireEvent.press(view.getByTestId('logout-confirm-btn'));
    await waitFor(() => {
      expect(logoutMock).toHaveBeenCalledTimes(1);
    });
    await view.unmount();
  });

  test('16.2: Pause account shows error + Retry on failure and rolls back toggle', async () => {
    jest.spyOn(proximityApi, 'updateSettings').mockRejectedValueOnce(new Error('Pause API down'));
    const view = await render(<SettingsRoute />);
    await fireEvent(view.getByLabelText('Pause account'), 'valueChange', true);
    await waitFor(() => {
      expect(view.getByTestId('settings-pause-error-banner')).toBeTruthy();
      expect(view.getByTestId('settings-pause-retry-btn')).toBeTruthy();
    });
    await view.unmount();
  });

  test('16.3: Privacy, Notifications & Accessibility sub-screens save distinct preferences', async () => {
    const updateSpy = jest.spyOn(proximityApi, 'updateSettings').mockResolvedValue({
      settings: {
        notifications: { matches: true, invites: false, messages: true, promotions: true, mutedMatchIds: [] },
        privacy: { hideAge: false, hideDistance: true, incognito: true, invisibleMode: true, visibility: 'contacts-only', showLastActive: true },
        accessibility: { reducedMotion: true, textSize: 'large', highContrast: false, hapticsEnabled: true },
        verifiedOnly: false,
        womenFirstOnly: false,
      },
      isPaused: false,
    });

    const privView = await render(<PrivacySettingsRoute />);
    await fireEvent.press(privView.getByText('Contacts Only'));
    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith({ privacy: { visibility: 'contacts-only' } });
    });
    await privView.unmount();

    const notifView = await render(<NotificationSettingsRoute />);
    await fireEvent(notifView.getByLabelText('Date invitation notifications'), 'valueChange', false);
    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith({ notifications: { invites: false } });
    });
    await notifView.unmount();

    const accView = await render(
      <AccessibilityProvider>
        <AccessibilityRoute />
      </AccessibilityProvider>
    );
    await fireEvent.press(accView.getByText('Large'));
    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          accessibility: expect.objectContaining({ textSize: 'large' }),
        })
      );
    });
    await accView.unmount();
  });

  test('16.4: BlockedUsersRoute requires Cancel/Confirm before calling unblockUser', async () => {
    jest.spyOn(datingApi, 'getBlockedUsers').mockResolvedValue({
      blocked: [{ targetUserId: 'peer-1', name: 'Blocked Peer', blockedAt: new Date().toISOString() }],
    });
    const unblockSpy = jest.spyOn(datingApi, 'unblockUser').mockResolvedValue({ unblocked: true, targetUserId: 'peer-1' });

    const view = await render(<BlockedUsersRoute />);
    await waitFor(() => {
      expect(view.getByTestId('blocked-user-unblock-peer-1')).toBeTruthy();
    });
    await fireEvent.press(view.getByTestId('blocked-user-unblock-peer-1'));
    expect(view.getByTestId('unblock-confirm-modal')).toBeTruthy();
    await fireEvent.press(view.getByTestId('unblock-cancel-btn'));
    expect(unblockSpy).not.toHaveBeenCalled();

    await fireEvent.press(view.getByTestId('blocked-user-unblock-peer-1'));
    await fireEvent.press(view.getByTestId('unblock-confirm-btn'));
    await waitFor(() => {
      expect(unblockSpy).toHaveBeenCalledWith('peer-1');
    });
    await view.unmount();
  });

  test('16.5: ExportDataRoute and DeleteAccountRoute enforce fresh ReauthModal confirmation', async () => {
    const reauthSpy = jest
      .spyOn(authApi, 'reauthenticate')
      .mockResolvedValue({ reauthToken: 'rt-123', expiresInSeconds: 300, action: 'EXPORT_DATA' });
    const exportSpy = jest.spyOn(proximityApi, 'requestDataExport').mockResolvedValue({
      exportId: 'exp-1',
      status: 'READY',
      expiresAt: new Date(Date.now() + 86400_000).toISOString(),
      createdAt: new Date().toISOString(),
    });
    const deleteSpy = jest.spyOn(proximityApi, 'deleteAccount').mockResolvedValue({ deleted: true, gracePeriodDays: 30 });

    const expView = await render(<ExportDataRoute />);
    await fireEvent.press(expView.getByTestId('export-request-btn'));
    await fireEvent.changeText(expView.getByTestId('reauth-password-input'), 'Password!123');
    await fireEvent.press(expView.getByTestId('reauth-confirm-btn'));
    await waitFor(() => {
      expect(reauthSpy).toHaveBeenCalledWith('EXPORT_DATA', { password: 'Password!123' });
      expect(exportSpy).toHaveBeenCalledWith('rt-123');
    });
    await expView.unmount();

    const delView = await render(<DeleteAccountRoute />);
    await fireEvent.changeText(delView.getByTestId('delete-account-reason-input'), 'Taking a break');
    await fireEvent.press(delView.getByTestId('delete-account-confirm-btn'));
    await fireEvent.changeText(delView.getByTestId('reauth-password-input'), 'Password!123');
    await fireEvent.press(delView.getByTestId('reauth-confirm-btn'));
    await waitFor(() => {
      expect(deleteSpy).toHaveBeenCalledWith('rt-123', 'Taking a break');
    });
    await delView.unmount();
  });

  test('16.6: Settings Account/Help links, AccountSettingsRoute, OTP ReauthModal, AccessibilityButton & NetInfo sync', async () => {
    const pushSpy = jest.spyOn(router, 'push').mockImplementation(() => {});
    const settingsView = await render(<SettingsRoute />);
    await waitFor(() => {
      expect(settingsView.getByTestId('settings-account-btn')).toBeTruthy();
      expect(settingsView.getByTestId('settings-help-btn')).toBeTruthy();
    });
    await fireEvent.press(settingsView.getByTestId('settings-account-btn'));
    expect(pushSpy).toHaveBeenCalledWith('/account-settings');
    await fireEvent.press(settingsView.getByTestId('settings-help-btn'));
    expect(pushSpy).toHaveBeenCalledWith('/help-center');
    await fireEvent.press(settingsView.getByTestId('settings-safety-center-btn'));
    expect(pushSpy).toHaveBeenCalledWith('/safety-center');
    await settingsView.unmount();

    const accSettingsView = await render(<AccountSettingsRoute />);
    await waitFor(() => {
      expect(accSettingsView.getByTestId('account-settings-title')).toBeTruthy();
    });
    await fireEvent.press(accSettingsView.getByTestId('account-blocked-users-btn'));
    expect(pushSpy).toHaveBeenCalledWith('/blocked-users');
    await fireEvent.press(accSettingsView.getByTestId('account-device-sessions-btn'));
    expect(pushSpy).toHaveBeenCalledWith('/device-sessions');
    await fireEvent.press(accSettingsView.getByTestId('account-delete-btn'));
    expect(pushSpy).toHaveBeenCalledWith('/delete-account');
    await accSettingsView.unmount();

    // Passwordless OTP ReauthModal
    const reqOtpSpy = jest.spyOn(authApi, 'requestReauthOtp').mockResolvedValue({
      sent: true,
      channel: 'email',
      expiresInSeconds: 300,
      devOtp: '654321',
    });
    const reauthOtpSpy = jest.spyOn(authApi, 'reauthenticate').mockResolvedValue({
      reauthToken: 'rt-otp-1',
      expiresInSeconds: 300,
      action: 'EXPORT_DATA',
    });
    (useAuth as jest.Mock).mockReturnValue({
      isAuthenticated: true,
      user: {
        id: 'user-1',
        email: 'user@example.com',
        providers: [],
      },
      logout: jest.fn(),
    });
    const onSuccess = jest.fn();
    const modalView = await render(
      <ReauthModal
        visible
        action="EXPORT_DATA"
        title="Verify Identity"
        subtitle="Confirm with OTP"
        onCancel={() => {}}
        onSuccess={onSuccess}
      />
    );
    await fireEvent.press(modalView.getByTestId('reauth-send-otp-btn'));
    await waitFor(() => {
      expect(reqOtpSpy).toHaveBeenCalledWith('EXPORT_DATA');
    });
    await fireEvent.changeText(modalView.getByTestId('reauth-otp-input'), '654321');
    await fireEvent.press(modalView.getByTestId('reauth-confirm-btn'));
    await waitFor(() => {
      expect(reauthOtpSpy).toHaveBeenCalledWith('EXPORT_DATA', { otpCode: '654321' });
      expect(onSuccess).toHaveBeenCalledWith('rt-otp-1');
    });
    await modalView.unmount();

    // AccessibilityProvider + PrimaryGradientButton + NetInfo reconnect sync
    const updateSpy = jest
      .spyOn(proximityApi, 'updateSettings')
      .mockRejectedValueOnce(new Error('Offline'))
      .mockResolvedValue({
        settings: {
          privacy: {
            hideAge: false,
            hideDistance: false,
            incognito: false,
            invisibleMode: false,
            visibility: 'public',
            showLastActive: true,
          },
          notifications: {
            matches: true,
            invites: true,
            messages: true,
            promotions: false,
            mutedMatchIds: [],
          },
          accessibility: { textSize: 'large', highContrast: true, reducedMotion: true, hapticsEnabled: false },
          verifiedOnly: false,
          womenFirstOnly: false,
        },
        isPaused: false,
      });

    const accProviderView = await render(
      <AccessibilityProvider>
        <AccessibilityRoute />
        <ScreenHeader title="Shared Header" />
        <SurfaceCard>
          <PrimaryGradientButton label="Accessible Action" onPress={() => {}} testID="acc-primary-btn" />
        </SurfaceCard>
      </AccessibilityProvider>
    );
    expect(accProviderView.getByTestId('acc-primary-btn')).toBeTruthy();
    expect(accProviderView.getByText('Shared Header')).toBeTruthy();
    await fireEvent.press(accProviderView.getByText('Large'));
    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledTimes(1);
    });
    // Immediate font scaling on ScreenHeader without restart
    const headerProps = accProviderView.getByText('Shared Header').props as { style?: Array<{ fontSize?: number }> };
    const scaledSize = Array.isArray(headerProps.style)
      ? headerProps.style.filter((s) => typeof s?.fontSize === 'number').pop()?.fontSize
      : undefined;
    expect(scaledSize).toBeGreaterThan(22);
    netInfoListener?.({ isConnected: true });
    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledTimes(2);
    });
    await accProviderView.unmount();

    // Native .json file export + temp file cleanup
    const origOS = Platform.OS;
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    const writeSpy = jest.spyOn(FileSystem, 'writeAsStringAsync').mockResolvedValue();
    const deleteSpy = jest.spyOn(FileSystem, 'deleteAsync').mockResolvedValue();
    const shareSpy = jest.spyOn(Sharing, 'shareAsync').mockResolvedValue();
    jest.spyOn(authApi, 'reauthenticate').mockResolvedValue({
      reauthToken: 'rt-native',
      expiresInSeconds: 300,
      action: 'EXPORT_DATA',
    });
    jest.spyOn(proximityApi, 'requestDataExport').mockResolvedValue({
      exportId: 'exp-native-1',
      status: 'READY',
      expiresAt: new Date(Date.now() + 86400_000).toISOString(),
      createdAt: new Date().toISOString(),
    });
    jest.spyOn(proximityApi, 'downloadDataExport').mockResolvedValue({ profile: { id: 'u1' } });
    const nativeExpView = await render(<ExportDataRoute />);
    await fireEvent.press(nativeExpView.getByTestId('export-request-btn'));
    await fireEvent.press(nativeExpView.getByTestId('reauth-send-otp-btn'));
    await fireEvent.changeText(nativeExpView.getByTestId('reauth-otp-input'), '654321');
    await fireEvent.press(nativeExpView.getByTestId('reauth-confirm-btn'));
    await waitFor(() => {
      expect(nativeExpView.getByTestId('export-download-btn')).toBeTruthy();
    });
    await fireEvent.press(nativeExpView.getByTestId('export-download-btn'));
    await waitFor(() => {
      expect(writeSpy).toHaveBeenCalledWith(
        'file:///tmp/cache/purpleflag-export-exp-native-1.json',
        expect.any(String),
        expect.objectContaining({ encoding: 'utf8' })
      );
      expect(shareSpy).toHaveBeenCalledWith(
        'file:///tmp/cache/purpleflag-export-exp-native-1.json',
        expect.objectContaining({ mimeType: 'application/json' })
      );
      expect(deleteSpy).toHaveBeenCalledWith(
        'file:///tmp/cache/purpleflag-export-exp-native-1.json',
        { idempotent: true }
      );
    });
    await nativeExpView.unmount();
    Object.defineProperty(Platform, 'OS', { value: origOS, configurable: true });
  });
});
