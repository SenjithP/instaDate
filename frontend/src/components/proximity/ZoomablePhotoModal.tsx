import React, { useEffect, useRef } from 'react';
import {
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type GestureResponderEvent,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { fonts } from '../../theme/tokens';

interface ZoomablePhotoModalProps {
  visible: boolean;
  imageUrl: string | null;
  onClose: () => void;
}

const MIN_SCALE = 1;
const MAX_SCALE = 4;

function getTouchDistance(e: GestureResponderEvent): number {
  const touches = e.nativeEvent.touches;
  if (touches.length < 2) return 0;
  const dx = touches[0].pageX - touches[1].pageX;
  const dy = touches[0].pageY - touches[1].pageY;
  return Math.hypot(dx, dy);
}

export function ZoomablePhotoModal({
  visible,
  imageUrl,
  onClose,
}: ZoomablePhotoModalProps) {
  const insets = useSafeAreaInsets();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const reducedMotion = useReducedMotion();

  const scale = useSharedValue(1);
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);

  const pinchStartDist = useRef(0);
  const pinchStartScale = useRef(1);
  const panStart = useRef<{ x: number; y: number } | null>(null);
  const panBase = useRef({ x: 0, y: 0 });
  const lastTapRef = useRef(0);

  const animateZoom = (targetScale: number, targetX = 0, targetY = 0) => {
    const clamped = Math.min(MAX_SCALE, Math.max(MIN_SCALE, targetScale));
    if (reducedMotion) {
      scale.value = clamped;
      translateX.value = clamped <= 1 ? 0 : targetX;
      translateY.value = clamped <= 1 ? 0 : targetY;
      return;
    }
    const cfg = { damping: 20, stiffness: 240, mass: 0.7 };
    scale.value = withSpring(clamped, cfg);
    translateX.value = withSpring(clamped <= 1 ? 0 : targetX, cfg);
    translateY.value = withSpring(clamped <= 1 ? 0 : targetY, cfg);
  };

  useEffect(() => {
    if (visible) {
      scale.value = 1;
      translateX.value = 0;
      translateY.value = 0;
      pinchStartDist.current = 0;
      pinchStartScale.current = 1;
      panStart.current = null;
      panBase.current = { x: 0, y: 0 };
    }
  }, [imageUrl, scale, translateX, translateY, visible]);

  const clampPan = (x: number, y: number, currentScale: number) => {
    const maxX = Math.max(0, ((currentScale - 1) * screenWidth) / 2);
    const maxY = Math.max(0, ((currentScale - 1) * screenHeight) / 2);
    return {
      x: Math.min(maxX, Math.max(-maxX, x)),
      y: Math.min(maxY, Math.max(-maxY, y)),
    };
  };

  const handleTouchStart = (e: GestureResponderEvent) => {
    const touches = e.nativeEvent.touches;
    if (touches.length >= 2) {
      pinchStartDist.current = getTouchDistance(e);
      pinchStartScale.current = scale.value;
      panStart.current = null;
    } else if (touches.length === 1) {
      const now = Date.now();
      if (now - lastTapRef.current < 260) {
        lastTapRef.current = 0;
        const nextScale = scale.value > 1.25 ? 1 : 2.5;
        animateZoom(nextScale, 0, 0);
        return;
      }
      lastTapRef.current = now;
      panStart.current = { x: touches[0].pageX, y: touches[0].pageY };
      panBase.current = { x: translateX.value, y: translateY.value };
    }
  };

  const handleTouchMove = (e: GestureResponderEvent) => {
    const touches = e.nativeEvent.touches;
    if (touches.length >= 2 && pinchStartDist.current > 0) {
      const dist = getTouchDistance(e);
      const next = Math.min(
        MAX_SCALE,
        Math.max(
          MIN_SCALE,
          pinchStartScale.current * (dist / pinchStartDist.current)
        )
      );
      scale.value = next;
      const clamped = clampPan(translateX.value, translateY.value, next);
      translateX.value = clamped.x;
      translateY.value = clamped.y;
    } else if (touches.length === 1 && panStart.current && scale.value > 1.02) {
      const dx = touches[0].pageX - panStart.current.x;
      const dy = touches[0].pageY - panStart.current.y;
      const clamped = clampPan(
        panBase.current.x + dx,
        panBase.current.y + dy,
        scale.value
      );
      translateX.value = clamped.x;
      translateY.value = clamped.y;
    }
  };

  const handleTouchEnd = (e: GestureResponderEvent) => {
    if (e.nativeEvent.touches.length < 2) {
      pinchStartDist.current = 0;
    }
    if (e.nativeEvent.touches.length === 0) {
      panStart.current = null;
      if (scale.value < 1.05) {
        animateZoom(1, 0, 0);
      }
    }
  };

  const imageAnimatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: translateX.value },
      { translateY: translateY.value },
      { scale: scale.value },
    ],
  }));

  if (!imageUrl) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <View
          style={styles.stage}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
        >
          <Animated.View style={[styles.imageWrap, imageAnimatedStyle]}>
            <Image
              source={{ uri: imageUrl }}
              style={styles.fullImage}
              resizeMode="contain"
            />
          </Animated.View>
        </View>

        <View
          pointerEvents="box-none"
          style={[styles.topBar, { paddingTop: Math.max(18, insets.top + 8) }]}
        >
          <View style={styles.hintPill}>
            <Text style={styles.hintText}>Pinch or double-tap to zoom</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close photo"
            onPress={onClose}
            style={({ pressed }) => [
              styles.closeBtn,
              pressed && styles.btnPressed,
            ]}
          >
            <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
              <Path
                d="M6 6l12 12M18 6L6 18"
                stroke="#FFFFFF"
                strokeWidth={2.5}
                strokeLinecap="round"
              />
            </Svg>
          </Pressable>
        </View>

        <View
          pointerEvents="box-none"
          style={[
            styles.zoomControlsBar,
            { paddingBottom: Math.max(22, insets.bottom + 12) },
          ]}
        >
          <View style={styles.zoomPill}>
            <Pressable
              accessibilityLabel="Zoom out"
              onPress={() => animateZoom(scale.value - 0.75, translateX.value, translateY.value)}
              style={({ pressed }) => [
                styles.zoomBtn,
                pressed && styles.btnPressed,
              ]}
            >
              <Text style={styles.zoomBtnText}>−</Text>
            </Pressable>
            <Pressable
              accessibilityLabel="Reset zoom"
              onPress={() => animateZoom(1, 0, 0)}
              style={({ pressed }) => [
                styles.zoomResetBtn,
                pressed && styles.btnPressed,
              ]}
            >
              <Text style={styles.zoomResetText}>Reset</Text>
            </Pressable>
            <Pressable
              accessibilityLabel="Zoom in"
              onPress={() => animateZoom(scale.value + 0.75, translateX.value, translateY.value)}
              style={({ pressed }) => [
                styles.zoomBtn,
                pressed && styles.btnPressed,
              ]}
            >
              <Text style={styles.zoomBtnText}>+</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(8, 6, 14, 0.96)',
  },
  stage: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  imageWrap: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
  },
  fullImage: {
    width: '100%',
    height: '100%',
  },
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
  },
  hintPill: {
    backgroundColor: 'rgba(255,255,255,0.14)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  hintText: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    color: '#F3E8FF',
  },
  closeBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomControlsBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
  },
  zoomPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(28, 22, 42, 0.85)',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    paddingHorizontal: 8,
    paddingVertical: 6,
    gap: 8,
  },
  zoomBtn: {
    width: 40,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomBtnText: {
    fontFamily: fonts.extraBold,
    fontSize: 20,
    color: '#FFFFFF',
    lineHeight: 22,
  },
  zoomResetBtn: {
    paddingHorizontal: 14,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomResetText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: '#E9D5FF',
  },
  btnPressed: {
    opacity: 0.75,
    transform: [{ scale: 0.94 }],
  },
});
