import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type {
  TowerBlock,
  TowerPublicState,
} from '../../../hooks/useTowerGame';
import { colors, fonts } from '../../../theme/tokens';

interface TowerBoardProps {
  tower: TowerPublicState;
  visibleBlocks: TowerBlock[];
  isMyTurn: boolean;
  isFrozen: boolean;
  canDrop: boolean;
  dropping: boolean;
  dropError?: string | null;
  latestReactionLabel?: string | null;
  onDrop: () => void;
}

const BLOCK_HEIGHT = 20;
const BLOCK_COLORS = [
  '#34D399',
  '#60A5FA',
  '#A78BFA',
  '#F472B6',
  '#FBBF24',
  '#38BDF8',
];

export function TowerBoard({
  tower,
  visibleBlocks,
  isMyTurn,
  isFrozen,
  canDrop,
  dropping,
  dropError,
  latestReactionLabel,
  onDrop,
}: TowerBoardProps) {
  const overhangFallY = useRef(new Animated.Value(0)).current;
  const overhangOpacity = useRef(new Animated.Value(0)).current;
  const collapseTranslateY = useRef(new Animated.Value(0)).current;
  const collapseRotate = useRef(new Animated.Value(0)).current;
  const collapseOpacity = useRef(new Animated.Value(1)).current;
  const lastAnimatedOverhangIdRef = useRef<string | null>(null);
  const collapsedRef = useRef(false);

  useEffect(() => {
    const ovh = tower.lastOverhang;
    if (!ovh || ovh.id === lastAnimatedOverhangIdRef.current) return;
    lastAnimatedOverhangIdRef.current = ovh.id;
    overhangFallY.setValue(0);
    overhangOpacity.setValue(1);
    Animated.parallel([
      Animated.timing(overhangFallY, {
        toValue: 110,
        duration: 550,
        useNativeDriver: true,
      }),
      Animated.timing(overhangOpacity, {
        toValue: 0,
        duration: 550,
        useNativeDriver: true,
      }),
    ]).start();
  }, [overhangFallY, overhangOpacity, tower.lastOverhang]);

  useEffect(() => {
    if (tower.phase !== 'FINISHED' || tower.endReason !== 'MISS' || collapsedRef.current) {
      return;
    }
    collapsedRef.current = true;
    Animated.parallel([
      Animated.timing(collapseTranslateY, {
        toValue: 120,
        duration: 650,
        useNativeDriver: true,
      }),
      Animated.timing(collapseRotate, {
        toValue: 1,
        duration: 650,
        useNativeDriver: true,
      }),
      Animated.timing(collapseOpacity, {
        toValue: 0.25,
        duration: 650,
        useNativeDriver: true,
      }),
    ]).start();
  }, [collapseOpacity, collapseRotate, collapseTranslateY, tower.endReason, tower.phase]);

  const collapseDeg = collapseRotate.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '12deg'],
  });

  const activeTopBlock = visibleBlocks[visibleBlocks.length - 1];
  const dropHintText = isFrozen
    ? tower.phase === 'PAUSED'
      ? 'Paused — movement frozen'
      : 'Game Ended'
    : isMyTurn
      ? 'Your turn — tap Drop!'
      : "Match's turn — waiting...";

  return (
    <View style={styles.wrapper} testID="tower-board">
      <View style={styles.statsRow}>
        <View style={styles.statBadge}>
          <Text style={styles.statLabel}>HEIGHT</Text>
          <Text style={styles.statValue} testID="tower-height">
            {tower.height}
          </Text>
        </View>
        <View style={styles.statBadge}>
          <Text style={styles.statLabel}>BEST</Text>
          <Text style={styles.statValue} testID="tower-best">
            {tower.previousBest}
          </Text>
        </View>
        <View style={styles.statBadge}>
          <Text style={styles.statLabel}>TURN</Text>
          <Text
            style={[
              styles.turnValue,
              isMyTurn && !isFrozen ? styles.turnActive : styles.turnWaiting,
            ]}
            testID="tower-turn-indicator"
          >
            {isMyTurn ? 'You' : 'Match'}
          </Text>
        </View>
      </View>

      {latestReactionLabel && (
        <Text style={styles.reactionBanner} testID="tower-live-reaction">
          {latestReactionLabel}
        </Text>
      )}

      <View
        style={styles.viewport}
        accessible
        accessibilityLabel={`Shared tower height ${tower.height}, ${dropHintText}`}
      >
        {/* Active moving block track */}
        {tower.phase !== 'FINISHED' && (
          <View style={styles.movingTrack}>
            <View
              testID="tower-moving-block"
              style={[
                styles.movingBlock,
                {
                  left: `${tower.movingBlock.x * 100}%`,
                  width: `${Math.max(1, tower.movingBlock.width * 100)}%`,
                },
              ]}
            />
          </View>
        )}

        {/* Falling overhang piece animation */}
        {tower.lastOverhang && (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.overhangBlock,
              {
                left: `${tower.lastOverhang.x * 100}%`,
                width: `${Math.max(1, tower.lastOverhang.width * 100)}%`,
                opacity: overhangOpacity,
                transform: [{ translateY: overhangFallY }],
              },
            ]}
          />
        )}

        {/* Landing zone subtle guide aligned to top block */}
        {activeTopBlock && (
          <View
            pointerEvents="none"
            style={[
              styles.landingGuide,
              {
                left: `${activeTopBlock.x * 100}%`,
                width: `${Math.max(1, activeTopBlock.width * 100)}%`,
              },
            ]}
          />
        )}

        {/* Settled tower stack (bottom to top) */}
        <Animated.View
          style={[
            styles.stackArea,
            {
              opacity: collapseOpacity,
              transform: [
                { translateY: collapseTranslateY },
                { rotate: collapseDeg },
              ],
            },
          ]}
        >
          {visibleBlocks.map((block) => (
            <View key={block.id} style={styles.blockRow}>
              <View
                testID={`tower-block-${block.index}`}
                style={[
                  styles.settledBlock,
                  {
                    left: `${block.x * 100}%`,
                    width: `${Math.max(1, block.width * 100)}%`,
                    backgroundColor:
                      BLOCK_COLORS[block.index % BLOCK_COLORS.length],
                    borderWidth: block.perfect ? 2 : 0,
                    borderColor: '#FFFFFF',
                  },
                ]}
              />
            </View>
          ))}
        </Animated.View>
      </View>

      {tower.phase === 'FINISHED' && tower.endReason === 'MISS' && (
        <Text style={styles.collapseBanner} testID="tower-collapse-banner">
          Tower Collapsed! Loading results...
        </Text>
      )}

      {dropError && (
        <Text style={styles.errorBanner} testID="tower-drop-error">
          {dropError}
        </Text>
      )}

      {tower.lastDropResult && (
        <Text style={styles.feedbackText} testID="tower-drop-feedback">
          {tower.lastDropResult === 'PERFECT'
            ? 'Perfect alignment!'
            : tower.lastDropResult === 'PARTIAL'
              ? 'Landed! Overhang fell away.'
              : 'Missed the tower!'}
        </Text>
      )}

      <Text style={styles.turnHint}>{dropHintText}</Text>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          isMyTurn ? 'Drop moving block' : 'Waiting for match to drop block'
        }
        accessibilityState={{ disabled: !canDrop }}
        disabled={!canDrop}
        onPress={onDrop}
        testID="tower-drop-btn"
        style={[
          styles.dropBtn,
          (!canDrop || dropping) && styles.dropBtnDisabled,
        ]}
      >
        <Text style={styles.dropBtnText}>
          {dropping
            ? 'Dropping...'
            : isMyTurn
              ? 'Drop Block'
              : 'Waiting for Match...'}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
    gap: 10,
  },
  statsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  statBadge: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: '#F5F3FF',
    alignItems: 'center',
  },
  statLabel: {
    fontFamily: fonts.bold,
    fontSize: 10,
    color: colors.textSecondary,
  },
  statValue: {
    fontFamily: fonts.extraBold,
    fontSize: 20,
    color: colors.textPrimary,
  },
  turnValue: {
    fontFamily: fonts.extraBold,
    fontSize: 16,
  },
  turnActive: {
    color: colors.brandPrimary,
  },
  turnWaiting: {
    color: colors.textSecondary,
  },
  reactionBanner: {
    textAlign: 'center',
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.brandPrimary,
  },
  viewport: {
    height: 290,
    borderRadius: 16,
    backgroundColor: '#0F172A',
    overflow: 'hidden',
    justifyContent: 'flex-end',
    paddingBottom: 12,
    position: 'relative',
  },
  movingTrack: {
    position: 'absolute',
    top: 22,
    left: 0,
    right: 0,
    height: BLOCK_HEIGHT,
  },
  movingBlock: {
    position: 'absolute',
    height: BLOCK_HEIGHT,
    borderRadius: 4,
    backgroundColor: '#C4B5FD',
  },
  overhangBlock: {
    position: 'absolute',
    top: 22,
    height: BLOCK_HEIGHT,
    borderRadius: 4,
    backgroundColor: '#F87171',
  },
  landingGuide: {
    position: 'absolute',
    top: 22,
    bottom: 12,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.25)',
  },
  stackArea: {
    flexDirection: 'column-reverse',
    gap: 2,
    width: '100%',
  },
  blockRow: {
    height: BLOCK_HEIGHT,
    width: '100%',
    position: 'relative',
  },
  settledBlock: {
    position: 'absolute',
    height: BLOCK_HEIGHT,
    borderRadius: 4,
  },
  feedbackText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.brandPrimary,
    textAlign: 'center',
  },
  turnHint: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  collapseBanner: {
    fontFamily: fonts.extraBold,
    fontSize: 14,
    color: colors.error,
    textAlign: 'center',
  },
  errorBanner: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.error,
    textAlign: 'center',
    paddingHorizontal: 10,
  },
  dropBtn: {
    backgroundColor: colors.brandPrimary,
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
  },
  dropBtnDisabled: {
    backgroundColor: '#CBD5E1',
  },
  dropBtnText: {
    fontFamily: fonts.extraBold,
    fontSize: 16,
    color: '#FFFFFF',
  },
});
