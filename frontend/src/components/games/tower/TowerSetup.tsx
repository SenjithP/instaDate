import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, fonts } from '../../../theme/tokens';

interface TowerSetupProps {
  hostId: string;
  userId?: string;
}

export function TowerSetup({ hostId, userId }: TowerSetupProps) {
  const youStart = Boolean(userId && userId === hostId);

  return (
    <View style={styles.container} testID="tower-setup">
      <Text style={styles.heading}>Co-op Tower Stack</Text>
      <Text style={styles.sub}>
        Take turns dropping moving blocks on the shared platform. Overhangs fall
        away — a complete miss ends the run!
      </Text>

      <View style={styles.platformPreview} accessible accessibilityLabel="Starting tower platform preview">
        <View style={styles.movingPreviewBlock} />
        <View style={styles.basePlatformBlock} />
      </View>

      <View style={styles.rulesBox}>
        <Text style={styles.ruleItem}>• Alternating turns after every successful drop</Text>
        <Text style={styles.ruleItem}>• Only overlapping parts stay on the tower</Text>
        <Text style={styles.ruleItem}>• Beat your personal best height together</Text>
        <Text style={styles.startingBadge} testID="tower-starting-player">
          Starting player: {youStart ? 'You' : 'Match'}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 14,
    borderRadius: 16,
    backgroundColor: '#F5F3FF',
    borderWidth: 1,
    borderColor: '#DDD6FE',
    gap: 10,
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
  platformPreview: {
    height: 76,
    borderRadius: 12,
    backgroundColor: '#1E1B4B',
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingBottom: 14,
    gap: 10,
  },
  movingPreviewBlock: {
    width: '44%',
    height: 14,
    borderRadius: 4,
    backgroundColor: '#A78BFA',
    transform: [{ translateX: -24 }],
  },
  basePlatformBlock: {
    width: '56%',
    height: 16,
    borderRadius: 4,
    backgroundColor: '#34D399',
  },
  rulesBox: {
    gap: 4,
  },
  ruleItem: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.textPrimary,
  },
  startingBadge: {
    marginTop: 4,
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.brandPrimary,
    textAlign: 'center',
  },
});
