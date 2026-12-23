import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useState } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  FadeInUp,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  LinearGradient as SvgLinearGradient,
  Path,
  RadialGradient,
  Stop,
} from 'react-native-svg';
import { AuthButton } from '../components/AuthButton';
import {
  GmailIcon,
  GoogleIcon,
  PhoneIcon,
  WhatsAppIcon,
} from '../components/AuthProviderIcons';
import { BackgroundDecorations } from '../components/BackgroundDecorations';
import { SparkleIcon } from '../components/SparkleIcon';
import { colors, fonts, layout } from '../theme/tokens';

const CHARACTERS_IMAGE = require('../../assets/images/characters.png');
const CHARACTERS_PEEK_IMAGE = require('../../assets/images/characters_peek.png');
const CHARACTERS_ASPECT_RATIO = 1400 / 958;
const BRAND_LETTERS = ['M', 'e', 'e', 't', 'N', 'o', 'w'] as const;

export interface WelcomeScreenProps {
  nativeLogin?: React.ReactNode;
  onContinueWithWhatsApp?: () => void;
  onContinueWithGoogle?: () => void;
  onContinueWithEmail?: () => void;
  onContinueWithPhone?: () => void;
  onPressTermsAndPrivacy?: () => void;
  onPressBack?: () => void;
  onPressExit?: () => void;
  onPressHelp?: () => void;
}

export function WelcomeScreen({
  nativeLogin,
  onContinueWithWhatsApp,
  onContinueWithGoogle,
  onContinueWithEmail,
  onContinueWithPhone,
  onPressTermsAndPrivacy,
  onPressBack,
  onPressExit,
  onPressHelp,
}: WelcomeScreenProps) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const [selectedProvider, setSelectedProvider] = useState<'google' | 'email' | 'phone' | 'whatsapp' | null>(null);
  const [selectionPrompt, setSelectionPrompt] = useState<string | null>(null);

  const handleSelectProvider = (provider: 'google' | 'email' | 'phone' | 'whatsapp') => {
    setSelectedProvider(provider);
    setSelectionPrompt(null);
  };

  const handleChooseSignIn = () => {
    if (!selectedProvider) {
      setSelectionPrompt('Please choose a sign-in option first.');
      return;
    }
    setSelectionPrompt(null);
    switch (selectedProvider) {
      case 'google':
        onContinueWithGoogle?.();
        break;
      case 'email':
        onContinueWithEmail?.();
        break;
      case 'phone':
        onContinueWithPhone?.();
        break;
      case 'whatsapp':
        onContinueWithWhatsApp?.();
        break;
    }
  };

  const floatY = useSharedValue(0);
  const peekOpacity = useSharedValue(0);

  useEffect(() => {
    if (reducedMotion) {
      floatY.value = 0;
      peekOpacity.value = 0;
      return;
    }

    floatY.value = withRepeat(
      withSequence(
        withTiming(-3.5, { duration: 2200, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: 2200, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      true
    );

    peekOpacity.value = withDelay(
      1200,
      withSequence(
        withTiming(1, { duration: 320, easing: Easing.inOut(Easing.cubic) }),
        withDelay(
          1500,
          withTiming(0, { duration: 320, easing: Easing.inOut(Easing.cubic) })
        )
      )
    );
  }, [floatY, peekOpacity, reducedMotion]);

  const floatingStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: floatY.value }],
  }));

  const peekStyle = useAnimatedStyle(() => ({
    opacity: peekOpacity.value,
  }));

  const isCompactHeight = height < 680;
  const isCompactWidth = width < 370;
  const isWideScreen = width >= 600;
  const usableHeight = Math.max(height - insets.top - insets.bottom, 540);
  const contentMaxWidth = isWideScreen ? 420 : width;

  // Exact horizontal button margin matching reference (83.7% width -> ~8.15% each side)
  const buttonSidePadding = isWideScreen
    ? Math.max(36, Math.round((width - 370) / 2))
    : Math.max(22, Math.round(width * ((1 - layout.buttonWidthRatio) / 2)));

  // Characters span ~87% of phone width (capped on tablets) and ~29% of height
  const maxHeroWidth = Math.min(contentMaxWidth * 0.87, 415);
  const maxHeroHeight = Math.min(usableHeight * (isCompactHeight ? 0.26 : 0.295), 285);

  let heroWidth = maxHeroWidth;
  let heroHeight = heroWidth / CHARACTERS_ASPECT_RATIO;
  if (heroHeight > maxHeroHeight) {
    heroHeight = maxHeroHeight;
    heroWidth = heroHeight * CHARACTERS_ASPECT_RATIO;
  }

  // Exact typography & vertical rhythm across all screen sizes
  const titleFontSize = isWideScreen
    ? 52
    : isCompactHeight || isCompactWidth
      ? 42
      : Math.round(Math.min(width * 0.122, 50));
  const taglineFontSize = isWideScreen ? 18.5 : isCompactHeight ? 15.5 : 17.5;

  const topDecorHeight = Math.max(88, Math.min(Math.round(height * 0.145), 140));
  const bottomCloudHeight = Math.max(
    insets.bottom + (isCompactHeight ? 42 : 54),
    Math.min(Math.round(height * 0.105), 106)
  );

  const topHeaderOffset = isCompactHeight
    ? 18
    : Math.round(usableHeight * 0.095);
  // Guarantee at least 12px clearance above bottomCloudHeight on every device
  const bottomPadding = bottomCloudHeight + (isCompactHeight ? 8 : 12);

  const hillHeight = Math.max(106, heroHeight * 0.46);

  return (
    <LinearGradient
      colors={colors.canvasGradient}
      start={{ x: 0.5, y: 0 }}
      end={{ x: 0.5, y: 1 }}
      style={styles.root}
    >
      <BackgroundDecorations
        topHeight={topDecorHeight}
        bottomHeight={bottomCloudHeight}
      />

      {/* Top-right floating sparkle near curved header line */}
      <View
        pointerEvents="none"
        style={[
          styles.absoluteSparkle,
          {
            top: Math.max(insets.top + 8, Math.round(topDecorHeight * 0.58)),
            right: isWideScreen ? width * 0.14 : Math.round(width * 0.12),
          },
        ]}
      >
        <SparkleIcon size={18} color={colors.sparkleLavender} animated delayMs={400} />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: insets.top + topHeaderOffset,
            paddingBottom: bottomPadding,
          },
        ]}
        bounces={false}
        showsVerticalScrollIndicator={false}
      >
        {/* Brand Title & Tagline */}
        <Animated.View
          entering={reducedMotion ? undefined : FadeInDown.duration(420).easing(Easing.out(Easing.cubic))}
          style={[styles.header, { paddingHorizontal: buttonSidePadding }]}
        >
          {/* Navigation: Back / Exit / Help */}
          <View style={styles.navRow}>
            <Pressable
              onPress={onPressBack}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel="Back"
              style={styles.navButton}
            >
              <Svg width={24} height={24} viewBox="0 0 24 24" fill="none">
                <Path
                  d="M19 12H5M12 19l-7-7 7-7"
                  stroke={colors.brandPrimary}
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </Svg>
            </Pressable>
            <View style={styles.navSpacer} />
            <Pressable
              onPress={onPressExit}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel="Exit"
              style={styles.navButton}
            >
              <Svg width={24} height={24} viewBox="0 0 24 24" fill="none">
                <Path
                  d="M18 6L6 18M6 6l12 12"
                  stroke={colors.textSecondary}
                  strokeWidth={2}
                  strokeLinecap="round"
                />
              </Svg>
            </Pressable>
            <View style={styles.navSpacer} />
            <Pressable
              onPress={onPressHelp}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel="Help"
              style={styles.navButton}
            >
              <Svg width={24} height={24} viewBox="0 0 24 24" fill="none">
                <Circle cx="12" cy="12" r="10" stroke={colors.brandPrimary} strokeWidth={2} />
                <Path
                  d="M12 16v-4M12 8h.01"
                  stroke={colors.brandPrimary}
                  strokeWidth={2}
                  strokeLinecap="round"
                />
              </Svg>
            </Pressable>
          </View>
          <View style={styles.titleRow}>
            <Text
              style={[
                styles.brandTitle,
                {
                  fontSize: titleFontSize,
                  lineHeight: Math.round(titleFontSize * 1.06),
                },
              ]}
              maxFontSizeMultiplier={1.2}
            >
              {BRAND_LETTERS.map((letter, idx) => (
                <Text key={idx} style={{ color: colors.brandStops[idx] }}>
                  {letter}
                </Text>
              ))}
            </Text>
            <View style={styles.titleSparkle}>
              <SparkleIcon
                size={34}
                color={colors.sparkleDeep}
                animated
                delayMs={150}
              />
            </View>
          </View>

          <Animated.Text
            entering={reducedMotion ? undefined : FadeInDown.delay(140).duration(460)}
            style={[
              styles.tagline,
              {
                fontSize: taglineFontSize,
                lineHeight: Math.round(taglineFontSize * 1.3),
              },
            ]}
            maxFontSizeMultiplier={1.25}
          >
            Meet. Match. Maybe more.
          </Animated.Text>
        </Animated.View>

        {/* Lower Group: Characters + Buttons + Legal anchored cleanly above bottom clouds */}
        <View style={styles.lowerGroup}>
          {/* Character Illustration + Sculpted Purple Hill + Handwritten Note */}
          <View
            style={[
              styles.heroSection,
              {
                marginTop: isCompactHeight ? 14 : 20,
                marginBottom: isCompactHeight ? 10 : 14,
              },
            ]}
          >
            {/* Clean sculpted purple hill (no rectangular bottom overlay) */}
            <View
              pointerEvents="none"
              style={[
                styles.groundHillContainer,
                {
                  width,
                  height: hillHeight,
                  bottom: -hillHeight * 0.28,
                },
              ]}
            >
              <Svg
                width={width}
                height={hillHeight}
                viewBox="0 0 390 100"
                preserveAspectRatio="none"
              >
                <Defs>
                  <SvgLinearGradient id="backHillGrad" x1="0" y1="0" x2="1" y2="0.4">
                    <Stop offset="0%" stopColor={colors.hillStart} stopOpacity="0.95" />
                    <Stop offset="55%" stopColor={colors.hillMid} stopOpacity="0.94" />
                    <Stop offset="100%" stopColor={colors.hillEnd} stopOpacity="0.9" />
                  </SvgLinearGradient>
                  <RadialGradient id="seatShadow" cx="50%" cy="50%" r="46%">
                    <Stop offset="0%" stopColor={colors.hillShadowDark} stopOpacity="0.32" />
                    <Stop offset="65%" stopColor={colors.hillShadowMid} stopOpacity="0.14" />
                    <Stop offset="100%" stopColor={colors.hillShadowLight} stopOpacity="0" />
                  </RadialGradient>
                </Defs>

                {/* Soft ground aura beneath feet */}
                <Ellipse cx="195" cy="64" rx="160" ry="22" fill="url(#seatShadow)" />

                {/* Sculpted purple hill matching reference left curve, middle seat, and right tip */}
                <Path
                  d="M-6 18 Q92 38 195 30 Q296 22 384 62 Q388 67 372 70 Q302 72 228 58 Q144 46 66 64 Q24 74 -6 100 Z"
                  fill="url(#backHillGrad)"
                />
              </Svg>
            </View>

          {/* Sparkles & Handwritten Note positioned in hero band */}
          <View style={[styles.heroInner, { width: Math.min(width, 520) }]}>
            {/* Left lavender sparkle */}
            <View
              pointerEvents="none"
              style={[
                styles.absoluteSparkle,
                {
                  left: Math.max(16, width * 0.065),
                  top: -heroHeight * 0.18,
                },
              ]}
            >
              <SparkleIcon size={22} color={colors.sparkleLavender} animated delayMs={300} />
            </View>

            {/* Upper-right lavender sparkle above "good vibes only" */}
            <View
              pointerEvents="none"
              style={[
                styles.absoluteSparkle,
                {
                  right: Math.max(18, width * 0.068),
                  top: -heroHeight * 0.27,
                },
              ]}
            >
              <SparkleIcon size={20} color={colors.sparkleLavender} animated delayMs={600} />
            </View>

            {/* Handwritten Note anchored to upper-right open space */}
            <Animated.View
              entering={reducedMotion ? undefined : FadeIn.delay(220).duration(420)}
              pointerEvents="none"
              style={[
                styles.noteContainer,
                {
                  top: -heroHeight * 0.16,
                  right: Math.max(18, width * 0.06),
                },
              ]}
            >
              <Text
                style={[
                  styles.handwrittenNote,
                  {
                    fontSize: isCompactHeight ? 24 : 28,
                    lineHeight: isCompactHeight ? 25 : 28,
                  },
                ]}
                maxFontSizeMultiplier={1.15}
              >
                {'good\n vibes\n only ♡'}
              </Text>
            </Animated.View>

            {/* Faint sparkle beside heart */}
            <View
              pointerEvents="none"
              style={[
                styles.absoluteSparkle,
                {
                  right: Math.max(16, width * 0.05),
                  top: heroHeight * 0.20,
                },
              ]}
            >
              <SparkleIcon
                size={16}
                color={colors.sparkleLavender}
                opacity={0.65}
                animated
                delayMs={900}
              />
            </View>

            {/* Bottom-right sparkle above hill edge */}
            <View
              pointerEvents="none"
              style={[
                styles.absoluteSparkle,
                {
                  right: Math.max(10, width * 0.035),
                  bottom: heroHeight * 0.14,
                },
              ]}
            >
              <SparkleIcon
                size={21}
                color={colors.sparkleLavender}
                animated
                delayMs={1100}
              />
            </View>

            {/* Winged Chibi Characters */}
            <Animated.View
              entering={reducedMotion ? undefined : FadeIn.delay(140).duration(480).easing(Easing.out(Easing.cubic))}
              style={[styles.characterWrapper, floatingStyle]}
            >
              <View style={{ width: heroWidth, height: heroHeight }}>
                <Image
                  source={CHARACTERS_IMAGE}
                  style={{ width: heroWidth, height: heroHeight }}
                  resizeMode="contain"
                  accessibilityLabel="Two winged chibi characters sitting together"
                  accessibilityIgnoresInvertColors
                />
                <Animated.Image
                  source={CHARACTERS_PEEK_IMAGE}
                  style={[
                    {
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      width: heroWidth,
                      height: heroHeight,
                    },
                    peekStyle,
                  ]}
                  resizeMode="contain"
                  accessibilityIgnoresInvertColors
                />
              </View>
            </Animated.View>
          </View>
        </View>

        {/* Sign-In Buttons & Legal Footer */}
        <View
          style={[
            styles.actionsSection,
            { paddingHorizontal: buttonSidePadding },
          ]}
        >
          <View style={styles.buttonsStack}>
            <Animated.View entering={reducedMotion ? undefined : FadeInUp.delay(220).duration(360).easing(Easing.out(Easing.cubic))}>
              <AuthButton
                label="Continue with WhatsApp"
                icon={<WhatsAppIcon size={28} />}
                variant={selectedProvider === 'whatsapp' ? 'outlined' : 'elevated'}
                onPress={() => handleSelectProvider('whatsapp')}
                shimmerDelayMs={900}
              />
            </Animated.View>
            <Animated.View entering={reducedMotion ? undefined : FadeInUp.delay(290).duration(360).easing(Easing.out(Easing.cubic))}>
              <AuthButton
                label="Continue with Google"
                icon={<GoogleIcon size={25} />}
                variant={selectedProvider === 'google' ? 'outlined' : 'elevated'}
                onPress={() => handleSelectProvider('google')}
                shimmerDelayMs={1150}
              />
            </Animated.View>
            <Animated.View entering={reducedMotion ? undefined : FadeInUp.delay(360).duration(360).easing(Easing.out(Easing.cubic))}>
              <AuthButton
                label="Continue with Phone"
                icon={<PhoneIcon size={28} />}
                variant={selectedProvider === 'phone' ? 'outlined' : 'elevated'}
                onPress={() => handleSelectProvider('phone')}
                shimmerDelayMs={1275}
              />
            </Animated.View>
            <Animated.View entering={reducedMotion ? undefined : FadeInUp.delay(430).duration(360).easing(Easing.out(Easing.cubic))}>
              <AuthButton
                label="Continue with Email"
                icon={<GmailIcon size={29} />}
                variant={selectedProvider === 'email' ? 'outlined' : 'elevated'}
                onPress={() => handleSelectProvider('email')}
                shimmerDelayMs={1550}
              />
            </Animated.View>
            {nativeLogin}
            {selectionPrompt ? (
              <Text style={styles.selectionPromptText} accessibilityRole="alert">
                {selectionPrompt}
              </Text>
            ) : null}
            <Pressable
              onPress={handleChooseSignIn}
              accessibilityRole="button"
              accessibilityLabel="Choose sign-in"
              style={({ pressed }) => [
                styles.chooseSignInButton,
                pressed && styles.chooseSignInButtonPressed,
              ]}
            >
              <Text style={styles.chooseSignInText}>Choose sign-in</Text>
            </Pressable>
          </View>

          <Animated.View
            entering={reducedMotion ? undefined : FadeIn.delay(580).duration(400)}
            style={styles.legalRow}
          >
            <Text
              style={styles.legalText}
              numberOfLines={1}
              maxFontSizeMultiplier={1.15}
            >
              {'By continuing, you agree to our '}
            </Text>
            <Text
              onPress={onPressTermsAndPrivacy}
              accessibilityRole="link"
              style={[styles.legalText, styles.legalLink]}
              numberOfLines={1}
              maxFontSizeMultiplier={1.15}
            >
              Terms & Privacy Policy
            </Text>
          </Animated.View>
        </View>
        </View>
      </ScrollView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  absoluteSparkle: {
    position: 'absolute',
    zIndex: 3,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'space-between',
  },
  lowerGroup: {
    width: '100%',
  },
  header: {
    alignItems: 'center',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  brandTitle: {
    fontFamily: fonts.extraBold,
    color: colors.brandPrimary,
    letterSpacing: -1.1,
    textAlign: 'center',
  },
  titleSparkle: {
    marginLeft: -3,
    marginTop: -15,
  },
  tagline: {
    marginTop: 3,
    fontFamily: fonts.medium,
    color: colors.textTaglineWelcome,
    textAlign: 'center',
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  navSpacer: {
    flex: 1,
  },
  navButton: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroSection: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  heroInner: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  groundHillContainer: {
    position: 'absolute',
    left: 0,
    zIndex: 1,
  },
  noteContainer: {
    position: 'absolute',
    zIndex: 4,
    transform: [{ rotate: '-10deg' }],
  },
  handwrittenNote: {
    fontFamily: fonts.handwriting,
    color: colors.textHandwrittenNote,
    textAlign: 'left',
  },
  characterWrapper: {
    zIndex: 2,
  },
  actionsSection: {
    width: '100%',
    alignItems: 'center',
    zIndex: 5,
  },
  buttonsStack: {
    width: '100%',
    gap: 12,
  },
  selectionPromptText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.errorAuth,
    textAlign: 'center',
    marginTop: 2,
  },
  chooseSignInButton: {
    marginTop: 4,
    height: layout.buttonHeight,
    borderRadius: layout.pillRadius,
    backgroundColor: colors.brandPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chooseSignInButtonPressed: {
    opacity: 0.88,
  },
  chooseSignInText: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.white,
  },
  legalRow: {
    marginTop: 18,
    flexDirection: 'row',
    flexWrap: 'nowrap',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  legalText: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 17,
    color: colors.textBrandMedium,
    textAlign: 'center',
  },
  legalLink: {
    textDecorationLine: 'underline',
    fontFamily: fonts.regular,
  },
});
