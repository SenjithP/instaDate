import type { NextFunction, Request, Response } from 'express';
import type { ZodTypeAny } from 'zod';
import { BadRequestError } from '../utils/errors.js';

interface ValidationSchemas {
  body?: ZodTypeAny;
  query?: ZodTypeAny;
  params?: ZodTypeAny;
}

function firstValidationMessage(
  fieldErrors: Record<string, string[] | undefined>,
  fallback: string
): string {
  for (const messages of Object.values(fieldErrors)) {
    if (messages && messages.length > 0 && messages[0]) {
      return messages[0];
    }
  }
  return fallback;
}

export function validate(schemas: ValidationSchemas) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (schemas.body) {
      const parsed = schemas.body.safeParse(req.body);
      if (!parsed.success) {
        const fieldErrors = parsed.error.flatten().fieldErrors;
        next(
          new BadRequestError(
            firstValidationMessage(fieldErrors, 'Please check your input and try again'),
            'VALIDATION_ERROR',
            fieldErrors
          )
        );
        return;
      }
      req.body = parsed.data;
    }

    if (schemas.query) {
      const parsed = schemas.query.safeParse(req.query);
      if (!parsed.success) {
        next(
          new BadRequestError(
            'Invalid query parameters',
            'VALIDATION_ERROR',
            parsed.error.flatten().fieldErrors
          )
        );
        return;
      }
      Object.defineProperty(req, 'query', {
        value: parsed.data,
        configurable: true,
        enumerable: true,
        writable: true,
      });
    }

    if (schemas.params) {
      const parsed = schemas.params.safeParse(req.params);
      if (!parsed.success) {
        next(
          new BadRequestError(
            'Invalid path parameters',
            'VALIDATION_ERROR',
            parsed.error.flatten().fieldErrors
          )
        );
        return;
      }
      req.params = parsed.data as typeof req.params;
    }

    next();
  };
}
