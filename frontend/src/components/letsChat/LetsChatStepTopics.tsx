import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import {
  CHAT_TOPIC_OPTIONS,
  type ChatTopicOption,
  type LetsChatAboutDraft,
} from '../../schemas/mediaPromptsSchema';
import { colors, fonts } from '../../theme/tokens';
import { SelectablePillChip } from '../aboutMe/SelectablePillChip';

interface LetsChatStepTopicsProps {
  draft: LetsChatAboutDraft;
  onUpdate: (patch: Partial<LetsChatAboutDraft>) => void;
}

const MAX_TOPICS = 5;

export function LetsChatStepTopics({
  draft,
  onUpdate,
}: LetsChatStepTopicsProps) {
  const reducedMotion = useReducedMotion();
  const shakeX = useSharedValue(0);
  const [limitReachedHint, setLimitReachedHint] = useState(false);

  const shakeStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shakeX.value }],
  }));

  const triggerLimitFeedback = () => {
    setLimitReachedHint(true);
    if (!reducedMotion) {
      shakeX.set(
        withSequence(
          withTiming(-6, { duration: 45 }),
          withTiming(6, { duration: 45 }),
          withTiming(-4, { duration: 45 }),
          withTiming(4, { duration: 45 }),
          withTiming(0, { duration: 45 })
        )
      );
    }
  };

  const toggleTopic = (topic: ChatTopicOption) => {
    const isSelected = draft.topics.includes(topic);
    if (isSelected) {
      setLimitReachedHint(false);
      onUpdate({
        topics: draft.topics.filter((t) => t !== topic),
      });
      return;
    }

    if (draft.topics.length >= MAX_TOPICS) {
      triggerLimitFeedback();
      return;
    }

    setLimitReachedHint(false);
    onUpdate({
      topics: [...draft.topics, topic],
    });
  };

  const atLimit = draft.topics.length >= MAX_TOPICS;

  return (
    <View style={styles.container}>
      <Text style={styles.heading} maxFontSizeMultiplier={1.2}>
        Lets chat about
      </Text>
      <Text style={styles.subtitle} maxFontSizeMultiplier={1.2}>
        What do you love to talk about?
      </Text>

      <View style={styles.section}>
        <View style={styles.labelRow}>
          <Text style={styles.questionLabel} maxFontSizeMultiplier={1.2}>
            1. Pick up to {MAX_TOPICS} topics
          </Text>
          <Animated.Text
            style={[
              styles.counterText,
              limitReachedHint && styles.counterTextWarning,
              shakeStyle,
            ]}
            maxFontSizeMultiplier={1.2}
          >
            {draft.topics.length}/{MAX_TOPICS} selected
          </Animated.Text>
        </View>

        <Animated.View style={[styles.threeColGrid, shakeStyle]}>
          {CHAT_TOPIC_OPTIONS.map((topic) => {
            const selected = draft.topics.includes(topic);
            return (
              <SelectablePillChip
                key={topic}
                label={topic}
                selected={selected}
                onPress={() => toggleTopic(topic)}
                style={
                  atLimit && !selected
                    ? { ...styles.threeColItem, ...styles.chipMutedAtLimit }
                    : styles.threeColItem
                }
              />
            );
          })}
        </Animated.View>

        {limitReachedHint && (
          <Text style={styles.limitHint} maxFontSizeMultiplier={1.2}>
            Maximum {MAX_TOPICS} topics selected. Deselect one to swap.
          </Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
  },
  heading: {
    fontFamily: fonts.extraBold,
    fontSize: 26,
    lineHeight: 32,
    color: colors.brandPrimary,
    textAlign: 'center',
  },
  subtitle: {
    marginTop: 6,
    fontFamily: fonts.medium,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  section: {
    marginTop: 24,
    width: '100%',
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  questionLabel: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.brandPrimary,
  },
  counterText: {
    fontFamily: fonts.semiBold,
    fontSize: 12.5,
    color: colors.brandSecondary,
  },
  counterTextWarning: {
    color: '#D92D69',
  },
  threeColGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 9,
  },
  threeColItem: {
    width: '31.2%',
    minWidth: 94,
  },
  chipMutedAtLimit: {
    opacity: 0.52,
  },
  limitHint: {
    marginTop: 10,
    fontFamily: fonts.medium,
    fontSize: 12,
    color: '#D92D69',
    textAlign: 'center',
  },
});
