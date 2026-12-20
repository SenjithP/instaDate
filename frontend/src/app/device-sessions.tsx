import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Button, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useAuth } from '../context/AuthContext';
import { DeviceSessionsScreen } from '../screens/DeviceSessionsScreen';
import { isSessionExpiryRedirectActive } from '../services/apiClient';
import { authStorage } from '../services/authStorage';
import { colors } from '../theme/tokens';

export default function DeviceSessionsRoute() {
  const { isAuthenticated, isLoading, refreshProfile, authStatus, retryBootstrap, logout } = useAuth();
  const [checkingStoredTokens, setCheckingStoredTokens] = useState(false);

  // Trigger bootstrap retry if not authenticated but tokens exist (for direct navigation),
  // and redirect to sign-in ONLY when no terminal session expiry redirect is active.
  useEffect(() => {
    if (isLoading || isAuthenticated || authStatus === 'checking' || authStatus === 'unavailable') {
      return;
    }

    // Never redirect over the authoritative /session-expiry workflow.
    if (isSessionExpiryRedirectActive()) {
      return;
    }

    let active = true;
    let redirectTimer: ReturnType<typeof setTimeout> | null = null;

    const checkAuthAndRedirect = async () => {
      try {
        const tokens = await authStorage.getTokens();
        if (!active || isSessionExpiryRedirectActive()) return;

        if (tokens) {
          setCheckingStoredTokens(true);
          try {
            await refreshProfile();
          } catch {
            if (!active || isSessionExpiryRedirectActive()) return;
            router.replace('/?authMethod=email&emailMode=password' as never);
          } finally {
            if (active) {
              setCheckingStoredTokens(false);
            }
          }
          return;
        }

        redirectTimer = setTimeout(() => {
          if (active && !isSessionExpiryRedirectActive()) {
            router.replace('/?authMethod=email&emailMode=password' as never);
          }
        }, 100);
      } catch {
        if (active && !isSessionExpiryRedirectActive()) {
          router.replace('/?authMethod=email&emailMode=password' as never);
        }
      }
    };

    void checkAuthAndRedirect();

    return () => {
      active = false;
      if (redirectTimer) clearTimeout(redirectTimer);
    };
  }, [isLoading, isAuthenticated, authStatus, refreshProfile]);

  if (authStatus === 'unavailable') {
    return (
      <View style={styles.loadingContainer}>
        <Text>Unable to check your sessions. Check your connection and retry.</Text>
        <Button title="Retry" onPress={retryBootstrap} />
        <Button title="Back" onPress={() => router.canGoBack() ? router.back() : router.replace('/')} />
        <Button title="Sign out" onPress={() => void logout().finally(() => router.replace('/'))} />
      </View>
    );
  }

  if (isLoading || authStatus === 'checking' || checkingStoredTokens) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={colors.brandPrimary} />
      </View>
    );
  }

  if (!isAuthenticated) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={colors.brandPrimary} />
      </View>
    );
  }

  return <DeviceSessionsScreen />;
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.canvasBase,
  },
});