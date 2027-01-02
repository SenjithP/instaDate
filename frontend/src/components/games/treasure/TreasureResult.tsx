import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, fonts } from '../../../theme/tokens';

interface TreasureResultProps {
  cupsFoundByUser: Record<string, number>;
  cupsRequired?: number;
  winnerId: string | null;
  endReason?: 'FOUND_ALL_CUPS' | 'ABANDONED' | 'EXPIRED' | null;
  userId?: string;
}

export function TreasureResult({
  cupsFoundByUser,
  cupsRequired = 3,
  winnerId,
  endReason,
  userId,
}: TreasureResultProps) {
  const entries = Object.entries(cupsFoundByUser);
  const headline =
    endReason === 'ABANDONED' || endReason === 'EXPIRED'
      ? 'Treasure Hunt Ended Early — Hidden Cups Stay Private'
      : winnerId
        ? winnerId === userId
          ? 'You Found All 3 Coffee Cups!'
          : 'Your Match Found All 3 Coffee Cups!'
        : 'Treasure Hunt Finished';

  return (
    <View style={styles.box} testID="treasure-result-box">
      <Text style={styles.headline}>{headline}</Text>
      {entries.map(([uid, count]) => (
        <View key={uid} style={styles.row}>
          <Text style={styles.label}>{uid === userId ? 'You' : 'Match'}</Text>
          <Text style={styles.value}>
            {count}/{cupsRequired} cups
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    width: '100%',
    borderRadius: 14,
    backgroundColor: '#FFF7ED',
    padding: 14,
    gap: 8,
  },
  headline: { fontFamily: fonts.extraBold, fontSize: 15, color: colors.textPrimary, textAlign: 'center' },
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  label: { fontFamily: fonts.bold, fontSize: 13, color: colors.textSecondary },
  value: { fontFamily: fonts.extraBold, fontSize: 14, color: colors.textPrimary },
});
