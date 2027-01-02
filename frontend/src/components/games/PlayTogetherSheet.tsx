import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  gamesApi,
  type GameCatalogItem,
  type GameSessionRecord,
} from '../../services/games';
import { colors, fonts } from '../../theme/tokens';

interface PlayTogetherSheetProps {
  visible: boolean;
  matchId: string;
  onClose: () => void;
  onInvited?: (invitationId: string, gameId: string) => void;
}

export function PlayTogetherSheet({
  visible,
  matchId,
  onClose,
}: PlayTogetherSheetProps) {
  const [games, setGames] = useState<GameCatalogItem[]>([]);
  const [activeSessions, setActiveSessions] = useState<GameSessionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    void (async () => {
      try {
        setLoading(true);
        const [res, recovery] = await Promise.all([
          gamesApi.getCatalog(),
          gamesApi.getActiveRecovery().catch(() => ({ sessions: [], invitations: [] })),
        ]);
        if (!active) return;
        setGames(res.games);
        setActiveSessions(
          (recovery.sessions ?? []).filter(
            (s) =>
              s.matchId === matchId &&
              (s.status === 'WAITING' || s.status === 'ACTIVE' || s.status === 'PAUSED')
          )
        );
        setError(null);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load activities');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [matchId, visible]);

  const handleResumeSession = (s: GameSessionRecord) => {
    onClose();
    if (s.status === 'WAITING') {
      router.push(`/play/lobby/${encodeURIComponent(s.id)}` as never);
    } else if (s.status === 'PAUSED') {
      router.push(`/play/paused/${encodeURIComponent(s.id)}` as never);
    } else {
      router.push(`/play/session/${encodeURIComponent(s.id)}` as never);
    }
  };

  const handleOpenDetails = (gameId: string) => {
    onClose();
    router.push(
      `/play/details/${encodeURIComponent(gameId)}?matchId=${encodeURIComponent(matchId)}` as never
    );
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>Play Together</Text>
            <Pressable accessibilityRole="button" onPress={onClose}>
              <Text style={styles.closeText}>Close</Text>
            </Pressable>
          </View>

          {loading ? (
            <ActivityIndicator size="large" color={colors.brandPrimary} />
          ) : error ? (
            <Text style={styles.errorText}>{error}</Text>
          ) : (
            <ScrollView style={styles.list} contentContainerStyle={{ gap: 10 }}>
              {activeSessions.map((s) => (
                <Pressable
                  key={`resume-${s.id}`}
                  accessibilityRole="button"
                  onPress={() => handleResumeSession(s)}
                  style={[styles.item, { backgroundColor: '#FFF7ED', borderColor: '#EA580C', borderWidth: 1.5 }]}
                  testID={`resume-active-game-${s.gameId}`}
                >
                  <Text style={[styles.itemTitle, { color: '#C2410C' }]}>
                    Resume Game {s.gameId}
                  </Text>
                  <Text style={styles.itemMeta}>
                    Status: {s.status} • Tap to continue right where you left off
                  </Text>
                </Pressable>
              ))}
              {games.map((g) => (
                <Pressable
                  key={g.gameId}
                  accessibilityRole="button"
                  onPress={() => handleOpenDetails(g.gameId)}
                  style={styles.item}
                >
                  <Text style={styles.itemTitle}>{g.title}</Text>
                  <Text style={styles.itemMeta}>
                    {g.category} • ~{g.estimatedDurationMinutes} min • Review rules & invite
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(18, 8, 32, 0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    maxHeight: '78%',
    gap: 14,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: { fontFamily: fonts.extraBold, fontSize: 20, color: colors.textPrimary },
  closeText: { fontFamily: fonts.bold, fontSize: 14, color: colors.brandPrimary },
  errorText: { fontFamily: fonts.medium, color: colors.error },
  list: { maxHeight: 380 },
  item: {
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.borderInput,
    gap: 3,
  },
  itemTitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.textPrimary },
  itemMeta: { fontFamily: fonts.medium, fontSize: 12, color: colors.textSecondary },
  detailBox: { gap: 12 },
  selectedTitle: { fontFamily: fonts.bold, fontSize: 18, color: colors.textPrimary },
  selectedDesc: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.textSecondary,
    lineHeight: 20,
  },
  ruleText: { fontFamily: fonts.medium, fontSize: 13, color: colors.brandPrimary },
  actionRow: { flexDirection: 'row', gap: 10, marginTop: 6 },
  secondaryBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderInput,
    alignItems: 'center',
  },
  secondaryText: { fontFamily: fonts.bold, color: colors.textPrimary },
  primaryBtn: {
    flex: 2,
    paddingVertical: 13,
    borderRadius: 12,
    backgroundColor: colors.brandPrimary,
    alignItems: 'center',
  },
  primaryText: { fontFamily: fonts.bold, color: '#FFFFFF' },
});
