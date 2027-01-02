import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { DrawTurnHistoryEntry } from '../../../hooks/useSpeedDraw';
import { colors, fonts } from '../../../theme/tokens';

interface DrawResultProps {
  scores: Record<string, number>;
  history: DrawTurnHistoryEntry[];
  userId?: string;
}

export function DrawResult({ scores, history, userId }: DrawResultProps) {
  const entries = Object.entries(scores);

  return (
    <View style={styles.box} testID="draw-result-box">
      {entries.map(([uid, score]) => (
        <View key={uid} style={styles.row}>
          <Text style={styles.label}>{uid === userId ? 'You' : 'Match'}</Text>
          <Text style={styles.value}>
            {score} {score === 1 ? 'pt' : 'pts'}
          </Text>
        </View>
      ))}
      {history.length > 0 && (
        <View style={styles.historyList}>
          {history.map((h) => (
            <View key={h.turnId} style={styles.historyRow}>
              <Text style={styles.historyTurn}>
                T{h.turnNumber}: {h.revealedWord}
              </Text>
              <Text style={styles.historyOutcome}>
                {h.outcome === 'GUESSED' ? 'Guessed' : 'Timeout'}
              </Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    width: '100%',
    borderRadius: 14,
    backgroundColor: '#FFF7ED',
    padding: 14,
    gap: 8,
  },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  label: { fontFamily: fonts.bold, fontSize: 14, color: colors.textSecondary },
  value: { fontFamily: fonts.extraBold, fontSize: 15, color: colors.textPrimary },
  historyList: { gap: 4, paddingTop: 6, borderTopWidth: 1, borderTopColor: '#FED7AA' },
  historyRow: { flexDirection: 'row', justifyContent: 'space-between' },
  historyTurn: { fontFamily: fonts.bold, fontSize: 12, color: colors.textPrimary },
  historyOutcome: { fontFamily: fonts.medium, fontSize: 12, color: colors.textSecondary },
});
