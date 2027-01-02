import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { DicePublicState } from '../../../hooks/useLiarsDice';

interface DiceResultProps {
  dice?: DicePublicState | undefined;
  userId?: string | undefined;
  winnerId?: string | null | undefined;
  defaultRevealed?: boolean;
  revealed?: boolean | undefined;
  onReveal?: (() => void) | undefined;
}

export function DiceResult({
  dice,
  userId,
  winnerId,
  defaultRevealed = false,
  revealed: controlledRevealed,
  onReveal,
}: DiceResultProps) {
  const [internalLifted, setInternalLifted] = useState(defaultRevealed);
  const lifted = controlledRevealed ?? internalLifted;
  const handleReveal = () => {
    setInternalLifted(true);
    onReveal?.();
  };
  const revealed = dice?.revealedRollsByUser ?? null;
  const finalBid = dice?.currentBid ?? null;
  const matchingCount = dice?.matchingCount ?? null;
  const effectiveWinner = winnerId ?? dice?.winnerId ?? null;
  const myRoll = userId && revealed ? revealed[userId] : null;
  const oppId = revealed
    ? Object.keys(revealed).find((id) => id !== userId)
    : undefined;
  const oppRoll = oppId && revealed ? revealed[oppId] : null;

  if (dice?.phase !== 'CUPS_REVEALED' || !revealed || !finalBid) {
    return (
      <View style={styles.card} testID="dice-result-hidden">
        <Text style={styles.title}>Game Ended Early</Text>
        <Text style={styles.body}>
          Dice remain hidden because the round did not end with a challenge.
        </Text>
      </View>
    );
  }

  if (!lifted) {
    return (
      <View style={styles.card} testID="dice-reveal-prompt">
        <Text style={styles.eyebrow}>CHALLENGE CALLED</Text>
        <Text style={styles.title}>Ready to Lift the Cups?</Text>
        <Text style={styles.body}>
          Final bid: <Text style={styles.strong}>{finalBid.count} × {finalBid.face}&apos;s</Text>.
          Tap Reveal to lift both cups and see who won!
        </Text>
        <Pressable
          accessibilityRole="button"
          testID="dice-reveal-btn"
          onPress={handleReveal}
          style={styles.revealBtn}
        >
          <Text style={styles.revealBtnText}>Reveal</Text>
        </Pressable>
      </View>
    );
  }

  const bidHeld = (matchingCount ?? 0) >= finalBid.count;
  const didIWin = Boolean(userId && effectiveWinner === userId);

  return (
    <View style={styles.card} testID="dice-result-card">
      <Text style={styles.eyebrow}>CHALLENGE REVEAL</Text>
      <Text style={styles.title}>
        {didIWin ? 'You Won the Bluff!' : 'Match Won the Bluff!'}
      </Text>
      <Text style={styles.body}>
        Final bid: <Text style={styles.strong}>{finalBid.count} × {finalBid.face}&apos;s</Text>.{' '}
        Total matching {finalBid.face}&apos;s across all 6 dice:{' '}
        <Text style={styles.strong}>{matchingCount ?? 0}</Text>.{' '}
        {bidHeld ? 'The bid held!' : 'The bid was a bluff!'}
      </Text>

      <View style={styles.cupRow}>
        <View style={styles.cupCol}>
          <Text style={styles.label}>Your Dice</Text>
          <View style={styles.diceRow}>
            {(myRoll ?? []).map((val, i) => {
              const matched = val === finalBid.face;
              return (
                <View
                  key={`res-my-${i}`}
                  style={[styles.dieBox, matched && styles.dieMatched]}
                >
                  <Text style={[styles.dieText, matched && styles.dieTextMatched]}>
                    {val}
                  </Text>
                </View>
              );
            })}
          </View>
        </View>

        <View style={styles.cupCol}>
          <Text style={styles.label}>Match&apos;s Dice</Text>
          <View style={styles.diceRow}>
            {(oppRoll ?? []).map((val, i) => {
              const matched = val === finalBid.face;
              return (
                <View
                  key={`res-opp-${i}`}
                  style={[styles.dieBox, matched && styles.dieMatched]}
                >
                  <Text style={[styles.dieText, matched && styles.dieTextMatched]}>
                    {val}
                  </Text>
                </View>
              );
            })}
          </View>
        </View>
      </View>

      <Text style={styles.note}>For fun only — no coins or stakes.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#374151',
    backgroundColor: '#111827',
    padding: 16,
    gap: 12,
  },
  eyebrow: {
    color: '#F59E0B',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
  },
  title: {
    color: '#F9FAFB',
    fontSize: 18,
    fontWeight: '800',
  },
  body: {
    color: '#D1D5DB',
    fontSize: 13,
    lineHeight: 19,
  },
  strong: {
    color: '#FDE68A',
    fontWeight: '800',
  },
  cupRow: {
    gap: 12,
  },
  cupCol: {
    gap: 6,
  },
  label: {
    color: '#9CA3AF',
    fontSize: 12,
    fontWeight: '700',
  },
  diceRow: {
    flexDirection: 'row',
    gap: 8,
  },
  dieBox: {
    width: 42,
    height: 42,
    borderRadius: 10,
    backgroundColor: '#1F2937',
    borderWidth: 1,
    borderColor: '#4B5563',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dieMatched: {
    backgroundColor: '#F59E0B',
    borderColor: '#FDE68A',
  },
  dieText: {
    color: '#E5E7EB',
    fontSize: 18,
    fontWeight: '800',
  },
  dieTextMatched: {
    color: '#111827',
  },
  note: {
    color: '#9CA3AF',
    fontSize: 12,
  },
  revealBtn: {
    backgroundColor: '#F59E0B',
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
  },
  revealBtnText: {
    color: '#111827',
    fontSize: 15,
    fontWeight: '800',
  },
});
