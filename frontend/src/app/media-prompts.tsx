import { Redirect, router, useLocalSearchParams } from 'expo-router';
import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useAuth } from '../context/AuthContext';
import { MediaPromptsScreen } from '../screens/MediaPromptsScreen';
import { colors } from '../theme/tokens';
import { shouldRequireCommunityRules } from '../utils/communityRulesFlow';

export default function MediaPromptsRoute() {
  const { review } = useLocalSearchParams<{ review?: string }>();
  const {
    user,
    isAuthenticated,
    isPhotoVerified,
    isOnboardingComplete,
    onboardingStep,
    isLoading,
    completeMediaPrompts,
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

  if (onboardingStep === 'NONE') {
    return <Redirect href="/" />;
  }

  if (shouldRequireCommunityRules(user)) {
    return <Redirect href="/community-rules" />;
  }

  if (review !== '1' && (isPhotoVerified || onboardingStep === 'VERIFIED_COMPLETED')) {
    return <Redirect href={user?.isAgeVerified ? '/verified' : '/age-assurance'} />;
  }

  return (
    <MediaPromptsScreen
      initialMedia={user?.media}
      initialPrompts={user?.prompts}
      onComplete={async (payload) => {
        await completeMediaPrompts(payload);
        router.replace('/camera-permission');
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
