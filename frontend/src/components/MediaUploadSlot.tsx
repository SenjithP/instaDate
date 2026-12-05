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
  VideoOutlineIcon,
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
  onPick: (slotIndex: 0 | 1 | 2 | 3) => void;
  onRemove: (slotIndex: 0 | 1 | 2 | 3) => void;
  onRetry: (slotIndex: 0 | 1 | 2 | 3) => void;
}

const RING_SIZE = 40;
const RING_STROKE = 3.5;
const RING_RADIUS = (RING_SIZE - RING_STROKE) / 2;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export function MediaUploadSlot({
  slot,
  onPick,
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
  const effectiveType = slot.mediaType ?? slot.uploaded?.type;
  const isAlternatingVideo = slot.slotIndex % 2 === 1;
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
            onPick(slot.slotIndex);
          }
        }}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        accessibilityRole="button"
        accessibilityLabel={`Media slot ${slot.slotIndex + 1}`}
        accessibilityHint="Opens media picker to choose a photo or video"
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
            {effectiveType === 'video' && (
              <View style={styles.videoBadge}>
                <VideoOutlineIcon size={13} color={colors.white} />
              </View>
            )}
          </Animated.View>
        ) : (
          <View style={styles.placeholderIcon}>
            {isAlternatingVideo ? (
              <VideoOutlineIcon size={26} color={colors.brandPrimary} />
            ) : (
              <CameraOutlineIcon size={26} color={colors.brandPrimary} />
            )}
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
                stroke="rgba(255,255,255,0.28)"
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

      {/* Remove button when media is attached */}
      {(slot.status === 'uploaded' || slot.status === 'error') && (
        <Pressable
          onPress={() => onRemove(slot.slotIndex)}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={`Remove media from slot ${slot.slotIndex + 1}`}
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
    borderColor: '#D4B4F8',
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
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
    borderColor: '#7D09C7',
    borderWidth: 1.5,
  },
  slotError: {
    borderStyle: 'solid',
    borderColor: '#D92D69',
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
  videoBadge: {
    position: 'absolute',
    bottom: 6,
    left: 6,
    backgroundColor: 'rgba(68, 22, 127, 0.78)',
    borderRadius: 8,
    paddingHorizontal: 5,
    paddingVertical: 3,
  },
  progressOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(42, 12, 82, 0.56)',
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
    backgroundColor: 'rgba(42, 12, 82, 0.52)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  retryPill: {
    backgroundColor: '#D92D69',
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
    backgroundColor: '#44167F',
    borderWidth: 1.5,
    borderColor: colors.white,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 5,
  },
});
