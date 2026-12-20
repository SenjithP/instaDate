import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MediaPromptsBackground } from '../components/MediaPromptsBackground';
import { PrimaryGradientButton } from '../components/PrimaryGradientButton';
import { authApi, type VerificationStatusResponse } from '../services/authApi';
import { colors, fonts } from '../theme/tokens';

interface VerificationFailedScreenProps {
  onRetrySelfie: () => void;
  onRetryAge?: () => void;
  onTryGovernmentId: () => void;
  onAppeal: () => void;
}

export function VerificationFailedScreen({
  onRetrySelfie,
  onRetryAge,
  onTryGovernmentId,
  onAppeal,
}: VerificationFailedScreenProps) {
  const insets = useSafeAreaInsets();
  const [statusData, setStatusData] =
    useState<VerificationStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    void authApi
      .fetchVerificationStatus()
      .then((res) => {
        if (active) setStatusData(res);
      })
      .catch(() => { if (active) setStatusData(null); })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const selfieFailed = statusData?.selfieStatus === 'REJECTED';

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
          <Text style={styles.badgeText}>VERIFICATION NEEDED</Text>
        </View>

        <Text style={styles.title}>We couldn&apos;t verify you yet</Text>

        {loading ? (
          <ActivityIndicator size="small" color={colors.brandPrimary} />
        ) : (
          <View style={styles.reasonCard} testID="verification-failure-reason">
            <Text style={styles.reasonTitle}>What happened</Text>
            <Text style={styles.reasonText}>
              {statusData?.failureReason ??
                'Your photo or age check did not pass. You can try again in bright lighting, verify with a government ID, or submit an appeal.'}
            </Text>
          </View>
        )}

        <View style={styles.actions}>
          {selfieFailed ? (
            <PrimaryGradientButton
              label="Try live selfie again"
              onPress={onRetrySelfie}
              testID="verification-retry-selfie"
            />
          ) : (
            <PrimaryGradientButton
              label="Verify with Government ID"
              onPress={onTryGovernmentId}
              testID="verification-try-govtid"
            />
          )}

          {selfieFailed ? (
            <Pressable
              onPress={onTryGovernmentId}
              style={styles.secondaryButton}
              testID="verification-alt-govtid"
            >
              <Text style={styles.secondaryButtonText}>
                Use government ID after the required live selfie
              </Text>
            </Pressable>
          ) : null}

          {!selfieFailed && onRetryAge && (
            <Pressable onPress={onRetryAge} style={styles.secondaryButton} testID="verification-retry-age">
              <Text style={styles.secondaryButtonText}>Try age verification again</Text>
            </Pressable>
          )}
          {statusData?.canAppeal && <Pressable
            onPress={onAppeal}
            style={styles.secondaryButton}
            testID="verification-appeal-button"
          >
            <Text style={styles.secondaryButtonText}>Submit an appeal</Text>
          </Pressable>}
        </View>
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
    marginBottom: 18,
  },
  reasonCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(225, 29, 72, 0.2)',
    marginBottom: 24,
  },
  reasonTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.textPrimary,
    marginBottom: 6,
  },
  reasonText: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 21,
    color: colors.textSecondary,
  },
  actions: {
    gap: 12,
  },
  secondaryButton: {
    alignItems: 'center',
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.14)',
  },
  secondaryButtonText: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.textPrimary,
  },
});
