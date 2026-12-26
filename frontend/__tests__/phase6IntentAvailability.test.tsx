import React from 'react';
import { afterEach, describe, expect, jest, test } from '@jest/globals';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { GoLiveAvailabilityScreen } from '../src/screens/GoLiveAvailabilityScreen';
import { GoLiveIntentionsScreen } from '../src/screens/GoLiveIntentionsScreen';
import { GoLiveMoreIntentionsScreen } from '../src/screens/GoLiveMoreIntentionsScreen';
import { GoLivePreferencesScreen } from '../src/screens/GoLivePreferencesScreen';
import { authApi } from '../src/services/authApi';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
  SafeAreaView: ({ children }: { children?: React.ReactNode }) => children ?? null,
}));

jest.mock('expo-linear-gradient', () => ({
  LinearGradient: ({ children }: { children?: React.ReactNode }) => children ?? null,
}));

jest.mock('../src/components/MediaPromptsBackground', () => ({
  MediaPromptsBackground: () => null,
}));

jest.mock('../src/components/PrimaryGradientButton', () => {
  const { Pressable, Text } = jest.requireActual('react-native') as typeof import('react-native');
  return {
    PrimaryGradientButton: ({
      label,
      onPress,
      disabled,
      testID,
    }: {
      label: string;
      onPress: () => void;
      disabled?: boolean;
      testID?: string;
    }) => (
      <Pressable onPress={onPress} disabled={disabled} testID={testID}>
        <Text>{label}</Text>
      </Pressable>
    ),
  };
});

jest.mock('../src/components/aboutMe/AboutMeIcons', () => ({
  BackArrowIcon: () => null,
}));

jest.mock('expo-router', () => {
  const mockRouter = {
    push: jest.fn(),
    replace: jest.fn(),
    back: jest.fn(),
  };
  return {
    router: mockRouter,
    useRouter: () => mockRouter,
  };
});

const mockUpdateGoLiveDraft = jest.fn();
const mockSetSelectedVibe = jest.fn();
const mockStartDiscovery = jest.fn<
  (vibe?: string, availability?: string) => Promise<void>
>();

jest.mock('../src/context/DiscoveryContext', () => ({
  useDiscovery: () => ({
    selectedVibe: 'Coffee now',
    setSelectedVibe: mockSetSelectedVibe,
    selectedAvailability: 'NOW',
    setSelectedAvailability: jest.fn(),
    goLiveDraft: {
      intentions: ['Casual', 'Friendship'],
      relationshipStructure: undefined,
      reciprocalPreferences: [],
      availabilityWindow: 'NOW',
    },
    updateGoLiveDraft: mockUpdateGoLiveDraft,
    startDiscovery: mockStartDiscovery,
    isLoadingState: false,
  }),
}));

describe('Phase 6 — Intentions, Relationship Preferences & Availability (1.024–1.027)', () => {
  afterEach(() => {
    cleanup();
    jest.restoreAllMocks();
    (router.push as jest.Mock).mockClear();
    (router.replace as jest.Mock).mockClear();
    mockUpdateGoLiveDraft.mockClear();
    mockSetSelectedVibe.mockClear();
    mockStartDiscovery.mockReset();
  });

  test('1.024 GoLiveIntentionsScreen renders 6 options, enforces max 3, handles Retry, and Back stays offline', async () => {
    jest
      .spyOn(authApi, 'updateIntentions')
      .mockRejectedValueOnce(new Error('Network error'))
      .mockResolvedValueOnce({ user: {} as never });
    jest
      .spyOn(authApi, 'updateRelationshipPreferences')
      .mockResolvedValue({ user: {} as never });

    const screen = await render(<GoLiveIntentionsScreen />);

    for (const opt of [
      'Instant',
      'Casual',
      'Chemistry',
      'FWB',
      'Situationship',
      'Friendship',
    ]) {
      expect(screen.getByText(opt)).toBeTruthy();
    }

    // Add 3rd intention, then 4th should be blocked at max 3
    await fireEvent.press(screen.getByTestId('intention-chip-Chemistry'));
    await fireEvent.press(screen.getByTestId('intention-chip-Instant'));
    expect(screen.getByText(/in this section/i)).toBeTruthy();

    // Save error retains selections & shows Retry
    await fireEvent.press(screen.getByTestId('go-live-intentions-next'));
    await waitFor(() => {
      expect(screen.getByTestId('go-live-intentions-retry')).toBeTruthy();
    });

    await fireEvent.press(screen.getByTestId('go-live-intentions-retry'));
    await waitFor(() => {
      expect(router.push).toHaveBeenCalledWith('/go-live/availability');
    });

    await fireEvent.press(screen.getByTestId('go-live-intentions-back'));
    expect(router.replace).toHaveBeenCalledWith('/(tabs)');
    await fireEvent.press(screen.getByTestId('go-live-intentions-help'));
    expect(router.push).toHaveBeenCalledWith('/help-center');
    await fireEvent.press(screen.getByTestId('go-live-intentions-exit'));
    expect(router.replace).toHaveBeenCalledWith('/(tabs)');
    expect(mockStartDiscovery).not.toHaveBeenCalled();
  });

  test('1.025 GoLiveMoreIntentionsScreen shows 6 extended options and allows Skip without losing selections', async () => {
    const screen = await render(<GoLiveMoreIntentionsScreen />);

    for (const opt of [
      'Adventure',
      'Companionship',
      'Romance',
      'Serious relationship',
      'Marriage',
      'Open to possibilities',
    ]) {
      expect(screen.getByText(opt)).toBeTruthy();
    }

    await fireEvent.press(screen.getByTestId('go-live-more-intentions-skip'));
    expect(router.push).toHaveBeenCalledWith('/go-live/preferences');
    expect(mockStartDiscovery).not.toHaveBeenCalled();
  });

  test('1.026 GoLivePreferencesScreen saves structure + reciprocal preferences and advances to Availability', async () => {
    const prefSpy = jest
      .spyOn(authApi, 'updateRelationshipPreferences')
      .mockResolvedValueOnce({ user: {} as never });

    const screen = await render(<GoLivePreferencesScreen />);

    await fireEvent.press(screen.getByTestId('structure-option-Monogamous'));
    await fireEvent.press(screen.getByTestId('go-live-preferences-save'));

    await waitFor(() => {
      expect(prefSpy).toHaveBeenCalledWith({
        relationshipStructure: 'Monogamous',
        reciprocalPreferences: ['Monogamous'],
      });
      expect(router.push).toHaveBeenCalledWith('/go-live/availability');
    });
  });

  test('1.027 GoLiveAvailabilityScreen confirms Go Live with 30M + Coffee now and Back stays offline', async () => {
    mockStartDiscovery.mockResolvedValueOnce(undefined);

    const screen = await render(<GoLiveAvailabilityScreen />);

    await fireEvent.press(screen.getByTestId('go-live-availability-back'));
    expect(router.replace).toHaveBeenCalledWith('/go-live/intentions');
    await fireEvent.press(screen.getByTestId('go-live-availability-help'));
    expect(router.push).toHaveBeenCalledWith('/help-center');
    await fireEvent.press(screen.getByTestId('go-live-availability-exit'));
    expect(router.replace).toHaveBeenCalledWith('/(tabs)');
    expect(mockStartDiscovery).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId('availability-option-30M'));
    await fireEvent.press(screen.getByTestId('activity-chip-Coffee now'));
    await fireEvent.press(screen.getByTestId('go-live-confirm-button'));

    await waitFor(() => {
      expect(mockStartDiscovery).toHaveBeenCalledWith('Coffee now', '30M');
      expect(router.replace).toHaveBeenCalledWith('/(tabs)/radar');
    });
  });
});
