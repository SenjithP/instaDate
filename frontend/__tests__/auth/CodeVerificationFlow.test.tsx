import React from 'react';
import './loadNativeControls';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { AuthSheetModal } from '../../src/components/AuthSheetModal';
import CodeVerificationRoute from '../../src/app/code-verification';
import { CodeVerificationScreen } from '../../src/screens/CodeVerificationScreen';
import { ApiError } from '../../src/services/apiClient';
import { authStorage } from '../../src/services/authStorage';

// The SMS flow never launches a provider. Keep the Firebase SDK out of this suite.
jest.mock('../../src/config/firebase', () => ({
  canUseFirebaseWebPopup: false,
  isNativeGooglePickerAvailable: false,
}));

const mockPush = jest.fn();
const mockReplace = jest.fn();
let mockRouteParams: { challengeId?: string; channel?: string } = {
  challengeId: 'chal-sms-001',
  channel: 'SMS',
};
const mockRequestPhoneOtp = jest.fn<
  (phone: string) => Promise<{
    sent: boolean;
    expiresInSeconds: number;
    challengeId?: string;
    channel?: string;
    mockMode?: boolean;
  }>
>();
const mockVerifyPhoneOtp = jest.fn<(phone: string, code: string) => Promise<void>>();
const mockRequestWhatsAppOtp = jest.fn<
  (phone: string) => Promise<{
    sent: boolean;
    expiresInSeconds: number;
    challengeId?: string;
    channel?: string;
    mockMode?: boolean;
  }>
>();
const mockVerifyWhatsAppOtp = jest.fn<(phone: string, code: string) => Promise<void>>();

jest.mock('expo-router', () => ({
  router: {
    push: (href: unknown) => mockPush(href),
    replace: (href: unknown) => mockReplace(href),
    back: jest.fn(),
    canGoBack: () => true,
  },
  useLocalSearchParams: () => mockRouteParams,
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
  };
});

jest.mock('../../src/context/AuthContext', () => ({
  useAuth: () => ({
    requestPhoneOtp: (phone: string) => mockRequestPhoneOtp(phone),
    verifyPhoneOtp: (phone: string, code: string) => mockVerifyPhoneOtp(phone, code),
    requestWhatsAppOtp: (phone: string) => mockRequestWhatsAppOtp(phone),
    verifyWhatsAppOtp: (phone: string, code: string) => mockVerifyWhatsAppOtp(phone, code),
    registerWithEmail: jest.fn(),
    loginWithEmail: jest.fn(),
    requestEmailOtp: jest.fn(),
    verifyEmailOtp: jest.fn(),
    requestPasswordReset: jest.fn(),
    signInWithGoogle: jest.fn(),
  }),
}));

describe('FIX-07 — OTP challengeId workflow and native compatibility', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    mockRequestPhoneOtp.mockReset();
    mockVerifyPhoneOtp.mockReset();
    mockRequestWhatsAppOtp.mockReset();
    mockVerifyWhatsAppOtp.mockReset();
    await authStorage.clearPendingOtpChallenge();
    await authStorage.clearPhoneAuthDraft();
  });

  it('stores challengeId in platform-safe storage and omits contact from navigation URL', async () => {
    mockRequestPhoneOtp.mockResolvedValueOnce({
      sent: true,
      expiresInSeconds: 300,
      challengeId: 'chal-sms-001',
      channel: 'SMS',
    });
    const onClose = jest.fn();

    const { getByPlaceholderText, getByText } = await render(
      <AuthSheetModal method="phone" onClose={onClose} />
    );

    await fireEvent.changeText(getByPlaceholderText('9876543210'), '9876543210');
    await fireEvent.press(getByText('Send code'));

    await waitFor(() => {
      expect(mockRequestPhoneOtp).toHaveBeenCalledWith('+919876543210');
      expect(mockPush).toHaveBeenCalledWith('/code-verification?challengeId=chal-sms-001&channel=SMS');
    });

    // Contact must NOT leak into URL
    const pushedUrl = String(mockPush.mock.calls[0]?.[0] ?? '');
    expect(pushedUrl).not.toContain('9876543210');
    expect(pushedUrl).not.toContain('contact=');

    const saved = await authStorage.getPendingOtpChallenge();
    expect(saved).toEqual({
      challengeId: 'chal-sms-001',
      contact: '+919876543210',
      channel: 'SMS',
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('handles wrong OTP, expired OTP, resend cooldown reset, and successful verify', async () => {
    const onVerificationComplete = jest.fn();
    const onChangeContact = jest.fn();
    const onBack = jest.fn();
    const onExit = jest.fn();
    const onHelp = jest.fn();

    mockVerifyPhoneOtp
      .mockRejectedValueOnce(new ApiError('Invalid OTP', 400, 'INVALID_OTP'))
      .mockRejectedValueOnce(new ApiError('OTP expired', 400, 'OTP_EXPIRED_OR_MISSING'))
      .mockResolvedValueOnce(undefined);

    mockRequestPhoneOtp.mockResolvedValueOnce({
      sent: true,
      expiresInSeconds: 300,
      challengeId: 'chal-sms-002',
      channel: 'SMS',
    });

    const { getByTestId, getByText } = await render(
      <CodeVerificationScreen
        challengeId="chal-sms-001"
        contact="+919876543210"
        channel="SMS"
        onVerificationComplete={onVerificationComplete}
        onChangeContact={onChangeContact}
        onBack={onBack}
        onExit={onExit}
        onHelp={onHelp}
      />
    );

    const input = getByTestId('otp-code-input');

    // Wrong OTP
    await fireEvent.changeText(input, '000000');
    await fireEvent.press(getByText('Verify'));
    await waitFor(() => {
      expect(getByText('The OTP you entered is not matching. Please check and try again.')).toBeTruthy();
    });

    // Expired OTP resets resend cooldown immediately
    await fireEvent.changeText(input, '111111');
    await fireEvent.press(getByText('Verify'));
    await waitFor(() => {
      expect(getByText('This OTP has expired. Please request a new code.')).toBeTruthy();
      expect(getByText('Resend code')).toBeTruthy();
    });

    // Resend updates challengeId in storage and clears code
    await fireEvent.press(getByText('Resend code'));
    await waitFor(async () => {
      expect(mockRequestPhoneOtp).toHaveBeenCalledWith('+919876543210');
      const updated = await authStorage.getPendingOtpChallenge();
      expect(updated?.challengeId).toBe('chal-sms-002');
    });

    // Valid OTP completes and clears pending challenge
    await fireEvent.changeText(input, '654321');
    await fireEvent.press(getByText('Verify'));
    await waitFor(async () => {
      expect(onVerificationComplete).toHaveBeenCalledTimes(1);
      expect(await authStorage.getPendingOtpChallenge()).toBeNull();
    });

    // Navigation controls
    await fireEvent.press(getByText('Change phone number'));
    expect(onChangeContact).toHaveBeenCalledTimes(1);
    await fireEvent.press(getByText('Help'));
    expect(onHelp).toHaveBeenCalledTimes(1);
    await fireEvent.press(getByText('Exit'));
    expect(onExit).toHaveBeenCalledTimes(1);
  });

  it('routes Back from SMS OTP deterministically to SMS phone entry without resending (A-01)', async () => {
    mockRouteParams = { challengeId: 'chal-sms-back', channel: 'SMS' };
    await authStorage.savePendingOtpChallenge({
      challengeId: 'chal-sms-back',
      contact: '+919876543210',
      channel: 'SMS',
    });
    await authStorage.savePhoneAuthDraft({
      countryCode: '+91',
      phoneNumber: '9876543210',
      channel: 'SMS',
    });

    const { getByLabelText } = await render(<CodeVerificationRoute />);
    await waitFor(() => {
      expect(getByLabelText('Back')).toBeTruthy();
    });

    await fireEvent.press(getByLabelText('Back'));
    await waitFor(async () => {
      expect(mockReplace).toHaveBeenCalledWith('/?authMethod=phone');
      expect(await authStorage.getPendingOtpChallenge()).toBeNull();
    });
    expect(mockRequestPhoneOtp).not.toHaveBeenCalled();
    expect(await authStorage.getTokens()).toBeNull();
    expect(await authStorage.getPhoneAuthDraft()).toEqual({
      countryCode: '+91',
      phoneNumber: '9876543210',
      channel: 'SMS',
    });
    await authStorage.clearPhoneAuthDraft();
  });

  it('routes Back from WhatsApp OTP deterministically to WhatsApp phone entry without resending (A-01)', async () => {
    mockRouteParams = { challengeId: 'chal-wa-back', channel: 'WHATSAPP' };
    await authStorage.savePendingOtpChallenge({
      challengeId: 'chal-wa-back',
      contact: '+919876543210',
      channel: 'WHATSAPP',
    });
    await authStorage.savePhoneAuthDraft({
      countryCode: '+91',
      phoneNumber: '9876543210',
      channel: 'WHATSAPP',
    });

    const { getByLabelText } = await render(<CodeVerificationRoute />);
    await waitFor(() => {
      expect(getByLabelText('Back')).toBeTruthy();
    });

    await fireEvent.press(getByLabelText('Back'));
    await waitFor(async () => {
      expect(mockReplace).toHaveBeenCalledWith('/?authMethod=whatsapp');
      expect(await authStorage.getPendingOtpChallenge()).toBeNull();
    });
    expect(mockRequestWhatsAppOtp).not.toHaveBeenCalled();
    expect(await authStorage.getTokens()).toBeNull();
    await authStorage.clearPhoneAuthDraft();
  });
});
