import { logger } from '../../config/logger.js';
import { emitToUser } from '../../realtime/socket.js';
import { questsRepository } from './quests.repository.js';

let timer: ReturnType<typeof setInterval> | null = null;

export async function runQuestExpiryPass(): Promise<number> {
  const expired = await questsRepository.expireOverdueHunts(new Date());
  for (const hunt of expired) {
    emitToUser(hunt.initiatorId, 'quest:expired', {
      huntId: hunt.id,
      status: 'EXPIRED',
    });
    emitToUser(hunt.peerId, 'quest:expired', {
      huntId: hunt.id,
      status: 'EXPIRED',
    });
  }
  return expired.length;
}

export function startQuestExpiryWorker(intervalMs = 30_000): void {
  if (timer) return;
  timer = setInterval(() => {
    void runQuestExpiryPass().catch((err) => {
      logger.warn({ err }, 'Quest expiry pass failed');
    });
  }, intervalMs);
  timer.unref?.();
}

export function stopQuestExpiryWorker(): void {
  if (!timer) return;
  clearInterval(timer);
  timer = null;
}
