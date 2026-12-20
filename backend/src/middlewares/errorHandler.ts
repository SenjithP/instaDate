import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { env } from '../config/env.js';
import { logger, redactUrlForLog, summarizeErrorForLog } from '../config/logger.js';
import { AppError, NotFoundError } from '../utils/errors.js';

export function notFoundHandler(req: Request, _res: Response, next: NextFunction): void {
  next(
    new NotFoundError(
      `Route ${req.method} ${redactUrlForLog(req.originalUrl) ?? req.originalUrl} not found`,
      'ROUTE_NOT_FOUND'
    )
  );
}

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (res.headersSent) {
    return;
  }
  const requestId = req.id ? String(req.id) : undefined;

  if (err instanceof AppError) {
    if (err.statusCode >= 500) {
      logger.error({ requestId, code: err.code, status: err.statusCode }, 'Request failed');
    } else {
      logger.warn({ requestId, code: err.code }, 'Request rejected');
    }

    res.status(err.statusCode).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
        ...(err.details !== undefined ? { details: err.details } : {}),
      },
      ...(requestId ? { requestId } : {}),
    });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Validation failed',
        details: err.flatten().fieldErrors,
      },
      ...(requestId ? { requestId } : {}),
    });
    return;
  }

  // Malformed JSON payload
  if (err instanceof SyntaxError && 'status' in err && (err as { status?: number }).status === 400) {
    res.status(400).json({
      success: false,
      error: {
        code: 'INVALID_JSON',
        message: 'Malformed JSON request body',
      },
      ...(requestId ? { requestId } : {}),
    });
    return;
  }

  if (err instanceof Error && (err.name === 'CastError' || err.name === 'ValidationError')) {
    res.status(400).json({ success: false, requestId,
      error: { code: 'VALIDATION_ERROR', message: 'Invalid request data.' } });
    return;
  }

  if (err instanceof Error && 'type' in err && err.type === 'entity.too.large') {
    res.status(413).json({ success: false, requestId,
      error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request too large. Reduce the size and retry.' } });
    return;
  }

  // MongoDB duplicate key (E11000)
  if (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: number }).code === 11000
  ) {
    res.status(409).json({
      success: false,
      error: {
        code: 'DUPLICATE_RESOURCE',
        message: 'An account with these credentials already exists',
      },
      ...(requestId ? { requestId } : {}),
    });
    return;
  }

  logger.error({ ...summarizeErrorForLog(err), requestId }, 'Unhandled server error');

  res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_ERROR',
      message: env.isProduction
        ? 'An unexpected error occurred'
        : err instanceof Error
          ? err.message
          : 'An unexpected error occurred',
    },
    ...(requestId ? { requestId } : {}),
  });
}
