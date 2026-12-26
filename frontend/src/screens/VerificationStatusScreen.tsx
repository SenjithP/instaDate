import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MediaPromptsBackground } from '../components/MediaPromptsBackground';
import { PrimaryGradientButton } from '../components/PrimaryGradientButton';
import { BackArrowIcon } from '../components/aboutMe/AboutMeIcons';
import { authApi, type VerificationStatusResponse } from '../services/authApi';
import { colors, fonts } from '../theme/tokens';

interface VerificationStatusScreenProps {
  onApproved: () => Promise<void> | void;
  onSupport?: () => void;
  onRejected: (status: VerificationStatusResponse) => void;
  onUnderageBlocked: () => void;
}

export function VerificationStatusScreen({
  onApproved,
  onSupport,
  onRejected,
  onUnderageBlocked,
}: VerificationStatusScreenProps) {
  const insets = useSafeAreaInsets();
  const [statusData, setStatusData] =
    useState<VerificationStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [checking, setChecking] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const statusReqSeqRef = useRef(0);
  const statusInFlightRef = useRef(false);
  const navigatedRef = useRef(false);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const loadStatus = useCallback(
    async (isManual = false) => {
      if (statusInFlightRef.current) return;
      if (navigatedRef.current) return;
      statusInFlightRef.current = true;
      const reqSeq = ++statusReqSeqRef.current;
      if (isManual) setChecking(true);
      setErrorMessage(null);
      try {
        const res = await authApi.fetchVerificationStatus();
        if (!isMountedRef.current || reqSeq !== statusReqSeqRef.current || navigatedRef.current) {
          return;
        }
        setStatusData(res);
        if (res.isUnderageBlocked) {
          await onUnderageBlocked();
          navigatedRef.current = true;
          return;
        }
        if (res.overallStatus === 'APPROVED') {
          await onApproved();
          navigatedRef.current = true;
          return;
        }
        if (res.overallStatus === 'REJECTED') {
          await onRejected(res);
          navigatedRef.current = true;
          return;
        }
      } catch (err) {
        if (!isMountedRef.current || reqSeq !== statusReqSeqRef.current) return;
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'Unable to check verification status right now.'
        );
      } finally {
        statusInFlightRef.current = false;
        if (isMountedRef.current) {
          setLoading(false);
          setChecking(false);
        }
      }
    },
    [onApproved, onRejected, onUnderageBlocked]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadStatus(false);
    }, 0);
    return () => {
      clearTimeout(timer);
    };
  }, [loadStatus]);

  useEffect(() => {
    if (
      statusData?.overallStatus !== 'PENDING' &&
      statusData?.overallStatus !== 'APPEALED'
    ) {
      return;
    }

    const timer = setInterval(() => {
      void loadStatus(false);
    }, 5000);

    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') {
        void loadStatus(false);
      }
    });

    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [statusData?.overallStatus, loadStatus]);

  const isAppealed = statusData?.overallStatus === 'APPEALED';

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
          <Text style={styles.badgeText}>
            {isAppealed ? 'APPEAL UNDER REVIEW' : 'VERIFICATION IN PROGRESS'}
          </Text>
        </View>

        <Text style={styles.title}>
          {isAppealed
            ? 'Your appeal is under review'
            : 'Reviewing your verification'}
        </Text>
        <Text style={styles.subtitle}>
          {isAppealed
            ? `Our safety team reviews appeals within ${statusData?.appeal?.targetReviewHours ?? 24} hours. Discovery remains locked until your verification is approved.`
            : 'We are confirming both your live selfie and 18+ age check. This screen updates automatically when your status changes.'}
        </Text>

        {loading ? (
          <View style={styles.loadingCard}>
            <ActivityIndicator size="large" color={colors.brandPrimary} />
            <Text style={styles.loadingText}>Checking verification status...</Text>
          </View>
        ) : (
          <View style={styles.statusCard} testID="verification-status-card">
            <View style={styles.statusRow}>
              <Text style={styles.statusLabel}>Live Selfie Check</Text>
              <Text style={styles.statusValue}>
                {statusData?.selfieStatus ?? 'PENDING'}
              </Text>
            </View>
            <View style={styles.statusRow}>
              <Text style={styles.statusLabel}>18+ Age Assurance</Text>
              <Text style={styles.statusValue}>
                {statusData?.ageStatus ?? 'PENDING'}
              </Text>
            </View>
            <View style={styles.divider} />
            <Text style={styles.noteText}>
              Discovery, matching, and chats stay locked while verification is{' '}
              {statusData?.overallStatus === 'APPEALED'
                ? 'being appealed'
                : 'pending'}
              .
            </Text>
          </View>
        )}

        {errorMessage ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{errorMessage}</Text>
          </View>
        ) : null}

        <PrimaryGradientButton
          label="Check status"
          onPress={() => void loadStatus(true)}
          isLoading={checking}
          testID="verification-check-status"
        />

        {statusData?.overallStatus === 'REJECTED' ? (
          <Pressable
            onPress={() => onRejected(statusData)}
            style={styles.secondaryButton}
          >
            <Text style={styles.secondaryButtonText}>View failure options</Text>
          </Pressable>
        ) : null}
        {onSupport && (
          <Pressable onPress={onSupport} style={styles.secondaryButton} testID="verification-support">
            <Text style={styles.secondaryButtonText}>Contact support</Text>
          </Pressable>
        )}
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
    marginBottom: 24,
  },
  loadingCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderRadius: 18,
    padding: 28,
    alignItems: 'center',
    gap: 12,
    marginBottom: 24,
  },
  loadingText: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.textSecondary,
  },
  statusCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.08)',
    gap: 12,
    marginBottom: 24,
  },
  statusRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  statusLabel: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.textPrimary,
  },
  statusValue: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.brandPrimary,
  },
  divider: {
    height: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.08)',
    marginVertical: 4,
  },
  noteText: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 19,
    color: colors.textSecondary,
  },
  errorBox: {
    backgroundColor: 'rgba(225, 29, 72, 0.08)',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(225, 29, 72, 0.25)',
    marginBottom: 16,
  },
  errorText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: '#E11D48',
  },
  secondaryButton: {
    marginTop: 12,
    alignItems: 'center',
    paddingVertical: 12,
  },
  secondaryButtonText: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.brandPrimary,
  },
});
