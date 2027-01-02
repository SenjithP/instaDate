import { logger } from '../../config/logger.js';
import { emitToUser } from '../../realtime/socket.js';
import { gamesRepository } from './games.repository.js';

let timer: ReturnType<typeof setInterval> | null = null;
let running = false;

export async function runGameInvitationExpiryPass(): Promise<number> {
  if (running) return 0;
  running = true;
  try {
    const expired = await gamesRepository.expireAllDueInvitations();
    for (const inv of expired) {
      emitToUser(inv.inviterId, 'game:invite_updated', { invitation: inv });
      emitToUser(inv.inviteeId, 'game:invite_updated', { invitation: inv });
    }
    return expired.length;
  } catch (err) {
    logger.warn({ err }, 'Game invitation expiry pass failed');
    return 0;
  } finally {
    running = false;
  }
}

export function startGameInvitationWorker(intervalMs = 15_000): void {
  if (timer) return;
  timer = setInterval(() => {
    void runGameInvitationExpiryPass();
  }, intervalMs);
  timer.unref();
}

export function stopGameInvitationWorker(): void {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}
