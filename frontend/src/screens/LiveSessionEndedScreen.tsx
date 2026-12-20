import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ProfileBackground } from '../components/ProfileBackground';
import { AnimatedPressable } from '../components/ui/AnimatedPressable';
import { ResponsiveContainer } from '../components/ui/ResponsiveContainer';
import { SurfaceCard } from '../components/ui/SurfaceCard';
import { useAuth } from '../context/AuthContext';
import { checkAndSyncPreciseLocation } from '../utils/locationGate';
import { colors, fonts, radii } from '../theme/tokens';
import { resolveDiscoveryActionGate } from '../utils/communityRulesFlow';

export function LiveSessionEndedScreen() {
  const router = useRouter();
  const { reason } = useLocalSearchParams<{ reason?: string }>();
  const { user } = useAuth();
  const [checking, setChecking] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const handleRestartLive = async () => {
    if (checking) return;
    setChecking(true);
    setErrorText(null);
    try {
      if (user?.isPaused) {
        setErrorText(
          'Your account is paused. Resume in Settings to Restart Live.'
        );
        return;
      }
      const rulesGate = resolveDiscoveryActionGate(user);
      if (rulesGate) {
        router.push(rulesGate as never);
        return;
      }
      const loc = await checkAndSyncPreciseLocation({
        requestIfUndetermined: false,
      });
      if (!loc.ok) {
        if (loc.reason === 'undetermined') {
          router.push('/location-permission?target=live' as never);
        } else {
          router.push(
            `/location-unavailable?reason=${encodeURIComponent(loc.reason)}&target=live` as never
          );
        }
        return;
      }
      router.replace('/go-live/intentions' as never);
    } catch {
      setErrorText('Could not verify eligibility or location. Please try again.');
    } finally {
      setChecking(false);
    }
  };

  const handleRemainOffline = () => {
    router.replace('/(tabs)' as never);
  };

  return (
    <LinearGradient colors={colors.canvasGradient} style={{ flex: 1 }}>
      <ProfileBackground />
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <ResponsiveContainer style={styles.container}>
          <View style={styles.topRow}>
            <Pressable
              onPress={handleRemainOffline}
              style={styles.topBtn}
              testID="live-session-ended-back"
            >
              <Text style={styles.topBtnText}>← Back</Text>
            </Pressable>
            <Pressable
              onPress={() => router.push('/help-center' as never)}
              style={styles.topBtn}
              testID="live-session-ended-help"
            >
              <Text style={styles.topBtnText}>Help</Text>
            </Pressable>
          </View>

          <View style={styles.centerWrap}>
            <SurfaceCard style={styles.card}>
              <Text style={styles.title} testID="live-session-ended-title">
                Your Live session has ended
              </Text>
              <Text style={styles.subtitle}>
                {reason === 'expired'
                  ? 'Your 90-minute Live Radar session has finished. You are now offline.'
                  : 'You are now offline.'}
              </Text>

              {errorText ? (
                <Text style={styles.errorText} testID="live-session-ended-error">
                  {errorText}
                </Text>
              ) : null}

              <AnimatedPressable
                onPress={() => void handleRestartLive()}
                disabled={checking}
                style={styles.primaryBtn}
                accessibilityRole="button"
                testID="live-session-restart-button"
              >
                <Text style={styles.primaryBtnText}>
                  {checking ? 'Checking...' : 'Restart Live'}
                </Text>
              </AnimatedPressable>

              <AnimatedPressable
                onPress={handleRemainOffline}
                disabled={checking}
                style={styles.secondaryBtn}
                accessibilityRole="button"
                testID="live-session-remain-offline-button"
              >
                <Text style={styles.secondaryBtnText}>Remain Offline</Text>
              </AnimatedPressable>
            </SurfaceCard>
          </View>
        </ResponsiveContainer>
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  container: { flex: 1, paddingHorizontal: 20, paddingTop: 12 },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  topBtn: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.borderInput,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: radii.pill,
  },
  topBtnText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.brandPrimary,
  },
  centerWrap: {
    flex: 1,
    justifyContent: 'center',
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: radii.modal,
    padding: 24,
    borderWidth: 1,
    borderColor: colors.borderSheet,
    alignItems: 'center',
  },
  title: {
    fontFamily: fonts.extraBold,
    fontSize: 22,
    color: colors.brandPrimary,
    textAlign: 'center',
    marginBottom: 8,
  },
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: 22,
  },
  errorText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: '#B91C1C',
    textAlign: 'center',
    marginBottom: 14,
  },
  primaryBtn: {
    width: '100%',
    backgroundColor: colors.brandPrimary,
    borderRadius: radii.pill,
    paddingVertical: 14,
    alignItems: 'center',
    marginBottom: 10,
  },
  primaryBtnText: {
    fontFamily: fonts.extraBold,
    fontSize: 15,
    color: colors.white,
  },
  secondaryBtn: {
    width: '100%',
    backgroundColor: colors.surfaceSelectedBand,
    borderRadius: radii.pill,
    paddingVertical: 13,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.borderInput,
  },
  secondaryBtnText: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.brandPrimary,
  },
});
