import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import Animated, {
  Easing,
  FadeInUp,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Line } from 'react-native-svg';
import { ProfileBackground } from '../components/ProfileBackground';
import { EmergencyContactModal } from '../components/proximity/EmergencyContactModal';
import { NearbyProfileModal } from '../components/proximity/NearbyProfileModal';
import { ProximityMatchModal } from '../components/proximity/ProximityMatchModal';
import { AnimatedPressable } from '../components/ui/AnimatedPressable';
import { ResponsiveContainer } from '../components/ui/ResponsiveContainer';
import { SkeletonCard } from '../components/ui/SkeletonCard';
import { SurfaceCard } from '../components/ui/SurfaceCard';
import { useAuth } from '../context/AuthContext';
import { useDiscovery } from '../context/DiscoveryContext';
import { ApiError } from '../services/apiClient';
import {
  proximityApi,
  type NearbyRadarUser,
} from '../services/proximityApi';
import { getConnectedSocket } from '../services/socketClient';
import { colors, fonts, radii, shadows } from '../theme/tokens';

const RADAR_SIZE = 300;
const CENTER = RADAR_SIZE / 2;

function formatTimer(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function getDotPosition(angleDeg: number, distanceBand: string) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  // Map 200m..500m onto inner-to-outer radar radius (62..126px)
  const numericMatch = distanceBand.match(/\d+/);
  const distM = numericMatch ? Number(numericMatch[0]) : 350;
  const clamped = Math.min(500, Math.max(200, distM));
  const r = 62 + ((clamped - 200) / 300) * 64;
  return {
    left: CENTER + r * Math.cos(rad) - 22,
    top: CENTER + r * Math.sin(rad) - 22,
  };
}

export function ProximityRadarScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const {
    isDiscoveryOn,
    remainingSeconds,
    emergencyContact,
    isLoadingState,
    startDiscovery,
    stopDiscovery,
  } = useDiscovery();
  const reducedMotion = useReducedMotion();

  const [viewMode, setViewMode] = useState<'RADAR' | 'LIST'>('RADAR');
  const [nearby, setNearby] = useState<NearbyRadarUser[]>([]);
  const [recentAreaCount, setRecentAreaCount] = useState(0);
  const [loadingNearby, setLoadingNearby] = useState(false);
  const hasLoadedOnceRef = useRef(false);
  const [notifyWhenNearby, setNotifyWhenNearby] = useState(false);
  const [selectedDot, setSelectedDot] = useState<NearbyRadarUser | null>(null);
  const selectedDotRef = useRef<NearbyRadarUser | null>(null);
  selectedDotRef.current = selectedDot;
  const [profileModalPerson, setProfileModalPerson] =
    useState<NearbyRadarUser | null>(null);
  const [showEmergencyModal, setShowEmergencyModal] = useState(false);
  const [matchPopup, setMatchPopup] = useState<{
    matchId: string;
    partnerName: string;
    partnerPhotoUrl?: string | null;
  } | null>(null);
  const [bannerText, setBannerText] = useState<string | null>(null);

  const pulse = useSharedValue(0);
  const sweep = useSharedValue(0);

  useEffect(() => {
    if (reducedMotion || !isDiscoveryOn) {
      pulse.value = 0;
      sweep.value = 0;
      return;
    }
    pulse.value = withRepeat(
      withTiming(1, { duration: 2400, easing: Easing.out(Easing.ease) }),
      -1,
      false
    );
    sweep.value = withRepeat(
      withTiming(360, { duration: 4200, easing: Easing.linear }),
      -1,
      false
    );
  }, [isDiscoveryOn, pulse, reducedMotion, sweep]);

  const pulseRingStyle = useAnimatedStyle(() => ({
    transform: [{ scale: 0.45 + pulse.value * 0.55 }],
    opacity: 0.65 * (1 - pulse.value),
  }));

  const sweepStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${sweep.value}deg` }],
  }));

  const fetchNearby = useCallback(async () => {
    if (!isDiscoveryOn) return;
    const isInitial = !hasLoadedOnceRef.current;
    if (isInitial) {
      setLoadingNearby(true);
    }
    try {
      const res = await proximityApi.getNearby();
      const nextList = res.nearby ?? [];
      setNearby((prev) => {
        const prevSig = prev
          .map((p) => `${p.userId}:${p.distanceBand}:${p.approximateAngleDeg}`)
          .join('|');
        const nextSig = nextList
          .map((p) => `${p.userId}:${p.distanceBand}:${p.approximateAngleDeg}`)
          .join('|');
        return prevSig === nextSig ? prev : nextList;
      });
      setRecentAreaCount((prev) =>
        prev === (res.recentAreaCount ?? 0) ? prev : (res.recentAreaCount ?? 0)
      );
      hasLoadedOnceRef.current = true;
    } catch {
      // Best-effort silent refresh
    } finally {
      if (isInitial) {
        setLoadingNearby(false);
      }
    }
  }, [isDiscoveryOn]);

  useEffect(() => {
    if (!isDiscoveryOn) {
      hasLoadedOnceRef.current = false;
      setNearby([]);
      setSelectedDot(null);
      return;
    }
    void fetchNearby();
    const timer = setInterval(() => void fetchNearby(), 15_000);
    return () => clearInterval(timer);
  }, [isDiscoveryOn, fetchNearby]);

  useEffect(() => {
    let active = true;
    let cleanup: (() => void) | undefined;
    void getConnectedSocket().then((socket) => {
      if (!socket || !active) return;
      const onMatchCreated = (payload: { matchId: string }) => {
        const current = selectedDotRef.current;
        setMatchPopup({
          matchId: payload.matchId,
          partnerName: current?.name ?? 'Your Match',
          partnerPhotoUrl: current?.primaryPhoto ?? null,
        });
      };
      socket.on('match_created', onMatchCreated);
      cleanup = () => {
        socket.off('match_created', onMatchCreated);
      };
    });
    return () => {
      active = false;
      cleanup?.();
    };
  }, [selectedDot]);

  const handleTurnOn = async () => {
    if (!emergencyContact) {
      setShowEmergencyModal(true);
      return;
    }
    try {
      await startDiscovery();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'PREREQUISITES_INCOMPLETE') {
        setShowEmergencyModal(true);
      }
    }
  };

  const handleSkip = async (userId: string) => {
    const remaining = nearby.filter((p) => p.userId !== userId);
    setNearby(remaining);
    setSelectedDot(null);
    setProfileModalPerson(remaining[0] ?? null);
    await proximityApi.sendInterest({ toUserId: userId, action: 'SKIP' });
  };

  const handleInterested = async (userId: string) => {
    const targetPerson = nearby.find((p) => p.userId === userId) ?? selectedDot;
    const remaining = nearby.filter((p) => p.userId !== userId);
    setNearby(remaining);
    setSelectedDot(null);
    setProfileModalPerson(remaining[0] ?? null);
    const res = await proximityApi.sendInterest({
      toUserId: userId,
      action: 'INTERESTED',
    });
    if (res.matched && res.match) {
      setProfileModalPerson(null);
      setMatchPopup({
        matchId: res.match.id,
        partnerName: targetPerson?.name ?? 'Your Match',
        partnerPhotoUrl: targetPerson?.primaryPhoto ?? null,
      });
    } else if (res.interest) {
      setBannerText('Interest sent! If they accept, chat unlocks for 15 min.');
      setTimeout(() => setBannerText(null), 4000);
    }
  };

  const myPhotoUrl = useMemo(
    () => user?.avatarUrl ?? null,
    [user?.avatarUrl]
  );

  return (
    <LinearGradient colors={colors.canvasGradient} style={{ flex: 1 }}>
      <ProfileBackground />
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        {!isDiscoveryOn ? (
          <View style={styles.lockedWrap}>
            <ResponsiveContainer>
              <SurfaceCard style={styles.lockedCard}>
                <Text style={styles.lockedTitle}>Proximity Radar</Text>
                <Text style={styles.lockedSubtitle}>
                  Turn ON to discover people 200–500 m away.
                </Text>
                <AnimatedPressable
                  onPress={() => void handleTurnOn()}
                  disabled={isLoadingState}
                  style={styles.turnOnBtn}
                >
                  <Text style={styles.turnOnBtnText}>
                    {isLoadingState ? 'Turning ON...' : 'Turn ON'}
                  </Text>
                </AnimatedPressable>
              </SurfaceCard>
            </ResponsiveContainer>
          </View>
        ) : (
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            <ResponsiveContainer>
            {/* Top Bar */}
            <View style={styles.topBar}>
              <View style={styles.livePill}>
                <View style={styles.liveDot} />
                <Text style={styles.livePillText}>
                  Discovery ON · {formatTimer(remainingSeconds)}
                </Text>
              </View>

              <Pressable
                onPress={() =>
                  setViewMode((v) => (v === 'RADAR' ? 'LIST' : 'RADAR'))
                }
                style={styles.toggleBtn}
              >
                <Text style={styles.toggleBtnText}>
                  {viewMode === 'RADAR' ? 'List View' : 'Radar View'}
                </Text>
              </Pressable>
            </View>

            {bannerText ? (
              <View style={styles.toastBanner}>
                <Text style={styles.toastBannerText}>{bannerText}</Text>
              </View>
            ) : null}

            {viewMode === 'RADAR' ? (
              <View style={styles.radarContainer}>
                <View style={styles.radarCircleBox}>
                  <Svg width={RADAR_SIZE} height={RADAR_SIZE}>
                    {/* Outer solid 500m ring */}
                    <Circle
                      cx={CENTER}
                      cy={CENTER}
                      r={132}
                      stroke="#7E3AF2"
                      strokeWidth={2}
                      fill="rgba(126, 58, 242, 0.05)"
                    />
                    {/* Inner dashed 200m ring */}
                    <Circle
                      cx={CENTER}
                      cy={CENTER}
                      r={64}
                      stroke="#9C5CE8"
                      strokeWidth={1.5}
                      strokeDasharray="6 6"
                      fill="rgba(255,255,255,0.45)"
                    />
                    <Line
                      x1={CENTER}
                      y1={18}
                      x2={CENTER}
                      y2={RADAR_SIZE - 18}
                      stroke="rgba(126, 58, 242, 0.14)"
                    />
                    <Line
                      x1={18}
                      y1={CENTER}
                      x2={RADAR_SIZE - 18}
                      y2={CENTER}
                      stroke="rgba(126, 58, 242, 0.14)"
                    />
                  </Svg>

                  {!reducedMotion ? (
                    <>
                      <Animated.View
                        pointerEvents="none"
                        style={[styles.pulseRing, pulseRingStyle]}
                      />
                      <Animated.View
                        pointerEvents="none"
                        style={[styles.sweepBeam, sweepStyle]}
                      />
                    </>
                  ) : null}

                  <Text style={styles.ringLabel200}>200 m</Text>
                  <Text style={styles.ringLabel500}>500 m</Text>

                  {/* Center YOU */}
                  <View style={styles.youBadge}>
                    <Text style={styles.youText}>YOU</Text>
                  </View>

                  {/* User Dots */}
                  {nearby.map((person) => {
                    const pos = getDotPosition(
                      person.approximateAngleDeg,
                      person.distanceBand
                    );
                    const isSelected = selectedDot?.userId === person.userId;
                    return (
                      <Pressable
                        key={person.userId}
                        onPress={() => setSelectedDot(person)}
                        style={[
                          styles.userDot,
                          pos,
                          isSelected && styles.userDotSelected,
                        ]}
                      >
                        {person.primaryPhoto ? (
                          <Image
                            source={{ uri: person.primaryPhoto }}
                            style={styles.dotAvatar}
                          />
                        ) : (
                          <Text style={styles.dotInitial}>
                            {person.name.slice(0, 1).toUpperCase()}
                          </Text>
                        )}
                      </Pressable>
                    );
                  })}
                </View>

                {selectedDot ? (
                  <Animated.View
                    entering={reducedMotion ? undefined : FadeInUp.duration(220)}
                    style={{ width: '100%' }}
                  >
                    <AnimatedPressable
                      onPress={() => setProfileModalPerson(selectedDot)}
                      style={[styles.floatingCard, shadows.floating]}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={styles.floatingName}>
                          {selectedDot.name}
                          {selectedDot.age ? `, ${selectedDot.age}` : ''} ·{' '}
                          {selectedDot.distanceBand}
                        </Text>
                        <Text style={styles.floatingVibe}>
                          {selectedDot.vibe} · Tap to view profile
                        </Text>
                      </View>
                      <Text style={styles.floatingArrow}>View →</Text>
                    </AnimatedPressable>
                  </Animated.View>
                ) : null}
              </View>
            ) : (
              <View style={styles.listContainer}>
                {nearby.map((person) => (
                  <Pressable
                    key={person.userId}
                    onPress={() => setProfileModalPerson(person)}
                    style={styles.listCard}
                  >
                    {person.primaryPhoto ? (
                      <Image
                        source={{ uri: person.primaryPhoto }}
                        style={styles.listAvatar}
                      />
                    ) : (
                      <View style={[styles.listAvatar, styles.avatarFallback]}>
                        <Text style={styles.dotInitial}>
                          {person.name.slice(0, 1).toUpperCase()}
                        </Text>
                      </View>
                    )}
                    <View style={{ flex: 1 }}>
                      <Text style={styles.listName}>
                        {person.name}
                        {person.age ? `, ${person.age}` : ''}
                      </Text>
                      <Text style={styles.listMeta}>
                        {person.distanceBand} · {person.vibe}
                      </Text>
                    </View>
                    <Text style={styles.floatingArrow}>Open</Text>
                  </Pressable>
                ))}
              </View>
            )}

            {/* Hybrid Empty State */}
            {loadingNearby && nearby.length === 0 ? (
              <View style={{ marginVertical: 12 }}>
                <SkeletonCard />
              </View>
            ) : nearby.length === 0 ? (
              <SurfaceCard style={styles.emptyCard}>
                <Text style={styles.emptyTitle}>No one around right now</Text>
                <Text style={styles.emptySub}>
                  {recentAreaCount} people active in your area earlier today
                </Text>
                <View style={styles.notifyRow}>
                  <Text style={styles.notifyLabel}>
                    Notify me when someone's nearby
                  </Text>
                  <Switch
                    value={notifyWhenNearby}
                    onValueChange={(val) => {
                      setNotifyWhenNearby(val);
                      void proximityApi.setNotifyMe(val).catch(() => {});
                    }}
                    trackColor={{ false: '#E2C9F9', true: colors.brandPrimary }}
                  />
                </View>
              </SurfaceCard>
            ) : null}

            <AnimatedPressable
              onPress={() => void stopDiscovery()}
              style={styles.bottomOffBtn}
            >
              <Text style={styles.bottomOffText}>Turn OFF discovery</Text>
            </AnimatedPressable>
            </ResponsiveContainer>
          </ScrollView>
        )}

        <NearbyProfileModal
          visible={Boolean(profileModalPerson)}
          person={profileModalPerson}
          onClose={() => setProfileModalPerson(null)}
          onSkip={handleSkip}
          onInterested={handleInterested}
        />

        <ProximityMatchModal
          visible={Boolean(matchPopup)}
          matchId={matchPopup?.matchId ?? null}
          partnerName={matchPopup?.partnerName ?? 'Your Match'}
          partnerPhotoUrl={matchPopup?.partnerPhotoUrl}
          myPhotoUrl={myPhotoUrl}
          onSendMessage={(id) => {
            setMatchPopup(null);
            router.push(`/chat/${id}`);
          }}
          onClose={() => setMatchPopup(null)}
        />

        <EmergencyContactModal
          visible={showEmergencyModal}
          onClose={() => setShowEmergencyModal(false)}
          onSaved={() => void startDiscovery()}
        />
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  lockedWrap: {
    flex: 1,
    justifyContent: 'center',
    padding: 22,
  },
  lockedCard: {
    backgroundColor: colors.white,
    borderRadius: radii.modal,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.borderSheet,
  },
  lockedTitle: {
    fontFamily: fonts.extraBold,
    fontSize: 22,
    color: colors.brandPrimary,
    marginBottom: 8,
  },
  lockedSubtitle: {
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: 20,
  },
  turnOnBtn: {
    backgroundColor: colors.brandPrimary,
    paddingHorizontal: 28,
    paddingVertical: 14,
    borderRadius: radii.pill,
  },
  turnOnBtnText: {
    fontFamily: fonts.extraBold,
    fontSize: 15,
    color: colors.white,
  },
  scrollContent: {
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 32,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  livePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radii.pill,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#16A34A',
  },
  livePillText: {
    fontFamily: fonts.extraBold,
    fontSize: 12,
    color: '#15803D',
  },
  toggleBtn: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.borderInput,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radii.pill,
  },
  toggleBtnText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.brandPrimary,
  },
  toastBanner: {
    backgroundColor: '#ECFDF5',
    borderRadius: radii.md,
    padding: 10,
    marginBottom: 12,
  },
  toastBannerText: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    color: '#065F46',
    textAlign: 'center',
  },
  radarContainer: {
    alignItems: 'center',
    marginBottom: 16,
  },
  radarCircleBox: {
    width: RADAR_SIZE,
    height: RADAR_SIZE,
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  pulseRing: {
    position: 'absolute',
    width: 264,
    height: 264,
    borderRadius: 132,
    borderWidth: 2,
    borderColor: '#7E3AF2',
  },
  sweepBeam: {
    position: 'absolute',
    width: 264,
    height: 2,
    backgroundColor: 'rgba(126, 58, 242, 0.25)',
  },
  ringLabel200: {
    position: 'absolute',
    top: CENTER - 78,
    fontFamily: fonts.bold,
    fontSize: 10,
    color: colors.textMuted,
  },
  ringLabel500: {
    position: 'absolute',
    top: 4,
    fontFamily: fonts.bold,
    fontSize: 10,
    color: colors.textMuted,
  },
  youBadge: {
    position: 'absolute',
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.brandPrimary,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 3,
    borderColor: colors.white,
  },
  youText: {
    fontFamily: fonts.extraBold,
    fontSize: 11,
    color: colors.white,
  },
  userDot: {
    position: 'absolute',
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.white,
    borderWidth: 2.5,
    borderColor: '#F97316',
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
  },
  userDotSelected: {
    borderColor: '#16A34A',
    transform: [{ scale: 1.12 }],
  },
  dotAvatar: { width: '100%', height: '100%' },
  dotInitial: {
    fontFamily: fonts.extraBold,
    fontSize: 16,
    color: colors.brandPrimary,
  },
  floatingCard: {
    marginTop: 12,
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderRadius: radii.card,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.borderSheet,
  },
  floatingName: {
    fontFamily: fonts.extraBold,
    fontSize: 15,
    color: colors.brandPrimary,
  },
  floatingVibe: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  floatingArrow: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.brandPrimary,
  },
  listContainer: {
    gap: 10,
    marginBottom: 16,
  },
  listCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderRadius: radii.card,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.borderDivider,
  },
  listAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    marginRight: 12,
  },
  avatarFallback: {
    backgroundColor: colors.surfaceSelectedBand,
    justifyContent: 'center',
    alignItems: 'center',
  },
  listName: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.brandPrimary,
  },
  listMeta: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  emptyCard: {
    backgroundColor: colors.white,
    borderRadius: radii.card,
    padding: 18,
    borderWidth: 1,
    borderColor: colors.borderSheet,
    marginBottom: 16,
  },
  emptyTitle: {
    fontFamily: fonts.extraBold,
    fontSize: 16,
    color: colors.brandPrimary,
    marginBottom: 4,
  },
  emptySub: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textSecondary,
    marginBottom: 14,
  },
  notifyRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  notifyLabel: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.brandPrimary,
  },
  bottomOffBtn: {
    height: 48,
    borderRadius: radii.pill,
    backgroundColor: '#FEE2E2',
    justifyContent: 'center',
    alignItems: 'center',
  },
  bottomOffText: {
    fontFamily: fonts.extraBold,
    fontSize: 14,
    color: '#B91C1C',
  },
});
