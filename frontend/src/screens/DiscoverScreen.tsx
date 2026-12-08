import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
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
} from '../components/AppIcons';
import { MediaPromptsBackground } from '../components/MediaPromptsBackground';
import { CheckBadgeIcon } from '../components/MediaPromptsIcons';
import { PrimaryGradientButton } from '../components/PrimaryGradientButton';
import { FiltersModal } from '../components/discover/FiltersModal';
import { MatchModal } from '../components/discover/MatchModal';
import { useAuth } from '../context/AuthContext';
import {
  datingApi,
  type DiscoverCard,
  type DiscoveryFilters,
} from '../services/datingApi';
import { colors, fonts } from '../theme/tokens';

export function DiscoverScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const { user } = useAuth();

  const [profiles, setProfiles] = useState<DiscoverCard[]>([]);
  const [photoIndex, setPhotoIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [swiping, setSwiping] = useState(false);
  const [isFreeNow, setIsFreeNow] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [filters, setFilters] = useState<DiscoveryFilters>({
    maxDistanceKm: 10,
    minAge: 18,
    maxAge: 45,
    freeNowOnly: false,
  });
  const [matchState, setMatchState] = useState<{
    visible: boolean;
    matchId: string | null;
    expiresAt: string | null;
    peerName: string;
    peerPhotoUrl: string | null;
  }>({
    visible: false,
    matchId: null,
    expiresAt: null,
    peerName: '',
    peerPhotoUrl: null,
  });

  const likeScale = useSharedValue(1);
  const passScale = useSharedValue(1);

  const isWide = width >= 600;
  const horizontalPadding = isWide
    ? Math.max(36, Math.round((width - 420) / 2))
    : 18;

  const loadFeed = useCallback(async (overrideFilters?: DiscoveryFilters) => {
    setLoading(true);
    try {
      const data = await datingApi.getDiscoverFeed(overrideFilters);
      setProfiles(data.profiles);
      setFilters(data.appliedFilters);
      setPhotoIndex(0);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void datingApi
      .getDiscoverFeed()
      .then((data) => {
        if (!active) return;
        setProfiles(data.profiles);
        setFilters(data.appliedFilters);
        setPhotoIndex(0);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const currentCard = profiles[0] ?? null;

  const handleToggleFreeNow = async () => {
    const next = !isFreeNow;
    setIsFreeNow(next);
    try {
      await datingApi.toggleFreeNow(next);
    } catch {
      setIsFreeNow(!next);
    }
  };

  const handleSwipe = async (action: 'LIKE' | 'PASS') => {
    if (!currentCard || swiping) return;
    setSwiping(true);

    if (!reducedMotion) {
      const target = action === 'LIKE' ? likeScale : passScale;
      target.set(withSpring(0.9, { damping: 12, stiffness: 320 }));
      setTimeout(() => target.set(withSpring(1)), 120);
    }

    const swipedCard = currentCard;
    setProfiles((prev) => prev.slice(1));
    setPhotoIndex(0);

    try {
      const res = await datingApi.swipe(swipedCard.id, action);
      if (res.matched && res.match) {
        setMatchState({
          visible: true,
          matchId: res.match.id,
          expiresAt: res.match.expiresAt,
          peerName: swipedCard.name,
          peerPhotoUrl: swipedCard.media[0]?.url ?? null,
        });
      }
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
        <Text style={styles.brandTitle}>MeetNow</Text>

        <View style={styles.topActions}>
          <Pressable
            onPress={() => void handleToggleFreeNow()}
            style={[styles.freeNowPill, isFreeNow && styles.freeNowPillActive]}
            accessibilityRole="button"
          >
            <Text
              style={[
                styles.freeNowText,
                isFreeNow && styles.freeNowTextActive,
              ]}
            >
              Free now
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setFiltersOpen(true)}
            style={styles.filterBtn}
            accessibilityRole="button"
            accessibilityLabel="Open filters"
          >
            <SlidersFilterIcon size={19} color={colors.brandPrimary} />
          </Pressable>
        </View>
      </View>

      {loading ? (
        <View style={styles.centerState}>
          <ActivityIndicator size="large" color={colors.brandPrimary} />
          <Text style={styles.loadingText}>Finding people nearby...</Text>
        </View>
      ) : !currentCard ? (
        <View
          style={[
            styles.centerState,
            { paddingHorizontal: horizontalPadding + 12 },
          ]}
        >
          <Text style={styles.emptyTitle}>No one free nearby</Text>
          <Text style={styles.emptySub}>
            Try a bigger distance or check back soon.
          </Text>
          <View style={styles.emptyCta}>
            <PrimaryGradientButton
              label="Change filters"
              onPress={() => setFiltersOpen(true)}
            />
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
                      currentCard.distanceKm !== null
                        ? `${currentCard.distanceKm} km away`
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
                      currentCard.about_me.languages.slice(0, 2).join(', '),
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
                      currentCard.lets_chat_about.topics.slice(0, 3).join(', '),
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
        initialFilters={filters}
        onApply={async (nextFilters) => {
          const res = await datingApi.updateFilters(nextFilters);
          await loadFeed(res.filters);
        }}
        onClose={() => setFiltersOpen(false)}
      />

      <MatchModal
        visible={matchState.visible}
        matchId={matchState.matchId}
        expiresAt={matchState.expiresAt}
        myPhotoUrl={user?.media?.[0]?.url ?? null}
        peerName={matchState.peerName}
        peerPhotoUrl={matchState.peerPhotoUrl}
        onPlanDate={(matchId) => {
          setMatchState((p) => ({ ...p, visible: false }));
          router.push(`/plan-date?matchId=${encodeURIComponent(matchId)}`);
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
  freeNowPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.88)',
    borderWidth: 1.2,
    borderColor: '#E2C9F9',
  },
  freeNowPillActive: {
    backgroundColor: colors.brandPrimary,
    borderColor: colors.brandPrimary,
  },
  freeNowText: {
    fontFamily: fonts.bold,
    fontSize: 12.5,
    color: colors.brandPrimary,
  },
  freeNowTextActive: {
    color: '#FFFFFF',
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
