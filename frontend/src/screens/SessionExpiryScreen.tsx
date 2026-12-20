import { LinearGradient } from 'expo-linear-gradient';
import React, { useCallback, useEffect, useState } from 'react';
import {
  Animated,
  Easing,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReducedMotion } from 'react-native-reanimated';
import { colors } from '../theme/tokens';
import { MediaPromptsBackground } from '../components/MediaPromptsBackground';
import { PrimaryGradientButton } from '../components/PrimaryGradientButton';
import { ShieldIcon } from '../components/aboutMe/AboutMeIcons';
import { SparkleIcon } from '../components/SparkleIcon';
import { Svg, Defs, LinearGradient as SvgLinearGradient, Stop, Circle } from 'react-native-svg';

interface SessionExpiryScreenProps {
  onSignInAgain: () => void;
  draftData?: Record<string, unknown>;
}

export function SessionExpiryScreen({
  onSignInAgain,
  draftData,
}: SessionExpiryScreenProps) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [translateY] = useState(() => new Animated.Value(0));

  const isWideScreen = width >= 600;
  const horizontalPadding = isWideScreen
    ? Math.max(36, Math.round((width - 420) / 2))
    : 22;

  // Animate in on mount
  useEffect(() => {
    Animated.timing(translateY, {
      toValue: 1,
      duration: 350,
      easing: reducedMotion ? undefined : Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [translateY, reducedMotion]);

  const handleSignInAgain = useCallback(async () => {
    setIsSigningIn(true);
    try {
      await onSignInAgain();
    } finally {
      setIsSigningIn(false);
    }
  }, [onSignInAgain]);

  const hasDrafts = Boolean(draftData && Object.keys(draftData).length > 0);
  const draftKeys = hasDrafts && draftData ? Object.keys(draftData) : [];

  return (
    <LinearGradient
      colors={colors.canvasGradient}
      start={{ x: 0.5, y: 0 }}
      end={{ x: 0.5, y: 1 }}
      style={styles.root}
    >
      <MediaPromptsBackground topSparkleOffset={insets.top + 56} />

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
        <View style={styles.titleCenterWrapper}>
          <Text style={styles.title}>Session Expired</Text>
        </View>
        <View style={styles.backPlaceholder} />
      </View>

      <Animated.View
        style={{
          flex: 1,
          opacity: translateY,
          transform: [
            {
              translateY: translateY.interpolate({
                inputRange: [0, 1],
                outputRange: [30, 0],
              }),
            },
          ],
        }}
      >
        <View style={styles.contentContainer}>
          <View style={styles.iconWrapper}>
            <Svg width={80} height={80} viewBox="0 0 80 80">
              <Defs>
                <SvgLinearGradient id="shieldGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                  <Stop offset="0%" stopColor={colors.brandSecondary} stopOpacity="0.9" />
                  <Stop offset="100%" stopColor={colors.brandPrimary} stopOpacity="0.7" />
                </SvgLinearGradient>
              </Defs>
              <Circle cx="40" cy="40" r="36" fill="url(#shieldGradient)" stroke={colors.sparkleLavender} strokeWidth="2" />
            </Svg>
            <ShieldIcon size={36} color={colors.white} />
          </View>

          <Text style={styles.mainTitle}>Your session has expired</Text>
          <Text style={styles.subtitle}>
            For your security, we&apos;ve signed you out. Your progress has been saved.
          </Text>

          {hasDrafts && (
            <View style={styles.draftsCard}>
              <View style={styles.draftsHeader}>
                <SparkleIcon size={18} color={colors.brandSecondary} />
                <Text style={styles.draftsTitle}>Safe drafts preserved</Text>
              </View>
              <Text style={styles.draftsDescription}>
                We&apos;ve saved your progress on {draftKeys.length} form{draftKeys.length > 1 ? 's' : ''}.
              </Text>
              <View style={styles.draftChips}>
                {draftKeys.map((key) => (
                  <View key={key} style={styles.draftChip}>
                    <Text style={styles.draftChipText}>
                      {formatDraftName(key)}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          )}

          <View style={styles.ctaContainer}>
            <PrimaryGradientButton
              label={isSigningIn ? 'Signing in...' : 'Sign in'}
              onPress={handleSignInAgain}
              isDisabledStyle={isSigningIn}
              disabled={isSigningIn}
            />
          </View>

          <View style={styles.infoContainer}>
            <View style={styles.infoRow}>
              <View style={styles.infoIconWrapper}>
                <SparkleIcon size={16} color={colors.textSecondary} opacity={0.7} />
              </View>
              <Text style={styles.infoText}>
                Your data is secure and will be restored after signing in.
              </Text>
            </View>
          </View>
        </View>
      </Animated.View>
    </LinearGradient>
  );
}

// Helper to format draft names nicely
function formatDraftName(key: string): string {
  const nameMap: Record<string, string> = {
    dateVibes: 'Date Vibes',
    letsChat: "Let's Chat",
    aboutMe: 'About Me',
    profileSetup: 'Profile Setup',
    mediaPrompts: 'Media & Prompts',
  };
  return nameMap[key] || key.charAt(0).toUpperCase() + key.slice(1);
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 10,
    zIndex: 10,
  },
  backPlaceholder: {
    width: 36,
  },
  titleCenterWrapper: {
    flex: 1,
    alignItems: 'center',
  },
  contentContainer: {
    flex: 1,
    paddingHorizontal: 24,
    paddingBottom: 40,
    justifyContent: 'center',
  },
  iconWrapper: {
    alignItems: 'center',
    marginBottom: 28,
  },
  mainTitle: {
    fontFamily: 'Nunito_700Bold',
    fontSize: 24,
    lineHeight: 32,
    color: colors.brandPrimary,
    textAlign: 'center',
    marginBottom: 12,
  },
  subtitle: {
    fontFamily: 'Nunito_400Regular',
    fontSize: 15,
    lineHeight: 22,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: 28,
    paddingHorizontal: 8,
  },
  draftsCard: {
    backgroundColor: colors.surfaceWhiteTranslucent,
    borderWidth: 1,
    borderColor: colors.borderInput,
    borderRadius: 20,
    padding: 20,
    marginBottom: 28,
  },
  draftsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  draftsTitle: {
    fontFamily: 'Nunito_700Bold',
    fontSize: 16,
    color: colors.brandPrimary,
  },
  draftsDescription: {
    fontFamily: 'Nunito_400Regular',
    fontSize: 13.5,
    lineHeight: 20,
    color: colors.textSecondary,
    marginBottom: 14,
  },
  draftChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  draftChip: {
    backgroundColor: colors.surfaceInfoBox,
    borderWidth: 1,
    borderColor: colors.borderInfoBox,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  draftChipText: {
    fontFamily: 'Nunito_600SemiBold',
    fontSize: 12,
    color: colors.textBrandDeep,
  },
  ctaContainer: {
    width: '100%',
    marginBottom: 24,
  },
  infoContainer: {
    paddingHorizontal: 8,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  infoIconWrapper: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.surfaceSoftLavender,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoText: {
    fontFamily: 'Nunito_400Regular',
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
    flex: 1,
  },
  title: {
    fontFamily: 'Nunito_700Bold',
    fontSize: 18,
    color: colors.brandPrimary,
  },
});