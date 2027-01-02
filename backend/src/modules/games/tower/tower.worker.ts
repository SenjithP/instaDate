import { emitToGameRoom, emitToUser } from '../../../realtime/socket.js';
import { gamesRepository } from '../games.repository.js';
import { stepTowerMovement, type TowerState } from './tower.engine.js';

const DEFAULT_TICK_MS = 80;
const activeTowerLoops = new Map<string, NodeJS.Timeout>();
const inFlightTowerTicks = new Set<string>();

function projectSessionForEmit(session: any) {
  if (!session) return null;
  const rawState = (session.stateData ?? {}) as Record<string, unknown>;
  const { privateByUser: _p, answerKey: _k, processedActions: _a, ...safeState } =
    rawState;
  return {
    id: session.id,
    gameId: session.gameId,
    matchId: session.matchId,
    hostId: session.hostId,
    invitationId: session.invitationId ?? null,
    mode: session.mode ?? 'LIVE',
    status: session.status,
    currentRound: session.currentRound,
    maxRounds: session.maxRounds,
    seq: Number(rawState.seq ?? 0),
    publicState: (rawState.publicState as Record<string, unknown>) ?? safeState,
    disconnectedUserId: session.disconnectedUserId ?? null,
    graceEndsAt: session.graceEndsAt ?? null,
    winnerId: session.winnerId ?? null,
    finalSummary: session.finalSummary ?? null,
    rematchSessionId: session.rematchSessionId ?? null,
    rematchVotes: session.rematchVotes ?? {},
    sharedHighlight: session.sharedHighlight ?? null,
    highlightConsentByUser: session.highlightConsentByUser ?? {},
    startedAt: session.startedAt,
    endedAt: session.endedAt,
    expiresAt: session.expiresAt,
  };
}

export function stopTowerLoop(sessionId: string): void {
  const timer = activeTowerLoops.get(sessionId);
  if (timer) {
    clearInterval(timer);
    activeTowerLoops.delete(sessionId);
  }
  inFlightTowerTicks.delete(sessionId);
}

export function stopAllTowerLoops(): void {
  for (const timer of activeTowerLoops.values()) {
    clearInterval(timer);
  }
  activeTowerLoops.clear();
  inFlightTowerTicks.clear();
}

export function isTowerLoopRunning(sessionId: string): boolean {
  return activeTowerLoops.has(sessionId);
}

export function startTowerLoop(
  sessionId: string,
  options?: { tickMs?: number }
): void {
  if (activeTowerLoops.has(sessionId)) return;
  const tickMs = Math.max(30, Math.min(250, options?.tickMs ?? DEFAULT_TICK_MS));

  const timer = setInterval(() => {
    if (inFlightTowerTicks.has(sessionId)) return;
    inFlightTowerTicks.add(sessionId);

    void (async () => {
      try {
        const session = await gamesRepository.getSession(sessionId);
        if (!session || session.gameId !== 'G64' || session.status !== 'ACTIVE') {
          stopTowerLoop(sessionId);
          return;
        }

        const publicState = (session.stateData?.publicState ?? {}) as Record<
          string,
          unknown
        >;
        const towerState = publicState.tower as TowerState | undefined;
        if (
          !towerState ||
          towerState.phase === 'PAUSED' ||
          towerState.phase === 'FINISHED'
        ) {
          stopTowerLoop(sessionId);
          return;
        }

        const lastMs = towerState.lastTickAt
          ? new Date(towerState.lastTickAt).getTime()
          : Date.now() - tickMs;
        const stepMs = Math.max(
          16,
          Math.min(180, Number.isFinite(lastMs) ? Date.now() - lastMs : tickMs)
        );

        const stepRes = stepTowerMovement(towerState, { stepMs });
        if (!stepRes.moved) return;

        const updated = await gamesRepository.applyTowerMovementTick(
          sessionId,
          towerState.turnVersion,
          stepRes.state.movingBlock as unknown as Record<string, unknown>,
          stepRes.state.lastTickAt
        );
        if (!updated) return;

        const projected = projectSessionForEmit(updated);
        const rawState = (updated.stateData ?? {}) as Record<string, any>;
        const nextPublic = (rawState.publicState ?? {}) as Record<string, unknown>;
        const syncPayload = {
          session: projected,
          publicState: nextPublic,
          privateState: {},
        };
        emitToGameRoom(sessionId, 'game:state_sync', syncPayload);
        if (towerState.hostId) {
          emitToUser(towerState.hostId, 'game:state_sync', syncPayload);
        }
        if (towerState.guestId && towerState.guestId !== towerState.hostId) {
          emitToUser(towerState.guestId, 'game:state_sync', syncPayload);
        }
      } catch {
        // Avoid crashing interval loop on transient DB hiccups
      } finally {
        inFlightTowerTicks.delete(sessionId);
      }
    })();
  }, tickMs);

  timer.unref?.();
  activeTowerLoops.set(sessionId, timer);
}
