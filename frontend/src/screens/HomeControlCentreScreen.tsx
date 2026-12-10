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
import { ApiError } from '../services/apiClient';
import {
  datingApi,
  type ChatConversation,
  type MatchItem,
} from '../services/datingApi';
import type { DiscoveryVibe } from '../services/proximityApi';
import { colors, fonts, radii, shadows } from '../theme/tokens';
import { safeImpact } from '../utils/safeHaptics';

const VIBE_OPTIONS: DiscoveryVibe[] = [
  'Coffee now',
  'Walk',
  'Just chat',
  'Quick bite',
];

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
    setSelectedVibe,
    emergencyContact,
    isLoadingState,
    startDiscovery,
    extendDiscovery,
    stopDiscovery,
  } = useDiscovery();

  const [matches, setMatches] = useState<MatchItem[]>([]);
  const [chats, setChats] = useState<ChatConversation[]>([]);
  const [loadingActivity, setLoadingActivity] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showEmergencyModal, setShowEmergencyModal] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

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
    void loadActivity();
  }, [loadActivity]);

  const handleTurnOn = async () => {
    setErrorText(null);
    if (!emergencyContact) {
      setShowEmergencyModal(true);
      return;
    }

    try {
      await safeImpact('medium');
      await startDiscovery(selectedVibe);
      router.push('/(tabs)/radar' as never);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'PREREQUISITES_INCOMPLETE') {
        const details = err.details as { missing?: string[] } | undefined;
        if (details?.missing?.includes('emergencyContact')) {
          setShowEmergencyModal(true);
          return;
        }
      }
      setErrorText(
        err instanceof Error ? err.message : 'Unable to start Discovery.'
      );
    }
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
                      backgroundColor: isDiscoveryOn ? '#16A34A' : '#9A71C4',
                    },
                  ]}
                />
                <Text
                  style={[
                    styles.statusBadgeText,
                    { color: isDiscoveryOn ? '#15803D' : colors.brandPrimary },
                  ]}
                >
                  {isDiscoveryOn ? 'Discovery ON' : 'Discovery OFF'}
                </Text>
              </View>

              {isDiscoveryOn ? (
                <Text style={styles.countdownText}>
                  {formatCountdown(remainingSeconds)}
                </Text>
              ) : null}
            </View>

            {!isDiscoveryOn ? (
              <>
                <Text style={styles.cardTitle}>Ready to go out?</Text>
                <Text style={styles.cardBody}>
                  Turn ON when you are out. People 200–500 m away can see you.
                </Text>

                <Text style={styles.vibeLabel}>Pick your vibe (optional)</Text>
                <View style={styles.vibeRow}>
                  {VIBE_OPTIONS.map((vibe) => {
                    const active = selectedVibe === vibe;
                    return (
                      <AnimatedPressable
                        key={vibe}
                        onPress={() => setSelectedVibe(vibe)}
                        style={[
                          styles.vibePill,
                          active && styles.vibePillActive,
                        ]}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                      >
                        <Text
                          style={[
                            styles.vibePillText,
                            active && styles.vibePillTextActive,
                          ]}
                        >
                          {vibe}
                        </Text>
                      </AnimatedPressable>
                    );
                  })}
                </View>

                {errorText ? (
                  <Text style={styles.errorText}>{errorText}</Text>
                ) : null}

                <AnimatedPressable
                  onPress={() => void handleTurnOn()}
                  disabled={isLoadingState}
                  style={styles.ctaWrap}
                  accessibilityRole="button"
                >
                  <LinearGradient
                    colors={colors.primaryCtaGradient}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.primaryCta}
                  >
                    <Text style={styles.primaryCtaText}>
                      {isLoadingState
                        ? 'Starting Discovery...'
                        : 'Turn ON (auto-off 90 min)'}
                    </Text>
                  </LinearGradient>
                </AnimatedPressable>
              </>
            ) : (
              <>
                <Text style={styles.cardTitle}>
                  Live on Radar · {selectedVibe}
                </Text>
                <Text style={styles.cardBody}>
                  Your approximate area (200–500 m) is visible to verified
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
                    onPress={() => void extendDiscovery()}
                    disabled={isLoadingState}
                    style={styles.secondaryBtn}
                  >
                    <Text style={styles.secondaryBtnText}>Extend</Text>
                  </AnimatedPressable>
                  <AnimatedPressable
                    onPress={() => void stopDiscovery()}
                    disabled={isLoadingState}
                    style={styles.stopBtn}
                  >
                    <Text style={styles.stopBtnText}>Turn OFF</Text>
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
            void startDiscovery(selectedVibe).then(() => {
              router.push('/(tabs)/radar' as never);
            });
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
