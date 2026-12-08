import { LinearGradient } from 'expo-linear-gradient';
import React, { useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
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

interface QuickCheckInModalProps {
  visible: boolean;
  dateId: string | null;
  onClose: () => void;
}

const OPTIONS: Array<{
  status: 'GOING_GREAT' | 'NEED_A_CALL' | 'SOS';
  title: string;
  subtitle: string;
}> = [
  {
    status: 'GOING_GREAT',
    title: 'All good',
    subtitle: 'Keep enjoying your date',
  },
  {
    status: 'NEED_A_CALL',
    title: 'Need a call',
    subtitle: "We'll ring you with a fake call",
  },
  {
    status: 'SOS',
    title: 'Need help',
    subtitle: 'Share location and alert contacts',
  },
];

export function QuickCheckInModal({
  visible,
  dateId,
  onClose,
}: QuickCheckInModalProps) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [selected, setSelected] = useState<'GOING_GREAT' | 'NEED_A_CALL' | 'SOS'>('GOING_GREAT');
  const [submitting, setSubmitting] = useState(false);

  const isWide = width >= 600;
  const horizontalPadding = isWide
    ? Math.max(36, Math.round((width - 420) / 2))
    : 22;

  const handleDone = async () => {
    if (!dateId || submitting) {
      onClose();
      return;
    }
    setSubmitting(true);
    try {
      const res = await datingApi.submitCheckIn(dateId, selected);
      if (res.urgent) {
        Alert.alert(
          'Safety Alert Sent',
          selected === 'SOS'
            ? 'Your trusted contacts have been alerted.'
            : 'Safety check-in logged. Your fake call / alert has been triggered.'
        );
      }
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

        <View
          style={[
            styles.content,
            {
              paddingHorizontal: horizontalPadding,
              paddingBottom: Math.max(insets.bottom, 20) + 20,
            },
          ]}
        >
          <View>
            <Text style={styles.title}>Quick check-in</Text>
            <Text style={styles.subtitle}>How is your date going?</Text>

            <View style={styles.cards}>
              {OPTIONS.map((opt) => {
                const active = selected === opt.status;
                return (
                  <Pressable
                    key={opt.status}
                    onPress={() => setSelected(opt.status)}
                    style={[
                      styles.optionCard,
                      active && styles.optionCardActive,
                      opt.status === 'SOS' && styles.optionCardDanger,
                    ]}
                  >
                    <Text style={styles.optionTitle}>{opt.title}</Text>
                    <Text style={styles.optionSub}>{opt.subtitle}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <PrimaryGradientButton
            label="Done"
            onPress={() => void handleDone()}
            isLoading={submitting}
          />
        </View>
      </LinearGradient>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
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
    flex: 1,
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
  cards: {
    marginTop: 26,
    gap: 12,
  },
  optionCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderRadius: 18,
    borderWidth: 1.4,
    borderColor: '#E2C9F9',
    paddingHorizontal: 16,
    paddingVertical: 16,
  },
  optionCardActive: {
    borderColor: colors.brandPrimary,
    backgroundColor: '#F3E7FE',
  },
  optionCardDanger: {
    borderColor: '#FECDD3',
  },
  optionTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.brandPrimary,
  },
  optionSub: {
    marginTop: 3,
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.textSecondary,
  },
});
