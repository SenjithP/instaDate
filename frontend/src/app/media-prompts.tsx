import { Redirect, router } from 'expo-router';
import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useAuth } from '../context/AuthContext';
import { MediaPromptsScreen } from '../screens/MediaPromptsScreen';
import { colors } from '../theme/tokens';

export default function MediaPromptsRoute() {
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

  if (isOnboardingComplete || onboardingStep === 'ONBOARDING_COMPLETED') {
    return <Redirect href="/home" />;
  }

  if (isPhotoVerified || onboardingStep === 'VERIFIED_COMPLETED') {
    return <Redirect href="/profile-preview" />;
  }

  return (
    <MediaPromptsScreen
      initialMedia={user?.media}
      initialPrompts={user?.prompts}
      onComplete={async (payload) => {
        await completeMediaPrompts(payload);
        router.replace('/photo-verification');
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
