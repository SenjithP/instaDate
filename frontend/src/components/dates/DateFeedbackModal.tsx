import { LinearGradient } from 'expo-linear-gradient';
import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { datingApi } from '../../services/datingApi';
import { colors, fonts } from '../../theme/tokens';
import { MediaPromptsBackground } from '../MediaPromptsBackground';
import { PrimaryGradientButton } from '../PrimaryGradientButton';
import { BackArrowIcon } from '../aboutMe/AboutMeIcons';
import { SelectablePillChip } from '../aboutMe/SelectablePillChip';

interface DateFeedbackModalProps {
  visible: boolean;
  dateId: string | null;
  onClose: () => void;
}

const MEET_AGAIN_OPTIONS = ['Yes', 'Maybe', 'No'] as const;
const VIBE_OPTIONS = ['Respectful', 'Fun', 'Great listener', 'Authentic'] as const;

export function DateFeedbackModal({
  visible,
  dateId,
  onClose,
}: DateFeedbackModalProps) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [meetAgain, setMeetAgain] = useState<'Yes' | 'Maybe' | 'No'>('Yes');
  const [vibeRating, setVibeRating] = useState<string>('Fun');
  const [submitting, setSubmitting] = useState(false);

  const isWide = width >= 600;
  const horizontalPadding = isWide
    ? Math.max(36, Math.round((width - 420) / 2))
    : 22;

  const handleSubmit = async () => {
    if (!dateId || submitting) {
      onClose();
      return;
    }
    setSubmitting(true);
    try {
      await datingApi.submitDateFeedback(dateId, {
        wouldMeetAgain: meetAgain === 'Yes',
        vibeRating,
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <LinearGradient
        colors={colors.canvasGradient}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={styles.root}
      >
        <MediaPromptsBackground topSparkleOffset={insets.top + 16} />

        <View
          style={[
            styles.topBar,
            {
              paddingTop: insets.top + 10,
              paddingHorizontal: horizontalPadding,
            },
          ]}
        >
          <Pressable onPress={onClose} style={styles.backBtn} hitSlop={10}>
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
              paddingBottom: Math.max(insets.bottom, 20) + 20,
            },
          ]}
        >
          <View>
            <Text style={styles.title}>How was the date?</Text>
            <Text style={styles.subtitle}>Only you see this.</Text>

            <View style={styles.section}>
              <Text style={styles.question}>1. Would you meet again?</Text>
              <View style={styles.chipsRow}>
                {MEET_AGAIN_OPTIONS.map((opt) => (
                  <SelectablePillChip
                    key={opt}
                    label={opt}
                    selected={meetAgain === opt}
                    onPress={() => setMeetAgain(opt)}
                    style={styles.flexChip}
                  />
                ))}
              </View>
            </View>

            <View style={styles.section}>
              <Text style={styles.question}>2. They felt...</Text>
              <View style={styles.chipsWrap}>
                {VIBE_OPTIONS.map((vibe) => (
                  <SelectablePillChip
                    key={vibe}
                    label={vibe}
                    selected={vibeRating === vibe}
                    onPress={() => setVibeRating(vibe)}
                    style={styles.halfChip}
                  />
                ))}
              </View>
            </View>
          </View>

          <PrimaryGradientButton
            label="Submit"
            onPress={() => void handleSubmit()}
            isLoading={submitting}
          />
        </ScrollView>
      </LinearGradient>
    </Modal>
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
    paddingTop: 12,
  },
  title: {
    fontFamily: fonts.extraBold,
    fontSize: 27,
    color: colors.brandPrimary,
    textAlign: 'center',
  },
  subtitle: {
    marginTop: 6,
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  section: {
    marginTop: 24,
  },
  question: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.brandPrimary,
    marginBottom: 10,
  },
  chipsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  flexChip: {
    flex: 1,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  halfChip: {
    width: '48%',
  },
});
