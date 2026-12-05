import React, { useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, View } from 'react-native';
import { AuthSheetModal, type AuthModalMethod } from '../components/AuthSheetModal';
import { useAuth } from '../context/AuthContext';
import type { CompletedProfileData } from '../schemas/profileSetupSchema';
import { ProfileSetupScreen } from '../screens/ProfileSetupScreen';
import { WelcomeScreen } from '../screens/WelcomeScreen';
import { colors } from '../theme/tokens';

export default function IndexRoute() {
  const { user, isAuthenticated, isLoading, completeProfileSetup } = useAuth();
  const [activeMethod, setActiveMethod] = useState<AuthModalMethod>(null);

  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={colors.brandPrimary} />
      </View>
    );
  }

  if (isAuthenticated) {
    const handleComplete = async (profile: CompletedProfileData) => {
      await completeProfileSetup(profile);
      Alert.alert('Profile Saved', 'Your profile details have been saved.');
    };

    return (
      <ProfileSetupScreen
        initialName={user?.displayName}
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
