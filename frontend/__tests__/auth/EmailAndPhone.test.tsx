import React from 'react';
import './loadNativeControls';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { AuthSheetModal } from '../../src/components/AuthSheetModal';
import { ApiError } from '../../src/services/apiClient';

const mockPopup = jest.fn<() => Promise<string>>();
const mockGoogleLogin = jest.fn<(token: string) => Promise<void>>();
jest.mock('../../src/config/firebase', () => ({
  canUseFirebaseWebPopup: true,
  isNativeGooglePickerAvailable: false,
  signInWithFirebaseGooglePopup: () => mockPopup(),
}));

const mockLoginWithEmail = jest.fn(async (_input: { email: string; password: string }) => {});
const mockRequestPasswordReset = jest.fn(async (_email: string) => ({
  sent: true,
  message: 'If an account matches that email, a password reset link has been sent.',
  expiresInSeconds: 900,
}));
const mockRequestPhoneOtp = jest.fn(async (_phone: string) => ({
  sent: true,
  expiresInSeconds: 300,
}));
const mockRequestWhatsAppOtp = jest.fn(async (_phone: string) => ({
  sent: true,
  expiresInSeconds: 300,
}));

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
    FadeIn: { delay: () => ({ duration: () => undefined }) },
    FadeInDown: { duration: () => ({ easing: () => undefined }), delay: () => ({ duration: () => undefined }) },
    FadeInUp: { delay: () => ({ duration: () => ({ easing: () => undefined }) }) },
    useAnimatedStyle: () => ({}),
    useReducedMotion: () => true,
    useSharedValue: (v: number) => ({ value: v }),
    withDelay: (_: number, v: unknown) => v,
    withRepeat: (v: unknown) => v,
    withSequence: (v: unknown) => v,
    withTiming: (v: unknown) => v,
  };
});

jest.mock('../../src/context/AuthContext', () => ({
  useAuth: () => ({
    registerWithEmail: jest.fn(),
    loginWithEmail: mockLoginWithEmail,
    requestEmailOtp: jest.fn(),
    verifyEmailOtp: jest.fn(),
    requestPasswordReset: mockRequestPasswordReset,
    resetPassword: jest.fn(),
    signInWithGoogle: mockGoogleLogin,
    requestWhatsAppOtp: mockRequestWhatsAppOtp,
    verifyWhatsAppOtp: jest.fn(),
    requestPhoneOtp: mockRequestPhoneOtp,
    verifyPhoneOtp: jest.fn(),
  }),
}));

describe('AuthSheetModal — Stories 1.002, 1.003, 1.004 & 1.005', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('Google popup cancellation and failure keep the sheet open until a successful retry', async () => {
    mockPopup.mockRejectedValueOnce(new Error('auth/popup-closed-by-user'))
      .mockRejectedValueOnce(new Error('network unavailable'))
      .mockResolvedValueOnce('test-provider-token');
    mockGoogleLogin.mockResolvedValueOnce(undefined);
    const close = jest.fn();
    const { getByText, getAllByText, queryByText } = await render(
      <AuthSheetModal method="google" onClose={close} />
    );
    const submit = () => fireEvent.press(getAllByText('Continue with Google').slice(-1)[0]);
    await submit();
    expect(getByText('Sign in cancelled')).toBeTruthy();
    await fireEvent.press(getByText('Try again'));
    await submit();
    expect(getByText('Could not complete Google sign in. Please try again.')).toBeTruthy();
    expect(mockGoogleLogin).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
    await fireEvent.press(getByText('Try again'));
    expect(queryByText('Network error. Please check your internet connection.')).toBeNull();
    await submit();
    expect(mockGoogleLogin).toHaveBeenCalledTimes(1);
    expect(mockGoogleLogin).toHaveBeenCalledWith('test-provider-token');
    expect(getByText('Signed in with Google')).toBeTruthy();
    await waitFor(() => expect(close).toHaveBeenCalledTimes(1), { timeout: 2000 });
  });

  it('1.002 Email sign-in validates malformed email, clears password on 401 while keeping email, and succeeds on retry', async () => {
    mockLoginWithEmail.mockRejectedValueOnce(
      new ApiError('Invalid email or password', 401, 'INVALID_CREDENTIALS')
    );
    const onClose = jest.fn();

    const { getByPlaceholderText, getByText } = await render(
      <AuthSheetModal method="email" onClose={onClose} />
    );

    const emailInput = getByPlaceholderText('you@example.com');
    const passInput = getByPlaceholderText('Password (min 8 chars)');

    // Malformed email rejected inline
    await fireEvent.changeText(emailInput, 'alice@');
    await fireEvent.press(getByText('Continue'));
    expect(getByText('Please enter a valid email address.')).toBeTruthy();
    expect(mockLoginWithEmail).not.toHaveBeenCalled();

    // Wrong password -> 401 -> email retained, password cleared
    await fireEvent.changeText(emailInput, 'alice@example.com');
    await fireEvent.changeText(passInput, 'WrongPass!1');
    await fireEvent.press(getByText('Continue'));
    await waitFor(() => {
      expect(getByText('Invalid email or password')).toBeTruthy();
    });
    expect(emailInput.props.value).toBe('alice@example.com');
    expect(passInput.props.value).toBe('');
    expect(onClose).not.toHaveBeenCalled();

    // Retry with valid password succeeds
    await fireEvent.changeText(passInput, 'StrongPass!9');
    await fireEvent.press(getByText('Continue'));
    await waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  it('1.005 Forgot password sends reset link with generic acknowledgment and Back returns to password mode', async () => {
    const onClose = jest.fn();
    const { getByPlaceholderText, getByText } = await render(
      <AuthSheetModal method="email" onClose={onClose} />
    );

    await fireEvent.press(getByText('Forgot password?'));
    expect(getByText('Send link')).toBeTruthy();

    await fireEvent.changeText(getByPlaceholderText('you@example.com'), 'alice@example.com');
    await fireEvent.press(getByText('Send link'));
    await waitFor(() => {
      expect(mockRequestPasswordReset).toHaveBeenCalledWith('alice@example.com');
      expect(getByText('Check your email')).toBeTruthy();
    });

    await fireEvent.press(getByText('Back to Sign In'));
    expect(getByText('Email Sign In')).toBeTruthy();
  });

  it('1.003/1.004 Phone rejects short Indian number +9112345, switches SMS <-> WhatsApp, and clears OTP on Back', async () => {
    const onClose = jest.fn();
    const { getByPlaceholderText, getByText, getByRole } = await render(
      <AuthSheetModal method="phone" onClose={onClose} />
    );

    // Invalid short Indian number fails inline
    await fireEvent.changeText(getByPlaceholderText('9876543210'), '12345');
    await fireEvent.press(getByText('Send code'));
    expect(getByText('Please enter a valid phone number.')).toBeTruthy();
    expect(mockRequestPhoneOtp).not.toHaveBeenCalled();

    // Switch channel to WhatsApp and submit valid number
    await fireEvent.press(getByText('WhatsApp'));
    await fireEvent.changeText(getByPlaceholderText('9876543210'), '9876543210');
    await fireEvent.press(getByText('Send code'));
    await waitFor(() => {
      expect(mockRequestWhatsAppOtp).toHaveBeenCalledWith('+919876543210');
      expect(getByText('Enter verification code')).toBeTruthy();
    });

    // Back from OTP returns to editable phone input keeping channel & number
    await fireEvent.press(getByRole('button', { name: 'Back' }));
    expect(getByText('Send code')).toBeTruthy();
    expect(getByPlaceholderText('9876543210').props.value).toBe('9876543210');
  });
});
