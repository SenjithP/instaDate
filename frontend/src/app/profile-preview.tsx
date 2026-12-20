import { Redirect, router } from 'expo-router';
import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useAuth } from '../context/AuthContext';
import { ProfilePreviewScreen } from '../screens/ProfilePreviewScreen';
import { colors } from '../theme/tokens';
import { shouldRequireCommunityRules } from '../utils/communityRulesFlow';

export default function ProfilePreviewRoute() {
  const {
    user,
    isAuthenticated,
    isPhotoVerified,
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
    <ProfilePreviewScreen
      onLooksGood={() => router.push('/permissions')}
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
