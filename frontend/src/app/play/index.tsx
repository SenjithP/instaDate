import { router } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  gamesApi,
  type GameCatalogItem,
  type GameInvitationRecord,
  type GameSessionRecord,
} from '../../services/games';
import { questsApi, type TreasureHuntRecord } from '../../services/quests';
import { colors, fonts, shadows } from '../../theme/tokens';

const FILTERS = ['ALL', 'GAME', 'EXPERIENCE', 'ICEBREAKER', 'COOP', 'CREATIVE'] as const;

export default function PlayHomeScreen() {
  const insets = useSafeAreaInsets();
  const [games, setGames] = useState<GameCatalogItem[]>([]);
  const [activeSessions, setActiveSessions] = useState<GameSessionRecord[]>([]);
  const [pendingInvitations, setPendingInvitations] = useState<GameInvitationRecord[]>([]);
  const [activeHunts, setActiveHunts] = useState<TreasureHuntRecord[]>([]);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const [catalogRes, recoveryRes, huntsRes] = await Promise.all([
        gamesApi.getCatalog(),
        gamesApi.getActiveRecovery().catch(() => ({ sessions: [], invitations: [] })),
        questsApi.listActiveHunts().catch(() => ({ hunts: [] })),
      ]);
      setGames(catalogRes.games);
      setActiveSessions(recoveryRes.sessions);
      setPendingInvitations(recoveryRes.invitations);
      setActiveHunts(huntsRes.hunts);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Play Hub');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filteredGames = useMemo(() => {
    if (filter === 'ALL') return games;
    if (filter === 'GAME' || filter === 'EXPERIENCE') {
      return games.filter((g) => (g.config?.kind ?? 'GAME') === filter);
    }
    return games.filter((g) => g.category === filter);
  }, [filter, games]);

  return (
    <ScrollView
      style={[styles.container, { paddingTop: insets.top + 12 }]}
      contentContainerStyle={styles.content}
    >
      <Text style={styles.title}>Play Hub</Text>
      <Text style={styles.subtitle}>
        Pick a quick game or shared dating experience with an active match.
      </Text>

      <Pressable
        accessibilityRole="button"
        onPress={() => router.push('/quest/setup' as never)}
        style={styles.bannerCard}
      >
        <Text style={styles.bannerTitle}>Treasure Hunt (2 Players)</Text>
        <Text style={styles.subtitle}>
          Co-create safe public clues, verify checkpoints & reveal your meeting spot.
        </Text>
      </Pressable>

      {activeHunts.length > 0 && (
        <View style={styles.bannerCard}>
          <Text style={styles.bannerTitle}>Active & Invited Treasure Hunts</Text>
          {activeHunts.map((h) => {
            const targetRoute =
              h.status === 'INVITED' || h.status === 'AREA_AGREEMENT'
                ? `/quest/area-agreement?huntId=${encodeURIComponent(h.id)}`
                : h.status === 'CLUE_EDITING' || h.status === 'CLUE_REVIEW'
                  ? h.myRole === 'TREASURE'
                    ? `/quest/clue-editor?huntId=${encodeURIComponent(h.id)}`
                    : `/quest/hunt-progress?huntId=${encodeURIComponent(h.id)}`
                  : h.status === 'FINAL_MEETING'
                    ? `/quest/final-meeting-point?huntId=${encodeURIComponent(h.id)}`
                    : `/quest/hunt-progress?huntId=${encodeURIComponent(h.id)}`;
            return (
              <Pressable
                key={h.id}
                accessibilityRole="button"
                style={styles.bannerBtn}
                onPress={() => router.push(targetRoute as never)}
              >
                <Text style={styles.bannerBtnText}>
                  {h.areaProposal.venueName} ({h.status} • {h.myRole ?? 'PLAYER'})
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}

      {pendingInvitations.length > 0 && (
        <View style={styles.bannerCard}>
          <Text style={styles.bannerTitle}>Pending Game Invitation</Text>
          {pendingInvitations.map((inv) => (
            <Pressable
              key={inv.id}
              accessibilityRole="button"
              style={styles.bannerBtn}
              onPress={() => router.push(`/play/invitation/${inv.id}` as never)}
            >
              <Text style={styles.bannerBtnText}>
                Open {inv.gameId} Invitation ({inv.mode})
              </Text>
            </Pressable>
          ))}
        </View>
      )}

      {activeSessions.length > 0 && (
        <View style={styles.bannerCard}>
          <Text style={styles.bannerTitle}>Resume Active Session</Text>
          {activeSessions.map((sess) => (
            <Pressable
              key={sess.id}
              accessibilityRole="button"
              style={styles.bannerBtn}
              onPress={() => {
                if (sess.status === 'WAITING') {
                  router.push(`/play/lobby/${sess.id}` as never);
                } else if (sess.status === 'PAUSED') {
                  router.push(`/play/paused/${sess.id}` as never);
                } else {
                  router.push(`/play/session/${sess.id}` as never);
                }
              }}
            >
              <Text style={styles.bannerBtnText}>
                Resume {sess.gameId} ({sess.status})
              </Text>
            </Pressable>
          ))}
        </View>
      )}

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterRow}
      >
        {FILTERS.map((f) => {
          const active = filter === f;
          return (
            <Pressable
              key={f}
              accessibilityRole="button"
              onPress={() => setFilter(f)}
              style={[styles.chip, active && styles.chipActive]}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {f}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.brandPrimary} />
        </View>
      ) : error ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{error}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => void loadData()}
            style={styles.retryBtn}
          >
            <Text style={styles.retryText}>Retry</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.grid}>
          {filteredGames.map((game) => (
            <Pressable
              key={game.gameId}
              accessibilityRole="button"
              style={styles.card}
              onPress={() =>
                router.push(`/play/details/${encodeURIComponent(game.gameId)}` as never)
              }
            >
              <View style={styles.cardHeader}>
                <Text style={styles.badge}>
                  {game.config?.kind === 'EXPERIENCE' ? 'EXPERIENCE' : game.category}
                </Text>
                <Text style={styles.duration}>
                  {game.estimatedDurationMinutes} min
                </Text>
              </View>
              <Text style={styles.cardTitle}>{game.title}</Text>
              <Text style={styles.cardDesc}>{game.description}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.canvasBase },
  content: { paddingHorizontal: 18, paddingBottom: 36, gap: 14 },
  title: { fontFamily: fonts.extraBold, fontSize: 28, color: colors.textPrimary },
  subtitle: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.textSecondary,
    lineHeight: 20,
  },
  filterRow: { gap: 8, paddingVertical: 4 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.borderInput,
  },
  chipActive: {
    backgroundColor: colors.brandPrimary,
    borderColor: colors.brandPrimary,
  },
  chipText: { fontFamily: fonts.bold, fontSize: 12, color: colors.textSecondary },
  chipTextActive: { color: '#FFFFFF' },
  bannerCard: {
    padding: 14,
    borderRadius: 16,
    backgroundColor: '#F3E8FF',
    borderWidth: 1,
    borderColor: colors.brandPrimary,
    gap: 8,
  },
  bannerTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.brandPrimary },
  bannerBtn: {
    backgroundColor: colors.brandPrimary,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  bannerBtnText: { fontFamily: fonts.bold, fontSize: 14, color: '#FFFFFF' },
  center: { paddingVertical: 40, alignItems: 'center' },
  errorBox: { padding: 16, borderRadius: 14, backgroundColor: '#FFF5F5', gap: 10 },
  errorText: { fontFamily: fonts.medium, color: colors.error, fontSize: 14 },
  retryBtn: {
    alignSelf: 'flex-start',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: colors.brandPrimary,
  },
  retryText: { fontFamily: fonts.bold, color: '#FFFFFF', fontSize: 13 },
  grid: { gap: 12 },
  card: {
    padding: 16,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.borderInput,
    gap: 6,
    ...shadows.card,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  badge: {
    fontFamily: fonts.bold,
    fontSize: 11,
    color: colors.brandPrimary,
    backgroundColor: '#F3E8FF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    overflow: 'hidden',
  },
  duration: { fontFamily: fonts.medium, fontSize: 12, color: colors.textSecondary },
  cardTitle: { fontFamily: fonts.bold, fontSize: 17, color: colors.textPrimary },
  cardDesc: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textSecondary,
    lineHeight: 19,
  },
});
