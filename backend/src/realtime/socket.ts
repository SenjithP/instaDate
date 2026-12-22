import type { Server as HttpServer } from 'node:http';
import { createAdapter } from '@socket.io/redis-adapter';
import { verifyAccessToken } from '../utils/verifyAccessToken.js';
import { Server as SocketIOServer, type Socket } from 'socket.io';
import { getRedisClient } from '../config/cache.js';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';

interface AuthedSocket extends Socket {
  data: {
    userId: string;
    sessionId?: string;
  };
}

let ioInstance: SocketIOServer | null = null;

export function getMatchRoom(matchId: string): string {
  return `match:${matchId}`;
}

export function getUserRoom(userId: string): string {
  return `user:${userId}`;
}

export function getSessionRoom(sessionId: string): string {
  return `session:${sessionId}`;
}

export function disconnectSessionSockets(sessionId: string): void {
  if (!ioInstance) return;
  ioInstance.in(getSessionRoom(sessionId)).disconnectSockets(true);
}

export function disconnectAllUserSockets(
  userId: string,
  exceptSessionId?: string
): void {
  if (!ioInstance) return;
  if (!exceptSessionId) {
    ioInstance.in(getUserRoom(userId)).disconnectSockets(true);
    return;
  }
  const userRoom = getUserRoom(userId);
  for (const [, socket] of ioInstance.sockets.sockets) {
    const authed = socket as AuthedSocket;
    if (
      socket.rooms.has(userRoom) &&
      authed.data?.sessionId !== exceptSessionId
    ) {
      socket.disconnect(true);
    }
  }
}

export function emitToMatch(
  matchId: string,
  event: string,
  payload: unknown
): void {
  if (!ioInstance) return;
  ioInstance.to(getMatchRoom(matchId)).emit(event, payload);
}

export function emitToUser(
  userId: string,
  event: string,
  payload: unknown
): void {
  if (!ioInstance) return;
  ioInstance.to(getUserRoom(userId)).emit(event, payload);
}

export function emitToMatchAndUsers(
  matchId: string,
  userIds: readonly string[],
  event: string,
  payload: unknown
): void {
  if (!ioInstance) return;
  const rooms = Array.from(
    new Set([
      getMatchRoom(matchId),
      ...userIds.filter(Boolean).map((uid) => getUserRoom(uid)),
    ])
  );
  ioInstance.to(rooms).emit(event, payload);
}

export function evictUsersFromMatchRoom(userIds: string[], matchId: string): void {
  if (!ioInstance) return;
  const room = getMatchRoom(matchId);
  for (const uid of userIds) {
    ioInstance.in(getUserRoom(uid)).socketsLeave(room);
  }
}

export async function initSocketServer(
  httpServer: HttpServer
): Promise<SocketIOServer> {
  const allowedOrigins = env.CORS_ORIGINS.split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: allowedOrigins.includes('*') ? true : allowedOrigins,
      credentials: true,
    },
  });

  let redisAdapterAttached = false;
  const attachRedisAdapterIfReady = async () => {
    if (redisAdapterAttached) return;
    const redis = getRedisClient();
    if (!redis) return;
    try {
      const pubClient = redis.duplicate();
      const subClient = redis.duplicate();
      await Promise.all([pubClient.connect(), subClient.connect()]);
      io.adapter(createAdapter(pubClient, subClient));
      redisAdapterAttached = true;
      logger.info('Socket.IO Redis pub/sub adapter attached');
    } catch (err) {
      logger.warn(
        { err },
        'Failed to attach Socket.IO Redis adapter; using in-memory adapter'
      );
    }
  };

  await attachRedisAdapterIfReady();
  const { registerRedisRecoveryHook } = await import('../config/redisLifecycle.js');
  registerRedisRecoveryHook('socket.io-adapter', attachRedisAdapterIfReady);

  io.use(async (socket, next) => {
    try {
      const authToken =
        typeof socket.handshake.auth?.token === 'string'
          ? socket.handshake.auth.token
          : undefined;
      const header = socket.handshake.headers.authorization;
      const bearerToken =
        header && header.startsWith('Bearer ')
          ? header.slice('Bearer '.length).trim()
          : undefined;

      const token = authToken || bearerToken;
      if (!token) {
        return next(new Error('Unauthorized'));
      }

      const { user, userId, sessionId } = await verifyAccessToken(token);
      if (user.isUnderageBlocked) return next(new Error('Unauthorized'));
      (socket as AuthedSocket).data = { userId, sessionId };
      return next();
    } catch {
      return next(new Error('Unauthorized'));
    }
  });

  io.on('connection', (rawSocket) => {
    const socket = rawSocket as AuthedSocket;
    const userId = socket.data.userId;

    void socket.join(getUserRoom(userId));
    if (socket.data.sessionId) {
      void socket.join(getSessionRoom(socket.data.sessionId));
    }

    socket.on('join_match', async (payload: { matchId?: string }) => {
      try {
        const matchId = payload?.matchId;
        if (!matchId || typeof matchId !== 'string') return;
        const [{ matchesRepository }, { safetyRepository }] = await Promise.all([
          import('../modules/matches/matches.repository.js'),
          import('../modules/safety/safety.repository.js'),
        ]);
        const match = await matchesRepository.findById(matchId);
        if (
          !match ||
          !match.users.includes(userId) ||
          match.status === 'EXPIRED' ||
          match.status === 'UNMATCHED'
        ) {
          return;
        }
        const peerId = match.users[0] === userId ? match.users[1] : match.users[0];
        const blockedIds = await safetyRepository.getAllBlockedPeerIds(userId);
        if (blockedIds.includes(peerId)) return;
        await socket.join(getMatchRoom(matchId));
      } catch (err) {
        logger.warn({ err, event: 'join_match' }, 'Safe socket handler rejection');
      }
    });

    socket.on(
      'typing',
      async (payload: { matchId?: string; isTyping?: boolean }) => {
        try {
          if (!payload?.matchId || typeof payload.matchId !== 'string') return;
          const [{ matchesRepository }, { safetyRepository }] = await Promise.all([
            import('../modules/matches/matches.repository.js'),
            import('../modules/safety/safety.repository.js'),
          ]);
          const match = await matchesRepository.findById(payload.matchId);
          if (
            !match ||
            !match.users.includes(userId) ||
            match.status === 'EXPIRED' ||
            match.status === 'UNMATCHED'
          ) {
            return;
          }
          const peerId = match.users[0] === userId ? match.users[1] : match.users[0];
          const blockedIds = await safetyRepository.getAllBlockedPeerIds(userId);
          if (blockedIds.includes(peerId)) return;

          socket.to(getMatchRoom(payload.matchId)).emit('typing', {
            matchId: payload.matchId,
            userId,
            isTyping: Boolean(payload.isTyping),
          });
        } catch (err) {
          logger.warn({ err, event: 'typing' }, 'Safe socket handler rejection');
        }
      }
    );

    socket.on(
      'read_receipt',
      async (payload: { matchId?: string; messageId?: string }) => {
        try {
          if (!payload?.matchId || typeof payload.matchId !== 'string') return;
          const [{ matchesRepository }, { safetyRepository }] = await Promise.all([
            import('../modules/matches/matches.repository.js'),
            import('../modules/safety/safety.repository.js'),
          ]);
          const match = await matchesRepository.findById(payload.matchId);
          if (
            !match ||
            !match.users.includes(userId) ||
            match.status === 'EXPIRED' ||
            match.status === 'UNMATCHED'
          ) {
            return;
          }
          const peerId = match.users[0] === userId ? match.users[1] : match.users[0];
          const blockedIds = await safetyRepository.getAllBlockedPeerIds(userId);
          if (blockedIds.includes(peerId)) return;

          const { chatRepository } = await import(
            '../modules/chat/chat.repository.js'
          );
          await chatRepository.markMatchRead(payload.matchId, userId);
          socket.to(getMatchRoom(payload.matchId)).emit('read_receipt', {
            matchId: payload.matchId,
            userId,
            ...(payload.messageId ? { messageId: payload.messageId } : {}),
            readAt: new Date().toISOString(),
          });
        } catch (err) {
          logger.warn({ err, event: 'read_receipt' }, 'Safe socket handler rejection');
        }
      }
    );

    socket.on(
      'send_message',
      async (
        payload: { matchId?: string; text?: string; clientMessageId?: string },
        ack?: (res: Record<string, unknown>) => void
      ) => {
        try {
          const trimmedText =
            typeof payload?.text === 'string' ? payload.text.trim() : '';
          if (
            !payload?.matchId ||
            trimmedText.length === 0 ||
            trimmedText.length > 1000
          ) {
            ack?.({
              success: false,
              error: 'matchId and text (1-1000 chars) are required',
            });
            return;
          }
          const { chatService } = await import(
            '../modules/chat/chat.service.js'
          );
          const clientMessageId =
            typeof payload.clientMessageId === 'string' &&
            payload.clientMessageId.trim().length > 0
              ? payload.clientMessageId.trim().slice(0, 128)
              : undefined;
          const message = await chatService.sendMessage(
            userId,
            payload.matchId,
            trimmedText,
            clientMessageId
          );
          ack?.({ success: true, data: { message } });
        } catch (err) {
          ack?.({
            success: false,
            error: err instanceof Error ? err.message : 'Unable to send message',
          });
        }
      }
    );
  });

  ioInstance = io;
  return io;
}

export async function closeSocketServer(): Promise<void> {
  if (!ioInstance) return;
  await new Promise<void>((resolve) => {
    ioInstance!.close(() => resolve());
  });
  ioInstance = null;
}
