import React from 'react';
import { Pressable, Text } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { AuthProvider, useAuth } from '../../src/context/AuthContext';
import { ApiError } from '../../src/services/apiClient';

const mockGetTokens = jest.fn(async () => ({
  accessToken: 'stored-access',
  refreshToken: 'stored-refresh',
}));
const mockClearTokens = jest.fn(async () => {});
const mockClearPendingOtpChallenge = jest.fn(async () => {});
const mockClearPhoneAuthDraft = jest.fn(async () => {});
const mockGetProfile = jest.fn(async (_id: string) => null);
const mockFetchCurrentUser = jest.fn(async () => ({
  id: 'u-recover-1',
  displayName: 'Alice',
  onboardingStep: 'NONE' as const,
  isProfileComplete: false,
  isOnboardingComplete: false,
  isPhotoVerified: false,
  isAgeVerified: false,
}));

jest.mock('../../src/config/firebase', () => ({
  signOutFirebaseAndGoogle: jest.fn(async () => {}),
}));

jest.mock('../../src/services/authStorage', () => ({
  authStorage: {
    getTokens: () => mockGetTokens(),
    clearTokens: () => mockClearTokens(),
    getProfile: (id: string) => mockGetProfile(id),
    saveProfile: jest.fn(async () => {}),
    clearPendingOtpChallenge: () => mockClearPendingOtpChallenge(),
    clearPhoneAuthDraft: () => mockClearPhoneAuthDraft(),
  },
}));

jest.mock('../../src/services/authApi', () => ({
  authApi: {
    fetchCurrentUser: () => mockFetchCurrentUser(),
    logout: jest.fn(async () => {}),
  },
}));

function StatusProbe() {
  const { isAuthenticated, isLoading, user, authStatus, retryBootstrap, logout } = useAuth();
  if (isLoading) return <Text>LOADING</Text>;
  return (
    <>
      <Text>{isAuthenticated ? `AUTH:${user?.id}` : `UNAUTH:${authStatus}`}</Text>
      <Pressable onPress={retryBootstrap}>
        <Text>RETRY_BOOTSTRAP</Text>
      </Pressable>
      <Pressable onPress={() => void logout()}>
        <Text>LOGOUT_NOW</Text>
      </Pressable>
    </>
  );
}

describe('AuthProvider bootstrap recovery — RC-01, P2-FINAL-02 & A-04', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockFetchCurrentUser.mockReset();
    mockFetchCurrentUser.mockResolvedValue({
      id: 'u-recover-1',
      displayName: 'Alice',
      onboardingStep: 'NONE' as const,
      isProfileComplete: false,
      isOnboardingComplete: false,
      isPhotoVerified: false,
      isAgeVerified: false,
    });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('preserves stored tokens on startup HTTP 503 and does not display protected state', async () => {
    mockFetchCurrentUser.mockRejectedValueOnce(
      new ApiError('Service unavailable', 503, 'SERVICE_UNAVAILABLE')
    );

    const { getByText } = await render(
      <AuthProvider>
        <StatusProbe />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(getByText('UNAUTH:unavailable')).toBeTruthy();
    });
    expect(mockClearTokens).not.toHaveBeenCalled();
  });

  it('recovers automatically via bounded server-only retry without online event or reload (A-04)', async () => {
    jest.useFakeTimers();
    mockFetchCurrentUser
      .mockRejectedValueOnce(new ApiError('Service unavailable', 503, 'SERVICE_UNAVAILABLE'))
      .mockResolvedValueOnce({
        id: 'u-recover-1',
        displayName: 'Alice',
        onboardingStep: 'NONE' as const,
        isProfileComplete: false,
        isOnboardingComplete: false,
        isPhotoVerified: false,
        isAgeVerified: false,
      });

    const { getByText } = await render(
      <AuthProvider>
        <StatusProbe />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(getByText('UNAUTH:unavailable')).toBeTruthy();
    });
    expect(mockFetchCurrentUser).toHaveBeenCalledTimes(1);

    // Advance past the first 2000ms bounded retry delay with NO online event or reload
    await act(async () => {
      jest.advanceTimersByTime(2050);
    });

    await waitFor(() => {
      expect(getByText('AUTH:u-recover-1')).toBeTruthy();
    });
    expect(mockFetchCurrentUser).toHaveBeenCalledTimes(2);
    expect(mockClearTokens).not.toHaveBeenCalled();
  });

  it('supports manual retryBootstrap when unavailable (A-04)', async () => {
    mockFetchCurrentUser
      .mockRejectedValueOnce(new ApiError('Service unavailable', 503, 'SERVICE_UNAVAILABLE'))
      .mockResolvedValueOnce({
        id: 'u-recover-1',
        displayName: 'Alice',
        onboardingStep: 'NONE' as const,
        isProfileComplete: false,
        isOnboardingComplete: false,
        isPhotoVerified: false,
        isAgeVerified: false,
      });

    const { getByText } = await render(
      <AuthProvider>
        <StatusProbe />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(getByText('UNAUTH:unavailable')).toBeTruthy();
    });

    await fireEvent.press(getByText('RETRY_BOOTSTRAP'));

    await waitFor(() => {
      expect(getByText('AUTH:u-recover-1')).toBeTruthy();
    });
    expect(mockFetchCurrentUser).toHaveBeenCalledTimes(2);
  });

  it('cancels unavailable retry state and clears OTP draft on explicit logout', async () => {
    mockFetchCurrentUser.mockRejectedValueOnce(
      new ApiError('Service unavailable', 503, 'SERVICE_UNAVAILABLE')
    );

    const { getByText } = await render(
      <AuthProvider>
        <StatusProbe />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(getByText('UNAUTH:unavailable')).toBeTruthy();
    });

    await fireEvent.press(getByText('LOGOUT_NOW'));

    await waitFor(() => {
      expect(getByText('UNAUTH:unauthenticated')).toBeTruthy();
    });
    expect(mockClearPendingOtpChallenge).toHaveBeenCalledTimes(1);
    expect(mockClearPhoneAuthDraft).toHaveBeenCalledTimes(1);
  });

  it('clears stored tokens on terminal startup 401', async () => {
    mockFetchCurrentUser.mockRejectedValueOnce(
      new ApiError('Session expired', 401, 'SESSION_EXPIRED')
    );

    const { getByText } = await render(
      <AuthProvider>
        <StatusProbe />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(getByText('UNAUTH:unauthenticated')).toBeTruthy();
    });
    expect(mockClearTokens).toHaveBeenCalledTimes(1);
  });
});
