import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { FourPower, FourState } from '../../../hooks/useFourInARow';
import { colors, fonts } from '../../../theme/tokens';

interface FourBoardProps {
  four: FourState;
  userId?: string;
  isMyTurn: boolean;
  myPower: FourPower | null;
  myPowerUsed: boolean;
  blockedColumnForMe: number | null;
  powerMode: boolean;
  submitting: boolean;
  actionError?: string | null;
  onTogglePowerMode: () => void;
  onDropPiece: (col: number) => void;
  onRemovePiece: (row: number, col: number) => void;
  onBlockColumn: (col: number) => void;
}

export function FourBoard({
  four,
  userId,
  isMyTurn,
  myPower,
  myPowerUsed,
  blockedColumnForMe,
  powerMode,
  submitting,
  actionError,
  onTogglePowerMode,
  onDropPiece,
  onRemovePiece,
  onBlockColumn,
}: FourBoardProps) {
  const winningSet = new Set(four.winningCells.map((c) => `${c.row},${c.col}`));
  const canUsePower = Boolean(isMyTurn && myPower && !myPowerUsed && !submitting);

  const handleColPress = (col: number) => {
    if (!isMyTurn || submitting) return;
    if (powerMode && myPower === 'BLOCK_COLUMN') {
      onBlockColumn(col);
      return;
    }
    onDropPiece(col);
  };

  return (
    <View style={styles.wrap} testID="four-board">
      <Text style={styles.turnText} testID="four-turn-badge">
        {isMyTurn
          ? powerMode
            ? myPower === 'REMOVE_PIECE'
              ? 'Tap an opponent piece to remove'
              : 'Tap a column to block for 1 turn'
            : 'Your turn — Drop a piece!'
          : 'Waiting for match’s move…'}
      </Text>

      {blockedColumnForMe !== null && (
        <Text style={styles.blockedNotice} testID="four-blocked-notice">
          Column {blockedColumnForMe + 1} is blocked for this turn.
        </Text>
      )}

      {actionError && <Text style={styles.error}>{actionError}</Text>}

      {/* Column drop / block triggers */}
      <View style={styles.colRow}>
        {[0, 1, 2, 3, 4, 5, 6].map((col) => {
          const isFull = four.board[0]?.[col] !== null;
          const isBlocked = blockedColumnForMe === col;
          const disabled =
            !isMyTurn ||
            submitting ||
            isFull ||
            isBlocked ||
            (powerMode && myPower === 'REMOVE_PIECE');
          return (
            <Pressable
              key={`col-${col}`}
              accessibilityRole="button"
              disabled={disabled}
              onPress={() => handleColPress(col)}
              style={[
                styles.colBtn,
                isBlocked && styles.colBtnBlocked,
                powerMode && myPower === 'BLOCK_COLUMN' && !isFull && styles.colBtnPower,
                disabled && styles.disabled,
              ]}
              testID={`four-col-${col}`}
            >
              <Text style={styles.colText}>{isBlocked ? '✕' : '▼'}</Text>
            </Pressable>
          );
        })}
      </View>

      {/* 7x6 grid */}
      <View style={styles.grid}>
        {four.board.map((rowArr, r) => (
          <View key={`r-${r}`} style={styles.row}>
            {rowArr.map((cellUserId, c) => {
              const color = cellUserId ? four.colors[cellUserId] : null;
              const isOpponentPiece = Boolean(cellUserId && userId && cellUserId !== userId);
              const isWinning = winningSet.has(`${r},${c}`);
              const removable = powerMode && myPower === 'REMOVE_PIECE' && isOpponentPiece && isMyTurn;
              return (
                <Pressable
                  key={`c-${r}-${c}`}
                  disabled={!removable || submitting}
                  onPress={() => removable && onRemovePiece(r, c)}
                  style={[
                    styles.cell,
                    color === 'RED' && styles.discRed,
                    color === 'YELLOW' && styles.discYellow,
                    isWinning && styles.discWin,
                    removable && styles.cellRemovable,
                  ]}
                  testID={`four-cell-${r}-${c}`}
                />
              );
            })}
          </View>
        ))}
      </View>

      {myPower && (
        <Pressable
          accessibilityRole="button"
          disabled={!canUsePower}
          onPress={onTogglePowerMode}
          style={[
            styles.powerBtn,
            powerMode && styles.powerBtnActive,
            !canUsePower && styles.disabled,
          ]}
          testID="four-power-toggle-btn"
        >
          <Text style={[styles.powerText, powerMode && styles.powerTextActive]}>
            {myPowerUsed
              ? `Power Used (${myPower === 'REMOVE_PIECE' ? 'Remove Piece' : 'Block Column'})`
              : powerMode
                ? 'Cancel Power'
                : `Use Power: ${myPower === 'REMOVE_PIECE' ? 'Remove Piece' : 'Block Column'}`}
          </Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', gap: 8, alignItems: 'center' },
  turnText: { fontFamily: fonts.extraBold, fontSize: 15, color: colors.textPrimary, textAlign: 'center' },
  blockedNotice: { fontFamily: fonts.bold, fontSize: 12, color: '#B45309' },
  error: { fontFamily: fonts.bold, fontSize: 12, color: '#DC2626', textAlign: 'center' },
  colRow: { flexDirection: 'row', gap: 4, width: '100%', maxWidth: 320, justifyContent: 'space-between' },
  colBtn: {
    flex: 1,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#DBEAFE',
    alignItems: 'center',
  },
  colBtnBlocked: { backgroundColor: '#FEE2E2' },
  colBtnPower: { backgroundColor: '#FDE68A' },
  colText: { fontFamily: fonts.extraBold, fontSize: 12, color: '#1D4ED8' },
  grid: {
    width: '100%',
    maxWidth: 320,
    backgroundColor: '#1D4ED8',
    borderRadius: 14,
    padding: 6,
    gap: 4,
  },
  row: { flexDirection: 'row', gap: 4 },
  cell: {
    flex: 1,
    aspectRatio: 1,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 2,
    borderColor: '#1E40AF',
  },
  discRed: { backgroundColor: '#EF4444' },
  discYellow: { backgroundColor: '#FACC15' },
  discWin: { borderColor: '#22C55E', borderWidth: 3 },
  cellRemovable: { borderColor: '#F97316', borderWidth: 3 },
  powerBtn: {
    width: '100%',
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
  },
  powerBtnActive: { backgroundColor: '#EA580C' },
  powerText: { fontFamily: fonts.bold, fontSize: 13, color: colors.textPrimary },
  powerTextActive: { color: '#FFFFFF' },
  disabled: { opacity: 0.45 },
});
