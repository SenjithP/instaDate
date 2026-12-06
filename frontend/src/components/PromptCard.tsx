import React, { useEffect, useRef } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
} from 'react-native-reanimated';
import { colors, fonts } from '../theme/tokens';
import { CheckBadgeIcon, ChevronRightIcon } from './MediaPromptsIcons';

interface PromptCardProps {
  title: string;
  subtitle: string;
  answer?: string;
  icon: React.ReactNode;
  onPress: () => void;
}

export function PromptCard({
  title,
  subtitle,
  answer,
  icon,
  onPress,
}: PromptCardProps) {
  const reducedMotion = useReducedMotion();
  const scale = useSharedValue(1);
  const checkScale = useSharedValue(answer ? 1 : 0);
  const isCompleted = Boolean(answer && answer.trim().length > 0);
  const wasCompletedRef = useRef(isCompleted);

  useEffect(() => {
    if (isCompleted && !wasCompletedRef.current) {
      checkScale.value = reducedMotion
        ? 1
        : withSequence(
            withSpring(1.2, { damping: 12, stiffness: 320 }),
            withSpring(1, { damping: 14, stiffness: 260 })
          );
    } else if (!isCompleted) {
      checkScale.value = 0;
    }
    wasCompletedRef.current = isCompleted;
  }, [checkScale, isCompleted, reducedMotion]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const checkAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: checkScale.value }],
  }));

  const handlePressIn = () => {
    if (reducedMotion) return;
    scale.set(withSpring(0.98, { damping: 18, stiffness: 320 }));
  };

  const handlePressOut = () => {
    if (reducedMotion) return;
    scale.set(withSpring(1, { damping: 16, stiffness: 280 }));
  };

  return (
    <Animated.View style={animatedStyle}>
      <Pressable
        onPress={onPress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        accessibilityRole="button"
        accessibilityLabel={`${title}: ${isCompleted ? answer : subtitle}`}
        style={[styles.card, isCompleted && styles.cardCompleted]}
      >
        <View style={styles.iconBadge}>{icon}</View>

        <View style={styles.textBlock}>
          <Text style={styles.title} numberOfLines={1} maxFontSizeMultiplier={1.2}>
            {title}
          </Text>
          <Text
            style={[styles.subtitle, isCompleted && styles.answerPreview]}
            numberOfLines={1}
            ellipsizeMode="tail"
            maxFontSizeMultiplier={1.2}
          >
            {isCompleted ? answer : subtitle}
          </Text>
        </View>

        <View style={styles.rightCluster}>
          {isCompleted && (
            <Animated.View style={[styles.doneBadge, checkAnimatedStyle]}>
              <CheckBadgeIcon size={12} color={colors.white} />
            </Animated.View>
          )}
          <ChevronRightIcon size={20} color={colors.brandPrimary} />
        </View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceWhiteTranslucent,
    borderRadius: 20,
    borderWidth: 1.2,
    borderColor: colors.borderInput,
    paddingHorizontal: 14,
    paddingVertical: 13,
    ...Platform.select({
      ios: {
        shadowColor: colors.legalText,
        shadowOpacity: 0.06,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 3 },
      },
      android: {
        elevation: 2,
        shadowColor: colors.legalText,
      },
      default: {
        shadowColor: colors.legalText,
        shadowOpacity: 0.06,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 3 },
      },
    }),
  },
  cardCompleted: {
    borderColor: colors.cardCompletedBorder,
    backgroundColor: colors.cardCompletedBg,
  },
  iconBadge: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.cardIconBadgeBg,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 13,
  },
  textBlock: {
    flex: 1,
    justifyContent: 'center',
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 15.5,
    lineHeight: 20,
    color: colors.brandPrimary,
  },
  subtitle: {
    marginTop: 2,
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 17,
    color: colors.textCardSubtitle,
  },
  answerPreview: {
    fontFamily: fonts.medium,
    color: colors.brandPrimary,
  },
  rightCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginLeft: 8,
  },
  doneBadge: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.textSubtlePurple,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
