import React, { useEffect } from 'react';
import {
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { colors, fonts, radii, shadows } from '../../theme/tokens';
import { PrimaryGradientButton } from '../PrimaryGradientButton';
import { ResponsiveContainer } from '../ui/ResponsiveContainer';

interface ProximityMatchModalProps {
  visible: boolean;
  matchId: string | null;
  partnerName: string;
  partnerPhotoUrl?: string | null;
  myPhotoUrl?: string | null;
  sharedInterests?: string[];
  onSendMessage: (matchId: string) => void;
  onMeetNow?: (matchId: string) => void;
  onClose: () => void;
}

export function ProximityMatchModal({
  visible,
  matchId,
  partnerName,
  partnerPhotoUrl,
  myPhotoUrl,
  sharedInterests = [],
  onSendMessage,
  onMeetNow,
  onClose,
}: ProximityMatchModalProps) {
  const reducedMotion = useReducedMotion();
  const scale = useSharedValue(reducedMotion ? 1 : 0.8);

  useEffect(() => {
    if (visible) {
      scale.value = reducedMotion ? 1 : withSpring(1, { damping: 12, stiffness: 150 });
    } else if (!reducedMotion) {
      scale.value = 0.8;
    }
  }, [visible, reducedMotion, scale]);

  const cardStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  if (!matchId) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <ResponsiveContainer maxWidth={440}>
        <Animated.View style={[styles.card, shadows.floating, cardStyle]}>
          <Text style={styles.title}>It&apos;s a Match!</Text>
          {sharedInterests.length > 0 ? (
            <>
              <Text style={styles.subtitle}>
                You both share interests in:
              </Text>
              <View style={styles.interestsRow}>
                {sharedInterests.slice(0, 3).map((interest) => (
                  <View key={interest} style={styles.interestBadge}>
                    <Text style={styles.interestText}>{interest}</Text>
                  </View>
                ))}
              </View>
            </>
          ) : (
            <Text style={styles.noiInterests}>
              You &amp; {partnerName} matched! Start chatting or meet up whenever you&apos;re ready.
            </Text>
          )}

          <View style={styles.avatarsRow}>
            {myPhotoUrl ? (
              <Image source={{ uri: myPhotoUrl }} style={styles.avatar} />
            ) : (
              <View style={[styles.avatar, styles.avatarPlaceholder]}>
                <Text style={styles.avatarText}>You</Text>
              </View>
            )}
            {partnerPhotoUrl ? (
              <Image source={{ uri: partnerPhotoUrl }} style={styles.avatar} />
            ) : (
              <View style={[styles.avatar, styles.avatarPlaceholder]}>
                <Text style={styles.avatarText}>
                  {partnerName.slice(0, 1).toUpperCase()}
                </Text>
              </View>
            )}
          </View>

          <View style={styles.privacyBox}>
            <Text style={styles.privacyText}>
              Your location stays private until you both choose to share it.
            </Text>
          </View>

          <View style={styles.actions}>
            <PrimaryGradientButton
              label="Open Chat"
              onPress={() => onSendMessage(matchId)}
            />
            {onMeetNow ? (
              <Pressable
                onPress={() => onMeetNow(matchId)}
                style={styles.meetNowBtn}
                accessibilityRole="button"
              >
                <Text style={styles.meetNowText}>Meet Now</Text>
              </Pressable>
            ) : null}
            <Pressable onPress={onClose} style={styles.keepBtn}>
              <Text style={styles.keepText}>Dismiss</Text>
            </Pressable>
          </View>
        </Animated.View>
        </ResponsiveContainer>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.backdropModal,
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: radii.modal,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.borderSheet,
  },
  title: {
    fontFamily: fonts.extraBold,
    fontSize: 28,
    color: colors.brandPrimary,
    marginBottom: 6,
  },
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: 12,
  },
  interestsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    marginBottom: 16,
    gap: 8,
  },
  interestBadge: {
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: '#C7D2FE',
  },
  interestText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.brandPrimary,
  },
  noiInterests: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: 16,
  },
  avatarsRow: {
    flexDirection: 'row',
    gap: 14,
    marginBottom: 18,
  },
  avatar: {
    width: 82,
    height: 82,
    borderRadius: 41,
    borderWidth: 3,
    borderColor: colors.brandPrimary,
  },
  avatarPlaceholder: {
    backgroundColor: colors.surfaceSelectedBand,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: {
    fontFamily: fonts.extraBold,
    fontSize: 20,
    color: colors.brandPrimary,
  },
  privacyBox: {
    backgroundColor: '#ECFDF5',
    borderRadius: radii.md,
    padding: 12,
    marginBottom: 18,
    width: '100%',
  },
  privacyText: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    color: '#065F46',
    textAlign: 'center',
  },
  actions: {
    width: '100%',
    gap: 10,
  },
  meetNowBtn: {
    width: '100%',
    height: 46,
    borderRadius: radii.pill,
    borderWidth: 1.5,
    borderColor: colors.brandPrimary,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  meetNowText: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.brandPrimary,
  },
  keepBtn: {
    alignItems: 'center',
    paddingVertical: 10,
  },
  keepText: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.textMuted,
  },
});
