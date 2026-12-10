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
  onSendMessage: (matchId: string) => void;
  onClose: () => void;
}

export function ProximityMatchModal({
  visible,
  matchId,
  partnerName,
  partnerPhotoUrl,
  myPhotoUrl,
  onSendMessage,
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
          <View style={styles.timerBadge}>
            <Text style={styles.timerText}>15-min first message window</Text>
          </View>

          <Text style={styles.title}>It's a Match!</Text>
          <Text style={styles.subtitle}>
            Both of you are interested. Chat is now unlocked.
          </Text>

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
              label="Send a message"
              onPress={() => onSendMessage(matchId)}
            />
            <Pressable onPress={onClose} style={styles.keepBtn}>
              <Text style={styles.keepText}>Keep browsing</Text>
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
  timerBadge: {
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: radii.pill,
    marginBottom: 10,
  },
  timerText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: '#B45309',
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
    marginBottom: 18,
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
