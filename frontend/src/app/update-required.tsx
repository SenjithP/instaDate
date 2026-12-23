import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
  BackHandler,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MediaPromptsBackground } from '../components/MediaPromptsBackground';
import { PrimaryGradientButton } from '../components/PrimaryGradientButton';
import { useAccessibility } from '../providers/AccessibilityProvider';
import { appVersionApi, isValidStoreUrl } from '../services/appVersionApi';
import { colors, fonts, getAccessibleColors, scaleFont } from '../theme/tokens';

export default function UpdateRequiredRoute() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const params = useLocalSearchParams<{ minVersion?: string; storeUrl?: string }>();
  const { textScale, highContrast } = useAccessibility();
  const a11y = getAccessibleColors(highContrast);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [rechecking, setRechecking] = useState(false);
  const minVersion = params.minVersion || 'latest';
  const defaultStoreUrl =
    Platform.OS === 'ios'
      ? 'https://apps.apple.com/app/meetnow'
      : Platform.OS === 'android'
        ? 'https://play.google.com/store/apps/details?id=com.instaDate.app'
        : 'https://meetnow.app';
  const storeUrl = params.storeUrl || defaultStoreUrl;

  // Block hardware back button so mandatory updates cannot be bypassed
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => sub.remove();
  }, []);

  const isWide = width >= 600;
  const horizontalPadding = isWide
    ? Math.max(36, Math.round((width - 420) / 2))
    : 20;

  const handleOpenStore = async () => {
    setErrorMsg(null);
    if (!isValidStoreUrl(storeUrl)) {
      setErrorMsg('Invalid update store destination. Please update MeetNow from your app store.');
      return;
    }
    try {
      const supported = await Linking.canOpenURL(storeUrl);
      if (!supported) {
        setErrorMsg('Unable to open the app store link automatically. Please update from your device store.');
        return;
      }
      await Linking.openURL(storeUrl);
    } catch {
      setErrorMsg('Unable to open the app store link. Please update MeetNow from your app store.');
    }
  };

  const handleRecheck = async () => {
    if (rechecking) return;
    setErrorMsg(null);
    setRechecking(true);
    try {
      const res = await appVersionApi.checkMinimumVersion();
      if (!res) {
        setErrorMsg('Unable to verify app version right now. Check your connection and try again.');
        return;
      }
      if (res.updateRequired) {
        setErrorMsg(`Version ${res.minSupportedVersion} or newer is required before continuing.`);
        return;
      }
      router.replace('/' as never);
    } finally {
      setRechecking(false);
    }
  };

  return (
    <LinearGradient colors={colors.canvasGradient} style={styles.root}>
      <MediaPromptsBackground topSparkleOffset={insets.top + 24} />
      <View
        style={[
          styles.container,
          {
            paddingTop: insets.top + 32,
            paddingBottom: Math.max(insets.bottom, 24) + 24,
            paddingHorizontal: horizontalPadding,
          },
        ]}
      >
        <View
          style={[
            styles.card,
            { backgroundColor: a11y.cardBackground, borderColor: a11y.cardBorder },
          ]}
          testID="update-required-card"
        >
          <Text
            style={[styles.title, { fontSize: scaleFont(22, textScale), color: a11y.textPrimary }]}
            testID="update-required-title"
          >
            Update Required
          </Text>
          <Text
            style={[styles.body, { fontSize: scaleFont(14, textScale), color: a11y.textSecondary }]}
          >
            Please update MeetNow to version {minVersion} or newer to continue using discovery, messaging, and safety features.
          </Text>

          {errorMsg ? (
            <Text style={[styles.errorText, { fontSize: scaleFont(13, textScale) }]} testID="update-required-error">
              {errorMsg}
            </Text>
          ) : null}

          <PrimaryGradientButton
            label="Update Now"
            onPress={() => void handleOpenStore()}
            testID="update-required-store-btn"
          />

          <Pressable
            onPress={() => void handleRecheck()}
            disabled={rechecking}
            style={[styles.recheckBtn, { borderColor: a11y.cardBorder }]}
            testID="update-required-recheck-btn"
          >
            <Text style={[styles.recheckText, { fontSize: scaleFont(13, textScale), color: a11y.textPrimary }]}>
              {rechecking ? 'Checking...' : 'Check Again'}
            </Text>
          </Pressable>
        </View>
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  container: { flex: 1, justifyContent: 'center' },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 22,
    gap: 14,
  },
  title: { fontFamily: fonts.extraBold },
  body: { fontFamily: fonts.medium, lineHeight: 20 },
  errorText: { fontFamily: fonts.semiBold, color: '#991B1B' },
  recheckBtn: {
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: 'center',
  },
  recheckText: { fontFamily: fonts.bold },
});
