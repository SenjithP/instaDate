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

interface ProfilePreviewPhotoProps {
  uri: string;
  cardWidth: number;
  cardHeight: number;
}

/**
 * Fits each photo cleanly edge-to-edge inside the card without blurry side bars.
 * For tall portrait photos, anchors near the top so the face/head stays inside the border.
 */
function ProfilePreviewPhoto({
  uri,
  cardWidth,
  cardHeight,
}: ProfilePreviewPhotoProps) {
  const [naturalSize, setNaturalSize] = useState<{
    width: number;
    height: number;
  } | null>(null);

  const cardAspect = cardWidth / cardHeight;
  const imgAspect =
    naturalSize && naturalSize.height > 0
      ? naturalSize.width / naturalSize.height
      : null;

  const isTallerThanCard = imgAspect !== null && imgAspect < cardAspect;
  const scaledHeight = isTallerThanCard ? cardWidth / imgAspect : cardHeight;
  const overflowY = Math.max(0, scaledHeight - cardHeight);
  // Keep top anchored (bias 15% down) so faces/heads never crop off the top border
  const topOffset = isTallerThanCard ? -Math.round(overflowY * 0.15) : 0;

  return (
    <View
      style={{
        width: cardWidth,
        height: cardHeight,
        overflow: 'hidden',
        backgroundColor: '#EDE0FC',
      }}
    >
      <Image
        source={{ uri }}
        fadeDuration={120}
        onLoad={(e) => {
          const { width, height } = e.nativeEvent.source ?? {};
          if (width > 0 && height > 0) {
            setNaturalSize({ width, height });
          }
        }}
        style={
          isTallerThanCard
            ? {
                position: 'absolute',
                left: 0,
                top: topOffset,
                width: cardWidth,
                height: scaledHeight,
              }
            : {
                width: cardWidth,
                height: cardHeight,
              }
        }
        resizeMode="cover"
      />
    </View>
  );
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
  const [innerCardWidth, setInnerCardWidth] = useState<number>(cardWidth);
  const pageWidth = innerCardWidth > 0 ? innerCardWidth : cardWidth;
  const mediaCardHeight = Math.min(500, Math.round(pageWidth * 1.25));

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
    const nextIndex = Math.round(offsetX / pageWidth);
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
        <View style={styles.backPlaceholder} />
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
            {(() => {
              const infoCards: Array<{
                key: string;
                title: string;
                body: string;
                testID?: string;
              }> = [
                {
                  key: 'identity',
                  title: identityTitle,
                  body: identitySubtitle,
                },
              ];
              const aboutSummary = formatAboutMeSummary(preview?.about_me ?? null);
              if (aboutSummary) {
                infoCards.push({
                  key: 'about_me',
                  title: 'About me',
                  body: aboutSummary,
                  testID: 'profile-preview-about-me-card',
                });
              }
              const dateVibesSummary = formatDateVibesSummary(preview?.date_vibes ?? null);
              if (dateVibesSummary) {
                infoCards.push({
                  key: 'date_vibes',
                  title: 'Date vibes',
                  body: dateVibesSummary,
                  testID: 'profile-preview-date-vibes-card',
                });
              }
              const letsChatSummary = formatLetsChatSummary(
                preview?.lets_chat_about ?? null
              );
              if (letsChatSummary) {
                infoCards.push({
                  key: 'lets_chat',
                  title: "Let's chat about",
                  body: letsChatSummary,
                  testID: 'profile-preview-lets-chat-card',
                });
              }

              const renderPhoto = (
                item: (typeof mediaItems)[number],
                idx: number
              ) => (
                <Animated.View
                  key={`photo-${item.publicId}`}
                  entering={
                    reducedMotion
                      ? undefined
                      : FadeInUp.delay(Math.min(300, idx * 70))
                          .duration(320)
                          .easing(Easing.out(Easing.cubic))
                  }
                  style={[styles.mediaCard, { height: mediaCardHeight }]}
                >
                  <ProfilePreviewPhoto
                    uri={item.url}
                    cardWidth={pageWidth}
                    cardHeight={mediaCardHeight}
                  />
                  {idx === 0 && preview?.isPhotoVerified && (
                    <View style={styles.verifiedPill}>
                      <CheckBadgeIcon size={13} color="#FFFFFF" />
                      <Text style={styles.verifiedPillText}>Verified</Text>
                    </View>
                  )}
                </Animated.View>
              );

              const renderInfo = (
                card: (typeof infoCards)[number],
                idx: number
              ) => (
                <Animated.View
                  key={`info-${card.key}`}
                  entering={
                    reducedMotion
                      ? undefined
                      : FadeInUp.delay(Math.min(320, 70 + idx * 60))
                          .duration(320)
                          .easing(Easing.out(Easing.cubic))
                  }
                  style={styles.infoCard}
                  {...(card.testID ? { testID: card.testID } : {})}
                >
                  <Text style={styles.cardTitle} maxFontSizeMultiplier={1.2}>
                    {card.title}
                  </Text>
                  <Text style={styles.cardBody} maxFontSizeMultiplier={1.2}>
                    {card.body}
                  </Text>
                </Animated.View>
              );

              const nodes: React.ReactNode[] = [];
              if (mediaItems.length === 0) {
                nodes.push(
                  <View
                    key="placeholder"
                    style={[styles.mediaCard, { height: mediaCardHeight }]}
                  >
                    <LinearGradient
                      colors={['#E2C8FD', '#BA8DF4']}
                      start={{ x: 0.2, y: 0 }}
                      end={{ x: 0.8, y: 1 }}
                      style={styles.mediaPlaceholder}
                    >
                      <Text style={styles.mediaPlaceholderLabel}>Your photo</Text>
                    </LinearGradient>
                  </View>
                );
              }

              const maxLen = Math.max(mediaItems.length, infoCards.length);
              for (let i = 0; i < maxLen; i += 1) {
                if (mediaItems[i]) {
                  nodes.push(renderPhoto(mediaItems[i]!, i));
                }
                if (infoCards[i]) {
                  nodes.push(renderInfo(infoCards[i]!, i));
                }
              }
              return nodes;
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
