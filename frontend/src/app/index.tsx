import { Redirect, router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { ActivityIndicator, Alert, BackHandler, Platform, StyleSheet, View } from 'react-native';
import { AuthSheetModal, type AuthModalMethod } from '../components/AuthSheetModal';
import {
  canUseFirebaseWebPopup,
  isNativeGooglePickerAvailable,
  signInWithFirebaseGooglePopup,
} from '../config/firebase';
import { useAuth } from '../context/AuthContext';
import type { CompletedProfileData } from '../schemas/profileSetupSchema';
import { ProfileSetupScreen } from '../screens/ProfileSetupScreen';
import { WelcomeScreen } from '../screens/WelcomeScreen';
import AppleLogin from '../components/AppleLogin';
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
    signInWithGoogle,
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
  const [googleLoading, setGoogleLoading] = useState(false);

  const handleContinueWithGoogle = async () => {
    if (googleLoading) return;
    if (!isNativeGooglePickerAvailable && !canUseFirebaseWebPopup) {
      setActiveMethod('google');
      return;
    }
    setGoogleLoading(true);
    try {
      let firebaseIdToken: string;
      if (isNativeGooglePickerAvailable) {
        const { signInWithNativeGoogleFirebase } = await import('../config/firebase');
        firebaseIdToken = await signInWithNativeGoogleFirebase();
      } else {
        firebaseIdToken = await signInWithFirebaseGooglePopup();
      }
      await signInWithGoogle(firebaseIdToken);
    } catch (err) {
      const msg = err instanceof Error ? err.message.toLowerCase() : '';
      const code = (err as { code?: string } | null)?.code;
      const isCancelled =
        code === 'SIGN_IN_CANCELLED' ||
        code === '12501' ||
        msg.includes('google_sign_in_cancelled') ||
        msg.includes('cancel') ||
        msg.includes('popup-closed') ||
        msg.includes('no google id token');
      if (isCancelled) {
        Alert.alert(
          'Sign-in canceled',
          'Sign-in canceled. Please select an account to continue.'
        );
      } else {
        Alert.alert(
          'Google Sign-In failed',
          err instanceof Error
            ? err.message
            : 'Unable to sign in with Google right now. Please try again.'
        );
      }
    } finally {
      setGoogleLoading(false);
    }
  };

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
        nativeLogin={<AppleLogin />}
        onContinueWithWhatsApp={() => setActiveMethod('whatsapp')}
        onContinueWithGoogle={() => void handleContinueWithGoogle()}
        onContinueWithEmail={() => setActiveMethod('email')}
        onContinueWithPhone={() => setActiveMethod('phone')}
        onPressTermsAndPrivacy={() => router.push('/legal')}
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
