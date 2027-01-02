import { Redirect } from 'expo-router';
import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useAuth } from '../../context/AuthContext';
import { GoLiveAvailabilityScreen } from '../../screens/GoLiveAvailabilityScreen';
import { colors } from '../../theme/tokens';
import { getMissingGoLiveRequirements } from '../../utils/communityRulesFlow';

export default function GoLiveAvailabilityRoute() {
  const { user, isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={colors.brandPrimary} />
      </View>
    );
  }
  if (!isAuthenticated) return <Redirect href="/" />;
  if (getMissingGoLiveRequirements(user).length > 0) {
    return <Redirect href="/home" />;
  }

  return <GoLiveAvailabilityScreen />;
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.canvasBase,
  },
});
