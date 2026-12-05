import { Redirect } from 'expo-router';
import React from 'react';
import { ActivityIndicator, Alert, StyleSheet, View } from 'react-native';
import { useAuth } from '../context/AuthContext';
import type { CompletedProfileData } from '../schemas/profileSetupSchema';
import { ProfileSetupScreen } from '../screens/ProfileSetupScreen';
import { colors } from '../theme/tokens';

export default function ProfileSetupRoute() {
  const { user, isAuthenticated, isLoading, completeProfileSetup } = useAuth();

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

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.canvasBase,
  },
});
