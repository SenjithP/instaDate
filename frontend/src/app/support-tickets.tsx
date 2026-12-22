import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import {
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
import { EmptyState } from '../components/recovery/EmptyState';
import { ErrorState } from '../components/recovery/ErrorState';
import { LoadingState } from '../components/recovery/LoadingState';
import { useAccessibility } from '../providers/AccessibilityProvider';
import { supportApi, type SupportTicketItem } from '../services/supportApi';
import { colors, fonts, getAccessibleColors, scaleFont } from '../theme/tokens';

export default function SupportTicketsRoute() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { textScale, highContrast } = useAccessibility();
  const a11y = getAccessibleColors(highContrast);

  const [tickets, setTickets] = useState<SupportTicketItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadTickets = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await supportApi.listTickets();
      setTickets(res.tickets);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to load support tickets.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void supportApi
      .listTickets()
      .then((res) => {
        if (!active) return;
        setTickets(res.tickets);
        setErrorMsg(null);
      })
      .catch((err) => {
        if (!active) return;
        setErrorMsg(
          err instanceof Error ? err.message : 'Unable to load support tickets.'
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const isWide = width >= 600;
  const horizontalPadding = isWide
    ? Math.max(36, Math.round((width - 420) / 2))
    : 20;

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
          testID="support-tickets-back-btn"
        >
          <BackArrowIcon size={22} color={a11y.textPrimary} />
        </Pressable>
        <Text
          style={[styles.headerTitle, { fontSize: scaleFont(19, textScale), color: a11y.textPrimary }]}
          testID="support-tickets-title"
        >
          My Support Tickets
        </Text>
        <View style={styles.placeholder} />
      </View>

      <ScrollView
        style={styles.flex}
        contentContainerStyle={[
          styles.content,
          {
            paddingHorizontal: horizontalPadding,
            paddingBottom: Math.max(insets.bottom, 16) + 28,
          },
        ]}
      >
        <PrimaryGradientButton
          label="New Support Ticket"
          onPress={() => router.push('/support-ticket' as never)}
          testID="support-tickets-new-btn"
        />

        {errorMsg ? (
          <View testID="support-tickets-error">
            <ErrorState
              message={errorMsg}
              onRetry={() => void loadTickets()}
              onBack={() => router.back()}
              testID="support-tickets"
            />
          </View>
        ) : null}

        {loading ? (
          <LoadingState
            message="Loading support tickets..."
            testID="support-tickets-loading"
          />
        ) : tickets.length === 0 && !errorMsg ? (
          <EmptyState
            title="No support tickets yet"
            description="Submit a ticket anytime and track its status here."
            testID="support-tickets-empty"
          />
        ) : (
          tickets.map((t) => (
            <View
              key={t.id}
              style={[styles.card, { backgroundColor: a11y.cardBackground, borderColor: a11y.cardBorder }]}
              testID={`support-ticket-item-${t.id}`}
            >
              <View style={styles.rowHeader}>
                <Text style={[styles.cardTitle, { fontSize: scaleFont(14, textScale), color: a11y.textPrimary }]}>
                  {t.category}
                </Text>
                <View style={styles.badge}>
                  <Text style={[styles.badgeText, { fontSize: scaleFont(11, textScale) }]}>
                    {t.status}
                  </Text>
                </View>
              </View>
              <Text style={[styles.cardSub, { fontSize: scaleFont(13, textScale), color: a11y.textSecondary }]}>
                {t.message}
              </Text>
              <Text style={[styles.metaText, { fontSize: scaleFont(11.5, textScale), color: a11y.textSecondary }]}>
                Ticket #{t.id} · {new Date(t.createdAt).toLocaleDateString()}
              </Text>
            </View>
          ))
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
    paddingBottom: 10,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.86)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontFamily: fonts.bold },
  placeholder: { width: 36 },
  content: { paddingTop: 8, gap: 12 },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    gap: 8,
  },
  rowHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  cardTitle: { fontFamily: fonts.bold },
  cardSub: { fontFamily: fonts.medium, lineHeight: 19 },
  metaText: { fontFamily: fonts.medium },
  badge: {
    backgroundColor: '#F3E8FF',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  badgeText: { fontFamily: fonts.bold, color: colors.brandPrimary },
  errorBox: {
    backgroundColor: '#FEF2F2',
    borderRadius: 12,
    padding: 12,
    gap: 6,
  },
  errorText: { fontFamily: fonts.semiBold, color: '#991B1B' },
  retryText: { fontFamily: fonts.bold },
});
