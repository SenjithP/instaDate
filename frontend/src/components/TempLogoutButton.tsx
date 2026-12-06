import { router } from 'expo-router';
import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../context/AuthContext';
import { colors, fonts } from '../theme/tokens';

export function TempLogoutButton() {
  const insets = useSafeAreaInsets();
  const { logout } = useAuth();
  const [busy, setBusy] = useState(false);

  const handleLogout = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await logout();
      router.replace('/');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Pressable
      onPress={() => void handleLogout()}
      disabled={busy}
      accessibilityRole="button"
      accessibilityLabel="Log out"
      hitSlop={8}
      style={[styles.button, { top: insets.top + 10 }]}
    >
      {busy ? (
        <ActivityIndicator size="small" color={colors.brandPrimary} />
      ) : (
        <Text style={styles.label}>Log out</Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    position: 'absolute',
    left: 16,
    zIndex: 20,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: colors.surfaceTranslucentPill,
    borderWidth: 1,
    borderColor: colors.borderChipSoft,
  },
  label: {
    fontFamily: fonts.semiBold,
    fontSize: 12.5,
    color: colors.brandPrimary,
  },
});
