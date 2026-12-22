import { timingSafeEqual } from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { cache } from '../config/cache.js';
import { checkDatabaseHealth } from '../config/database.js';
import { env } from '../config/env.js';
import { jobHealthRegistry } from '../jobs/jobHealth.js';

export function canReadDiagnostics(req: Request): boolean {
  if (!env.isProduction && !env.MONITORING_TOKEN) return true;
  if (!env.MONITORING_TOKEN) return false;
  const supplied = Buffer.from(req.headers.authorization ?? '');
  const expected = Buffer.from('Bearer ' + env.MONITORING_TOKEN);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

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
  router.get('/ready', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const [dbStatus, cacheStatus] = await Promise.all([
      checkDatabaseHealth(),
      cache.checkHealth(),
    ]);

    const cacheRequiredDown = Boolean(env.REDIS_URL) && cacheStatus !== 'redis+l1';
    const ready = dbStatus !== 'down' && !cacheRequiredDown;
    if (!canReadDiagnostics(req)) {
      res.status(ready ? 200 : 503).json({ status: ready ? 'ready' : 'degraded' });
      return;
    }
    res.status(ready ? 200 : 503).json({
      status: ready ? 'ready' : 'degraded',
      mockMode: env.isMockMode,
      dependencies: {
        database: dbStatus,
        cache: cacheStatus,
      },
      mandatoryDependencies: {
        database: dbStatus !== 'down' ? 'ok' : 'down',
        cache: env.REDIS_URL ? (cacheStatus === 'redis+l1' ? 'ok' : 'down') : 'optional_in_memory',
      },
      jobs: jobHealthRegistry.getSummary(),
      timestamp: new Date().toISOString(),
    });
  });

  router.get('/jobs', (req, res) => {
    res.set('Cache-Control', 'no-store');
    const summary = jobHealthRegistry.getSummary();
    if (!canReadDiagnostics(req)) {
      res.status(summary.healthy ? 200 : 503).json({ status: summary.healthy ? 'healthy' : 'degraded' });
      return;
    }
    res.status(summary.healthy ? 200 : 503).json({
      status: summary.healthy ? 'healthy' : 'degraded',
      ...summary,
      timestamp: new Date().toISOString(),
    });
  });

  return router;
}
