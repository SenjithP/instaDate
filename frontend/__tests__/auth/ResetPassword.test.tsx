import React from 'react';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import ResetPasswordRoute from '../../src/app/reset-password';
import { ApiError } from '../../src/services/apiClient';

const mockReplace = jest.fn();
const mockValidateToken = jest.fn(async (_t: string) => ({ valid: true as const }));
const mockResetPassword = jest.fn(async (_t: string, _p: string, _c?: string) => ({
  reset: true as const,
  requiresSignIn: true as const,
}));
let mockParams: { token?: string } = { token: 'valid-token-1234567890' };

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('expo-linear-gradient', () => ({
  LinearGradient: ({ children }: { children?: React.ReactNode }) => children ?? null,
}));

jest.mock('expo-router', () => ({
  router: {
    replace: (...args: unknown[]) => mockReplace(...args),
    push: jest.fn(),
  },
  useLocalSearchParams: () => mockParams,
}));

jest.mock('../../src/services/authApi', () => ({
  authApi: {
    validatePasswordResetToken: (t: string) => mockValidateToken(t),
  },
}));

jest.mock('../../src/context/AuthContext', () => ({
  useAuth: () => ({
    resetPassword: (t: string, p: string, c?: string) => mockResetPassword(t, p, c),
  }),
}));

describe('ResetPasswordRoute — Story 1.006', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockParams = { token: 'valid-token-1234567890' };
  });

  it('validates reset link on mount, rejects password mismatch, saves valid password, and routes to Email sign-in', async () => {
    const { getByPlaceholderText, getByText } = await render(<ResetPasswordRoute />);

    await waitFor(() => {
      expect(mockValidateToken).toHaveBeenCalledWith('valid-token-1234567890');
      expect(getByText('Save password')).toBeTruthy();
    });

    await fireEvent.changeText(getByPlaceholderText('New password (min 8 chars)'), 'NewStrong!1');
    await fireEvent.changeText(getByPlaceholderText('Confirm new password'), 'Mismatch!2');
    await fireEvent.press(getByText('Save password'));
    expect(getByText('Passwords do not match.')).toBeTruthy();
    expect(mockResetPassword).not.toHaveBeenCalled();

    await fireEvent.changeText(getByPlaceholderText('Confirm new password'), 'NewStrong!1');
    await fireEvent.press(getByText('Save password'));
    await waitFor(() => {
      expect(mockResetPassword).toHaveBeenCalledWith(
        'valid-token-1234567890',
        'NewStrong!1',
        'NewStrong!1'
      );
      expect(getByText('Back to Sign In')).toBeTruthy();
    });

    await fireEvent.press(getByText('Back to Sign In'));
    expect(mockReplace).toHaveBeenCalledWith('/?authMethod=email&emailMode=password');
  });

  it('expired or invalid token hides form and links directly to Forgot password (1.005)', async () => {
    mockValidateToken.mockRejectedValueOnce(
      new ApiError('Link expired', 400, 'RESET_TOKEN_INVALID_OR_EXPIRED')
    );

    const { getByText } = await render(<ResetPasswordRoute />);
    await waitFor(() => {
      expect(getByText('Request a new link')).toBeTruthy();
    });

    await fireEvent.press(getByText('Request a new link'));
    expect(mockReplace).toHaveBeenCalledWith('/?authMethod=email&emailMode=forgot');
  });
});
