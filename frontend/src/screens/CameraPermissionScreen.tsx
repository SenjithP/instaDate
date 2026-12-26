import { Camera } from 'expo-camera';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MediaPromptsBackground } from '../components/MediaPromptsBackground';
import { PrimaryGradientButton } from '../components/PrimaryGradientButton';
import { colors, fonts } from '../theme/tokens';

export type CameraPermissionState = 'checking' | 'prompt' | 'denied' | 'granted';

interface CameraPermissionScreenProps {
  onPermissionGranted: () => void;
  onBack?: () => void;
}

export function CameraPermissionScreen({
  onPermissionGranted,
  onBack,
}: CameraPermissionScreenProps) {
  const insets = useSafeAreaInsets();
  const [status, setStatus] = useState<CameraPermissionState>('checking');
  const [canAskAgain, setCanAskAgain] = useState(true);
  const [requesting, setRequesting] = useState(false);

  const checkPermission = useCallback(async () => {
    try {
      const current = await Camera.getCameraPermissionsAsync();
      if (current.granted) {
        setStatus('granted');
        onPermissionGranted();
        return;
      }
      setCanAskAgain(current.canAskAgain ?? true);
      setStatus(current.status === 'denied' ? 'denied' : 'prompt');
    } catch {
      setStatus('prompt');
    }
  }, [onPermissionGranted]);

  useEffect(() => {
    let active = true;
    void Camera.getCameraPermissionsAsync()
      .then((current) => {
        if (!active) return;
        if (current.granted) {
          setStatus('granted');
          onPermissionGranted();
          return;
        }
        setCanAskAgain(current.canAskAgain ?? true);
        setStatus(current.status === 'denied' ? 'denied' : 'prompt');
      })
      .catch(() => {
        if (active) setStatus('prompt');
      });
    return () => {
      active = false;
    };
  }, [onPermissionGranted]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void checkPermission();
      }
    });

    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const onFocus = () => {
        void checkPermission();
      };
      window.addEventListener('focus', onFocus);
      return () => {
        subscription.remove();
        window.removeEventListener('focus', onFocus);
      };
    }

    return () => {
      subscription.remove();
    };
  }, [checkPermission]);

  const handleRequestPermission = async () => {
    if (requesting) return;
    setRequesting(true);
    try {
      const result = await Camera.requestCameraPermissionsAsync();
      if (result.granted) {
        setStatus('granted');
        onPermissionGranted();
        return;
      }
      setCanAskAgain(result.canAskAgain ?? false);
      setStatus('denied');
    } catch {
      setCanAskAgain(false);
      setStatus('denied');
    } finally {
      setRequesting(false);
    }
  };

  const handleOpenSettings = async () => {
    if (Platform.OS === 'web') {
      await checkPermission();
      return;
    }
    await Linking.openSettings();
  };

  return (
    <LinearGradient
      colors={colors.canvasGradient}
      start={{ x: 0.5, y: 0 }}
      end={{ x: 0.5, y: 1 }}
      style={styles.root}
    >
      <MediaPromptsBackground />

      <ScrollView
        style={styles.flex}
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: insets.top + 48,
            paddingBottom: Math.max(insets.bottom, 20) + 24,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.badge}>
          <Text style={styles.badgeText}>STEP 1 OF VERIFICATION</Text>
        </View>

        <Text style={styles.title}>Camera access for live selfie</Text>
        <Text style={styles.subtitle}>
          PurpleFlag needs your camera to take a quick live selfie and match it to
          your profile photos. Your selfie is used strictly for verification and
          never appears on your profile.
        </Text>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Why we ask for camera access</Text>
          <Text style={styles.cardBody}>
            • Confirms you are a real person matching your photos{'\n'}
            • Required once during verification before discovery unlocks{'\n'}
            • Never shared publicly or with other users
          </Text>
        </View>

        {status === 'checking' ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="small" color={colors.brandPrimary} />
            <Text style={styles.loadingText}>Checking camera permission...</Text>
          </View>
        ) : status === 'denied' ? (
          <View style={styles.deniedBox} testID="camera-permission-denied">
            <Text style={styles.deniedTitle}>Camera permission is off</Text>
            <Text style={styles.deniedText}>
              {Platform.OS === 'web'
                ? 'Enable camera access for this site in your browser settings, then tap Refresh Status.'
                : 'Enable camera access for PurpleFlag in your device settings. When you return, this screen updates automatically.'}
            </Text>

            {canAskAgain ? (
              <PrimaryGradientButton
                label="Try allowing camera"
                onPress={() => void handleRequestPermission()}
                isLoading={requesting}
                testID="camera-permission-retry"
              />
            ) : (
              <PrimaryGradientButton
                label={Platform.OS === 'web' ? 'Refresh status' : 'Open Settings'}
                onPress={() => void handleOpenSettings()}
                testID="camera-permission-settings"
              />
            )}

            <Pressable
              onPress={() => void checkPermission()}
              style={styles.secondaryButton}
              testID="camera-permission-refresh"
            >
              <Text style={styles.secondaryButtonText}>Refresh Status</Text>
            </Pressable>
          </View>
        ) : (
          <PrimaryGradientButton
            label="Allow camera access"
            onPress={() => void handleRequestPermission()}
            isLoading={requesting}
            testID="camera-permission-allow"
          />
        )}
        {onBack && (
          <Pressable onPress={onBack} style={styles.secondaryButton} testID="camera-back-to-photos">
            <Text style={styles.secondaryButtonText}>Back to photos</Text>
          </Pressable>
        )}
      </ScrollView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  content: {
    paddingHorizontal: 24,
    maxWidth: 460,
    width: '100%',
    alignSelf: 'center',
  },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(244, 63, 94, 0.12)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    marginBottom: 16,
  },
  badgeText: {
    fontFamily: fonts.semiBold,
    fontSize: 11,
    letterSpacing: 0.8,
    color: colors.brandPrimary,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 28,
    lineHeight: 34,
    color: colors.textPrimary,
    marginBottom: 12,
  },
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: 15,
    lineHeight: 22,
    color: colors.textSecondary,
    marginBottom: 24,
  },
  card: {
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.08)',
    marginBottom: 24,
  },
  cardTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
    color: colors.textPrimary,
    marginBottom: 8,
  },
  cardBody: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 22,
    color: colors.textSecondary,
  },
  loadingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 16,
  },
  loadingText: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.textSecondary,
  },
  deniedBox: {
    backgroundColor: 'rgba(255, 255, 255, 0.96)',
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(225, 29, 72, 0.25)',
    gap: 12,
  },
  deniedTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 16,
    color: colors.textPrimary,
  },
  deniedText: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textSecondary,
  },
  secondaryButton: {
    alignItems: 'center',
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.14)',
  },
  secondaryButtonText: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.textPrimary,
  },
});
