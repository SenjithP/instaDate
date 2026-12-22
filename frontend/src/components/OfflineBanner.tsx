import { router } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useAccessibility } from '../providers/AccessibilityProvider';
import { useNetwork } from '../providers/NetworkProvider';
import { fonts, scaleFont } from '../theme/tokens';

export function OfflineBanner() {
  const { isOffline, isChecking, checkConnection } = useNetwork();
  const { textScale } = useAccessibility();

  if (!isOffline) {
    return null;
  }

  return (
    <View style={styles.banner} testID="global-offline-banner">
      <View style={styles.copy}>
        <Text style={[styles.title, { fontSize: scaleFont(13, textScale) }]}>
          You are offline
        </Text>
        <Text style={[styles.sub, { fontSize: scaleFont(11.5, textScale) }]}>
          Check your connection. Drafts are saved and offline safety help remains available.
        </Text>
      </View>
      <View style={styles.actions}>
        <Pressable
          onPress={() => router.push('/help-center?topic=offline-safety' as never)}
          style={styles.helpBtn}
          testID="offline-safety-help-btn"
        >
          <Text style={[styles.helpText, { fontSize: scaleFont(12, textScale) }]}>
            Safety Help
          </Text>
        </Pressable>
        <Pressable
          onPress={() => void checkConnection()}
          disabled={isChecking}
          style={styles.retryBtn}
          testID="offline-retry-btn"
        >
          <Text style={[styles.retryText, { fontSize: scaleFont(12, textScale) }]}>
            {isChecking ? 'Checking...' : 'Retry'}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    backgroundColor: '#3B0764',
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  copy: { flex: 1, gap: 2 },
  title: { fontFamily: fonts.bold, color: '#FFFFFF' },
  sub: { fontFamily: fonts.medium, color: '#E9D5FF' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  helpBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E9D5FF',
  },
  helpText: { fontFamily: fonts.bold, color: '#FFFFFF' },
  retryBtn: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  retryText: { fontFamily: fonts.bold, color: '#3B0764' },
});
