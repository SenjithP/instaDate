import { Redirect, router } from 'expo-router';
import React, { useEffect } from 'react';
import { ActivityIndicator, BackHandler, StyleSheet, View } from 'react-native';
import { useAuth } from '../context/AuthContext';
import { AgeRestrictionScreen } from '../screens/AgeRestrictionScreen';
import { colors } from '../theme/tokens';

export default function AgeRestrictionRoute() {
  const {
    user,
    isAuthenticated,
    isOnboardingComplete,
    onboardingStep,
    isLoading,
    logout,
  } = useAuth();

  // Block Android hardware back button while restricted
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => sub.remove();
  }, []);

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

  if (!user?.isUnderageBlocked) {
    if (isOnboardingComplete || onboardingStep === 'ONBOARDING_COMPLETED') {
      return <Redirect href="/home" />;
    }
    return <Redirect href="/" />;
  }

  return (
    <AgeRestrictionScreen
      onSupport={() => router.push('/help-center?topic=age-restriction')}
      onExit={async () => {
        await logout();
        router.replace('/');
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
