import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import Animated, {
  Easing,
  FadeInDown,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  CloseXIcon,
  LikesHeartIcon,
  SlidersFilterIcon,
} from '../../components/AppIcons';
import { ApiError } from '../../services/apiClient';
import { MediaPromptsBackground } from '../../components/MediaPromptsBackground';
import { CheckBadgeIcon } from '../../components/MediaPromptsIcons';
import { PrimaryGradientButton } from '../../components/PrimaryGradientButton';
import { FiltersModal } from '../../components/discover/FiltersModal';
import { MatchModal } from '../../components/discover/MatchModal';
import { useAuth } from '../../context/AuthContext';
import { useExploreLocationGuard } from '../../hooks/useExploreLocationGuard';
import {
  datingApi,
  type DiscoverCard,
  type DiscoveryFilters,
} from '../../services/datingApi';
import { colors, fonts, radii } from '../../theme/tokens';
import { saveActiveInterestId } from '../../utils/pendingInterestStorage';

export default function ExploreProfileRoute() {
  useExploreLocationGuard();
  const { userId } = useLocalSearchParams<{ userId: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const { user } = useAuth();

  const [profile, setProfile] = useState<DiscoverCard | null>(null);
  const [photoIndex, setPhotoIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [swiping, setSwiping] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [filters, setFilters] = useState<DiscoveryFilters | null>(null);

  const [matchState, setMatchState] = useState<{
    visible: boolean;
    matchId: string | null;
    expiresAt: string | null;
    peerId: string | null;
    peerName: string;
    peerPhotoUrl: string | null;
    sharedInterests: string[];
  }>({
    visible: false,
    matchId: null,
    expiresAt: null,
    peerId: null,
    peerName: '',
    peerPhotoUrl: null,
    sharedInterests: [],
  });
  const [filterError, setFilterError] = useState<string | null>(null);

  const likeScale = useSharedValue(1);
  const passScale = useSharedValue(1);

  const isWide = width >= 600;
  const horizontalPadding = isWide
    ? Math.max(36, Math.round((width - 420) / 2))
    : 18;

  const handleLocationFailure = useCallback((err: unknown): boolean => {
    if (
      err instanceof ApiError &&
      (err.code === 'LOCATION_REQUIRED' ||
        err.code === 'INACCURATE_LOCATION' ||
        err.code === 'STALE_LOCATION')
    ) {
      router.replace('/location-unavailable?reason=unavailable&target=explore' as never);
      return true;
    }
    return false;
  }, [router]);

  // Fetch user's saved filters from server for persistence across screens
  const loadSavedFilters = useCallback(async () => {
    try {
      const data = await datingApi.getDiscoverFeed();
      const appliedFilters = {
        ...data.appliedFilters,
        maxDistanceKm: Math.min(3, Math.max(1, data.appliedFilters.maxDistanceKm)),
      };
      setFilters(appliedFilters);
      return appliedFilters;
    } catch (err) {
      if (handleLocationFailure(err)) return null;
      // Fallback to defaults on error
      const defaultFilters: DiscoveryFilters = {
        maxDistanceKm: 3,
        minAge: 18,
        maxAge: 45,
        freeNowOnly: false,
      };
      setFilters(defaultFilters);
      return defaultFilters;
    }
  }, [handleLocationFailure]);

  const loadFeed = useCallback(
    async (overrideFilters?: DiscoveryFilters) => {
      setLoading(true);
      setLoadError(null);
      try {
        const clamped = overrideFilters
          ? {
              ...overrideFilters,
              maxDistanceKm: Math.min(3, Math.max(1, overrideFilters.maxDistanceKm)),
            }
          : undefined;
        const data = await datingApi.getDiscoverFeed(clamped);

        // Find the current user's profile in the feed
        let foundProfile = data.profiles.find((p: DiscoverCard) => p.id === userId);
        if (!foundProfile && data.profiles.length > 0) {
          // If not found, check if we need to fetch from the profile feed
          // For now, just pick the first profile's data to show something
          console.log(`Profile ${userId} not in current feed, trying broader search...`);
        }

        // If we have a profile, use it
        if (foundProfile) {
          setProfile(foundProfile);
          setPhotoIndex(0);
        } else {
          setLoadError('This profile is no longer available within your current distance filters.');
        }

        // Only update filters when using overrideFilters (explicit filter change)
        // Otherwise keep the initialized filters from loadSavedFilters
        if (overrideFilters) {
          setFilters({
            ...data.appliedFilters,
            maxDistanceKm: Math.min(3, Math.max(1, data.appliedFilters.maxDistanceKm)),
          });
        }
      } catch (err) {
        if (handleLocationFailure(err)) return;
        setLoadError(
          err instanceof Error
            ? err.message
            : 'Unable to load profile right now.'
        );
      } finally {
        setLoading(false);
      }
    },
    [userId, handleLocationFailure]
  );

  // Load saved filters first, then load the specific profile
  useEffect(() => {
    if (!userId) {
      router.replace('/explore' as never);
      return;
    }
    let active = true;
    void (async () => {
      if (!active) return;
      // First, fetch the user's saved filters from server
      await loadSavedFilters();
      if (!active) return;
      // Then load the profile
      await loadFeed();
    })();
    return () => {
      active = false;
    };
  }, [userId, loadSavedFilters, loadFeed, router]);

  const currentCard = profile;

  const handleSwipe = async (action: 'LIKE' | 'PASS') => {
    if (!currentCard || swiping) return;
    setSwiping(true);

    if (!reducedMotion) {
      const target = action === 'LIKE' ? likeScale : passScale;
      target.set(withSpring(0.9, { damping: 12, stiffness: 320 }));
      setTimeout(() => target.set(withSpring(1)), 120);
    }

    const swipedCard = currentCard;
    setProfile(null);
    setPhotoIndex(0);

    try {
      const res = await datingApi.swipe(swipedCard.id, action);
      if (res.matched && res.match) {
        setMatchState({
          visible: true,
          matchId: res.match.id,
          expiresAt: res.match.expiresAt,
          peerId: swipedCard.id,
          peerName: swipedCard.name,
          peerPhotoUrl: swipedCard.media[0]?.url ?? null,
          sharedInterests: res.sharedInterests ?? [],
        });
        setPhotoIndex(0);
      } else if (action === 'LIKE' && res.interest) {
        if (user?.id) {
          void saveActiveInterestId(user.id, res.interest.id);
        }
        router.push(
          `/interest-sent?interestId=${encodeURIComponent(res.interest.id)}&toUserId=${encodeURIComponent(swipedCard.id)}&toName=${encodeURIComponent(swipedCard.name)}&expiresAt=${encodeURIComponent(res.interest.expiresAt)}` as never
        );
      }
    } catch (err) {
      if (handleLocationFailure(err)) return;
      setProfile(swipedCard);
    } finally {
      setSwiping(false);
    }
  };

  const likeBtnStyle = useAnimatedStyle(() => ({
    transform: [{ scale: likeScale.value }],
  }));
  const passBtnStyle = useAnimatedStyle(() => ({
    transform: [{ scale: passScale.value }],
  }));

  const currentMedia = currentCard?.media ?? [];
  const activePhoto = currentMedia[photoIndex] ?? currentMedia[0];

  const handleTapPhoto = (side: 'left' | 'right') => {
    if (currentMedia.length <= 1) return;
    setPhotoIndex((prev) =>
      side === 'right'
        ? (prev + 1) % currentMedia.length
        : (prev - 1 + currentMedia.length) % currentMedia.length
    );
  };

  const goBack = () => {
    router.dismissTo('/explore');
  };

  if (!userId) {
    return (
      <LinearGradient
        colors={colors.canvasGradient}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={styles.root}
      >
        <Text style={styles.errorText}>Invalid profile link</Text>
        <PrimaryGradientButton
          label="Back to Explore"
          onPress={goBack}
        />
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
      <MediaPromptsBackground topSparkleOffset={insets.top + 12} />

      {/* Top Bar */}
      <View
        style={[
          styles.topBar,
          {
            paddingTop: insets.top + 10,
            paddingHorizontal: horizontalPadding,
          },
        ]}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Pressable
            onPress={goBack}
            style={styles.filterBtn}
            accessibilityRole="button"
            accessibilityLabel="Back to Explore"
            testID="profile-back"
          >
            <CloseXIcon size={17} color={colors.brandPrimary} />
          </Pressable>
          <View>
            <Text style={styles.brandTitle}>Explore</Text>
            <Text style={{ fontFamily: fonts.medium, fontSize: 11, color: colors.textMuted }}>
              Profile
            </Text>
          </View>
        </View>

        <View style={styles.topActions}>
          <Pressable
            onPress={() => router.push('/(tabs)/likes' as never)}
            style={styles.filterBtn}
            accessibilityRole="button"
            accessibilityLabel="Open Likes"
            testID="profile-likes-button"
          >
            <LikesHeartIcon size={18} color={colors.brandPrimary} />
          </Pressable>

          <Pressable
            onPress={() => setFiltersOpen(true)}
            style={styles.filterBtn}
            accessibilityRole="button"
            accessibilityLabel="Open filters"
            testID="profile-filters-button"
          >
            <SlidersFilterIcon size={19} color={colors.brandPrimary} />
          </Pressable>
        </View>
      </View>

      {filterError ? (
        <View style={styles.errorBanner} testID="explore-filter-error-banner">
          <Text style={styles.errorBannerText}>{filterError}</Text>
          <View style={styles.errorBannerActions}>
            <Pressable
              onPress={async () => {
                setFilterError(null);
                if (!filters) return;
                try {
                  await datingApi.updateFilters(filters);
                  await loadFeed(filters);
                } catch (err) {
                  setFilterError(
                    err instanceof Error
                      ? err.message
                      : 'Unable to save filters right now.'
                  );
                }
              }}
              style={styles.retryBtn}
              testID="explore-filter-retry-button"
            >
              <Text style={styles.retryBtnText}>Retry</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {loading ? (
        <View style={styles.centerState}>
          <ActivityIndicator size="large" color={colors.brandPrimary} />
          <Text style={styles.loadingText}>Finding profile...</Text>
        </View>
      ) : loadError ? (
        <View
          style={[
            styles.centerState,
            { paddingHorizontal: horizontalPadding + 12 },
          ]}
        >
          <Text style={styles.emptyTitle}>Connection issue</Text>
          <Text style={styles.emptySub}>{loadError}</Text>
          <PrimaryGradientButton
            label="Retry"
            onPress={() => loadFeed(filters ?? undefined)}
          />
        </View>
      ) : currentCard ? (
        <View style={styles.flex}>
          <ScrollView
            style={styles.flex}
            contentContainerStyle={[
              styles.cardScroll,
              {
                paddingHorizontal: horizontalPadding,
                paddingBottom: 110,
              },
            ]}
            showsVerticalScrollIndicator={false}
          >
            <Animated.View
              key={currentCard.id}
              entering={
                reducedMotion
                  ? undefined
                  : FadeInDown.duration(280).easing(Easing.out(Easing.cubic))
              }
              style={styles.cardsStack}
            >
              {/* Primary Photo Card with Tap Left/Right */}
              <View style={styles.photoCard}>
                {activePhoto ? (
                  <Image
                    source={{ uri: activePhoto.url }}
                    style={styles.photoImg}
                    resizeMode="cover"
                  />
                ) : (
                  <View style={styles.photoPlaceholder} />
                )}

                <View style={styles.tapZones}>
                  <Pressable
                    style={styles.tapZone}
                    onPress={() => handleTapPhoto('left')}
                  />
                  <Pressable
                    style={styles.tapZone}
                    onPress={() => handleTapPhoto('right')}
                  />
                </View>

                {currentMedia.length > 1 && (
                  <View style={styles.photoBars}>
                    {currentMedia.map((m, idx) => (
                      <View
                        key={m.publicId}
                        style={[
                          styles.photoBar,
                          idx === photoIndex && styles.photoBarActive,
                        ]}
                      />
                    ))}
                  </View>
                )}

                {currentCard.isPhotoVerified && (
                  <View style={styles.verifiedBadge}>
                    <CheckBadgeIcon size={12} color="#FFFFFF" />
                    <Text style={styles.verifiedText}>Verified</Text>
                  </View>
                )}

                <LinearGradient
                  colors={['transparent', 'rgba(26, 7, 51, 0.72)']}
                  style={styles.photoOverlay}
                >
                  <Text style={styles.cardName}>
                    {currentCard.name}
                    {currentCard.age !== null ? `, ${currentCard.age}` : ''}
                  </Text>
                  <Text style={styles.cardMeta}>
                    {[
                      currentCard.occupation,
                      currentCard.distanceBand
                        ? `${currentCard.distanceBand} away`
                        : currentCard.city,
                      currentCard.isFreeNow && currentCard.freeNowMinutesLeft
                        ? `Free for ${currentCard.freeNowMinutesLeft} min`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </LinearGradient>
              </View>

              {currentCard.about_me && (
                <View style={styles.detailCard}>
                  <Text style={styles.detailTitle}>About me</Text>
                  <Text style={styles.detailBody}>
                    {[
                      currentCard.about_me.relationshipGoal,
                      currentCard.about_me.workout,
                      currentCard.about_me.pets,
                      (currentCard.about_me.languages ?? []).slice(0, 2).join(', '),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </View>
              )}

              {currentCard.date_vibes && (
                <View style={styles.detailCard}>
                  <Text style={styles.detailTitle}>Date vibes</Text>
                  <Text style={styles.detailBody}>
                    {[
                      currentCard.date_vibes.idealFirstDate,
                      currentCard.date_vibes.bestTimeOfDay,
                      currentCard.date_vibes.budgetVibe,
                      currentCard.date_vibes.readyWithin,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </View>
              )}

              {currentCard.lets_chat_about && (
                <View style={styles.detailCard}>
                  <Text style={styles.detailTitle}>Let&apos;s chat about</Text>
                  <Text style={styles.detailBody}>
                    {[
                      (currentCard.lets_chat_about.topics ?? []).slice(0, 3).join(', '),
                      currentCard.lets_chat_about.chatPreference,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </View>
              )}
            </Animated.View>
          </ScrollView>

          {/* Floating Pass / Like Buttons */}
          <View style={styles.actionsBar} pointerEvents="box-none">
            <Animated.View style={passBtnStyle}>
              <Pressable
                onPress={() => void handleSwipe('PASS')}
                style={[styles.circleBtn, styles.passBtn]}
                accessibilityRole="button"
                accessibilityLabel="Pass"
              >
                <CloseXIcon size={24} color={colors.brandPrimary} />
              </Pressable>
            </Animated.View>

            <Animated.View style={likeBtnStyle}>
              <Pressable
                onPress={() => void handleSwipe('LIKE')}
                style={[styles.circleBtn, styles.likeBtn]}
                accessibilityRole="button"
                accessibilityLabel="Like"
              >
                <LikesHeartIcon size={26} color="#FFFFFF" filled />
              </Pressable>
            </Animated.View>
          </View>
        </View>
      ) : (
        <View style={[styles.centerState, { paddingHorizontal: horizontalPadding + 12 }]}>
          <Text style={styles.emptyTitle}>Profile not found</Text>
          <Text style={styles.emptySub}>
            This profile is no longer available within your current distance filters.
          </Text>
          <View style={styles.emptyCta}>
            <PrimaryGradientButton
              label="Change filters"
              onPress={() => setFiltersOpen(true)}
            />
            <Pressable
              onPress={() => router.push('/explore' as never)}
              style={[styles.emptySecondaryBtn, { marginTop: 8 }]}
            >
              <Text style={styles.emptySecondaryBtnText}>Local future plans</Text>
            </Pressable>
            <Pressable
              onPress={() => router.push('/(tabs)/chats' as never)}
              style={[styles.emptySecondaryBtn, { marginTop: 4 }]}
            >
              <Text style={styles.emptySecondaryBtnText}>Existing chats</Text>
            </Pressable>
          </View>
        </View>
      )}

      {filters ? (
        <>
          <FiltersModal
            key={filtersOpen ? 'filters-open' : 'filters-closed'}
            visible={filtersOpen}
            initialFilters={filters}
            onApply={async (nextFilters) => {
              try {
                const res = await datingApi.updateFilters(nextFilters);
                setFilters(res.filters);
                setFiltersOpen(false);
                await loadFeed(res.filters);
              } catch (err) {
                setFilterError(
                  err instanceof Error
                    ? err.message
                    : 'Unable to save filters right now.'
                );
              }
            }}
            onClose={() => setFiltersOpen(false)}
          />
        </>
      ) : null}

      <MatchModal
        visible={matchState.visible}
        matchId={matchState.matchId}
        myPhotoUrl={user?.media?.[0]?.url ?? null}
        peerName={matchState.peerName}
        peerPhotoUrl={matchState.peerPhotoUrl}
        sharedInterests={matchState.sharedInterests}
        onOpenChat={(matchId) => {
          setMatchState((p) => ({ ...p, visible: false }));
          router.push(
            `/chat/${encodeURIComponent(matchId)}?peerId=${encodeURIComponent(matchState.peerId ?? '')}&peerName=${encodeURIComponent(matchState.peerName)}` as never
          );
        }}
        onMeetNow={(matchId) => {
          setMatchState((p) => ({ ...p, visible: false }));
          router.push(
            `/meet-now/${encodeURIComponent(matchId)}?peerName=${encodeURIComponent(matchState.peerName)}` as never
          );
        }}
        onBackToDiscover={() =>
          setMatchState((p) => ({ ...p, visible: false }))
        }
      />
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  centerState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cardScroll: {
    paddingTop: 4,
  },
  cardsStack: {
    gap: 10,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 10,
  },
  brandTitle: {
    fontFamily: fonts.extraBold,
    fontSize: 23,
    color: colors.brandPrimary,
  },
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  loadingText: {
    marginTop: 12,
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.brandPrimary,
  },
  emptyTitle: {
    fontFamily: fonts.extraBold,
    fontSize: 24,
    color: colors.brandPrimary,
    textAlign: 'center',
  },
  emptySub: {
    marginTop: 6,
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  emptyCta: {
    width: '100%',
    marginTop: 22,
  },
  filterBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.88)',
    borderWidth: 1.2,
    borderColor: '#E2C9F9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  errorText: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: 20,
  },
  photoCard: {
    width: '100%',
    height: 380,
    borderRadius: 26,
    overflow: 'hidden',
    backgroundColor: '#E8D5FD',
    borderWidth: 1.2,
    borderColor: '#E2C9F9',
  },
  photoImg: {
    width: '100%',
    height: '100%',
  },
  photoPlaceholder: {
    flex: 1,
    backgroundColor: '#BA8DF4',
  },
  tapZones: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    flexDirection: 'row',
  },
  tapZone: {
    flex: 1,
  },
  photoBars: {
    position: 'absolute',
    top: 12,
    left: 14,
    right: 14,
    flexDirection: 'row',
    gap: 5,
  },
  photoBar: {
    flex: 1,
    height: 3.5,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.42)',
  },
  photoBarActive: {
    backgroundColor: '#FFFFFF',
  },
  verifiedBadge: {
    position: 'absolute',
    top: 24,
    right: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(68, 22, 127, 0.88)',
  },
  verifiedText: {
    fontFamily: fonts.bold,
    fontSize: 11,
    color: '#FFFFFF',
  },
  photoOverlay: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    padding: 16,
  },
  cardName: {
    fontFamily: fonts.extraBold,
    fontSize: 22,
    color: '#FFFFFF',
  },
  cardMeta: {
    marginTop: 2,
    fontFamily: fonts.medium,
    fontSize: 13,
    color: 'rgba(255, 255, 255, 0.92)',
  },
  detailCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderRadius: 18,
    borderWidth: 1.2,
    borderColor: '#E2C9F9',
    paddingHorizontal: 15,
    paddingVertical: 13,
  },
  detailTitle: {
    fontFamily: fonts.bold,
    fontSize: 14.5,
    color: colors.brandPrimary,
  },
  detailBody: {
    marginTop: 3,
    fontFamily: fonts.medium,
    fontSize: 13.5,
    lineHeight: 19,
    color: colors.textSecondary,
  },
  actionsBar: {
    position: 'absolute',
    bottom: 18,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 28,
  },
  circleBtn: {
    width: 60,
    height: 60,
    borderRadius: 30,
    justifyContent: 'center',
    alignItems: 'center',
    ...Platform.select({
      ios: {
        shadowColor: '#1A0733',
        shadowOpacity: 0.16,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 4 },
      },
      android: { elevation: 4 },
      default: {},
    }),
  },
  passBtn: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1.4,
    borderColor: '#E2C9F9',
  },
  likeBtn: {
    backgroundColor: colors.brandPrimary,
  },
  emptySecondaryBtn: {
    backgroundColor: colors.surfaceSelectedBand,
    borderRadius: radii.pill,
    paddingVertical: 10,
    alignItems: 'center',
    marginTop: 8,
    borderWidth: 1,
    borderColor: colors.borderInput,
  },
  emptySecondaryBtnText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.brandPrimary,
  },
  errorBanner: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: radii.md,
    padding: 12,
    marginHorizontal: 18,
    marginBottom: 12,
  },
  errorBannerText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: '#B91C1C',
    marginBottom: 8,
  },
  errorBannerActions: {
    flexDirection: 'row',
    gap: 10,
  },
  retryBtn: {
    backgroundColor: '#B91C1C',
    borderRadius: radii.pill,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  retryBtnText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: '#FFFFFF',
  },
});