import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, fonts } from '../../../theme/tokens';

interface DrawSetupProps {
  hostId: string;
  userId?: string;
}

export function DrawSetup({ hostId, userId }: DrawSetupProps) {
  const youDrawFirst = Boolean(userId && userId === hostId);

  return (
    <View style={styles.container} testID="draw-setup">
      <Text style={styles.heading}>Speed Draw & Guess</Text>
      <Text style={styles.sub}>
        One player sketches a secret word for 20 seconds while the other guesses.
        Roles swap every turn so both players get equal turns!
      </Text>
      <View style={styles.rulesBox}>
        <Text style={styles.ruleItem}>• First turn: {youDrawFirst ? 'You draw' : 'Match draws'}</Text>
        <Text style={styles.ruleItem}>• Only the artist sees the secret word</Text>
        <Text style={styles.ruleItem}>• First correct guess wins 1 point & ends turn</Text>
        <Text style={styles.ruleItem}>• 20s timer starts once both players are ready</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 14,
    borderRadius: 16,
    backgroundColor: '#FFF7ED',
    borderWidth: 1,
    borderColor: '#FED7AA',
    gap: 8,
  },
  heading: {
    fontFamily: fonts.extraBold,
    fontSize: 16,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  sub: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  rulesBox: {
    gap: 4,
  },
  ruleItem: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.textPrimary,
  },
});
