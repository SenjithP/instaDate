import React from 'react';
import {
  Image,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  FadeIn,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import type { MediaItemPayload, MediaType } from '../schemas/mediaPromptsSchema';
import { colors, fonts } from '../theme/tokens';
import {
  CameraOutlineIcon,
  CloseSmallIcon,
} from './MediaPromptsIcons';

export interface MediaSlotState {
  slotIndex: 0 | 1 | 2 | 3;
  status: 'empty' | 'uploading' | 'uploaded' | 'error';
  localUri?: string;
  fingerprint?: string;
  mediaType?: MediaType;
  progress: number;
  errorMessage?: string;
  uploaded?: MediaItemPayload;
}

interface MediaUploadSlotProps {
  slot: MediaSlotState;
  onPressSlot: (slotIndex: 0 | 1 | 2 | 3) => void;
  onRemove: (slotIndex: 0 | 1 | 2 | 3) => void;
  onRetry: (slotIndex: 0 | 1 | 2 | 3) => void;
}

const RING_SIZE = 40;
const RING_STROKE = 3.5;
const RING_RADIUS = (RING_SIZE - RING_STROKE) / 2;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export function MediaUploadSlot({
  slot,
  onPressSlot,
  onRemove,
  onRetry,
}: MediaUploadSlotProps) {
  const reducedMotion = useReducedMotion();
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const handlePressIn = () => {
    if (reducedMotion || slot.status === 'uploading') return;
    scale.set(withSpring(0.94, { damping: 18, stiffness: 320 }));
  };

  const handlePressOut = () => {
    if (reducedMotion) return;
    scale.set(withSpring(1, { damping: 16, stiffness: 280 }));
  };

  const previewUri = slot.localUri ?? slot.uploaded?.url;
  const dashOffset =
    RING_CIRCUMFERENCE * (1 - Math.min(1, Math.max(0, slot.progress)));

  return (
    <Animated.View style={[styles.container, animatedStyle]}>
      <Pressable
        onPress={() => {
          if (slot.status === 'error') {
            onRetry(slot.slotIndex);
            return;
          }
          if (slot.status !== 'uploading') {
            onPressSlot(slot.slotIndex);
          }
        }}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        accessibilityRole="button"
        accessibilityLabel={`Photo slot ${slot.slotIndex + 1}`}
        accessibilityHint="Opens photo library or photo options"
        style={[
          styles.slotBox,
          slot.status === 'uploaded' && styles.slotUploaded,
          slot.status === 'error' && styles.slotError,
        ]}
      >
        {previewUri ? (
          <Animated.View
            entering={reducedMotion ? undefined : FadeIn.duration(220)}
            style={StyleSheet.absoluteFill}
          >
            <Image
              source={{ uri: previewUri }}
              style={styles.previewImage}
              resizeMode="cover"
            />
            {slot.slotIndex === 0 && slot.status === 'uploaded' && (
              <View style={styles.mainBadge}>
                <Text style={styles.mainBadgeText}>Main</Text>
              </View>
            )}
          </Animated.View>
        ) : (
          <View style={styles.placeholderIcon}>
            <CameraOutlineIcon size={26} color={colors.brandPrimary} />
          </View>
        )}

        {/* Live upload progress ring overlay */}
        {slot.status === 'uploading' && (
          <View style={styles.progressOverlay}>
            <Svg width={RING_SIZE} height={RING_SIZE}>
              <Circle
                cx={RING_SIZE / 2}
                cy={RING_SIZE / 2}
                r={RING_RADIUS}
                stroke={colors.slotProgressTrack}
                strokeWidth={RING_STROKE}
                fill="none"
              />
              <Circle
                cx={RING_SIZE / 2}
                cy={RING_SIZE / 2}
                r={RING_RADIUS}
                stroke={colors.white}
                strokeWidth={RING_STROKE}
                strokeDasharray={`${RING_CIRCUMFERENCE} ${RING_CIRCUMFERENCE}`}
                strokeDashoffset={dashOffset}
                strokeLinecap="round"
                fill="none"
                rotation="-90"
                origin={`${RING_SIZE / 2}, ${RING_SIZE / 2}`}
              />
            </Svg>
            <Text style={styles.progressText}>
              {Math.round(slot.progress * 100)}%
            </Text>
          </View>
        )}

        {/* Retry overlay on upload failure */}
        {slot.status === 'error' && (
          <View style={styles.errorOverlay}>
            <View style={styles.retryPill}>
              <Text style={styles.retryText}>Retry</Text>
            </View>
          </View>
        )}
      </Pressable>

      {/* Remove button when photo is attached */}
      {(slot.status === 'uploaded' || slot.status === 'error') && (
        <Pressable
          onPress={() => onRemove(slot.slotIndex)}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={`Remove photo from slot ${slot.slotIndex + 1}`}
          style={styles.removeBtn}
        >
          <CloseSmallIcon size={10} color={colors.white} />
        </Pressable>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    aspectRatio: 1,
    position: 'relative',
  },
  slotBox: {
    flex: 1,
    borderRadius: 18,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.slotBorderDashed,
    backgroundColor: colors.slotBackground,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: colors.legalText,
        shadowOpacity: 0.05,
        shadowRadius: 6,
        shadowOffset: { width: 0, height: 2 },
      },
      android: {
        elevation: 1,
        shadowColor: colors.legalText,
      },
      default: {
        shadowColor: colors.legalText,
        shadowOpacity: 0.05,
        shadowRadius: 6,
        shadowOffset: { width: 0, height: 2 },
      },
    }),
  },
  slotUploaded: {
    borderStyle: 'solid',
    borderColor: colors.borderInputFocused,
    borderWidth: 1.5,
  },
  slotError: {
    borderStyle: 'solid',
    borderColor: colors.error,
    borderWidth: 1.5,
  },
  placeholderIcon: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  previewImage: {
    width: '100%',
    height: '100%',
  },
  mainBadge: {
    position: 'absolute',
    bottom: 5,
    left: 5,
    backgroundColor: colors.brandPrimary,
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  mainBadgeText: {
    fontFamily: fonts.bold,
    fontSize: 9.5,
    color: colors.white,
    letterSpacing: 0.2,
  },
  progressOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: colors.slotOverlay,
    justifyContent: 'center',
    alignItems: 'center',
  },
  progressText: {
    position: 'absolute',
    fontFamily: fonts.bold,
    fontSize: 10.5,
    color: colors.white,
  },
  errorOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: colors.slotOverlay,
    justifyContent: 'center',
    alignItems: 'center',
  },
  retryPill: {
    backgroundColor: colors.error,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  retryText: {
    fontFamily: fonts.bold,
    fontSize: 11,
    color: colors.white,
  },
  removeBtn: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.brandPrimary,
    borderWidth: 1.5,
    borderColor: colors.white,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 5,
  },
});
