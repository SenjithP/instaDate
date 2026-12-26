import { Redirect, router } from 'expo-router';
import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useAuth } from '../context/AuthContext';
import { PermissionsScreen } from '../screens/PermissionsScreen';
import { colors } from '../theme/tokens';
import { shouldRequireCommunityRules } from '../utils/communityRulesFlow';

export default function PermissionsRoute() {
  const {
    user,
    isAuthenticated,
    isPhotoVerified,
    isOnboardingComplete,
    onboardingStep,
    isLoading,
    completePermissionsOnboarding,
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

  if (isOnboardingComplete || onboardingStep === 'ONBOARDING_COMPLETED') {
    return <Redirect href="/home" />;
  }

  if (shouldRequireCommunityRules(user)) {
    return <Redirect href="/community-rules" />;
  }

  if (!isPhotoVerified && onboardingStep !== 'VERIFIED_COMPLETED') {
    if (onboardingStep === 'MEDIA_PROMPTS_COMPLETED') {
      return <Redirect href="/photo-verification" />;
    }
    return <Redirect href="/" />;
  }

  return (
    <PermissionsScreen
      onBack={() =>
        router.canGoBack() ? router.back() : router.replace('/verified')
      }
      onComplete={async (payload) => {
        await completePermissionsOnboarding(payload);
        router.replace('/home');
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
