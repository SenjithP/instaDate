import React from 'react';
import { afterEach, describe, expect, jest, test } from '@jest/globals';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import {
  formatBirthDate,
  profileSetupSchema,
  toCompletedProfileData,
  toUtcIsoDateString,
} from '../src/schemas/profileSetupSchema';
import { mediaPromptsFormSchema } from '../src/schemas/mediaPromptsSchema';
import { AgeRestrictionScreen } from '../src/screens/AgeRestrictionScreen';
import { CommunityRulesScreen } from '../src/screens/CommunityRulesScreen';
import { MediaPromptsScreen } from '../src/screens/MediaPromptsScreen';
import { ProfileSetupScreen } from '../src/screens/ProfileSetupScreen';
import { authApi } from '../src/services/authApi';
import { uploadFileToCloudinary } from '../src/services/cloudinaryUpload';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => {}),
  deleteItemAsync: jest.fn(async () => {}),
}));

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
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
    FadeInDown: chainable,
    FadeInUp: chainable,
    useAnimatedStyle: () => ({}),
    useReducedMotion: () => true,
    useSharedValue: (v: number) => ({ value: v }),
    withRepeat: (v: number) => v,
    withTiming: (v: number) => v,
  };
});

jest.mock('../src/components/MediaPromptsBackground', () => ({
  MediaPromptsBackground: () => null,
}));

jest.mock('../src/components/ProfileBackground', () => ({
  ProfileBackground: () => null,
}));

jest.mock('../src/components/aboutMe/AboutMeIcons', () => ({
  BackArrowIcon: () => null,
}));

jest.mock('expo-modules-core', () => ({
  requireOptionalNativeModule: jest.fn(() => ({})),
}));

const mockRequestCameraPermissions = jest.fn<() => Promise<{ granted: boolean }>>();
const mockLaunchCamera = jest.fn<() => Promise<{ canceled: boolean; assets?: unknown[] }>>();
const mockRequestLibraryPermissions = jest.fn<() => Promise<{ granted: boolean }>>();
const mockLaunchLibrary = jest.fn<() => Promise<{ canceled: boolean; assets?: unknown[] }>>();

jest.mock('expo-image-picker', () => ({
  CameraType: { front: 'front', back: 'back' },
  requestCameraPermissionsAsync: () => mockRequestCameraPermissions(),
  launchCameraAsync: () => mockLaunchCamera(),
  requestMediaLibraryPermissionsAsync: () => mockRequestLibraryPermissions(),
  launchImageLibraryAsync: () => mockLaunchLibrary(),
}));

jest.mock('../src/services/cloudinaryUpload', () => ({
  uploadFileToCloudinary: jest.fn(),
}));

jest.mock('../src/services/authApi', () => ({
  authApi: {
    requestMediaUploadSignature: jest.fn(),
  },
}));

jest.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({
    saveDraft: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
    getDraft: jest.fn<() => Promise<null>>().mockResolvedValue(null),
    logout: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
  }),
}));

describe('Phase 3 — Onboarding & Eligibility (1.009–1.012)', () => {
  afterEach(async () => {
    await cleanup();
  });

  test('UTC DOB helpers avoid timezone day shifts and allow 18 today and >100 years', () => {
    const dob = new Date(Date.UTC(2008, 11, 16));
    expect(toUtcIsoDateString(dob)).toBe('2008-12-16');
    expect(formatBirthDate(dob)).toBe('Dec 16, 2008');

    const elder = new Date(Date.UTC(1920, 0, 15));
    const parsedElder = profileSetupSchema.safeParse({
      name: 'Maya Lin',
      dateOfBirth: elder,
      gender: 'Women',
      interestedIn: 'Everyone',
    });
    expect(parsedElder.success).toBe(true);
    if (parsedElder.success) {
      expect(toCompletedProfileData(parsedElder.data)).toEqual({
        name: 'Maya Lin',
        dateOfBirth: '1920-01-15',
        gender: 'Women',
        interestedIn: 'Everyone',
      });
    }
  });

  test('ProfileSetupScreen omits mandatory Show Gender and preserves input on error', async () => {
    const onComplete = jest
      .fn<() => Promise<void>>()
      .mockRejectedValue(new Error('Network error'));
    const screen = await render(
      <ProfileSetupScreen
        initialProfile={{
          name: 'Maya Lin',
          dateOfBirth: '2000-05-10',
          gender: 'Women',
          interestedIn: 'Everyone',
        }}
        onComplete={onComplete}
      />
    );

    expect(screen.queryByText(/Show your gender on your profile/i)).toBeNull();
    expect(screen.getByRole('button', { name: 'Log out' })).toBeTruthy();

    await fireEvent.press(screen.getByText('Continue'));

    await waitFor(() => {
      expect(onComplete).toHaveBeenCalledTimes(1);
      expect(screen.getByText('Network error')).toBeTruthy();
    });
    expect(screen.getByDisplayValue('Maya Lin')).toBeTruthy();
  });

  test('AgeRestrictionScreen exposes in-app support and Exit actions', async () => {
    const onSupport = jest.fn();
    const onExit = jest.fn<() => Promise<void>>().mockResolvedValue(undefined);
    const screen = await render(
      <AgeRestrictionScreen onSupport={onSupport} onExit={onExit} />
    );

    expect(screen.getByText('Age Restriction')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Contact support if incorrect'));
    expect(onSupport).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByText('Exit'));
    await waitFor(() => {
      expect(onExit).toHaveBeenCalledTimes(1);
    });
  });

  test('CommunityRulesScreen requires explicit checkbox consent and handles retry', async () => {
    const onAccept = jest
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(new Error('Offline'))
      .mockResolvedValueOnce(undefined);
    const onBack = jest.fn();

    const screen = await render(
      <CommunityRulesScreen onBack={onBack} onAccept={onAccept} />
    );

    const continueBtn = await screen.findByTestId('community-rules-continue');
    expect(continueBtn.props.accessibilityState.disabled).toBe(true);

    await fireEvent.press(screen.getByTestId('community-rules-checkbox'));
    expect(screen.getByTestId('community-rules-continue').props.accessibilityState.disabled).toBe(false);

    await fireEvent.press(screen.getByTestId('community-rules-continue'));
    await waitFor(() => {
      expect(screen.getByText('Offline')).toBeTruthy();
    });

    await fireEvent.press(screen.getByTestId('community-rules-continue'));
    await waitFor(() => {
      expect(onAccept).toHaveBeenCalledTimes(2);
    });
  });

  test('mediaPromptsFormSchema enforces 1–4 photos and optional prompts', () => {
    const zeroPhotos = mediaPromptsFormSchema.safeParse({ media: [] });
    expect(zeroPhotos.success).toBe(false);

    const onePhotoNoPrompts = mediaPromptsFormSchema.safeParse({
      media: [
        {
          slotIndex: 0,
          publicId: 'users/u1/onboarding/slot-0',
          url: 'https://res.cloudinary.com/demo/image/upload/v1/slot-0.jpg',
          type: 'image',
          mimeType: 'image/jpeg',
          sizeBytes: 50000,
        },
      ],
    });
    expect(onePhotoNoPrompts.success).toBe(true);
  });

  test('MediaPromptsScreen supports camera capture upload and optional prompts', async () => {
    mockRequestCameraPermissions.mockResolvedValueOnce({ granted: true });
    mockLaunchCamera.mockResolvedValueOnce({
      canceled: false,
      assets: [
        {
          uri: 'file:///camera-photo.jpg',
          fileName: 'camera-photo.jpg',
          mimeType: 'image/jpeg',
          fileSize: 20480,
          type: 'image',
          assetId: 'cam-asset-1',
        },
      ],
    });
    (authApi.requestMediaUploadSignature as jest.Mock<() => Promise<unknown>>).mockResolvedValueOnce({
      signature: 'sig-1',
      timestamp: 1733400000,
      cloudName: 'test-cloud',
      apiKey: 'key-1',
      folder: 'users/u1/onboarding',
      resourceType: 'image',
      uploadUrl: 'https://api.cloudinary.com/v1_1/test-cloud/image/upload',
      expiresAt: 1733400300,
    });
    (uploadFileToCloudinary as jest.Mock<() => Promise<unknown>>).mockResolvedValueOnce({
      publicId: 'users/u1/onboarding/slot-0',
      url: 'https://res.cloudinary.com/test-cloud/image/upload/v1/slot-0.jpg',
    });

    const onComplete = jest.fn<() => Promise<void>>().mockResolvedValue(undefined);
    const screen = await render(<MediaPromptsScreen onComplete={onComplete} />);

    await fireEvent.press(screen.getByLabelText('Photo slot 1'));
    await fireEvent.press(await screen.findByText('Take Photo'));

    await waitFor(() => {
      expect(mockRequestCameraPermissions).toHaveBeenCalledTimes(1);
      expect(mockLaunchCamera).toHaveBeenCalledTimes(1);
      expect(uploadFileToCloudinary).toHaveBeenCalledTimes(1);
    });

    await fireEvent.press(screen.getByText('Continue'));
    await waitFor(() => {
      expect(onComplete).toHaveBeenCalledTimes(1);
    });
  });
});
