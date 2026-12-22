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

const STATUS_LABELS: Record<string, string> = {
  RECEIVED: 'Received',
  UNDER_REVIEW: 'Under Review',
  RESOLVED: 'Resolved',
  APPEALED: 'Appealed',
  APPEAL_DECIDED: 'Appeal Decided',
};

export default function ReportStatusRoute() {
  const [reports, setReports] = useState<
    Awaited<ReturnType<typeof datingApi.getMySafetyReports>>
  >([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [expandedReportId, setExpandedReportId] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const items = await datingApi.getMySafetyReports();
      setReports(items);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not load your safety reports.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadReports();
    }, 0);
    return () => clearTimeout(t);
  }, [loadReports]);

  return (
    <LinearGradient colors={colors.canvasGradient} style={styles.root}>
      <ProfileBackground />
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} style={styles.backBtn}>
            <BackArrowIcon size={22} color={colors.brandPrimary} />
          </Pressable>
          <Text style={styles.title} testID="report-status-title">
            Safety Report Status
          </Text>
          <View style={{ width: 36 }} />
        </View>

        <ScrollView contentContainerStyle={styles.body}>
          {loading ? (
            <ActivityIndicator color={colors.brandPrimary} />
          ) : errorMsg ? (
            <View style={styles.card}>
              <Text style={styles.errorText}>{errorMsg}</Text>
              <Pressable onPress={() => void loadReports()} style={styles.primaryBtn}>
                <Text style={styles.primaryBtnText}>Retry</Text>
              </Pressable>
            </View>
          ) : reports.length === 0 ? (
            <View style={styles.card} testID="report-status-empty">
              <Text style={styles.cardTitle}>No reports submitted</Text>
              <Text style={styles.cardSub}>
                Any safety reports you submit will appear here with live review status.
              </Text>
            </View>
          ) : (
            reports.map((report) => (
              <View
                key={report.id}
                style={styles.card}
                testID={`report-status-card-${report.id}`}
              >
                <View style={styles.rowBetween}>
                  <Text style={styles.cardTitle}>{report.reason}</Text>
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>
                      {STATUS_LABELS[report.status] ?? report.status}
                    </Text>
                  </View>
                </View>
                {report.details ? (
                  <Text style={styles.cardSub}>{report.details}</Text>
                ) : null}
                {report.evidenceUrls.length > 0 ? (
                  <Text style={styles.metaText}>
                    Evidence attached: {report.evidenceUrls.length} file(s)
                  </Text>
                ) : null}
                {report.moderationDecision ? (
                  <Text style={styles.metaText}>
                    Outcome: {report.moderationDecision}
                  </Text>
                ) : null}
                <Text style={styles.metaText}>
                  Submitted {new Date(report.createdAt).toLocaleDateString()}
                </Text>
                <Pressable
                  onPress={() =>
                    setExpandedReportId((prev) => (prev === report.id ? null : report.id))
                  }
                  style={styles.timelineToggleBtn}
                  testID={`report-status-view-${report.id}`}
                >
                  <Text style={styles.timelineToggleText}>
                    {expandedReportId === report.id ? 'Hide Status' : 'View Status'}
                  </Text>
                </Pressable>
                {expandedReportId === report.id ? (
                  <View
                    style={styles.timelineBox}
                    testID={`report-status-timeline-${report.id}`}
                  >
                    <Text style={styles.timelineStep}>
                      • Received: {new Date(report.createdAt).toLocaleString()}
                    </Text>
                    <Text style={styles.timelineStep}>
                      • Under Review:{' '}
                      {report.reviewStartedAt
                        ? new Date(report.reviewStartedAt).toLocaleString()
                        : report.status === 'RECEIVED'
                          ? 'Waiting for moderator'
                          : report.resolvedAt
                            ? 'Completed'
                            : new Date(report.updatedAt).toLocaleString()}
                    </Text>
                    <Text style={styles.timelineStep}>
                      • Resolved:{' '}
                      {report.resolvedAt
                        ? new Date(report.resolvedAt).toLocaleString()
                        : (report.status === 'RESOLVED' ||
                              report.status === 'APPEALED' ||
                              report.status === 'APPEAL_DECIDED') &&
                            report.reviewedAt
                          ? new Date(report.reviewedAt).toLocaleString()
                          : 'Pending'}
                    </Text>
                  </View>
                ) : null}
              </View>
            ))
          )}

          <Pressable
            onPress={() => router.push('/support' as never)}
            style={styles.supportBtn}
            testID="report-status-support-btn"
          >
            <Text style={styles.supportBtnText}>Need help? Contact Support</Text>
          </Pressable>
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
  title: {
    fontFamily: fonts.extraBold,
    fontSize: 20,
    color: colors.brandPrimary,
  },
  body: { padding: 18, gap: 12 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: radii.card,
    padding: 16,
    gap: 6,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cardTitle: { fontFamily: fonts.bold, fontSize: 16, color: colors.brandPrimary },
  cardSub: { fontFamily: fonts.medium, fontSize: 13, color: colors.textSecondary },
  metaText: { fontFamily: fonts.medium, fontSize: 12, color: '#6B7280' },
  badge: {
    backgroundColor: '#F3E8FF',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  badgeText: { fontFamily: fonts.bold, fontSize: 11, color: colors.brandPrimary },
  errorText: { fontFamily: fonts.medium, fontSize: 13, color: '#B91C1C' },
  primaryBtn: {
    backgroundColor: colors.brandPrimary,
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
  },
  primaryBtnText: { fontFamily: fonts.bold, fontSize: 13, color: '#FFFFFF' },
  supportBtn: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D8B4FE',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  supportBtnText: { fontFamily: fonts.bold, fontSize: 14, color: colors.brandPrimary },
  timelineToggleBtn: {
    alignSelf: 'flex-start',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: '#FAF5FF',
    borderWidth: 1,
    borderColor: '#E9D5FF',
    marginTop: 4,
  },
  timelineToggleText: { fontFamily: fonts.bold, fontSize: 12, color: colors.brandPrimary },
  timelineBox: {
    marginTop: 6,
    padding: 10,
    borderRadius: 10,
    backgroundColor: '#F9FAFB',
    gap: 4,
  },
  timelineStep: { fontFamily: fonts.medium, fontSize: 12, color: '#374151' },
});
