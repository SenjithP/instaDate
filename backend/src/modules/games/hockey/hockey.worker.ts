import { emitToGameRoom, emitToUser } from '../../../realtime/socket.js';
import { gamesRepository } from '../games.repository.js';
import {
  stepHockeyPhysics,
  type HockeyState,
} from './hockey.engine.js';

const DEFAULT_TICK_MS = 80;
const activeLoops = new Map<string, NodeJS.Timeout>();
const inFlightTicks = new Set<string>();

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

export function stopHockeyLoop(sessionId: string): void {
  const timer = activeLoops.get(sessionId);
  if (timer) {
    clearInterval(timer);
    activeLoops.delete(sessionId);
  }
  inFlightTicks.delete(sessionId);
}

export function stopAllHockeyLoops(): void {
  for (const timer of activeLoops.values()) {
    clearInterval(timer);
  }
  activeLoops.clear();
  inFlightTicks.clear();
}

export function isHockeyLoopRunning(sessionId: string): boolean {
  return activeLoops.has(sessionId);
}

export function startHockeyLoop(
  sessionId: string,
  options?: { tickMs?: number }
): void {
  if (activeLoops.has(sessionId)) return;
  const tickMs = Math.max(30, Math.min(250, options?.tickMs ?? DEFAULT_TICK_MS));

  const timer = setInterval(() => {
    if (inFlightTicks.has(sessionId)) return;
    inFlightTicks.add(sessionId);

    void (async () => {
      try {
        const session = await gamesRepository.getSession(sessionId);
        if (!session || session.gameId !== 'G63' || session.status !== 'ACTIVE') {
          stopHockeyLoop(sessionId);
          return;
        }

        const publicState = (session.stateData?.publicState ?? {}) as Record<
          string,
          unknown
        >;
        const hockeyState = publicState.hockey as HockeyState | undefined;
        if (
          !hockeyState ||
          hockeyState.phase === 'PAUSED' ||
          hockeyState.phase === 'FINISHED'
        ) {
          stopHockeyLoop(sessionId);
          return;
        }

        const lastMs = hockeyState.lastPhysicsAt
          ? new Date(hockeyState.lastPhysicsAt).getTime()
          : Date.now() - tickMs;
        const stepMs = Math.max(
          16,
          Math.min(180, Number.isFinite(lastMs) ? Date.now() - lastMs : tickMs)
        );

        const stepRes = stepHockeyPhysics(hockeyState, { stepMs });
        const changed =
          stepRes.state.phase !== hockeyState.phase ||
          stepRes.state.puck.x !== hockeyState.puck.x ||
          stepRes.state.puck.y !== hockeyState.puck.y ||
          stepRes.state.puck.vx !== hockeyState.puck.vx ||
          stepRes.state.puck.vy !== hockeyState.puck.vy ||
          Boolean(stepRes.goalScoredBy) ||
          stepRes.matchEnded;

        if (!changed) return;

        const finalize =
          stepRes.matchEnded
            ? {
                winnerId: stepRes.winnerId,
                reason: 'COMPLETED' as const,
                finalSummary: {
                  reason: 'COMPLETED',
                  completedAt: new Date().toISOString(),
                  currentRound: session.currentRound,
                  maxRounds: session.maxRounds,
                  scores: stepRes.state.scores,
                },
              }
            : undefined;

        const updated = await gamesRepository.applyHockeyPhysicsTick(
          sessionId,
          stepRes.state as unknown as Record<string, unknown>,
          finalize
        );
        if (!updated) {
          return;
        }

        if (stepRes.goalScoredBy) {
          await gamesRepository.syncParticipantScores(
            sessionId,
            stepRes.state.scores
          );
        }

        const users = [
          hockeyState.hostId,
          ...(hockeyState.guestId && hockeyState.guestId !== hockeyState.hostId
            ? [hockeyState.guestId]
            : []),
        ].filter(Boolean);

        if (stepRes.matchEnded) {
          stopHockeyLoop(sessionId);
          const endPayload = {
            sessionId,
            reason: 'COMPLETED',
            winnerId: updated.winnerId ?? stepRes.winnerId ?? undefined,
            finalSummary: updated.finalSummary ?? finalize?.finalSummary,
          };
          emitToGameRoom(sessionId, 'game:ended', endPayload);
          for (const uid of users) {
            emitToUser(uid, 'game:ended', endPayload);
          }
          return;
        }

        const projected = projectSessionForEmit(updated);
        const latestPublic =
          ((updated.stateData?.publicState as Record<string, unknown>) ?? {});
        for (const uid of users) {
          emitToUser(uid, 'game:state_sync', {
            session: projected,
            publicState: latestPublic,
            privateState: {},
          });
        }
      } catch {
        // Keep loop resilient across transient database blips; next tick retries
      } finally {
        inFlightTicks.delete(sessionId);
      }
    })();
  }, tickMs);

  timer.unref?.();
  activeLoops.set(sessionId, timer);
}
