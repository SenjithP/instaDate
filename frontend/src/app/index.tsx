import { Redirect, router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { ActivityIndicator, Alert, BackHandler, Platform, StyleSheet, View } from 'react-native';
import { AuthSheetModal, type AuthModalMethod } from '../components/AuthSheetModal';
import { useAuth } from '../context/AuthContext';
import type { CompletedProfileData } from '../schemas/profileSetupSchema';
import { ProfileSetupScreen } from '../screens/ProfileSetupScreen';
import { WelcomeScreen } from '../screens/WelcomeScreen';
import { colors } from '../theme/tokens';
import {
  resolveAuthenticatedEntryRoute,
  resolvePostBasicProfileRoute,
} from '../utils/communityRulesFlow';

export default function IndexRoute() {
  const {
    user,
    isAuthenticated,
    isPhotoVerified,
    isOnboardingComplete,
    onboardingStep,
    isLoading,
    completeProfileSetup,
  } = useAuth();
  const params = useLocalSearchParams<{
    authMethod?: string;
    emailMode?: string;
  }>();
  const initialMethod: AuthModalMethod =
    params.authMethod === 'email' ||
    params.authMethod === 'phone' ||
    params.authMethod === 'whatsapp' ||
    params.authMethod === 'google'
      ? params.authMethod
      : null;
  const initialEmailMode: 'password' | 'forgot' | 'otp' =
    params.emailMode === 'forgot'
      ? 'forgot'
      : params.emailMode === 'otp'
        ? 'otp'
        : 'password';
  const [activeMethod, setActiveMethod] = useState<AuthModalMethod>(initialMethod);

  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={colors.brandPrimary} />
      </View>
    );
  }

  if (isAuthenticated) {
    const targetRoute = resolveAuthenticatedEntryRoute({
      user,
      isOnboardingComplete,
      isPhotoVerified,
      onboardingStep,
    });
    if (targetRoute) {
      return <Redirect href={targetRoute} />;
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

  return (
    <>
      <WelcomeScreen
        onContinueWithWhatsApp={() => setActiveMethod('whatsapp')}
        onContinueWithGoogle={() => setActiveMethod('google')}
        onContinueWithEmail={() => setActiveMethod('email')}
        onContinueWithPhone={() => setActiveMethod('phone')}
        onPressTermsAndPrivacy={() =>
          Alert.alert(
            'Terms & Privacy Policy',
            'Terms of Service and Privacy Policy will open here.'
          )
        }
        onPressBack={() => {
          if (activeMethod) {
            setActiveMethod(null);
            return;
          }
          if (router.canGoBack()) {
            router.back();
          }
        }}
        onPressExit={() => {
          if (activeMethod) {
            setActiveMethod(null);
            return;
          }
          if (Platform.OS === 'android') {
            BackHandler.exitApp();
          }
        }}
        onPressHelp={() => router.push('/help-center')}
      />
      <AuthSheetModal
        key={`${activeMethod ?? 'closed'}-${initialEmailMode}`}
        method={activeMethod}
        initialEmailMode={initialEmailMode}
        onClose={() => setActiveMethod(null)}
        onPressHelp={() => {
          setActiveMethod(null);
          router.push('/help-center');
        }}
      />
    </>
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
