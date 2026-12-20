import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ProfileBackground } from '../components/ProfileBackground';
import { AnimatedPressable } from '../components/ui/AnimatedPressable';
import { ResponsiveContainer } from '../components/ui/ResponsiveContainer';
import { SurfaceCard } from '../components/ui/SurfaceCard';
import { colors, fonts, radii } from '../theme/tokens';

export function InterestExpiredScreen() {
  const router = useRouter();

  return (
    <LinearGradient colors={colors.canvasGradient} style={{ flex: 1 }}>
      <ProfileBackground />
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <ResponsiveContainer style={styles.container}>
          <View style={styles.topRow}>
            <Pressable
              onPress={() => router.replace('/(tabs)' as never)}
              style={styles.topBtn}
              testID="interest-expired-back"
            >
              <Text style={styles.topBtnText}>← Back</Text>
            </Pressable>
            <Pressable
              onPress={() => router.push('/help-center' as never)}
              style={styles.topBtn}
              testID="interest-expired-help"
            >
              <Text style={styles.topBtnText}>Help</Text>
            </Pressable>
          </View>

          <View style={styles.centerWrap}>
            <SurfaceCard style={styles.card}>
              <Text style={styles.title} testID="interest-expired-title">
                Interest expired
              </Text>
              <Text style={styles.subtitle}>
                No match this time. Discover someone new nearby.
              </Text>

              <AnimatedPressable
                onPress={() => router.replace('/explore' as never)}
                style={styles.primaryBtn}
                testID="interest-expired-explore-button"
              >
                <Text style={styles.primaryBtnText}>Explore</Text>
              </AnimatedPressable>

              <AnimatedPressable
                onPress={() => router.replace('/go-live/availability' as never)}
                style={styles.secondaryBtn}
                testID="interest-expired-go-live-button"
              >
                <Text style={styles.secondaryBtnText}>Go Live</Text>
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
    fontSize: 23,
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
