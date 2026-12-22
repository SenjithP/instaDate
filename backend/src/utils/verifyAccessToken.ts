import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { authRepository } from '../modules/auth/auth.repository.js';
import { isSessionInvalidatedByPasswordReset } from '../modules/auth/sessionAuthz.js';
import { userRepository } from '../modules/users/user.repository.js';
import { UnauthorizedError } from './errors.js';

/** HTTP and Socket.IO share one access-token and session policy. */
export async function verifyAccessToken(token: string) {
  let payload;
  try {
    payload = jwt.verify(token, env.JWT_ACCESS_SECRET, { algorithms: ['HS256'] });
  } catch {
    throw new UnauthorizedError('Access token expired or invalid', 'INVALID_TOKEN');
  }
  if (typeof payload === 'string' || payload.type !== 'access' ||
      typeof payload.sub !== 'string' || !payload.sub ||
      typeof payload.sid !== 'string' || !payload.sid || typeof payload.exp !== 'number') {
    throw new UnauthorizedError('Invalid access token', 'INVALID_TOKEN');
  }
  const session = await authRepository.findSessionById(payload.sid);
  if (!session || session.revoked || session.userId !== payload.sub ||
      session.expiresAt <= new Date() ||
      await isSessionInvalidatedByPasswordReset(payload.sub, session.createdAt)) {
    throw new UnauthorizedError('Session has been revoked or expired', 'SESSION_REVOKED');
  }
  const user = await userRepository.findById(payload.sub);
  if (!user?.isActive || user.deletedAt) {
    throw new UnauthorizedError('Account has been deleted or disabled', 'ACCOUNT_DELETED');
  }
  return {
    user, sessionId: session.id, userId: payload.sub,
    providers: Array.isArray(payload.providers) ? payload.providers.filter(p => typeof p === 'string') : [],
  };
}
