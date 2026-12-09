import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MediaPromptsBackground } from '../components/MediaPromptsBackground';
import { PrimaryGradientButton } from '../components/PrimaryGradientButton';
import { BackArrowIcon } from '../components/aboutMe/AboutMeIcons';
import { SelectablePillChip } from '../components/aboutMe/SelectablePillChip';
import { datingApi } from '../services/datingApi';
import { colors, fonts } from '../theme/tokens';

const REASONS = ['Fake profile', 'Rude', 'Unsafe', 'Spam', 'Other'] as const;

export default function ReportBlockRoute() {
  const { targetUserId: rawTargetUserId, userId } = useLocalSearchParams<{
    targetUserId?: string;
    userId?: string;
  }>();
  const targetUserId = rawTargetUserId ?? userId;
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();

  const [reason, setReason] = useState<(typeof REASONS)[number]>('Fake profile');
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const isWide = width >= 600;
  const horizontalPadding = isWide
    ? Math.max(36, Math.round((width - 420) / 2))
    : 22;

  const handleSubmit = async () => {
    if (!targetUserId || submitting) return;
    setSubmitting(true);
    try {
      await datingApi.reportAndBlock({
        targetUserId,
        reason,
        ...(details.trim() ? { details: details.trim() } : {}),
        blockUser: true,
      });
      Alert.alert(
        'Reported & Blocked',
        'This person has been hidden from your Discover, Likes, and Chats.'
      );
      router.replace('/(tabs)');
    } catch (err) {
      Alert.alert(
        'Report failed',
        err instanceof Error ? err.message : 'Unable to submit report.'
      );
    } finally {
      setSubmitting(false);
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
          <Text style={styles.title}>Report or block</Text>

          <View style={styles.section}>
            <Text style={styles.label}>1. Reason</Text>
            <View style={styles.chipsWrap}>
              {REASONS.map((r) => (
                <SelectablePillChip
                  key={r}
                  label={r}
                  selected={reason === r}
                  onPress={() => setReason(r)}
                  style={styles.chip}
                />
              ))}
            </View>
          </View>

          <View style={styles.section}>
            <Text style={styles.label}>2. Details (optional)</Text>
            <TextInput
              value={details}
              onChangeText={setDetails}
              placeholder="What happened?"
              placeholderTextColor="#9A71C4"
              multiline
              maxLength={500}
              style={styles.textArea}
            />
          </View>
        </View>

        <PrimaryGradientButton
          label="Submit"
          onPress={() => void handleSubmit()}
          isLoading={submitting}
          disabled={!targetUserId || submitting}
          isDisabledStyle={!targetUserId}
        />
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
    paddingTop: 10,
  },
  title: {
    fontFamily: fonts.extraBold,
    fontSize: 27,
    color: colors.brandPrimary,
    textAlign: 'center',
    marginBottom: 20,
  },
  section: { marginBottom: 20 },
  label: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.brandPrimary,
    marginBottom: 10,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    minWidth: '47%',
    flexGrow: 1,
  },
  textArea: {
    minHeight: 110,
    borderRadius: 18,
    borderWidth: 1.2,
    borderColor: '#E2C9F9',
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    padding: 14,
    textAlignVertical: 'top',
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.textPrimary,
  },
});
