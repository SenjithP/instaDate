import React, { useEffect, useRef } from 'react';
import {
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  type HockeyPoint,
  type HockeyPublicState,
} from '../../../hooks/useHockeyGame';
import { colors, fonts } from '../../../theme/tokens';

const RINK_WIDTH = 300;
const RINK_HEIGHT = 380;
const PADDLE_R = 18;
const PUCK_R = 12;
const KEY_STEP = 0.08;

interface HockeyRinkProps {
  hockey: HockeyPublicState;
  isFrozen: boolean;
  countdownSeconds: number;
  myScore: number;
  opponentScore: number;
  myScreenPaddle: HockeyPoint;
  opponentScreenPaddle: HockeyPoint;
  screenPuck: HockeyPoint;
  latestReactionLabel?: string | null;
  onMoveScreenPaddle: (sx: number, sy: number) => void | Promise<void>;
  onNudgeScreenPaddle: (dx: number, dy: number) => void | Promise<void>;
}

export function HockeyRink({
  hockey,
  isFrozen,
  countdownSeconds,
  myScore,
  opponentScore,
  myScreenPaddle,
  opponentScreenPaddle,
  screenPuck,
  latestReactionLabel,
  onMoveScreenPaddle,
  onNudgeScreenPaddle,
}: HockeyRinkProps) {
  const moveRef = useRef(onMoveScreenPaddle);
  moveRef.current = onMoveScreenPaddle;
  const nudgeRef = useRef(onNudgeScreenPaddle);
  nudgeRef.current = onNudgeScreenPaddle;
  const frozenRef = useRef(isFrozen);
  frozenRef.current = isFrozen;

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (frozenRef.current) return;
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        void nudgeRef.current(-KEY_STEP, 0);
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        void nudgeRef.current(KEY_STEP, 0);
      } else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        void nudgeRef.current(0, -KEY_STEP);
      } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
        e.preventDefault();
        void nudgeRef.current(0, KEY_STEP);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !frozenRef.current,
      onMoveShouldSetPanResponder: () => !frozenRef.current,
      onPanResponderGrant: (evt) => {
        if (frozenRef.current) return;
        const { locationX, locationY } = evt.nativeEvent;
        void moveRef.current(locationX / RINK_WIDTH, locationY / RINK_HEIGHT);
      },
      onPanResponderMove: (evt) => {
        if (frozenRef.current) return;
        const { locationX, locationY } = evt.nativeEvent;
        void moveRef.current(locationX / RINK_WIDTH, locationY / RINK_HEIGHT);
      },
    })
  ).current;

  const statusText = isFrozen
    ? 'Game Paused — Frozen'
    : hockey.phase === 'READY_COUNTDOWN' && countdownSeconds > 0
      ? `First Serve in ${countdownSeconds}...`
      : hockey.phase === 'GOAL_SCORED'
        ? 'GOAL! Resetting Serve...'
        : hockey.phase === 'FINISHED'
          ? 'Match Complete!'
          : 'Live • First to 5 Goals';

  return (
    <View style={styles.wrapper} testID="hockey-rink-container">
      <View style={styles.scoreboard}>
        <View style={styles.scoreSide}>
          <Text style={styles.scoreLabel}>YOU (Bottom)</Text>
          <Text style={styles.scoreValue} testID="hockey-my-score">
            {myScore}
          </Text>
        </View>
        <View style={styles.centerMeta}>
          <Text style={styles.phaseText} testID="hockey-phase-banner">
            {statusText}
          </Text>
          <Text style={styles.targetText}>Target: {hockey.targetGoals}</Text>
        </View>
        <View style={styles.scoreSide}>
          <Text style={styles.scoreLabel}>MATCH (Top)</Text>
          <Text style={styles.scoreValue} testID="hockey-opponent-score">
            {opponentScore}
          </Text>
        </View>
      </View>

      <View
        testID="hockey-rink"
        accessibilityLabel="Neon air hockey rink. Drag in the bottom half or use the directional buttons below."
        style={[styles.rink, isFrozen && styles.rinkFrozen]}
        {...panResponder.panHandlers}
      >
        {/* Top Opponent Goal */}
        <View style={[styles.goalSlot, styles.topGoal]} testID="opponent-goal" />
        {/* Bottom Own Goal */}
        <View style={[styles.goalSlot, styles.bottomGoal]} testID="my-goal" />

        {/* Center Line & Circle */}
        <View style={styles.centerLine} />
        <View style={styles.centerCircle} />

        {latestReactionLabel ? (
          <View
            pointerEvents="none"
            testID="hockey-live-reaction"
            style={styles.reactionToast}
          >
            <Text style={styles.reactionToastText}>{latestReactionLabel}</Text>
          </View>
        ) : null}

        {/* Opponent Paddle (Top Half) */}
        <View
          testID="opponent-paddle"
          style={[
            styles.paddle,
            styles.opponentPaddle,
            {
              left: opponentScreenPaddle.x * RINK_WIDTH - PADDLE_R,
              top: opponentScreenPaddle.y * RINK_HEIGHT - PADDLE_R,
            },
          ]}
        />

        {/* Puck */}
        <View
          testID="hockey-puck"
          style={[
            styles.puck,
            {
              left: screenPuck.x * RINK_WIDTH - PUCK_R,
              top: screenPuck.y * RINK_HEIGHT - PUCK_R,
            },
          ]}
        />

        {/* Own Paddle (Bottom Half) */}
        <View
          testID="my-paddle"
          style={[
            styles.paddle,
            styles.myPaddle,
            {
              left: myScreenPaddle.x * RINK_WIDTH - PADDLE_R,
              top: myScreenPaddle.y * RINK_HEIGHT - PADDLE_R,
            },
          ]}
        />
      </View>

      <View
        style={styles.controlsRow}
        accessibilityLabel="Accessible air hockey paddle controls"
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Move paddle left"
          disabled={isFrozen}
          onPress={() => void onNudgeScreenPaddle(-KEY_STEP, 0)}
          style={styles.dirBtn}
        >
          <Text style={styles.dirText}>◀ Left</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Move paddle up"
          disabled={isFrozen}
          onPress={() => void onNudgeScreenPaddle(0, -KEY_STEP)}
          style={styles.dirBtn}
        >
          <Text style={styles.dirText}>▲ Up</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Move paddle down"
          disabled={isFrozen}
          onPress={() => void onNudgeScreenPaddle(0, KEY_STEP)}
          style={styles.dirBtn}
        >
          <Text style={styles.dirText}>▼ Down</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Move paddle right"
          disabled={isFrozen}
          onPress={() => void onNudgeScreenPaddle(KEY_STEP, 0)}
          style={styles.dirBtn}
        >
          <Text style={styles.dirText}>Right ▶</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#0D091D',
    borderRadius: 18,
    padding: 12,
    borderWidth: 1,
    borderColor: '#3B2D7A',
  },
  scoreboard: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 6,
  },
  scoreSide: {
    alignItems: 'center',
    minWidth: 72,
  },
  scoreLabel: {
    fontFamily: fonts.bold,
    fontSize: 10,
    color: '#A799E0',
  },
  scoreValue: {
    fontFamily: fonts.extraBold,
    fontSize: 22,
    color: '#00F0FF',
  },
  centerMeta: {
    alignItems: 'center',
    flex: 1,
  },
  phaseText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: '#FFFFFF',
    textAlign: 'center',
  },
  targetText: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: '#FF4FD8',
  },
  rink: {
    width: RINK_WIDTH,
    height: RINK_HEIGHT,
    borderRadius: 16,
    backgroundColor: '#120E29',
    borderWidth: 2,
    borderColor: '#00F0FF',
    overflow: 'hidden',
    position: 'relative',
  },
  rinkFrozen: {
    opacity: 0.55,
  },
  goalSlot: {
    position: 'absolute',
    left: RINK_WIDTH * 0.34,
    width: RINK_WIDTH * 0.32,
    height: 8,
    backgroundColor: '#FF4FD8',
  },
  topGoal: {
    top: 0,
    borderBottomLeftRadius: 6,
    borderBottomRightRadius: 6,
  },
  bottomGoal: {
    bottom: 0,
    borderTopLeftRadius: 6,
    borderTopRightRadius: 6,
    backgroundColor: '#00F0FF',
  },
  centerLine: {
    position: 'absolute',
    top: RINK_HEIGHT / 2 - 1,
    left: 0,
    right: 0,
    height: 2,
    backgroundColor: 'rgba(255, 79, 216, 0.5)',
  },
  centerCircle: {
    position: 'absolute',
    top: RINK_HEIGHT / 2 - 34,
    left: RINK_WIDTH / 2 - 34,
    width: 68,
    height: 68,
    borderRadius: 34,
    borderWidth: 2,
    borderColor: 'rgba(0, 240, 255, 0.4)',
  },
  paddle: {
    position: 'absolute',
    width: PADDLE_R * 2,
    height: PADDLE_R * 2,
    borderRadius: PADDLE_R,
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  myPaddle: {
    backgroundColor: '#00F0FF',
  },
  opponentPaddle: {
    backgroundColor: '#FF4FD8',
  },
  puck: {
    position: 'absolute',
    width: PUCK_R * 2,
    height: PUCK_R * 2,
    borderRadius: PUCK_R,
    backgroundColor: '#FFE600',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  controlsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    justifyContent: 'center',
  },
  dirBtn: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: '#231B4A',
    borderWidth: 1,
    borderColor: colors.brandPrimary,
  },
  dirText: {
    fontFamily: fonts.bold,
    fontSize: 11,
    color: '#FFFFFF',
  },
  reactionToast: {
    position: 'absolute',
    top: RINK_HEIGHT / 2 - 18,
    alignSelf: 'center',
    left: RINK_WIDTH * 0.2,
    right: RINK_WIDTH * 0.2,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(13, 9, 29, 0.88)',
    borderWidth: 1,
    borderColor: '#FF4FD8',
    alignItems: 'center',
    zIndex: 10,
  },
  reactionToastText: {
    fontFamily: fonts.extraBold,
    fontSize: 12,
    color: '#FFFFFF',
  },
});
