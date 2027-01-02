import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { GameSessionRecord } from '../../services/games';
import { colors, fonts } from '../../theme/tokens';
import { GameSafetyActions } from './GameSafetyActions';

interface GameSessionShellProps {
  session: GameSessionRecord;
  publicState: Record<string, unknown>;
  onExitGame: () => void;
  onPauseGame?: () => void;
  onRetry?: () => void;
  children?: React.ReactNode;
}

export function GameSessionShell({
  session,
  publicState,
  onExitGame,
  onPauseGame,
  onRetry,
  children,
}: GameSessionShellProps) {
  return (
    <View style={styles.wrapper}>
      <View style={styles.headerCard}>
        <View style={styles.row}>
          <Text style={styles.gameTitle}>Game {session.gameId}</Text>
          <View style={styles.headerActions}>
            {onPauseGame && session.status === 'ACTIVE' && (
              <Pressable
                accessibilityRole="button"
                onPress={onPauseGame}
                style={styles.pauseBtn}
              >
                <Text style={styles.pauseText}>Pause</Text>
              </Pressable>
            )}
            <Text style={styles.statusBadge}>{session.status}</Text>
          </View>
        </View>
        <Text style={styles.meta}>
          {session.gameId === 'G64'
            ? `Co-op Tower • Height ${Number((publicState.tower as { height?: number } | undefined)?.height ?? 0)} • Sync #${session.seq}`
            : session.gameId === 'G65'
              ? `Reaction Duel • Best of 5 (First to 3) • Sync #${session.seq}`
              : session.gameId === 'G66'
                ? `Speed Draw & Guess • Turn ${Number((publicState.draw as { turnNumber?: number } | undefined)?.turnNumber ?? 1)}/${Number((publicState.draw as { maxTurns?: number } | undefined)?.maxTurns ?? 4)} • Sync #${session.seq}`
                : `Round ${session.currentRound} of ${session.maxRounds} • Sync #${session.seq}`}
        </Text>
      </View>

      <View style={styles.boardCard}>
        {children ?? (
          <Text style={styles.statePreview}>
            State: {JSON.stringify(publicState)}
          </Text>
        )}
      </View>

      <GameSafetyActions
        sessionId={session.id}
        matchId={session.matchId}
        onExitGame={onExitGame}
        onRetry={onRetry}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: 14 },
  headerCard: {
    padding: 16,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.borderInput,
    gap: 6,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  pauseBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.borderInput,
    backgroundColor: '#FFFFFF',
  },
  pauseText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.textPrimary,
  },
  gameTitle: { fontFamily: fonts.extraBold, fontSize: 20, color: colors.textPrimary },
  statusBadge: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.brandPrimary,
    backgroundColor: '#F3E8FF',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    overflow: 'hidden',
  },
  meta: { fontFamily: fonts.medium, fontSize: 13, color: colors.textSecondary },
  boardCard: {
    padding: 18,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.borderInput,
    minHeight: 160,
    justifyContent: 'center',
  },
  statePreview: { fontFamily: fonts.regular, fontSize: 13, color: colors.textSecondary },
});
