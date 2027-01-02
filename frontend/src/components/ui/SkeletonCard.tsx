import React, { useEffect } from 'react';
import { StyleSheet, View, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { colors, radii, spacing } from '../../theme/tokens';

interface SkeletonLineProps {
  width?: DimensionValue;
  height?: number;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
}

export function SkeletonLine({
  width = '100%',
  height = 14,
  borderRadius = radii.sm,
  style,
}: SkeletonLineProps) {
  const reducedMotion = useReducedMotion();
  const pulse = useSharedValue(0.55);

  useEffect(() => {
    if (reducedMotion) return;
    pulse.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 750, easing: Easing.inOut(Easing.ease) }),
        withTiming(0.55, { duration: 750, easing: Easing.inOut(Easing.ease) })
      ),
      -1,
      false
    );
  }, [pulse, reducedMotion]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: pulse.value,
  }));

  return (
    <Animated.View
      style={[
        styles.bone,
        { width, height, borderRadius },
        animStyle,
        style,
      ]}
    />
  );
}

export function SkeletonCard({ rows = 2 }: { rows?: number }) {
  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <SkeletonLine width={44} height={44} borderRadius={22} />
        <View style={styles.lines}>
          <SkeletonLine width="62%" height={15} />
          <SkeletonLine width="42%" height={12} />
        </View>
      </View>
      {rows > 2 ? <SkeletonLine width="85%" height={12} style={{ marginTop: 10 }} /> : null}
    </View>
  );
}

/** Layout-matched skeleton for profile discovery cards to prevent layout shift. */
export function ProfileFeedSkeleton() {
  return (
    <View style={styles.profileSkeletonWrap}>
      <View style={styles.profilePhotoSkeleton}>
        <SkeletonLine width="100%" height={360} borderRadius={24} />
      </View>
      <View style={styles.card}>
        <SkeletonLine width="56%" height={20} style={{ marginBottom: 8 }} />
        <SkeletonLine width="38%" height={14} style={{ marginBottom: 12 }} />
        <SkeletonLine width="82%" height={13} />
      </View>
      <View style={styles.actionsSkeletonRow}>
        <SkeletonLine width={56} height={56} borderRadius={28} />
        <SkeletonLine width={64} height={64} borderRadius={32} />
        <SkeletonLine width={56} height={56} borderRadius={28} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  profileSkeletonWrap: {
    width: '100%',
    paddingHorizontal: 20,
    paddingTop: 12,
    gap: 14,
  },
  profilePhotoSkeleton: {
    width: '100%',
    borderRadius: 24,
    overflow: 'hidden',
  },
  actionsSkeletonRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 24,
    paddingVertical: 6,
  },
  bone: {
    backgroundColor: '#EAD5FC',
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: radii.card,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.borderDivider,
    marginBottom: spacing.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  lines: {
    flex: 1,
    gap: 8,
  },
});
