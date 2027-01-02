import type { Server as SocketIOServer, Socket } from 'socket.io';
import { logger } from '../config/logger.js';
import { gamesService } from '../modules/games/games.service.js';
import { gamesRepository } from '../modules/games/games.repository.js';
import { matchesRepository } from '../modules/matches/matches.repository.js';
import { emitToUser, getGameRoom, getUserRoom } from './socket.js';

interface GameAuthedSocket extends Socket {
  data: {
    userId: string;
    sessionId?: string;
    gameSessionIds?: Set<string>;
  };
}

type SocketAck = (res: Record<string, unknown>) => void;

export function registerGameSocketHandlers(
  io: SocketIOServer,
  socket: GameAuthedSocket
): void {
  const userId = socket.data.userId;
  if (!socket.data.gameSessionIds) {
    socket.data.gameSessionIds = new Set<string>();
  }

  socket.on(
    'game:join',
    async (payload: { sessionId?: string }, ack?: SocketAck) => {
      try {
        if (!payload?.sessionId || typeof payload.sessionId !== 'string') {
          ack?.({ ok: false, error: 'VALIDATION_ERROR' });
          return;
        }
        const joined = await gamesService.joinGameSession(
          payload.sessionId,
          userId
        );
        await socket.join(getGameRoom(payload.sessionId));
        socket.data.gameSessionIds?.add(payload.sessionId);

        const status = await gamesService.getSessionStatus(
          payload.sessionId,
          userId
        );
        emitToUser(userId, 'game:state_sync', status);
        ack?.({ ok: true, ...joined, ...status });
      } catch (err: any) {
        ack?.({
          ok: false,
          error: err?.code ?? err?.message ?? 'GAME_JOIN_FAILED',
        });
      }
    }
  );

  socket.on(
    'game:ready',
    async (
      payload: { sessionId?: string; ready?: boolean },
      ack?: SocketAck
    ) => {
      try {
        if (!payload?.sessionId || typeof payload.sessionId !== 'string') {
          ack?.({ ok: false, error: 'VALIDATION_ERROR' });
          return;
        }
        const result = await gamesService.setReady(
          payload.sessionId,
          userId,
          payload.ready ?? true
        );
        ack?.({ ok: true, ...result });
      } catch (err: any) {
        ack?.({
          ok: false,
          error: err?.code ?? err?.message ?? 'GAME_READY_FAILED',
        });
      }
    }
  );

  socket.on(
    'game:move',
    async (
      payload: {
        sessionId?: string;
        actionId?: string;
        expectedSeq?: number;
        moveType?: string;
        moveData?: Record<string, unknown>;
      },
      ack?: SocketAck
    ) => {
      if (
        !payload?.sessionId ||
        !payload?.actionId ||
        typeof payload.expectedSeq !== 'number'
      ) {
        ack?.({ ok: false, error: 'VALIDATION_ERROR' });
        return;
      }

      try {
        const moveRes = await gamesService.makeMove(payload.sessionId, userId, {
          actionId: payload.actionId,
          expectedSeq: payload.expectedSeq,
          moveType: payload.moveType,
          moveData: payload.moveData,
        });

        const match = await matchesRepository.findById(moveRes.session.matchId);
        const users = match?.users ?? [userId];
        for (const uid of users) {
          const snapshot = await gamesService.getSessionStatus(
            payload.sessionId,
            uid
          );
          emitToUser(uid, 'game:state_sync', snapshot);
        }

        ack?.({ ok: true, ...moveRes });
      } catch (err: any) {
        let snapshot: unknown;
        if (err?.code === 'STALE_STATE') {
          snapshot = await gamesService
            .getSessionStatus(payload.sessionId, userId)
            .catch(() => undefined);
        }
        ack?.({
          ok: false,
          error: err?.code ?? err?.message ?? 'GAME_MOVE_FAILED',
          ...(snapshot ? { snapshot } : {}),
        });
      }
    }
  );

  socket.on(
    'game:sync',
    async (payload: { sessionId?: string }, ack?: SocketAck) => {
      try {
        if (!payload?.sessionId || typeof payload.sessionId !== 'string') {
          ack?.({ ok: false, error: 'VALIDATION_ERROR' });
          return;
        }
        const snapshot = await gamesService.getSessionStatus(
          payload.sessionId,
          userId
        );
        const participants = await gamesRepository.getSessionParticipants(
          payload.sessionId
        );
        await socket.join(getGameRoom(payload.sessionId));
        socket.data.gameSessionIds?.add(payload.sessionId);
        emitToUser(userId, 'game:state_sync', { ...snapshot, participants });
        ack?.({ ok: true, ...snapshot, participants });
      } catch (err: any) {
        ack?.({
          ok: false,
          error: err?.code ?? err?.message ?? 'GAME_SYNC_FAILED',
        });
      }
    }
  );

  socket.on('disconnect', () => {
    const trackedSessions = [...(socket.data.gameSessionIds ?? [])];
    if (trackedSessions.length === 0) return;

    void (async () => {
      try {
        const remainingSockets = await io
          .in(getUserRoom(userId))
          .fetchSockets();
        if (remainingSockets.length > 0) {
          return;
        }
        for (const sessionId of trackedSessions) {
          await gamesService.handleDisconnectInLiveSession(sessionId, userId);
        }
      } catch (err) {
        logger.warn(
          { err, userId },
          'Failed to handle live game disconnect grace'
        );
      }
    })();
  });
}
