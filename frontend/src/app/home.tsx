import { LinearGradient } from 'expo-linear-gradient';
import { Redirect } from 'expo-router';
import React, { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MediaPromptsBackground } from '../components/MediaPromptsBackground';
import { PrimaryGradientButton } from '../components/PrimaryGradientButton';
import { useAuth } from '../context/AuthContext';
import { colors, fonts } from '../theme/tokens';

export default function HomeRoute() {
  const insets = useSafeAreaInsets();
  const {
    user,
    isAuthenticated,
    isPhotoVerified,
    isOnboardingComplete,
    onboardingStep,
    isLoading,
    logout,
  } = useAuth();
  const [signingOut, setSigningOut] = useState(false);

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

  if (!isOnboardingComplete && onboardingStep !== 'ONBOARDING_COMPLETED') {
    if (isPhotoVerified || onboardingStep === 'VERIFIED_COMPLETED') {
      return <Redirect href="/profile-preview" />;
    }
    if (onboardingStep === 'MEDIA_PROMPTS_COMPLETED') {
      return <Redirect href="/photo-verification" />;
    }
    return <Redirect href="/" />;
  }

  const handleLogout = async () => {
    setSigningOut(true);
    try {
      await logout();
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <LinearGradient colors={colors.canvasGradient} style={styles.root}>
      <MediaPromptsBackground />
      <View
        style={[
          styles.container,
          {
            paddingTop: insets.top + 40,
            paddingBottom: Math.max(insets.bottom, 20) + 24,
          },
        ]}
      >
        <View style={styles.card}>
          <Text style={styles.title}>You&apos;re all set!</Text>
          <Text style={styles.subtitle}>
            Welcome, {user?.displayName ?? 'there'}. Your profile,{' '}
            {user?.media?.length ?? 4} media items, and prompts are saved.
          </Text>
          <View style={styles.ctaWrapper}>
            <PrimaryGradientButton
              label="Sign Out"
              onPress={() => void handleLogout()}
              isLoading={signingOut}
            />
          </View>
        </View>
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.canvasBase,
  },
  container: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  card: {
    backgroundColor: colors.surfaceWhiteTranslucent,
    borderRadius: 26,
    borderWidth: 1.2,
    borderColor: colors.borderInput,
    padding: 24,
    alignItems: 'center',
  },
  title: {
    fontFamily: fonts.extraBold,
    fontSize: 26,
    color: colors.brandPrimary,
    textAlign: 'center',
  },
  subtitle: {
    marginTop: 10,
    fontFamily: fonts.medium,
    fontSize: 15,
    lineHeight: 22,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  ctaWrapper: {
    width: '100%',
    marginTop: 24,
  },
});
