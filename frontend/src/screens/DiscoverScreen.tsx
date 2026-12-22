import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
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
} from '../components/AppIcons';
import { ApiError } from '../services/apiClient';
import { MediaPromptsBackground } from '../components/MediaPromptsBackground';
import { CheckBadgeIcon } from '../components/MediaPromptsIcons';
import { PrimaryGradientButton } from '../components/PrimaryGradientButton';
import { FiltersModal } from '../components/discover/FiltersModal';
import { MatchModal } from '../components/discover/MatchModal';
import { useAuth } from '../context/AuthContext';
import { useExploreLocationGuard } from '../hooks/useExploreLocationGuard';
import { useNetwork } from '../providers/NetworkProvider';
import { pushCurrentLocationOnce } from '../services/backgroundDiscovery';
import {
  datingApi,
  type DiscoverCard,
  type DiscoveryFilters,
} from '../services/datingApi';
import { colors, fonts } from '../theme/tokens';
import { saveActiveInterestId } from '../utils/pendingInterestStorage';

export function DiscoverScreen() {
  useExploreLocationGuard();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const { user } = useAuth();
  const { isOnline, isOffline, reconnectGeneration, needsFreshGps, markGpsValidated } = useNetwork();
  const isOnlineRef = useRef(isOnline);
  const reconnectGenRef = useRef(reconnectGeneration);
  const feedSeqRef = useRef(0);
  const needsFreshGpsRef = useRef(needsFreshGps);
  const gpsPromiseRef = useRef<{
    gen: number;
    promise: Promise<{ latitude: number; longitude: number } | null>;
  } | null>(null);

  const [profiles, setProfiles] = useState<DiscoverCard[]>([]);
  const [photoIndex, setPhotoIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [filterError, setFilterError] = useState<string | null>(null);

  useEffect(() => {
    isOnlineRef.current = isOnline;
    reconnectGenRef.current = reconnectGeneration;
    needsFreshGpsRef.current = needsFreshGps;
    if (!isOnline) {
      // Immediately invalidate pending responses, clear GPS cache, and clear stale profiles
      feedSeqRef.current += 1;
      gpsPromiseRef.current = null;
      void Promise.resolve().then(() => {
        if (!isOnlineRef.current) {
          setProfiles([]);
          setLoadError('You are offline. Reconnect with fresh GPS to browse nearby profiles.');
        }
      });
    }
  }, [isOnline, reconnectGeneration, needsFreshGps]);
  const [swiping, setSwiping] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [filters, setFilters] = useState<DiscoveryFilters>({
    maxDistanceKm: 3,
    minAge: 18,
    maxAge: 45,
    freeNowOnly: false,
  });
  const [pendingFilters, setPendingFilters] = useState<DiscoveryFilters | null>(null);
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
  }, []);

  const ensureFreshLocation = useCallback(async (): Promise<boolean> => {
    if (!isOnlineRef.current) {
      return false;
    }
    if (!needsFreshGpsRef.current) {
      return true;
    }
    const targetGen = reconnectGenRef.current;
    if (!gpsPromiseRef.current || gpsPromiseRef.current.gen !== targetGen) {
      const promise = pushCurrentLocationOnce(true).finally(() => {
        if (gpsPromiseRef.current?.promise === promise) {
          gpsPromiseRef.current = null;
        }
      });
      gpsPromiseRef.current = { gen: targetGen, promise };
    }
    const coords = await gpsPromiseRef.current.promise;
    if (!isOnlineRef.current || targetGen !== reconnectGenRef.current) {
      return false;
    }
    if (!coords) {
      needsFreshGpsRef.current = true;
      return false;
    }
    needsFreshGpsRef.current = false;
    markGpsValidated(targetGen);
    return true;
  }, [markGpsValidated]);

  const loadFeed = useCallback(
    async (overrideFilters?: DiscoveryFilters) => {
      if (!isOnlineRef.current) {
        setProfiles([]);
        setLoadError('You are offline. Reconnect with fresh GPS to browse nearby profiles.');
        setLoading(false);
        return;
      }
      const seq = ++feedSeqRef.current;
      setLoading(true);
      setLoadError(null);
      try {
        const hasFreshLocation = await ensureFreshLocation();
        if (seq !== feedSeqRef.current || !isOnlineRef.current) return;
        if (!hasFreshLocation) {
          setProfiles([]);
          setLoadError('Fresh GPS location is required to resume discovery.');
          router.replace('/location-unavailable?reason=unavailable&target=explore' as never);
          return;
        }
        const clamped = overrideFilters
          ? {
              ...overrideFilters,
              maxDistanceKm: Math.min(3, Math.max(1, overrideFilters.maxDistanceKm)),
            }
          : undefined;
        const data = await datingApi.getDiscoverFeed(clamped);
        if (seq !== feedSeqRef.current || !isOnlineRef.current) return;
        setProfiles(data.profiles);
        setFilters({
          ...data.appliedFilters,
          maxDistanceKm: Math.min(3, Math.max(1, data.appliedFilters.maxDistanceKm)),
        });
        setPhotoIndex(0);
      } catch (err) {
        if (seq !== feedSeqRef.current || !isOnlineRef.current) return;
        if (handleLocationFailure(err)) return;
        setLoadError(
          err instanceof Error
            ? err.message
            : 'Unable to load nearby profiles right now.'
        );
      } finally {
        if (seq === feedSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [ensureFreshLocation, handleLocationFailure]
  );

  useEffect(() => {
    if (reconnectGeneration > 0 && !isOffline) {
      void Promise.resolve().then(() => {
        if (isOnlineRef.current) {
          void loadFeed();
        }
      });
    }
  }, [reconnectGeneration, isOffline, loadFeed]);

  useEffect(() => {
    if (!isOnlineRef.current) return;
    const seq = ++feedSeqRef.current;
    let active = true;
    void (async () => {
      try {
        const hasFreshLocation = await ensureFreshLocation();
        if (!active || seq !== feedSeqRef.current || !isOnlineRef.current) return;
        if (!hasFreshLocation) {
          setProfiles([]);
          setLoadError('Fresh GPS location is required to resume discovery.');
          router.replace('/location-unavailable?reason=unavailable&target=explore' as never);
          return;
        }
        const data = await datingApi.getDiscoverFeed();
        if (!active || seq !== feedSeqRef.current || !isOnlineRef.current) return;
        setProfiles(data.profiles);
        setFilters({
          ...data.appliedFilters,
          maxDistanceKm: Math.min(3, Math.max(1, data.appliedFilters.maxDistanceKm)),
        });
        setPhotoIndex(0);
      } catch (err) {
        if (!active) return;
        if (handleLocationFailure(err)) return;
        setLoadError(
          err instanceof Error
            ? err.message
            : 'Unable to load nearby profiles right now.'
        );
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [ensureFreshLocation, handleLocationFailure]);

  const currentCard = profiles[0] ?? null;

  const handleSwipe = async (action: 'LIKE' | 'PASS') => {
    if (!currentCard || swiping || !isOnlineRef.current) return;
    setSwiping(true);

    if (!reducedMotion) {
      const target = action === 'LIKE' ? likeScale : passScale;
      target.set(withSpring(0.9, { damping: 12, stiffness: 320 }));
      setTimeout(() => target.set(withSpring(1)), 120);
    }

    const swipeSeq = feedSeqRef.current;
    const swipedCard = currentCard;
    setProfiles((prev) => prev.slice(1));
    setPhotoIndex(0);

    try {
      const res = await datingApi.swipe(swipedCard.id, action);
      if (swipeSeq !== feedSeqRef.current || !isOnlineRef.current) {
        return;
      }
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
      } else if (action === 'LIKE' && res.interest) {
        if (user?.id) {
          void saveActiveInterestId(user.id, res.interest.id);
        }
        router.push(
          `/interest-sent?interestId=${encodeURIComponent(res.interest.id)}&toUserId=${encodeURIComponent(swipedCard.id)}&toName=${encodeURIComponent(swipedCard.name)}&expiresAt=${encodeURIComponent(res.interest.expiresAt)}` as never
        );
      }
    } catch (err) {
      if (swipeSeq !== feedSeqRef.current || !isOnlineRef.current) {
        return;
      }
      if (handleLocationFailure(err)) return;
      setProfiles((prev) => [swipedCard, ...prev]);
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

  const handleTapProfile = () => {
    if (!currentCard) return;
    router.push(`/explore/${encodeURIComponent(currentCard.id)}` as never);
  };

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
            onPress={() => router.replace('/(tabs)' as never)}
            style={styles.filterBtn}
            accessibilityRole="button"
            accessibilityLabel="Back to Home"
            testID="explore-back-home"
          >
            <CloseXIcon size={17} color={colors.brandPrimary} />
          </Pressable>
          <View>
            <Text style={styles.brandTitle}>Explore</Text>
            <Text style={{ fontFamily: fonts.medium, fontSize: 11, color: colors.textMuted }}>
              Private · Within 3 km
            </Text>
          </View>
        </View>

        <View style={styles.topActions}>
          <Pressable
            onPress={() => router.push('/(tabs)/likes' as never)}
            style={styles.filterBtn}
            accessibilityRole="button"
            accessibilityLabel="Open Likes"
            testID="explore-likes-button"
          >
            <LikesHeartIcon size={18} color={colors.brandPrimary} />
          </Pressable>

          <Pressable
            onPress={() => setFiltersOpen(true)}
            style={styles.filterBtn}
            accessibilityRole="button"
            accessibilityLabel="Open filters"
            testID="explore-filters-button"
          >
            <SlidersFilterIcon size={19} color={colors.brandPrimary} />
          </Pressable>
        </View>
      </View>

      {filterError ? (
        <View
          style={[
            styles.centerState,
            { paddingHorizontal: horizontalPadding + 12 },
          ]}
        >
          <Text style={styles.emptyTitle}>Connection issue</Text>
          <Text style={styles.emptySub}>{filterError}</Text>
          <PrimaryGradientButton
            label="Retry"
            onPress={async () => {
              setFilterError(null);
              const targetFilters = pendingFilters ?? filters;
              try {
                const res = await datingApi.updateFilters(targetFilters);
                setPendingFilters(null);
                await loadFeed(res.filters);
                setFilters(res.filters);
                setFiltersOpen(false);
              } catch (err) {
                setFilterError(
                  err instanceof Error
                    ? err.message
                    : 'Unable to save filters right now. Please try again.'
                );
              }
            }}
          />
        </View>
      ) : null}

      {loading ? (
        <View style={styles.centerState}>
          <ActivityIndicator size="large" color={colors.brandPrimary} />
          <Text style={styles.loadingText}>Finding people within 3 km...</Text>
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
            onPress={() => void loadFeed(filters)}
          />
        </View>
      ) : !currentCard ? (
        <View
          style={[
            styles.centerState,
            { paddingHorizontal: horizontalPadding + 12 },
          ]}
        >
          <Text style={styles.emptyTitle}>No one nearby right now</Text>
          <Text style={styles.emptySub}>
            Explore shows verified people within 3 km without broadcasting your status. Try again soon or adjust your age filter.
          </Text>
          <View style={styles.emptyCta}>
            <PrimaryGradientButton
              label="Change filters"
              onPress={() => setFiltersOpen(true)}
            />
            <Pressable
              onPress={() => router.push('/upcoming-dates' as never)}
              style={styles.emptySecondaryBtn}
              testID="explore-empty-future-plans"
            >
              <Text style={styles.emptySecondaryBtnText}>Local future plans</Text>
            </Pressable>
            <Pressable
              onPress={() => router.push('/(tabs)/chats' as never)}
              style={styles.emptySecondaryBtn}
              testID="explore-empty-existing-chats"
            >
              <Text style={styles.emptySecondaryBtnText}>Existing chats</Text>
            </Pressable>
          </View>
        </View>
      ) : (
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
              <Pressable style={styles.photoCard} onPress={handleTapProfile}>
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
              </Pressable>

              {currentCard.intentions && currentCard.intentions.length > 0 && (
                <View style={styles.detailCard}>
                  <Text style={styles.detailTitle}>Intentions</Text>
                  <Text style={styles.detailBody}>
                    {currentCard.intentions.join(' · ')}
                  </Text>
                </View>
              )}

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
      )}

      <FiltersModal
        key={filtersOpen ? 'filters-open' : 'filters-closed'}
        visible={filtersOpen}
        initialFilters={pendingFilters ?? filters}
        onApply={async (nextFilters) => {
          setPendingFilters(nextFilters);
          try {
            const res = await datingApi.updateFilters(nextFilters);
            setFilterError(null);
            setPendingFilters(null);
            await loadFeed(res.filters);
            setFilters(res.filters);
            setFiltersOpen(false);
          } catch (err) {
            setFilterError(
              err instanceof Error
                ? err.message
                : 'Unable to save filters right now. Please try again.'
            );
          }
        }}
        onClose={() => setFiltersOpen(false)}
      />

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
  centerState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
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
    gap: 10,
  },
  emptySecondaryBtn: {
    width: '100%',
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    borderWidth: 1,
    borderColor: '#E2C9F9',
    borderRadius: 999,
    paddingVertical: 13,
    alignItems: 'center',
  },
  emptySecondaryBtnText: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.brandPrimary,
  },
  cardScroll: {
    paddingTop: 4,
  },
  cardsStack: {
    gap: 10,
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
});
