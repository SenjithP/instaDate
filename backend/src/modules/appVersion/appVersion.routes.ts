import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { validate } from '../../middlewares/validate.js';
import { getAppVersionPolicy, type AppPlatform } from './appVersion.service.js';

const querySchema = z.object({
  platform: z.enum(['ios', 'android', 'web']).default('web'),
  version: z.string().trim().max(32).optional(),
});

export function createAppVersionRouter(): Router {
  const router = Router();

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
