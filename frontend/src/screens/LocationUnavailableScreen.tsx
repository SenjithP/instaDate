import { LinearGradient } from 'expo-linear-gradient';
import React, { useState } from 'react';
import {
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
import { PermissionDeniedState } from '../components/recovery/PermissionDeniedState';
import { colors, fonts } from '../theme/tokens';
import {
  checkAndSyncPreciseLocation,
  type LocationGateReason,
} from '../utils/locationGate';

const REASON_COPY: Record<LocationGateReason, string> = {
  undetermined:
    'Precise location permission is required to discover verified people within 3 km.',
  denied:
    'Location permission is turned off. No new-person discovery is active right now.',
  approximate:
    'Only approximate location is enabled. Switch to Precise location in Settings to enforce the 3 km radius.',
  disabled:
    'Device GPS / Location Services are disabled. Turn on Location Services to discover nearby people.',
  stale:
    'Your last GPS fix is older than 3 minutes. Tap Retry to capture a fresh location.',
  inaccurate:
    'Current GPS accuracy error is over 150 metres. Move to an open spot and tap Retry.',
  unavailable:
    'We could not read a fresh GPS fix right now. No new-person discovery is active.',
};

interface LocationUnavailableScreenProps {
  initialReason?: LocationGateReason;
  onRecovered: () => Promise<void> | void;
  onOpenExistingChats: () => void;
  onBack: () => void;
}

export function LocationUnavailableScreen({
  initialReason = 'unavailable',
  onRecovered,
  onOpenExistingChats,
  onBack,
}: LocationUnavailableScreenProps) {
  const insets = useSafeAreaInsets();
  const [reason, setReason] = useState<LocationGateReason>(initialReason);
  const [retrying, setRetrying] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleRetry = async () => {
    if (retrying) return;
    setRetrying(true);
    setErrorMessage(null);
    try {
      const res = await checkAndSyncPreciseLocation({
        requestIfUndetermined: true,
      });
      if (res.ok) {
        await onRecovered();
        return;
      }
      setReason(res.reason);
      setErrorMessage(res.message);
    } finally {
      setRetrying(false);
    }
  };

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
          <Text style={styles.badgeText}>DISCOVERY PAUSED</Text>
        </View>

        <Text style={styles.title}>Location unavailable</Text>
        <Text style={styles.subtitle} testID="location-unavailable-reason">
          {errorMessage ?? REASON_COPY[reason]}
        </Text>

        {(reason === 'denied' || reason === 'approximate') ? (
          <PermissionDeniedState
            title="Precise location permission needed"
            description={REASON_COPY[reason]}
            onRetryPermission={() => void handleRetry()}
            onBack={onBack}
            testID="location-unavailable-permission-state"
          />
        ) : null}

        <View style={styles.infoCard}>
          <Text style={styles.infoTitle}>No new-person discovery is active</Text>
          <Text style={styles.infoBody}>
            PurpleFlag pauses Explore and Go Live whenever precise GPS is denied,
            stale (&gt;3 min), or inaccurate (&gt;150 m). Your existing matches
            and chats remain completely available.
          </Text>
        </View>

        <PrimaryGradientButton
          label="Retry GPS check"
          onPress={() => void handleRetry()}
          isLoading={retrying}
          testID="location-unavailable-retry"
        />

        {Platform.OS !== 'web' ? (
          <Pressable
            onPress={() => void Linking.openSettings()}
            style={styles.secondaryButton}
            testID="location-unavailable-settings"
          >
            <Text style={styles.secondaryButtonText}>Open Settings</Text>
          </Pressable>
        ) : null}

        <Pressable
          onPress={onOpenExistingChats}
          style={styles.secondaryButton}
          testID="location-unavailable-chats"
        >
          <Text style={styles.secondaryButtonText}>Existing chats</Text>
        </Pressable>

        <Pressable onPress={onBack} style={styles.backButton}>
          <Text style={styles.backButtonText}>Back to Home</Text>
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
    backgroundColor: 'rgba(225, 29, 72, 0.12)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    marginBottom: 16,
  },
  badgeText: {
    fontFamily: fonts.semiBold,
    fontSize: 11,
    letterSpacing: 0.8,
    color: '#E11D48',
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
    marginBottom: 20,
  },
  infoCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.08)',
    marginBottom: 24,
  },
  infoTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
    color: colors.textPrimary,
    marginBottom: 6,
  },
  infoBody: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 21,
    color: colors.textSecondary,
  },
  secondaryButton: {
    marginTop: 12,
    alignItems: 'center',
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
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
