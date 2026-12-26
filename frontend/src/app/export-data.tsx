import { LinearGradient } from 'expo-linear-gradient';
import * as FileSystem from 'expo-file-system/legacy';
import { router } from 'expo-router';
import * as Sharing from 'expo-sharing';
import React, { useEffect, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MediaPromptsBackground } from '../components/MediaPromptsBackground';
import { PrimaryGradientButton } from '../components/PrimaryGradientButton';
import { ReauthModal } from '../components/ReauthModal';
import { BackArrowIcon } from '../components/aboutMe/AboutMeIcons';
import { useAccessibility } from '../providers/AccessibilityProvider';
import { proximityApi, type DataExportStatus } from '../services/proximityApi';
import { colors, fonts, getAccessibleColors, scaleFont } from '../theme/tokens';

export default function ExportDataRoute() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { textScale, highContrast } = useAccessibility();
  const a11y = getAccessibleColors(highContrast);
  const [showReauth, setShowReauth] = useState(false);
  const [exportStatus, setExportStatus] = useState<DataExportStatus | null>(null);
  const [downloadedJson, setDownloadedJson] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const exportId = exportStatus?.exportId;
    const status = exportStatus?.status;
    if (!exportId || (status !== 'PENDING' && status !== 'PROCESSING')) {
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      void proximityApi
        .getDataExportStatus(exportId)
        .then((next) => {
          if (!cancelled) {
            setExportStatus(next);
          }
        })
        .catch(() => {
          // Keep current state; user can still tap Refresh Status.
        });
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [exportStatus?.exportId, exportStatus?.status]);

  const isWide = width >= 600;
  const horizontalPadding = isWide
    ? Math.max(36, Math.round((width - 420) / 2))
    : 20;

  const handleRequestWithToken = async (reauthToken: string) => {
    setShowReauth(false);
    if (busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await proximityApi.requestDataExport(reauthToken);
      setExportStatus(res);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to request data export.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleRefreshStatus = async () => {
    if (!exportStatus || busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await proximityApi.getDataExportStatus(exportStatus.exportId);
      setExportStatus(res);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to refresh export status.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDownload = async () => {
    if (!exportStatus || busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const data = await proximityApi.downloadDataExport(exportStatus.exportId);
      const formatted = JSON.stringify(data, null, 2);
      setDownloadedJson(formatted);
      if (Platform.OS === 'web' && typeof document !== 'undefined' && typeof URL.createObjectURL === 'function') {
        const blob = new Blob([formatted], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `purpleflag-export-${exportStatus.exportId}.json`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
      } else if (Platform.OS !== 'web') {
        const cacheDir = FileSystem.cacheDirectory ?? FileSystem.documentDirectory;
        if (cacheDir) {
          const fileUri = `${cacheDir}purpleflag-export-${exportStatus.exportId}.json`;
          try {
            await FileSystem.writeAsStringAsync(fileUri, formatted, {
              encoding: FileSystem.EncodingType.UTF8,
            });
            const canShare = await Sharing.isAvailableAsync();
            if (canShare) {
              await Sharing.shareAsync(fileUri, {
                mimeType: 'application/json',
                dialogTitle: `PurpleFlag Data Export (${exportStatus.exportId})`,
                UTI: 'public.json',
              });
            } else {
              await Share.share({
                title: `PurpleFlag Data Export (${exportStatus.exportId})`,
                url: fileUri,
                message: formatted,
              });
            }
          } finally {
            await FileSystem.deleteAsync(fileUri, { idempotent: true }).catch(() => {});
          }
        } else {
          await Share.share({
            title: `PurpleFlag Data Export (${exportStatus.exportId})`,
            message: formatted,
          });
        }
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to download data export.'
      );
    } finally {
      setBusy(false);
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
          testID="export-data-back-btn"
        >
          <BackArrowIcon size={22} color={colors.brandPrimary} />
        </Pressable>
        <Text
          style={[
            styles.headerTitle,
            { fontSize: scaleFont(19, textScale), color: a11y.textPrimary },
          ]}
          testID="export-data-title"
        >
          Export My Data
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
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Download Your Account Data</Text>
          <Text style={styles.cardSub}>
            Request a copy of your profile, prompts, settings, and trusted
            contacts. Download links expire after 7 days and require fresh
            identity confirmation.
          </Text>

          {errorMsg ? (
            <Text style={styles.errorText} testID="export-error-text">
              {errorMsg}
            </Text>
          ) : null}

          <PrimaryGradientButton
            label={busy ? 'Processing...' : 'Request Data Export'}
            onPress={() => setShowReauth(true)}
            disabled={busy}
            isLoading={busy}
            testID="export-request-btn"
          />
        </View>

        {exportStatus ? (
          <View style={styles.card} testID="export-status-card">
            <Text style={styles.cardTitle}>
              Status: {exportStatus.status}
            </Text>
            <Text style={styles.cardSub}>
              Expires: {new Date(exportStatus.expiresAt).toLocaleString()}
            </Text>
            <View style={styles.actionsRow}>
              <Pressable
                onPress={() => void handleRefreshStatus()}
                style={styles.secondaryBtn}
                testID="export-refresh-btn"
              >
                <Text style={styles.secondaryText}>Refresh Status</Text>
              </Pressable>
              {exportStatus.status === 'READY' ? (
                <Pressable
                  onPress={() => void handleDownload()}
                  style={styles.primaryBtn}
                  testID="export-download-btn"
                >
                  <Text style={styles.primaryText}>Download JSON</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        ) : null}

        {downloadedJson ? (
          <View style={styles.card} testID="export-preview-card">
            <Text style={styles.cardTitle}>Export Ready</Text>
            <Text style={styles.monoPreview} numberOfLines={12}>
              {downloadedJson}
            </Text>
          </View>
        ) : null}
      </ScrollView>

      <ReauthModal
        visible={showReauth}
        action="EXPORT_DATA"
        title="Confirm Identity"
        subtitle="Verify your identity to request a personal data export."
        onCancel={() => setShowReauth(false)}
        onSuccess={(token) => void handleRequestWithToken(token)}
      />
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
  headerTitle: { fontFamily: fonts.bold, fontSize: 18, color: colors.brandPrimary },
  placeholder: { width: 36 },
  content: { paddingTop: 6, gap: 12 },
  card: {
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#EDE2FA',
    padding: 16,
    gap: 10,
  },
  cardTitle: { fontFamily: fonts.bold, fontSize: 16, color: colors.textPrimary },
  cardSub: { fontFamily: fonts.medium, fontSize: 13, color: colors.textSecondary },
  errorText: { fontFamily: fonts.semiBold, fontSize: 12, color: '#B91C1C' },
  actionsRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  secondaryBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#F5ECFF',
    alignItems: 'center',
  },
  secondaryText: { fontFamily: fonts.bold, fontSize: 13, color: colors.brandPrimary },
  primaryBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: colors.brandPrimary,
    alignItems: 'center',
  },
  primaryText: { fontFamily: fonts.bold, fontSize: 13, color: '#FFFFFF' },
  monoPreview: { fontFamily: fonts.medium, fontSize: 11, color: colors.textSecondary },
});
