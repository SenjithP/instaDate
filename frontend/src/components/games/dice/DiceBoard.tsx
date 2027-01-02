import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { DicePublicState } from '../../../hooks/useLiarsDice';

const DIE_FACES = [1, 2, 3, 4, 5, 6];
const COUNTS = [1, 2, 3, 4, 5, 6];

interface DiceBoardProps {
  dice: DicePublicState;
  myDice: number[];
  hasRolled?: boolean;
  userId?: string | undefined;
  isMyTurn: boolean;
  canChallenge: boolean;
  submitting: boolean;
  actionError: string | null;
  onRoll?: () => void;
  onRaiseBid: (count: number, face: number) => void;
  onChallenge: () => void;
}

function getNextValidBid(current: DicePublicState['currentBid']): {
  count: number;
  face: number;
} {
  if (!current) return { count: 1, face: 1 };
  if (current.face < 6) return { count: current.count, face: current.face + 1 };
  if (current.count < 6) return { count: current.count + 1, face: 1 };
  return { count: 6, face: 6 };
}

export function DiceBoard({
  dice,
  myDice,
  hasRolled = myDice.length === 3,
  userId,
  isMyTurn,
  canChallenge,
  submitting,
  actionError,
  onRoll,
  onRaiseBid,
  onChallenge,
}: DiceBoardProps) {
  const [selectedCount, setSelectedCount] = useState(1);
  const [selectedFace, setSelectedFace] = useState(1);

  useEffect(() => {
    const next = getNextValidBid(dice.currentBid);
    setSelectedCount(next.count);
    setSelectedFace(next.face);
  }, [dice.currentBid?.count, dice.currentBid?.face]);

  const isHigherThanCurrent =
    !dice.currentBid ||
    selectedCount > dice.currentBid.count ||
    (selectedCount === dice.currentBid.count &&
      selectedFace > dice.currentBid.face);

  const isMaxBid =
    dice.currentBid?.count === 6 && dice.currentBid?.face === 6;

  return (
    <View style={styles.container} testID="dice-board">
      <View style={styles.header}>
        <Text style={styles.title}>Liar&apos;s Dice</Text>
        <Text
          style={[styles.turnBadge, (isMyTurn || (dice.phase === 'ROLLING' && !hasRolled)) && styles.turnBadgeActive]}
          testID="dice-turn-status"
        >
          {dice.phase === 'CUPS_REVEALED'
            ? 'Challenge Called'
            : dice.phase === 'ROLLING'
              ? hasRolled
                ? 'Waiting for Match Roll'
                : 'Roll Your Dice'
              : isMyTurn
                ? 'Your Turn'
                : "Match's Turn"}
        </Text>
      </View>

      {dice.phase === 'ROLLING' && (
        <View style={styles.bidCard} testID="dice-roll-panel">
          <Text style={styles.sectionLabel}>PRIVATE ROLL</Text>
          <Text style={styles.noBidText}>
            {hasRolled
              ? 'Your 3 private dice are locked. Waiting for your match to roll.'
              : 'Tap Roll to generate your 3 secret dice. You can only roll once.'}
          </Text>
          <Pressable
            accessibilityRole="button"
            testID="dice-roll-btn"
            disabled={hasRolled || submitting || !onRoll}
            onPress={() => onRoll?.()}
            style={[
              styles.bidBtn,
              (hasRolled || submitting || !onRoll) && styles.btnDisabled,
            ]}
          >
            <Text style={styles.bidBtnText}>
              {hasRolled ? 'Rolled' : submitting ? 'Rolling...' : 'Roll'}
            </Text>
          </Pressable>
        </View>
      )}

      <View style={styles.cupCard} testID="dice-my-cup">
        <Text style={styles.sectionLabel}>YOUR PRIVATE CUP (HIDDEN)</Text>
        <View style={styles.diceRow}>
          {(myDice.length > 0 ? myDice : [null, null, null]).map((val, idx) => (
            <View key={`my-die-${idx}`} style={styles.dieBox}>
              <Text style={styles.dieText}>{val ?? '?'}</Text>
            </View>
          ))}
        </View>
      </View>

      <View style={styles.cupCard} testID="dice-opponent-cup">
        <Text style={styles.sectionLabel}>MATCH&apos;S CUP</Text>
        <View style={styles.diceRow}>
          {[0, 1, 2].map((idx) => (
            <View key={`opp-die-${idx}`} style={styles.hiddenDieBox}>
              <Text style={styles.hiddenDieText}>?</Text>
            </View>
          ))}
        </View>
      </View>

      <View style={styles.bidCard} testID="dice-current-bid">
        <Text style={styles.sectionLabel}>CURRENT BID</Text>
        {dice.currentBid ? (
          <Text style={styles.currentBidText}>
            {dice.currentBid.count} × {dice.currentBid.face}&apos;s{' '}
            <Text style={styles.bidByText}>
              ({dice.currentBid.userId === userId ? 'by you' : 'by match'})
            </Text>
          </Text>
        ) : (
          <Text style={styles.noBidText}>No bid yet — make the opening bid!</Text>
        )}
      </View>

      {actionError && (
        <View style={styles.errorBox} testID="dice-action-error">
          <Text style={styles.errorText}>{actionError}</Text>
        </View>
      )}

      <View style={styles.selectorCard}>
        <Text style={styles.sectionLabel}>COUNT (1–6)</Text>
        <View style={styles.chipRow}>
          {COUNTS.map((c) => (
            <Pressable
              key={`count-${c}`}
              accessibilityRole="button"
              testID={`dice-count-${c}`}
              disabled={!isMyTurn || submitting}
              onPress={() => setSelectedCount(c)}
              style={[
                styles.chip,
                selectedCount === c && styles.chipSelected,
                (!isMyTurn || submitting) && styles.chipDisabled,
              ]}
            >
              <Text
                style={[
                  styles.chipText,
                  selectedCount === c && styles.chipTextSelected,
                ]}
              >
                {c}
              </Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.sectionLabel}>FACE (1–6, NO WILDCARDS)</Text>
        <View style={styles.chipRow}>
          {DIE_FACES.map((f) => (
            <Pressable
              key={`face-${f}`}
              accessibilityRole="button"
              testID={`dice-face-${f}`}
              disabled={!isMyTurn || submitting}
              onPress={() => setSelectedFace(f)}
              style={[
                styles.chip,
                selectedFace === f && styles.chipSelected,
                (!isMyTurn || submitting) && styles.chipDisabled,
              ]}
            >
              <Text
                style={[
                  styles.chipText,
                  selectedFace === f && styles.chipTextSelected,
                ]}
              >
                {f}
              </Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.actionRow}>
          <Pressable
            accessibilityRole="button"
            testID="dice-raise-bid-btn"
            disabled={!isMyTurn || submitting || !isHigherThanCurrent || isMaxBid}
            onPress={() => onRaiseBid(selectedCount, selectedFace)}
            style={[
              styles.bidBtn,
              (!isMyTurn || submitting || !isHigherThanCurrent || isMaxBid) &&
                styles.btnDisabled,
            ]}
          >
            <Text style={styles.bidBtnText}>
              {submitting
                ? 'Sending...'
                : `Bid ${selectedCount} × ${selectedFace}`}
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            testID="dice-challenge-btn"
            disabled={!canChallenge || submitting}
            onPress={onChallenge}
            style={[
              styles.challengeBtn,
              (!canChallenge || submitting) && styles.btnDisabled,
            ]}
          >
            <Text style={styles.challengeBtnText}>Challenge!</Text>
          </Pressable>
        </View>
      </View>

      {dice.bidHistory.length > 0 && (
        <View style={styles.historyBox} testID="dice-bid-history">
          <Text style={styles.sectionLabel}>BID HISTORY</Text>
          {dice.bidHistory.slice(-5).map((b, i) => (
            <Text key={`hist-${i}-${b.count}-${b.face}`} style={styles.historyText}>
              {b.userId === userId ? 'You' : 'Match'}: {b.count} × {b.face}&apos;s
            </Text>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#374151',
    backgroundColor: '#111827',
    padding: 16,
    gap: 12,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: {
    color: '#F9FAFB',
    fontSize: 18,
    fontWeight: '800',
  },
  turnBadge: {
    color: '#9CA3AF',
    fontSize: 12,
    fontWeight: '700',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#4B5563',
  },
  turnBadgeActive: {
    color: '#FDE68A',
    borderColor: '#F59E0B',
    backgroundColor: 'rgba(245, 158, 11, 0.14)',
  },
  cupCard: {
    backgroundColor: '#1F2937',
    borderRadius: 12,
    padding: 12,
    gap: 8,
  },
  sectionLabel: {
    color: '#9CA3AF',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  diceRow: {
    flexDirection: 'row',
    gap: 10,
  },
  dieBox: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: '#F9FAFB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dieText: {
    color: '#111827',
    fontSize: 22,
    fontWeight: '900',
  },
  hiddenDieBox: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: '#374151',
    borderWidth: 1,
    borderColor: '#4B5563',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hiddenDieText: {
    color: '#9CA3AF',
    fontSize: 20,
    fontWeight: '800',
  },
  bidCard: {
    backgroundColor: '#0F172A',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#334155',
    padding: 12,
    gap: 4,
  },
  currentBidText: {
    color: '#FDE68A',
    fontSize: 20,
    fontWeight: '800',
  },
  bidByText: {
    color: '#9CA3AF',
    fontSize: 13,
    fontWeight: '600',
  },
  noBidText: {
    color: '#9CA3AF',
    fontSize: 13,
  },
  errorBox: {
    backgroundColor: 'rgba(239, 68, 68, 0.14)',
    borderColor: '#EF4444',
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
  },
  errorText: {
    color: '#FCA5A5',
    fontSize: 13,
    fontWeight: '600',
  },
  selectorCard: {
    gap: 8,
  },
  chipRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 6,
  },
  chip: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#374151',
    backgroundColor: '#1F2937',
    alignItems: 'center',
  },
  chipSelected: {
    borderColor: '#F59E0B',
    backgroundColor: '#B45309',
  },
  chipDisabled: {
    opacity: 0.5,
  },
  chipText: {
    color: '#E5E7EB',
    fontSize: 15,
    fontWeight: '700',
  },
  chipTextSelected: {
    color: '#FFFFFF',
  },
  actionRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  bidBtn: {
    flex: 1,
    backgroundColor: '#F59E0B',
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
  },
  bidBtnText: {
    color: '#111827',
    fontSize: 14,
    fontWeight: '800',
  },
  challengeBtn: {
    flex: 1,
    backgroundColor: '#DC2626',
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
  },
  challengeBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  btnDisabled: {
    opacity: 0.45,
  },
  historyBox: {
    borderTopWidth: 1,
    borderTopColor: '#1F2937',
    paddingTop: 10,
    gap: 4,
  },
  historyText: {
    color: '#D1D5DB',
    fontSize: 12,
  },
});
