import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { datingApi } from '../../services/datingApi';
import type { NearbyRadarUser } from '../../services/proximityApi';
import { colors, fonts, radii } from '../../theme/tokens';
import { safeImpact } from '../../utils/safeHaptics';
import {
  ChatsBubbleIcon,
  DiscoverFlameIcon,
  LikesHeartIcon,
  ProfileUserIcon,
} from '../AppIcons';
import { CheckBadgeIcon } from '../MediaPromptsIcons';
import { ResponsiveContainer } from '../ui/ResponsiveContainer';
import { ZoomablePhotoModal } from './ZoomablePhotoModal';

interface NearbyProfileModalProps {
  visible: boolean;
  person: NearbyRadarUser | null;
  onClose: () => void;
  onSkip: (userId: string) => Promise<void>;
  onInterested: (userId: string) => Promise<void>;
  onBlocked?: (userId: string) => void;
}

const SWIPE_THRESHOLD = 105;

function formatProfileInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '';
  if (parts.length === 1) return parts[0][0].toUpperCase();
  return `${parts[0][0].toUpperCase()} ${parts[1][0].toUpperCase()}`;
}

export function NearbyProfileModal({
  visible,
  person,
  onClose,
  onSkip,
  onInterested,
  onBlocked,
}: NearbyProfileModalProps) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [lastFailedAction, setLastFailedAction] = useState<'SKIP' | 'INTERESTED' | null>(null);
  const [zoomedPhotoUrl, setZoomedPhotoUrl] = useState<string | null>(null);
  const [viewportHeight, setViewportHeight] = useState(0);

  const heroPhotoHeight =
    viewportHeight > 0
      ? Math.max(480, viewportHeight - 8)
      : Math.max(560, Math.round(screenHeight - insets.top - insets.bottom - 120));
  const secondaryPhotoHeight = Math.min(
    420,
    Math.max(320, Math.round(heroPhotoHeight * 0.62))
  );

  const pagerRef = useRef<Animated.ScrollView>(null);
  const verticalScrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const scrollX = useSharedValue(screenWidth);
  const busyRef = useRef(false);
  const committedRef = useRef(false);

  useEffect(() => {
    busyRef.current = busy;
  }, [busy]);

  useEffect(() => {
    if (visible) {
      committedRef.current = false;
      scrollX.set(screenWidth);
      setTimeout(() => {
        setBusy(false);
        setActionError(null);
        setLastFailedAction(null);
        setZoomedPhotoUrl(null);
      }, 0);
      requestAnimationFrame(() => {
        pagerRef.current?.scrollTo({ x: screenWidth, animated: false });
        verticalScrollRef.current?.scrollTo({ y: 0, animated: false });
      });
    }
  }, [person?.userId, screenWidth, scrollX, visible]);

  const commitSwipe = useCallback(
    (type: 'SKIP' | 'INTERESTED') => {
      if (!person || committedRef.current) return;
      committedRef.current = true;
      setBusy(true);
      setActionError(null);
      setLastFailedAction(null);
      void safeImpact(type === 'INTERESTED' ? 'medium' : 'light');
      const targetUserId = person.userId;
      const request =
        type === 'SKIP' ? onSkip(targetUserId) : onInterested(targetUserId);
      void request.catch((err) => {
        committedRef.current = false;
        setBusy(false);
        setLastFailedAction(type);
        setActionError(
          err instanceof Error && err.message
            ? err.message
            : 'Could not complete your response. Please try again.'
        );
        requestAnimationFrame(() => {
          pagerRef.current?.scrollTo({ x: screenWidth, animated: true });
        });
      });
    },
    [onInterested, onSkip, person, screenWidth]
  );

  const triggerSwipe = useCallback(
    (type: 'SKIP' | 'INTERESTED') => {
      if (!person || busyRef.current || committedRef.current) return;
      const targetX = type === 'INTERESTED' ? 0 : screenWidth * 2;
      requestAnimationFrame(() => {
        pagerRef.current?.scrollTo({ x: targetX, animated: !reducedMotion });
      });
      if (reducedMotion) {
        commitSwipe(type);
      } else {
        setTimeout(() => {
          commitSwipe(type);
        }, 160);
      }
    },
    [commitSwipe, person, reducedMotion, screenWidth]
  );

  const scrollHandler = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollX.set(event.contentOffset.x);
    },
  });

  const handleScrollEndDrag = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (busyRef.current || committedRef.current) return;
      const x = e.nativeEvent.contentOffset.x;
      const dx = screenWidth - x;
      const vx = e.nativeEvent.velocity?.x ?? 0;

      if (dx > 85 || (dx > 28 && Math.abs(vx) > 0.3)) {
        triggerSwipe('INTERESTED');
      } else if (dx < -85 || (dx < -28 && Math.abs(vx) > 0.3)) {
        triggerSwipe('SKIP');
      } else {
        requestAnimationFrame(() => {
          pagerRef.current?.scrollTo({ x: screenWidth, animated: true });
        });
      }
    },
    [screenWidth, triggerSwipe]
  );

  const handleMomentumScrollEnd = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (busyRef.current || committedRef.current) return;
      const x = e.nativeEvent.contentOffset.x;
      const dx = screenWidth - x;
      if (dx > 85) {
        commitSwipe('INTERESTED');
      } else if (dx < -85) {
        commitSwipe('SKIP');
      } else if (Math.abs(dx) > 2) {
        pagerRef.current?.scrollTo({ x: screenWidth, animated: true });
      }
    },
    [commitSwipe, screenWidth]
  );

  const cardAnimatedStyle = useAnimatedStyle(() => {
    const dx = screenWidth - scrollX.value;
    const rotateDeg = reducedMotion
      ? 0
      : interpolate(dx, [-260, 0, 260], [-6.5, 0, 6.5], Extrapolation.CLAMP);
    const scale = reducedMotion
      ? 1
      : interpolate(
          Math.abs(dx),
          [0, 200],
          [1, 0.97],
          Extrapolation.CLAMP
        );
    const opacity = interpolate(
      Math.abs(dx),
      [0, screenWidth * 0.95],
      [1, 0.72],
      Extrapolation.CLAMP
    );
    return {
      opacity,
      transform: [{ rotate: `${rotateDeg}deg` }, { scale }],
    };
  });

  const interestedStampStyle = useAnimatedStyle(() => {
    const dx = screenWidth - scrollX.value;
    return {
      opacity: interpolate(dx, [16, SWIPE_THRESHOLD], [0, 1], Extrapolation.CLAMP),
      transform: [
        { rotate: '-8deg' },
        {
          scale: interpolate(
            dx,
            [16, SWIPE_THRESHOLD],
            [0.72, 1],
            Extrapolation.CLAMP
          ),
        },
      ],
    };
  });

  const skipStampStyle = useAnimatedStyle(() => {
    const dx = screenWidth - scrollX.value;
    return {
      opacity: interpolate(
        dx,
        [-SWIPE_THRESHOLD, -16],
        [1, 0],
        Extrapolation.CLAMP
      ),
      transform: [
        { rotate: '8deg' },
        {
          scale: interpolate(
            dx,
            [-SWIPE_THRESHOLD, -16],
            [1, 0.72],
            Extrapolation.CLAMP
          ),
        },
      ],
    };
  });

  if (!person) return null;

  const photos =
    person.media && person.media.length > 0
      ? [...person.media]
          .sort((a, b) => a.slotIndex - b.slotIndex)
          .map((m) => m.url)
      : person.primaryPhoto
        ? [person.primaryPhoto]
        : [];

  const handleBlock = async () => {
    if (busy) return;
    setBusy(true);
    setActionError(null);
    try {
      await datingApi.reportAndBlock({
        targetUserId: person.userId,
        reason: 'Other',
        blockUser: true,
      });
      onBlocked?.(person.userId);
      onClose();
    } catch (err) {
      setActionError(
        err instanceof Error && err.message
          ? err.message
          : 'Could not block user. Please try again.'
      );
    } finally {
      setBusy(false);
    }
  };

  const renderPhotoCard = (url: string, key: string) => (
    <Pressable
      key={key}
      accessibilityRole="button"
      accessibilityLabel="Open photo fullscreen"
      onPress={() => setZoomedPhotoUrl(url)}
      style={[styles.secondaryPhotoBox, { height: secondaryPhotoHeight }]}
    >
      <Image source={{ uri: url }} style={styles.photo} resizeMode="cover" />
    </Pressable>
  );

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <LinearGradient colors={colors.canvasGradient} style={styles.container}>
        {/* Bumble-style Top Bar: Left Brand Wordmark + Right Close Icon */}
        <View
          style={[
            styles.brandHeader,
            { paddingTop: Math.max(12, insets.top + 6) },
          ]}
        >
          <View style={styles.brandRow}>
            <View style={styles.brandSparkleBadge}>
              <Svg width={14} height={14} viewBox="0 0 24 24" fill="none">
                <Path
                  d="M12 2L14.6 9.4L22 12L14.6 14.6L12 22L9.4 14.6L2 12L9.4 9.4L12 2Z"
                  fill="#FFFFFF"
                />
              </Svg>
            </View>
            <Text style={styles.brandTitle}>MeetNow</Text>
          </View>

          <View style={styles.headerActionsRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Help"
              onPress={() => {
                onClose();
                router.push('/help-center' as never);
              }}
              style={({ pressed }) => [
                styles.headerPillBtn,
                pressed && styles.btnPressed,
              ]}
              testID="nearby-profile-help-button"
            >
              <Text style={styles.headerPillBtnText}>Help</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Exit"
              onPress={() => {
                onClose();
                router.replace('/(tabs)' as never);
              }}
              style={({ pressed }) => [
                styles.headerPillBtn,
                pressed && styles.btnPressed,
              ]}
              testID="nearby-profile-exit-button"
            >
              <Text style={styles.headerPillBtnText}>Exit</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close profile"
              onPress={onClose}
              style={({ pressed }) => [
                styles.headerIconBtn,
                pressed && styles.btnPressed,
              ]}
            >
              <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
                <Path
                  d="M6 6l12 12M18 6L6 18"
                  stroke="#3B1D6A"
                  strokeWidth={2.2}
                  strokeLinecap="round"
                />
              </Svg>
            </Pressable>
          </View>
        </View>

        <View
          style={styles.swipePagerWrap}
          onLayout={(e) => {
            const h = Math.round(e.nativeEvent.layout.height);
            if (h > 0 && h !== viewportHeight) {
              setViewportHeight(h);
            }
          }}
        >
          {/* Bumble-style Swipe Stamps (UI-thread animated) */}
          <Animated.View
            pointerEvents="none"
            style={[styles.stampCircle, styles.stampInterested, interestedStampStyle]}
          >
            <Svg width={34} height={34} viewBox="0 0 24 24" fill="none">
              <Path
                d="M5 13l4 4L19 7"
                stroke="#16A34A"
                strokeWidth={3.2}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </Svg>
          </Animated.View>
          <Animated.View
            pointerEvents="none"
            style={[styles.stampCircle, styles.stampSkip, skipStampStyle]}
          >
            <Svg width={32} height={32} viewBox="0 0 24 24" fill="none">
              <Path
                d="M6 6l12 12M18 6L6 18"
                stroke="#DC2626"
                strokeWidth={3.2}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </Svg>
          </Animated.View>

          <Animated.ScrollView
            ref={pagerRef}
            horizontal
            bounces={false}
            overScrollMode="never"
            decelerationRate="fast"
            showsHorizontalScrollIndicator={false}
            scrollEventThrottle={16}
            onScroll={scrollHandler}
            onScrollEndDrag={handleScrollEndDrag}
            onMomentumScrollEnd={handleMomentumScrollEnd}
            onLayout={() => {
              pagerRef.current?.scrollTo({ x: screenWidth, animated: false });
            }}
            style={styles.swipePager}
          >
            {/* Left Spacer Page (Drag Right -> Interested) */}
            <View style={{ width: screenWidth }} />

            {/* Center Profile Card Page */}
            <Animated.View
              style={[{ width: screenWidth }, cardAnimatedStyle]}
            >
              <ScrollView
                ref={verticalScrollRef}
                contentContainerStyle={styles.scrollBody}
                showsVerticalScrollIndicator={false}
                nestedScrollEnabled
              >
            <ResponsiveContainer maxWidth={500}>
              {/* Single Cohesive Bumble-Style Profile Card */}
              <View style={styles.mainCard}>
                {/* Full-Bleed Hero Photo 0 with Left-Aligned Identity Overlay */}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Open photo fullscreen"
                  disabled={!photos[0]}
                  onPress={() => {
                    if (photos[0]) setZoomedPhotoUrl(photos[0]);
                  }}
                  style={[styles.heroPhotoWrap, { height: heroPhotoHeight }]}
                >
                  {photos[0] ? (
                    <Image
                      source={{ uri: photos[0] }}
                      style={styles.photo}
                      resizeMode="cover"
                    />
                  ) : (
                    <View style={styles.photoPlaceholder}>
                      <Text style={styles.photoInitial}>
                        {formatProfileInitials(person.name)}
                      </Text>
                    </View>
                  )}

                  <LinearGradient
                    pointerEvents="none"
                    colors={[
                      'rgba(18, 10, 34, 0)',
                      'rgba(18, 10, 34, 0.45)',
                      'rgba(18, 10, 34, 0.86)',
                    ]}
                    locations={[0, 0.45, 1]}
                    style={styles.heroOverlay}
                  >
                    <View style={styles.heroNameRow}>
                      <Text style={styles.heroNameText}>
                        {formatProfileInitials(person.name)}
                        {person.age ? `, ${person.age}` : ''}
                      </Text>
                      {person.isPhotoVerified ? (
                        <View style={styles.verifiedBadge}>
                          <CheckBadgeIcon size={14} color="#FFFFFF" />
                        </View>
                      ) : null}
                    </View>

                    {person.about_me?.occupation ? (
                      <View style={styles.heroInfoRow}>
                        <Svg width={15} height={15} viewBox="0 0 24 24" fill="none">
                          <Path
                            d="M9 6V5a2 2 0 012-2h2a2 2 0 012 2v1M4 9a2 2 0 012-2h12a2 2 0 012 2v9a2 2 0 01-2 2H6a2 2 0 01-2-2V9z"
                            stroke="rgba(255,255,255,0.9)"
                            strokeWidth={1.9}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </Svg>
                        <Text style={styles.heroInfoText}>
                          {person.about_me.occupation}
                        </Text>
                      </View>
                    ) : null}

                    <View style={styles.heroInfoRow}>
                      <Svg width={15} height={15} viewBox="0 0 24 24" fill="none">
                        <Path
                          d="M12 21s-6-5.33-6-10a6 6 0 1112 0c0 4.67-6 10-6 10z"
                          stroke="rgba(255,255,255,0.9)"
                          strokeWidth={1.9}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                        <Path
                          d="M12 13a2 2 0 100-4 2 2 0 000 4z"
                          stroke="rgba(255,255,255,0.9)"
                          strokeWidth={1.9}
                        />
                      </Svg>
                      <Text style={styles.heroInfoText}>
                        {person.about_me?.livesIn
                          ? `${person.about_me.livesIn} · `
                          : ''}
                        {person.distanceBand} away
                      </Text>
                    </View>

                    <View style={styles.badgesRow}>
                      <View style={styles.heroActivePill}>
                        <View style={styles.heroActiveDot} />
                        <Text style={styles.heroActiveText}>Active now</Text>
                      </View>
                      {person.vibe ? (
                        <View style={styles.heroGlassPill}>
                          <Text style={styles.heroGlassPillText}>{person.vibe}</Text>
                        </View>
                      ) : null}
                      {person.gender ? (
                        <View style={styles.heroGlassPill}>
                          <Text style={styles.heroGlassPillText}>
                            {person.gender}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  </LinearGradient>
                </Pressable>

                {/* Seamless White Card Body (First Section Peeks Right Below Hero Photo like Bumble) */}
                <View style={styles.cardBody}>
                  {person.lets_chat_about ? (
                    <View style={styles.sectionBlock}>
                      <Text style={styles.sectionTitle}>Things we can talk about</Text>
                      <View style={styles.chipsWrap}>
                        {(person.lets_chat_about.topics ?? []).map((topic) => (
                          <View key={topic} style={styles.topicChip}>
                            <Text style={styles.topicChipText}>{topic}</Text>
                          </View>
                        ))}
                      </View>
                      <Text style={styles.sectionMeta}>
                        {person.lets_chat_about.chatPreference} · Replies{' '}
                        {person.lets_chat_about.replySpeed} ·{' '}
                        {person.lets_chat_about.humor} humor
                      </Text>
                      {person.lets_chat_about.askMeAbout ? (
                        <Text style={styles.sectionMeta}>
                          Ask me about: {person.lets_chat_about.askMeAbout}
                        </Text>
                      ) : null}
                      {person.lets_chat_about.debateMeOn ? (
                        <Text style={styles.sectionMeta}>
                          Debate me on: {person.lets_chat_about.debateMeOn}
                        </Text>
                      ) : null}
                      {person.lets_chat_about.talkForHoursAbout ? (
                        <Text style={styles.sectionMeta}>
                          Can talk for hours about:{' '}
                          {person.lets_chat_about.talkForHoursAbout}
                        </Text>
                      ) : null}
                    </View>
                  ) : null}

                  {/* Photo 1 */}
                  {photos[1] ? renderPhotoCard(photos[1], 'photo-1') : null}

                  {/* Intentions & Availability */}
                  {(person.intentions && person.intentions.length > 0) ||
                  person.availabilityWindow ? (
                    <View style={styles.sectionBlock}>
                      <Text style={styles.sectionTitle}>Looking for</Text>
                      <View style={styles.chipsWrap}>
                        {(person.intentions ?? []).map((intent) => (
                          <View key={`intent-${intent}`} style={styles.infoChip}>
                            <Text style={styles.infoChipText}>{intent}</Text>
                          </View>
                        ))}
                        {person.availabilityWindow ? (
                          <View style={styles.infoChip}>
                            <Text style={styles.infoChipText}>
                              {person.availabilityWindow === 'NOW'
                                ? 'Available now'
                                : `Available in ${person.availabilityWindow.replace('M', ' min')}`}
                            </Text>
                          </View>
                        ) : null}
                      </View>
                    </View>
                  ) : null}

                  {/* About me */}
                  {person.about_me ? (
                    <View style={styles.sectionBlock}>
                      <Text style={styles.sectionTitle}>About me</Text>
                      {person.about_me.relationshipGoal ? (
                        <Text style={styles.sectionValue}>
                          {person.about_me.relationshipGoal}
                        </Text>
                      ) : null}
                      <View style={styles.chipsWrap}>
                        {[
                          person.about_me.workout,
                          person.about_me.drinking,
                          person.about_me.smoking,
                          person.about_me.pets,
                          person.about_me.diet,
                          person.about_me.personalityType,
                          ...(person.about_me.languages ?? []),
                        ]
                          .filter(Boolean)
                          .map((chip, idx) => (
                            <View key={`am-${idx}`} style={styles.infoChip}>
                              <Text style={styles.infoChipText}>{chip}</Text>
                            </View>
                          ))}
                      </View>
                    </View>
                  ) : null}

                  {/* Shared interests */}
                  {typeof person.sharedTopicsCount === 'number' && person.sharedTopicsCount > 0 ? (
                    <View style={styles.sectionBlock}>
                      <Text style={styles.sectionTitle}>Shared interests</Text>
                      <View style={styles.chipsWrap}>
                        <View style={styles.infoChip}>
                          <Text style={styles.infoChipText}>
                            {person.sharedTopicsCount} common interest{person.sharedTopicsCount !== 1 ? 's' : ''}
                          </Text>
                        </View>
                      </View>
                    </View>
                  ) : null}

                  {/* Photo 2 */}
                  {photos[2] ? renderPhotoCard(photos[2], 'photo-2') : null}

                  {/* Date vibes */}
                  {person.date_vibes ? (
                    <View style={styles.sectionBlock}>
                      <Text style={styles.sectionTitle}>Date vibes</Text>
                      <Text style={styles.sectionValue}>
                        {person.date_vibes.idealFirstDate} ·{' '}
                        {person.date_vibes.bestTimeOfDay} ·{' '}
                        {person.date_vibes.budgetVibe}
                      </Text>
                      <View style={styles.chipsWrap}>
                        {[
                          person.date_vibes.whoPays,
                          person.date_vibes.meetingPlace,
                          `Ready in ${person.date_vibes.readyWithin}`,
                        ].map((chip, idx) => (
                          <View key={`dv-${idx}`} style={styles.infoChip}>
                            <Text style={styles.infoChipText}>{chip}</Text>
                          </View>
                        ))}
                      </View>
                      {person.date_vibes.perfectFirstDate ? (
                        <Text style={styles.promptQuote}>
                          “{person.date_vibes.perfectFirstDate}”
                        </Text>
                      ) : null}
                      {person.date_vibes.goToDateSpot ? (
                        <Text style={styles.sectionMeta}>
                          Go-to spot: {person.date_vibes.goToDateSpot}
                        </Text>
                      ) : null}
                      {person.date_vibes.winMeOver ? (
                        <Text style={styles.sectionMeta}>
                          Win me over: {person.date_vibes.winMeOver}
                        </Text>
                      ) : null}
                    </View>
                  ) : null}

                  {/* Remaining Photos (3+) */}
                  {photos.slice(3).map((url, idx) =>
                    renderPhotoCard(url, `photo-extra-${idx + 3}`)
                  )}

                  {/* Report / Block Button at the end of the profile */}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Report or block ${person.name}`}
                    onPress={() => {
                      onClose();
                      router.push(
                        `/report-block?targetUserId=${encodeURIComponent(person.userId)}&name=${encodeURIComponent(person.name)}` as never
                      );
                    }}
                    onLongPress={() => void handleBlock()}
                    style={({ pressed }) => [
                      styles.reportFooterBtn,
                      pressed && styles.reportFooterPressed,
                    ]}
                  >
                    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
                      <Path
                        d="M12 3L4 6.5V12C4 16.97 7.41 21.52 12 22.8C16.59 21.52 20 16.97 20 12V6.5L12 3Z"
                        stroke="#DC2626"
                        strokeWidth={2}
                        strokeLinejoin="round"
                      />
                      <Path
                        d="M12 9V13M12 16.5H12.01"
                        stroke="#DC2626"
                        strokeWidth={2}
                        strokeLinecap="round"
                      />
                    </Svg>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.reportFooterTitle}>
                        Report or block {formatProfileInitials(person.name)}
                      </Text>
                      <Text style={styles.reportFooterSub}>
                        Keep MeetNow safe & respectful
                      </Text>
                    </View>
                  </Pressable>

                  {actionError ? (
                    <View style={styles.errorBox} testID="nearby-profile-action-error">
                      <Text style={styles.errorBoxText}>{actionError}</Text>
                      {lastFailedAction ? (
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => triggerSwipe(lastFailedAction)}
                          style={styles.retryActionBtn}
                          testID="nearby-profile-retry-button"
                        >
                          <Text style={styles.retryActionBtnText}>Retry</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  ) : null}

                  {/* Skip (✕) & Interested (✓) Buttons Under Report */}
                  <View style={styles.endActionsRow}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Skip"
                      testID="nearby-profile-skip-button"
                      disabled={busy}
                      onPress={() => triggerSwipe('SKIP')}
                      style={({ pressed }) => [
                        styles.actionCircleBtn,
                        pressed && styles.actionCirclePressed,
                      ]}
                    >
                      <Svg width={27} height={27} viewBox="0 0 24 24" fill="none">
                        <Path
                          d="M6.5 6.5l11 11M17.5 6.5l-11 11"
                          stroke="#EF4444"
                          strokeWidth={2.9}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </Svg>
                    </Pressable>

                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Interested"
                      testID="nearby-profile-interested-button"
                      disabled={busy}
                      onPress={() => triggerSwipe('INTERESTED')}
                      style={({ pressed }) => [
                        styles.actionCircleBtn,
                        pressed && styles.actionCirclePressed,
                      ]}
                    >
                      <Svg width={29} height={29} viewBox="0 0 24 24" fill="none">
                        <Path
                          d="M5 12.8l4.2 4.2L19 7"
                          stroke="#16A34A"
                          strokeWidth={3.1}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </Svg>
                    </Pressable>
                  </View>
                </View>
              </View>
            </ResponsiveContainer>
          </ScrollView>
            </Animated.View>

            {/* Right Spacer Page (Drag Left -> Skip) */}
            <View style={{ width: screenWidth }} />
          </Animated.ScrollView>
        </View>

        {/* Bumble-style Bottom Navigation Bar */}
        <View
          style={[
            styles.bottomTabBar,
            { paddingBottom: Math.max(10, insets.bottom) },
          ]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Home"
            onPress={() => {
              onClose();
              router.push('/(tabs)' as never);
            }}
            style={styles.bottomTabItem}
          >
            <DiscoverFlameIcon size={22} color="#8D6BB8" filled={false} />
            <Text style={styles.bottomTabLabel}>Home</Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Radar"
            onPress={onClose}
            style={styles.bottomTabItem}
          >
            <LikesHeartIcon size={22} color={colors.brandPrimary} filled />
            <Text style={[styles.bottomTabLabel, styles.bottomTabLabelActive]}>
              Radar
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Chats"
            onPress={() => {
              onClose();
              router.push('/(tabs)/chats' as never);
            }}
            style={styles.bottomTabItem}
          >
            <ChatsBubbleIcon size={22} color="#8D6BB8" filled={false} />
            <Text style={styles.bottomTabLabel}>Chats</Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Me"
            onPress={() => {
              onClose();
              router.push('/(tabs)/profile' as never);
            }}
            style={styles.bottomTabItem}
          >
            <ProfileUserIcon size={22} color="#8D6BB8" filled={false} />
            <Text style={styles.bottomTabLabel}>Me</Text>
          </Pressable>
        </View>
        <ZoomablePhotoModal
          visible={Boolean(zoomedPhotoUrl)}
          imageUrl={zoomedPhotoUrl}
          onClose={() => setZoomedPhotoUrl(null)}
        />
      </LinearGradient>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.canvasBase,
  },
  brandHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingBottom: 10,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerPillBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(139, 92, 246, 0.10)',
  },
  headerPillBtnText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.brandPrimary,
  },
  headerIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(139, 92, 246, 0.10)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnPressed: {
    opacity: 0.72,
    transform: [{ scale: 0.94 }],
  },
  brandSparkleBadge: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.brandPrimary,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.brandPrimary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 4,
  },
  brandTitle: {
    fontFamily: fonts.extraBold,
    fontSize: 24,
    color: '#1E1035',
    letterSpacing: -0.7,
  },
  swipePagerWrap: {
    flex: 1,
    position: 'relative',
  },
  swipePager: {
    flex: 1,
  },
  stampCircle: {
    position: 'absolute',
    top: 28,
    zIndex: 20,
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.94)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.14,
    shadowRadius: 8,
    elevation: 6,
  },
  stampInterested: {
    left: 26,
    borderColor: '#16A34A',
    transform: [{ rotate: '-8deg' }],
  },
  stampSkip: {
    right: 26,
    borderColor: '#DC2626',
    transform: [{ rotate: '8deg' }],
  },
  scrollBody: {
    paddingHorizontal: 8,
    paddingTop: 2,
    paddingBottom: 24,
  },
  mainCard: {
    backgroundColor: colors.white,
    borderRadius: 26,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(139, 92, 246, 0.12)',
    shadowColor: '#2E1065',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.12,
    shadowRadius: 24,
    elevation: 8,
  },
  heroPhotoWrap: {
    width: '100%',
    backgroundColor: colors.surfaceSelectedBand,
    position: 'relative',
  },
  secondaryPhotoBox: {
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: colors.surfaceSelectedBand,
  },
  heroOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: 84,
    paddingHorizontal: 18,
    paddingBottom: 18,
    gap: 6,
  },
  heroNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  verifiedBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#1D4ED8',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.9)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 3,
  },
  heroNameText: {
    fontFamily: fonts.extraBold,
    fontWeight: '800',
    fontSize: 34,
    lineHeight: 40,
    letterSpacing: -0.6,
    color: '#FFFFFF',
    textShadowColor: 'rgba(0, 0, 0, 0.45)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 8,
  },
  heroInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  heroInfoText: {
    fontFamily: fonts.bold,
    fontWeight: '700',
    fontSize: 16,
    lineHeight: 22,
    color: '#FFFFFF',
    textShadowColor: 'rgba(0, 0, 0, 0.35)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  heroActivePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(16, 185, 129, 0.25)',
    borderWidth: 1,
    borderColor: 'rgba(110, 231, 183, 0.55)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.pill,
  },
  heroActiveDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#34D399',
  },
  heroActiveText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: '#ECFDF5',
  },
  heroGlassPill: {
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.32)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.pill,
  },
  heroGlassPillText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: '#FFFFFF',
  },
  photo: { width: '100%', height: '100%' },
  photoPlaceholder: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  photoInitial: {
    fontFamily: fonts.extraBold,
    fontSize: 56,
    color: colors.brandPrimary,
  },
  badgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
    alignItems: 'center',
    marginTop: 4,
  },
  cardBody: {
    backgroundColor: colors.white,
    paddingHorizontal: 16,
    paddingTop: 18,
    paddingBottom: 22,
    gap: 20,
  },
  sectionBlock: {
    gap: 10,
  },
  sectionTitle: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: '#3B1D6A',
    letterSpacing: -0.2,
  },
  sectionCard: {
    backgroundColor: colors.white,
    borderRadius: 24,
    padding: 20,
    borderWidth: 1,
    borderColor: 'rgba(139, 92, 246, 0.1)',
    shadowColor: '#2E1065',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.07,
    shadowRadius: 16,
    elevation: 4,
    gap: 12,
  },
  sectionLabel: {
    fontFamily: fonts.bold,
    fontSize: 11,
    color: '#7C6C94',
    textTransform: 'uppercase',
    letterSpacing: 1.1,
  },
  sectionValue: {
    fontFamily: fonts.extraBold,
    fontSize: 18,
    lineHeight: 25,
    letterSpacing: -0.2,
    color: '#1E1035',
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  infoChip: {
    backgroundColor: '#F8F5FF',
    borderWidth: 1,
    borderColor: '#EBE2FC',
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: radii.pill,
  },
  infoChipText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: '#3B1D6A',
  },
  topicChip: {
    backgroundColor: '#F3EBFF',
    borderWidth: 1,
    borderColor: '#E3D2FC',
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: radii.pill,
  },
  topicChipText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: '#4C1D95',
  },
  promptQuote: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
    lineHeight: 22,
    color: '#2D1B4E',
    borderLeftWidth: 3,
    borderLeftColor: colors.brandPrimary,
    paddingLeft: 12,
    paddingVertical: 2,
    marginTop: 2,
  },
  sectionMeta: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 21,
    color: '#4B3E62',
  },
  reportFooterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: colors.white,
    borderRadius: 20,
    paddingHorizontal: 18,
    paddingVertical: 16,
    borderWidth: 1,
    borderColor: '#FEE2E2',
    shadowColor: '#2E1065',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 12,
    elevation: 2,
    marginTop: 2,
  },
  reportFooterPressed: {
    opacity: 0.85,
    transform: [{ scale: 0.985 }],
  },
  reportFooterTitle: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: '#DC2626',
  },
  reportFooterSub: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: '#7C6C94',
    marginTop: 2,
  },
  endActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 44,
    paddingTop: 10,
    paddingBottom: 6,
  },
  actionCircleBtn: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(46, 16, 101, 0.08)',
    shadowColor: '#1E1035',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.14,
    shadowRadius: 16,
    elevation: 6,
  },
  actionCirclePressed: {
    transform: [{ scale: 0.92 }],
    opacity: 0.9,
  },
  bottomTabBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    backgroundColor: 'rgba(255, 255, 255, 0.97)',
    borderTopWidth: 1,
    borderTopColor: '#EAD7FC',
    paddingTop: 8,
    shadowColor: '#2E1065',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
    elevation: 8,
  },
  bottomTabItem: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingHorizontal: 14,
    paddingVertical: 2,
  },
  bottomTabLabel: {
    fontFamily: fonts.bold,
    fontSize: 11,
    color: '#8D6BB8',
  },
  bottomTabLabelActive: {
    color: colors.brandPrimary,
  },
  errorBox: {
    marginTop: 14,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 12,
    padding: 12,
    alignItems: 'center',
    gap: 8,
  },
  errorBoxText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: '#B91C1C',
    textAlign: 'center',
  },
  retryActionBtn: {
    backgroundColor: '#B91C1C',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
  },
  retryActionBtnText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: '#FFFFFF',
  },
});
