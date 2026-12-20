import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import {
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import Animated, {
  ZoomIn,
  useReducedMotion,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts, radii } from '../../theme/tokens';
import { MediaPromptsBackground } from '../MediaPromptsBackground';
import { PrimaryGradientButton } from '../PrimaryGradientButton';

interface MatchModalProps {
  visible: boolean;
  matchId: string | null;
  myPhotoUrl?: string | null;
  peerName: string;
  peerPhotoUrl?: string | null;
  sharedInterests?: string[];
  onOpenChat: (matchId: string) => void;
  onMeetNow: (matchId: string) => void;
  onBackToDiscover: () => void;
}

export function MatchModal({
  visible,
  matchId,
  myPhotoUrl,
  peerName,
  peerPhotoUrl,
  sharedInterests = [],
  onOpenChat,
  onMeetNow,
  onBackToDiscover,
}: MatchModalProps) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const reducedMotion = useReducedMotion();

  const isWide = width >= 600;
  const horizontalPadding = isWide
    ? Math.max(36, Math.round((width - 420) / 2))
    : 22;

  return (
    <Modal
      visible={visible}
      animationType="fade"
      presentationStyle="fullScreen"
      onRequestClose={onBackToDiscover}
    >
      <LinearGradient
        colors={colors.canvasGradient}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={styles.root}
      >
        <MediaPromptsBackground topSparkleOffset={insets.top + 30} />

        <View
          style={[
            styles.content,
            {
              paddingTop: insets.top + 60,
              paddingBottom: Math.max(insets.bottom, 20) + 22,
              paddingHorizontal: horizontalPadding,
            },
          ]}
        >
          <View style={styles.centerBlock}>
            <Text style={styles.title} maxFontSizeMultiplier={1.2}>
              It&apos;s a Match!
            </Text>
            <Text style={styles.subtitle} maxFontSizeMultiplier={1.2}>
              You &amp; {peerName}
            </Text>

            <Animated.View
              entering={
                reducedMotion
                  ? undefined
                  : ZoomIn.springify().damping(12).stiffness(180)
              }
              style={styles.avatarsRow}
            >
              <View style={styles.avatarCircle}>
                {myPhotoUrl ? (
                  <Image
                    source={{ uri: myPhotoUrl }}
                    style={styles.avatarImg}
                    resizeMode="cover"
                  />
                ) : (
                  <View style={styles.avatarFallback} />
                )}
              </View>
              <View style={[styles.avatarCircle, styles.avatarOverlap]}>
                {peerPhotoUrl ? (
                  <Image
                    source={{ uri: peerPhotoUrl }}
                    style={styles.avatarImg}
                    resizeMode="cover"
                  />
                ) : (
                  <View style={styles.avatarFallback} />
                )}
              </View>
            </Animated.View>

            <View style={styles.infoCard}>
              {sharedInterests.length > 0 ? (
                <>
                  <Text style={styles.infoTitle}>Shared interests</Text>
                  <View style={styles.interestsRow}>
                    {sharedInterests.slice(0, 3).map((interest) => (
                      <View key={interest} style={styles.interestBadge}>
                        <Text style={styles.interestText}>{interest}</Text>
                      </View>
                    ))}
                  </View>
                </>
              ) : (
                <Text style={styles.infoSub}>
                  Start chatting or plan a meetup whenever you&apos;re ready.
                </Text>
              )}
            </View>
          </View>

          <View style={styles.ctaStack}>
            {matchId ? (
              <>
                <PrimaryGradientButton
                  label="Open Chat"
                  onPress={() => onOpenChat(matchId)}
                />
                <Pressable
                  onPress={() => onMeetNow(matchId)}
                  style={styles.meetNowBtn}
                  accessibilityRole="button"
                >
                  <Text style={styles.meetNowText}>Meet Now</Text>
                </Pressable>
                <Text
                  onPress={onBackToDiscover}
                  style={styles.keepBrowsing}
                  accessibilityRole="button"
                >
                  Keep browsing
                </Text>
              </>
            ) : (
              <PrimaryGradientButton
                label="Back to Discover"
                onPress={onBackToDiscover}
              />
            )}
          </View>
        </View>
      </LinearGradient>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: {
    flex: 1,
    justifyContent: 'space-between',
  },
  centerBlock: {
    alignItems: 'center',
  },
  title: {
    fontFamily: fonts.extraBold,
    fontSize: 30,
    color: colors.brandPrimary,
    textAlign: 'center',
  },
  subtitle: {
    marginTop: 8,
    fontFamily: fonts.medium,
    fontSize: 14.5,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  countdown: {
    marginTop: 6,
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.brandSecondary,
  },
  avatarsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 32,
  },
  avatarCircle: {
    width: 112,
    height: 112,
    borderRadius: 56,
    borderWidth: 3,
    borderColor: '#FFFFFF',
    overflow: 'hidden',
    backgroundColor: '#E2C8FD',
  },
  avatarOverlap: {
    marginLeft: -22,
  },
  avatarImg: {
    width: '100%',
    height: '100%',
  },
  avatarFallback: {
    flex: 1,
    backgroundColor: '#BA8DF4',
  },
  infoCard: {
    marginTop: 28,
    width: '100%',
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderRadius: 20,
    borderWidth: 1.2,
    borderColor: '#E2C9F9',
    padding: 16,
    alignItems: 'center',
  },
  infoTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.brandPrimary,
    marginBottom: 8,
  },
  interestsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
  },
  interestBadge: {
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: '#C7D2FE',
  },
  interestText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.brandPrimary,
  },
  infoSub: {
    marginTop: 4,
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 19,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  ctaStack: {
    gap: 14,
    alignItems: 'center',
  },
  meetNowBtn: {
    width: '100%',
    height: 48,
    borderRadius: radii.pill,
    borderWidth: 1.5,
    borderColor: colors.brandPrimary,
    backgroundColor: 'rgba(255,255,255,0.9)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  meetNowText: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.brandPrimary,
  },
  keepBrowsing: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.brandSecondary,
    paddingVertical: 6,
  },
});
