import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

interface DiceSetupProps {
  hostId: string;
  userId?: string | undefined;
}

export function DiceSetup({ hostId, userId }: DiceSetupProps) {
  const isHost = Boolean(userId && hostId === userId);
  return (
    <View style={styles.card} testID="dice-setup-panel">
      <Text style={styles.eyebrow}>PRIVATE ROLL • NO WILDCARDS</Text>
      <Text style={styles.title}>Liar&apos;s Dice</Text>
      <Text style={styles.body}>
        Once both players are ready, tap Roll to generate your 3 secret dice
        (faces 1–6, no wildcards). Place a higher bid on total dice across both
        cups, or challenge if you think your match is bluffing!
      </Text>
      <View style={styles.ruleRow}>
        <Text style={styles.rulePill}>3 Dice Each</Text>
        <Text style={styles.rulePill}>6 Dice Total</Text>
        <Text style={styles.rulePill}>1 Round</Text>
      </View>
      <Text style={styles.note}>
        {isHost
          ? 'You bid first once both players are ready.'
          : 'Your match bids first once both players are ready.'}
      </Text>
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
    gap: 10,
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
  ruleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  rulePill: {
    color: '#FDE68A',
    backgroundColor: '#1F2937',
    borderColor: '#4B5563',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    fontSize: 12,
    fontWeight: '700',
  },
  note: {
    color: '#9CA3AF',
    fontSize: 12,
    fontWeight: '600',
  },
});
