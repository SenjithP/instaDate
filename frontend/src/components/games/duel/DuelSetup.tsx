import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fonts } from '../../../theme/tokens';
import {
  getDuelPreferences,
  setDuelPreferences,
  subscribeDuelPreferences,
} from '../../../utils/duelPreferences';

export function DuelSetup() {
  const [soundCue, setSoundCue] = useState(() => getDuelPreferences().soundEnabled);
  const [vibrationCue, setVibrationCue] = useState(
    () => getDuelPreferences().vibrationEnabled
  );

  useEffect(() => {
    return subscribeDuelPreferences((prefs) => {
      setSoundCue(prefs.soundEnabled);
      setVibrationCue(prefs.vibrationEnabled);
    });
  }, []);

  const handleToggleSound = () => {
    const next = !soundCue;
    setSoundCue(next);
    setDuelPreferences({ soundEnabled: next });
  };

  const handleToggleVibration = () => {
    const next = !vibrationCue;
    setVibrationCue(next);
    setDuelPreferences({ vibrationEnabled: next });
  };

  return (
    <View style={styles.container} testID="duel-setup">
      <Text style={styles.heading}>Reaction Duel</Text>
      <Text style={styles.sub}>
        Best of five rounds (first to 3 wins). Wait for the green GO cue before
        tapping!
      </Text>

      <View style={styles.rulesBox}>
        <Text style={styles.ruleItem}>• First to 3 round wins takes the match</Text>
        <Text style={styles.ruleItem}>• Tapping before GO is a false start (opponent +1)</Text>
        <Text style={styles.ruleItem}>• Ties & missed signals replay with 0 points</Text>
        <Text style={styles.ruleItem}>• Visual GO text always accompanies green cue</Text>
      </View>

      <View style={styles.toggleRow}>
        <Pressable
          accessibilityRole="switch"
          accessibilityState={{ checked: soundCue }}
          onPress={handleToggleSound}
          testID="duel-cue-sound-toggle"
          style={[styles.toggleBtn, soundCue && styles.toggleBtnOn]}
        >
          <Text style={[styles.toggleText, soundCue && styles.toggleTextOn]}>
            Sound: {soundCue ? 'On' : 'Off'}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="switch"
          accessibilityState={{ checked: vibrationCue }}
          onPress={handleToggleVibration}
          testID="duel-cue-vibrate-toggle"
        style={[styles.toggleBtn, vibrationCue && styles.toggleBtnOn]}
        >
          <Text style={[styles.toggleText, vibrationCue && styles.toggleTextOn]}>
            Vibrate: {vibrationCue ? 'On' : 'Off'}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 14,
    borderRadius: 16,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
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
  rulesBox: {
    gap: 4,
  },
  ruleItem: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.textPrimary,
  },
  toggleRow: {
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
  },
  toggleBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.borderInput,
    backgroundColor: '#FFFFFF',
  },
  toggleBtnOn: {
    backgroundColor: '#059669',
    borderColor: '#059669',
  },
  toggleText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.textPrimary,
  },
  toggleTextOn: {
    color: '#FFFFFF',
  },
});
