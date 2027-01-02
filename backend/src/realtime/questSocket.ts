import type { Socket } from 'socket.io';
import { questsService } from '../modules/quests/quests.service.js';
import { logger } from '../config/logger.js';

export function getQuestRoom(huntId: string): string {
  return `quest:${huntId}`;
}

export function registerQuestSocketHandlers(socket: Socket, userId: string): void {
  socket.on(
    'quest:join',
    async (
      payload: { huntId?: string },
      ack?: (res: { ok: boolean; hunt?: any; error?: string }) => void
    ) => {
      try {
        if (!payload?.huntId || typeof payload.huntId !== 'string') {
          ack?.({ ok: false, error: 'VALIDATION_ERROR' });
          return;
        }
        const { hunt } = await questsService.getTreasureHunt(
          payload.huntId,
          userId
        );
        await socket.join(getQuestRoom(payload.huntId));
        ack?.({ ok: true, hunt });
      } catch (err: any) {
        logger.warn({ err, userId }, 'quest:join rejected');
        ack?.({ ok: false, error: err?.code ?? 'FORBIDDEN' });
      }
    }
  );

  socket.on(
    'quest:sync',
    async (
      payload: { huntId?: string },
      ack?: (res: { ok: boolean; hunt?: any; error?: string }) => void
    ) => {
      try {
        if (!payload?.huntId || typeof payload.huntId !== 'string') {
          ack?.({ ok: false, error: 'VALIDATION_ERROR' });
          return;
        }
        const { hunt } = await questsService.getTreasureHunt(
          payload.huntId,
          userId
        );
        ack?.({ ok: true, hunt });
      } catch (err: any) {
        ack?.({ ok: false, error: err?.code ?? 'FORBIDDEN' });
      }
    }
  );
}
