import { LinearGradient } from 'expo-linear-gradient';
import * as Location from 'expo-location';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Polygon } from 'react-native-svg';
import { useNetInfo } from '@react-native-community/netinfo';
import { ProfileBackground } from '../../components/ProfileBackground';
import { AnimatedPressable } from '../../components/ui/AnimatedPressable';
import { ResponsiveContainer } from '../../components/ui/ResponsiveContainer';
import { ScreenHeader } from '../../components/ui/ScreenHeader';
import { SurfaceCard } from '../../components/ui/SurfaceCard';
import { useAuth } from '../../context/AuthContext';
import { pushCurrentLocationOnce } from '../../services/backgroundDiscovery';
import {
  proximityApi,
  type LocationConsentResponse,
} from '../../services/proximityApi';
import {
  flushPendingCompassStop,
  hasPendingCompassStop,
  queuePendingCompassStop,
  subscribeCompassRevocation,
} from '../../services/compassRevocation';
import { getConnectedSocket } from '../../services/socketClient';
import { colors, fonts, radii } from '../../theme/tokens';

const MAX_SHARE_DURATION_MINUTES = 60;

function formatCountdown(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
}

export default function LocationShareCompassRoute() {
  const { matchId, peerName } = useLocalSearchParams<{
    matchId: string;
    peerName?: string;
  }>();
  const { user } = useAuth();
  const userId = user?.id;
  const reducedMotion = useReducedMotion();

  const [state, setState] = useState<LocationConsentResponse | null>(null);
  const [myConsent, setMyConsent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [headingDeg, setHeadingDeg] = useState(0);
  const [headingSupported, setHeadingSupported] = useState(Platform.OS !== 'web');
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [pendingStop, setPendingStop] = useState(false);
  const pendingStopRef = useRef(false);
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);

  const arrowAngle = useSharedValue(0);

  const [shareDuration, setShareDuration] = useState(60); // max 60 minutes (server-enforced)
  const [gpsFresh, setGpsFresh] = useState(false);

  const netInfo = useNetInfo();
  const isOnline = netInfo.isConnected ?? true;

  const applyLockedState = useCallback(() => {
    setMyConsent(false);
    setGpsFresh(false);
    setRemainingSeconds(null);
    setState((prev) =>
      prev
        ? {
            ...prev,
            active: false,
            myConsent: false,
            compassAvailable: false,
            bearingDeg: undefined,
            cardinalDirection: undefined,
            expiresAt: null,
          }
        : null
    );
  }, []);

  const flushPendingStop = useCallback(async () => {
    if (!matchId || !userId) return;
    const isQueued = await hasPendingCompassStop(userId, matchId);
    if (!isQueued) {
      if (pendingStopRef.current) {
        pendingStopRef.current = false;
        setPendingStop(false);
        setRefreshError(null);
      }
      return;
    }
    pendingStopRef.current = true;
    setPendingStop(true);
    applyLockedState();

    if (!isOnline) return;
    const result = await flushPendingCompassStop(userId, matchId);
    if (result.status === 'cleared' || result.status === 'none') {
      pendingStopRef.current = false;
      setPendingStop(false);
      if (result.response) {
        setState(result.response);
        setMyConsent(result.response.myConsent);
      } else {
        applyLockedState();
      }
      setRefreshError(null);
    } else {
      pendingStopRef.current = true;
      setPendingStop(true);
      applyLockedState();
    }
  }, [matchId, userId, isOnline, applyLockedState]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void flushPendingStop();
    }, 0);
    return () => clearTimeout(timer);
  }, [flushPendingStop]);

  // Synchronize with background (_layout.tsx) revocation flushes so the switch unlocks on confirmed server stop
  useEffect(() => {
    if (!matchId || !userId) return;
    return subscribeCompassRevocation((event) => {
      if (event.userId !== userId || event.matchId !== matchId) return;
      if (event.status === 'cleared') {
        pendingStopRef.current = false;
        setPendingStop(false);
        setRefreshError(null);
        if (event.response) {
          setState(event.response);
          setMyConsent(event.response.myConsent);
        } else {
          applyLockedState();
        }
      }
    });
  }, [matchId, userId, applyLockedState]);

  const updateConsent = useCallback(
    async (enabled: boolean, silent = false) => {
      if (!matchId) return;

      // Stop sharing MUST disable locally immediately and persist revocation until server confirms
      if (!enabled) {
        pendingStopRef.current = true;
        setPendingStop(true);
        applyLockedState();
        const persisted = await queuePendingCompassStop(userId, matchId);

        if (!isOnline) {
          if (!silent) {
            setRefreshError(
              persisted
                ? 'Offline: sharing stopped locally and revocation queued.'
                : 'Offline: stopped in memory only (device storage unavailable). Keep this screen open and tap Retry when online.'
            );
          }
          return;
        }

        if (!silent) setLoading(true);
        try {
          const result = await flushPendingCompassStop(userId, matchId);
          if (result.status === 'cleared' || result.status === 'none') {
            pendingStopRef.current = false;
            setPendingStop(false);
            if (result.response) {
              setState(result.response);
              setMyConsent(result.response.myConsent);
            } else {
              applyLockedState();
            }
            setRefreshError(null);
          } else {
            // If userId wasn't available for queue storage, still perform direct revocation call
            if (!userId) {
              const res = await proximityApi.updateLocationConsent(matchId, false);
              pendingStopRef.current = false;
              setPendingStop(false);
              setState(res);
              setMyConsent(res.myConsent);
              setRefreshError(null);
            } else {
              setRefreshError(
                persisted
                  ? 'Unable to confirm stop with server; queued for retry.'
                  : 'Unable to confirm stop with server and device storage is unavailable. Keep this screen open and tap Retry.'
              );
            }
          }
        } catch (err) {
          setRefreshError(
            err instanceof Error
              ? `${err.message} (${persisted ? 'stop queued for retry' : 'memory-only stop; tap Retry'})`
              : persisted
                ? 'Unable to confirm stop with server; queued for retry.'
                : 'Unable to confirm stop with server and device storage is unavailable. Tap Retry.'
          );
        } finally {
          if (!silent) setLoading(false);
        }
        return;
      }

      // Enabling Compass NEVER activates optimistically while offline or while a stop is pending
      if (!isOnline) {
        setMyConsent(false);
        setRefreshError('Internet connection required to start location sharing.');
        if (!silent) {
          Alert.alert(
            'Offline',
            'Internet connection is required to start location sharing.'
          );
        }
        return;
      }

      if (pendingStopRef.current || (await hasPendingCompassStop(userId, matchId))) {
        pendingStopRef.current = true;
        setPendingStop(true);
        applyLockedState();
        const flushRes = await flushPendingCompassStop(userId, matchId);
        if (flushRes.status === 'queued') {
          setRefreshError(
            'Previous stop sharing request is still pending server confirmation. Please retry before re-enabling.'
          );
          if (!silent) {
            Alert.alert(
              'Stop Pending',
              'Your previous stop sharing request has not been confirmed by the server yet.'
            );
          }
          return;
        }
        pendingStopRef.current = false;
        setPendingStop(false);
      }

      if (!silent) setLoading(true);
      setRefreshError(null);
      try {
        await pushCurrentLocationOnce(true);
        const clampedDuration = Math.min(shareDuration, MAX_SHARE_DURATION_MINUTES);
        const res = await proximityApi.updateLocationConsent(matchId, true, clampedDuration);
        if (pendingStopRef.current) {
          applyLockedState();
          return;
        }
        setState(res);
        setMyConsent(res.myConsent);
        setGpsFresh(res.compassAvailable === true && res.bearingDeg != null);
      } catch (err) {
        setMyConsent(false);
        const message = err instanceof Error ? err.message : 'Please try again.';
        setRefreshError(message);
        if (!silent) {
          Alert.alert('Location sharing failed', message);
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [matchId, shareDuration, isOnline, userId, applyLockedState]
  );

  const refreshConsentState = useCallback(async () => {
    if (!matchId) return;
    // Pending revocation ALWAYS takes priority over polling/server refresh
    if (pendingStopRef.current || (await hasPendingCompassStop(userId, matchId))) {
      pendingStopRef.current = true;
      setPendingStop(true);
      applyLockedState();
      return;
    }

    try {
      const res = await proximityApi.getLocationConsent(matchId);
      // Re-check after await in case user pressed Stop while refresh was in flight
      if (pendingStopRef.current || (await hasPendingCompassStop(userId, matchId))) {
        pendingStopRef.current = true;
        setPendingStop(true);
        applyLockedState();
        return;
      }
      setState(res);
      setMyConsent(res.myConsent);
      setGpsFresh(res.compassAvailable === true && res.bearingDeg != null);
      setRefreshError(null);
    } catch {
      if (pendingStopRef.current) {
        applyLockedState();
        return;
      }
      setGpsFresh(false);
      setState((prev) =>
        prev
          ? {
              ...prev,
              compassAvailable: false,
              bearingDeg: undefined,
              cardinalDirection: undefined,
            }
          : prev
      );
      setRefreshError('Compass temporarily unavailable — reconnecting...');
    }
  }, [matchId, userId, applyLockedState]);

  useEffect(() => {
    if (!matchId) return;
    const timer = setTimeout(() => {
      void refreshConsentState();
    }, 0);
    return () => clearTimeout(timer);
  }, [matchId, refreshConsentState]);

  useEffect(() => {
    const targetBearing = state?.bearingDeg ?? 0;
    const relative = (targetBearing - headingDeg + 360) % 360;
    arrowAngle.value = reducedMotion
      ? relative
      : withSpring(relative, { damping: 14, stiffness: 120 });
  }, [arrowAngle, headingDeg, reducedMotion, state?.bearingDeg]);

  const arrowStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${arrowAngle.value}deg` }],
  }));

  useEffect(() => {
    if (!matchId) return;
    let active = true;
    let cleanup: (() => void) | undefined;

    void getConnectedSocket().then((sock) => {
      if (!sock || !active) return;
      sock.emit('join_match', { matchId });

      const onConsent = (payload: {
        matchId: string;
        userId?: string;
        bothEnabled: boolean;
      }) => {
        if (payload.matchId !== matchId) return;
        // Pending revocation ALWAYS takes priority over socket updates
        if (pendingStopRef.current) {
          applyLockedState();
          return;
        }
        // Read-only refresh on partner's consent change; never silently renew my consent
        if (payload.userId && payload.userId === userId) return;
        void proximityApi
          .getLocationConsent(matchId)
          .then(async (res) => {
            if (!active) return;
            if (pendingStopRef.current || (await hasPendingCompassStop(userId, matchId))) {
              pendingStopRef.current = true;
              setPendingStop(true);
              applyLockedState();
              return;
            }
            setState(res);
            setMyConsent(res.myConsent);
          })
          .catch(() => {});
      };

      const onStopped = (payload: { matchId: string }) => {
        if (payload.matchId !== matchId) return;
        setMyConsent(false);
        setState((prev) =>
          prev
            ? { ...prev, active: false, myConsent: false, peerConsent: false }
            : null
        );
      };

      sock.on('location_consent_updated', onConsent);
      sock.on('location_share_stopped', onStopped);
      cleanup = () => {
        sock.off('location_consent_updated', onConsent);
        sock.off('location_share_stopped', onStopped);
      };
    });

    return () => {
      active = false;
      cleanup?.();
    };
  }, [matchId, userId, applyLockedState]);

  useEffect(() => {
    if (!state?.active) return;
    if (Platform.OS === 'web') {
      const timer = setTimeout(() => setHeadingSupported(false), 0);
      return () => clearTimeout(timer);
    }

    let headingSub: Location.LocationSubscription | null = null;
    let magSub: { remove: () => void } | null = null;

    void (async () => {
      try {
        headingSub = await Location.watchHeadingAsync((h) => {
          setHeadingSupported(true);
          setHeadingDeg(h.trueHeading >= 0 ? h.trueHeading : h.magHeading);
        });
      } catch {
        try {
          const { Magnetometer } = await import('expo-sensors');
          const avail = await Magnetometer.isAvailableAsync();
          if (!avail) {
            setHeadingSupported(false);
            return;
          }
          Magnetometer.setUpdateInterval(250);
          setHeadingSupported(true);
          magSub = Magnetometer.addListener(({ x, y }) => {
            const angle = Math.atan2(y, x) * (180 / Math.PI);
            setHeadingDeg((angle + 360) % 360);
          });
        } catch {
          setHeadingSupported(false);
        }
      }
    })();

    return () => {
      headingSub?.remove();
      magSub?.remove();
    };
  }, [state?.active]);

  // Countdown + local expiry enforcement based on server expiresAt
  useEffect(() => {
    if (!state?.active || !state.expiresAt) {
      const timer = setTimeout(() => setRemainingSeconds(null), 0);
      return () => clearTimeout(timer);
    }
    const expiresAtMs = Date.parse(state.expiresAt);
    if (!Number.isFinite(expiresAtMs)) {
      const timer = setTimeout(() => setRemainingSeconds(null), 0);
      return () => clearTimeout(timer);
    }

    const tick = () => {
      const rem = Math.ceil((expiresAtMs - Date.now()) / 1000);
      if (rem <= 0) {
        setRemainingSeconds(0);
        setMyConsent(false);
        setGpsFresh(false);
        setState((prev) =>
          prev
            ? {
                ...prev,
                active: false,
                myConsent: false,
                compassAvailable: false,
                bearingDeg: undefined,
                cardinalDirection: undefined,
                expiresAt: null,
              }
            : null
        );
        return;
      }
      setRemainingSeconds(rem);
    };

    tick();
    const interval = setInterval(tick, 1_000);
    return () => clearInterval(interval);
  }, [state?.active, state?.expiresAt]);

  useEffect(() => {
    if (!state?.active || !matchId) return;
    let active = true;
    const timer = setInterval(() => {
      void (async () => {
        if (pendingStopRef.current || (await hasPendingCompassStop(userId, matchId))) {
          if (active) {
            pendingStopRef.current = true;
            setPendingStop(true);
            applyLockedState();
          }
          return;
        }
        try {
          await pushCurrentLocationOnce(true);
          const res = await proximityApi.getLocationConsent(matchId);
          if (!active) return;
          if (pendingStopRef.current || (await hasPendingCompassStop(userId, matchId))) {
            pendingStopRef.current = true;
            setPendingStop(true);
            applyLockedState();
            return;
          }
          setState(res);
          setMyConsent(res.myConsent);
          setGpsFresh(res.compassAvailable === true && res.bearingDeg != null);
          setRefreshError(null);
        } catch {
          if (active) {
            if (pendingStopRef.current) {
              applyLockedState();
              return;
            }
            setGpsFresh(false);
            setState((prev) =>
              prev
                ? {
                    ...prev,
                    compassAvailable: false,
                    bearingDeg: undefined,
                    cardinalDirection: undefined,
                  }
                : prev
            );
            setRefreshError('Compass temporarily unavailable — reconnecting...');
          }
        }
      })();
    }, 5_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [matchId, state?.active, userId, applyLockedState]);

  // Validate GPS freshness - hide arrow if no valid bearing or GPS is stale
  const isBearingAvailable = state?.compassAvailable === true && state?.bearingDeg != null && gpsFresh;

  const partnerLabel = peerName ?? 'Partner';

  return (
    <LinearGradient colors={colors.canvasGradient} style={{ flex: 1 }}>
      <ProfileBackground />
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <ResponsiveContainer>
          <ScreenHeader
            title="Share location"
            subtitle="Works only if BOTH of you agree."
            onBack={() => router.back()}
          />
        </ResponsiveContainer>

        <ResponsiveContainer style={styles.content}>
          <SurfaceCard style={styles.consentCard}>
            <View style={styles.consentRow}>
              <View>
                <Text style={styles.consentName}>You</Text>
                <Text style={styles.consentSub}>
                  {myConsent ? 'Sharing enabled' : 'Private'}
                </Text>
              </View>
              <Switch
                value={myConsent}
                disabled={loading || pendingStop}
                testID="compass-consent-switch"
                onValueChange={(val) => void updateConsent(val)}
                trackColor={{ false: '#E2C9F9', true: '#16A34A' }}
              />
            </View>

            <View style={styles.divider} />

            <View style={styles.consentRow}>
              <View>
                <Text style={styles.consentName}>{partnerLabel}</Text>
                <Text style={styles.consentSub}>
                  {state?.peerConsent ? 'Agreed to share' : 'Waiting...'}
                </Text>
              </View>
              <View
                style={[
                  styles.statusPill,
                  state?.peerConsent
                    ? styles.statusAgreed
                    : styles.statusWaiting,
                ]}
              >
                <Text
                  style={[
                    styles.statusText,
                    { color: state?.peerConsent ? '#15803D' : '#92400E' },
                  ]}
                >
                  {state?.peerConsent ? 'Agreed' : 'Waiting'}
                </Text>
              </View>
            </View>
          </SurfaceCard>

          {!state?.active && (
            <SurfaceCard style={styles.durationCard}>
              <Text style={styles.durationLabel}>Sharing duration (max {MAX_SHARE_DURATION_MINUTES} min)</Text>
              <View style={styles.durationPicker}>
                <View style={styles.durationOption}>
                  <Text style={styles.durationValue}>{shareDuration}</Text>
                  <Text style={styles.durationUnit}>min</Text>
                </View>
                <View style={styles.durationControls}>
                  <AnimatedPressable
                    onPress={() => setShareDuration((prev) => Math.max(5, prev - 5))}
                    style={styles.durationBtn}
                    disabled={shareDuration <= 5}
                  >
                    <Text style={styles.durationBtnText}>−</Text>
                  </AnimatedPressable>
                  <AnimatedPressable
                    onPress={() => setShareDuration((prev) => Math.min(MAX_SHARE_DURATION_MINUTES, prev + 5))}
                    style={styles.durationBtn}
                    disabled={shareDuration >= MAX_SHARE_DURATION_MINUTES}
                  >
                    <Text style={styles.durationBtnText}>+</Text>
                  </AnimatedPressable>
                </View>
              </View>
            </SurfaceCard>
          )}

          {refreshError ? (
            <SurfaceCard style={styles.errorBanner}>
              <Text style={styles.errorBannerText}>{refreshError}</Text>
              <AnimatedPressable
                onPress={() => (pendingStop ? void flushPendingStop() : void refreshConsentState())}
                style={styles.retryPill}
                testID="compass-retry-btn"
              >
                <Text style={styles.retryPillText}>Retry</Text>
              </AnimatedPressable>
            </SurfaceCard>
          ) : null}

          {loading ? (
            <ActivityIndicator
              color={colors.brandPrimary}
              style={{ marginVertical: 20 }}
            />
          ) : null}

          {state?.active ? (
            <View style={styles.compassCard}>
              <View style={styles.compassCircle}>
                <Svg width={200} height={200}>
                  <Circle
                    cx={100}
                    cy={100}
                    r={92}
                    stroke="#16A34A"
                    strokeWidth={3}
                    fill="#ECFDF5"
                  />
                </Svg>
                <Animated.View
                  style={[
                    styles.arrowWrap,
                    arrowStyle,
                    { opacity: isBearingAvailable && headingSupported ? 1 : 0 },
                  ]}
                >
                  <Svg width={70} height={70} viewBox="0 0 70 70">
                    <Polygon
                      points="35,6 52,58 35,46 18,58"
                      fill="#15803D"
                    />
                  </Svg>
                </Animated.View>
              </View>

              <Text style={styles.compassHeadline} testID="compass-headline">
                {isBearingAvailable && state.cardinalDirection
                  ? `${partnerLabel} is ${state.cardinalDirection} of you`
                  : `Waiting for ${partnerLabel}'s live GPS signal...`}
              </Text>
              <Text style={styles.compassNote} testID="compass-countdown">
                {remainingSeconds !== null
                  ? `Approximate direction only — auto-stops in ${formatCountdown(remainingSeconds)}.`
                  : 'Approximate direction only — active sharing window.'}
              </Text>

              {isBearingAvailable && !headingSupported ? (
                <Text style={styles.gpsStaleNote} testID="compass-sensor-fallback">
                  Device heading sensor unavailable — cardinal direction ({state.cardinalDirection}) is relative to true North.
                </Text>
              ) : null}

              {!isBearingAvailable && (
                <Text style={styles.gpsStaleNote}>
                  GPS signal updating... Arrow appears when both locations are fresh.
                </Text>
              )}

              <AnimatedPressable
                onPress={() => void updateConsent(false)}
                style={styles.stopBtn}
              >
                <Text style={styles.stopBtnText}>Stop sharing</Text>
              </AnimatedPressable>
            </View>
          ) : (
            <SurfaceCard style={styles.waitingCard}>
              <Text style={styles.waitingTitle}>Compass is locked</Text>
              <Text style={styles.waitingBody}>
                Toggle your switch ON and wait for {partnerLabel} to accept. No
                location is shared until both agree.
              </Text>
            </SurfaceCard>
          )}
        </ResponsiveContainer>
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.white,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.borderInput,
  },
  title: {
    fontFamily: fonts.extraBold,
    fontSize: 22,
    color: colors.brandPrimary,
  },
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textSecondary,
  },
  content: {
    paddingHorizontal: 18,
    paddingTop: 8,
    gap: 16,
  },
  consentCard: {
    backgroundColor: colors.white,
    borderRadius: radii.card,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.borderSheet,
  },
  consentRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  consentName: {
    fontFamily: fonts.extraBold,
    fontSize: 16,
    color: colors.brandPrimary,
  },
  consentSub: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 2,
  },
  divider: {
    height: 1,
    backgroundColor: colors.borderDivider,
    marginVertical: 12,
  },
  statusPill: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: radii.pill,
  },
  statusAgreed: { backgroundColor: '#DCFCE7' },
  statusWaiting: { backgroundColor: '#FEF3C7' },
  statusText: { fontFamily: fonts.bold, fontSize: 12 },
  compassCard: {
    backgroundColor: colors.white,
    borderRadius: radii.modal,
    padding: 22,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#BBF7D0',
  },
  compassCircle: {
    width: 200,
    height: 200,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  arrowWrap: {
    position: 'absolute',
    justifyContent: 'center',
    alignItems: 'center',
  },
  compassHeadline: {
    fontFamily: fonts.extraBold,
    fontSize: 17,
    color: '#15803D',
    textAlign: 'center',
    marginBottom: 6,
  },
  compassNote: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: 16,
  },
  stopBtn: {
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: radii.pill,
  },
  stopBtnText: {
    fontFamily: fonts.extraBold,
    fontSize: 14,
    color: '#B91C1C',
  },
  waitingCard: {
    backgroundColor: colors.white,
    borderRadius: radii.card,
    padding: 20,
    borderWidth: 1,
    borderColor: colors.borderDivider,
  },
  waitingTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.brandPrimary,
    marginBottom: 6,
  },
  waitingBody: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 19,
    color: colors.textSecondary,
  },
  gpsStaleNote: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: 16,
    fontStyle: 'italic',
  },
  durationCard: {
    backgroundColor: colors.white,
    borderRadius: radii.card,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.borderSheet,
  },
  durationLabel: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.brandPrimary,
    marginBottom: 12,
  },
  durationPicker: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 16,
  },
  durationOption: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4,
  },
  durationValue: {
    fontFamily: fonts.extraBold,
    fontSize: 32,
    color: colors.brandPrimary,
  },
  durationUnit: {
    fontFamily: fonts.regular,
    fontSize: 16,
    color: colors.textSecondary,
    marginBottom: 4,
  },
  durationControls: {
    flexDirection: 'row',
    gap: 12,
  },
  durationBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#F0F4F8',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.borderInput,
  },
  durationBtnText: {
    fontFamily: fonts.extraBold,
    fontSize: 20,
    color: colors.brandPrimary,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
    borderWidth: 1,
    padding: 12,
  },
  errorBannerText: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 12.5,
    color: '#B91C1C',
  },
  retryPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: colors.brandPrimary,
  },
  retryPillText: {
    color: '#FFFFFF',
    fontFamily: fonts.bold,
    fontSize: 12,
  },
});
