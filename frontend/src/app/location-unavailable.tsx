import { Redirect, router, useLocalSearchParams } from 'expo-router';
import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useAuth } from '../context/AuthContext';
import { LocationUnavailableScreen } from '../screens/LocationUnavailableScreen';
import { colors } from '../theme/tokens';
import type { LocationGateReason } from '../utils/locationGate';

const VALID_REASONS = new Set<LocationGateReason>([
  'undetermined',
  'denied',
  'approximate',
  'disabled',
  'stale',
  'inaccurate',
  'unavailable',
]);

export default function LocationUnavailableRoute() {
  const params = useLocalSearchParams<{ reason?: string; target?: string }>();
  const target = params.target === 'live' ? 'live' : 'explore';
  const reason: LocationGateReason =
    params.reason && VALID_REASONS.has(params.reason as LocationGateReason)
      ? (params.reason as LocationGateReason)
      : 'unavailable';

  const {
    isAuthenticated,
    isOnboardingComplete,
    onboardingStep,
    isLoading,
  } = useAuth();

  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={colors.brandPrimary} />
      </View>
    );
  }

  if (!isAuthenticated) {
    return <Redirect href="/" />;
  }

  if (!isOnboardingComplete && onboardingStep !== 'ONBOARDING_COMPLETED') {
    return <Redirect href="/" />;
  }

  return (
    <LocationUnavailableScreen
      initialReason={reason}
      onRecovered={async () => {
        if (target === 'live') {
          router.replace('/go-live/intentions' as never);
          return;
        }
        router.replace('/explore');
      }}
      onOpenExistingChats={() => router.replace('/(tabs)/chats')}
      onBack={() => router.replace('/(tabs)')}
    />
  );
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.canvasBase,
  },
});
