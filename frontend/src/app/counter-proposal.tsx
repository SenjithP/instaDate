import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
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
import { SecondaryButton } from '../components/SecondaryButton';
import { BackArrowIcon } from '../components/aboutMe/AboutMeIcons';
import { SelectablePillChip } from '../components/aboutMe/SelectablePillChip';
import {
  datingApi,
  type CuratedDateSpot,
  type DateInviteRecord,
} from '../services/datingApi';
import { colors, fonts } from '../theme/tokens';
import { venueHours, computeScheduledForIso, isTodayEveningAvailable } from '../utils/dateScheduling';

const COUNTER_TIMES = [
  'In 30 min',
  'In 1 hour',
  'Today evening',
  'Tomorrow afternoon',
  'Tomorrow evening',
] as const;
const BUDGETS = ['Free', '$', '$$', '$$$'] as const;

export default function CounterProposalRoute() {
  const { dateId, matchId } = useLocalSearchParams<{
    dateId: string;
    matchId: string;
  }>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();

  const [invite, setInvite] = useState<DateInviteRecord | null>(null);
  const [spots, setSpots] = useState<CuratedDateSpot[]>([]);
  const todayEveningAvailable = isTodayEveningAvailable();
  const [selectedTime, setSelectedTime] = useState<string>(() =>
    isTodayEveningAvailable() ? 'Today evening' : 'Tomorrow afternoon'
  );
  const [selectedBudget, setSelectedBudget] = useState<string>('$$');
  const [selectedSpot, setSelectedSpot] = useState<CuratedDateSpot | null>(null);
  const [timeChanged, setTimeChanged] = useState(false);
  const [venueChanged, setVenueChanged] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isWide = width >= 600;
  const horizontalPadding = isWide
    ? Math.max(36, Math.round((width - 420) / 2))
    : 22;

  const loadDetails = useCallback(async () => {
    if (!dateId || !matchId) {
      setLoading(false);
      setError('This invitation is incomplete. Return to Chats to reopen it.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const detailsRes = await datingApi.getDateDetails(dateId);
      const loadedInvite = detailsRes.dateInvite;
      const spotsRes = await datingApi.getDateSpots(matchId, loadedInvite.activity);
      setInvite(loadedInvite);
      const loadedTime = loadedInvite.scheduledTime;
      setSelectedTime(loadedTime);
      setTimeChanged(false);
      setSelectedBudget(loadedInvite.budgetTier ?? '$$');
      setSpots(spotsRes.spots);
      const currentSpot = spotsRes.spots.find(
        (s) => s.id === loadedInvite.placeId
      );
      setSelectedSpot(currentSpot ?? null);
      setVenueChanged(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load proposal details.'
      );
    } finally {
      setLoading(false);
    }
  }, [dateId, matchId]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadDetails();
    }, 0);
    return () => clearTimeout(t);
  }, [loadDetails]);

  const handleSubmitCounter = async () => {
    if (!invite || !dateId || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const timingPayload = timeChanged
        ? {
            scheduledTime: selectedTime,
            scheduledFor: computeScheduledForIso(selectedTime),
            timezoneOffsetMinutes: new Date().getTimezoneOffset(),
          }
        : {
            scheduledTime: invite.scheduledTime,
            ...(invite.scheduledFor ? { scheduledFor: invite.scheduledFor } : {}),
            timezoneOffsetMinutes: new Date().getTimezoneOffset(),
          };
      const venuePayload =
        venueChanged && selectedSpot
          ? {
              spotName: selectedSpot.spotName,
              spotCategory: selectedSpot.spotCategory,
              distanceKm: selectedSpot.distanceKm,
              address: selectedSpot.address,
              hours: selectedSpot.hours,
              accessibility: selectedSpot.accessibility,
              lat: selectedSpot.lat,
              lng: selectedSpot.lng,
              provider: selectedSpot.provider,
              ...(selectedSpot.id ? { placeId: selectedSpot.id } : {}),
            }
          : {};

      await datingApi.respondToDateInvite(dateId, {
        action: 'RESCHEDULE',
        version: invite.version,
        ...(invite.status === 'ACCEPTED' ? { rescheduleConfirmed: true } : {}),
        ...timingPayload,
        budgetTier: selectedBudget,
        ...venuePayload,
      });
      router.replace(`/chat/${encodeURIComponent(matchId)}` as never);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to send counterproposal.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const revisionCount = invite?.revisionCount ?? 0;
  const maxReached = revisionCount >= 3;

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
        <Text style={styles.title}>Counterproposal</Text>
        <Text style={styles.subtitle}>
          Revision {Math.min(revisionCount + 1, 3)} of 3 · Previous approvals will reset.
        </Text>

        {loading ? (
          <ActivityIndicator size="large" color={colors.brandPrimary} />
        ) : !invite ? (
          <View style={styles.card}>
            <Text style={styles.errorText}>{error}</Text>
            {dateId && matchId ? <SecondaryButton label="Retry" onPress={() => void loadDetails()} /> : null}
            <SecondaryButton label="Return to Chats" onPress={() => router.replace('/(tabs)/chats')} />
          </View>
        ) : maxReached ? (
          <View style={styles.card}>
            <Text style={styles.errorText}>
              Maximum of 3 counterproposals reached for this proposal.
            </Text>
            <SecondaryButton
              label="Return to Chat"
              onPress={() => router.replace(`/chat/${encodeURIComponent(matchId)}` as never)}
            />
          </View>
        ) : (
          <>
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>1. Updated Time</Text>
              {!timeChanged && invite.scheduledFor ? (
                <Text style={styles.spotMeta}>Keeping {new Date(invite.scheduledFor).toLocaleString()}</Text>
              ) : null}
              <View style={styles.row}>
                {COUNTER_TIMES.map((t) => {
                  const isTodayEvening = t.toLowerCase().includes('today evening');
                  const disabled = isTodayEvening && !todayEveningAvailable;
                  return (
                    <SelectablePillChip
                      key={t}
                      label={t}
                      selected={timeChanged && selectedTime === t}
                      onPress={() => {
                        if (disabled) return;
                        setSelectedTime(t);
                        setTimeChanged(true);
                      }}
                      disabled={disabled}
                    />
                  );
                })}
              </View>
            </View>

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>2. Updated Budget</Text>
              <View style={styles.row}>
                {BUDGETS.map((b) => (
                  <SelectablePillChip
                    key={b}
                    label={b}
                    selected={selectedBudget === b}
                    onPress={() => setSelectedBudget(b)}
                  />
                ))}
              </View>
            </View>

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>3. Updated Venue</Text>
              {invite && !venueChanged && !selectedSpot ? (
                <View style={[styles.spotCard, styles.spotCardActive, { marginBottom: 10 }]} testID="preserved-original-venue">
                  <Text style={styles.spotTitle}>
                    Current venue (unchanged) · {invite.spotCategory} · {invite.distanceKm} km
                  </Text>
                  <Text style={styles.spotName}>{invite.spotName}</Text>
                  {invite.address ? (
                    <Text style={styles.spotMeta}>{invite.address}</Text>
                  ) : null}
                  <Text style={styles.spotMeta}>
                    {[
                      invite.hours ?? 'Opening hours unavailable',
                      invite.accessibility ?? 'Accessibility info unavailable',
                    ].join(' · ')}
                  </Text>
                </View>
              ) : null}
              {spots.length === 0 ? (
                <View style={styles.card}>
                  <Text style={styles.errorText}>
                    Unable to load live venues.
                  </Text>
                  <SecondaryButton
                    label="Retry"
                    onPress={() => void loadDetails()}
                  />
                </View>
              ) : (
                <View style={styles.spotsList}>
                  {spots.map((spot) => {
                    const active = selectedSpot?.id === spot.id;
                    return (
                      <Pressable
                        key={spot.id}
                        onPress={() => {
                          setSelectedSpot(spot);
                          setVenueChanged(spot.id !== invite?.placeId);
                        }}
                        style={[
                          styles.spotCard,
                          active && styles.spotCardActive,
                        ]}
                      >
                        <Text style={styles.spotTitle}>
                          {spot.spotCategory} · {spot.distanceKm} km ·{' '}
                          {spot.isOpenNow === true
                            ? 'Open'
                            : spot.isOpenNow === false
                              ? 'Closed'
                              : 'Opening hours unavailable'}
                        </Text>
                        <Text style={styles.spotName}>{spot.spotName}</Text>
                        {spot.address ? (
                          <Text style={styles.spotMeta}>{spot.address}</Text>
                        ) : null}
                        <Text style={styles.spotMeta}>
                          {[
                            venueHours(spot, selectedTime, timeChanged ? undefined : invite.scheduledFor) ?? 'Opening hours unavailable',
                            spot.accessibility ?? 'Accessibility info unavailable',
                          ].join(' · ')}
                        </Text>
                        {spot.verifiedStatus === 'CLOSED_TEMPORARILY' || spot.verifiedStatus === 'CLOSED_PERMANENTLY' ? (
                          <Text style={styles.closureWarningText}>
                            {spot.verifiedStatus === 'CLOSED_PERMANENTLY' ? 'Permanently closed' : 'Temporarily closed'}
                          </Text>
                        ) : null}
                        <View style={styles.spotFooterRow}>
                          <View style={styles.safetyBadge}>
                            <Text style={styles.safetyBadgeText}>{spot.safetyTag}</Text>
                          </View>
                          {spot.directionsUrl || (spot.lat !== undefined && spot.lng !== undefined) ? (
                            <Pressable
                              onPress={() => {
                                const url =
                                  spot.directionsUrl ??
                                  `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${spot.lat},${spot.lng}`)}&destination_place_id=${encodeURIComponent(spot.id)}`;
                                void Linking.openURL(url);
                              }}
                              style={styles.directionsBtn}
                              accessibilityLabel={`Directions to ${spot.spotName}`}
                            >
                              <Text style={styles.directionsBtnText}>Directions</Text>
                            </Pressable>
                          ) : null}
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </View>

            {error ? <Text style={styles.errorText}>{error}</Text> : null}

            <View style={styles.ctaStack}>
              <PrimaryGradientButton
                label="Send counterproposal"
                onPress={() => void handleSubmitCounter()}
                isLoading={submitting}
                disabled={submitting || !invite}
              />
              <SecondaryButton
                label="Cancel"
                onPress={() => router.back()}
              />
            </View>
          </>
        )}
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
  content: { flexGrow: 1, paddingTop: 10 },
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
    marginBottom: 20,
  },
  section: { marginBottom: 20 },
  sectionTitle: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.brandPrimary,
    marginBottom: 10,
  },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  spotsList: { gap: 10 },
  spotCard: {
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderRadius: 16,
    borderWidth: 1.2,
    borderColor: '#E2C9F9',
    padding: 14,
  },
  spotCardActive: {
    borderColor: colors.brandPrimary,
    borderWidth: 2,
    backgroundColor: '#FAF5FF',
  },
  spotTitle: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.textSecondary,
  },
  spotName: {
    marginTop: 3,
    fontFamily: fonts.extraBold,
    fontSize: 15,
    color: colors.brandPrimary,
  },
  spotMeta: {
    marginTop: 2,
    fontFamily: fonts.medium,
    fontSize: 12.5,
    color: colors.textSecondary,
  },
  spotFooterRow: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  safetyBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: '#ECFDF5',
  },
  safetyBadgeText: {
    fontFamily: fonts.bold,
    fontSize: 11.5,
    color: '#065F46',
  },
  directionsBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: '#F3E8FF',
  },
  directionsBtnText: {
    fontFamily: fonts.bold,
    fontSize: 11.5,
    color: colors.brandPrimary,
  },
  closureWarningText: {
    marginTop: 4,
    fontFamily: fonts.bold,
    fontSize: 12,
    color: '#B91C1C',
  },
  card: {
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderRadius: 18,
    borderWidth: 1.2,
    borderColor: '#E2C9F9',
    padding: 18,
    gap: 12,
  },
  errorText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: '#DC2626',
    textAlign: 'center',
    marginBottom: 8,
  },
  ctaStack: { gap: 10, marginTop: 8 },
});
