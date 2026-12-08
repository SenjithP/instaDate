import { Redirect, router } from 'expo-router';
import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useAuth } from '../context/AuthContext';
import { PhotoVerificationScreen } from '../screens/PhotoVerificationScreen';
import { colors } from '../theme/tokens';

export default function PhotoVerificationRoute() {
  const {
    isAuthenticated,
    isPhotoVerified,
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

  if (onboardingStep === 'NONE' || onboardingStep === 'PROFILE_BASIC_COMPLETED') {
    return <Redirect href="/" />;
  }

  if (isOnboardingComplete || onboardingStep === 'ONBOARDING_COMPLETED') {
    return <Redirect href="/home" />;
  }

  if (isPhotoVerified || onboardingStep === 'VERIFIED_COMPLETED') {
    return <Redirect href="/profile-preview" />;
  }

  return (
    <PhotoVerificationScreen
      onVerifiedContinue={async () => {
        await refreshProfile();
        router.replace('/profile-preview');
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
