import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MatchSelector } from '../../../components/games/MatchSelector';
import type { MatchItem } from '../../../services/datingApi';
import { gamesApi, type GameCatalogItem } from '../../../services/games';
import { colors, fonts } from '../../../theme/tokens';

export default function GameDetailsScreen() {
  const insets = useSafeAreaInsets();
  const { gameId, matchId: presetMatchId } = useLocalSearchParams<{
    gameId: string;
    matchId?: string;
  }>();

  const [game, setGame] = useState<GameCatalogItem | null>(null);
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(
    presetMatchId ?? null
  );
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const attemptKeysRef = useRef<Map<string, string>>(new Map());

  useEffect(() => {
    let active = true;
    void (async () => {
      if (!gameId) return;
      try {
        setLoading(true);
        const res = await gamesApi.getCatalogGame(String(gameId));
        if (!active) return;
        setGame(res.game);
        setError(null);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load game details');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [gameId]);

  const handleInvite = async () => {
    if (!game || !selectedMatchId || submitting) return;
    const attemptTarget = `${game.gameId}:${selectedMatchId}`;
    let idempotencyKey = attemptKeysRef.current.get(attemptTarget);
    if (!idempotencyKey) {
      idempotencyKey = `invite_${game.gameId}_${selectedMatchId}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
      attemptKeysRef.current.set(attemptTarget, idempotencyKey);
    }

    try {
      setSubmitting(true);
      const res = await gamesApi.createInvitation({
        gameId: game.gameId,
        matchId: selectedMatchId,
        idempotencyKey,
      });
      attemptKeysRef.current.delete(attemptTarget);
      router.replace(`/play/invitation/${res.invitation.id}` as never);
    } catch (err) {
      try {
        const recovery = await gamesApi.getActiveRecovery();
        const existingPending = recovery.invitations.find(
          (i) =>
            i.gameId === game.gameId &&
            i.matchId === selectedMatchId &&
            i.status === 'PENDING'
        );
        if (existingPending) {
          attemptKeysRef.current.delete(attemptTarget);
          router.replace(`/play/invitation/${existingPending.id}` as never);
          return;
        }
      } catch {
        // Keep stable idempotencyKey for the next manual retry
      }
      Alert.alert(
        'Could not send invitation',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.brandPrimary} />
      </View>
    );
  }

  if (error || !game) {
    return (
      <View style={[styles.center, { padding: 24 }]}>
        <Text style={styles.errorText}>{error ?? 'Game not found'}</Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.back()}
          style={styles.secondaryBtn}
        >
          <Text style={styles.secondaryBtnText}>Go Back</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <ScrollView
      style={[styles.container, { paddingTop: insets.top + 12 }]}
      contentContainerStyle={styles.content}
    >
      <Pressable accessibilityRole="button" onPress={() => router.back()}>
        <Text style={styles.backLink}>← Back to Play Hub</Text>
      </Pressable>

      <Text style={styles.title}>{game.title}</Text>
      <Text style={styles.meta}>
        {game.category} • ~{game.estimatedDurationMinutes} min •{' '}
        {game.config?.syncMode ?? 'REALTIME'}
      </Text>
      <Text style={styles.desc}>{game.description}</Text>

      <View style={styles.infoBox}>
        <Text style={styles.infoHeading}>Safety & Accessibility</Text>
        <Text style={styles.infoBody}>
          • Mutual consent required before starting; you can pause, exit, report, or switch to a normal chat/date at any time.
        </Text>
        <Text style={styles.infoBody}>
          • Accessible controls supported with clear text alternatives and no forced fast-tap penalties outside opt-in games.
        </Text>
      </View>

      <Text style={styles.sectionTitle}>Choose an Eligible Match to Invite</Text>
      <MatchSelector
        selectedMatchId={selectedMatchId}
        onSelectMatch={(m: MatchItem) => setSelectedMatchId(m.id)}
      />

      <Pressable
        accessibilityRole="button"
        disabled={!selectedMatchId || submitting}
        onPress={() => void handleInvite()}
        style={[
          styles.primaryBtn,
          (!selectedMatchId || submitting) && styles.primaryBtnDisabled,
        ]}
      >
        <Text style={styles.primaryBtnText}>
          {submitting ? 'Sending Invitation...' : 'Send Game Invitation'}
        </Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.canvasBase },
  content: { paddingHorizontal: 18, paddingBottom: 40, gap: 14 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12 },
  backLink: { fontFamily: fonts.bold, color: colors.brandPrimary, fontSize: 14 },
  title: { fontFamily: fonts.extraBold, fontSize: 26, color: colors.textPrimary },
  meta: { fontFamily: fonts.bold, fontSize: 13, color: colors.brandPrimary },
  desc: {
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.textSecondary,
    lineHeight: 22,
  },
  infoBox: {
    padding: 14,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.borderInput,
    gap: 6,
  },
  infoHeading: { fontFamily: fonts.bold, fontSize: 14, color: colors.textPrimary },
  infoBody: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textSecondary,
    lineHeight: 19,
  },
  sectionTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.textPrimary,
    marginTop: 6,
  },
  primaryBtn: {
    marginTop: 8,
    backgroundColor: colors.brandPrimary,
    paddingVertical: 15,
    borderRadius: 14,
    alignItems: 'center',
  },
  primaryBtnDisabled: { opacity: 0.45 },
  primaryBtnText: { fontFamily: fonts.bold, fontSize: 16, color: '#FFFFFF' },
  secondaryBtn: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderInput,
  },
  secondaryBtnText: { fontFamily: fonts.bold, color: colors.textPrimary },
  errorText: { fontFamily: fonts.medium, color: colors.error, fontSize: 14 },
});
