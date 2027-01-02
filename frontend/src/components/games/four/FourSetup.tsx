import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { FourPower } from '../../../hooks/useFourInARow';
import { colors, fonts } from '../../../theme/tokens';

interface FourSetupProps {
  selectedPower: FourPower | null;
  onSelectPower: (power: FourPower) => void;
  disabled?: boolean;
  hostId?: string;
  userId?: string;
}

export function FourSetup({
  selectedPower,
  onSelectPower,
  disabled = false,
  hostId,
  userId,
}: FourSetupProps) {
  const starterLabel = hostId
    ? hostId === userId
      ? 'You start first (Red).'
      : 'Your match starts first (Red).'
    : 'Host starts first (Red).';
  return (
    <View style={styles.card} testID="four-setup">
      <Text style={styles.title}>Four in a Row — Choose One Power</Text>
      <Text style={styles.desc}>
        Connect 4 discs horizontally, vertically, or diagonally to win (simultaneous lines draw).{' '}
        {starterLabel} Pick one single-use power below — using it consumes your turn.
      </Text>
      <View style={styles.options} accessibilityRole="radiogroup" accessibilityLabel="Choose one power">
        <Pressable
          accessibilityRole="radio"
          aria-checked={selectedPower === 'REMOVE_PIECE'}
          disabled={disabled}
          onPress={() => onSelectPower('REMOVE_PIECE')}
          style={[
            styles.option,
            selectedPower === 'REMOVE_PIECE' && styles.optionSelected,
          ]}
          testID="four-power-remove-btn"
        >
          <Text
            style={[
              styles.optionTitle,
              selectedPower === 'REMOVE_PIECE' && styles.optionTitleSelected,
            ]}
          >
            Remove Piece
          </Text>
          <Text style={styles.optionSub}>
            Remove one opposing disc and let pieces drop down.
          </Text>
        </Pressable>

        <Pressable
          accessibilityRole="radio"
          aria-checked={selectedPower === 'BLOCK_COLUMN'}
          disabled={disabled}
          onPress={() => onSelectPower('BLOCK_COLUMN')}
          style={[
            styles.option,
            selectedPower === 'BLOCK_COLUMN' && styles.optionSelected,
          ]}
          testID="four-power-block-btn"
        >
          <Text
            style={[
              styles.optionTitle,
              selectedPower === 'BLOCK_COLUMN' && styles.optionTitleSelected,
            ]}
          >
            Block Column
          </Text>
          <Text style={styles.optionSub}>
            Block one open column for your match’s next turn.
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: 14,
    borderRadius: 14,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    gap: 8,
  },
  title: { fontFamily: fonts.extraBold, fontSize: 15, color: colors.textPrimary },
  desc: { fontFamily: fonts.medium, fontSize: 12, color: colors.textSecondary, lineHeight: 17 },
  options: { gap: 8 },
  option: {
    padding: 12,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
    gap: 2,
  },
  optionSelected: { borderColor: '#2563EB', backgroundColor: '#DBEAFE' },
  optionTitle: { fontFamily: fonts.bold, fontSize: 13, color: colors.textPrimary },
  optionTitleSelected: { color: '#1D4ED8' },
  optionSub: { fontFamily: fonts.medium, fontSize: 11, color: colors.textSecondary },
});
