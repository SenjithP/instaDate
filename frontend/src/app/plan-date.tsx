import { randomUUID } from 'expo-crypto';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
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
import { datingApi, type CuratedDateSpot, type DateInviteRecord, type MatchItem } from '../services/datingApi';
import { colors, fonts } from '../theme/tokens';
import { venueHours, computeScheduledForIso, isTodayEveningAvailable } from '../utils/dateScheduling';
import {
  readLocalJson,
  removeLocalItem,
  writeLocalJson,
} from '../utils/localCache';

const NOW_TIMES = ['In 15 min', 'In 30 min', 'In 1 hour'] as const;
const LATER_TIMES = [
  'Today evening',
  'Tomorrow afternoon',
  'Tomorrow evening',
  'This weekend',
] as const;
const ACTIVITIES = ['Coffee', 'Walk', 'Quick bite', 'Dinner'] as const;
const BUDGETS = ['Free', '$', '$$', '$$$'] as const;

type PlanStep = 'CONFIGURE' | 'REVIEW' | 'SENT';

export default function PlanDateRoute() {
  const { matchId, mode: initialMode } = useLocalSearchParams<{
    matchId?: string;
    mode?: string;
  }>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();

  const [resolvedMatchId, setResolvedMatchId] = useState<string | null>(
    matchId ?? null
  );
  const [availableMatches, setAvailableMatches] = useState<MatchItem[]>([]);
  const [mode, setMode] = useState<'NOW' | 'LATER'>(
    initialMode === 'NOW' ? 'NOW' : 'LATER'
  );
  const todayEveningAvailable = isTodayEveningAvailable();
  const [nowTime, setNowTime] = useState<string>('In 30 min');
  const [laterTime, setLaterTime] = useState<string>(() =>
    isTodayEveningAvailable() ? 'Today evening' : 'Tomorrow afternoon'
  );
  const [activity, setActivity] = useState<string>('Coffee');
  const [budgetTier, setBudgetTier] = useState<string>('$$');
  const [spots, setSpots] = useState<CuratedDateSpot[]>([]);
  const [selectedSpot, setSelectedSpot] = useState<CuratedDateSpot | null>(null);
  const [step, setStep] = useState<PlanStep>('CONFIGURE');
  const [sentInvite, setSentInvite] = useState<DateInviteRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedTime = mode === 'NOW' ? nowTime : laterTime;

  const isWide = width >= 600;
  const horizontalPadding = isWide
    ? Math.max(36, Math.round((width - 420) / 2))
    : 22;

  const spotRequest = useRef(0);
  const [clientProposalId, setClientProposalId] = useState('');
  const [reviewTime, setReviewTime] = useState('');
  const loadSpotsOrMatches = useCallback(async () => {
    const generation = ++spotRequest.current;
    setLoading(true);
    setError(null);
    try {
      const targetMatchId = resolvedMatchId ?? matchId ?? null;
      if (!targetMatchId) {
        const matchesRes = await datingApi.getMatches();
        if (spotRequest.current !== generation) return;
        const allMatches = [
          ...(matchesRes.activeMatches ?? []),
          ...(matchesRes.confirmedDates ?? []),
        ];
        setAvailableMatches(allMatches);
        setSpots([]);
        setSelectedSpot(null);
        return;
      }
      const res = await datingApi.getDateSpots(targetMatchId, activity);
      if (spotRequest.current !== generation) return;
      setSpots(res.spots);
      setSelectedSpot((prev) =>
        res.spots.find((s) => s.id === prev?.id) ?? res.spots[0] ?? null
      );
    } catch (err) {
      if (spotRequest.current !== generation) return;
      setSpots([]);
      setSelectedSpot(null);
      setError(
        err instanceof Error
          ? err.message
          : 'Live venues are unavailable right now. Please retry.'
      );
    } finally {
      if (spotRequest.current === generation) setLoading(false);
    }
  }, [activity, matchId, resolvedMatchId]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadSpotsOrMatches();
    }, 0);
    return () => {
      clearTimeout(t);
      // Intentionally increment to invalidate any pending request on unmount
      // eslint-disable-next-line react-hooks/exhaustive-deps
      spotRequest.current++;
    };
  }, [loadSpotsOrMatches]);

  const handleReviewProposal = async () => {
    if (!resolvedMatchId || !selectedSpot || !selectedTime || !activity || !budgetTier) {
      setError('Please select a time, activity, budget, and valid venue.');
      return;
    }
    try {
      const cacheKey = `pending_proposal_${resolvedMatchId}`;
      const signature = JSON.stringify([
        resolvedMatchId,
        selectedSpot.id,
        selectedTime,
        mode,
        activity,
        budgetTier,
      ]);
      const cached = await readLocalJson<{
        id: string;
        signature: string;
        scheduledFor?: string;
      }>(cacheKey).catch(() => null);
      const canReuseCached =
        Boolean(cached) &&
        cached!.signature === signature &&
        typeof cached!.scheduledFor === 'string' &&
        Date.parse(cached!.scheduledFor) > Date.now();
      const scheduledIso = canReuseCached
        ? cached!.scheduledFor!
        : computeScheduledForIso(selectedTime);
      const proposalId = canReuseCached ? cached!.id : randomUUID();
      setReviewTime(scheduledIso);
      setClientProposalId(proposalId);
      await writeLocalJson(cacheKey, {
        id: proposalId,
        signature,
        scheduledFor: scheduledIso,
      }).catch(() => undefined);
    } catch (err) {
      if (laterTime.toLowerCase().includes('today evening')) {
        setLaterTime('Tomorrow afternoon');
      }
      setError(
        err instanceof Error
          ? err.message
          : 'Selected time is no longer available. Please choose another time.'
      );
      return;
    }
    setError(null);
    setStep('REVIEW');
  };

  const handleSendInvite = async () => {
    if (!resolvedMatchId || !selectedSpot || sending) return;
    setSending(true);
    setError(null);
    try {
      if (!reviewTime || Date.parse(reviewTime) <= Date.now() ||
          (selectedTime === 'Today evening' && !isTodayEveningAvailable())) {
        setStep('CONFIGURE');
        setError('This time is no longer available. Choose another time.');
        return;
      }
      const res = await datingApi.sendDateInvite({
        clientProposalId,
        matchId: resolvedMatchId,
        spotName: selectedSpot.spotName,
        spotCategory: selectedSpot.spotCategory,
        distanceKm: selectedSpot.distanceKm,
        scheduledTime: selectedTime,
        scheduledFor: reviewTime,
        timezoneOffsetMinutes: new Date().getTimezoneOffset(),
        mode,
        activity,
        budgetTier,
        ...(selectedSpot.address ? { address: selectedSpot.address } : {}),
        ...(selectedSpot.hours ? { hours: selectedSpot.hours } : {}),
        ...(selectedSpot.accessibility ? { accessibility: selectedSpot.accessibility } : {}),
        ...(selectedSpot.lat !== undefined ? { lat: selectedSpot.lat } : {}),
        ...(selectedSpot.lng !== undefined ? { lng: selectedSpot.lng } : {}),
        ...(selectedSpot.provider ? { provider: selectedSpot.provider } : {}),
        ...(selectedSpot.id ? { placeId: selectedSpot.id } : {}),
      });
      setSentInvite(res.dateInvite);
      await removeLocalItem(`pending_proposal_${resolvedMatchId}`).catch(
        () => undefined
      );
      setStep('SENT');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send invite');
    } finally {
      setSending(false);
    }
  };

  const timeChoices = mode === 'NOW' ? NOW_TIMES : LATER_TIMES;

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
          onPress={() => {
            if (step === 'REVIEW') {
              setStep('CONFIGURE');
            } else {
              router.back();
            }
          }}
          style={styles.backBtn}
          hitSlop={10}
          testID="plan-date-back"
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
        {step === 'SENT' && sentInvite ? (
          <View style={styles.reviewCard} testID="proposal-sent-state">
            <View style={styles.pendingBadge}>
              <Text style={styles.pendingBadgeText}>Pending approval</Text>
            </View>
            <Text style={styles.title}>Invitation sent</Text>
            <Text style={styles.subtitle}>
              Waiting for your match to accept, counter, or decline. Sending an invite does not confirm the date yet.
            </Text>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Venue</Text>
              <Text style={styles.detailValue}>{sentInvite.spotName}</Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>When</Text>
              <Text style={styles.detailValue}>{sentInvite.scheduledTime}</Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Activity & Budget</Text>
              <Text style={styles.detailValue}>
                {sentInvite.activity ?? activity} · {sentInvite.budgetTier ?? budgetTier}
              </Text>
            </View>
            <View style={styles.ctaStack}>
              <PrimaryGradientButton
                label="Return to Chat"
                onPress={() =>
                  router.replace(`/chat/${encodeURIComponent(sentInvite.matchId)}` as never)
                }
              />
              <SecondaryButton
                label="Upcoming Dates"
                onPress={() => router.replace('/upcoming-dates' as never)}
              />
            </View>
          </View>
        ) : step === 'REVIEW' && selectedSpot ? (
          <View style={styles.reviewCard} testID="proposal-review-card">
            <Text style={styles.title}>Review proposal</Text>
            <Text style={styles.subtitle}>
              Confirm the details before sending. Both of you must approve to confirm the date.
            </Text>

            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Timing</Text>
              <Text style={styles.detailValue}>
                {mode === 'NOW' ? 'Meet Now' : 'Meet Later'} · {selectedTime}
              </Text>
              <Text style={styles.detailSub}>{new Date(reviewTime).toLocaleString()}
              </Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Activity</Text>
              <Text style={styles.detailValue}>{activity}</Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Budget</Text>
              <Text style={styles.detailValue}>{budgetTier}</Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Venue</Text>
              <Text style={styles.detailValue}>{selectedSpot.spotName}</Text>
              {selectedSpot.address ? (
                <Text style={styles.detailSub}>{selectedSpot.address}</Text>
              ) : null}
              {venueHours(selectedSpot, selectedTime) ? (
                <Text style={styles.detailSub}>{venueHours(selectedSpot, selectedTime)}</Text>
              ) : null}
              {selectedSpot.accessibility ? (
                <Text style={styles.detailSub}>{selectedSpot.accessibility}</Text>
              ) : null}
            </View>
            <Text style={styles.expiryNote}>
              {mode === 'NOW'
                ? 'Invitation expires in 2 hours (or at scheduled time).'
                : 'Invitation expires in 24 hours (or at scheduled time).'}
            </Text>

            {error && <Text style={styles.errorText}>{error}</Text>}

            <View style={styles.ctaStack}>
              <PrimaryGradientButton
                label="Send invite"
                onPress={() => void handleSendInvite()}
                isLoading={sending}
                disabled={sending}
              />
              <SecondaryButton
                label="Edit details"
                onPress={() => setStep('CONFIGURE')}
              />
            </View>
          </View>
        ) : (
          <View>
            <Text style={styles.title}>Plan the date</Text>
            <Text style={styles.subtitle}>
              Choose when, what to do, budget, and a verified public venue.
            </Text>

            {/* 1.040: Meet Now or Later */}
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>1. Meet Now or Later</Text>
              <View style={styles.modeRow}>
                <Pressable
                  onPress={() => setMode('NOW')}
                  style={[styles.modeBtn, mode === 'NOW' && styles.modeBtnActive]}
                  testID="plan-mode-now"
                >
                  <Text
                    style={[
                      styles.modeBtnText,
                      mode === 'NOW' && styles.modeBtnTextActive,
                    ]}
                  >
                    Meet Now
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => setMode('LATER')}
                  style={[styles.modeBtn, mode === 'LATER' && styles.modeBtnActive]}
                  testID="plan-mode-later"
                >
                  <Text
                    style={[
                      styles.modeBtnText,
                      mode === 'LATER' && styles.modeBtnTextActive,
                    ]}
                  >
                    Meet Later
                  </Text>
                </Pressable>
              </View>

              <View style={styles.timeRow}>
                {timeChoices.map((time) => {
                  const isTodayEvening = time.toLowerCase().includes('today evening');
                  const disabled = isTodayEvening && !todayEveningAvailable;
                  return (
                    <SelectablePillChip
                      key={time}
                      label={time}
                      selected={selectedTime === time}
                      onPress={() => {
                        if (disabled) return;
                        if (mode === 'NOW') {
                          setNowTime(time);
                        } else {
                          setLaterTime(time);
                        }
                      }}
                      style={styles.timeChip}
                      disabled={disabled}
                    />
                  );
                })}
              </View>
            </View>

            {/* Activity & Budget */}
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>2. Activity & Budget</Text>
              <View style={styles.timeRow}>
                {ACTIVITIES.map((act) => (
                  <SelectablePillChip
                    key={act}
                    label={act}
                    selected={activity === act}
                    onPress={() => setActivity(act)}
                    style={styles.timeChip}
                  />
                ))}
              </View>
              <View style={[styles.timeRow, { marginTop: 10 }]}>
                {BUDGETS.map((b) => (
                  <SelectablePillChip
                    key={b}
                    label={b}
                    selected={budgetTier === b}
                    onPress={() => setBudgetTier(b)}
                    style={styles.timeChip}
                  />
                ))}
              </View>
            </View>

            {/* 1.041: Real Venue Selection */}
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>3. Pick a verified venue</Text>
              {loading ? (
                <ActivityIndicator size="large" color={colors.brandPrimary} />
              ) : !resolvedMatchId ? (
                availableMatches.length > 0 ? (
                  <View style={styles.spotsList} testID="plan-date-match-picker">
                    <Text style={styles.emptyText}>
                      Choose a match to plan a local date with:
                    </Text>
                    {availableMatches.map((m) => (
                      <Pressable
                        key={m.id}
                        onPress={() => setResolvedMatchId(m.id)}
                        style={styles.spotCard}
                        testID={`plan-date-match-${m.id}`}
                      >
                        <Text style={styles.spotTitle}>
                          {m.peer.name}
                          {m.peer.age ? `, ${m.peer.age}` : ''}
                        </Text>
                        <Text style={styles.spotName}>
                          Tap to load verified midpoint venues
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                ) : (
                  <View style={styles.emptyBox}>
                    <Text style={styles.emptyText}>
                      No active matches yet. Open Existing chats or Explore nearby to plan a local date.
                    </Text>
                    <Pressable
                      onPress={() => router.push('/(tabs)/chats' as never)}
                      style={styles.emptyLinkBtn}
                    >
                      <Text style={styles.emptyLinkText}>Go to Existing chats</Text>
                    </Pressable>
                  </View>
                )
              ) : error || spots.length === 0 ? (
                <View style={styles.emptyBox} testID="venues-unavailable-box">
                  <Text style={styles.errorText}>
                    {error ?? 'No live public venues available right now.'}
                  </Text>
                  <Pressable
                    onPress={() => void loadSpotsOrMatches()}
                    style={styles.retryBtn}
                    testID="venues-retry-btn"
                  >
                    <Text style={styles.retryBtnText}>Retry</Text>
                  </Pressable>
                </View>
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
                            venueHours(spot, selectedTime) ?? 'Opening hours unavailable',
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
                            <Text style={styles.safetyBadgeText}>
                              {spot.safetyTag}
                            </Text>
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

            <View style={styles.cta}>
              <PrimaryGradientButton
                label="Review proposal"
                onPress={handleReviewProposal}
                disabled={!selectedSpot || !resolvedMatchId}
                isDisabledStyle={!selectedSpot || !resolvedMatchId}
              />
            </View>
          </View>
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
    marginBottom: 18,
  },
  section: { marginBottom: 20 },
  sectionTitle: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.brandPrimary,
    marginBottom: 10,
  },
  modeRow: { flexDirection: 'row', gap: 10, marginBottom: 12 },
  modeBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.85)',
    borderWidth: 1.2,
    borderColor: '#E2C9F9',
    alignItems: 'center',
  },
  modeBtnActive: {
    backgroundColor: colors.brandPrimary,
    borderColor: colors.brandPrimary,
  },
  modeBtnText: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.brandPrimary,
  },
  modeBtnTextActive: { color: '#FFFFFF' },
  timeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  timeChip: { marginBottom: 4 },
  spotsList: { gap: 10 },
  spotCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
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
    fontSize: 12.5,
    color: colors.brandSecondary,
  },
  spotName: {
    marginTop: 3,
    fontFamily: fonts.extraBold,
    fontSize: 15.5,
    color: colors.brandPrimary,
  },
  spotMeta: {
    marginTop: 3,
    fontFamily: fonts.medium,
    fontSize: 12.5,
    color: colors.textSecondary,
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
  spotFooterRow: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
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
  emptyBox: {
    backgroundColor: 'rgba(255,255,255,0.9)',
    borderRadius: 16,
    borderWidth: 1.2,
    borderColor: '#E2C9F9',
    padding: 16,
    alignItems: 'center',
  },
  emptyText: {
    fontFamily: fonts.medium,
    fontSize: 13.5,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  emptyLinkBtn: {
    marginTop: 12,
    backgroundColor: colors.brandPrimary,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  emptyLinkText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: '#FFFFFF',
  },
  retryBtn: {
    marginTop: 12,
    backgroundColor: colors.brandPrimary,
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 9,
  },
  retryBtnText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: '#FFFFFF',
  },
  reviewCard: {
    backgroundColor: 'rgba(255,255,255,0.95)',
    borderRadius: 20,
    borderWidth: 1.2,
    borderColor: '#E2C9F9',
    padding: 20,
  },
  pendingBadge: {
    alignSelf: 'center',
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    marginBottom: 10,
  },
  pendingBadgeText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: '#92400E',
  },
  detailRow: {
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F3E8FF',
  },
  detailLabel: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.textMuted,
  },
  detailValue: {
    marginTop: 2,
    fontFamily: fonts.extraBold,
    fontSize: 15,
    color: colors.brandPrimary,
  },
  detailSub: {
    marginTop: 2,
    fontFamily: fonts.medium,
    fontSize: 12.5,
    color: colors.textSecondary,
  },
  expiryNote: {
    marginTop: 12,
    fontFamily: fonts.medium,
    fontSize: 12.5,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  errorText: {
    marginTop: 8,
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: '#DC2626',
    textAlign: 'center',
  },
  cta: { marginTop: 8 },
  ctaStack: { marginTop: 18, gap: 10 },
});
