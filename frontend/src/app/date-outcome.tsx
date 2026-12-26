import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MediaPromptsBackground } from '../components/MediaPromptsBackground';
import { PrimaryGradientButton } from '../components/PrimaryGradientButton';
import { SecondaryButton } from '../components/SecondaryButton';
import { BackArrowIcon } from '../components/aboutMe/AboutMeIcons';
import { colors, fonts } from '../theme/tokens';

export default function DateOutcomeRoute() {
  const { status, matchId } = useLocalSearchParams<{
    status?: string;
    matchId?: string;
  }>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();

  const isExpired = status === 'EXPIRED';
  const isCancelled = status === 'CANCELLED';

  const isWide = width >= 600;
  const horizontalPadding = isWide
    ? Math.max(36, Math.round((width - 420) / 2))
    : 22;

  const title = isExpired
    ? 'Invitation expired'
    : isCancelled
      ? 'Date cancelled'
      : 'Invitation declined';

  const subtitle = isExpired
    ? 'This date invitation expired before both of you approved. Your match is still active.'
    : isCancelled
      ? 'This date plan was cancelled. Your match remains active so you can plan again anytime.'
      : 'No worries — your match is still active. You can propose a new plan or keep chatting.';

  return (
    <LinearGradient colors={colors.canvasGradient} style={styles.root}>
      <MediaPromptsBackground topSparkleOffset={insets.top + 20} />

      <View
        style={[
          styles.content,
          {
            paddingTop: insets.top + 60,
            paddingBottom: Math.max(insets.bottom, 20) + 20,
            paddingHorizontal: horizontalPadding,
          },
        ]}
      >
        <View style={styles.card}>
          <Text style={styles.title} testID="date-outcome-title">
            {title}
          </Text>
          <Text style={styles.subtitle}>{subtitle}</Text>
        </View>

        <View style={styles.actions}>
          {matchId ? (
            <PrimaryGradientButton
              label="New Plan"
              onPress={() =>
                router.replace(`/plan-date?matchId=${encodeURIComponent(matchId)}` as never)
              }
            />
          ) : null}
          <SecondaryButton
            label="Return to Chat"
            onPress={() =>
              router.replace(
                matchId ? (`/chat/${encodeURIComponent(matchId)}` as never) : ('/(tabs)/chats' as never)
              )
            }
          />
        </View>
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { flex: 1, justifyContent: 'space-between' },
  card: {
    backgroundColor: 'rgba(255,255,255,0.94)',
    borderRadius: 20,
    borderWidth: 1.2,
    borderColor: '#E2C9F9',
    padding: 24,
    alignItems: 'center',
  },
  title: {
    fontFamily: fonts.extraBold,
    fontSize: 26,
    color: colors.brandPrimary,
    textAlign: 'center',
  },
  subtitle: {
    marginTop: 10,
    fontFamily: fonts.medium,
    fontSize: 14,
    lineHeight: 21,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  actions: { gap: 12 },
});
