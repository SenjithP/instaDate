import type { UserRecord } from '../modules/users/user.repository.js';
import { isWithinQuietHours } from './quietHours.service.js';

export type NotificationCategory =
  | 'matches'
  | 'invites'
  | 'messages'
  | 'promotions'
  | 'safety_reminder'
  | 'emergency';

/**
 * Centralized notification preference & quiet-hours enforcement.
 * Genuine emergency/SOS notifications ('emergency') always bypass quiet hours
 * and category opt-outs. Routine safety check-in reminders ('safety_reminder')
 * respect quiet hours while remaining independent of social/match opt-outs.
 */
export function shouldSendNotification(
  user: Pick<UserRecord, 'isActive' | 'deletedAt' | 'pushToken' | 'settings'> | null | undefined,
  category: NotificationCategory,
  options?: { matchId?: string; now?: Date }
): boolean {
  if (!user || !user.isActive || user.deletedAt) return false;
  if (!user.pushToken) return false;

  if (category === 'emergency') {
    return true;
  }

  const notif = user.settings?.notifications;
  if (category === 'matches' && notif?.matches === false) return false;
  if (category === 'invites' && notif?.invites === false) return false;
  if (category === 'messages' && notif?.messages === false) return false;
  if (category === 'promotions' && notif?.promotions !== true) return false;

  if (
    options?.matchId &&
    notif?.mutedMatchIds?.includes(options.matchId)
  ) {
    return false;
  }

  if (isWithinQuietHours(notif?.quietHours, options?.now)) {
    return false;
  }

  return true;
}
