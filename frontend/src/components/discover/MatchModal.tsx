import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useState } from 'react';
import {
  Image,
  Modal,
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
import { colors, fonts } from '../../theme/tokens';
import { MediaPromptsBackground } from '../MediaPromptsBackground';
import { PrimaryGradientButton } from '../PrimaryGradientButton';

interface MatchModalProps {
  visible: boolean;
  matchId: string | null;
  expiresAt: string | null;
  myPhotoUrl?: string | null;
  peerName: string;
  peerPhotoUrl?: string | null;
  onPlanDate: (matchId: string) => void;
  onBackToDiscover: () => void;
}

function formatCountdown(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function MatchModal({
  visible,
  matchId,
  expiresAt,
  myPhotoUrl,
  peerName,
  peerPhotoUrl,
  onPlanDate,
  onBackToDiscover,
}: MatchModalProps) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const [remainingSeconds, setRemainingSeconds] = useState(1800);

  useEffect(() => {
    if (!visible || !expiresAt) return;
    const update = () => {
      const diff = Math.max(
        0,
        Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000)
      );
      setRemainingSeconds(diff);
    };
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [expiresAt, visible]);

  const isExpired = remainingSeconds <= 0;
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
          {isExpired ? (
            <View style={styles.centerBlock}>
              <Text style={styles.title} maxFontSizeMultiplier={1.2}>
                Match expired
              </Text>
              <Text style={styles.subtitle} maxFontSizeMultiplier={1.2}>
                The timer ran out. Keep browsing for new matches.
              </Text>
            </View>
          ) : (
            <View style={styles.centerBlock}>
              <Text style={styles.title} maxFontSizeMultiplier={1.2}>
                It&apos;s a match!
              </Text>
              <Text style={styles.countdown} maxFontSizeMultiplier={1.2}>
                Expires in {formatCountdown(remainingSeconds)}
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
                <Text style={styles.infoTitle}>You &amp; {peerName}</Text>
                <Text style={styles.infoSub}>
                  Plan an instant date within 30 minutes before this match
                  expires.
                </Text>
              </View>
            </View>
          )}

          <View style={styles.ctaStack}>
            {!isExpired && matchId ? (
              <>
                <PrimaryGradientButton
                  label="Plan the date"
                  onPress={() => onPlanDate(matchId)}
                />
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
  keepBrowsing: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.brandSecondary,
    paddingVertical: 6,
  },
});
