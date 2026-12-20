import { Redirect, router, useLocalSearchParams } from 'expo-router';
import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useAuth } from '../context/AuthContext';
import { LocationPermissionScreen } from '../screens/LocationPermissionScreen';
import { colors } from '../theme/tokens';

export default function LocationPermissionRoute() {
  const params = useLocalSearchParams<{ target?: string }>();
  const target = params.target === 'live' ? 'live' : 'explore';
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
    <LocationPermissionScreen
      onGranted={async () => {
        if (target === 'live') {
          router.replace('/go-live/intentions' as never);
          return;
        }
        router.replace('/explore');
      }}
      onUnavailable={(reason) =>
        router.replace(
          `/location-unavailable?reason=${encodeURIComponent(reason)}&target=${target}`
        )
      }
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
