import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, fonts } from '../../../theme/tokens';

interface CanvasSetupProps {
  hostId: string;
  userId?: string;
}

export function CanvasSetup({ hostId, userId }: CanvasSetupProps) {
  const isTopArtist = Boolean(userId && userId === hostId);
  return (
    <View style={styles.card} testID="canvas-setup">
      <Text style={styles.title}>Pass-the-Canvas</Text>
      <Text style={styles.role}>
        {isTopArtist
          ? 'Your role: Draw the Top (head & shoulders)'
          : 'Your role: Draw the Bottom (body & legs)'}
      </Text>
      <Text style={styles.desc}>
        1. Top artist draws head & shoulders and places 2 neck marks.{'\n'}
        2. Bottom artist sees ONLY the 2 marks and draws the rest.{'\n'}
        3. Reveal together and save to chat only if you both agree!
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: 14,
    borderRadius: 14,
    backgroundColor: '#FFF7ED',
    borderWidth: 1,
    borderColor: '#FED7AA',
    gap: 6,
  },
  title: { fontFamily: fonts.extraBold, fontSize: 15, color: colors.textPrimary },
  role: { fontFamily: fonts.bold, fontSize: 13, color: '#EA580C' },
  desc: { fontFamily: fonts.medium, fontSize: 12, color: colors.textSecondary, lineHeight: 18 },
});
