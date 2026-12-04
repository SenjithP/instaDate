import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  FadeInUp,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { BackgroundDecorations } from '../components/BackgroundDecorations';
import { SparkleIcon } from '../components/SparkleIcon';
import { API_BASE_URL } from '../config/api';
import { useAuth } from '../context/AuthContext';
import { colors, fonts, layout } from '../theme/tokens';

function SpringActionButton({
  onPress,
  disabled,
  variant,
  children,
}: {
  onPress: () => void;
  disabled?: boolean;
  variant: 'primary' | 'secondary';
  children: React.ReactNode;
}) {
  const reducedMotion = useReducedMotion();
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <Animated.View style={animatedStyle}>
      <Pressable
        style={[
          variant === 'primary' ? styles.logoutButton : styles.secondaryButton,
          disabled && styles.buttonDisabled,
        ]}
        onPress={onPress}
        onPressIn={() => {
          if (!reducedMotion) {
            scale.set(withSpring(0.97, { damping: 18, stiffness: 320 }));
          }
        }}
        onPressOut={() => {
          if (!reducedMotion) {
            scale.set(withSpring(1, { damping: 15, stiffness: 260 }));
          }
        }}
        disabled={disabled}
      >
        {children}
      </Pressable>
    </Animated.View>
  );
}

export function HomeScreen() {
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const { user, logout, refreshProfile } = useAuth();
  const [busy, setBusy] = useState(false);

  const pulseScale = useSharedValue(1);

  useEffect(() => {
    if (reducedMotion) return;
    pulseScale.value = withRepeat(
      withSequence(
        withTiming(1.08, { duration: 1600, easing: Easing.inOut(Easing.sin) }),
        withTiming(1, { duration: 1600, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      true
    );
  }, [pulseScale, reducedMotion]);

  const pulseStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulseScale.value }],
  }));

  const handleLogout = async () => {
    setBusy(true);
    try {
      await logout();
    } finally {
      setBusy(false);
    }
  };

  return (
    <LinearGradient
      colors={colors.canvasGradient}
      style={styles.root}
    >
      <BackgroundDecorations
        topHeight={Math.max(88, insets.top + 56)}
        bottomHeight={Math.max(insets.bottom + 48, 72)}
      />

      <ScrollView
        contentContainerStyle={[
          styles.container,
          {
            paddingTop: insets.top + 28,
            paddingBottom: Math.max(insets.bottom, 20) + 28,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <Animated.View
          entering={reducedMotion ? undefined : FadeInDown.duration(380).easing(Easing.out(Easing.cubic))}
          style={styles.card}
        >
          <View style={styles.badgeHeader}>
            <Animated.View
              entering={reducedMotion ? undefined : FadeIn.delay(100).duration(340)}
              style={styles.badgeWrapper}
            >
              <Animated.View style={[styles.badgeHalo, pulseStyle]} />
              <LinearGradient
                colors={['#7E36E8', '#5E1CA8']}
                style={styles.badgeCircle}
              >
                <Svg width={24} height={24} viewBox="0 0 24 24" fill="none">
                  <Path
                    d="M5 12.5L9.5 17L19 7.5"
                    stroke="#FFFFFF"
                    strokeWidth={2.6}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </Svg>
              </LinearGradient>
            </Animated.View>
            <View style={styles.badgeSparkle}>
              <SparkleIcon size={18} color={colors.sparkleDeep} animated delayMs={200} />
            </View>
          </View>

          <Text style={styles.heading}>Welcome to MeetNow</Text>
          <Text style={styles.subheading}>You are signed in and connected to the backend.</Text>

          <View style={styles.infoBlock}>
            <Animated.View entering={reducedMotion ? undefined : FadeInUp.delay(140).duration(360)}>
              <Text style={styles.label}>User ID</Text>
              <Text style={styles.value}>{user?.id}</Text>
            </Animated.View>

            {user?.displayName && (
              <Animated.View entering={reducedMotion ? undefined : FadeInUp.delay(200).duration(360)}>
                <Text style={styles.label}>Display Name</Text>
                <Text style={styles.value}>{user.displayName}</Text>
              </Animated.View>
            )}

            {user?.email && (
              <Animated.View entering={reducedMotion ? undefined : FadeInUp.delay(260).duration(360)}>
                <Text style={styles.label}>Email</Text>
                <Text style={styles.value}>{user.email}</Text>
              </Animated.View>
            )}

            {user?.phoneE164 && (
              <Animated.View entering={reducedMotion ? undefined : FadeInUp.delay(320).duration(360)}>
                <Text style={styles.label}>WhatsApp / Phone</Text>
                <Text style={styles.value}>{user.phoneE164}</Text>
              </Animated.View>
            )}

            <Animated.View entering={reducedMotion ? undefined : FadeInUp.delay(360).duration(360)}>
              <Text style={styles.label}>Linked Providers</Text>
              <View style={styles.providerRow}>
                {user?.providers.map((provider) => (
                  <View key={provider} style={styles.providerPill}>
                    <Text style={styles.providerPillText}>{provider}</Text>
                  </View>
                ))}
              </View>
            </Animated.View>

            <Animated.View entering={reducedMotion ? undefined : FadeInUp.delay(410).duration(360)}>
              <Text style={styles.label}>Backend API</Text>
              <Text style={styles.value} numberOfLines={1} ellipsizeMode="middle">
                {API_BASE_URL}
              </Text>
            </Animated.View>
          </View>

          <Animated.View entering={reducedMotion ? undefined : FadeInUp.delay(460).duration(380)}>
            <SpringActionButton
              variant="secondary"
              onPress={() => void refreshProfile()}
              disabled={busy}
            >
              <Text style={styles.secondaryButtonText}>Refresh Profile (/auth/me)</Text>
            </SpringActionButton>

            <SpringActionButton
              variant="primary"
              onPress={() => void handleLogout()}
              disabled={busy}
            >
              {busy ? (
                <ActivityIndicator color={colors.white} />
              ) : (
                <Text style={styles.logoutText}>Sign Out</Text>
              )}
            </SpringActionButton>
          </Animated.View>
        </Animated.View>
      </ScrollView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  container: {
    flexGrow: 1,
    paddingHorizontal: 24,
    justifyContent: 'center',
  },
  card: {
    backgroundColor: 'rgba(255, 255, 255, 0.96)',
    borderRadius: 28,
    padding: 24,
    borderWidth: 1,
    borderColor: '#EAD5FC',
  },
  badgeHeader: {
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  badgeWrapper: {
    width: 66,
    height: 66,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeHalo: {
    position: 'absolute',
    width: 66,
    height: 66,
    borderRadius: 33,
    backgroundColor: 'rgba(126, 54, 232, 0.14)',
  },
  badgeCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeSparkle: {
    position: 'absolute',
    right: '30%',
    top: 0,
  },
  heading: {
    fontFamily: fonts.extraBold,
    fontSize: 26,
    color: colors.brandPrimary,
    textAlign: 'center',
    marginBottom: 6,
  },
  subheading: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.textPrimary,
    textAlign: 'center',
    marginBottom: 20,
  },
  infoBlock: {
    gap: 4,
    marginBottom: 22,
  },
  label: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    color: '#8E60C6',
    marginTop: 8,
  },
  value: {
    fontFamily: fonts.medium,
    fontSize: 14.5,
    color: colors.brandPrimary,
  },
  providerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
  },
  providerPill: {
    backgroundColor: '#F3E8FF',
    borderWidth: 1,
    borderColor: '#D9BFFF',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  providerPillText: {
    fontFamily: fonts.semiBold,
    fontSize: 12.5,
    color: '#5E1CA8',
    textTransform: 'capitalize',
  },
  secondaryButton: {
    height: 46,
    borderRadius: layout.pillRadius,
    borderWidth: 1.25,
    borderColor: colors.whatsappBorder,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  secondaryButtonText: {
    fontFamily: fonts.semiBold,
    fontSize: 14.5,
    color: colors.textPrimary,
  },
  logoutButton: {
    height: 48,
    borderRadius: layout.pillRadius,
    backgroundColor: '#7D09C7',
    justifyContent: 'center',
    alignItems: 'center',
  },
  logoutText: {
    fontFamily: fonts.semiBold,
    fontSize: 15.5,
    color: colors.white,
  },
  buttonDisabled: {
    opacity: 0.65,
  },
});
