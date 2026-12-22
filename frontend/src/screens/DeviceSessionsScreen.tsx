import React, { useCallback, useEffect, useState } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import {
  Alert,
  Platform,
  StyleSheet,
  Text,
  View,
  ScrollView,
  ActivityIndicator,
  RefreshControl,
  useWindowDimensions,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  withTiming,
} from 'react-native-reanimated';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAccessibility } from '../providers/AccessibilityProvider';
import { authApi, type DeviceSession } from '../services/authApi';
import { ScreenHeader } from '../components/ui/ScreenHeader';
import { SurfaceCard } from '../components/ui/SurfaceCard';
import { LavenderToast, type ToastPayload } from '../components/LavenderToast';
import { colors, fonts, getAccessibleColors, scaleFont, spacing } from '../theme/tokens';
import { InfoIcon, TrashIcon, DeviceMobileIcon, CheckCircleIcon, ClockIcon, GlobeIcon, ShieldIcon } from '../components/aboutMe/AboutMeIcons';
import { AnimatedPressable } from '../components/ui/AnimatedPressable';

interface SessionItemProps {
  session: DeviceSession;
  index: number;
  isRevoking: boolean;
  onRevoke: (sessionId: string) => void;
}

function SessionItem({ session, index, isRevoking, onRevoke }: SessionItemProps) {
  const { reducedMotion, textScale, highContrast } = useAccessibility();
  const a11y = getAccessibleColors(highContrast);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: withTiming(1, { duration: reducedMotion ? 0 : 300, easing: Easing.out(Easing.cubic) }),
    transform: [{ translateY: withTiming(0, { duration: reducedMotion ? 0 : 400, easing: Easing.out(Easing.cubic) }) }],
  }), [reducedMotion]);

  const handlePressRevoke = () => {
    const message = session.isCurrent
      ? 'This is your current session. Are you sure you want to sign out from this device?'
      : `Sign out from ${session.deviceInfo}?`;
    if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.confirm === 'function') {
      if (window.confirm(message)) {
        onRevoke(session.sessionId);
      }
      return;
    }
    Alert.alert(
      'Revoke Session',
      message,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: session.isCurrent ? 'Sign Out' : 'Revoke',
          style: 'destructive',
          onPress: () => onRevoke(session.sessionId),
        },
      ]
    );
  };

  const formatDate = (dateStr: string | null) => {
    if (!dateStr) return 'Unavailable';
    const date = new Date(dateStr);
    if (Number.isNaN(date.getTime())) return 'Unavailable';
    return date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const getDeviceType = (userAgent?: string) => {
    if (!userAgent) return 'Unknown';
    const ua = userAgent.toLowerCase();
    if (ua.includes('ios') || ua.includes('iphone') || ua.includes('ipad')) return 'iOS';
    if (ua.includes('android')) return 'Android';
    if (ua.includes('mac')) return 'macOS';
    if (ua.includes('windows')) return 'Windows';
    if (ua.includes('linux')) return 'Linux';
    return 'Mobile';
  };

  return (
    <Animated.View style={[styles.sessionCard, animatedStyle]}>
      <View style={styles.sessionHeader}>
        <View style={styles.deviceInfo}>
          <View style={[styles.deviceIconWrapper, { backgroundColor: session.isCurrent ? colors.surfaceSelectedBand : colors.surfaceSoftLavender }]}>
            <DeviceMobileIcon size={20} color={session.isCurrent ? colors.brandPrimary : colors.iconPrimary} />
            {session.isCurrent && (
              <View style={styles.currentBadge}>
                <CheckCircleIcon size={10} color={colors.success} />
              </View>
            )}
          </View>
          <View style={styles.deviceTexts}>
            <Text style={[
              styles.deviceName,
              session.isCurrent && { color: colors.brandPrimary }
            ]}>
              {session.deviceInfo || 'Unknown Device'}
              {session.isCurrent && <Text style={styles.currentLabel}> (Current)</Text>}
            </Text>
            <Text
              style={[
                styles.deviceMeta,
                { fontSize: scaleFont(12, textScale), color: a11y.textSecondary },
              ]}
            >
              {getDeviceType(session.userAgent)} • {session.ipAddress ? `IP: ${session.ipAddress}` : 'IP unknown'}
            </Text>
          </View>
        </View>
        {!session.isCurrent && (
          <AnimatedPressable
            onPress={handlePressRevoke}
            disabled={isRevoking}
            style={styles.revokeBtn}
            accessibilityRole="button"
            accessibilityLabel={`Revoke session for ${session.deviceInfo}`}
          >
            <TrashIcon size={18} color={isRevoking ? colors.textMuted : colors.error} />
          </AnimatedPressable>
        )}
      </View>

      <View style={styles.sessionDetails}>
        <View style={styles.detailRow}>
          <ClockIcon size={14} color={colors.textMuted} />
          <Text style={styles.detailText}>
            {session.isCurrent ? 'Active now' : `Last active: ${formatDate(session.lastActiveAt)}`}
          </Text>
        </View>
        <View style={styles.detailRow}>
          <GlobeIcon size={14} color={colors.textMuted} />
          <Text style={styles.detailText}>
            Created: {formatDate(session.createdAt)}
          </Text>
        </View>
      </View>
    </Animated.View>
  );
}

export function DeviceSessionsScreen() {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();

  const [sessions, setSessions] = useState<DeviceSession[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [revokingOthers, setRevokingOthers] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastPayload | null>(null);

  const loadSessions = useCallback(async () => {
    setLoadError(null);
    try {
      const data = await authApi.getSessions();
      setSessions(data);
    } catch (error) {
      console.error('Failed to load sessions:', error);
      setLoadError('Failed to load sessions. Please try again.');
      setToast({ title: 'Error', message: 'Failed to load sessions', variant: 'error' });
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  const handleRevoke = useCallback(async (sessionId: string) => {
    setRevokingId(sessionId);
    try {
      await authApi.revokeSession(sessionId);
      setSessions((prev) => prev.filter((s) => s.sessionId !== sessionId));
      setToast({ title: 'Success', message: 'Session revoked successfully', variant: 'success' });
    } catch (error) {
      console.error('Failed to revoke session:', error);
      setToast({ title: 'Error', message: 'Failed to revoke session', variant: 'error' });
    } finally {
      setRevokingId(null);
    }
  }, []);

  const handleRevokeOtherSessions = useCallback(() => {
    const otherCount = sessions.filter((s) => !s.isCurrent).length;
    if (otherCount === 0) return;
    const executeRevokeOthers = () => {
      void (async () => {
        setRevokingOthers(true);
        try {
          await authApi.revokeOtherSessions();
          await loadSessions();
          setToast({
            title: 'Success',
            message: 'Other device sessions revoked',
            variant: 'success',
          });
        } catch (error) {
          console.error('Failed to revoke other sessions:', error);
          setToast({
            title: 'Error',
            message: 'Failed to revoke other sessions',
            variant: 'error',
          });
        } finally {
          setRevokingOthers(false);
        }
      })();
    };
    const message = `Sign out from ${otherCount} other active ${otherCount === 1 ? 'device' : 'devices'}? Your current device will stay signed in.`;
    if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.confirm === 'function') {
      if (window.confirm(message)) {
        executeRevokeOthers();
      }
      return;
    }
    Alert.alert(
      'Sign out other devices',
      message,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Sign out others',
          style: 'destructive',
          onPress: executeRevokeOthers,
        },
      ]
    );
  }, [sessions, loadSessions]);

  const handleRefresh = useCallback(() => {
    setIsRefreshing(true);
    loadSessions();
  }, [loadSessions]);

  useEffect(() => {
    let mounted = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadSessions().finally(() => {
      if (mounted) {
        // Additional cleanup if needed
      }
    });
    return () => {
      mounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const isCompactHeight = height < 680;

  if (isLoading) {
    return (
      <LinearGradient
        colors={colors.canvasGradient}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={styles.root}
      >
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.brandPrimary} />
        </View>
      </LinearGradient>
    );
  }

  return (
    <LinearGradient
      colors={colors.canvasGradient}
      start={{ x: 0.5, y: 0 }}
      end={{ x: 0.5, y: 1 }}
      style={styles.root}
    >
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: insets.top + (isCompactHeight ? 8 : 12),
            paddingBottom: insets.bottom + (isCompactHeight ? 24 : 32),
          },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={handleRefresh}
            colors={[colors.brandPrimary]}
            progressBackgroundColor={colors.white}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        <ScreenHeader
          title="Device Sessions"
          subtitle="Manage your active sessions"
          onBack={() => {
            if (router.canGoBack()) {
              router.back();
            } else {
              router.replace('/home');
            }
          }}
        />

        {loadError ? (
          <View style={styles.emptyState}>
            <SurfaceCard style={styles.emptyCard} delayMs={100}>
              <View style={styles.emptyContent}>
                <ShieldIcon size={40} color={colors.error} />
                <Text style={styles.emptyTitle}>Couldn&apos;t load sessions</Text>
                <Text style={styles.emptyText}>{loadError}</Text>
                <AnimatedPressable
                  onPress={handleRefresh}
                  accessibilityRole="button"
                  style={styles.retryButton}
                >
                  <Text style={styles.retryButtonText}>Retry</Text>
                </AnimatedPressable>
              </View>
            </SurfaceCard>
          </View>
        ) : sessions.length === 0 ? (
          <View style={styles.emptyState}>
            <SurfaceCard style={styles.emptyCard} delayMs={100}>
              <View style={styles.emptyContent}>
                <ShieldIcon size={48} color={colors.iconPrimary} />
                <Text style={styles.emptyTitle}>No Active Sessions</Text>
                <Text style={styles.emptyText}>
                  You don&apos;t have any active sessions on other devices.
                </Text>
              </View>
            </SurfaceCard>
          </View>
        ) : (
          <View style={styles.sessionsList}>
            {sessions.map((session, index) => (
              <SessionItem
                key={session.sessionId}
                session={session}
                index={index}
                isRevoking={revokingId === session.sessionId}
                onRevoke={handleRevoke}
              />
            ))}
            {sessions.some((s) => !s.isCurrent) && (
              <AnimatedPressable
                onPress={handleRevokeOtherSessions}
                disabled={revokingOthers}
                accessibilityRole="button"
                accessibilityLabel="Sign out all other devices"
                style={styles.revokeAllButton}
              >
                <Text style={styles.revokeAllButtonText}>
                  {revokingOthers ? 'Signing out other devices...' : 'Sign out all other devices'}
                </Text>
              </AnimatedPressable>
            )}
          </View>
        )}

        <View style={styles.infoSection}>
          <SurfaceCard style={styles.infoCard} delayMs={200}>
            <View style={styles.infoRow}>
              <View style={styles.infoIconWrapper}>
                <InfoIcon size={20} color={colors.brandPrimary} />
              </View>
              <View style={styles.infoTexts}>
                <Text style={styles.infoTitle}>Session Security</Text>
                <Text style={styles.infoText}>
                  Your current session cannot be revoked from this screen. To sign out from this device, use the Sign Out option in Settings.
                </Text>
              </View>
            </View>
            <View style={styles.infoDivider} />
            <View style={styles.infoRow}>
              <View style={styles.infoIconWrapper}>
                <ShieldIcon size={20} color={colors.brandPrimary} />
              </View>
              <View style={styles.infoTexts}>
                <Text style={styles.infoTitle}>Automatic Cleanup</Text>
                <Text style={styles.infoText}>
                  Inactive sessions older than 30 days are automatically removed. Changing your password revokes all other sessions for security.
                </Text>
              </View>
            </View>
          </SurfaceCard>
        </View>

        <LavenderToast
          toast={toast}
          onDismiss={() => setToast(null)}
        />
      </ScrollView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: spacing.lg,
  },
  emptyState: {
    marginTop: spacing.xl,
  },
  emptyCard: {
    alignItems: 'center',
  },
  emptyContent: {
    alignItems: 'center',
    paddingVertical: spacing.xl,
    gap: spacing.md,
  },
  emptyTitle: {
    fontFamily: fonts.extraBold,
    fontSize: 18,
    color: colors.brandPrimary,
    textAlign: 'center',
  },
  emptyText: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.textSecondary,
    textAlign: 'center',
    maxWidth: 280,
  },
  sessionsList: {
    marginTop: spacing.lg,
    gap: spacing.md,
  },
  sessionCard: {
    gap: spacing.md,
  },
  sessionHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  deviceInfo: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minWidth: 0,
  },
  deviceIconWrapper: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  currentBadge: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.white,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: colors.success,
  },
  deviceTexts: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  deviceName: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
    color: colors.textPrimary,
    lineHeight: 20,
  },
  currentLabel: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: colors.brandPrimary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  deviceMeta: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textMuted,
    lineHeight: 16,
  },
  revokeBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.toastErrorBg,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.borderInput,
  },
  sessionDetails: {
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.borderDivider,
    gap: spacing.xs,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  detailText: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textSecondary,
    lineHeight: 16,
  },
  infoSection: {
    marginTop: spacing.xl,
    marginBottom: spacing.xl,
  },
  infoCard: {
    padding: spacing.lg,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  infoIconWrapper: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surfaceSoftLavender,
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 0,
    marginTop: 2,
  },
  infoTexts: {
    flex: 1,
    gap: spacing.xs,
  },
  infoTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.brandPrimary,
    lineHeight: 18,
  },
  infoText: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textSecondary,
    lineHeight: 18,
  },
  infoDivider: {
    height: 1,
    backgroundColor: colors.borderDivider,
    marginVertical: spacing.md,
  },
  retryButton: {
    marginTop: spacing.sm,
    backgroundColor: colors.brandPrimary,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.sm,
    borderRadius: 999,
  },
  retryButtonText: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.white,
  },
  revokeAllButton: {
    marginTop: spacing.md,
    borderWidth: 1.5,
    borderColor: colors.error,
    borderRadius: 999,
    paddingVertical: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
  },
  revokeAllButtonText: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.error,
  },
});