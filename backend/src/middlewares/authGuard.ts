import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { UnauthorizedError } from '../utils/errors.js';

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

  try {
    const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as AccessTokenPayload;
    if (decoded.type !== 'access' || !decoded.sub || !decoded.sid) {
      next(new UnauthorizedError('Invalid access token', 'INVALID_TOKEN'));
      return;
    }

    req.auth = {
      userId: decoded.sub,
      sessionId: decoded.sid,
      providers: decoded.providers ?? [],
    };
    next();
  } catch {
    next(new UnauthorizedError('Access token expired or invalid', 'INVALID_TOKEN'));
  }
}
