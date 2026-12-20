import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ProfileBackground } from '../components/ProfileBackground';
import { ProximityMatchModal } from '../components/proximity/ProximityMatchModal';
import { AnimatedPressable } from '../components/ui/AnimatedPressable';
import { ResponsiveContainer } from '../components/ui/ResponsiveContainer';
import { SurfaceCard } from '../components/ui/SurfaceCard';
import { useAuth } from '../context/AuthContext';
import { proximityApi } from '../services/proximityApi';
import { getConnectedSocket } from '../services/socketClient';
import { colors, fonts, radii } from '../theme/tokens';
import {
  executeWithdrawInterest,
  type PendingInterestState,
} from '../utils/interestWithdrawal';
import {
  clearActiveInterestId,
  getActiveInterestId,
  saveActiveInterestId,
} from '../utils/pendingInterestStorage';

function computeRemainingInterestSeconds(expiresAt: string, nowMs: number): number {
  const diff = new Date(expiresAt).getTime() - nowMs;
  if (!Number.isFinite(diff) || diff <= 0) return 0;
  return Math.ceil(diff / 1000);
}

function formatCountdown(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')} remaining`;
}

export function InterestSentScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const params = useLocalSearchParams<{
    interestId?: string;
    toUserId?: string;
    toName?: string;
    expiresAt?: string;
  }>();

  const [pending, setPending] = useState<PendingInterestState | null>(() =>
    params.interestId && params.toUserId && params.expiresAt
      ? {
          id: params.interestId,
          toUserId: params.toUserId,
          toName: params.toName ?? 'Nearby user',
          expiresAt: params.expiresAt,
        }
      : null
  );
  const [confirmingWithdraw, setConfirmingWithdraw] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const [withdrawError, setWithdrawError] = useState<string | null>(null);
  const [matchPopup, setMatchPopup] = useState<{
    matchId: string;
    partnerUserId?: string;
    partnerName: string;
    sharedInterests?: string[];
  } | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const handleContinueBrowsing = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)/radar' as never);
    }
  }, [router]);

  // Reconcile authoritative interest status on mount (handles app restarts cleanly)
  useEffect(() => {
    let active = true;
    const t = setTimeout(() => {
      void (async () => {
        const targetId =
          params.interestId ??
          (user?.id ? await getActiveInterestId(user.id) : null);
        if (!active || !targetId) return;
        if (user?.id) {
          await saveActiveInterestId(user.id, targetId);
        }
        try {
          const res = await proximityApi.getInterestStatus(targetId);
          if (!active) return;
          const item = res.interest;
          if (item.status === 'PENDING') {
            if (new Date(item.expiresAt).getTime() <= Date.now()) {
              if (user?.id) await clearActiveInterestId(user.id);
              router.replace('/interest-expired' as never);
              return;
            }
            setPending({
              id: item.id,
              toUserId: item.toUserId,
              toName: item.toName,
              expiresAt: item.expiresAt,
            });
            return;
          }
          if (user?.id) await clearActiveInterestId(user.id);
          setPending(null);
          if (item.status === 'ACCEPTED') {
            if (res.matchId) {
              setMatchPopup({
                matchId: res.matchId,
                partnerUserId: item.toUserId,
                partnerName: item.toName,
                sharedInterests: res.sharedInterests ?? [],
              });
            } else {
              handleContinueBrowsing();
            }
            return;
          }
          if (item.status === 'WITHDRAWN' || item.status === 'SKIPPED') {
            handleContinueBrowsing();
            return;
          }
          if (item.status === 'EXPIRED') {
            router.replace('/interest-expired' as never);
          }
        } catch {
          // Keep current param state on transient network failure
        }
      })();
    }, 0);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [handleContinueBrowsing, params.interestId, router, user?.id]);

  const remainingSeconds = useMemo(() => {
    if (!pending) return 0;
    return computeRemainingInterestSeconds(pending.expiresAt, nowMs);
  }, [nowMs, pending]);

  useEffect(() => {
    if (!pending || matchPopup) return;
    const timer = setInterval(() => {
      const nextNow = Date.now();
      setNowMs(nextNow);
      if (new Date(pending.expiresAt).getTime() <= nextNow) {
        clearInterval(timer);
        if (user?.id) void clearActiveInterestId(user.id);
        router.replace('/interest-expired' as never);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [matchPopup, pending, router, user?.id]);

  useEffect(() => {
    if (!pending || matchPopup) return;
    let active = true;
    let cleanup: (() => void) | undefined;
    void getConnectedSocket().then((sock) => {
      if (!sock || !active) return;
      const onMatchCreated = (payload: {
        matchId: string;
        partnerUserId?: string;
        sharedInterests?: string[];
      }) => {
        if (payload.partnerUserId && payload.partnerUserId === pending.toUserId) {
          setPending(null);
          if (user?.id) void clearActiveInterestId(user.id);
          setMatchPopup({
            matchId: payload.matchId,
            partnerUserId: payload.partnerUserId,
            partnerName: pending.toName,
            sharedInterests: payload.sharedInterests ?? [],
          });
        }
      };
      const onInterestExpired = (payload: { interestId?: string }) => {
        if (payload.interestId && payload.interestId === pending.id) {
          if (user?.id) void clearActiveInterestId(user.id);
          router.replace('/interest-expired' as never);
        }
      };
      sock.on('match_created', onMatchCreated);
      sock.on('interest_expired', onInterestExpired);
      cleanup = () => {
        sock.off('match_created', onMatchCreated);
        sock.off('interest_expired', onInterestExpired);
      };
    });
    return () => {
      active = false;
      cleanup?.();
    };
  }, [matchPopup, pending, router, user?.id]);

  const handleConfirmWithdraw = useCallback(async () => {
    if (!pending || withdrawing) return;
    setWithdrawing(true);
    setWithdrawError(null);
    try {
      const outcome = await executeWithdrawInterest({
        pendingInterest: pending,
        isWithdrawing: false,
        withdrawFn: (id) => proximityApi.withdrawInterest(id),
      });
      if (outcome.kind === 'WITHDRAWN' || outcome.kind === 'ALREADY_HANDLED') {
        if (user?.id) await clearActiveInterestId(user.id);
        if (router.canGoBack()) {
          router.back();
        } else {
          router.replace('/(tabs)/radar' as never);
        }
        return;
      }
      if (outcome.kind === 'EXPIRED') {
        if (user?.id) await clearActiveInterestId(user.id);
        router.replace('/interest-expired' as never);
        return;
      }
      if (
        outcome.kind === 'RETRYABLE_ERROR' ||
        outcome.kind === 'FORBIDDEN' ||
        outcome.kind === 'NOT_FOUND'
      ) {
        setWithdrawError(outcome.message);
      }
    } finally {
      setWithdrawing(false);
    }
  }, [pending, router, user?.id, withdrawing]);

  return (
    <LinearGradient colors={colors.canvasGradient} style={{ flex: 1 }}>
      <ProfileBackground />
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <ResponsiveContainer style={styles.container}>
          <View style={styles.topRow}>
            <Pressable
              onPress={handleContinueBrowsing}
              style={styles.topBtn}
              testID="interest-sent-back"
            >
              <Text style={styles.topBtnText}>← Back</Text>
            </Pressable>
            <Pressable
              onPress={() => router.push('/help-center' as never)}
              style={styles.topBtn}
              testID="interest-sent-help"
            >
              <Text style={styles.topBtnText}>Help</Text>
            </Pressable>
          </View>

          <View style={styles.centerWrap}>
            <SurfaceCard style={styles.card}>
              <Text style={styles.title} testID="interest-sent-title">
                Interest sent
              </Text>
              <Text style={styles.subtitle}>
                Waiting for {pending?.toName ?? 'them'} to respond.
              </Text>

              <View style={styles.timerPill}>
                <Text style={styles.timerText} testID="interest-sent-countdown">
                  {formatCountdown(remainingSeconds)}
                </Text>
              </View>

              {withdrawError ? (
                <View style={styles.errorBox} testID="interest-sent-error">
                  <Text style={styles.errorText}>{withdrawError}</Text>
                  <Pressable
                    onPress={() => void handleConfirmWithdraw()}
                    style={styles.retryBtn}
                    testID="interest-sent-retry"
                  >
                    <Text style={styles.retryBtnText}>Retry</Text>
                  </Pressable>
                </View>
              ) : null}

              {confirmingWithdraw ? (
                <View style={styles.confirmBox} testID="interest-sent-confirm-box">
                  <Text style={styles.confirmText}>
                    Withdraw this interest? They will no longer see it in Likes.
                  </Text>
                  <View style={styles.confirmRow}>
                    <Pressable
                      disabled={withdrawing}
                      onPress={() => setConfirmingWithdraw(false)}
                      style={styles.cancelBtn}
                      testID="interest-sent-cancel-withdraw"
                    >
                      <Text style={styles.cancelBtnText}>Keep waiting</Text>
                    </Pressable>
                    <Pressable
                      disabled={withdrawing}
                      onPress={() => void handleConfirmWithdraw()}
                      style={styles.confirmWithdrawBtn}
                      testID="interest-sent-confirm-withdraw"
                    >
                      <Text style={styles.confirmWithdrawText}>
                        {withdrawing ? 'Withdrawing...' : 'Confirm withdraw'}
                      </Text>
                    </Pressable>
                  </View>
                </View>
              ) : (
                <AnimatedPressable
                  onPress={() => setConfirmingWithdraw(true)}
                  disabled={!pending || withdrawing}
                  style={styles.withdrawBtn}
                  testID="interest-sent-withdraw-button"
                >
                  <Text style={styles.withdrawBtnText}>Withdraw interest</Text>
                </AnimatedPressable>
              )}

              <AnimatedPressable
                onPress={handleContinueBrowsing}
                style={styles.continueBtn}
                testID="interest-sent-continue-button"
              >
                <Text style={styles.continueBtnText}>Continue browsing</Text>
              </AnimatedPressable>
            </SurfaceCard>
          </View>
        </ResponsiveContainer>

        <ProximityMatchModal
          visible={Boolean(matchPopup)}
          matchId={matchPopup?.matchId ?? null}
          partnerName={matchPopup?.partnerName ?? 'Your Match'}
          sharedInterests={matchPopup?.sharedInterests ?? []}
          onSendMessage={(id) => {
            const pId = matchPopup?.partnerUserId ?? '';
            const pName = matchPopup?.partnerName ?? 'Match';
            setMatchPopup(null);
            router.replace(
              `/chat/${encodeURIComponent(id)}?peerId=${encodeURIComponent(pId)}&peerName=${encodeURIComponent(pName)}` as never
            );
          }}
          onMeetNow={(id) => {
            const name = matchPopup?.partnerName ?? 'Your Match';
            setMatchPopup(null);
            router.replace(`/meet-now/${encodeURIComponent(id)}?peerName=${encodeURIComponent(name)}` as never);
          }}
          onClose={() => {
            setMatchPopup(null);
            handleContinueBrowsing();
          }}
        />
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  container: { flex: 1, paddingHorizontal: 20, paddingTop: 12 },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  topBtn: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.borderInput,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: radii.pill,
  },
  topBtnText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.brandPrimary,
  },
  centerWrap: {
    flex: 1,
    justifyContent: 'center',
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: radii.modal,
    padding: 24,
    borderWidth: 1,
    borderColor: colors.borderSheet,
    alignItems: 'center',
  },
  title: {
    fontFamily: fonts.extraBold,
    fontSize: 23,
    color: colors.brandPrimary,
    marginBottom: 6,
  },
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: 16,
  },
  timerPill: {
    backgroundColor: '#F3E8FF',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: radii.pill,
    marginBottom: 20,
  },
  timerText: {
    fontFamily: fonts.extraBold,
    fontSize: 15,
    color: colors.brandPrimary,
  },
  errorBox: {
    width: '100%',
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
    alignItems: 'center',
    gap: 8,
  },
  errorText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: '#B91C1C',
    textAlign: 'center',
  },
  retryBtn: {
    backgroundColor: '#B91C1C',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: radii.pill,
  },
  retryBtnText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.white,
  },
  confirmBox: {
    width: '100%',
    backgroundColor: '#FAF5FF',
    borderWidth: 1,
    borderColor: colors.borderInput,
    borderRadius: 14,
    padding: 12,
    marginBottom: 10,
    gap: 10,
  },
  confirmText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.brandPrimary,
    textAlign: 'center',
  },
  confirmRow: {
    flexDirection: 'row',
    gap: 8,
  },
  cancelBtn: {
    flex: 1,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.borderInput,
    borderRadius: radii.pill,
    paddingVertical: 10,
    alignItems: 'center',
  },
  cancelBtnText: {
    fontFamily: fonts.bold,
    fontSize: 12.5,
    color: colors.brandPrimary,
  },
  confirmWithdrawBtn: {
    flex: 1,
    backgroundColor: '#DC2626',
    borderRadius: radii.pill,
    paddingVertical: 10,
    alignItems: 'center',
  },
  confirmWithdrawText: {
    fontFamily: fonts.bold,
    fontSize: 12.5,
    color: colors.white,
  },
  withdrawBtn: {
    width: '100%',
    backgroundColor: '#FEE2E2',
    borderRadius: radii.pill,
    paddingVertical: 13,
    alignItems: 'center',
    marginBottom: 10,
  },
  withdrawBtnText: {
    fontFamily: fonts.extraBold,
    fontSize: 14,
    color: '#B91C1C',
  },
  continueBtn: {
    width: '100%',
    backgroundColor: colors.brandPrimary,
    borderRadius: radii.pill,
    paddingVertical: 14,
    alignItems: 'center',
  },
  continueBtnText: {
    fontFamily: fonts.extraBold,
    fontSize: 15,
    color: colors.white,
  },
});
