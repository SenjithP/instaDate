import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { TreasureCoord } from '../../../hooks/useHiddenTreasure';
import { colors, fonts } from '../../../theme/tokens';

interface TreasureSetupProps {
  gridSize?: number;
  cupsRequired?: number;
  locked: boolean;
  opponentLocked: boolean;
  savedCups?: TreasureCoord[];
  submitting: boolean;
  actionError?: string | null;
  onLockGrid: (cups: TreasureCoord[]) => Promise<boolean> | boolean;
}

export function TreasureSetup({
  gridSize = 4,
  cupsRequired = 3,
  locked,
  opponentLocked,
  savedCups = [],
  submitting,
  actionError,
  onLockGrid,
}: TreasureSetupProps) {
  const [selected, setSelected] = useState<TreasureCoord[]>(savedCups);
  const displayCups = locked ? savedCups : selected;
  const selectedKeys = new Set(displayCups.map((c) => `${c.row},${c.col}`));

  const toggleCell = (row: number, col: number) => {
    if (locked || submitting) return;
    const key = `${row},${col}`;
    setSelected((prev) => {
      if (prev.some((c) => `${c.row},${c.col}` === key)) {
        return prev.filter((c) => `${c.row},${c.col}` !== key);
      }
      if (prev.length >= cupsRequired) return prev;
      return [...prev, { row, col }];
    });
  };

  const canLock = !locked && !submitting && selected.length === cupsRequired;

  return (
    <View style={styles.wrap} testID="treasure-setup">
      <Text style={styles.title}>Hide Your {cupsRequired} Coffee Cups</Text>
      <Text style={styles.sub}>
        {locked
          ? opponentLocked
            ? 'Both grids locked — starting search!'
            : 'Your grid is locked and hidden. Waiting for your match to lock theirs.'
          : `Tap ${cupsRequired} different squares to hide your cups (${selected.length}/${cupsRequired}).`}
      </Text>

      <View style={styles.grid}>
        {Array.from({ length: gridSize }, (_, r) => (
          <View key={`tr-${r}`} style={styles.row}>
            {Array.from({ length: gridSize }, (_, c) => {
              const hasCup = selectedKeys.has(`${r},${c}`);
              return (
                <Pressable
                  key={`tc-${r}-${c}`}
                  disabled={locked || submitting}
                  onPress={() => toggleCell(r, c)}
                  style={[styles.cell, hasCup && styles.cellCup]}
                  testID={`treasure-hide-${r}-${c}`}
                >
                  <Text style={styles.cellText}>{hasCup ? '☕' : ''}</Text>
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>

      {actionError && <Text style={styles.error}>{actionError}</Text>}

      {!locked && (
        <Pressable
          accessibilityRole="button"
          disabled={!canLock}
          onPress={() => void onLockGrid(selected)}
          style={[styles.primaryBtn, !canLock && styles.disabled]}
          testID="treasure-lock-btn"
        >
          <Text style={styles.primaryText}>
            {submitting ? 'Locking...' : 'Lock Grid'}
          </Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', gap: 10, alignItems: 'center' },
  title: { fontFamily: fonts.extraBold, fontSize: 16, color: colors.textPrimary },
  sub: { fontFamily: fonts.medium, fontSize: 12, color: colors.textSecondary, textAlign: 'center' },
  grid: { width: '100%', maxWidth: 280, gap: 6 },
  row: { flexDirection: 'row', gap: 6 },
  cell: {
    flex: 1,
    aspectRatio: 1,
    borderRadius: 12,
    backgroundColor: '#FFF7ED',
    borderWidth: 1.5,
    borderColor: '#FED7AA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cellCup: { backgroundColor: '#EA580C', borderColor: '#C2410C' },
  cellText: { fontSize: 22 },
  error: { fontFamily: fonts.bold, fontSize: 12, color: '#DC2626', textAlign: 'center' },
  primaryBtn: {
    width: '100%',
    paddingVertical: 13,
    borderRadius: 14,
    backgroundColor: '#EA580C',
    alignItems: 'center',
  },
  primaryText: { fontFamily: fonts.extraBold, fontSize: 14, color: '#FFFFFF' },
  disabled: { opacity: 0.45 },
});
