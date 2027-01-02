import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useState } from 'react';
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
import { GameSessionShell } from '../../../components/games/GameSessionShell';
import { HockeyRink } from '../../../components/games/hockey/HockeyRink';
import { TowerBoard } from '../../../components/games/tower/TowerBoard';
import { DuelBoard } from '../../../components/games/duel/DuelBoard';
import { DrawBoard } from '../../../components/games/draw/DrawBoard';
import { CanvasTop } from '../../../components/games/canvas/CanvasTop';
import { CanvasBottom } from '../../../components/games/canvas/CanvasBottom';
import { CanvasReveal } from '../../../components/games/canvas/CanvasReveal';
import { FourBoard } from '../../../components/games/four/FourBoard';
import { TreasureSetup } from '../../../components/games/treasure/TreasureSetup';
import { TreasureBoard } from '../../../components/games/treasure/TreasureBoard';
import { DiceBoard } from '../../../components/games/dice/DiceBoard';
import { useAuth } from '../../../context/AuthContext';
import { useGameSession } from '../../../hooks/useGameSession';
import { useHockeyGame } from '../../../hooks/useHockeyGame';
import { useTowerGame } from '../../../hooks/useTowerGame';
import { useReactionDuel } from '../../../hooks/useReactionDuel';
import { useSpeedDraw } from '../../../hooks/useSpeedDraw';
import { usePassTheCanvas } from '../../../hooks/usePassTheCanvas';
import { useFourInARow } from '../../../hooks/useFourInARow';
import { useHiddenTreasure } from '../../../hooks/useHiddenTreasure';
import { useLiarsDice } from '../../../hooks/useLiarsDice';
import { gamesApi } from '../../../services/games';
import { colors, fonts } from '../../../theme/tokens';

const QUICK_REACTIONS = [
  { id: 'wave', label: 'Wave 👋' },
  { id: 'cheers', label: 'Cheers 🥂' },
  { id: 'gg', label: 'Great Move ✨' },
] as const;

export default function LiveGameSessionScreen() {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { sessionId } = useLocalSearchParams<{ sessionId: string }>();
  const {
    session,
    publicState,
    privateState,
    loading,
    error,
    pausedInfo,
    endedInfo,
    refresh,
    sendMove,
    pauseGame,
    completeGame,
  } = useGameSession(sessionId);
  const [busy, setBusy] = useState(false);
  const hockeyGame = useHockeyGame({
    sessionId,
    hostId: session?.hostId ?? '',
    userId: user?.id,
    publicState,
    pausedInfo,
    endedInfo,
    sendMove,
  });
  const towerGame = useTowerGame({
    sessionId,
    hostId: session?.hostId ?? '',
    userId: user?.id,
    publicState,
    pausedInfo,
    endedInfo,
    sendMove,
    onRefresh: refresh,
  });
  const duelGame = useReactionDuel({
    sessionId,
    hostId: session?.hostId ?? '',
    userId: user?.id,
    publicState,
    pausedInfo,
    endedInfo,
    sendMove,
    onRefresh: refresh,
  });
  const drawGame = useSpeedDraw({
    sessionId,
    hostId: session?.hostId ?? '',
    userId: user?.id,
    publicState,
    privateState,
    pausedInfo,
    endedInfo,
    sendMove,
    onRefresh: refresh,
  });
  const canvasGame = usePassTheCanvas({
    sessionId,
    hostId: session?.hostId ?? '',
    userId: user?.id,
    publicState,
    privateState,
    sendMove,
    onRefresh: refresh,
  });
  const fourGame = useFourInARow({
    sessionId,
    hostId: session?.hostId ?? '',
    userId: user?.id,
    publicState,
    sendMove,
    onRefresh: refresh,
  });
  const treasureGame = useHiddenTreasure({
    sessionId,
    hostId: session?.hostId ?? '',
    userId: user?.id,
    publicState,
    privateState,
    sendMove,
    onRefresh: refresh,
  });
  const diceGame = useLiarsDice({
    session,
    publicState,
    privateState,
    userId: user?.id,
    sendMove,
  });

  // A session stays mounted under safety and date review. Only the visible
  // session may navigate in response to socket events.
  useFocusEffect(
    useCallback(() => {
      if (!sessionId) return;
      if (endedInfo) {
        const isExpiredCanvas =
          session?.gameId === 'G67' &&
          (endedInfo.endReason === 'INACTIVITY_EXPIRED' ||
            endedInfo.reason === 'INACTIVITY_EXPIRED' ||
            canvasGame.canvas.phase === 'EXPIRED');
        if (isExpiredCanvas && session?.matchId) {
          router.replace(`/chat/${session.matchId}` as never);
          return undefined;
        }
        const isTowerMiss =
          session?.gameId === 'G64' &&
          (towerGame.tower.endReason === 'MISS' ||
            endedInfo.endReason === 'MISS');
        if (isTowerMiss) {
          const timer = setTimeout(() => {
            router.replace(`/play/result/${sessionId}` as never);
          }, 750);
          return () => clearTimeout(timer);
        }
        router.replace(`/play/result/${sessionId}` as never);
      } else if (pausedInfo) {
        router.replace(`/play/paused/${sessionId}` as never);
      }
      return undefined;
    }, [
      canvasGame.canvas.phase,
      endedInfo,
      pausedInfo,
      session?.gameId,
      session?.matchId,
      sessionId,
      towerGame.tower.endReason,
    ])
  );

  const handleLeave = async () => {
    if (!session || busy) return;
    try {
      setBusy(true);
      await gamesApi.leaveSession(session.id);
      router.replace(`/play/result/${session.id}` as never);
    } catch (err) {
      Alert.alert(
        'Could not exit game',
        err instanceof Error ? err.message : 'Please try again'
      );
    } finally {
      setBusy(false);
    }
  };

  const handlePause = async () => {
    if (!session || busy) return;
    try {
      setBusy(true);
      await pauseGame();
      router.replace(`/play/paused/${session.id}` as never);
    } catch (err) {
      Alert.alert(
        'Could not pause game',
        err instanceof Error ? err.message : 'Please try again'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleReaction = async (reactionId: string, label: string) => {
    if (!session || busy) return;
    try {
      setBusy(true);
      await sendMove('REACTION', { reactionId, label });
    } catch (err) {
      Alert.alert(
        'Could not send reaction',
        err instanceof Error ? err.message : 'Please try again'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleComplete = async () => {
    if (!session || busy) return;
    try {
      setBusy(true);
      await completeGame('COMPLETED');
      router.replace(`/play/result/${session.id}` as never);
    } catch (err) {
      Alert.alert(
        'Could not complete game',
        err instanceof Error ? err.message : 'Please finish the round first'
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

  if (error || !session) {
    return (
      <View style={[styles.center, { padding: 24 }]}>
        <Text style={styles.errorText}>{error ?? 'Session not found'}</Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => void refresh()}
          style={styles.primaryBtn}
        >
          <Text style={styles.primaryText}>Retry Sync</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <ScrollView
      style={[styles.container, { paddingTop: insets.top + 14 }]}
      contentContainerStyle={styles.content}
    >
      <GameSessionShell
        session={session}
        publicState={publicState}
        onExitGame={() => void handleLeave()}
        onPauseGame={() => void handlePause()}
        onRetry={() => void refresh()}
      >
        <View style={styles.innerBoard}>
          {session.gameId === 'G63' ? (
            <HockeyRink
              hockey={hockeyGame.hockey}
              isFrozen={hockeyGame.isFrozen}
              countdownSeconds={hockeyGame.countdownSeconds}
              myScore={hockeyGame.myScore}
              opponentScore={hockeyGame.opponentScore}
              myScreenPaddle={hockeyGame.myScreenPaddle}
              opponentScreenPaddle={hockeyGame.opponentScreenPaddle}
              screenPuck={hockeyGame.screenPuck}
              latestReactionLabel={
                typeof publicState.label === 'string' && publicState.label.length > 0
                  ? publicState.label
                  : null
              }
              onMoveScreenPaddle={hockeyGame.moveScreenPaddle}
              onNudgeScreenPaddle={hockeyGame.nudgeScreenPaddle}
            />
          ) : session.gameId === 'G64' ? (
            <TowerBoard
              tower={towerGame.tower}
              visibleBlocks={towerGame.visibleBlocks}
              isMyTurn={towerGame.isMyTurn}
              isFrozen={towerGame.isFrozen}
              canDrop={towerGame.canDrop}
              dropping={towerGame.dropping}
              dropError={towerGame.dropError}
              latestReactionLabel={
                typeof publicState.label === 'string' && publicState.label.length > 0
                  ? publicState.label
                  : null
              }
              onDrop={() => void towerGame.dropBlock()}
            />
          ) : session.gameId === 'G65' ? (
            <DuelBoard
              duel={duelGame.duel}
              userId={user?.id}
              myScore={duelGame.myScore}
              opponentScore={duelGame.opponentScore}
              hasTappedThisRound={duelGame.hasTappedThisRound}
              isFrozen={duelGame.isFrozen}
              canTap={duelGame.canTap}
              tapping={duelGame.tapping}
              tapError={duelGame.tapError}
              onTap={() => void duelGame.sendTap()}
            />
          ) : session.gameId === 'G66' ? (
            <DrawBoard
              draw={drawGame.draw}
              isArtist={drawGame.isArtist}
              isGuesser={drawGame.isGuesser}
              secretWord={drawGame.secretWord}
              myScore={drawGame.myScore}
              opponentScore={drawGame.opponentScore}
              remainingSeconds={drawGame.remainingSeconds}
              isFrozen={drawGame.isFrozen}
              submitting={drawGame.submitting}
              actionError={drawGame.actionError}
              reported={drawGame.reported}
              onSubmitStrokes={(strokes) => void drawGame.submitStrokes(strokes)}
              onSubmitGuess={(guess) => drawGame.submitGuess(guess)}
              onSwitchRoles={() => void drawGame.switchRoles()}
              onRetryStrokes={() => void drawGame.retryPendingStrokes()}
              hasPendingStrokes={drawGame.hasPendingStrokes}
              onReportDrawing={() => void drawGame.reportDrawing()}
            />
          ) : session.gameId === 'G67' ? (
            canvasGame.canvas.phase === 'WAITING_TOP' ? (
              canvasGame.isTopArtist ? (
                <CanvasTop
                  submitting={canvasGame.submitting}
                  actionError={canvasGame.actionError}
                  initialStrokes={canvasGame.draftStrokes}
                  initialMarks={canvasGame.draftMarks}
                  onDraftChange={(s, m) => canvasGame.saveDraft(s, m)}
                  onSendHalf={(strokes, marks) => canvasGame.submitTop(strokes, marks)}
                />
              ) : (
                <View style={{ gap: 10, alignItems: 'center' }} testID="canvas-waiting-top">
                  <Text style={styles.boardHeading}>Waiting for Top Half</Text>
                  <Text style={styles.boardSub}>
                    Your match is drawing head & shoulders. You can return to chat and come back anytime!
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => router.replace(`/chat/${session.matchId}`)}
                    style={styles.reactionBtn}
                  >
                    <Text style={styles.reactionText}>Return to Chat</Text>
                  </Pressable>
                </View>
              )
            ) : canvasGame.canvas.phase === 'TOP_LOCKED' ? (
              canvasGame.isBottomArtist ? (
                <CanvasBottom
                  neckMarks={canvasGame.canvas.neckMarks ?? []}
                  submitting={canvasGame.submitting}
                  actionError={canvasGame.actionError}
                  initialStrokes={canvasGame.draftStrokes}
                  onDraftChange={(s) => canvasGame.saveDraft(s)}
                  onSendHalf={(strokes) => canvasGame.submitBottom(strokes)}
                />
              ) : (
                <View style={{ gap: 10, alignItems: 'center' }} testID="canvas-waiting-bottom">
                  <Text style={styles.boardHeading}>Top Half Locked!</Text>
                  <Text style={styles.boardSub}>
                    Your drawing is safely hidden. Waiting for your match to draw the body & legs.
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => router.replace(`/chat/${session.matchId}`)}
                    style={styles.reactionBtn}
                  >
                    <Text style={styles.reactionText}>Return to Chat</Text>
                  </Pressable>
                </View>
              )
            ) : canvasGame.canvas.phase === 'BOTTOM_LOCKED' ? (
              <View style={{ gap: 12, alignItems: 'center' }} testID="canvas-ready-reveal">
                <Text style={styles.boardHeading}>Both Halves Locked!</Text>
                <Text style={styles.boardSub}>
                  Tap Reveal when you’re ready to see your joined creation.
                </Text>
                <Pressable
                  accessibilityRole="button"
                  disabled={canvasGame.submitting}
                  onPress={() => void canvasGame.reveal()}
                  style={[styles.reactionBtn, { backgroundColor: '#EA580C' }]}
                  testID="canvas-reveal-btn"
                >
                  <Text style={[styles.reactionText, { color: '#FFFFFF' }]}>
                    {canvasGame.submitting ? 'Revealing...' : 'Reveal'}
                  </Text>
                </Pressable>
              </View>
            ) : (
              <CanvasReveal
                topStrokes={canvasGame.canvas.revealedTopStrokes}
                bottomStrokes={canvasGame.canvas.revealedBottomStrokes}
                mySaveDecision={canvasGame.mySaveDecision}
                savedToChat={
                  canvasGame.canvas.phase === 'SAVED_TO_CHAT' &&
                  Boolean(canvasGame.canvas.savedMessageId) &&
                  canvasGame.canvas.artworkPublished !== false
                }
                savePending={
                  canvasGame.canvas.phase === 'SAVE_PENDING' ||
                  (canvasGame.canvas.phase === 'SAVED_TO_CHAT' &&
                    (!canvasGame.canvas.savedMessageId ||
                      canvasGame.canvas.artworkPublished === false))
                }
                discarded={
                  canvasGame.canvas.phase === 'DISCARDED' ||
                  canvasGame.canvas.phase === 'EXPIRED'
                }
                reported={canvasGame.reported}
                submitting={canvasGame.submitting}
                actionError={canvasGame.actionError}
                onSaveConsent={(agree) => void canvasGame.sendSaveDecision(agree)}
                onDiscard={() => void canvasGame.discard()}
                onReport={() => void canvasGame.report()}
              />
            )
          ) : session.gameId === 'G68' ? (
            <FourBoard
              four={fourGame.four}
              userId={user?.id}
              isMyTurn={fourGame.isMyTurn}
              myPower={fourGame.myPower}
              myPowerUsed={fourGame.myPowerUsed}
              blockedColumnForMe={fourGame.blockedColumnForMe}
              powerMode={fourGame.powerMode}
              submitting={fourGame.submitting}
              actionError={fourGame.actionError}
              onTogglePowerMode={() => fourGame.setPowerMode((v) => !v)}
              onDropPiece={(col) => void fourGame.dropPiece(col)}
              onRemovePiece={(row, col) => void fourGame.removePiece(row, col)}
              onBlockColumn={(col) => void fourGame.blockColumn(col)}
            />
          ) : session.gameId === 'G69' ? (
            treasureGame.treasure.phase === 'HIDING' ? (
              <TreasureSetup
                gridSize={treasureGame.treasure.gridSize}
                cupsRequired={treasureGame.treasure.cupsRequired}
                locked={treasureGame.amLocked}
                opponentLocked={treasureGame.opponentLocked}
                savedCups={treasureGame.myCups}
                submitting={treasureGame.submitting}
                actionError={treasureGame.actionError}
                onLockGrid={(cups) => treasureGame.lockGrid(cups)}
              />
            ) : (
              <TreasureBoard
                gridSize={treasureGame.treasure.gridSize}
                cupsRequired={treasureGame.treasure.cupsRequired}
                mySearches={treasureGame.mySearches}
                myFound={treasureGame.myFound}
                opponentFound={treasureGame.opponentFound}
                isMyTurn={treasureGame.isMyTurn}
                submitting={treasureGame.submitting}
                actionError={treasureGame.actionError}
                onSearch={(row, col) => void treasureGame.searchCell(row, col)}
              />
            )
          ) : session.gameId === 'G70' ? (
            <DiceBoard
              dice={diceGame.dice}
              myDice={diceGame.myDice}
              hasRolled={diceGame.hasRolled}
              userId={user?.id}
              isMyTurn={diceGame.isMyTurn}
              canChallenge={diceGame.canChallenge}
              submitting={diceGame.submitting}
              actionError={diceGame.actionError}
              onRoll={() => void diceGame.rollDice()}
              onRaiseBid={(count, face) => void diceGame.raiseBid(count, face)}
              onChallenge={() => void diceGame.challenge()}
            />
          ) : (
            <>
              <Text style={styles.boardHeading}>Live Session Connected</Text>
              <Text style={styles.boardSub}>
                {publicState.label
                  ? `Latest reaction: ${String(publicState.label)}`
                  : `Last action: ${String(publicState.lastMoveType ?? 'Ready to play')}`}
              </Text>
            </>
          )}
          <View style={styles.reactionRow}>
            {QUICK_REACTIONS.map((r) => (
              <Pressable
                key={r.id}
                accessibilityRole="button"
                disabled={busy}
                onPress={() => void handleReaction(r.id, r.label)}
                style={styles.reactionBtn}
              >
                <Text style={styles.reactionText}>{r.label}</Text>
              </Pressable>
            ))}
          </View>
          {(Boolean(publicState.serverEnded) ||
            Boolean(publicState.completedByServer)) && (
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => void handleComplete()}
              style={styles.primaryBtn}
            >
              <Text style={styles.primaryText}>Complete & View Results</Text>
            </Pressable>
          )}
        </View>
      </GameSessionShell>

      <Pressable
        accessibilityRole="button"
        onPress={() =>
          router.push(`/chat/${encodeURIComponent(session.matchId)}` as never)
        }
        style={styles.chatBtn}
      >
        <Text style={styles.chatText}>Open Chat</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.canvasBase },
  content: { paddingHorizontal: 18, paddingBottom: 40, gap: 16 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12 },
  errorText: { fontFamily: fonts.medium, color: colors.error },
  innerBoard: { gap: 12, alignItems: 'center' },
  boardHeading: { fontFamily: fonts.bold, fontSize: 17, color: colors.textPrimary },
  boardSub: { fontFamily: fonts.regular, fontSize: 14, color: colors.textSecondary },
  primaryBtn: {
    backgroundColor: colors.brandPrimary,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 12,
  },
  primaryText: { fontFamily: fonts.bold, color: '#FFFFFF', fontSize: 14 },
  reactionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    marginTop: 4,
  },
  reactionBtn: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: '#F3E8FF',
    borderWidth: 1,
    borderColor: colors.borderInput,
  },
  reactionText: { fontFamily: fonts.bold, color: colors.brandPrimary, fontSize: 13 },
  chatBtn: {
    paddingVertical: 13,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderInput,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
  },
  chatText: { fontFamily: fonts.bold, color: colors.brandPrimary, fontSize: 14 },
});
