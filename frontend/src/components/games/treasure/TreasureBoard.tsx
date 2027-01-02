import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { TreasureSearchRecord } from '../../../hooks/useHiddenTreasure';
import { colors, fonts } from '../../../theme/tokens';

interface TreasureBoardProps {
  gridSize: number;
  cupsRequired: number;
  mySearches: TreasureSearchRecord[];
  myFound: number;
  opponentFound: number;
  isMyTurn: boolean;
  submitting: boolean;
  actionError?: string | null;
  onSearch: (row: number, col: number) => void;
}

export function TreasureBoard({
  gridSize,
  cupsRequired,
  mySearches,
  myFound,
  opponentFound,
  isMyTurn,
  submitting,
  actionError,
  onSearch,
}: TreasureBoardProps) {
  const searchMap = new Map(mySearches.map((s) => [`${s.row},${s.col}`, s]));

  return (
    <View style={styles.wrap} testID="treasure-board">
      <View style={styles.scoreRow}>
        <Text style={styles.scoreText} testID="treasure-my-found">
          You found: {myFound}/{cupsRequired}
        </Text>
        <Text style={styles.scoreText}>
          Match found: {opponentFound}/{cupsRequired}
        </Text>
      </View>

      <Text style={styles.turnText} testID="treasure-turn-badge">
        {isMyTurn
          ? 'Your turn — tap an untried square to Search!'
          : 'Waiting for your match to search…'}
      </Text>

      {actionError && <Text style={styles.error}>{actionError}</Text>}

      <View style={styles.grid}>
        {Array.from({ length: gridSize }, (_, r) => (
          <View key={`sr-${r}`} style={styles.row}>
            {Array.from({ length: gridSize }, (_, c) => {
              const record = searchMap.get(`${r},${c}`);
              const tried = Boolean(record);
              const disabled = !isMyTurn || submitting || tried;
              return (
                <Pressable
                  key={`sc-${r}-${c}`}
                  disabled={disabled}
                  onPress={() => onSearch(r, c)}
                  style={[
                    styles.cell,
                    record?.hit && styles.cellHit,
                    record && !record.hit && styles.cellMiss,
                    !tried && !isMyTurn && styles.cellWait,
                  ]}
                  testID={`treasure-search-${r}-${c}`}
                >
                  <Text style={styles.cellText}>
                    {record?.hit ? '☕' : record ? '✕' : '?'}
                  </Text>
                </Pressable>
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
  scoreRow: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
  },
  scoreText: { fontFamily: fonts.bold, fontSize: 13, color: colors.textPrimary },
  turnText: { fontFamily: fonts.extraBold, fontSize: 14, color: '#EA580C', textAlign: 'center' },
  error: { fontFamily: fonts.bold, fontSize: 12, color: '#DC2626', textAlign: 'center' },
  grid: { width: '100%', maxWidth: 280, gap: 6 },
  row: { flexDirection: 'row', gap: 6 },
  cell: {
    flex: 1,
    aspectRatio: 1,
    borderRadius: 12,
    backgroundColor: '#EFF6FF',
    borderWidth: 1.5,
    borderColor: '#93C5FD',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cellHit: { backgroundColor: '#DCFCE7', borderColor: '#16A34A' },
  cellMiss: { backgroundColor: '#F1F5F9', borderColor: '#CBD5E1' },
  cellWait: { opacity: 0.6 },
  cellText: { fontFamily: fonts.extraBold, fontSize: 20, color: colors.textPrimary },
});
