import { LinearGradient } from 'expo-linear-gradient';
import React, { useCallback, useEffect, useState } from 'react';
import {
  AppState,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MediaPromptsBackground } from '../components/MediaPromptsBackground';
import { PrimaryGradientButton } from '../components/PrimaryGradientButton';
import { colors, fonts } from '../theme/tokens';
import {
  checkAndSyncPreciseLocation,
  type LocationGateReason,
} from '../utils/locationGate';

interface LocationPermissionScreenProps {
  onGranted: () => Promise<void> | void;
  onUnavailable: (reason: LocationGateReason) => void;
  onBack: () => void;
}

export function LocationPermissionScreen({
  onGranted,
  onUnavailable,
  onBack,
}: LocationPermissionScreenProps) {
  const insets = useSafeAreaInsets();
  const [checking, setChecking] = useState(false);
  const [approxWarning, setApproxWarning] = useState<string | null>(null);

  const evaluatePermission = useCallback(
    async (requestIfUndetermined: boolean) => {
      setChecking(true);
      try {
        const res = await checkAndSyncPreciseLocation({ requestIfUndetermined });
        if (res.ok) {
          setApproxWarning(null);
          await onGranted();
          return;
        }
        if (res.reason === 'approximate') {
          setApproxWarning(res.message);
          return;
        }
        if (
          res.reason === 'denied' ||
          res.reason === 'disabled' ||
          res.reason === 'stale' ||
          res.reason === 'inaccurate' ||
          res.reason === 'unavailable'
        ) {
          onUnavailable(res.reason);
        }
      } finally {
        setChecking(false);
      }
    },
    [onGranted, onUnavailable]
  );

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void evaluatePermission(false);
      }
    });

    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const onFocus = () => {
        void evaluatePermission(false);
      };
      window.addEventListener('focus', onFocus);
      return () => {
        sub.remove();
        window.removeEventListener('focus', onFocus);
      };
    }

    return () => sub.remove();
  }, [evaluatePermission]);

  return (
    <LinearGradient
      colors={colors.canvasGradient}
      start={{ x: 0.5, y: 0 }}
      end={{ x: 0.5, y: 1 }}
      style={styles.root}
    >
      <MediaPromptsBackground />

      <ScrollView
        style={styles.flex}
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: insets.top + 48,
            paddingBottom: Math.max(insets.bottom, 20) + 24,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.badge}>
          <Text style={styles.badgeText}>PRECISE LOCATION FOR 3 KM</Text>
        </View>

        <Text style={styles.title}>Enable precise location</Text>
        <Text style={styles.subtitle}>
          PurpleFlag uses precise GPS to enforce the strict 3 km nearby radius.
          Your exact coordinates stay private on our server and are never shown
          to other people.
        </Text>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Why precise GPS is required</Text>
          <Text style={styles.cardBody}>
            • Confirms nearby profiles are truly within 3 km{'\n'}
            • Stops discovery automatically if GPS becomes stale (&gt;3 min){'\n'}
            • Existing chats always stay accessible even without GPS
          </Text>
        </View>

        {approxWarning ? (
          <View style={styles.warnBox} testID="location-approximate-warning">
            <Text style={styles.warnTitle}>Precise location needed</Text>
            <Text style={styles.warnText}>{approxWarning}</Text>
            <Pressable
              onPress={() => void Linking.openSettings()}
              style={styles.settingsButton}
              testID="location-open-settings"
            >
              <Text style={styles.settingsButtonText}>Open Settings</Text>
            </Pressable>
          </View>
        ) : null}

        <PrimaryGradientButton
          label="Allow precise location"
          onPress={() => void evaluatePermission(true)}
          isLoading={checking}
          testID="location-permission-allow"
        />

        {approxWarning ? (
          <Pressable
            onPress={() => void evaluatePermission(false)}
            style={styles.secondaryButton}
            testID="location-permission-refresh"
          >
            <Text style={styles.secondaryButtonText}>Refresh status</Text>
          </Pressable>
        ) : null}

        <Pressable onPress={onBack} style={styles.backButton}>
          <Text style={styles.backButtonText}>Back</Text>
        </Pressable>
      </ScrollView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  content: {
    paddingHorizontal: 24,
    maxWidth: 460,
    width: '100%',
    alignSelf: 'center',
  },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(244, 63, 94, 0.12)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    marginBottom: 16,
  },
  badgeText: {
    fontFamily: fonts.semiBold,
    fontSize: 11,
    letterSpacing: 0.8,
    color: colors.brandPrimary,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 28,
    lineHeight: 34,
    color: colors.textPrimary,
    marginBottom: 12,
  },
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: 15,
    lineHeight: 22,
    color: colors.textSecondary,
    marginBottom: 22,
  },
  card: {
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.08)',
    marginBottom: 20,
  },
  cardTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
    color: colors.textPrimary,
    marginBottom: 8,
  },
  cardBody: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 22,
    color: colors.textSecondary,
  },
  warnBox: {
    backgroundColor: 'rgba(225, 29, 72, 0.08)',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(225, 29, 72, 0.24)',
    marginBottom: 18,
    gap: 8,
  },
  warnTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
    color: '#E11D48',
  },
  warnText: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 19,
    color: colors.textPrimary,
  },
  settingsButton: {
    alignSelf: 'flex-start',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.14)',
  },
  settingsButtonText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.textPrimary,
  },
  secondaryButton: {
    marginTop: 12,
    alignItems: 'center',
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.14)',
  },
  secondaryButtonText: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.textPrimary,
  },
  backButton: {
    marginTop: 14,
    alignItems: 'center',
    paddingVertical: 10,
  },
  backButtonText: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.textSecondary,
  },
});
