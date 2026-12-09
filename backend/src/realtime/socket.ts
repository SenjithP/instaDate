import type { Server as HttpServer } from 'node:http';
import { createAdapter } from '@socket.io/redis-adapter';
import jwt from 'jsonwebtoken';
import { Server as SocketIOServer, type Socket } from 'socket.io';
import { getRedisClient } from '../config/cache.js';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';

interface AuthedSocket extends Socket {
  data: {
    userId: string;
  };
}

let ioInstance: SocketIOServer | null = null;

export function getMatchRoom(matchId: string): string {
  return `match:${matchId}`;
}

export function getUserRoom(userId: string): string {
  return `user:${userId}`;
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

  const redis = getRedisClient();
  if (redis) {
    try {
      const pubClient = redis.duplicate();
      const subClient = redis.duplicate();
      await Promise.all([pubClient.connect(), subClient.connect()]);
      io.adapter(createAdapter(pubClient, subClient));
      logger.info('Socket.IO Redis pub/sub adapter attached');
    } catch (err) {
      logger.warn(
        { err },
        'Failed to attach Socket.IO Redis adapter; using in-memory adapter'
      );
    }
  }

  io.use((socket, next) => {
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

      const payload = jwt.verify(token, env.JWT_ACCESS_SECRET, {
        algorithms: ['HS256'],
      }) as { sub?: string; type?: string };
      if (!payload.sub || (payload.type && payload.type !== 'access')) {
        return next(new Error('Unauthorized'));
      }
      (socket as AuthedSocket).data = { userId: payload.sub };
      return next();
    } catch {
      return next(new Error('Unauthorized'));
    }
  });

  io.on('connection', (rawSocket) => {
    const socket = rawSocket as AuthedSocket;
    const userId = socket.data.userId;

    void socket.join(getUserRoom(userId));

    socket.on('join_match', async (payload: { matchId?: string }) => {
      const matchId = payload?.matchId;
      if (!matchId || typeof matchId !== 'string') return;
      const { matchesRepository } = await import(
        '../modules/matches/matches.repository.js'
      );
      const match = await matchesRepository.findById(matchId);
      if (!match || !match.users.includes(userId)) return;
      await socket.join(getMatchRoom(matchId));
    });

    socket.on(
      'typing',
      async (payload: { matchId?: string; isTyping?: boolean }) => {
        if (!payload?.matchId) return;
        const { matchesRepository } = await import(
          '../modules/matches/matches.repository.js'
        );
        const match = await matchesRepository.findById(payload.matchId);
        if (!match || !match.users.includes(userId)) return;

        socket.to(getMatchRoom(payload.matchId)).emit('typing', {
          matchId: payload.matchId,
          userId,
          isTyping: Boolean(payload.isTyping),
        });
      }
    );

    socket.on(
      'read_receipt',
      async (payload: { matchId?: string; messageId?: string }) => {
        if (!payload?.matchId) return;
        const { matchesRepository } = await import(
          '../modules/matches/matches.repository.js'
        );
        const match = await matchesRepository.findById(payload.matchId);
        if (!match || !match.users.includes(userId)) return;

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
      }
    );

    socket.on(
      'send_message',
      async (
        payload: { matchId?: string; text?: string },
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
          const message = await chatService.sendMessage(
            userId,
            payload.matchId,
            trimmedText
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
