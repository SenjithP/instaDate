import { Redirect, router } from 'expo-router';
import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useAuth } from '../context/AuthContext';
import { VerificationStatusScreen } from '../screens/VerificationStatusScreen';
import { colors } from '../theme/tokens';

export default function VerificationStatusRoute() {
  const {
    user,
    isAuthenticated,
    isOnboardingComplete,
    onboardingStep,
    isLoading,
    refreshProfile,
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

  if (isOnboardingComplete || onboardingStep === 'ONBOARDING_COMPLETED') {
    return <Redirect href="/home" />;
  }

  return (
    <VerificationStatusScreen
      onSupport={() => router.push('/help-center?topic=verification')}
      onApproved={async () => {
        await refreshProfile();
        router.replace('/verified');
      }}
      onRejected={() => {
        router.replace('/verification-failed');
      }}
      onUnderageBlocked={async () => {
        await refreshProfile();
        router.replace('/age-restriction');
      }}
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
