import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { DuelRoundHistoryEntry } from '../../../hooks/useReactionDuel';
import { colors, fonts } from '../../../theme/tokens';

interface DuelResultProps {
  scores: Record<string, number>;
  history: DuelRoundHistoryEntry[];
  userId?: string;
}

export function DuelResult({ scores, history, userId }: DuelResultProps) {
  const entries = Object.entries(scores);
  const falseStarts = history.filter((h) => h.outcome === 'FALSE_START').length;
  const voidsOrTies = history.filter(
    (h) => h.outcome === 'VOID' || h.outcome === 'TIE'
  ).length;

  return (
    <View style={styles.box} testID="duel-result-box">
      {entries.map(([uid, score]) => (
        <View key={uid} style={styles.row}>
          <Text style={styles.label}>{uid === userId ? 'You' : 'Match'}</Text>
          <Text style={styles.value}>
            {score} {score === 1 ? 'win' : 'wins'}
          </Text>
        </View>
      ))}

      <View style={styles.metaRow}>
        <Text style={styles.metaText} testID="duel-false-starts">
          False starts: {falseStarts}
        </Text>
        <Text style={styles.metaText}>Ties/Voids: {voidsOrTies}</Text>
      </View>

      {history.length > 0 && (
        <View style={styles.historyList}>
          {history.slice(-6).map((h) => {
            const myTap = userId ? h.taps?.[userId] : undefined;
            const detail =
              h.outcome === 'FALSE_START'
                ? 'False start'
                : h.outcome === 'TIE'
                  ? 'Tie (replayed)'
                  : h.outcome === 'VOID'
                    ? 'Void (replayed)'
                    : myTap?.reactionMs != null
                      ? `${myTap.reactionMs} ms`
                      : 'Won';
            return (
              <View key={h.roundId} style={styles.historyRow}>
                <Text style={styles.historyRound}>R{h.roundNumber}</Text>
                <Text style={styles.historyDetail}>{detail}</Text>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    width: '100%',
    borderRadius: 14,
    backgroundColor: '#ECFDF5',
    padding: 14,
    gap: 8,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  label: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.textSecondary,
  },
  value: {
    fontFamily: fonts.extraBold,
    fontSize: 15,
    color: colors.textPrimary,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 4,
    borderTopWidth: 1,
    borderTopColor: '#A7F3D0',
  },
  metaText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.textSecondary,
  },
  historyList: {
    gap: 4,
    paddingTop: 4,
  },
  historyRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  historyRound: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.textPrimary,
  },
  historyDetail: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.textSecondary,
  },
});
