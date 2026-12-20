import { Redirect } from 'expo-router';
import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useAuth } from '../context/AuthContext';
import { DiscoverScreen } from '../screens/DiscoverScreen';
import { colors } from '../theme/tokens';

export default function ExploreRoute() {
  const {
    user,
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

  if (user?.isUnderageBlocked) {
    return <Redirect href="/age-restriction" />;
  }

  if (!isOnboardingComplete && onboardingStep !== 'ONBOARDING_COMPLETED') {
    return <Redirect href="/" />;
  }

  return <DiscoverScreen />;
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.canvasBase,
  },
});
