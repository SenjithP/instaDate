import { router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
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
import { useAuth } from '../../../context/AuthContext';
import { TowerResult } from '../../../components/games/tower/TowerResult';
import { DuelResult } from '../../../components/games/duel/DuelResult';
import { DrawResult } from '../../../components/games/draw/DrawResult';
import { randomUUID } from 'expo-crypto';
import { CanvasReveal } from '../../../components/games/canvas/CanvasReveal';
import { FourResult } from '../../../components/games/four/FourResult';
import { TreasureResult } from '../../../components/games/treasure/TreasureResult';
import { DiceResult } from '../../../components/games/dice/DiceResult';
import type { CanvasPublicState } from '../../../hooks/usePassTheCanvas';
import type { FourState } from '../../../hooks/useFourInARow';
import type { TreasurePublicState } from '../../../hooks/useHiddenTreasure';
import type { DicePublicState } from '../../../hooks/useLiarsDice';
import type { DuelRoundHistoryEntry } from '../../../hooks/useReactionDuel';
import type { DrawTurnHistoryEntry } from '../../../hooks/useSpeedDraw';
import { gamesApi, type GameSessionRecord } from '../../../services/games';
import { getConnectedSocket } from '../../../services/socketClient';
import { colors, fonts } from '../../../theme/tokens';

function formatReason(reason: unknown): string {
  switch (String(reason ?? '').toUpperCase()) {
    case 'COMPLETED':
      return 'Completed';
    case 'TIME_UP':
      return 'Time Up';
    case 'PLAYER_LEFT':
      return 'Player Left Early';
    case 'DISCONNECT_TIMEOUT':
      return 'Disconnected';
    case 'ABANDONED':
      return 'Ended Early';
    default:
      return 'Finished';
  }
}

export default function GameResultScreen() {
  const insets = useSafeAreaInsets();
  const { sessionId } = useLocalSearchParams<{ sessionId: string }>();
  const { user } = useAuth();

  const [session, setSession] = useState<GameSessionRecord | null>(null);
  const [rematchStatus, setRematchStatus] = useState<
    'PENDING' | 'DECLINED' | 'CREATED' | null
  >(null);
  const [rematchRequestedBy, setRematchRequestedBy] = useState<string | null>(
    null
  );
  const [highlightSaved, setHighlightSaved] = useState(false);
  const [postMatchReactions, setPostMatchReactions] = useState<
    Array<{ userId: string; reactionId: string; label: string; sentAt: string }>
  >([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [canvasError, setCanvasError] = useState<string | null>(null);
  const [diceCupsRevealed, setDiceCupsRevealed] = useState(false);

  const runCanvasAction = async (action: 'SAVE' | 'CANVAS_REPORT' | 'DISCARD') => {
    if (!session || busy) return;
    setBusy(true);
    setCanvasError(null);
    try {
      const response = action === 'SAVE'
        ? await gamesApi.recordHighlightConsent(session.id, { consent: true })
        : await gamesApi.makeMove(session.id, {
            actionId: randomUUID(),
            expectedSeq: session.seq,
            moveType: action,
            moveData: {},
          });
      setSession(prev => prev && prev.seq > response.session.seq ? prev : response.session);
    } catch {
      setCanvasError('Could not complete this action. Please try again.');
      await loadResult();
    } finally {
      setBusy(false);
    }
  };

  const loadResult = useCallback(async () => {
    if (!sessionId) {
      setLoadError('Missing game session identifier.');
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      setLoadError(null);
      const res = await gamesApi.getSessionStatus(String(sessionId));
      setSession(res.session);
      setHighlightSaved(Boolean(res.session.sharedHighlight));
      const existingReactions = (
        res.session.publicState?.postMatchReactions ??
        res.publicState?.postMatchReactions
      ) as
        | Array<{ userId: string; reactionId: string; label: string; sentAt: string }>
        | undefined;
      if (Array.isArray(existingReactions)) {
        setPostMatchReactions(existingReactions);
      }
      if (res.session.rematchSessionId) {
        setRematchStatus('CREATED');
        router.replace(`/play/lobby/${res.session.rematchSessionId}` as never);
        return;
      }
      const votes = res.session.rematchVotes ?? {};
      const entries = Object.entries(votes);
      if (entries.some(([, accepted]) => accepted === false)) {
        setRematchStatus('DECLINED');
        setRematchRequestedBy(null);
      } else {
        const requester = entries.find(([, accepted]) => accepted === true);
        if (requester) {
          setRematchStatus('PENDING');
          setRematchRequestedBy(requester[0]);
        } else {
          setRematchStatus(null);
          setRematchRequestedBy(null);
        }
      }
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Unable to load game results'
      );
    } finally {
      setLoading(false);
    }
  }, [sessionId]);

  useEffect(() => {
    void loadResult();
  }, [loadResult]);

  useEffect(() => {
    if (!sessionId) return;
    let mounted = true;
    let cleanup: (() => void) | undefined;

    void (async () => {
      const sock = await getConnectedSocket();
      if (!sock || !mounted) return;

      const onRematchUpdated = (payload: {
        sessionId?: string;
        rematchStatus?: 'PENDING' | 'DECLINED' | 'CREATED';
        newSession?: GameSessionRecord;
        requestedBy?: string;
      }) => {
        if (payload?.sessionId !== sessionId || !payload.rematchStatus) return;
        setRematchStatus(payload.rematchStatus);
        if (payload.requestedBy) {
          setRematchRequestedBy(payload.requestedBy);
        }
        if (payload.rematchStatus === 'CREATED' && payload.newSession?.id) {
          router.replace(`/play/lobby/${payload.newSession.id}` as never);
        }
      };

      sock.emit('game:join', { sessionId });

      const onReconnect = () => {
        sock.emit('game:join', { sessionId });
        void loadResult();
      };

      const onPostMatchReaction = (payload: {
        sessionId?: string;
        reaction?: { userId: string; reactionId: string; label: string; sentAt: string };
      }) => {
        if (payload?.sessionId !== sessionId || !payload.reaction) return;
        setPostMatchReactions((prev) => [...prev.slice(-19), payload.reaction!]);
      };

      const onCanvasSync = (event: { sessionId: string; session?: GameSessionRecord }) => {
        const next = event.session;
        if (event.sessionId !== sessionId || next?.gameId !== 'G67') return;
        setSession(prev => prev && prev.seq > next.seq ? prev : next);
      };
      sock.on('game:state_sync', onCanvasSync);
      sock.on('game:rematch_updated', onRematchUpdated);
      sock.on('game:post_match_reaction', onPostMatchReaction);
      sock.on('connect', onReconnect);
      cleanup = () => {
        sock.off('game:state_sync', onCanvasSync);
        sock.off('game:rematch_updated', onRematchUpdated);
        sock.off('game:post_match_reaction', onPostMatchReaction);
        sock.off('connect', onReconnect);
      };
    })();

    return () => {
      mounted = false;
      cleanup?.();
    };
  }, [loadResult, sessionId]);

  const handleRematch = async (accept: boolean) => {
    if (!session || busy) return;
    try {
      setBusy(true);
      const res = await gamesApi.rematchSession(session.id, accept);
      setRematchStatus(res.rematchStatus);
      if (accept) {
        setRematchRequestedBy(user?.id ?? null);
      } else {
        setRematchRequestedBy(null);
      }
      if (res.rematchStatus === 'CREATED' && res.newSession) {
        router.replace(`/play/lobby/${res.newSession.id}` as never);
      }
    } catch (err) {
      Alert.alert(
        'Rematch failed',
        err instanceof Error ? err.message : 'Results are preserved; try again.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSaveHighlight = async () => {
    if (!session || busy) return;
    try {
      setBusy(true);
      const res = await gamesApi.recordHighlightConsent(session.id, {
        consent: true,
        highlightText: `Great ${session.gameId} match!`,
      });
      setSession(res.session);
      setHighlightSaved(res.sharedSaved);
    } catch (err) {
      Alert.alert(
        'Highlight consent failed',
        err instanceof Error ? err.message : 'Please try again'
      );
    } finally {
      setBusy(false);
    }
  };

  const handlePostMatchReaction = async (reactionId: string, label: string) => {
    if (!session || busy) return;
    try {
      setBusy(true);
      const res = await gamesApi.sendPostMatchReaction(session.id, {
        reactionId,
        label,
      });
      setSession(res.session);
      const updatedList = res.session.publicState?.postMatchReactions as
        | Array<{ userId: string; reactionId: string; label: string; sentAt: string }>
        | undefined;
      if (Array.isArray(updatedList)) {
        setPostMatchReactions(updatedList);
      } else if (res.reaction) {
        setPostMatchReactions((prev) => [...prev.slice(-19), res.reaction]);
      }
    } catch (err) {
      Alert.alert(
        'Could not send reaction',
        err instanceof Error ? err.message : 'Please try again'
      );
    } finally {
      setBusy(false);
    }
  };

  if (loading && !session) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.brandPrimary} />
      </View>
    );
  }

  if (!session) {
    return (
      <View style={[styles.container, styles.center, { paddingHorizontal: 20 }]}>
        <View style={[styles.card, { width: '100%' }]}>
          <Text style={styles.eyebrow}>RESULTS UNAVAILABLE</Text>
          <Text style={styles.title}>Could Not Load Results</Text>
          <Text style={styles.meta}>
            {loadError ?? 'Unable to load the final game summary right now.'}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => void loadResult()}
            style={styles.primaryBtn}
          >
            <Text style={styles.primaryText}>Retry</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.back()}
            style={styles.secondaryBtn}
          >
            <Text style={styles.secondaryText}>Back</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.replace('/(tabs)' as never)}
            style={styles.secondaryBtn}
          >
            <Text style={styles.secondaryText}>Return to Chat</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const summary = (session.finalSummary ?? {}) as {
    reason?: string;
    scores?: Record<string, number>;
    height?: number;
    previousBest?: number;
    bestHeight?: number;
    isNewRecord?: boolean;
  };
  const isTower = session.gameId === 'G64';
  const isDuel = session.gameId === 'G65';
  const isDraw = session.gameId === 'G66';
  const drawSummaryHistory = Array.isArray((summary as { history?: unknown }).history)
    ? ((summary as { history: DrawTurnHistoryEntry[] }).history)
    : Array.isArray((session.publicState?.draw as { history?: unknown } | undefined)?.history)
      ? ((session.publicState?.draw as { history: DrawTurnHistoryEntry[] }).history)
      : [];
  const duelSummaryHistory = Array.isArray((summary as { history?: unknown }).history)
    ? ((summary as { history: DuelRoundHistoryEntry[] }).history)
    : Array.isArray((session.publicState?.duel as { history?: unknown } | undefined)?.history)
      ? ((session.publicState?.duel as { history: DuelRoundHistoryEntry[] }).history)
      : [];
  const towerState = (
    session.publicState?.tower as
      | {
          height?: number;
          previousBest?: number;
          isNewRecord?: boolean;
        }
      | undefined
  );
  const towerHeight = Number(summary.height ?? towerState?.height ?? 0);
  const towerPrevBest = Number(
    summary.previousBest ?? towerState?.previousBest ?? 0
  );
  const towerBestHeight = Number(
    summary.bestHeight ?? Math.max(towerHeight, towerPrevBest)
  );
  const towerIsNewRecord = Boolean(
    summary.isNewRecord ?? towerState?.isNewRecord ?? false
  );
  const hockeyScores = (
    session.publicState?.hockey as { scores?: Record<string, number> } | undefined
  )?.scores;
  const scores =
    summary.scores && Object.keys(summary.scores).length > 0
      ? summary.scores
      : (hockeyScores ?? {});
  const scoreEntries = Object.entries(scores);
  const isDice = session.gameId === 'G70';
  const outcomeTitle =
    session.status === 'ABANDONED'
      ? 'Game Ended Early'
      : isTower
        ? 'Tower Complete!'
        : isDice && !diceCupsRevealed
          ? 'Challenge Complete!'
          : !session.winnerId
            ? "It's a Draw!"
            : session.winnerId === user?.id
              ? 'You Won!'
              : 'Match Won!';

  const rematchButtonLabel =
    rematchStatus === 'PENDING'
      ? rematchRequestedBy && rematchRequestedBy !== user?.id
        ? 'Accept Rematch Request'
        : 'Waiting for Match...'
      : rematchStatus === 'DECLINED'
        ? 'Rematch Declined'
        : 'Rematch';

  return (
    <ScrollView
      style={[styles.container, { paddingTop: insets.top + 24 }]}
      contentContainerStyle={styles.scrollContent}
    >
      <View style={styles.card}>
        {loadError && (
          <View style={styles.scoresBox}>
            <Text style={styles.meta}>{loadError}</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => void loadResult()}
              style={styles.secondaryBtn}
            >
              <Text style={styles.secondaryText}>Retry Refresh</Text>
            </Pressable>
          </View>
        )}
        <Text style={styles.eyebrow}>AFTER THE GAME</Text>
        <Text style={styles.title}>{outcomeTitle}</Text>
        <Text style={styles.status}>
          Game {session.gameId} • {formatReason(summary.reason ?? session.status)}
        </Text>
        <Text style={styles.meta}>
          {session.gameId === 'G63'
            ? 'First to 5 Goals'
            : isTower
              ? 'Co-op Tower Stack'
              : isDuel
                ? 'Best of 5 • First to 3 Wins'
                : isDraw
                  ? 'Speed Draw & Guess'
                  : `Round ${session.currentRound} of ${session.maxRounds}`}
        </Text>

        {isTower ? (
          <TowerResult
            height={towerHeight}
            previousBest={towerPrevBest}
            bestHeight={towerBestHeight}
            isNewRecord={towerIsNewRecord}
            endedEarly={session.status === 'ABANDONED'}
          />
        ) : isDuel ? (
          <DuelResult
            scores={scores}
            history={duelSummaryHistory}
            userId={user?.id}
          />
        ) : isDraw ? (
          <DrawResult
            scores={scores}
            history={drawSummaryHistory}
            userId={user?.id}
          />
        ) : session.gameId === 'G67' ? (
          (() => {
            const canvasState = (session.publicState as Record<string, unknown> | undefined)
              ?.canvas as CanvasPublicState | undefined;
            return (
              <CanvasReveal
                topStrokes={canvasState?.revealedTopStrokes ?? null}
                bottomStrokes={canvasState?.revealedBottomStrokes ?? null}
                savedToChat={
                  canvasState?.phase === 'SAVED_TO_CHAT' &&
                  Boolean(canvasState?.savedMessageId) &&
                  canvasState?.artworkPublished !== false
                }
                savePending={
                  canvasState?.phase === 'SAVE_PENDING' ||
                  (canvasState?.phase === 'SAVED_TO_CHAT' &&
                    (!canvasState?.savedMessageId ||
                      canvasState?.artworkPublished === false))
                }
                discarded={
                  !canvasState ||
                  canvasState.phase === 'DISCARDED' ||
                  canvasState.phase === 'EXPIRED'
                }
                reported={Boolean(canvasState?.reportedPrivately)}
                submitting={busy}
                actionError={canvasError}
                onSaveConsent={(agree) => { if (agree) void runCanvasAction('SAVE'); }}
                onDiscard={() => void runCanvasAction('DISCARD')}
                onReport={() => void runCanvasAction('CANVAS_REPORT')}
              />
            );
          })()
        ) : session.gameId === 'G68' ? (
          (() => {
            const fourState = (session.publicState as Record<string, unknown> | undefined)
              ?.four as FourState | undefined;
            if (!fourState) return null;
            return (
              <FourResult
                board={fourState.board}
                cellColors={fourState.colors}
                winningCells={fourState.winningCells}
                winnerId={fourState.winnerId}
                drawReason={fourState.drawReason}
                abandoned={session.status === 'ABANDONED'}
                userId={user?.id}
              />
            );
          })()
        ) : session.gameId === 'G69' ? (
          (() => {
            const treasureState = (session.publicState as Record<string, unknown> | undefined)
              ?.treasure as TreasurePublicState | undefined;
            if (!treasureState) return null;
            return (
              <TreasureResult
                cupsFoundByUser={treasureState.cupsFoundByUser}
                cupsRequired={treasureState.cupsRequired}
                winnerId={treasureState.winnerId}
                endReason={
                  session.status === 'ABANDONED'
                    ? 'ABANDONED'
                    : treasureState.endReason
                }
                userId={user?.id}
              />
            );
          })()
        ) : session.gameId === 'G70' ? (
          (() => {
            const diceState = (session.publicState as Record<string, unknown> | undefined)
              ?.dice as DicePublicState | undefined;
            return (
              <DiceResult
                dice={diceState}
                userId={user?.id}
                winnerId={session.winnerId}
                revealed={diceCupsRevealed}
                onReveal={() => setDiceCupsRevealed(true)}
              />
            );
          })()
        ) : (
          scoreEntries.length > 0 && (
            <View style={styles.scoresBox} testID="final-scores-box">
              {scoreEntries.map(([uid, score]) => (
                <View key={uid} style={styles.scoreRow}>
                  <Text style={styles.scoreLabel}>
                    {uid === user?.id ? 'You' : 'Match'}
                  </Text>
                  <Text style={styles.scoreValue}>
                    {score} {session.gameId === 'G63' ? (score === 1 ? 'goal' : 'goals') : 'pts'}
                  </Text>
                </View>
              ))}
            </View>
          )
        )}

        <View
          style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}
          testID="post-match-reactions"
        >
          {[
            { id: 'gg', label: 'GG! ✨' },
            { id: 'fire', label: 'Close Game 🔥' },
            { id: 'wave', label: 'Wave 👋' },
          ].map((r) => (
            <Pressable
              key={r.id}
              accessibilityRole="button"
              accessibilityLabel={`Send post-match reaction ${r.label}`}
              disabled={busy}
              onPress={() => void handlePostMatchReaction(r.id, r.label)}
              style={[styles.secondaryBtn, { paddingHorizontal: 12, paddingVertical: 8 }]}
            >
              <Text style={styles.secondaryText}>{r.label}</Text>
            </Pressable>
          ))}
        </View>
        {postMatchReactions.length > 0 && (
          <Text style={styles.meta} testID="latest-post-match-reaction">
            Latest reaction: {postMatchReactions[postMatchReactions.length - 1]!.label}
          </Text>
        )}

        {session.gameId !== 'G67' && (
          <Pressable
            accessibilityRole="button"
            disabled={busy || highlightSaved}
            onPress={() => void handleSaveHighlight()}
            style={styles.secondaryBtn}
          >
            <Text style={styles.secondaryText}>
              {highlightSaved
                ? 'Shared Highlight Saved'
                : 'Consent to Save Shared Highlight'}
            </Text>
          </Pressable>
        )}

        {rematchStatus === 'PENDING' &&
        rematchRequestedBy &&
        rematchRequestedBy !== user?.id ? (
          <View style={{ gap: 8 }}>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => void handleRematch(true)}
              style={styles.primaryBtn}
            >
              <Text style={styles.primaryText}>Accept Rematch</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => void handleRematch(false)}
              style={styles.secondaryBtn}
            >
              <Text style={styles.secondaryText}>Decline Rematch</Text>
            </Pressable>
          </View>
        ) : (
          <Pressable
            accessibilityRole="button"
            disabled={
              busy ||
              rematchStatus === 'DECLINED' ||
              (rematchStatus === 'PENDING' && rematchRequestedBy === user?.id)
            }
            onPress={() => void handleRematch(true)}
            style={styles.primaryBtn}
          >
            <Text style={styles.primaryText}>{rematchButtonLabel}</Text>
          </Pressable>
        )}

        <Pressable
          accessibilityRole="button"
          onPress={() =>
            router.push(
              `/play/switch-to-date?matchId=${encodeURIComponent(session.matchId)}` as never
            )
          }
          style={styles.secondaryBtn}
        >
          <Text style={styles.secondaryText}>Plan a Date</Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          onPress={() => router.replace('/play' as never)}
          style={styles.secondaryBtn}
        >
          <Text style={styles.secondaryText}>Finish</Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          onPress={() =>
            router.replace(`/chat/${encodeURIComponent(session.matchId)}` as never)
          }
          style={styles.secondaryBtn}
        >
          <Text style={styles.secondaryText}>Return to Chat</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.canvasBase,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingBottom: 40,
    justifyContent: 'center',
    flexGrow: 1,
  },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  card: {
    padding: 22,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.borderInput,
    gap: 12,
  },
  eyebrow: { fontFamily: fonts.bold, fontSize: 12, color: colors.brandPrimary },
  title: { fontFamily: fonts.extraBold, fontSize: 24, color: colors.textPrimary },
  status: { fontFamily: fonts.bold, fontSize: 15, color: colors.textSecondary },
  meta: { fontFamily: fonts.medium, fontSize: 13, color: colors.textSecondary },
  scoresBox: {
    borderRadius: 14,
    backgroundColor: '#FBF8FF',
    padding: 12,
    gap: 8,
  },
  scoreRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  scoreLabel: { fontFamily: fonts.bold, fontSize: 14, color: colors.textPrimary },
  scoreValue: { fontFamily: fonts.extraBold, fontSize: 15, color: colors.brandPrimary },
  primaryBtn: {
    backgroundColor: colors.brandPrimary,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  primaryText: { fontFamily: fonts.bold, color: '#FFFFFF', fontSize: 15 },
  secondaryBtn: {
    paddingVertical: 13,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderInput,
    alignItems: 'center',
  },
  secondaryText: { fontFamily: fonts.bold, color: colors.textPrimary, fontSize: 14 },
});
