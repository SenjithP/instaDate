import { Redirect, router } from 'expo-router';
import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useAuth } from '../context/AuthContext';
import type { CompletedProfileData } from '../schemas/profileSetupSchema';
import { ProfileSetupScreen } from '../screens/ProfileSetupScreen';
import { colors } from '../theme/tokens';
import { resolvePostBasicProfileRoute } from '../utils/communityRulesFlow';

export default function ProfileSetupRoute() {
  const {
    user,
    isAuthenticated,
    isOnboardingComplete,
    onboardingStep,
    isLoading,
    completeProfileSetup,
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

  const handleComplete = async (profile: CompletedProfileData) => {
    const updatedUser = await completeProfileSetup(profile);
    router.push(resolvePostBasicProfileRoute(updatedUser));
  };

  return (
    <ProfileSetupScreen
      initialName={user?.displayName}
      initialProfile={
        user
          ? {
              ...(user.displayName ? { name: user.displayName } : {}),
              ...(user.dateOfBirth ? { dateOfBirth: user.dateOfBirth } : {}),
              ...(user.gender ? { gender: user.gender } : {}),
              ...(user.interestedIn ? { interestedIn: user.interestedIn } : {}),
            }
          : undefined
      }
      onComplete={handleComplete}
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
