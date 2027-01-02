import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import {
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ProfileBackground } from '../components/ProfileBackground';
import { EmergencyContactModal } from '../components/proximity/EmergencyContactModal';
import { SparkleIcon } from '../components/SparkleIcon';
import { AnimatedPressable } from '../components/ui/AnimatedPressable';
import { ResponsiveContainer } from '../components/ui/ResponsiveContainer';
import { SkeletonCard } from '../components/ui/SkeletonCard';
import { SurfaceCard } from '../components/ui/SurfaceCard';
import { useAuth } from '../context/AuthContext';
import { useDiscovery } from '../context/DiscoveryContext';
import {
  datingApi,
  type ChatConversation,
  type MatchItem,
} from '../services/datingApi';
import { colors, fonts, radii, shadows } from '../theme/tokens';
import {
  getMissingGoLiveRequirements,
  resolveDiscoveryActionGate,
  shouldRequireCommunityRules,
  type GoLiveRequirement,
} from '../utils/communityRulesFlow';
import { checkAndSyncPreciseLocation } from '../utils/locationGate';
import { safeImpact } from '../utils/safeHaptics';

function formatCountdown(totalSeconds: number): string {
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hrs > 0
    ? `${hrs}:${pad(mins)}:${pad(secs)} left`
    : `${pad(mins)}:${pad(secs)} left`;
}

export function HomeControlCentreScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const {
    isDiscoveryOn,
    remainingSeconds,
    selectedVibe,
    isLoadingState,
    statusError,
    refreshDiscoveryStatus,
    startDiscovery,
    stopDiscovery,
  } = useDiscovery();

  const [matches, setMatches] = useState<MatchItem[]>([]);
  const [chats, setChats] = useState<ChatConversation[]>([]);
  const [loadingActivity, setLoadingActivity] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showEmergencyModal, setShowEmergencyModal] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [missingRequirements, setMissingRequirements] = useState<GoLiveRequirement[]>([]);

  const loadActivity = useCallback(async () => {
    try {
      const [matchesRes, chatsRes] = await Promise.all([
        datingApi.getMatches(),
        datingApi.getChats(),
      ]);
      setMatches([
        ...(matchesRes.confirmedDates ?? []),
        ...(matchesRes.activeMatches ?? []),
      ]);
      setChats(chatsRes.conversations ?? []);
    } catch {
      // Non-blocking activity fetch
    } finally {
      setLoadingActivity(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadActivity();
    }, 0);
    return () => clearTimeout(t);
  }, [loadActivity]);

  const handleGoLive = async () => {
    setErrorText(null);
    setMissingRequirements([]);
    if (user?.isPaused) {
      setErrorText(
        'Your account is paused. Resume in Settings to Go Live. Existing chats remain open.'
      );
      return;
    }
    const missing = getMissingGoLiveRequirements(user);
    if (missing.length > 0) {
      setMissingRequirements(missing);
      return;
    }
    const rulesGate = resolveDiscoveryActionGate(user);
    if (rulesGate) {
      router.push(rulesGate as never);
      return;
    }

    const loc = await checkAndSyncPreciseLocation({ requestIfUndetermined: false });
    if (!loc.ok) {
      if (loc.reason === 'undetermined') {
        router.push('/location-permission?target=live' as never);
      } else {
        router.push(
          `/location-unavailable?reason=${encodeURIComponent(loc.reason)}&target=live` as never
        );
      }
      return;
    }

    await safeImpact('medium');
    const hasSavedPrefs = Boolean(
      user?.intentions &&
        user.intentions.length > 0 &&
        user?.availabilityWindow
    );
    if (hasSavedPrefs) {
      try {
        await startDiscovery(selectedVibe, user!.availabilityWindow);
        router.replace('/(tabs)/radar' as never);
        return;
      } catch (err) {
        setErrorText(
          err instanceof Error
            ? err.message
            : 'Unable to start Live discovery. Please try again.'
        );
        return;
      }
    }
    router.push('/go-live/intentions' as never);
  };

  const handleExplore = async () => {
    setErrorText(null);
    if (user?.isPaused) {
      setErrorText(
        'Your account is paused. Resume in Settings to Explore nearby people. Existing chats remain open.'
      );
      return;
    }
    const rulesGate = resolveDiscoveryActionGate(user);
    if (rulesGate) {
      router.push(rulesGate as never);
      return;
    }

    const loc = await checkAndSyncPreciseLocation({ requestIfUndetermined: false });
    if (!loc.ok) {
      if (loc.reason === 'undetermined') {
        router.push('/location-permission?target=explore' as never);
      } else {
        router.push(
          `/location-unavailable?reason=${encodeURIComponent(loc.reason)}&target=explore` as never
        );
      }
      return;
    }

    router.push('/explore' as never);
  };

  const firstName = user?.displayName?.split(' ')[0] ?? 'there';

  return (
    <LinearGradient colors={colors.canvasGradient} style={{ flex: 1 }}>
      <ProfileBackground />
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                void loadActivity();
              }}
              tintColor={colors.brandPrimary}
            />
          }
          showsVerticalScrollIndicator={false}
        >
          <ResponsiveContainer>
          {/* Header */}
          <View style={styles.header}>
            <View>
              <Text style={styles.greeting}>Hello, {firstName}</Text>
              <Text style={styles.subGreeting}>
                Meet verified people around you in real life
              </Text>
            </View>
            <AnimatedPressable
              onPress={() => router.push('/(tabs)/chats')}
              style={[styles.bellButton, shadows.card]}
              accessibilityRole="button"
              accessibilityLabel="Notifications and Chats"
            >
              <SparkleIcon size={18} color={colors.brandPrimary} />
              {chats.some((c) => c.unreadCount > 0) ? (
                <View style={styles.unreadDot} />
              ) : null}
            </AnimatedPressable>
          </View>

          {shouldRequireCommunityRules(user) ? (
            <SurfaceCard style={{ marginBottom: 14 }}>
              <Text style={[styles.greeting, { fontSize: 16, marginBottom: 4 }]}>
                Accept Community Rules for Discovery
              </Text>
              <Text style={[styles.subGreeting, { marginBottom: 10 }]}>
                Your existing chats and account settings remain available. Accept the Community Rules to start Discovery.
              </Text>
              <Pressable
                onPress={() => router.push('/community-rules' as never)}
                style={{
                  alignSelf: 'flex-start',
                  backgroundColor: colors.brandPrimary,
                  paddingHorizontal: 14,
                  paddingVertical: 8,
                  borderRadius: 10,
                }}
              >
                <Text style={{ color: '#FFFFFF', fontFamily: fonts.bold, fontSize: 13 }}>
                  Review & Accept
                </Text>
              </Pressable>
            </SurfaceCard>
          ) : null}

          {missingRequirements.length > 0 ? (
            <View testID="go-live-missing-card">
              <SurfaceCard style={{ marginBottom: 14 }}>
                <Text style={[styles.greeting, { fontSize: 16, marginBottom: 6 }]}>
                  Complete your profile to Go Live
                </Text>
                <Text style={[styles.subGreeting, { marginBottom: 8 }]}>
                  You can browse live profiles anytime, but before going live please complete:
                </Text>
                {missingRequirements.map((item) => (
                  <Text
                    key={item.key}
                    style={{
                      fontFamily: fonts.medium,
                      fontSize: 13,
                      color: colors.textPrimary,
                      marginBottom: 4,
                    }}
                  >
                    • {item.label}
                  </Text>
                ))}
                <Pressable
                  onPress={() => router.push(missingRequirements[0]!.route as never)}
                  testID="go-live-complete-profile-btn"
                  style={{
                    alignSelf: 'flex-start',
                    backgroundColor: colors.brandPrimary,
                    paddingHorizontal: 14,
                    paddingVertical: 8,
                    borderRadius: 10,
                    marginTop: 8,
                  }}
                >
                  <Text style={{ color: '#FFFFFF', fontFamily: fonts.bold, fontSize: 13 }}>
                    Complete Profile
                  </Text>
                </Pressable>
              </SurfaceCard>
            </View>
          ) : null}

          {/* Discovery Control Card */}
          <SurfaceCard style={styles.controlCard} delayMs={40}>
            <View style={styles.controlTopRow}>
              <View
                style={[
                  styles.statusBadge,
                  isDiscoveryOn ? styles.statusBadgeOn : styles.statusBadgeOff,
                ]}
              >
                <View
                  style={[
                    styles.statusDot,
                    {
                      backgroundColor: statusError
                        ? '#DC2626'
                        : isDiscoveryOn
                          ? '#16A34A'
                          : '#9A71C4',
                    },
                  ]}
                />
                <Text
                  style={[
                    styles.statusBadgeText,
                    {
                      color: statusError
                        ? '#B91C1C'
                        : isDiscoveryOn
                          ? '#15803D'
                          : colors.brandPrimary,
                    },
                  ]}
                >
                  {statusError
                    ? 'Offline · Status unavailable'
                    : isDiscoveryOn
                      ? 'Live · Discovery ON'
                      : 'Offline · Not broadcasting'}
                </Text>
              </View>

              {isDiscoveryOn ? (
                <Text style={styles.countdownText}>
                  {formatCountdown(remainingSeconds)}
                </Text>
              ) : (
                <Text style={styles.nearbyStatusText} testID="home-nearby-status">
                  Nearby: Within 3 km
                </Text>
              )}
            </View>

            {statusError ? (
              <View style={{ marginBottom: 10 }} testID="home-status-error">
                <Text style={styles.errorText}>
                  You appear offline or discovery status could not be loaded. Existing chats remain accessible.
                </Text>
                <Pressable onPress={() => void refreshDiscoveryStatus()}>
                  <Text style={styles.seeAllText}>Retry status check</Text>
                </Pressable>
              </View>
            ) : null}

            {!isDiscoveryOn ? (
              <>
                <Text style={styles.cardTitle}>Ready to go out?</Text>
                <Text style={styles.cardBody}>
                  Go Live to broadcast nearby, or Explore privately within 3 km without broadcasting.
                </Text>

                {errorText ? (
                  <Text style={styles.errorText}>{errorText}</Text>
                ) : null}

                <AnimatedPressable
                  onPress={() => void handleGoLive()}
                  disabled={isLoadingState}
                  style={styles.ctaWrap}
                  accessibilityRole="button"
                  testID="home-go-live-button"
                >
                  <LinearGradient
                    colors={colors.primaryCtaGradient}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.primaryCta}
                  >
                    <Text style={styles.primaryCtaText}>
                      {isLoadingState ? 'Starting Discovery...' : 'Go Live'}
                    </Text>
                  </LinearGradient>
                </AnimatedPressable>

                <AnimatedPressable
                  onPress={() => void handleExplore()}
                  disabled={isLoadingState}
                  style={[styles.secondaryBtn, { marginTop: 10, paddingVertical: 12 }]}
                  accessibilityRole="button"
                  testID="home-explore-button"
                >
                  <Text style={styles.secondaryBtnText}>
                    Explore nearby (private)
                  </Text>
                </AnimatedPressable>
              </>
            ) : (
              <>
                <Text style={styles.cardTitle}>
                  Live on Radar · {selectedVibe}
                </Text>
                <Text style={styles.cardBody}>
                  Your approximate area (within 3 km) is visible to verified
                  people nearby.
                </Text>

                <View style={styles.activeActionRow}>
                  <AnimatedPressable
                    onPress={() => router.push('/(tabs)/radar' as never)}
                    style={styles.openRadarBtn}
                  >
                    <Text style={styles.openRadarText}>Open Radar</Text>
                  </AnimatedPressable>
                  <AnimatedPressable
                    onPress={() => {
                      void stopDiscovery().then(() => {
                        router.replace('/live-session-ended?reason=stopped' as never);
                      }).catch(() => {});
                    }}
                    disabled={isLoadingState}
                    style={styles.stopBtn}
                    testID="home-stop-live-button"
                  >
                    <Text style={styles.stopBtnText}>Stop Live</Text>
                  </AnimatedPressable>
                </View>
              </>
            )}
          </SurfaceCard>

          {/* Quick Activity Preview */}
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Recent Matches & Chats</Text>
            <Pressable onPress={() => router.push('/(tabs)/chats')}>
              <Text style={styles.seeAllText}>See all</Text>
            </Pressable>
          </View>

          {loadingActivity ? (
            <View>
              <SkeletonCard />
              <SkeletonCard />
            </View>
          ) : matches.length === 0 && chats.length === 0 ? (
            <SurfaceCard style={styles.emptyActivityCard} delayMs={100}>
              <Text style={styles.emptyTitle}>No active matches yet</Text>
              <Text style={styles.emptyBody}>
                Turn Discovery ON when you are at a café, park, or high street
                to spot verified people nearby.
              </Text>
            </SurfaceCard>
          ) : (
            <View style={styles.activityList}>
              {matches.slice(0, 4).map((m) => (
                <AnimatedPressable
                  key={m.id}
                  onPress={() => router.push(`/chat/${m.id}`)}
                  style={[styles.activityRow, shadows.card]}
                >
                  {m.peer.primaryPhotoUrl ? (
                    <Image
                      source={{ uri: m.peer.primaryPhotoUrl }}
                      style={styles.avatar}
                    />
                  ) : (
                    <View style={[styles.avatar, styles.avatarPlaceholder]}>
                      <Text style={styles.avatarInitial}>
                        {m.peer.name.slice(0, 1).toUpperCase()}
                      </Text>
                    </View>
                  )}
                  <View style={styles.activityInfo}>
                    <Text style={styles.activityName}>
                      {m.peer.name}
                      {m.peer.age ? `, ${m.peer.age}` : ''}
                    </Text>
                    <Text style={styles.activitySub}>
                      {m.status === 'CONFIRMED'
                        ? 'Date Mode confirmed'
                        : `${Math.max(1, Math.floor(m.remainingSeconds / 60))} min left`}
                    </Text>
                  </View>
                  <View style={styles.openChatChip}>
                    <Text style={styles.openChatText}>Chat</Text>
                  </View>
                </AnimatedPressable>
              ))}
            </View>
          )}
          </ResponsiveContainer>
        </ScrollView>

        <EmergencyContactModal
          visible={showEmergencyModal}
          onClose={() => setShowEmergencyModal(false)}
          onSaved={() => {
            router.push('/go-live/intentions' as never);
          }}
        />
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  scrollContent: {
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 32,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 18,
  },
  greeting: {
    fontFamily: fonts.extraBold,
    fontSize: 26,
    color: colors.brandPrimary,
  },
  subGreeting: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textSecondary,
    marginTop: 2,
  },
  bellButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.borderInput,
    justifyContent: 'center',
    alignItems: 'center',
  },
  unreadDot: {
    position: 'absolute',
    top: 9,
    right: 9,
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: '#EF4444',
  },
  controlCard: {
    backgroundColor: colors.surfaceWhiteTranslucent,
    borderRadius: radii.card,
    padding: 18,
    borderWidth: 1,
    borderColor: colors.borderSheet,
    marginBottom: 22,
  },
  controlTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
  },
  statusBadgeOn: {
    backgroundColor: '#DCFCE7',
  },
  statusBadgeOff: {
    backgroundColor: colors.surfaceSelectedBand,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statusBadgeText: {
    fontFamily: fonts.bold,
    fontSize: 12,
  },
  countdownText: {
    fontFamily: fonts.extraBold,
    fontSize: 13,
    color: '#15803D',
  },
  nearbyStatusText: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    color: colors.textMuted,
  },
  cardTitle: {
    fontFamily: fonts.extraBold,
    fontSize: 20,
    color: colors.brandPrimary,
    marginBottom: 6,
  },
  cardBody: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textSecondary,
    marginBottom: 14,
  },
  vibeLabel: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.textMuted,
    marginBottom: 8,
  },
  vibeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 16,
  },
  vibePill: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radii.pill,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.borderChipSoft,
  },
  vibePillActive: {
    backgroundColor: colors.brandPrimary,
    borderColor: colors.brandPrimary,
  },
  vibePillText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.brandPrimary,
  },
  vibePillTextActive: {
    color: colors.white,
  },
  errorText: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    color: '#DC2626',
    marginBottom: 10,
  },
  ctaWrap: {
    borderRadius: radii.pill,
    overflow: 'hidden',
  },
  primaryCta: {
    height: 50,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: radii.pill,
  },
  primaryCtaText: {
    fontFamily: fonts.extraBold,
    fontSize: 15,
    color: colors.white,
  },
  activeActionRow: {
    flexDirection: 'row',
    gap: 8,
  },
  openRadarBtn: {
    flex: 1.4,
    height: 44,
    borderRadius: radii.pill,
    backgroundColor: colors.brandPrimary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  openRadarText: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.white,
  },
  secondaryBtn: {
    flex: 1,
    height: 44,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceSelectedBand,
    justifyContent: 'center',
    alignItems: 'center',
  },
  secondaryBtnText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.brandPrimary,
  },
  stopBtn: {
    flex: 1,
    height: 44,
    borderRadius: radii.pill,
    backgroundColor: '#FEE2E2',
    justifyContent: 'center',
    alignItems: 'center',
  },
  stopBtnText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: '#B91C1C',
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionTitle: {
    fontFamily: fonts.extraBold,
    fontSize: 17,
    color: colors.brandPrimary,
  },
  seeAllText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.textLinkAccent,
  },
  emptyActivityCard: {
    backgroundColor: colors.white,
    borderRadius: radii.card,
    padding: 18,
    borderWidth: 1,
    borderColor: colors.borderDivider,
  },
  emptyTitle: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.brandPrimary,
    marginBottom: 4,
  },
  emptyBody: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 19,
    color: colors.textSecondary,
  },
  activityList: {
    gap: 10,
  },
  activityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderRadius: radii.card,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.borderDivider,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    marginRight: 12,
  },
  avatarPlaceholder: {
    backgroundColor: colors.surfaceSelectedBand,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarInitial: {
    fontFamily: fonts.extraBold,
    fontSize: 18,
    color: colors.brandPrimary,
  },
  activityInfo: {
    flex: 1,
  },
  activityName: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.brandPrimary,
  },
  activitySub: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 2,
  },
  openChatChip: {
    backgroundColor: colors.surfaceSelectedBand,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: radii.pill,
  },
  openChatText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.brandPrimary,
  },
});
