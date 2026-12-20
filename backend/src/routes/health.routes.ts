import { Router, type Request, type Response } from 'express';
import { cache } from '../config/cache.js';
import { checkDatabaseHealth } from '../config/database.js';
import { env } from '../config/env.js';

export function createHealthRouter(): Router {
  const router = Router();

  const healthResponse = (_req: Request, res: Response) => {
    res.status(200).json({
      status: 'ok',
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  };

  router.get('/', healthResponse);
  router.get('/live', healthResponse);
  router.get('/ready', async (_req, res) => {
    const [dbStatus, cacheStatus] = await Promise.all([
      checkDatabaseHealth(),
      cache.checkHealth(),
    ]);

    const ready = dbStatus !== 'down';
    res.status(ready ? 200 : 503).json({
      status: ready ? 'ready' : 'degraded',
      mockMode: env.isMockMode,
      dependencies: {
        database: dbStatus,
        cache: cacheStatus,
      },
      timestamp: new Date().toISOString(),
    });
  });

  return router;
}
