import type { NextFunction, Request, Response } from 'express';
import { verifyAccessToken } from '../utils/verifyAccessToken.js';
import { authRepository } from '../modules/auth/auth.repository.js';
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

  void verifyAccessToken(token)
    .then(({ user: authUser, sessionId, userId, providers }) => {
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

      void authRepository.touchSessionLastActive(sessionId).catch(() => {});
      req.auth = { userId, sessionId, providers };
      next();
    })
    .catch((error: unknown) => {
      next(error instanceof UnauthorizedError ? error :
        new UnauthorizedError('Unable to verify session', 'SESSION_CHECK_FAILED'));
    });
}
