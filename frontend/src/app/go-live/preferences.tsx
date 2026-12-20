import { Redirect } from 'expo-router';
import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useAuth } from '../../context/AuthContext';
import { GoLivePreferencesScreen } from '../../screens/GoLivePreferencesScreen';
import { colors } from '../../theme/tokens';

export default function GoLivePreferencesRoute() {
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

  return <GoLivePreferencesScreen />;
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.canvasBase,
  },
});
