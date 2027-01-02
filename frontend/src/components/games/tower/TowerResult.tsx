import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, fonts } from '../../../theme/tokens';

interface TowerResultProps {
  height: number;
  previousBest: number;
  bestHeight: number;
  isNewRecord: boolean;
  endedEarly: boolean;
}

export function TowerResult({
  height,
  previousBest,
  bestHeight,
  isNewRecord,
  endedEarly,
}: TowerResultProps) {
  return (
    <View style={styles.box} testID="tower-result-box">
      {isNewRecord && !endedEarly && (
        <Text style={styles.recordBadge} testID="tower-new-record">
          New Personal Best Together!
        </Text>
      )}
      <View style={styles.row}>
        <Text style={styles.label}>Shared Height</Text>
        <Text style={styles.value} testID="tower-final-height">
          {height} {height === 1 ? 'block' : 'blocks'}
        </Text>
      </View>
      <View style={styles.row}>
        <Text style={styles.label}>Previous Best</Text>
        <Text style={styles.value} testID="tower-previous-best">
          {previousBest} {previousBest === 1 ? 'block' : 'blocks'}
        </Text>
      </View>
      <View style={styles.row}>
        <Text style={styles.label}>Best Together</Text>
        <Text style={styles.bestValue} testID="tower-best-together">
          {bestHeight} {bestHeight === 1 ? 'block' : 'blocks'}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    width: '100%',
    borderRadius: 14,
    backgroundColor: '#F5F3FF',
    padding: 14,
    gap: 8,
  },
  recordBadge: {
    fontFamily: fonts.extraBold,
    fontSize: 13,
    color: colors.success,
    textAlign: 'center',
    paddingBottom: 4,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  label: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.textSecondary,
  },
  value: {
    fontFamily: fonts.extraBold,
    fontSize: 15,
    color: colors.textPrimary,
  },
  bestValue: {
    fontFamily: fonts.extraBold,
    fontSize: 15,
    color: colors.brandPrimary,
  },
});
