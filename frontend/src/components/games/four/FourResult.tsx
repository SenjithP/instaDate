import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { FourCellCoord, FourColor, FourDrawReason } from '../../../hooks/useFourInARow';
import { colors, fonts } from '../../../theme/tokens';

interface FourResultProps {
  board: Array<Array<string | null>>;
  cellColors: Record<string, FourColor>;
  winningCells: FourCellCoord[];
  winnerId: string | null;
  drawReason: FourDrawReason;
  abandoned?: boolean;
  userId?: string;
}

export function FourResult({
  board,
  cellColors,
  winningCells,
  winnerId,
  drawReason,
  abandoned = false,
  userId,
}: FourResultProps) {
  const winningSet = new Set(winningCells.map((c) => `${c.row},${c.col}`));
  const headline = abandoned
    ? 'Game Ended Early'
    : winnerId
      ? winnerId === userId
        ? 'Four in a Row — You Won!'
        : 'Four in a Row — Match Won!'
      : drawReason === 'SIMULTANEOUS_WIN'
        ? 'Draw — Simultaneous Four in a Row!'
        : 'Draw — Board Full!';

  return (
    <View style={styles.wrap} testID="four-result-box">
      <Text style={styles.headline}>{headline}</Text>
      <View style={styles.grid}>
        {board.map((rowArr, r) => (
          <View key={`fr-${r}`} style={styles.row}>
            {rowArr.map((cellUserId, c) => {
              const color = cellUserId ? cellColors[cellUserId] : null;
              const isWin = winningSet.has(`${r},${c}`);
              return (
                <View
                  key={`fc-${r}-${c}`}
                  style={[
                    styles.cell,
                    color === 'RED' && styles.discRed,
                    color === 'YELLOW' && styles.discYellow,
                    isWin && styles.discWin,
                  ]}
                  testID={isWin ? `four-win-cell-${r}-${c}` : undefined}
                />
              );
            })}
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', gap: 10, alignItems: 'center' },
  headline: { fontFamily: fonts.extraBold, fontSize: 16, color: colors.textPrimary, textAlign: 'center' },
  grid: {
    width: '100%',
    maxWidth: 280,
    backgroundColor: '#1D4ED8',
    borderRadius: 12,
    padding: 5,
    gap: 3,
  },
  row: { flexDirection: 'row', gap: 3 },
  cell: {
    flex: 1,
    aspectRatio: 1,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#1E40AF',
  },
  discRed: { backgroundColor: '#EF4444' },
  discYellow: { backgroundColor: '#FACC15' },
  discWin: { borderColor: '#22C55E', borderWidth: 3 },
});
