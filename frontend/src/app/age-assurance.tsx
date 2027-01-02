import { Redirect, router, useLocalSearchParams } from 'expo-router';
import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useAuth } from '../context/AuthContext';
import { AgeAssuranceScreen } from '../screens/AgeAssuranceScreen';
import { colors } from '../theme/tokens';
import { shouldRequireCommunityRules } from '../utils/communityRulesFlow';

export default function AgeAssuranceRoute() {
  const params = useLocalSearchParams<{
    method?: string;
    review?: string;
    fromProfile?: string;
  }>();
  const isFromProfile = params.fromProfile === '1';
  const {
    user,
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

  if (user?.isUnderageBlocked) {
    return <Redirect href="/age-restriction" />;
  }

  if (
    !isFromProfile &&
    (isOnboardingComplete || onboardingStep === 'ONBOARDING_COMPLETED')
  ) {
    return <Redirect href="/home" />;
  }

  if (shouldRequireCommunityRules(user)) {
    return <Redirect href="/community-rules" />;
  }

  if (!isPhotoVerified) {
    return <Redirect href={params.method === 'GOVT_ID' ? '/camera-permission?method=GOVT_ID' : '/camera-permission'} />;
  }

  if (
    !isFromProfile &&
    params.review !== '1' &&
    isPhotoVerified &&
    user?.isAgeVerified
  ) {
    return <Redirect href="/verified" />;
  }

  return (
    <AgeAssuranceScreen
      onSessionStarted={async (result) => {
        if (result?.status === 'APPROVED') {
          await refreshProfile();
          router.replace(isFromProfile ? '/(tabs)/profile' : '/verified');
          return;
        }
        router.replace('/verification-status');
      }}
      onSkip={() => {
        if (isFromProfile) {
          router.canGoBack() ? router.back() : router.replace('/(tabs)/profile');
          return;
        }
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
