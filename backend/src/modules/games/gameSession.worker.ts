import { logger } from '../../config/logger.js';
import { emitToGameRoom, emitToUser } from '../../realtime/socket.js';
import { matchesRepository } from '../matches/matches.repository.js';
import { gamesRepository } from './games.repository.js';
import { recoverActiveDuelTimers } from './duel/duel.worker.js';
import { recoverActiveDrawTimers } from './draw/draw.worker.js';

let timer: ReturnType<typeof setInterval> | null = null;
let running = false;

export async function runGameSessionExpiryPass(): Promise<number> {
  if (running) return 0;
  running = true;
  try {
    const abandoned =
      await gamesRepository.abandonDueGraceAndInactiveSessions();
    for (const s of abandoned) {
      const reason =
        s.mode === 'LIVE' ? 'DISCONNECT_TIMEOUT' : 'INACTIVITY_EXPIRED';
      const payload = {
        sessionId: s.id,
        reason,
        finalSummary: { reason, endedAt: new Date().toISOString() },
      };
      emitToGameRoom(s.id, 'game:ended', payload);
      const match = await matchesRepository.findById(s.matchId);
      for (const uid of match?.users ?? []) {
        emitToUser(uid, 'game:ended', payload);
      }
    }
    await recoverActiveDuelTimers().catch((err) => {
      logger.warn({ err }, 'Duel timer recovery pass failed');
    });
    await recoverActiveDrawTimers().catch((err) => {
      logger.warn({ err }, 'Draw timer recovery pass failed');
    });
    return abandoned.length;
  } catch (err) {
    logger.warn({ err }, 'Game session expiry pass failed');
    return 0;
  } finally {
    running = false;
  }
}

export function startGameSessionWorker(intervalMs = 10_000): void {
  if (timer) return;
  timer = setInterval(() => {
    void runGameSessionExpiryPass();
  }, intervalMs);
  timer.unref();
}

export function stopGameSessionWorker(): void {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}
