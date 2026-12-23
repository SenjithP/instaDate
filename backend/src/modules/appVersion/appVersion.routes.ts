import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { logger } from '../../config/logger.js';
import { rateLimit } from 'express-rate-limit';
import { validate } from '../../middlewares/validate.js';
import { getAppVersionPolicy, type AppPlatform } from './appVersion.service.js';

const querySchema = z.object({
  platform: z.enum(['ios', 'android', 'web']).default('web'),
  version: z.string().trim().max(32).optional(),
});

export function createAppVersionRouter(): Router {
  const router = Router();

  // Only fixed categories and version numbers. Never send exception text,
  // routes, account identifiers, request bodies or user-entered content.
  router.post('/client-error',
    rateLimit({ windowMs: 60_000, limit: 10 }),
    validate({ body: z.object({
      platform: z.enum(['ios', 'android', 'web']),
      version: z.string().regex(/^\d+\.\d+\.\d+$/).max(32),
      event: z.literal('screen_render_failed'),
    }).strict() }),
    (req, res) => {
      const { platform, version, event } = req.body;
      logger.error({ requestId: req.id, platform, version, event }, 'Client render failure');
      res.sendStatus(204);
    });

  router.get(
    '/',
    validate({ query: querySchema }),
    (req: Request, res: Response) => {
      const platform = (req.query.platform as AppPlatform) ?? 'web';
      const version =
        typeof req.query.version === 'string' ? req.query.version : undefined;
      const policy = getAppVersionPolicy(platform, version);
      res.status(200).json({
        success: true,
        data: policy,
      });
    }
  );

  return router;
}
