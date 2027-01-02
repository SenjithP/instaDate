import { router, useLocalSearchParams } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts } from '../../theme/tokens';

export default function InviteDeclinedScreen() {
  const insets = useSafeAreaInsets();
  const { matchId } = useLocalSearchParams<{ matchId?: string }>();

  return (
    <View style={[styles.container, { paddingTop: insets.top + 24 }]}>
      <View style={styles.card}>
        <Text style={styles.title}>No Problem</Text>
        <Text style={styles.body}>
          The game invitation was declined. Your match stays active with zero penalty—you can continue chatting or plan a date whenever you both like.
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            if (matchId) {
              router.replace(`/chat/${encodeURIComponent(matchId)}` as never);
            } else {
              router.replace('/(tabs)/chats' as never);
            }
          }}
          style={styles.primaryBtn}
        >
          <Text style={styles.primaryText}>Return to Normal Chat</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.canvasBase,
    paddingHorizontal: 20,
    justifyContent: 'center',
  },
  card: {
    padding: 24,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.borderInput,
    gap: 14,
  },
  title: { fontFamily: fonts.extraBold, fontSize: 22, color: colors.textPrimary },
  body: {
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.textSecondary,
    lineHeight: 22,
  },
  primaryBtn: {
    backgroundColor: colors.brandPrimary,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  primaryText: { fontFamily: fonts.bold, color: '#FFFFFF', fontSize: 15 },
});
