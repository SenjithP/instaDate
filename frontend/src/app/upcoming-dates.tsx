import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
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
import { BackArrowIcon } from '../components/aboutMe/AboutMeIcons';
import { datingApi, type UpcomingDateItem } from '../services/datingApi';
import { getConnectedSocket } from '../services/socketClient';
import { colors, fonts } from '../theme/tokens';

export default function UpcomingDatesRoute() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [plans, setPlans] = useState<UpcomingDateItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const loadSeqRef = useRef(0);
  const wasDisconnectedRef = useRef(false);

  const isWide = width >= 600;
  const horizontalPadding = isWide
    ? Math.max(36, Math.round((width - 420) / 2))
    : 22;

  const loadUpcoming = useCallback(async (options?: { silent?: boolean }) => {
    const seq = ++loadSeqRef.current;
    if (!options?.silent) {
      setLoading(true);
    }
    setError(null);
    try {
      const res = await datingApi.getUpcomingDates();
      if (seq !== loadSeqRef.current) return;
      const sorted = [...(res.dates ?? [])].sort(
        (a, b) =>
          new Date(a.scheduledFor).getTime() -
          new Date(b.scheduledFor).getTime()
      );
      setPlans(sorted);
    } catch (err) {
      if (seq !== loadSeqRef.current) return;
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'Unable to load upcoming dates right now.'
      );
    } finally {
      if (seq === loadSeqRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadUpcoming();
    }, 0);
    return () => clearTimeout(t);
  }, [loadUpcoming]);

  useFocusEffect(
    useCallback(() => {
      void loadUpcoming({ silent: true });
    }, [loadUpcoming])
  );

  useEffect(() => {
    let mounted = true;
    let cleanup: (() => void) | undefined;

    async function subscribe() {
      const sock = await getConnectedSocket();
      if (!sock || !mounted) return;
      const onDateUpdate = () => {
        void loadUpcoming({ silent: true });
      };
      const onDisconnect = () => {
        wasDisconnectedRef.current = true;
      };
      const onConnect = () => {
        if (wasDisconnectedRef.current) {
          wasDisconnectedRef.current = false;
          void loadUpcoming({ silent: true });
        }
      };
      sock.on('date_invite_updated', onDateUpdate);
      sock.on('disconnect', onDisconnect);
      sock.on('connect', onConnect);
      cleanup = () => {
        sock.off('date_invite_updated', onDateUpdate);
        sock.off('disconnect', onDisconnect);
        sock.off('connect', onConnect);
      };
    }

    void subscribe();
    return () => {
      mounted = false;
      cleanup?.();
    };
  }, [loadUpcoming]);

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
          hitSlop={10}
          style={styles.backButton}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          testID="upcoming-dates-back"
        >
          <BackArrowIcon size={22} color={colors.brandPrimary} />
        </Pressable>
        <View style={styles.topActionsRow}>
          <Pressable
            onPress={() => router.push('/help-center' as never)}
            style={styles.topActionBtn}
            testID="upcoming-dates-help"
          >
            <Text style={styles.topActionBtnText}>Help</Text>
          </Pressable>
          <Pressable
            onPress={() => router.replace('/(tabs)' as never)}
            style={styles.topActionBtn}
            testID="upcoming-dates-exit"
          >
            <Text style={styles.topActionBtnText}>Exit</Text>
          </Pressable>
        </View>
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
        <Text style={styles.title} testID="upcoming-dates-title">
          Upcoming Dates
        </Text>
        <Text style={styles.subtitle}>
          Your planned and confirmed local dates
        </Text>
        <Pressable
          onPress={() => router.push('/date-history' as never)}
          style={[styles.secondaryBtn, { alignSelf: 'flex-start', marginTop: 8 }]}
          testID="upcoming-date-history-btn"
        >
          <Text style={styles.secondaryBtnText}>View Date History</Text>
        </Pressable>

        {loading ? (
          <ActivityIndicator
            size="large"
            color={colors.brandPrimary}
            style={{ marginTop: 28 }}
          />
        ) : error ? (
          <View style={styles.card} testID="upcoming-dates-error">
            <Text style={styles.emptyText}>{error}</Text>
            <Pressable
              onPress={() => void loadUpcoming()}
              style={styles.primaryBtn}
              testID="upcoming-dates-retry"
            >
              <Text style={styles.primaryBtnText}>Retry</Text>
            </Pressable>
          </View>
        ) : plans.length === 0 ? (
          <View style={styles.card} testID="upcoming-dates-empty">
            <Text style={styles.emptyTitle}>No upcoming dates yet</Text>
            <Text style={styles.emptyText}>
              You have no planned or confirmed dates right now. Check your existing chats or browse nearby.
            </Text>
            <Pressable
              onPress={() => router.push('/(tabs)/chats' as never)}
              style={styles.primaryBtn}
              testID="upcoming-dates-existing-chats"
            >
              <Text style={styles.primaryBtnText}>Existing chats</Text>
            </Pressable>
            <Pressable
              onPress={() => router.push('/explore' as never)}
              style={styles.secondaryBtn}
              testID="upcoming-dates-explore"
            >
              <Text style={styles.secondaryBtnText}>Back to Explore</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.list}>
            {plans.map((item) => (
              <View key={item.dateId} style={styles.card}>
                <Text style={styles.planTitle}>
                  {item.peer.name} · {item.venue.name}
                </Text>
                <Text style={styles.planMeta}>
                  {item.bothApproved ? 'Both Approved' : 'Pending Response'}
                  {item.dateModeActive ? ' · Date Mode Active' : ''}
                  {' · '}
                  {new Date(item.scheduledFor).toLocaleString()}
                </Text>
                <Text style={styles.planMeta}>
                  {[item.activity, item.budgetTier, item.venue.address]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
                <Pressable
                  onPress={() =>
                    router.push(
                      item.bothApproved
                        ? (`/date-confirmed?dateId=${encodeURIComponent(item.dateId)}&matchId=${encodeURIComponent(item.matchId)}` as never)
                        : (`/chat/${encodeURIComponent(item.matchId)}` as never)
                    )
                  }
                  style={styles.primaryBtn}
                  testID={`upcoming-date-view-${item.dateId}`}
                >
                  <Text style={styles.primaryBtnText}>View plan</Text>
                </Pressable>
                <Pressable
                  onPress={() =>
                    router.push(
                      `/counter-proposal?dateId=${encodeURIComponent(item.dateId)}&matchId=${encodeURIComponent(item.matchId)}` as never
                    )
                  }
                  style={styles.secondaryBtn}
                  testID={`upcoming-date-reschedule-${item.dateId}`}
                >
                  <Text style={styles.secondaryBtnText}>Reschedule</Text>
                </Pressable>
              </View>
            ))}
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
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 6,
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
  topActionsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  topActionBtn: {
    backgroundColor: 'rgba(255, 255, 255, 0.88)',
    borderWidth: 1,
    borderColor: '#E2C9F9',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  topActionBtnText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.brandPrimary,
  },
  content: {
    flexGrow: 1,
    paddingTop: 10,
  },
  title: {
    fontFamily: fonts.extraBold,
    fontSize: 27,
    color: colors.brandPrimary,
    textAlign: 'center',
  },
  subtitle: {
    marginTop: 4,
    fontFamily: fonts.medium,
    fontSize: 13.5,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: 20,
  },
  list: {
    gap: 12,
  },
  card: {
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: '#E2C9F9',
    gap: 10,
  },
  planTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.brandPrimary,
  },
  planMeta: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.textSecondary,
  },
  emptyTitle: {
    fontFamily: fonts.extraBold,
    fontSize: 17,
    color: colors.brandPrimary,
    textAlign: 'center',
  },
  emptyText: {
    fontFamily: fonts.medium,
    fontSize: 13.5,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  primaryBtn: {
    backgroundColor: colors.brandPrimary,
    borderRadius: 999,
    paddingVertical: 11,
    alignItems: 'center',
  },
  primaryBtnText: {
    fontFamily: fonts.bold,
    fontSize: 13.5,
    color: '#FFFFFF',
  },
  secondaryBtn: {
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    borderWidth: 1,
    borderColor: '#E2C9F9',
    borderRadius: 999,
    paddingVertical: 11,
    alignItems: 'center',
  },
  secondaryBtnText: {
    fontFamily: fonts.bold,
    fontSize: 13.5,
    color: colors.brandPrimary,
  },
});
