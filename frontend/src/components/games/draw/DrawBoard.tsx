import React, { useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { DrawPublicState, DrawStroke } from '../../../hooks/useSpeedDraw';
import { colors, fonts } from '../../../theme/tokens';
import { DrawCanvas } from './DrawCanvas';

interface DrawBoardProps {
  draw: DrawPublicState;
  isArtist: boolean;
  isGuesser: boolean;
  secretWord: string | null;
  myScore: number;
  opponentScore: number;
  remainingSeconds: number;
  isFrozen: boolean;
  submitting: boolean;
  actionError?: string | null;
  reported: boolean;
  onSubmitStrokes: (strokes: DrawStroke[]) => void;
  onSubmitGuess: (guess: string) => Promise<boolean> | boolean | void;
  onSwitchRoles?: () => void;
  onRetryStrokes?: () => void;
  hasPendingStrokes?: boolean;
  onReportDrawing: () => void;
}

export function DrawBoard({
  draw,
  isArtist,
  isGuesser,
  secretWord,
  myScore,
  opponentScore,
  remainingSeconds,
  isFrozen,
  submitting,
  actionError,
  reported,
  onSubmitStrokes,
  onSubmitGuess,
  onSwitchRoles,
  onRetryStrokes,
  hasPendingStrokes,
  onReportDrawing,
}: DrawBoardProps) {
  const [guessText, setGuessText] = useState('');
  const canDraw = Boolean(isArtist && draw.phase === 'DRAWING' && !isFrozen);
  const canGuess = Boolean(isGuesser && draw.phase === 'DRAWING' && !isFrozen && !submitting);

  const handleSendGuess = async () => {
    const trimmed = guessText.trim();
    if (!trimmed || !canGuess) return;
    const ok = await onSubmitGuess(trimmed);
    if (ok !== false) {
      setGuessText('');
    }
  };

  return (
    <View style={styles.wrapper} testID="draw-board">
      <View style={styles.statsRow}>
        <View style={styles.statBadge}>
          <Text style={styles.statLabel}>TURN</Text>
          <Text style={styles.statValue}>
            {draw.turnNumber}/{draw.maxTurns}
          </Text>
        </View>
        <View style={styles.statBadge}>
          <Text style={styles.statLabel}>TIME</Text>
          <Text style={styles.statValue} testID="draw-timer">
            {remainingSeconds}s
          </Text>
        </View>
        <View style={styles.statBadge}>
          <Text style={styles.statLabel}>SCORE</Text>
          <Text style={styles.statValue} testID="draw-score">
            {myScore}–{opponentScore}
          </Text>
        </View>
      </View>

      <View style={styles.roleBanner}>
        <Text style={styles.roleText} testID="draw-role-badge">
          {isArtist ? 'You are drawing!' : 'You are guessing!'}
        </Text>
        {isArtist && secretWord && draw.phase === 'DRAWING' && (
          <Text style={styles.secretWord} testID="draw-secret-word">
            Secret word: {secretWord}
          </Text>
        )}
      </View>

      <DrawCanvas
        strokes={draw.strokes}
        canDraw={canDraw}
        onCompleteStroke={(stroke) => onSubmitStrokes([stroke])}
      />

      {draw.phase === 'TURN_RESULT' && draw.revealedWord && (
        <View style={styles.revealBox} testID="draw-reveal-box">
          <Text style={styles.revealText}>
            {draw.lastOutcome === 'GUESSED'
              ? `Guessed! Word was "${draw.revealedWord}"`
              : `Time's up! Word was "${draw.revealedWord}"`}
          </Text>
          {onSwitchRoles && (
            <Pressable
              accessibilityRole="button"
              disabled={submitting}
              onPress={onSwitchRoles}
              testID="draw-switch-roles-btn"
              style={styles.switchBtn}
            >
              <Text style={styles.switchBtnText}>Switch Roles</Text>
            </Pressable>
          )}
        </View>
      )}

      {isGuesser && draw.phase === 'DRAWING' && (
        <View style={styles.guessRow}>
          <TextInput
            value={guessText}
            onChangeText={setGuessText}
            placeholder="Type your guess..."
            maxLength={60}
            editable={canGuess}
            onSubmitEditing={handleSendGuess}
            testID="draw-guess-input"
            style={styles.input}
          />
          <Pressable
            accessibilityRole="button"
            disabled={!canGuess || !guessText.trim()}
            onPress={handleSendGuess}
            testID="draw-guess-btn"
            style={[
              styles.sendBtn,
              (!canGuess || !guessText.trim()) && styles.sendBtnDisabled,
            ]}
          >
            <Text style={styles.sendText}>Guess</Text>
          </Pressable>
        </View>
      )}

      {draw.guesses.length > 0 && (
        <View style={styles.guessList} testID="draw-guess-list">
          {draw.guesses.slice(-4).map((g) => (
            <Text
              key={g.id}
              style={[styles.guessItem, g.correct && styles.guessCorrect]}
            >
              {g.text} {g.correct ? '✓' : ''}
            </Text>
          ))}
        </View>
      )}

      {actionError && (
        <Text style={styles.errorText} testID="draw-error">
          {actionError}
        </Text>
      )}

      {isArtist && hasPendingStrokes && onRetryStrokes && (
        <Pressable
          accessibilityRole="button"
          onPress={onRetryStrokes}
          testID="draw-retry-strokes-btn"
          style={styles.switchBtn}
        >
          <Text style={styles.switchBtnText}>Retry Sync Strokes</Text>
        </Pressable>
      )}

      {!isArtist && (
        <Pressable
          accessibilityRole="button"
          disabled={reported}
          onPress={onReportDrawing}
          testID="draw-report-btn"
          style={styles.reportBtn}
        >
          <Text style={styles.reportText}>
            {reported ? 'Reported Privately' : 'Report Drawing Privately'}
          </Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { width: '100%', gap: 10 },
  statsRow: { flexDirection: 'row', gap: 8 },
  statBadge: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: '#FFF7ED',
    alignItems: 'center',
  },
  statLabel: { fontFamily: fonts.bold, fontSize: 10, color: colors.textSecondary },
  statValue: { fontFamily: fonts.extraBold, fontSize: 18, color: colors.textPrimary },
  roleBanner: {
    padding: 10,
    borderRadius: 12,
    backgroundColor: '#FFEDD5',
    alignItems: 'center',
    gap: 2,
  },
  roleText: { fontFamily: fonts.bold, fontSize: 14, color: colors.textPrimary },
  secretWord: { fontFamily: fonts.extraBold, fontSize: 17, color: '#C2410C' },
  revealBox: {
    padding: 10,
    borderRadius: 12,
    backgroundColor: '#ECFDF5',
    alignItems: 'center',
    gap: 8,
  },
  revealText: { fontFamily: fonts.bold, fontSize: 14, color: '#047857' },
  switchBtn: {
    backgroundColor: colors.brandPrimary,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10,
  },
  switchBtnText: { fontFamily: fonts.bold, color: '#FFFFFF', fontSize: 14 },
  guessRow: { flexDirection: 'row', gap: 8 },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.borderInput,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontFamily: fonts.medium,
    backgroundColor: '#FFFFFF',
  },
  sendBtn: {
    backgroundColor: colors.brandPrimary,
    paddingHorizontal: 16,
    borderRadius: 12,
    justifyContent: 'center',
  },
  sendBtnDisabled: { backgroundColor: '#CBD5E1' },
  sendText: { fontFamily: fonts.bold, color: '#FFFFFF', fontSize: 14 },
  guessList: { gap: 2, paddingHorizontal: 4 },
  guessItem: { fontFamily: fonts.medium, fontSize: 12, color: colors.textSecondary },
  guessCorrect: { fontFamily: fonts.bold, color: '#059669' },
  errorText: { fontFamily: fonts.bold, fontSize: 12, color: colors.error, textAlign: 'center' },
  reportBtn: { alignSelf: 'center', paddingVertical: 4 },
  reportText: { fontFamily: fonts.medium, fontSize: 12, color: colors.textSecondary, textDecorationLine: 'underline' },
});
