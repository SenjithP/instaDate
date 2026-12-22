import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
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
} from '../components/AppIcons';
import { ApiError } from '../services/apiClient';
import { MediaPromptsBackground } from '../components/MediaPromptsBackground';
import { CheckBadgeIcon } from '../components/MediaPromptsIcons';
import { PrimaryGradientButton } from '../components/PrimaryGradientButton';
import { datingApi, type DiscoverCard, type DiscoveryFilters } from '../services/datingApi';
import { colors, fonts } from '../theme/tokens';

export function ExploreProfileScreen() {
  const { userId } = useLocalSearchParams<{ userId: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const reducedMotion = useReducedMotion();

  const [profile, setProfile] = useState<DiscoverCard | null>(null);
  const [photoIndex, setPhotoIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [swiping, setSwiping] = useState(false);
  const [currentFilters] = useState<DiscoveryFilters>({
    maxDistanceKm: 3,
    minAge: 18,
    maxAge: 45,
    freeNowOnly: false,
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
  }, [router]);

  const loadProfile = useCallback(async () => {
    if (!userId) {
      router.replace('/explore' as never);
      return;
    }
    setLoading(true);
    setLoadError(null);

    // Fetch from the discover feed with current filters
    // This ensures we have fresh location context
    try {
      const feed = await datingApi.getDiscoverFeed(currentFilters);
      const found = feed.profiles.find((p) => p.id === userId || (p as any).userId === userId);
      if (!found) {
        router.replace('/explore' as never);
        return;
      }
      setProfile(found);
      setPhotoIndex(0);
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
  }, [userId, handleLocationFailure, router, currentFilters]);

  const handleSwipe = async (action: 'LIKE' | 'PASS') => {
    if (!profile || swiping) return;
    setSwiping(true);

    if (!reducedMotion) {
      const target = action === 'LIKE' ? likeScale : passScale;
      target.set(withSpring(0.9, { damping: 12, stiffness: 320 }));
      setTimeout(() => target.set(withSpring(1)), 120);
    }

    try {
      const res = await datingApi.swipe(profile.id, action);
      if (res.matched && res.match) {
        router.push(`/chat/${res.match.id}` as never);
      } else {
        // Go back to explore feed after pass or unmatched like
        router.replace('/explore' as never);
      }
    } catch (err) {
      if (handleLocationFailure(err)) return;
      // Re-add profile to top of stack on error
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

  const currentMedia = profile?.media ?? [];
  const activePhoto = currentMedia[photoIndex] ?? currentMedia[0];

  const handleTapPhoto = (side: 'left' | 'right') => {
    if (currentMedia.length <= 1) return;
    setPhotoIndex((prev) =>
      side === 'right'
        ? (prev + 1) % currentMedia.length
        : (prev - 1 + currentMedia.length) % currentMedia.length
    );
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
          onPress={() => router.replace('/explore' as never)}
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
        <Pressable
          onPress={() => router.replace('/explore' as never)}
          style={styles.filterBtn}
          accessibilityRole="button"
          accessibilityLabel="Back to Explore"
          testID="profile-back"
        >
          <CloseXIcon size={17} color={colors.brandPrimary} />
        </Pressable>

        <Text style={styles.brandTitle}>Profile</Text>

        <View style={{ width: 36 }} />
      </View>

      {loading ? (
        <View style={styles.centerState}>
          <ActivityIndicator size="large" color={colors.brandPrimary} />
          <Text style={styles.loadingText}>Loading profile...</Text>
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
            onPress={loadProfile}
          />
        </View>
      ) : profile ? (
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
              key={profile.id}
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

                {profile.isPhotoVerified && (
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
                    {profile.name}
                    {profile.age !== null ? `, ${profile.age}` : ''}
                  </Text>
                  <Text style={styles.cardMeta}>
                    {[
                      profile.occupation,
                      profile.distanceBand
                        ? `${profile.distanceBand} away`
                        : profile.city,
                      profile.isFreeNow && profile.freeNowMinutesLeft
                        ? `Free for ${profile.freeNowMinutesLeft} min`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </LinearGradient>
              </View>

              {profile.intentions && profile.intentions.length > 0 && (
                <View style={styles.detailCard}>
                  <Text style={styles.detailTitle}>Intentions</Text>
                  <Text style={styles.detailBody}>
                    {profile.intentions.join(' · ')}
                  </Text>
                </View>
              )}

              {profile.about_me && (
                <View style={styles.detailCard}>
                  <Text style={styles.detailTitle}>About me</Text>
                  <Text style={styles.detailBody}>
                    {[
                      profile.about_me.relationshipGoal,
                      profile.about_me.workout,
                      profile.about_me.pets,
                      (profile.about_me.languages ?? []).slice(0, 2).join(', '),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </View>
              )}

              {profile.date_vibes && (
                <View style={styles.detailCard}>
                  <Text style={styles.detailTitle}>Date vibes</Text>
                  <Text style={styles.detailBody}>
                    {[
                      profile.date_vibes.idealFirstDate,
                      profile.date_vibes.bestTimeOfDay,
                      profile.date_vibes.budgetVibe,
                      profile.date_vibes.readyWithin,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </View>
              )}

              {profile.lets_chat_about && (
                <View style={styles.detailCard}>
                  <Text style={styles.detailTitle}>Let&apos;s chat about</Text>
                  <Text style={styles.detailBody}>
                    {[
                      (profile.lets_chat_about.topics ?? []).slice(0, 3).join(', '),
                      profile.lets_chat_about.chatPreference,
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
            This profile is no longer available.
          </Text>
          <View style={styles.emptyCta}>
            <PrimaryGradientButton
              label="Back to Explore"
              onPress={() => router.replace('/(tabs)/explore' as never)}
            />
          </View>
        </View>
      )}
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
});