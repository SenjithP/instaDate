import { LinearGradient } from 'expo-linear-gradient';
import * as Location from 'expo-location';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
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
import { getConnectedSocket } from '../../services/socketClient';
import { colors, fonts, radii } from '../../theme/tokens';

export default function LocationShareCompassRoute() {
  const { matchId, peerName } = useLocalSearchParams<{
    matchId: string;
    peerName?: string;
  }>();
  const { user } = useAuth();
  const reducedMotion = useReducedMotion();

  const [state, setState] = useState<LocationConsentResponse | null>(null);
  const [myConsent, setMyConsent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [headingDeg, setHeadingDeg] = useState(0);

  const arrowAngle = useSharedValue(0);

  const updateConsent = useCallback(
    async (enabled: boolean, silent = false) => {
      if (!matchId) return;
      if (!silent) setLoading(true);
      try {
        if (enabled) {
          await pushCurrentLocationOnce(true);
        }
        const res = await proximityApi.updateLocationConsent(matchId, enabled);
        setState(res);
        setMyConsent(res.myConsent);
      } catch (err) {
        if (!silent) {
          Alert.alert(
            'Location sharing failed',
            err instanceof Error ? err.message : 'Please try again.'
          );
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [matchId]
  );

  useEffect(() => {
    if (!matchId) return;
    let active = true;
    void proximityApi
      .getLocationConsent(matchId)
      .then((res) => {
        if (!active) return;
        setState(res);
        setMyConsent(res.myConsent);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [matchId]);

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
        // Only react to the partner's consent change to avoid self-trigger loops
        if (payload.userId && payload.userId === user?.id) return;
        if (myConsent) {
          void updateConsent(true, true).catch(() => {});
        }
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
  }, [matchId, myConsent, updateConsent]);

  useEffect(() => {
    if (!state?.active || Platform.OS === 'web') return;

    let headingSub: Location.LocationSubscription | null = null;
    let magSub: { remove: () => void } | null = null;

    void (async () => {
      try {
        headingSub = await Location.watchHeadingAsync((h) => {
          setHeadingDeg(h.trueHeading >= 0 ? h.trueHeading : h.magHeading);
        });
      } catch {
        try {
          // eslint-disable-next-line @typescript-eslint/no-require-imports
          const { Magnetometer } =
            require('expo-sensors') as typeof import('expo-sensors');
          Magnetometer.setUpdateInterval(250);
          magSub = Magnetometer.addListener(({ x, y }) => {
            const angle = Math.atan2(y, x) * (180 / Math.PI);
            setHeadingDeg((angle + 360) % 360);
          });
        } catch {
          // Magnetometer unavailable in current runtime
        }
      }
    })();

    return () => {
      headingSub?.remove();
      magSub?.remove();
    };
  }, [state?.active]);

  useEffect(() => {
    if (!state?.active || !matchId) return;
    let active = true;
    const timer = setInterval(() => {
      void (async () => {
        try {
          await pushCurrentLocationOnce(true);
          const res = await proximityApi.updateLocationConsent(matchId, true);
          if (active) setState(res);
        } catch {
          // Best-effort live compass refresh
        }
      })();
    }, 5_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [matchId, state?.active]);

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
                disabled={loading}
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
                <Animated.View style={[styles.arrowWrap, arrowStyle]}>
                  <Svg width={70} height={70} viewBox="0 0 70 70">
                    <Polygon
                      points="35,6 52,58 35,46 18,58"
                      fill="#15803D"
                    />
                  </Svg>
                </Animated.View>
              </View>

              <Text style={styles.compassHeadline}>
                {partnerLabel} is ~{state.approximateDistanceMeters ?? 300} m away (
                {state.cardinalDirection ?? 'N'})
              </Text>
              <Text style={styles.compassNote}>
                Approximate direction only — auto-stops in 60 min.
              </Text>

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
});
