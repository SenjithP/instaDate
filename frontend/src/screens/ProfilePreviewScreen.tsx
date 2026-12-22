import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Image,
  NativeScrollEvent,
  NativeSyntheticEvent,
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
  FadeInUp,
  useReducedMotion,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MediaPromptsBackground } from '../components/MediaPromptsBackground';
import { CheckBadgeIcon } from '../components/MediaPromptsIcons';
import { PrimaryGradientButton } from '../components/PrimaryGradientButton';
import { BackArrowIcon } from '../components/aboutMe/AboutMeIcons';
import {
  authApi,
  type ProfilePreviewResponse,
} from '../services/authApi';
import { colors, fonts } from '../theme/tokens';

interface ProfilePreviewScreenProps {
  onBack?: () => void;
  onEdit?: () => void;
  onLooksGood: () => void;
  isPostOnboarding?: boolean;
}

function formatAboutMeSummary(
  aboutMe: ProfilePreviewResponse['about_me']
): string {
  if (!aboutMe) return '';
  const langs = Array.isArray(aboutMe.languages) ? aboutMe.languages : [];
  const parts = [
    aboutMe.relationshipGoal,
    aboutMe.workout ? `Works out ${aboutMe.workout.toLowerCase()}` : null,
    aboutMe.drinking ? `Drinks ${aboutMe.drinking.toLowerCase()}` : null,
    aboutMe.pets,
    aboutMe.occupation,
    aboutMe.livesIn,
    langs.length > 0 ? langs.slice(0, 2).join(', ') : null,
  ].filter(Boolean);
  return parts.join(' · ');
}

function formatDateVibesSummary(
  dateVibes: ProfilePreviewResponse['date_vibes']
): string {
  if (!dateVibes) return '';
  return [
    dateVibes.idealFirstDate,
    dateVibes.bestTimeOfDay,
    dateVibes.budgetVibe,
    dateVibes.readyWithin,
  ]
    .filter(Boolean)
    .join(' · ');
}

function formatLetsChatSummary(
  letsChat: ProfilePreviewResponse['lets_chat_about']
): string {
  if (!letsChat) return '';
  const topics = Array.isArray(letsChat.topics)
    ? letsChat.topics.slice(0, 3).join(', ')
    : '';
  return [topics, letsChat.chatPreference, letsChat.askMeAbout]
    .filter(Boolean)
    .join(' · ');
}

export function ProfilePreviewScreen({
  onBack,
  onEdit,
  onLooksGood,
  isPostOnboarding = false,
}: ProfilePreviewScreenProps) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const reducedMotion = useReducedMotion();

  const [preview, setPreview] = useState<ProfilePreviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);

  const isWideScreen = width >= 600;
  const horizontalPadding = isWideScreen
    ? Math.max(36, Math.round((width - 420) / 2))
    : 22;
  const cardWidth = Math.max(260, width - horizontalPadding * 2);
  const mediaCardHeight = Math.min(360, Math.round(cardWidth * 1.05));

  const requestSeqRef = useRef(0);
  const isMountedRef = useRef(true);
  const hasMountedEffectRef = useRef(false);

  const loadPreview = useCallback(async () => {
    const reqId = ++requestSeqRef.current;
    try {
      const data = await authApi.fetchProfilePreview();
      if (!isMountedRef.current || reqId !== requestSeqRef.current) return;
      setPreview(data);
      setError(null);
      setActivePhotoIndex((prev) =>
        data.media.length === 0 ? 0 : Math.min(prev, data.media.length - 1)
      );
    } catch (err) {
      if (!isMountedRef.current || reqId !== requestSeqRef.current) return;
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load your profile preview right now.'
      );
    } finally {
      if (isMountedRef.current && reqId === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    const reqId = ++requestSeqRef.current;
    void authApi
      .fetchProfilePreview()
      .then((data) => {
        if (!isMountedRef.current || reqId !== requestSeqRef.current) return;
        setPreview(data);
        setError(null);
        setActivePhotoIndex((prev) =>
          data.media.length === 0 ? 0 : Math.min(prev, data.media.length - 1)
        );
      })
      .catch((err) => {
        if (!isMountedRef.current || reqId !== requestSeqRef.current) return;
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to load your profile preview right now.'
        );
      })
      .finally(() => {
        if (isMountedRef.current && reqId === requestSeqRef.current) {
          setLoading(false);
        }
      });
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (!hasMountedEffectRef.current) {
        hasMountedEffectRef.current = true;
        return;
      }
      void loadPreview();
    }, [loadPreview])
  );

  const handleMediaScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const offsetX = e.nativeEvent.contentOffset.x;
    const nextIndex = Math.round(offsetX / cardWidth);
    if (nextIndex >= 0) {
      setActivePhotoIndex(nextIndex);
    }
  };

  const identityTitle = preview
    ? preview.age !== null
      ? `${preview.name}, ${preview.age}`
      : preview.name
    : 'Your name, 27';

  const identitySubtitle = preview?.about_me
    ? [preview.about_me.occupation, preview.about_me.livesIn]
        .filter(Boolean)
        .join(' · ')
    : 'Occupation · City';

  const mediaItems = preview?.media ?? [];

  return (
    <LinearGradient
      colors={colors.canvasGradient}
      start={{ x: 0.5, y: 0 }}
      end={{ x: 0.5, y: 1 }}
      style={styles.root}
    >
      <MediaPromptsBackground topSparkleOffset={insets.top + 16} />

      {/* Top Navigation */}
      <View
        style={[
          styles.topBar,
          {
            paddingTop: insets.top + 10,
            paddingHorizontal: horizontalPadding,
          },
        ]}
      >
        {onBack ? (
          <Pressable
            onPress={onBack}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Go back"
            style={styles.backButton}
          >
            <BackArrowIcon size={22} color={colors.brandPrimary} />
          </Pressable>
        ) : (
          <View style={styles.backPlaceholder} />
        )}
        <View style={styles.backPlaceholder} />
      </View>

      <ScrollView
        style={styles.flex}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingHorizontal: horizontalPadding,
            paddingBottom: 20,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <Animated.View
          entering={
            reducedMotion
              ? undefined
              : FadeInDown.duration(340).easing(Easing.out(Easing.cubic))
          }
          style={styles.header}
        >
          <Text style={styles.title} maxFontSizeMultiplier={1.2}>
            Looking good!
          </Text>
          <Text style={styles.subtitle} maxFontSizeMultiplier={1.2}>
            This is how others will see you.
          </Text>
        </Animated.View>

        {loading ? (
          <View style={styles.skeletonStack}>
            <View style={styles.skeletonMedia} />
            <View style={styles.skeletonCard} />
            <View style={styles.skeletonCard} />
            <View style={styles.skeletonCard} />
          </View>
        ) : error ? (
          <View style={styles.errorCard} accessibilityRole="alert">
            <Text style={styles.errorText}>{error}</Text>
            <Pressable
              onPress={() => void loadPreview()}
              style={styles.retryButton}
              accessibilityRole="button"
            >
              <Text style={styles.retryButtonText}>Retry</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.cardsStack}>
            {/* 1. Primary Media Carousel Card */}
            <Animated.View
              entering={
                reducedMotion
                  ? undefined
                  : FadeInUp.delay(70).duration(320).easing(Easing.out(Easing.cubic))
              }
              style={[styles.mediaCard, { height: mediaCardHeight }]}
            >
              {mediaItems.length > 0 ? (
                <ScrollView
                  horizontal
                  pagingEnabled
                  showsHorizontalScrollIndicator={false}
                  onMomentumScrollEnd={handleMediaScrollEnd}
                  decelerationRate="fast"
                >
                  {mediaItems.map((item) => (
                    <View
                      key={item.publicId}
                      style={{
                        width: cardWidth,
                        height: mediaCardHeight,
                        backgroundColor: '#EDE0FC',
                      }}
                    >
                      <Image
                        source={{ uri: item.url }}
                        style={styles.mediaBackdrop}
                        resizeMode="cover"
                        blurRadius={18}
                      />
                      <Image
                        source={{ uri: item.url }}
                        style={{ width: cardWidth, height: mediaCardHeight }}
                        resizeMode="contain"
                      />
                    </View>
                  ))}
                </ScrollView>
              ) : (
                <LinearGradient
                  colors={['#E2C8FD', '#BA8DF4']}
                  start={{ x: 0.2, y: 0 }}
                  end={{ x: 0.8, y: 1 }}
                  style={styles.mediaPlaceholder}
                >
                  <Text style={styles.mediaPlaceholderLabel}>Your photo</Text>
                </LinearGradient>
              )}

              {/* Verified badge */}
              {preview?.isPhotoVerified && (
                <View style={styles.verifiedPill}>
                  <CheckBadgeIcon size={13} color="#FFFFFF" />
                  <Text style={styles.verifiedPillText}>Verified</Text>
                </View>
              )}

              {/* Carousel pagination dots */}
              {mediaItems.length > 1 && (
                <View style={styles.dotsRow}>
                  {mediaItems.map((item, idx) => (
                    <View
                      key={item.publicId}
                      style={[
                        styles.dot,
                        idx === activePhotoIndex && styles.dotActive,
                      ]}
                    />
                  ))}
                </View>
              )}
            </Animated.View>

            {/* 2. Identity Card */}
            <Animated.View
              entering={
                reducedMotion
                  ? undefined
                  : FadeInUp.delay(130).duration(320).easing(Easing.out(Easing.cubic))
              }
              style={styles.infoCard}
            >
              <Text style={styles.cardTitle} maxFontSizeMultiplier={1.2}>
                {identityTitle}
              </Text>
              <Text style={styles.cardBody} maxFontSizeMultiplier={1.2}>
                {identitySubtitle}
              </Text>
            </Animated.View>

            {/* 3. About me Card */}
            {(() => {
              const aboutSummary = formatAboutMeSummary(preview?.about_me ?? null);
              if (!aboutSummary) return null;
              return (
                <Animated.View
                  entering={
                    reducedMotion
                      ? undefined
                      : FadeInUp.delay(190).duration(320).easing(Easing.out(Easing.cubic))
                  }
                  style={styles.infoCard}
                  testID="profile-preview-about-me-card"
                >
                  <Text style={styles.cardTitle} maxFontSizeMultiplier={1.2}>
                    About me
                  </Text>
                  <Text style={styles.cardBody} maxFontSizeMultiplier={1.2}>
                    {aboutSummary}
                  </Text>
                </Animated.View>
              );
            })()}

            {/* 4. Date vibes Card */}
            {(() => {
              const dateVibesSummary = formatDateVibesSummary(preview?.date_vibes ?? null);
              if (!dateVibesSummary) return null;
              return (
                <Animated.View
                  entering={
                    reducedMotion
                      ? undefined
                      : FadeInUp.delay(250).duration(320).easing(Easing.out(Easing.cubic))
                  }
                  style={styles.infoCard}
                  testID="profile-preview-date-vibes-card"
                >
                  <Text style={styles.cardTitle} maxFontSizeMultiplier={1.2}>
                    Date vibes
                  </Text>
                  <Text style={styles.cardBody} maxFontSizeMultiplier={1.2}>
                    {dateVibesSummary}
                  </Text>
                </Animated.View>
              );
            })()}

            {/* 5. Let's chat about Card (below the fold) */}
            {(() => {
              const letsChatSummary = formatLetsChatSummary(
                preview?.lets_chat_about ?? null
              );
              if (!letsChatSummary) return null;
              return (
                <Animated.View
                  entering={
                    reducedMotion
                      ? undefined
                      : FadeInUp.delay(300)
                          .duration(320)
                          .easing(Easing.out(Easing.cubic))
                  }
                  style={styles.infoCard}
                  testID="profile-preview-lets-chat-card"
                >
                  <Text style={styles.cardTitle} maxFontSizeMultiplier={1.2}>
                    Let&apos;s chat about
                  </Text>
                  <Text style={styles.cardBody} maxFontSizeMultiplier={1.2}>
                    {letsChatSummary}
                  </Text>
                </Animated.View>
              );
            })()}
          </View>
        )}
      </ScrollView>

      {/* Pinned Bottom CTA */}
      <View
        style={[
          styles.ctaFooter,
          {
            paddingHorizontal: horizontalPadding,
            paddingBottom: Math.max(insets.bottom, 16) + 14,
            gap: 10,
          },
        ]}
      >
        {isPostOnboarding && onEdit ? (
          <Pressable
            onPress={onEdit}
            testID="profile-preview-edit-btn"
            style={{
              borderWidth: 1.5,
              borderColor: colors.brandPrimary,
              borderRadius: 24,
              paddingVertical: 12,
              alignItems: 'center',
              backgroundColor: 'rgba(255, 255, 255, 0.92)',
            }}
          >
            <Text style={{ fontFamily: fonts.bold, fontSize: 15, color: colors.brandPrimary }}>
              Edit Profile
            </Text>
          </Pressable>
        ) : null}
        <PrimaryGradientButton
          label={isPostOnboarding ? 'Done' : 'Looks good'}
          onPress={onLooksGood}
          disabled={loading}
          isDisabledStyle={loading}
        />
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 6,
    zIndex: 10,
  },
  backButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.84)',
    borderWidth: 1,
    borderColor: '#E2C9F9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  backPlaceholder: {
    width: 36,
    height: 36,
  },
  scrollContent: {
    paddingTop: 4,
  },
  header: {
    alignItems: 'center',
    marginBottom: 18,
  },
  title: {
    fontFamily: fonts.extraBold,
    fontSize: 27,
    lineHeight: 33,
    color: colors.brandPrimary,
    textAlign: 'center',
  },
  subtitle: {
    marginTop: 5,
    fontFamily: fonts.medium,
    fontSize: 13.5,
    lineHeight: 19,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  cardsStack: {
    gap: 12,
  },
  mediaCard: {
    width: '100%',
    borderRadius: 24,
    overflow: 'hidden',
    backgroundColor: '#E8D5FD',
    borderWidth: 1.2,
    borderColor: '#E2C9F9',
    ...Platform.select({
      ios: {
        shadowColor: colors.legalText,
        shadowOpacity: 0.08,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: 4 },
      },
      android: {
        elevation: 3,
        shadowColor: colors.legalText,
      },
      default: {
        shadowColor: colors.legalText,
        shadowOpacity: 0.08,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: 4 },
      },
    }),
  },
  mediaBackdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    opacity: 0.45,
  },
  mediaPlaceholder: {
    flex: 1,
    justifyContent: 'flex-end',
    padding: 16,
  },
  mediaPlaceholderLabel: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.brandPrimary,
  },
  verifiedPill: {
    position: 'absolute',
    top: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(68, 22, 127, 0.88)',
  },
  verifiedPillText: {
    fontFamily: fonts.bold,
    fontSize: 11.5,
    color: '#FFFFFF',
  },
  dotsRow: {
    position: 'absolute',
    bottom: 12,
    alignSelf: 'center',
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(26, 7, 51, 0.34)',
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.48)',
  },
  dotActive: {
    width: 16,
    backgroundColor: '#FFFFFF',
  },
  infoCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderRadius: 18,
    borderWidth: 1.2,
    borderColor: '#E2C9F9',
    paddingHorizontal: 16,
    paddingVertical: 14,
    ...Platform.select({
      ios: {
        shadowColor: colors.legalText,
        shadowOpacity: 0.04,
        shadowRadius: 6,
        shadowOffset: { width: 0, height: 2 },
      },
      android: {
        elevation: 1,
        shadowColor: colors.legalText,
      },
      default: {
        shadowColor: colors.legalText,
        shadowOpacity: 0.04,
        shadowRadius: 6,
        shadowOffset: { width: 0, height: 2 },
      },
    }),
  },
  cardTitle: {
    fontFamily: fonts.bold,
    fontSize: 15.5,
    color: colors.brandPrimary,
  },
  cardBody: {
    marginTop: 3,
    fontFamily: fonts.medium,
    fontSize: 13.5,
    lineHeight: 19,
    color: colors.textSecondary,
  },
  skeletonStack: {
    gap: 12,
  },
  skeletonMedia: {
    height: 248,
    borderRadius: 24,
    backgroundColor: 'rgba(225, 199, 250, 0.45)',
  },
  skeletonCard: {
    height: 70,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.65)',
  },
  errorCard: {
    backgroundColor: '#FFF1F5',
    borderRadius: 18,
    borderWidth: 1.2,
    borderColor: '#FECDD3',
    padding: 18,
    alignItems: 'center',
    gap: 10,
  },
  errorText: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: '#9F1239',
    textAlign: 'center',
  },
  retryButton: {
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: colors.brandSecondary,
  },
  retryButtonText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: '#FFFFFF',
  },
  ctaFooter: {
    paddingTop: 10,
  },
});
