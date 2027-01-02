import type { Server } from 'node:http';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import { cache } from './config/cache.js';
import { initializeRedisDependencies } from './config/redisLifecycle.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { env } from './config/env.js';
import { httpLogger, logger, requestContext } from './config/logger.js';
import { startProximityJobs, stopProximityJobs } from './jobs/proximityJobs.js';
import {
  startGameInvitationWorker,
  stopGameInvitationWorker,
} from './modules/games/gameInvitation.worker.js';
import {
  startGameSessionWorker,
  stopGameSessionWorker,
} from './modules/games/gameSession.worker.js';
import {
  startQuestExpiryWorker,
  stopQuestExpiryWorker,
} from './modules/quests/questExpiry.worker.js';
import { errorHandler, notFoundHandler } from './middlewares/errorHandler.js';
import { safetyController } from './modules/safety/safety.controller.js';
import { sosController } from './modules/sos/sos.controller.js';
import { closeSocketServer, initSocketServer } from './realtime/socket.js';
import { createHealthRouter } from './routes/health.routes.js';
import { createApiV1Router } from './routes/index.js';
import { syncAllPhase1Indexes } from './scripts/syncIndexes.js';
import { evaluateReleaseConfig } from './scripts/verifyProductionConfig.js';
import { asyncHandler } from './utils/asyncHandler.js';
import { createRequestDeadlineMiddleware } from './utils/requestDeadline.js';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(httpLogger);
  app.use((req: Request, _res: Response, next: NextFunction) => {
    requestContext.run(String(req.id), next);
  });
  app.use(helmet());

  const allowedOrigins = env.CORS_ORIGINS.split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  app.use(
    cors({
      origin: allowedOrigins.includes('*') ? true : allowedOrigins,
      credentials: true,
      exposedHeaders: ['X-Request-ID'],
    })
  );

  app.use(
    '/api/v1/profile/verification/submit',
    express.json({ limit: '6mb' })
  );
  app.use(
    '/api/v1/profile/kyc/session',
    express.json({ limit: '6mb' })
  );
  app.use(
    express.json({
      limit: '100kb',
      verify: (req, _res, buf) => {
        (req as Request & { rawBody?: Buffer }).rawBody = buf;
      },
    })
  );
  app.use(express.urlencoded({ extended: false, limit: '100kb' }));

  // Request timeout guard with AbortSignal deadline propagation
  app.use(createRequestDeadlineMiddleware(env.REQUEST_TIMEOUT_MS));

  app.use('/health', createHealthRouter());
  app.get('/sos/live/:token', asyncHandler(sosController.renderLiveTracking));
  app.get('/safety/share/:shareId', asyncHandler(safetyController.renderSharedDateHtml));
  app.use('/api/v1', createApiV1Router());

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

let server: Server | null = null;
let shuttingDown = false;

async function shutdown(signal: string, exitCode = 0): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'Graceful shutdown initiated');

  const forceTimer = setTimeout(() => {
    logger.error('Graceful shutdown timed out; forcing exit');
    process.exit(1);
  }, 10_000);
  forceTimer.unref();

  try {
    stopProximityJobs();
    stopGameInvitationWorker();
    stopGameSessionWorker();
    stopQuestExpiryWorker();
    await closeSocketServer();
    if (server) {
      await new Promise<void>((resolve, reject) => {
        server!.close((err) => (err ? reject(err) : resolve()));
      });
      logger.info('HTTP server closed');
    }
    await Promise.all([disconnectDatabase(), cache.close()]);
    logger.info('Shutdown complete');
    process.exit(exitCode);
  } catch (err) {
    logger.error({ err }, 'Error during graceful shutdown');
    process.exit(1);
  }
}

async function bootstrap(): Promise<void> {
  if (env.isProduction) {
    const report = evaluateReleaseConfig();
    if (!report.ok) {
      const missing = report.checks.filter(c => c.mandatory && !c.configured).map(c => c.key);
      logger.error({ missing }, 'Production configuration failed');
      throw new Error('Production configuration failed');
    }
  }
  await Promise.all([initializeRedisDependencies(), connectDatabase()]);
  if (env.hasDatabase && env.autoSyncIndexesOnStartup) {
    await syncAllPhase1Indexes({ runInterestMigration: false });
  }

  const app = createApp();
  server = app.listen(env.PORT, () => {
    logger.info(
      { port: env.PORT, mockMode: env.isMockMode, hasDatabase: env.hasDatabase },
      'MeetNow backend listening'
    );
  });

  await initSocketServer(server);
  startProximityJobs();
  startGameInvitationWorker();
  startGameSessionWorker();
  startQuestExpiryWorker();

  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;
}

export async function startServer(): Promise<void> {
  process.on('SIGINT', () => void shutdown('SIGINT', 0));
  process.on('SIGTERM', () => void shutdown('SIGTERM', 0));
  process.on('unhandledRejection', (reason) => {
    logger.error({ reason }, 'Unhandled promise rejection');
    void shutdown('unhandledRejection', 1);
  });
  process.on('uncaughtException', (err) => {
    logger.fatal({ err }, 'Uncaught exception');
    void shutdown('uncaughtException', 1);
  });

  await bootstrap();
}

const isTestRunner =
  process.env.NODE_ENV === 'test' ||
  process.execArgv.some((arg) => arg.includes('--test')) ||
  process.argv.some((arg) => arg.includes('--test') || arg.endsWith('.test.ts'));

if (!isTestRunner) {
  startServer().catch((err) => {
    logger.fatal({ err }, 'Failed to start MeetNow backend');
    process.exit(1);
  });
}
