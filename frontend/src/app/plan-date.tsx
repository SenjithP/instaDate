import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MediaPromptsBackground } from '../components/MediaPromptsBackground';
import { PrimaryGradientButton } from '../components/PrimaryGradientButton';
import { BackArrowIcon } from '../components/aboutMe/AboutMeIcons';
import { SelectablePillChip } from '../components/aboutMe/SelectablePillChip';
import { datingApi, type CuratedDateSpot } from '../services/datingApi';
import { colors, fonts } from '../theme/tokens';

const TIME_OPTIONS = ['In 30 min', 'In 1 hour', '7:00 PM', 'Tonight'] as const;

export default function PlanDateRoute() {
  const { matchId } = useLocalSearchParams<{ matchId: string }>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();

  const [selectedTime, setSelectedTime] = useState<string>('In 1 hour');
  const [spots, setSpots] = useState<CuratedDateSpot[]>([]);
  const [selectedSpot, setSelectedSpot] = useState<CuratedDateSpot | null>(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isWide = width >= 600;
  const horizontalPadding = isWide
    ? Math.max(36, Math.round((width - 420) / 2))
    : 22;

  useEffect(() => {
    if (!matchId) return;
    let active = true;
    async function load() {
      setLoading(true);
      try {
        const res = await datingApi.getDateSpots(matchId);
        if (!active) return;
        setSpots(res.spots);
        setSelectedSpot(res.spots[0] ?? null);
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load spots');
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [matchId]);

  const handleSendInvite = async () => {
    if (!matchId || !selectedSpot || sending) return;
    setSending(true);
    setError(null);
    try {
      const res = await datingApi.sendDateInvite({
        matchId,
        spotName: selectedSpot.spotName,
        spotCategory: selectedSpot.spotCategory,
        distanceKm: selectedSpot.distanceKm,
        scheduledTime: selectedTime,
      });
      router.replace(
        `/date-confirmed?matchId=${encodeURIComponent(matchId)}&dateId=${encodeURIComponent(res.dateInvite.id)}&spotName=${encodeURIComponent(selectedSpot.spotName)}&distanceKm=${selectedSpot.distanceKm}&scheduledTime=${encodeURIComponent(selectedTime)}`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send invite');
    } finally {
      setSending(false);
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

      <ScrollView
        style={styles.flex}
        contentContainerStyle={[
          styles.content,
          {
            paddingHorizontal: horizontalPadding,
            paddingBottom: Math.max(insets.bottom, 16) + 22,
          },
        ]}
      >
        <View>
          <Text style={styles.title}>Plan the date</Text>
          <Text style={styles.subtitle}>Based on both your Date vibes.</Text>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>1. When?</Text>
            <View style={styles.timeRow}>
              {TIME_OPTIONS.map((time) => (
                <SelectablePillChip
                  key={time}
                  label={time}
                  selected={selectedTime === time}
                  onPress={() => setSelectedTime(time)}
                  style={styles.timeChip}
                />
              ))}
            </View>
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>2. Pick a spot</Text>
            {loading ? (
              <ActivityIndicator size="large" color={colors.brandPrimary} />
            ) : (
              <View style={styles.spotsList}>
                {spots.map((spot) => {
                  const active = selectedSpot?.id === spot.id;
                  return (
                    <Pressable
                      key={spot.id}
                      onPress={() => setSelectedSpot(spot)}
                      style={[
                        styles.spotCard,
                        active && styles.spotCardActive,
                      ]}
                    >
                      <Text style={styles.spotTitle}>
                        {spot.spotCategory} · {spot.distanceKm} km
                      </Text>
                      <Text style={styles.spotName}>{spot.spotName}</Text>
                      <View style={styles.safetyBadge}>
                        <Text style={styles.safetyBadgeText}>
                          {spot.safetyTag}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </View>

          {error && <Text style={styles.errorText}>{error}</Text>}
        </View>

        <View style={styles.cta}>
          <PrimaryGradientButton
            label="Send invite"
            onPress={() => void handleSendInvite()}
            isLoading={sending}
            disabled={!selectedSpot || sending}
            isDisabledStyle={!selectedSpot}
          />
        </View>
      </ScrollView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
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
    flexGrow: 1,
    justifyContent: 'space-between',
    paddingTop: 8,
  },
  title: {
    fontFamily: fonts.extraBold,
    fontSize: 27,
    color: colors.brandPrimary,
    textAlign: 'center',
  },
  subtitle: {
    marginTop: 5,
    fontFamily: fonts.medium,
    fontSize: 13.5,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  section: { marginTop: 22 },
  sectionTitle: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.brandPrimary,
    marginBottom: 10,
  },
  timeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  timeChip: {
    minWidth: '47%',
    flexGrow: 1,
  },
  spotsList: { gap: 10 },
  spotCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderRadius: 18,
    borderWidth: 1.3,
    borderColor: '#E2C9F9',
    padding: 14,
  },
  spotCardActive: {
    borderColor: colors.brandPrimary,
    backgroundColor: '#F3E7FE',
  },
  spotTitle: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.brandPrimary,
  },
  spotName: {
    marginTop: 2,
    fontFamily: fonts.medium,
    fontSize: 13.5,
    color: colors.textPrimary,
  },
  safetyBadge: {
    alignSelf: 'flex-start',
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: '#E8F8EE',
  },
  safetyBadgeText: {
    fontFamily: fonts.semiBold,
    fontSize: 11.5,
    color: '#166534',
  },
  errorText: {
    marginTop: 12,
    fontFamily: fonts.medium,
    fontSize: 13,
    color: '#D92D69',
    textAlign: 'center',
  },
  cta: { marginTop: 24 },
});
