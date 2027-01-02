import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { DuelPublicState } from '../../../hooks/useReactionDuel';
import { colors, fonts } from '../../../theme/tokens';

interface DuelBoardProps {
  duel: DuelPublicState;
  userId?: string;
  myScore: number;
  opponentScore: number;
  hasTappedThisRound: boolean;
  isFrozen: boolean;
  canTap: boolean;
  tapping: boolean;
  tapError?: string | null;
  onTap: () => void;
}

export function DuelBoard({
  duel,
  userId,
  myScore,
  opponentScore,
  hasTappedThisRound,
  isFrozen,
  canTap,
  tapping,
  tapError,
  onTap,
}: DuelBoardProps) {
  const isGo = duel.phase === 'GO';
  const isWaiting = duel.phase === 'WAITING_GO';
  const isResult = duel.phase === 'ROUND_RESULT';

  const cueLabel = isGo
    ? 'GO!'
    : isWaiting
      ? 'WAIT...'
      : isResult
        ? duel.lastRoundOutcome?.outcome === 'FALSE_START'
          ? 'FALSE START!'
          : duel.lastRoundOutcome?.outcome === 'TIE'
            ? 'TIE — REPLAY'
            : duel.lastRoundOutcome?.outcome === 'VOID'
              ? 'VOID — REPLAY'
              : duel.lastRoundOutcome?.winnerId === userId
                ? 'YOU WON ROUND!'
                : 'MATCH WON ROUND!'
        : duel.phase === 'PAUSED'
          ? 'PAUSED'
          : 'FINISHED';

  const myTap = userId ? duel.lastRoundOutcome?.taps?.[userId] : undefined;

  return (
    <View style={styles.wrapper} testID="duel-board">
      <View style={styles.statsRow}>
        <View style={styles.statBadge}>
          <Text style={styles.statLabel}>ROUND</Text>
          <Text style={styles.statValue} testID="duel-round">
            {duel.roundNumber}
          </Text>
        </View>
        <View style={styles.statBadge}>
          <Text style={styles.statLabel}>YOU</Text>
          <Text style={styles.statValue} testID="duel-my-score">
            {myScore}
          </Text>
        </View>
        <View style={styles.statBadge}>
          <Text style={styles.statLabel}>MATCH</Text>
          <Text style={styles.statValue} testID="duel-opponent-score">
            {opponentScore}
          </Text>
        </View>
      </View>

      <View
        testID="duel-cue-banner"
        accessible
        accessibilityRole="text"
        accessibilityLabel={`Reaction cue: ${cueLabel}`}
        style={[
          styles.cueBanner,
          isGo ? styles.cueGo : isWaiting ? styles.cueWait : styles.cueNeutral,
        ]}
      >
        <Text style={styles.cueText} testID="duel-cue-text">
          {cueLabel}
        </Text>
        <Text style={styles.cueSub}>
          {isGo
            ? 'Tap now!'
            : isWaiting
              ? 'Do NOT tap yet — early tap loses the round'
              : isResult && myTap?.reactionMs != null
                ? `Your time: ${myTap.reactionMs} ms`
                : 'First to 3 wins'}
        </Text>
      </View>

      {tapError && (
        <Text style={styles.errorText} testID="duel-tap-error">
          {tapError}
        </Text>
      )}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          isGo ? 'Tap now on GO' : isWaiting ? 'Wait for GO signal' : 'Round resolved'
        }
        accessibilityState={{ disabled: !canTap }}
        disabled={!canTap}
        onPress={onTap}
        testID="duel-tap-btn"
        style={[
          styles.tapBtn,
          isGo && styles.tapBtnGo,
          (!canTap || tapping || isFrozen) && styles.tapBtnDisabled,
        ]}
      >
        <Text style={styles.tapBtnText}>
          {hasTappedThisRound
            ? 'Tap Recorded'
            : isGo
              ? 'TAP NOW!'
              : isWaiting
                ? 'HOLD (WAIT)'
                : isResult
                  ? 'Next Round...'
                  : 'Paused'}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
    gap: 12,
  },
  statsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  statBadge: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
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
  cueBanner: {
    height: 150,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 16,
  },
  cueWait: {
    backgroundColor: '#1E293B',
  },
  cueGo: {
    backgroundColor: '#16A34A',
  },
  cueNeutral: {
    backgroundColor: '#334155',
  },
  cueText: {
    fontFamily: fonts.extraBold,
    fontSize: 32,
    color: '#FFFFFF',
    letterSpacing: 1,
  },
  cueSub: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: '#E2E8F0',
    textAlign: 'center',
  },
  errorText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.error,
    textAlign: 'center',
  },
  tapBtn: {
    backgroundColor: '#DC2626',
    paddingVertical: 20,
    borderRadius: 16,
    alignItems: 'center',
  },
  tapBtnGo: {
    backgroundColor: '#15803D',
  },
  tapBtnDisabled: {
    backgroundColor: '#94A3B8',
  },
  tapBtnText: {
    fontFamily: fonts.extraBold,
    fontSize: 18,
    color: '#FFFFFF',
  },
});
