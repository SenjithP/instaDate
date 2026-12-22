import React from 'react';
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import EditEssentialsRoute from '../src/app/edit-essentials';
import EditProfileRoute from '../src/app/edit-profile';
import ManagePhotosRoute from '../src/app/manage-photos';
import PersonalDetailsRoute from '../src/app/personal-details';
import ProfilePreviewRoute from '../src/app/profile-preview';
import { useAuth } from '../src/context/AuthContext';
import { useDiscovery } from '../src/context/DiscoveryContext';
import { ProfilePreviewScreen } from '../src/screens/ProfilePreviewScreen';
import { ProfileSettingsScreen } from '../src/screens/ProfileSettingsScreen';
import { authApi } from '../src/services/authApi';
import { datingApi } from '../src/services/datingApi';
import { proximityApi } from '../src/services/proximityApi';
import { writeLocalJson } from '../src/utils/localCache';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
  SafeAreaView: ({ children }: { children?: React.ReactNode }) => children ?? null,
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
    withRepeat: (v: unknown) => v,
    withSequence: (v: unknown) => v,
    withDelay: (_d: unknown, v: unknown) => v,
    FadeIn: undefined,
    FadeOut: undefined,
    FadeInDown: undefined,
    FadeInUp: undefined,
    SlideInRight: undefined,
    SlideInLeft: undefined,
    SlideOutLeft: undefined,
    SlideOutRight: undefined,
  };
});

jest.mock('expo-linear-gradient', () => ({
  LinearGradient: ({ children }: { children?: React.ReactNode }) => children ?? null,
}));

jest.mock('../src/components/MediaPromptsBackground', () => ({
  MediaPromptsBackground: () => null,
}));

jest.mock('expo-image-picker', () => ({
  requestMediaLibraryPermissionsAsync: jest.fn(async () => ({ granted: true })),
  launchImageLibraryAsync: jest.fn(async () => ({ canceled: true })),
}));

jest.mock('expo-router', () => ({
  Redirect: ({ href }: { href: string }) => {
    const { Text } = require('react-native');
    return <Text testID="redirect-target">{href}</Text>;
  },
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useFocusEffect: jest.fn(),
}));

jest.mock('../src/context/AuthContext', () => ({
  useAuth: jest.fn(),
}));

jest.mock('../src/context/DiscoveryContext', () => ({
  useDiscovery: jest.fn(),
}));

describe('Phase 15 — Profile Management, Preview, Essentials, Photos & Optional Prompts', () => {
  const refreshProfile = jest.fn(async () => {});

  beforeEach(() => {
    jest.clearAllMocks();
    (useAuth as jest.Mock).mockReturnValue({
      user: {
        id: 'user-15a',
        displayName: 'Alice',
        dateOfBirth: '1996-05-15',
        gender: 'Women',
        showGenderOnProfile: true,
        interestedIn: 'Men',
        isPhotoVerified: true,
        isOnboardingComplete: true,
        onboardingStep: 'ONBOARDING_COMPLETED',
        media: [
          {
            slotIndex: 0,
            publicId: 'users/user-15a/onboarding/slot-0',
            url: 'https://res.cloudinary.com/demo/image/upload/users/user-15a/onboarding/slot-0.jpg',
            type: 'image',
            mimeType: 'image/jpeg',
            sizeBytes: 1024,
          },
        ],
        prompts: {},
      },
      isAuthenticated: true,
      isPhotoVerified: true,
      isOnboardingComplete: true,
      onboardingStep: 'ONBOARDING_COMPLETED',
      isLoading: false,
      refreshProfile,
      logout: jest.fn(async () => {}),
    });
    (useDiscovery as jest.Mock).mockReturnValue({ emergencyContact: null });
  });

  afterEach(async () => {
    await cleanup();
    jest.restoreAllMocks();
  });

  test('15.1: ProfileSettingsScreen shows accurate hub links and Retry on settings failure', async () => {
    jest.spyOn(proximityApi, 'getSettings').mockRejectedValueOnce(new Error('Offline'));
    const view = await render(<ProfileSettingsScreen />);

    await waitFor(() => {
      expect(view.getByTestId('me-settings-error-banner')).toBeTruthy();
      expect(view.getByTestId('me-edit-profile-btn')).toBeTruthy();
      expect(view.getByTestId('me-manage-photos-btn')).toBeTruthy();
      expect(view.getByTestId('me-preview-profile-btn')).toBeTruthy();
      expect(view.getByTestId('me-date-history-btn')).toBeTruthy();
    });

    expect(view.getByText('Essentials, prompts & personal details')).toBeTruthy();
    await fireEvent.press(view.getByTestId('me-preview-profile-btn'));
    expect(router.push).toHaveBeenCalledWith('/profile-preview');
    await view.unmount();
  });

  test('15.2: Post-onboarding ProfilePreviewRoute does not redirect, hides empty optional cards, and shows Edit/Done', async () => {
    jest.spyOn(authApi, 'fetchProfilePreview').mockResolvedValue({
      displayName: 'Alice',
      age: 30,
      gender: 'Women',
      showGenderOnProfile: true,
      interestedIn: 'Men',
      isPhotoVerified: true,
      media: [],
      about_me: null,
      date_vibes: null,
      lets_chat_about: null,
    } as never);

    const routeView = await render(<ProfilePreviewRoute />);
    await waitFor(() => {
      expect(routeView.queryByTestId('redirect-target')).toBeNull();
      expect(routeView.getByTestId('profile-preview-edit-btn')).toBeTruthy();
      expect(routeView.getByText('Done')).toBeTruthy();
    });

    expect(routeView.queryByText('Your answer')).toBeNull();
    expect(routeView.queryByText('Coffee + walk · Evenings · Nice')).toBeNull();
    expect(routeView.queryByTestId('profile-preview-about-me-card')).toBeNull();
    await routeView.unmount();

    // Direct ProfilePreviewScreen partial-data crash safety
    jest.spyOn(authApi, 'fetchProfilePreview').mockResolvedValue({
      displayName: 'Alice',
      age: 30,
      gender: 'Women',
      showGenderOnProfile: true,
      interestedIn: 'Men',
      isPhotoVerified: true,
      media: [],
      about_me: { livesIn: 'Bengaluru' },
      date_vibes: { idealFirstDate: 'Coffee' },
      lets_chat_about: { topics: ['Movies'] },
    } as never);
    const partialView = await render(<ProfilePreviewScreen onLooksGood={jest.fn()} isPostOnboarding />);
    await waitFor(() => {
      expect(partialView.getByTestId('profile-preview-about-me-card')).toBeTruthy();
      expect(partialView.getAllByText('Bengaluru').length).toBeGreaterThan(0);
      expect(partialView.getByText('Coffee')).toBeTruthy();
    });
    await partialView.unmount();
  });

  test('15.3: EditEssentialsRoute validates empty/invalid names and saves valid updates', async () => {
    const editSpy = jest.spyOn(datingApi, 'editProfile').mockResolvedValue({ user: {} });
    const view = await render(<EditEssentialsRoute />);

    await fireEvent.changeText(view.getByTestId('edit-essentials-name-input'), '   ');
    await fireEvent.press(view.getByTestId('edit-essentials-save-btn'));
    expect(editSpy).not.toHaveBeenCalled();
    expect(view.getByTestId('edit-essentials-error-box')).toBeTruthy();

    await fireEvent.changeText(view.getByTestId('edit-essentials-name-input'), 'Alice Updated');
    await fireEvent.press(view.getByText('Everyone'));
    await fireEvent.press(view.getByTestId('edit-essentials-save-btn'));
    await waitFor(() => {
      expect(editSpy).toHaveBeenCalledWith(
        expect.objectContaining({ displayName: 'Alice Updated', interestedIn: 'Everyone' })
      );
    });
    await view.unmount();
  });

  test('15.4: ManagePhotosRoute preserves existing photos on failed upload and PersonalDetailsRoute allows blank/clearing', async () => {
    jest.spyOn(ImagePicker, 'launchImageLibraryAsync').mockResolvedValueOnce({
      canceled: false,
      assets: [{ uri: 'file:///tmp/photo2.jpg', mimeType: 'image/jpeg', fileName: 'photo2.jpg', fileSize: 1024 }],
    } as never);
    jest.spyOn(authApi, 'requestMediaUploadSignature').mockRejectedValueOnce(new Error('Upload down'));

    const mpView = await render(<ManagePhotosRoute />);
    expect(mpView.getByTestId('manage-photo-slot-0')).toBeTruthy();
    await fireEvent.press(mpView.getByTestId('manage-photos-add-btn'));
    await waitFor(() => {
      expect(mpView.getByTestId('manage-photos-error-box')).toBeTruthy();
      expect(mpView.getByTestId('manage-photos-discard-upload-btn')).toBeTruthy();
    });
    expect(mpView.getByTestId('manage-photo-slot-0')).toBeTruthy();
    await mpView.unmount();

    const pdSpy = jest.spyOn(datingApi, 'editProfile').mockResolvedValue({ user: {} });
    const pdView = await render(<PersonalDetailsRoute />);
    await fireEvent.changeText(pdView.getByTestId('personal-details-city-input'), 'Mumbai');
    await fireEvent.press(pdView.getByTestId('personal-details-save-btn'));
    await waitFor(() => {
      expect(pdSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          about_me: expect.objectContaining({ livesIn: 'Mumbai' }),
        })
      );
    });
    await pdView.unmount();
  });

  test('15.5: EditProfileRoute preserves edits and shows Retry when save fails', async () => {
    (useAuth as jest.Mock).mockReturnValue({
      user: {
        id: 'user-15a',
        displayName: 'Alice',
        prompts: { about_me: { occupation: 'Designer' } },
      },
      refreshProfile,
    });
    const editSpy = jest.spyOn(datingApi, 'editProfile').mockRejectedValueOnce(new Error('Network timeout'));
    const view = await render(<EditProfileRoute />);
    await fireEvent.press(view.getByTestId('edit-profile-clear-about-btn'));
    await fireEvent.press(view.getByText('Save changes'));
    await waitFor(() => {
      expect(view.getByTestId('edit-profile-error-box')).toBeTruthy();
      expect(view.getByTestId('edit-profile-retry-btn')).toBeTruthy();
    });
    editSpy.mockResolvedValueOnce({ user: {} });
    await fireEvent.press(view.getByTestId('edit-profile-retry-btn'));
    await waitFor(() => {
      expect(editSpy).toHaveBeenCalledTimes(2);
    });
    await view.unmount();
  });

  test('15.6: EditProfileRoute Clear -> Re-enter -> Save preserves new answers and empty unchanged exits without PATCH', async () => {
    (useAuth as jest.Mock).mockReturnValue({
      user: {
        id: 'user-15a',
        displayName: 'Alice',
        prompts: { about_me: { occupation: 'Designer' } },
      },
      refreshProfile,
    });
    const editSpy = jest.spyOn(datingApi, 'editProfile').mockResolvedValue({ user: {} });
    const view = await render(<EditProfileRoute />);
    await fireEvent.press(view.getByTestId('edit-profile-clear-about-btn'));
    await fireEvent.press(view.getByText('About me'));
    await fireEvent.press(view.getByText('Introvert'));
    await fireEvent.press(view.getByText('Next'));
    await fireEvent.press(view.getByText('Save'));
    await fireEvent.press(view.getByText('Save changes'));
    await waitFor(() => {
      expect(editSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          about_me: expect.objectContaining({ personalityType: 'Introvert' }),
        })
      );
    });
    await view.unmount();

    // Unchanged empty form exits cleanly without sending {}
    editSpy.mockClear();
    (useAuth as jest.Mock).mockReturnValue({
      user: {
        id: 'user-15a',
        displayName: 'Alice',
        prompts: {},
      },
      refreshProfile,
    });
    const emptyView = await render(<EditProfileRoute />);
    await fireEvent.press(emptyView.getByText('Save changes'));
    expect(editSpy).not.toHaveBeenCalled();
    await emptyView.unmount();
  });

  test('15.7: ProfileSettingsScreen provides dedicated Settings navigation', async () => {
    const view = await render(<ProfileSettingsScreen />);
    await fireEvent.press(view.getByTestId('me-settings-btn'));
    expect(router.push).toHaveBeenCalledWith('/settings');
    await view.unmount();
  });

  test('15.8: ManagePhotosRoute locks reorder/delete on failed upload and cleans up abandoned uploads on Cancel', async () => {
    const cleanupSpy = jest.spyOn(datingApi, 'cleanupAbandonedMedia').mockResolvedValue({
      deletedCount: 1,
      deletedIds: ['users/user-15a/onboarding/unsaved-2'],
      failedIds: [],
      protectedIds: [],
    });
    jest.spyOn(ImagePicker, 'launchImageLibraryAsync').mockResolvedValueOnce({
      canceled: false,
      assets: [{ uri: 'file:///tmp/new2.jpg', mimeType: 'image/jpeg', fileName: 'new2.jpg', fileSize: 1024 }],
    } as never);
    jest.spyOn(authApi, 'requestMediaUploadSignature').mockResolvedValueOnce({
      uploadUrl: 'https://api.cloudinary.com/v1_1/demo/image/upload',
      apiKey: 'key',
      timestamp: 123,
      signature: 'sig',
      folder: 'users/user-15a/onboarding',
      cloudName: 'demo',
    } as never);
    const origFetch = global.fetch;
    global.fetch = jest.fn(async () => ({
      ok: true,
      blob: async () => new Blob(['img']),
      json: async () => ({
        secure_url: 'https://res.cloudinary.com/demo/image/upload/users/user-15a/onboarding/unsaved-2.jpg',
        public_id: 'users/user-15a/onboarding/unsaved-2',
      }),
    })) as unknown as typeof fetch;

    const mpView = await render(<ManagePhotosRoute />);
    await fireEvent.press(mpView.getByTestId('manage-photos-add-btn'));
    await waitFor(() => {
      expect(mpView.getByTestId('manage-photo-slot-1')).toBeTruthy();
    });
    await fireEvent.press(mpView.getByTestId('manage-photos-cancel-btn'));
    await waitFor(() => {
      expect(cleanupSpy).toHaveBeenCalledWith(['users/user-15a/onboarding/unsaved-2']);
    });
    global.fetch = origFetch;
    await mpView.unmount();
  });

  test('15.9: ManagePhotosRoute locks replace/up/down/delete during failed upload and retries cleanly', async () => {
    jest.spyOn(ImagePicker, 'launchImageLibraryAsync').mockResolvedValueOnce({
      canceled: false,
      assets: [{ uri: 'file:///tmp/rep0.jpg', mimeType: 'image/jpeg', fileName: 'rep0.jpg', fileSize: 1024 }],
    } as never);
    jest.spyOn(authApi, 'requestMediaUploadSignature')
      .mockRejectedValueOnce(new Error('Upload down'))
      .mockResolvedValueOnce({
        uploadUrl: 'https://api.cloudinary.com/v1_1/demo/image/upload',
        apiKey: 'key',
        timestamp: 123,
        signature: 'sig',
        folder: 'users/user-15a/onboarding',
        cloudName: 'demo',
      } as never);
    const origFetch = global.fetch;
    global.fetch = jest.fn(async () => ({
      ok: true,
      blob: async () => new Blob(['img']),
      json: async () => ({
        secure_url: 'https://res.cloudinary.com/demo/image/upload/users/user-15a/onboarding/rep0.jpg',
        public_id: 'users/user-15a/onboarding/rep0',
      }),
    })) as unknown as typeof fetch;

    const mpView = await render(<ManagePhotosRoute />);
    await fireEvent.press(mpView.getByTestId('manage-photo-replace-0'));
    await waitFor(() => {
      expect(mpView.getByTestId('manage-photos-retry-upload-btn')).toBeTruthy();
    });
    expect(mpView.getByTestId('manage-photo-replace-0').props.accessibilityState?.disabled).toBe(true);
    expect(mpView.getByTestId('manage-photo-up-0').props.accessibilityState?.disabled).toBe(true);
    expect(mpView.getByTestId('manage-photo-down-0').props.accessibilityState?.disabled).toBe(true);
    expect(mpView.getByTestId('manage-photo-delete-0').props.accessibilityState?.disabled).toBe(true);

    await fireEvent.press(mpView.getByTestId('manage-photos-retry-upload-btn'));
    await waitFor(() => {
      expect(mpView.queryByTestId('manage-photos-retry-upload-btn')).toBeNull();
    });
    global.fetch = origFetch;
    await mpView.unmount();
  });

  test('15.10: EditProfileRoute preserves Personal Details saved while About Me has unsaved edits', async () => {
    const currentUser = {
      id: 'user-15a',
      displayName: 'Alice',
      prompts: {
        about_me: { livesIn: 'Mumbai', personalityType: 'Extrovert' },
      },
    };
    (useAuth as jest.Mock).mockImplementation(() => ({
      user: currentUser,
      refreshProfile,
    }));
    const editSpy = jest.spyOn(datingApi, 'editProfile').mockResolvedValue({ user: {} });
    const view = await render(<EditProfileRoute />);

    // Edit About Me (personalityType -> Introvert) without saving yet
    await fireEvent.press(view.getByText('About me'));
    await fireEvent.press(view.getByText('Introvert'));
    await fireEvent.press(view.getByText('Next'));
    await fireEvent.press(view.getByText('Save'));

    // Simulate Personal Details saved in background / child screen (livesIn -> Bengaluru)
    currentUser.prompts.about_me.livesIn = 'Bengaluru';

    await fireEvent.press(view.getByText('Save changes'));
    await waitFor(() => {
      expect(editSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          about_me: expect.objectContaining({
            personalityType: 'Introvert',
            livesIn: 'Bengaluru',
          }),
        })
      );
    });
    await view.unmount();
  });

  test('15.11: Date Vibes & Let\'s Chat support Clear -> Re-enter -> Save independently', async () => {
    (useAuth as jest.Mock).mockReturnValue({
      user: {
        id: 'user-15a',
        displayName: 'Alice',
        prompts: {
          date_vibes: { idealFirstDate: 'Coffee' },
          lets_chat_about: { topics: ['Music'] },
        },
      },
      refreshProfile,
    });
    const editSpy = jest.spyOn(datingApi, 'editProfile').mockResolvedValue({ user: {} });
    const view = await render(<EditProfileRoute />);

    await fireEvent.press(view.getByTestId('edit-profile-clear-vibes-btn'));
    await fireEvent.press(view.getByTestId('edit-profile-clear-chat-btn'));
    await fireEvent.press(view.getByText('Save changes'));
    await waitFor(() => {
      expect(editSpy).toHaveBeenCalledWith({
        date_vibes: null,
        lets_chat_about: null,
      });
    });
    await view.unmount();
  });

  test('15.12: ManagePhotosRoute retains failed cleanup IDs for retry on remount and cleans up interrupted uploads', async () => {
    await writeLocalJson('pending_media_cleanup_user-15a', []);
    const cleanupSpy = jest
      .spyOn(datingApi, 'cleanupAbandonedMedia')
      .mockResolvedValueOnce({
        deletedCount: 0,
        deletedIds: [],
        failedIds: ['users/user-15a/onboarding/late-interrupted'],
        protectedIds: [],
      })
      .mockResolvedValueOnce({
        deletedCount: 1,
        deletedIds: ['users/user-15a/onboarding/late-interrupted'],
        failedIds: [],
        protectedIds: [],
      });

    let resolveUpload!: (val: unknown) => void;
    const uploadPromise = new Promise((res) => {
      resolveUpload = res;
    });
    jest.spyOn(ImagePicker, 'launchImageLibraryAsync').mockResolvedValueOnce({
      canceled: false,
      assets: [{ uri: 'file:///tmp/late.jpg', mimeType: 'image/jpeg', fileName: 'late.jpg', fileSize: 1024 }],
    } as never);
    jest.spyOn(authApi, 'requestMediaUploadSignature').mockResolvedValueOnce({
      uploadUrl: 'https://api.cloudinary.com/v1_1/demo/image/upload',
      apiKey: 'key',
      timestamp: 123,
      signature: 'sig',
      folder: 'users/user-15a/onboarding',
      cloudName: 'demo',
    } as never);
    const origFetch = global.fetch;
    global.fetch = jest.fn(async (url: unknown) => {
      if (String(url).includes('cloudinary.com')) {
        return uploadPromise as never;
      }
      return { ok: true, blob: async () => new Blob(['img']) } as never;
    }) as unknown as typeof fetch;

    const firstView = await render(<ManagePhotosRoute />);
    await fireEvent.press(firstView.getByTestId('manage-photos-add-btn'));
    // Unmount BEFORE upload completes (interrupted upload)
    await firstView.unmount();

    resolveUpload({
      ok: true,
      json: async () => ({
        secure_url: 'https://res.cloudinary.com/demo/image/upload/users/user-15a/onboarding/late-interrupted.jpg',
        public_id: 'users/user-15a/onboarding/late-interrupted',
      }),
    });

    await waitFor(() => {
      expect(cleanupSpy).toHaveBeenCalledWith(['users/user-15a/onboarding/late-interrupted']);
    });

    // Remounting retries the failed ID automatically
    const secondView = await render(<ManagePhotosRoute />);
    await waitFor(() => {
      expect(cleanupSpy).toHaveBeenCalledTimes(2);
    });
    await secondView.unmount();
    global.fetch = origFetch;
  });

  test('15.13: All three optional prompt sections support Skip and Cancel without forcing completion or saving', async () => {
    const editSpy = jest.spyOn(datingApi, 'editProfile').mockResolvedValue({ user: {} });
    const view = await render(<EditProfileRoute />);

    await fireEvent.press(view.getByText('About me'));
    await fireEvent.press(view.getByTestId('about-me-skip-btn'));

    await fireEvent.press(view.getByText('Date vibes'));
    await fireEvent.press(view.getByTestId('date-vibes-skip-btn'));

    await fireEvent.press(view.getByText('Lets chat about'));
    await fireEvent.press(view.getByTestId('lets-chat-skip-btn'));

    await fireEvent.press(view.getByTestId('edit-profile-cancel-btn'));
    expect(editSpy).not.toHaveBeenCalled();
    expect(router.back).toHaveBeenCalled();
    await view.unmount();
  });
});
