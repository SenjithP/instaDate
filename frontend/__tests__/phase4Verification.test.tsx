import React from 'react';
import { afterEach, describe, expect, jest, test } from '@jest/globals';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import { Camera } from 'expo-camera';
import { AgeAssuranceScreen } from '../src/screens/AgeAssuranceScreen';
import { CameraPermissionScreen } from '../src/screens/CameraPermissionScreen';
import { VerificationAppealScreen } from '../src/screens/VerificationAppealScreen';
import { VerificationFailedScreen } from '../src/screens/VerificationFailedScreen';
import { VerificationStatusScreen } from '../src/screens/VerificationStatusScreen';
import { VerifiedScreen } from '../src/screens/VerifiedScreen';
import { authApi } from '../src/services/authApi';
import { resolveAuthenticatedEntryRoute } from '../src/utils/communityRulesFlow';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

jest.mock('expo-linear-gradient', () => ({
  LinearGradient: ({ children }: { children?: React.ReactNode }) => children ?? null,
}));

jest.mock('react-native-reanimated', () => {
  const RN = jest.requireActual('react-native') as typeof import('react-native');
  const chainable = {
    delay: () => chainable,
    duration: () => chainable,
    easing: () => chainable,
  };
  return {
    __esModule: true,
    default: {
      View: RN.View,
      Text: RN.Text,
      Image: RN.Image,
    },
    Easing: {
      inOut: () => () => 0,
      out: () => () => 0,
      cubic: () => 0,
      sine: () => 0,
    },
    FadeIn: chainable,
    FadeInDown: chainable,
    FadeInUp: chainable,
    ZoomIn: chainable,
    useAnimatedStyle: () => ({}),
    useReducedMotion: () => false,
    useSharedValue: (v: number) => ({ value: v, set: jest.fn(), get: () => v }),
    withDelay: (_d: number, v: unknown) => v,
    withRepeat: (v: unknown) => v,
    withSequence: (...args: unknown[]) => args[0],
    withSpring: (v: unknown) => v,
    withTiming: (v: unknown) => v,
  };
});

jest.mock('../src/components/MediaPromptsBackground', () => ({
  MediaPromptsBackground: () => null,
}));

const mockRequestAgeLibrary = jest.fn<() => Promise<{ granted: boolean }>>();
const mockLaunchAgeLibrary = jest.fn<() => Promise<{ canceled: boolean; assets?: { uri: string; base64: string }[] }>>();

jest.mock('expo-image-picker', () => ({
  CameraType: { front: 'front', back: 'back' },
  requestMediaLibraryPermissionsAsync: () => mockRequestAgeLibrary(),
  launchImageLibraryAsync: () => mockLaunchAgeLibrary(),
  requestCameraPermissionsAsync: jest.fn(),
  launchCameraAsync: jest.fn(),
}));

jest.mock('expo-camera', () => ({
  Camera: {
    getCameraPermissionsAsync: jest.fn(),
    requestCameraPermissionsAsync: jest.fn(),
  },
}));

afterEach(() => {
  cleanup();
  jest.restoreAllMocks();
});

describe('Phase 4 — Identity & Age Verification Components (1.013–1.019)', () => {
  test('1.013 CameraPermissionScreen handles denial and settings recovery', async () => {
    const onGranted = jest.fn();
    (Camera.getCameraPermissionsAsync as unknown as jest.Mock<() => Promise<{ granted: boolean; status: string; canAskAgain: boolean }>>).mockResolvedValue({
      granted: false,
      status: 'denied',
      canAskAgain: false,
    });

    const screen = await render(
      <CameraPermissionScreen onPermissionGranted={onGranted} />
    );

    await waitFor(() => {
      expect(screen.getByTestId('camera-permission-denied')).toBeTruthy();
      expect(screen.getByTestId('camera-permission-settings')).toBeTruthy();
    });
    expect(onGranted).not.toHaveBeenCalled();

    // Simulate user returning after granting in settings
    (Camera.getCameraPermissionsAsync as unknown as jest.Mock<() => Promise<{ granted: boolean; status: string; canAskAgain: boolean }>>).mockResolvedValue({
      granted: true,
      status: 'granted',
      canAskAgain: true,
    });
    await fireEvent.press(screen.getByTestId('camera-permission-refresh'));

    await waitFor(() => {
      expect(onGranted).toHaveBeenCalledTimes(1);
    });
  });

  test('1.015 AgeAssuranceScreen requires consent and fails closed on provider error', async () => {
    mockRequestAgeLibrary.mockResolvedValueOnce({ granted: true });
    mockLaunchAgeLibrary.mockResolvedValueOnce({
      canceled: false,
      assets: [{ uri: 'file:///id-card.jpg', base64: 'ZmFrZS1pZC1iYXNlNjQ=' }],
    });
    const onSessionStarted = jest.fn();
    const createSpy = jest
      .spyOn(authApi, 'createAgeVerificationSession')
      .mockRejectedValue(
        new Error('Age verification provider (Didit) is not configured.')
      );

    const screen = await render(
      <AgeAssuranceScreen onSessionStarted={onSessionStarted} />
    );

    // Must require both government ID upload and consent before enabling submit
    expect(screen.getByTestId('age-assurance-submit').props.accessibilityState.disabled).toBe(true);
    await fireEvent.press(screen.getByTestId('age-capture-library'));
    await fireEvent.press(screen.getByTestId('age-consent-checkbox'));
    await waitFor(() => {
      expect(screen.getByTestId('age-assurance-submit').props.accessibilityState.disabled).toBe(false);
    });

    await fireEvent.press(screen.getByTestId('age-assurance-submit'));

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('age-assurance-error')).toBeTruthy();
    });
    expect(onSessionStarted).not.toHaveBeenCalled();
  });

  test('1.016 VerificationStatusScreen renders PENDING and transitions on APPROVED', async () => {
    const onApproved = jest.fn<() => void>();
    const onRejected = jest.fn();
    const onUnderage = jest.fn();

    jest.spyOn(authApi, 'fetchVerificationStatus').mockResolvedValueOnce({
      selfieStatus: 'APPROVED',
      ageStatus: 'PENDING',
      overallStatus: 'PENDING',
      isPhotoVerified: true,
      isAgeVerified: false,
      isUnderageBlocked: false,
      onboardingStep: 'VERIFIED_COMPLETED',
      isOnboardingComplete: false,
      failureReason: null,
      canRetry: false,
      canAppeal: false,
      appeal: null,
    });

    const screen = await render(
      <VerificationStatusScreen
        onApproved={onApproved}
        onRejected={onRejected}
        onUnderageBlocked={onUnderage}
      />
    );

    await waitFor(() => {
      expect(screen.getByTestId('verification-status-card')).toBeTruthy();
    });
    expect(onApproved).not.toHaveBeenCalled();

    jest.spyOn(authApi, 'fetchVerificationStatus').mockResolvedValueOnce({
      selfieStatus: 'APPROVED',
      ageStatus: 'APPROVED',
      overallStatus: 'APPROVED',
      isPhotoVerified: true,
      isAgeVerified: true,
      isUnderageBlocked: false,
      onboardingStep: 'VERIFIED_COMPLETED',
      isOnboardingComplete: false,
      failureReason: null,
      canRetry: false,
      canAppeal: false,
      appeal: null,
    });

    await fireEvent.press(screen.getByTestId('verification-check-status'));

    await waitFor(() => {
      expect(onApproved).toHaveBeenCalledTimes(1);
    });
  });

  test('1.017 VerificationFailedScreen shows plain-English reason and alternate ID option', async () => {
    const onRetrySelfie = jest.fn();
    const onTryGovId = jest.fn();
    const onAppeal = jest.fn();

    jest.spyOn(authApi, 'fetchVerificationStatus').mockResolvedValue({
      selfieStatus: 'REJECTED',
      ageStatus: 'NOT_STARTED',
      overallStatus: 'REJECTED',
      isPhotoVerified: false,
      isAgeVerified: false,
      isUnderageBlocked: false,
      onboardingStep: 'MEDIA_PROMPTS_COMPLETED',
      isOnboardingComplete: false,
      failureReason: 'Lighting was too dim to match your face.',
      canRetry: true,
      canAppeal: true,
      appeal: null,
    });

    const screen = await render(
      <VerificationFailedScreen
        onRetrySelfie={onRetrySelfie}
        onTryGovernmentId={onTryGovId}
        onAppeal={onAppeal}
      />
    );

    await waitFor(() => {
      expect(screen.getByTestId('verification-failure-reason')).toBeTruthy();
    });
    await fireEvent.press(screen.getByTestId('verification-alt-govtid'));
    expect(onTryGovId).toHaveBeenCalledTimes(1);
  });

  test('1.018 VerificationAppealScreen validates reason, preserves input on failure, and submits', async () => {
    const onSubmitted = jest.fn();
    const onBack = jest.fn();

    const submitSpy = jest
      .spyOn(authApi, 'submitVerificationAppeal')
      .mockRejectedValueOnce(new Error('Network error'))
      .mockResolvedValueOnce({
        recordId: 'rec-1',
        status: 'APPEALED',
        submittedAt: new Date().toISOString(),
        targetReviewHours: 24,
      });

    const screen = await render(
      <VerificationAppealScreen onAppealSubmitted={onSubmitted} onBack={onBack} />
    );

    await fireEvent.changeText(
      screen.getByTestId('appeal-reason-input'),
      'My room lighting was dim during selfie verification.'
    );
    await fireEvent.press(screen.getByTestId('appeal-submit-button'));

    await waitFor(() => {
      expect(screen.getByTestId('appeal-error')).toBeTruthy();
    });
    expect(onSubmitted).not.toHaveBeenCalled();

    // Retry preserves text and succeeds
    await fireEvent.press(screen.getByTestId('appeal-submit-button'));
    await waitFor(() => {
      expect(submitSpy).toHaveBeenCalledTimes(2);
      expect(onSubmitted).toHaveBeenCalledTimes(1);
    });
  });

  test('1.019 VerifiedScreen displays safety disclaimer and completes onboarding on Enter app', async () => {
    const onEnterApp = jest.fn<() => void>();
    const completeSpy = jest
      .spyOn(authApi, 'completeVerifiedOnboarding')
      .mockResolvedValue({
        isOnboardingComplete: true,
        onboardingStep: 'ONBOARDING_COMPLETED',
        isPhotoVerified: true,
        isAgeVerified: true,
      });

    const screen = await render(<VerifiedScreen onEnterApp={onEnterApp} />);

    expect(screen.getByTestId('verified-safety-disclaimer')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('verified-enter-app'));

    await waitFor(() => {
      expect(completeSpy).toHaveBeenCalledTimes(1);
      expect(onEnterApp).toHaveBeenCalledTimes(1);
    });
  });

  test('resolveAuthenticatedEntryRoute enforces Phase 4 progression cleanly', () => {
    expect(
      resolveAuthenticatedEntryRoute({
        user: { communityRulesAcceptedAt: '2026-01-01T00:00:00Z', isAgeVerified: false },
        isOnboardingComplete: false,
        isPhotoVerified: false,
        onboardingStep: 'MEDIA_PROMPTS_COMPLETED',
      })
    ).toBe('/camera-permission');

    expect(
      resolveAuthenticatedEntryRoute({
        user: { communityRulesAcceptedAt: '2026-01-01T00:00:00Z', isAgeVerified: false },
        isOnboardingComplete: false,
        isPhotoVerified: true,
        onboardingStep: 'VERIFIED_COMPLETED',
      })
    ).toBe('/age-assurance');

    expect(
      resolveAuthenticatedEntryRoute({
        user: { communityRulesAcceptedAt: '2026-01-01T00:00:00Z', isAgeVerified: true },
        isOnboardingComplete: false,
        isPhotoVerified: true,
        onboardingStep: 'VERIFIED_COMPLETED',
      })
    ).toBe('/verified');
  });
});
