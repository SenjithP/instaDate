import { Redirect, router } from 'expo-router';
import React, { useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, View } from 'react-native';
import { AuthSheetModal, type AuthModalMethod } from '../components/AuthSheetModal';
import { useAuth } from '../context/AuthContext';
import type { CompletedProfileData } from '../schemas/profileSetupSchema';
import { ProfileSetupScreen } from '../screens/ProfileSetupScreen';
import { WelcomeScreen } from '../screens/WelcomeScreen';
import { colors } from '../theme/tokens';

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
  const [activeMethod, setActiveMethod] = useState<AuthModalMethod>(null);

  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={colors.brandPrimary} />
      </View>
    );
  }

  if (isAuthenticated) {
    if (isOnboardingComplete || onboardingStep === 'ONBOARDING_COMPLETED') {
      return <Redirect href="/home" />;
    }
    if (isPhotoVerified || onboardingStep === 'VERIFIED_COMPLETED') {
      return <Redirect href="/profile-preview" />;
    }
    if (onboardingStep === 'MEDIA_PROMPTS_COMPLETED') {
      return <Redirect href="/photo-verification" />;
    }
    if (onboardingStep === 'PROFILE_BASIC_COMPLETED') {
      return <Redirect href="/media-prompts" />;
    }

    const handleComplete = async (profile: CompletedProfileData) => {
      await completeProfileSetup(profile);
      router.push('/media-prompts');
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
                ...(user.showGenderOnProfile !== undefined
                  ? { showGenderOnProfile: user.showGenderOnProfile }
                  : {}),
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
        onPressTermsAndPrivacy={() =>
          Alert.alert(
            'Terms & Privacy Policy',
            'Terms of Service and Privacy Policy will open here.'
          )
        }
      />
      <AuthSheetModal
        key={activeMethod ?? 'closed'}
        method={activeMethod}
        onClose={() => setActiveMethod(null)}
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
