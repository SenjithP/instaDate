import { Redirect, router, useLocalSearchParams } from 'expo-router';
import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useAuth } from '../context/AuthContext';
import { CameraPermissionScreen } from '../screens/CameraPermissionScreen';
import { colors } from '../theme/tokens';
import { shouldRequireCommunityRules } from '../utils/communityRulesFlow';

export default function CameraPermissionRoute() {
  const { method, review } = useLocalSearchParams<{ method?: string; review?: string }>();
  const ageRoute = method === 'GOVT_ID' ? '/age-assurance?method=GOVT_ID' : '/age-assurance';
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

  if (user?.isUnderageBlocked) {
    return <Redirect href="/age-restriction" />;
  }

  if (isOnboardingComplete || onboardingStep === 'ONBOARDING_COMPLETED') {
    return <Redirect href="/home" />;
  }

  if (onboardingStep === 'NONE' || onboardingStep === 'PROFILE_BASIC_COMPLETED') {
    return <Redirect href="/" />;
  }

  if (shouldRequireCommunityRules(user)) {
    return <Redirect href="/community-rules" />;
  }

  if (review !== '1' && isPhotoVerified && user?.isAgeVerified) {
    return <Redirect href="/verified" />;
  }

  if (review !== '1' && isPhotoVerified) {
    return <Redirect href={ageRoute} />;
  }

  return (
    <CameraPermissionScreen
      onBack={() => router.replace('/media-prompts?review=1')}
      onPermissionGranted={() => router.replace(method === 'GOVT_ID' ? '/photo-verification?method=GOVT_ID' : '/photo-verification')}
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
