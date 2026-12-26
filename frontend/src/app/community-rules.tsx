import { Redirect, router, useLocalSearchParams } from 'expo-router';
import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useAuth } from '../context/AuthContext';
import { CommunityRulesScreen } from '../screens/CommunityRulesScreen';
import { colors } from '../theme/tokens';
import {
  resolvePostRulesAcceptRoute,
  shouldRequireCommunityRules,
} from '../utils/communityRulesFlow';

export default function CommunityRulesRoute() {
  const { review } = useLocalSearchParams<{ review?: string }>();
  const {
    user,
    isAuthenticated,
    isOnboardingComplete,
    onboardingStep,
    isLoading,
    acceptCommunityRules,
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

  if (onboardingStep === 'NONE' && !isOnboardingComplete) {
    return <Redirect href="/" />;
  }

  if (review !== '1' && !shouldRequireCommunityRules(user)) {
    return (
      <Redirect
        href={resolvePostRulesAcceptRoute({ isOnboardingComplete, onboardingStep })}
      />
    );
  }

  return (
    <CommunityRulesScreen
      onBack={() => {
        if (router.canGoBack()) {
          router.back();
        } else {
          router.replace('/profile-setup');
        }
      }}
      onAccept={async () => {
        await acceptCommunityRules();
        router.replace(
          resolvePostRulesAcceptRoute({ isOnboardingComplete, onboardingStep })
        );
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
