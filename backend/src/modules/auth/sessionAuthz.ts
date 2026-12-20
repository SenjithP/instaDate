import mongoose from 'mongoose';
import { UserModel } from '../users/user.model.js';

/**
 * Single authoritative check for account-level credential invalidation (e.g. password reset).
 * Used consistently across HTTP authGuard, refreshSession rotation, and Socket.IO handshake
 * so bulk RefreshSession revocation failures can never leave prior credentials authorized.
 *
 * Fail-safe policy for historical sessions (FG-02):
 * - If the account has NO established credentialsRevokedAt boundary, historical sessions
 *   lacking createdAt remain usable for backward compatibility.
 * - If the account HAS an established credentialsRevokedAt boundary, any session lacking
 *   a reliable createdAt timestamp is treated as invalidated (requires reauthentication).
 *   Never fabricate createdAt or substitute lastActiveAt.
 */
export async function isSessionInvalidatedByPasswordReset(
  userId: string,
  sessionCreatedAt?: Date | null
): Promise<boolean> {
  if (mongoose.connection.readyState !== 1) return false;
  const userDoc = await UserModel.findById(userId)
    .select('credentialsRevokedAt')
    .lean();
  const revokedAt = (userDoc as { credentialsRevokedAt?: Date } | null)?.credentialsRevokedAt;
  if (!revokedAt) return false;
  if (!sessionCreatedAt) return true;
  return sessionCreatedAt <= revokedAt;
}
