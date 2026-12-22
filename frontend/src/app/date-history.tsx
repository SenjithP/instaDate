import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ProfileBackground } from '../components/ProfileBackground';
import { BackArrowIcon } from '../components/aboutMe/AboutMeIcons';
import { datingApi } from '../services/datingApi';
import { colors, fonts, radii } from '../theme/tokens';

export default function DateHistoryRoute() {
  const [items, setItems] = useState<
    Awaited<ReturnType<typeof datingApi.getDateHistory>>
  >([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const list = await datingApi.getDateHistory();
      setItems(list);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to load date history.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadHistory();
    }, 0);
    return () => clearTimeout(t);
  }, [loadHistory]);

  return (
    <LinearGradient colors={colors.canvasGradient} style={styles.root}>
      <ProfileBackground />
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} style={styles.backBtn}>
            <BackArrowIcon size={22} color={colors.brandPrimary} />
          </Pressable>
          <Text style={styles.title} testID="date-history-title">
            Date History
          </Text>
          <View style={{ width: 36 }} />
        </View>

        <ScrollView contentContainerStyle={styles.body}>
          {loading ? (
            <ActivityIndicator color={colors.brandPrimary} />
          ) : errorMsg ? (
            <View style={styles.card}>
              <Text style={styles.errorText}>{errorMsg}</Text>
              <Pressable onPress={() => void loadHistory()} style={styles.primaryBtn}>
                <Text style={styles.primaryBtnText}>Retry</Text>
              </Pressable>
            </View>
          ) : items.length === 0 ? (
            <View style={styles.card} testID="date-history-empty">
              <Text style={styles.cardTitle}>No past dates yet</Text>
              <Text style={styles.cardSub}>
                Completed, cancelled, and expired dates will appear here.
              </Text>
            </View>
          ) : (
            items.map((item) => (
              <View
                key={item.planId}
                style={styles.card}
                testID={`date-history-card-${item.planId}`}
              >
                <View style={styles.rowBetween}>
                  <Text style={styles.cardTitle}>
                    {item.peerName} · {item.spotName}
                  </Text>
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>{item.status}</Text>
                  </View>
                </View>
                <Text style={styles.cardSub}>
                  {item.activity} ({item.budgetTier}) ·{' '}
                  {new Date(item.scheduledFor).toLocaleDateString()}
                </Text>

                <View style={styles.actionsRow}>
                  {item.canLeaveFeedback ? (
                    <Pressable
                      onPress={() =>
                        router.push(
                          `/date-feedback?dateId=${encodeURIComponent(item.dateId)}&peerName=${encodeURIComponent(item.peerName)}` as never
                        )
                      }
                      style={styles.primaryBtn}
                      testID={`date-history-feedback-${item.planId}`}
                    >
                      <Text style={styles.primaryBtnText}>Leave Feedback</Text>
                    </Pressable>
                  ) : item.myFeedbackSubmitted ? (
                    <Text style={styles.doneText}>Feedback submitted</Text>
                  ) : null}

                  <Pressable
                    onPress={() =>
                      router.push(
                        `/safety-center?reportUserId=${encodeURIComponent(item.peerUserId)}&reportPeerName=${encodeURIComponent(item.peerName)}&datePlanId=${encodeURIComponent(item.planId)}&matchId=${encodeURIComponent(item.matchId)}` as never
                      )
                    }
                    style={styles.reportBtn}
                    testID={`date-history-report-${item.planId}`}
                  >
                    <Text style={styles.reportBtnText}>Report</Text>
                  </Pressable>
                </View>
              </View>
            ))
          )}
        </ScrollView>
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  safeArea: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.85)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontFamily: fonts.extraBold, fontSize: 20, color: colors.brandPrimary },
  body: { padding: 18, gap: 12 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: radii.card,
    padding: 16,
    gap: 8,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  cardTitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.brandPrimary, flex: 1 },
  cardSub: { fontFamily: fonts.medium, fontSize: 13, color: colors.textSecondary },
  badge: {
    backgroundColor: '#F3E8FF',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  badgeText: { fontFamily: fonts.bold, fontSize: 11, color: colors.brandPrimary },
  actionsRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
  primaryBtn: {
    backgroundColor: colors.brandPrimary,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  primaryBtnText: { fontFamily: fonts.bold, fontSize: 12.5, color: '#FFFFFF' },
  reportBtn: {
    borderWidth: 1,
    borderColor: '#FECACA',
    backgroundColor: '#FEF2F2',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  reportBtnText: { fontFamily: fonts.bold, fontSize: 12.5, color: '#B91C1C' },
  doneText: { fontFamily: fonts.semiBold, fontSize: 12.5, color: '#065F46' },
  errorText: { fontFamily: fonts.medium, fontSize: 13, color: '#B91C1C' },
});
