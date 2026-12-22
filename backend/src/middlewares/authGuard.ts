import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { authRepository } from '../modules/auth/auth.repository.js';
import { isSessionInvalidatedByPasswordReset } from '../modules/auth/sessionAuthz.js';
import { userRepository } from '../modules/users/user.repository.js';
import { ForbiddenError, UnauthorizedError } from '../utils/errors.js';

export interface AuthContext {
  userId: string;
  sessionId: string;
  providers: string[];
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

interface AccessTokenPayload extends jwt.JwtPayload {
  sub: string;
  sid: string;
  providers?: string[];
  type?: string;
}

export function authGuard(req: Request, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    next(new UnauthorizedError('Missing or invalid Authorization header', 'MISSING_TOKEN'));
    return;
  }

  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    next(new UnauthorizedError('Empty bearer token', 'MISSING_TOKEN'));
    return;
  }

  let decoded: AccessTokenPayload;
  try {
    decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as AccessTokenPayload;
    if (decoded.type !== 'access' || !decoded.sub || !decoded.sid) {
      next(new UnauthorizedError('Invalid access token', 'INVALID_TOKEN'));
      return;
    }
  } catch {
    next(new UnauthorizedError('Access token expired or invalid', 'INVALID_TOKEN'));
    return;
  }

  // Authoritative session check: reject revoked, expired, missing, mismatched, or pre-password-reset sessions
  authRepository
    .findSessionById(decoded.sid)
    .then(async (session) => {
      if (
        !session ||
        session.revoked ||
        session.userId !== decoded.sub ||
        session.expiresAt <= new Date()
      ) {
        next(new UnauthorizedError('Session has been revoked or expired', 'SESSION_REVOKED'));
        return;
      }

      if (await isSessionInvalidatedByPasswordReset(decoded.sub, session.createdAt)) {
        next(new UnauthorizedError('Session has been revoked or expired', 'SESSION_REVOKED'));
        return;
      }

      const authUser = await userRepository.findById(decoded.sub);
      if (!authUser || !authUser.isActive || authUser.deletedAt) {
        next(new UnauthorizedError('Account has been deleted or disabled', 'ACCOUNT_DELETED'));
        return;
      }
      if (authUser?.isUnderageBlocked) {
        const fullPath = `${req.baseUrl}${req.path}`;
        const isAllowedUnderageRoute =
          (req.method === 'GET' &&
            (fullPath === '/api/v1/auth/me' ||
              fullPath === '/api/v1/profile' ||
              fullPath === '/api/v1/support/tickets')) ||
          (req.method === 'POST' &&
            (fullPath === '/api/v1/auth/logout' ||
              fullPath === '/api/v1/support/tickets'));
        if (!isAllowedUnderageRoute) {
          next(
            new ForbiddenError(
              'Your account is restricted due to age eligibility (18+ required).',
              'UNDERAGE_BLOCKED'
            )
          );
          return;
        }
      }

      // Throttled truthful activity tracking; never blocks request or revives revoked sessions
      void authRepository.touchSessionLastActive(session.id).catch(() => {});
      req.auth = {
        userId: decoded.sub,
        sessionId: decoded.sid,
        providers: decoded.providers ?? [],
      };
      next();
    })
    .catch(() => {
      next(new UnauthorizedError('Unable to verify session', 'SESSION_CHECK_FAILED'));
    });
}
