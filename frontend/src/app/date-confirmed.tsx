import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import {
  Alert,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MediaPromptsBackground } from '../components/MediaPromptsBackground';
import { PrimaryGradientButton } from '../components/PrimaryGradientButton';
import { BackArrowIcon } from '../components/aboutMe/AboutMeIcons';
import { datingApi } from '../services/datingApi';
import { colors, fonts } from '../theme/tokens';

export default function DateConfirmedRoute() {
  const { matchId, dateId, spotName, distanceKm, scheduledTime } =
    useLocalSearchParams<{
      matchId: string;
      dateId?: string;
      spotName?: string;
      distanceKm?: string;
      scheduledTime?: string;
    }>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [sharing, setSharing] = useState(false);

  const isWide = width >= 600;
  const horizontalPadding = isWide
    ? Math.max(36, Math.round((width - 420) / 2))
    : 22;

  const handleSharePlan = async () => {
    if (!matchId || sharing) return;
    setSharing(true);
    try {
      const res = await datingApi.shareDatePlan({
        matchId,
        spotName: spotName ?? 'Café',
        scheduledTime: scheduledTime ?? 'Today',
      });
      Alert.alert(
        'Date Plan Shared',
        `Shared ${res.spotName} (${res.scheduledTime}) with ${res.trustedContactsCount} trusted contacts.`
      );
    } catch (err) {
      Alert.alert(
        'Share failed',
        err instanceof Error ? err.message : 'Unable to share date plan'
      );
    } finally {
      setSharing(false);
    }
  };

  return (
    <LinearGradient colors={colors.canvasGradient} style={styles.root}>
      <MediaPromptsBackground topSparkleOffset={insets.top + 16} />

      <View
        style={[
          styles.topBar,
          { paddingTop: insets.top + 10, paddingHorizontal: horizontalPadding },
        ]}
      >
        <Pressable
          onPress={() => router.back()}
          style={styles.backBtn}
          hitSlop={10}
        >
          <BackArrowIcon size={22} color={colors.brandPrimary} />
        </Pressable>
        <View style={styles.placeholder} />
      </View>

      <View
        style={[
          styles.content,
          {
            paddingHorizontal: horizontalPadding,
            paddingBottom: Math.max(insets.bottom, 20) + 20,
          },
        ]}
      >
        <View>
          <Text style={styles.title}>Date confirmed</Text>
          <Text style={styles.subtitle}>{scheduledTime ?? 'Today · 7:00 PM'}</Text>

          <LinearGradient
            colors={['#E2C8FD', '#BA8DF4']}
            start={{ x: 0.2, y: 0 }}
            end={{ x: 0.8, y: 1 }}
            style={styles.mapCard}
          >
            <Text style={styles.mapLabel}>Public &amp; well-lit spot</Text>
          </LinearGradient>

          <View style={styles.infoCard}>
            <Text style={styles.spotTitle}>
              {spotName ?? 'Café'} · {distanceKm ?? '1.2'} km
            </Text>
            <Text style={styles.infoSub}>
              We&apos;ll check in 30 minutes after the date starts.
            </Text>
            <Pressable
              onPress={() => void handleSharePlan()}
              style={styles.sharePill}
            >
              <Text style={styles.sharePillText}>
                {sharing ? 'Sharing...' : 'Share date plan'}
              </Text>
            </Pressable>
          </View>
        </View>

        <PrimaryGradientButton
          label="Open chat"
          onPress={() =>
            router.replace(
              `/chat/${encodeURIComponent(matchId ?? '')}${dateId ? `?dateId=${encodeURIComponent(dateId)}` : ''}`
            )
          }
        />
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.84)',
    borderWidth: 1,
    borderColor: '#E2C9F9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  placeholder: { width: 36, height: 36 },
  content: {
    flex: 1,
    justifyContent: 'space-between',
    paddingTop: 12,
  },
  title: {
    fontFamily: fonts.extraBold,
    fontSize: 27,
    color: colors.brandPrimary,
    textAlign: 'center',
  },
  subtitle: {
    marginTop: 5,
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.brandSecondary,
    textAlign: 'center',
  },
  mapCard: {
    marginTop: 22,
    height: 180,
    borderRadius: 24,
    justifyContent: 'flex-end',
    padding: 16,
  },
  mapLabel: {
    fontFamily: fonts.bold,
    fontSize: 13.5,
    color: colors.brandPrimary,
  },
  infoCard: {
    marginTop: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderRadius: 20,
    borderWidth: 1.2,
    borderColor: '#E2C9F9',
    padding: 16,
  },
  spotTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.brandPrimary,
  },
  infoSub: {
    marginTop: 4,
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.textSecondary,
  },
  sharePill: {
    alignSelf: 'flex-start',
    marginTop: 12,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: '#F3E7FE',
  },
  sharePillText: {
    fontFamily: fonts.bold,
    fontSize: 12.5,
    color: colors.brandPrimary,
  },
});
