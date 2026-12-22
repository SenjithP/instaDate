import { LinearGradient } from 'expo-linear-gradient';
import { requireOptionalNativeModule } from 'expo-modules-core';
import React, { useCallback, useEffect, useState } from 'react';
import {
  Linking,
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
import { PrimaryGradientButton } from '../components/PrimaryGradientButton';
import { PurpleToggleSwitch } from '../components/PurpleToggleSwitch';
import { BackArrowIcon } from '../components/aboutMe/AboutMeIcons';
import type { UserPermissions } from '../services/authApi';
import { colors, fonts } from '../theme/tokens';

interface PermissionsScreenProps {
  onBack: () => void;
  onComplete: (payload: {
    permissions: UserPermissions;
    coordinates?: { latitude: number; longitude: number };
    pushToken?: string;
  }) => Promise<void>;
}

type PermissionKey = keyof UserPermissions;

interface PermissionOutcome {
  granted: boolean;
  canAskAgain: boolean;
  moduleAvailable?: boolean;
}

function getLocationModule() {
  if (Platform.OS === 'web' || !requireOptionalNativeModule('ExpoLocation')) {
    return null;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-location') as typeof import('expo-location');
  } catch {
    return null;
  }
}

function getNotificationsModule() {
  if (Platform.OS === 'web') {
    return null;
  }
  if (
    !requireOptionalNativeModule('ExpoPushTokenManager') &&
    !requireOptionalNativeModule('ExpoNotificationPresenter') &&
    !requireOptionalNativeModule('ExpoNotifications')
  ) {
    return null;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-notifications') as typeof import('expo-notifications');
  } catch {
    return null;
  }
}

async function checkInitialCameraPermission(): Promise<boolean> {
  if (Platform.OS === 'web') {
    try {
      if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
        const status = await navigator.permissions.query({
          name: 'camera' as PermissionName,
        });
        return status.state === 'granted';
      }
    } catch {
      return false;
    }
    return false;
  }

  try {
    if (requireOptionalNativeModule('ExpoCamera')) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const expoCam = require('expo-camera') as {
        Camera?: {
          getCameraPermissionsAsync?: () => Promise<{ granted: boolean }>;
        };
      };
      const res = await expoCam.Camera?.getCameraPermissionsAsync?.();
      if (res) return Boolean(res.granted);
    }
    if (requireOptionalNativeModule('ExponentImagePicker')) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const picker = require('expo-image-picker') as typeof import('expo-image-picker');
      const res = await picker.getCameraPermissionsAsync();
      return Boolean(res.granted);
    }
  } catch {
    return false;
  }
  return false;
}

async function requestOsPermission(
  key: PermissionKey
): Promise<PermissionOutcome> {
  if (key === 'location') {
    if (Platform.OS === 'web') {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        return { granted: false, canAskAgain: false };
      }
      return new Promise((resolve) => {
        navigator.geolocation.getCurrentPosition(
          () => resolve({ granted: true, canAskAgain: true }),
          (err) =>
            resolve({
              granted: false,
              canAskAgain: err.code !== err.PERMISSION_DENIED,
            }),
          { timeout: 5000 }
        );
      });
    }

    const Location = getLocationModule();
    if (!Location) {
      return { granted: true, canAskAgain: true, moduleAvailable: false };
    }
    try {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const res = await Promise.race([
        Location.requestForegroundPermissionsAsync(),
        new Promise<null>((resolve) => {
          timer = setTimeout(() => resolve(null), 8_000);
        }),
      ]).finally(() => {
        if (timer !== undefined) clearTimeout(timer);
      });
      if (!res) {
        return { granted: false, canAskAgain: true, moduleAvailable: true };
      }
      return {
        granted: res.granted,
        canAskAgain: res.canAskAgain,
        moduleAvailable: true,
      };
    } catch {
      return { granted: false, canAskAgain: true, moduleAvailable: true };
    }
  }

  if (key === 'notifications') {
    if (Platform.OS === 'web') {
      if (typeof Notification === 'undefined') {
        return { granted: false, canAskAgain: false };
      }
      const perm = await Notification.requestPermission();
      return {
        granted: perm === 'granted',
        canAskAgain: perm !== 'denied',
      };
    }

    const Notifications = getNotificationsModule();
    if (!Notifications) {
      return { granted: true, canAskAgain: true, moduleAvailable: false };
    }
    try {
      const res = await Notifications.requestPermissionsAsync();
      return {
        granted: res.granted,
        canAskAgain: res.canAskAgain,
        moduleAvailable: true,
      };
    } catch {
      return { granted: false, canAskAgain: true, moduleAvailable: true };
    }
  }

  // Camera
  if (Platform.OS === 'web') {
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        return { granted: false, canAskAgain: false };
      }
      const stream = await navigator.mediaDevices.getUserMedia({ video: true });
      stream.getTracks().forEach((t) => t.stop());
      return { granted: true, canAskAgain: true };
    } catch {
      return { granted: false, canAskAgain: false };
    }
  }

  try {
    if (requireOptionalNativeModule('ExpoCamera')) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const expoCam = require('expo-camera') as {
        Camera?: {
          requestCameraPermissionsAsync?: () => Promise<{
            granted: boolean;
            canAskAgain?: boolean;
          }>;
        };
      };
      const res = await expoCam.Camera?.requestCameraPermissionsAsync?.();
      if (res) {
        return {
          granted: Boolean(res.granted),
          canAskAgain: res.canAskAgain ?? true,
        };
      }
    }
    if (requireOptionalNativeModule('ExponentImagePicker')) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const picker = require('expo-image-picker') as typeof import('expo-image-picker');
      const res = await picker.requestCameraPermissionsAsync();
      return { granted: res.granted, canAskAgain: res.canAskAgain };
    }
  } catch {
    return { granted: false, canAskAgain: false };
  }
  return { granted: false, canAskAgain: true };
}

async function fetchCoordinatesSafely(): Promise<
  { latitude: number; longitude: number } | undefined
> {
  if (Platform.OS === 'web') {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      return undefined;
    }
    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (pos) =>
          resolve({
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
          }),
        () => resolve(undefined),
        { timeout: 4000, maximumAge: 60_000 }
      );
    });
  }

  try {
    const Location = getLocationModule();
    if (!Location) return undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const pos = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), 4_000);
      }),
    ]).finally(() => {
      if (timer !== undefined) clearTimeout(timer);
    });
    if (!pos) return undefined;
    return {
      latitude: pos.coords.latitude,
      longitude: pos.coords.longitude,
    };
  } catch {
    return undefined;
  }
}

async function fetchPushTokenSafely(): Promise<string | undefined> {
  if (Platform.OS === 'web') return undefined;
  try {
    const Notifications = getNotificationsModule();
    if (!Notifications) return undefined;

    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'default',
        importance: Notifications.AndroidImportance.MAX,
      });
    }

    const tokenRes = await Notifications.getExpoPushTokenAsync();
    return tokenRes.data || undefined;
  } catch {
    return undefined;
  }
}

export function PermissionsScreen({
  onBack,
  onComplete,
}: PermissionsScreenProps) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const reducedMotion = useReducedMotion();

  const [permissions, setPermissions] = useState<UserPermissions>({
    location: true,
    notifications: true,
    camera: false,
  });
  const [permanentlyDeniedKey, setPermanentlyDeniedKey] =
    useState<PermissionKey | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isWideScreen = width >= 600;
  const horizontalPadding = isWideScreen
    ? Math.max(36, Math.round((width - 420) / 2))
    : 22;

  useEffect(() => {
    let active = true;
    void checkInitialCameraPermission().then((granted) => {
      if (active && granted) {
        setPermissions((prev) => ({ ...prev, camera: true }));
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const handleToggle = useCallback(
    async (key: PermissionKey, nextValue: boolean) => {
      setSubmitError(null);
      setPermanentlyDeniedKey(null);

      if (!nextValue) {
        setPermissions((prev) => ({ ...prev, [key]: false }));
        return;
      }

      const outcome = await requestOsPermission(key);
      if (outcome.granted) {
        setPermissions((prev) => ({ ...prev, [key]: true }));
      } else {
        setPermissions((prev) => ({ ...prev, [key]: false }));
        if (!outcome.canAskAgain) {
          setPermanentlyDeniedKey(key);
        }
      }
    },
    []
  );

  const handleAllowAndContinue = async () => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    setSubmitError(null);

    try {
      const finalPermissions: UserPermissions = { ...permissions };

      if (finalPermissions.location) {
        const locOutcome = await requestOsPermission('location');
        finalPermissions.location = locOutcome.granted;
      }
      if (finalPermissions.notifications) {
        const notifOutcome = await requestOsPermission('notifications');
        finalPermissions.notifications = notifOutcome.granted;
      }
      if (finalPermissions.camera) {
        const camOutcome = await requestOsPermission('camera');
        finalPermissions.camera = camOutcome.granted;
      }

      setPermissions(finalPermissions);

      const [coordinates, pushToken] = await Promise.all([
        finalPermissions.location
          ? fetchCoordinatesSafely()
          : Promise.resolve(undefined),
        finalPermissions.notifications
          ? fetchPushTokenSafely()
          : Promise.resolve(undefined),
      ]);

      await onComplete({
        permissions: finalPermissions,
        ...(coordinates ? { coordinates } : {}),
        ...(pushToken ? { pushToken } : {}),
      });
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'Could not save your preferences. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const rows: {
    key: PermissionKey;
    title: string;
    subtitle: string;
  }[] = [
    {
      key: 'location',
      title: 'Location',
      subtitle: 'See people who are free near you',
    },
    {
      key: 'notifications',
      title: 'Notifications',
      subtitle: 'Matches, invites and messages',
    },
    {
      key: 'camera',
      title: 'Camera',
      subtitle: 'Take a quick verification selfie',
    },
  ];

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
        <Pressable
          onPress={onBack}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          style={styles.backButton}
        >
          <BackArrowIcon size={22} color={colors.brandPrimary} />
        </Pressable>
        <View style={styles.backPlaceholder} />
      </View>

      <ScrollView
        style={styles.flex}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingHorizontal: horizontalPadding,
            paddingBottom: Math.max(insets.bottom, 16) + 22,
          },
        ]}
        showsVerticalScrollIndicator={false}
        bounces={false}
      >
        <View>
          <Animated.View
            entering={
              reducedMotion
                ? undefined
                : FadeInDown.duration(340).easing(Easing.out(Easing.cubic))
            }
            style={styles.header}
          >
            <Text style={styles.title} maxFontSizeMultiplier={1.2}>
              Almost there
            </Text>
            <Text style={styles.subtitle} maxFontSizeMultiplier={1.2}>
              Turn these on for instant dates.
            </Text>
          </Animated.View>

          <View style={styles.rowsStack}>
            {rows.map((row, idx) => (
              <Animated.View
                key={row.key}
                entering={
                  reducedMotion
                    ? undefined
                    : FadeInUp.delay(90 + idx * 70)
                        .duration(320)
                        .easing(Easing.out(Easing.cubic))
                }
                style={styles.permissionCard}
              >
                <View style={styles.permissionCopy}>
                  <Text style={styles.rowTitle} maxFontSizeMultiplier={1.2}>
                    {row.title}
                  </Text>
                  <Text style={styles.rowSubtitle} maxFontSizeMultiplier={1.2}>
                    {row.subtitle}
                  </Text>
                </View>

                <PurpleToggleSwitch
                  value={permissions[row.key]}
                  onValueChange={(next) => void handleToggle(row.key, next)}
                  disabled={isSubmitting}
                  accessibilityLabel={`Enable ${row.title}`}
                />
              </Animated.View>
            ))}
          </View>

          {permanentlyDeniedKey && (
            <View style={styles.settingsCard} accessibilityRole="alert">
              <Text style={styles.settingsText} maxFontSizeMultiplier={1.2}>
                {permanentlyDeniedKey.charAt(0).toUpperCase() +
                  permanentlyDeniedKey.slice(1)}{' '}
                permission was previously denied. Enable it in device settings
                to turn this on.
              </Text>
              <Pressable
                onPress={() => void Linking.openSettings()}
                style={styles.settingsButton}
                accessibilityRole="button"
              >
                <Text style={styles.settingsButtonText}>Open Settings</Text>
              </Pressable>
            </View>
          )}
        </View>

        <View style={styles.ctaContainer}>
          {submitError && (
            <Text style={styles.errorText} accessibilityRole="alert">
              {submitError}
            </Text>
          )}
          <PrimaryGradientButton
            label="Allow and continue"
            onPress={() => void handleAllowAndContinue()}
            isLoading={isSubmitting}
            disabled={isSubmitting}
          />
        </View>
      </ScrollView>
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
    flexGrow: 1,
    justifyContent: 'space-between',
    paddingTop: 6,
  },
  header: {
    alignItems: 'center',
    marginBottom: 24,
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
  rowsStack: {
    gap: 12,
  },
  permissionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderRadius: 20,
    borderWidth: 1.2,
    borderColor: '#E2C9F9',
    paddingHorizontal: 16,
    paddingVertical: 15,
    gap: 14,
    ...Platform.select({
      ios: {
        shadowColor: colors.legalText,
        shadowOpacity: 0.05,
        shadowRadius: 7,
        shadowOffset: { width: 0, height: 2 },
      },
      android: {
        elevation: 1,
        shadowColor: colors.legalText,
      },
      default: {
        shadowColor: colors.legalText,
        shadowOpacity: 0.05,
        shadowRadius: 7,
        shadowOffset: { width: 0, height: 2 },
      },
    }),
  },
  permissionCopy: {
    flex: 1,
  },
  rowTitle: {
    fontFamily: fonts.bold,
    fontSize: 15.5,
    color: colors.brandPrimary,
  },
  rowSubtitle: {
    marginTop: 2,
    fontFamily: fonts.medium,
    fontSize: 12.5,
    lineHeight: 17,
    color: colors.textSecondary,
  },
  settingsCard: {
    marginTop: 14,
    backgroundColor: '#FFF1F5',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#FECDD3',
    padding: 14,
    alignItems: 'center',
    gap: 10,
  },
  settingsText: {
    fontFamily: fonts.medium,
    fontSize: 12.5,
    lineHeight: 18,
    color: '#9F1239',
    textAlign: 'center',
  },
  settingsButton: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: colors.brandSecondary,
  },
  settingsButtonText: {
    fontFamily: fonts.bold,
    fontSize: 12.5,
    color: '#FFFFFF',
  },
  ctaContainer: {
    width: '100%',
    marginTop: 24,
  },
  errorText: {
    marginBottom: 10,
    fontFamily: fonts.medium,
    fontSize: 13,
    color: '#D92D69',
    textAlign: 'center',
  },
});
