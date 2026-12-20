import { Redirect } from 'expo-router';
import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useAuth } from '../../context/AuthContext';
import { GoLiveMoreIntentionsScreen } from '../../screens/GoLiveMoreIntentionsScreen';
import { colors } from '../../theme/tokens';

export default function GoLiveMoreIntentionsRoute() {
  const { isAuthenticated, isOnboardingComplete, onboardingStep, isLoading } =
    useAuth();

  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={colors.brandPrimary} />
      </View>
    );
  }
  if (!isAuthenticated) return <Redirect href="/" />;
  if (!isOnboardingComplete && onboardingStep !== 'ONBOARDING_COMPLETED') {
    return <Redirect href="/" />;
  }

  return <GoLiveMoreIntentionsScreen />;
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.canvasBase,
  },
});
