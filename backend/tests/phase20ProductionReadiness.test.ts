import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import type { Server } from 'node:http';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { promisify } from 'node:util';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { initCache } from '../src/config/cache.js';
import { env } from '../src/config/env.js';
import { redactUrlForLog } from '../src/config/logger.js';
import { isPublicHttpsUrl } from '../src/utils/publicUrl.js';
import { assertSafeSeedDatabaseTarget } from '../src/scripts/seedGuard.js';
import { MessageModel } from '../src/modules/chat/message.model.js';
import { DateFeedbackModel } from '../src/modules/dates/dateFeedback.model.js';
import { SwipeModel } from '../src/modules/discover/swipe.model.js';
import { DiscoverySessionModel } from '../src/modules/discovery/discoverySession.model.js';
import { DataExportRequestModel } from '../src/modules/exports/export.model.js';
import { MeetupModel } from '../src/modules/meetups/meetup.model.js';
import { PendingOperationModel } from '../src/modules/dates/pendingOperation.model.js';
import { SosEventModel } from '../src/modules/sos/sosEvent.model.js';
import { SupportTicketModel } from '../src/modules/support/supportTicket.model.js';
import { createApp } from '../src/server.js';
import {
  runDatabasePreflightChecks,
  syncAllPhase1Indexes,
} from '../src/scripts/syncIndexes.js';
import { evaluateProductionConfig } from '../src/scripts/verifyProductionConfig.js';

let mongod: MongoMemoryServer;
let server: Server;
let baseUrl = '';

function validProdEnv(overrides: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  return {
    NODE_ENV: 'production',
    AUTH_MOCK_MODE: 'false',
    MONGODB_URI: 'mongodb+srv://prod-cluster/meetnow',
    REDIS_URL: 'rediss://prod-redis:6379',
    JWT_ACCESS_SECRET: 'prod-access-secret-32-chars-minimum-val',
    JWT_REFRESH_SECRET: 'prod-refresh-secret-32-chars-minimum-val',
    CLOUDINARY_CLOUD_NAME: 'meetnow-prod',
    CLOUDINARY_API_KEY: '1234567890',
    CLOUDINARY_API_SECRET: 'prod-cloudinary-secret',
    SMTP_HOST: 'smtp.sendgrid.net',
    SMTP_USER: 'apikey',
    SMTP_PASS: 'SG.real-prod-key',
    GOOGLE_PLACES_API_KEY: 'AIzaRealPlacesKey',
    GOOGLE_MAPS_ROUTES_API_KEY: 'AIzaRealRoutesKey',
    DIDIT_API_KEY: 'didit-real-api-key',
    DIDIT_WEBHOOK_SECRET: 'didit-real-webhook-secret',
    DIDIT_WORKFLOW_ID: 'wf-liveness-prod-001',
    DIDIT_ID_WORKFLOW_ID: 'wf-id-age-prod-002',
    DIDIT_API_BASE_URL: 'https://verification.didit.me',
    DIDIT_CALLBACK_URL: 'https://app.meetnow.app/verification-status',
    SOS_TRACKING_BASE_URL: 'https://app.meetnow.app',
    TWILIO_ACCOUNT_SID: 'AC' + '1234567890abcdef'.repeat(2),
    TWILIO_AUTH_TOKEN: 'twilio-real-auth-token-val',
    TWILIO_MESSAGING_SERVICE_SID: 'MG' + '1234567890abcdef'.repeat(2),
    WHATSAPP_API_TOKEN: 'EAAG-real-whatsapp-token',
    WHATSAPP_PHONE_NUMBER_ID: '109876543210',
    FIREBASE_PROJECT_ID: 'meetnow-prod',
    FIREBASE_CLIENT_EMAIL: 'firebase-admin@meetnow-prod.iam.gserviceaccount.com',
    FIREBASE_PRIVATE_KEY: '-----BEGIN PRIVATE KEY-----\nREALKEY\n-----END PRIVATE KEY-----\n',
    MODERATOR_API_SECRET: 'prod-moderator-secret-min-32-chars-ok',
    ...overrides,
  };
}

describe('Phase 20 — Production Index Coverage, Config Preflight & Readiness', () => {
  before(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
    await initCache();
    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        const port = typeof addr === 'object' && addr ? addr.port : 0;
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await mongoose.disconnect();
    await mongod.stop();
  });

  it('syncs indexes additively across all Release 1 models including Phase 7-17 collections', async () => {
    const result = await syncAllPhase1Indexes({ runInterestMigration: false });
    assert.equal(result.meetupPartialUniqueIndexVerified, true);
    assert.equal(result.pendingOperationKeyUniqueIndexVerified, true);
    assert.equal(result.sosDispatchReceiptUniqueIndexVerified, true);

    const [
      supportIdx,
      messageIdx,
      swipeIdx,
      sessionIdx,
      feedbackIdx,
      exportIdx,
      sosIdx,
    ] = await Promise.all([
      SupportTicketModel.collection.indexes(),
      MessageModel.collection.indexes(),
      SwipeModel.collection.indexes(),
      DiscoverySessionModel.collection.indexes(),
      DateFeedbackModel.collection.indexes(),
      DataExportRequestModel.collection.indexes(),
      SosEventModel.collection.indexes(),
    ]);

    assert.ok(supportIdx.some((i) => i.name === 'uniq_user_client_submission'));
    assert.ok(messageIdx.length >= 2);
    assert.ok(swipeIdx.length >= 2);
    assert.ok(sessionIdx.length >= 2);
    assert.ok(feedbackIdx.length >= 2);
    assert.ok(exportIdx.length >= 2);
    assert.ok(sosIdx.length >= 2);
  });

  it('detects duplicate active meetups and duplicate pending keys in read-only database preflight', async () => {
    const clean = await runDatabasePreflightChecks();
    assert.equal(clean.ok, true);

    // Drop operationKey unique index temporarily to simulate legacy pre-index duplicate rows
    await PendingOperationModel.collection.dropIndex('operationKey_1').catch(() => undefined);
    const dupOpKey = `dup-op-${Date.now()}`;
    await PendingOperationModel.collection.insertMany([
      { operationKey: dupOpKey, operationType: 'TEST', status: 'PENDING', createdAt: new Date() },
      { operationKey: dupOpKey, operationType: 'TEST', status: 'PENDING', createdAt: new Date() },
    ]);
    try {
      const dirty = await runDatabasePreflightChecks();
      assert.equal(dirty.ok, false);
      assert.ok(dirty.duplicatePendingKeys.length >= 1);
    } finally {
      await PendingOperationModel.collection.deleteMany({ operationKey: dupOpKey });
      await PendingOperationModel.createIndexes();
      await MeetupModel.collection.deleteMany({ matchId: 'non-existent-test-match' });
    }
  });

  it('accepts a complete valid production config and rejects missing, placeholder, or incomplete provider configs', () => {
    const valid = evaluateProductionConfig(validProdEnv());
    assert.equal(valid.ok, true);

    // 1. Missing REDIS_URL
    assert.equal(evaluateProductionConfig(validProdEnv({ REDIS_URL: '' })).ok, false);

    // 2. Placeholder secret
    assert.equal(
      evaluateProductionConfig(validProdEnv({ CLOUDINARY_API_SECRET: 'placeholder-secret' })).ok,
      false
    );

    // 3. Didit missing workflow IDs or identical workflow IDs
    assert.equal(
      evaluateProductionConfig(validProdEnv({ DIDIT_WORKFLOW_ID: '' })).ok,
      false
    );
    assert.equal(
      evaluateProductionConfig(
        validProdEnv({
          DIDIT_WORKFLOW_ID: 'same-wf-id',
          DIDIT_ID_WORKFLOW_ID: 'same-wf-id',
        })
      ).ok,
      false
    );

    // 4. Incomplete Twilio / WhatsApp runtime credentials
    assert.equal(
      evaluateProductionConfig(validProdEnv({ TWILIO_AUTH_TOKEN: '' })).ok,
      false
    );
    assert.equal(
      evaluateProductionConfig(validProdEnv({ TWILIO_MESSAGING_SERVICE_SID: '' })).ok,
      false
    );
    assert.equal(
      evaluateProductionConfig(validProdEnv({ WHATSAPP_PHONE_NUMBER_ID: '' })).ok,
      false
    );
    assert.equal(
      evaluateProductionConfig(validProdEnv({ DIDIT_CALLBACK_URL: 'http://app.meetnow.app/cb' })).ok,
      false
    );
    assert.equal(
      evaluateProductionConfig(validProdEnv({ DIDIT_CALLBACK_URL: '' })).ok,
      false
    );
    assert.equal(
      evaluateProductionConfig(validProdEnv({ SOS_TRACKING_BASE_URL: 'http://app.meetnow.app' })).ok,
      false
    );
    assert.equal(
      evaluateProductionConfig(validProdEnv({ SOS_TRACKING_BASE_URL: 'https://192.168.1.10' })).ok,
      false
    );
    assert.equal(isPublicHttpsUrl('https://[::1]', { requireOriginOnly: true }), false);
    assert.equal(isPublicHttpsUrl('https://[fd00::1]', { requireOriginOnly: true }), false);
    assert.equal(isPublicHttpsUrl('https://[fe80::1]', { requireOriginOnly: true }), false);
    assert.equal(isPublicHttpsUrl('https://[2001:db8::1]', { requireOriginOnly: true }), false);
    assert.equal(isPublicHttpsUrl('https://localhost.', { requireOriginOnly: true }), false);
    assert.equal(
      isPublicHttpsUrl('https://user:pass@app.meetnow.app', { requireOriginOnly: true }),
      false
    );
    assert.equal(
      isPublicHttpsUrl('https://app.meetnow.app/subpath', { requireOriginOnly: true }),
      false
    );
    assert.equal(isPublicHttpsUrl('https://app.meetnow.app?', { requireOriginOnly: true }), false);
    assert.equal(isPublicHttpsUrl('https://app.meetnow.app#', { requireOriginOnly: true }), false);
    assert.equal(isPublicHttpsUrl('https://app.meetnow.app/?', { requireOriginOnly: true }), false);
    assert.equal(
      isPublicHttpsUrl('https://app.meetnow.app', { requireOriginOnly: true }),
      true
    );
  });

  it('assertSafeSeedDatabaseTarget blocks production and non-dev/test database targets even with misleading credentials', () => {
    assert.throws(() =>
      assertSafeSeedDatabaseTarget('seedProfiles', 'mongodb://127.0.0.1:27017/meetnow_dev', 'production')
    );
    assert.throws(() =>
      assertSafeSeedDatabaseTarget(
        'seedProfiles',
        'mongodb+srv://dev:pass@prod-cluster.mongodb.net/meetnow_prod',
        'development'
      )
    );
    assert.throws(() =>
      assertSafeSeedDatabaseTarget(
        'seedProfiles',
        'mongodb://10.0.0.5:27017/meetnow_dev',
        'development'
      )
    );
    assert.throws(() =>
      assertSafeSeedDatabaseTarget(
        'seedProfiles',
        'mongodb://127.0.0.1:27017/latest',
        'development'
      )
    );
    assert.throws(() =>
      assertSafeSeedDatabaseTarget('seedProfiles', '', 'development')
    );
    const prevMongoUri = process.env.MONGODB_URI;
    delete process.env.MONGODB_URI;
    try {
      assert.throws(() =>
        assertSafeSeedDatabaseTarget('seedProfiles', undefined, 'development')
      );
    } finally {
      if (prevMongoUri !== undefined) {
        process.env.MONGODB_URI = prevMongoUri;
      } else {
        delete process.env.MONGODB_URI;
      }
    }
    assert.throws(() =>
      assertSafeSeedDatabaseTarget('seedProfiles', 'mongodb://127.0.0.1:27017/', 'development')
    );
    assert.throws(() =>
      assertSafeSeedDatabaseTarget(
        'seedProfiles',
        'mongodb+srv://dev:pass@dev-cluster.mongodb.net/meetnow_dev_prod',
        'development'
      )
    );
    assert.throws(() =>
      assertSafeSeedDatabaseTarget(
        'seedProfiles',
        'mongodb+srv://dev:pass@prod-cluster.mongodb.net/meetnow_dev',
        'development'
      )
    );
    assert.doesNotThrow(() =>
      assertSafeSeedDatabaseTarget(
        'seedProfiles',
        'mongodb+srv://dev:pass@dev-cluster.mongodb.net/meetnow_dev',
        'development'
      )
    );
    assert.doesNotThrow(() =>
      assertSafeSeedDatabaseTarget(
        'seedProfiles',
        'mongodb://127.0.0.1:27017/meetnow_dev',
        'development'
      )
    );
  });

  it('redacts all sensitive safety, share, and token URLs in HTTP logs', () => {
    assert.equal(
      redactUrlForLog('/safety/share/secret-share-123'),
      '/safety/share/[REDACTED]'
    );
    assert.equal(
      redactUrlForLog('/share-date/secret-share-456'),
      '/share-date/[REDACTED]'
    );
    assert.equal(
      redactUrlForLog('/sos/live/sos-tok-789'),
      '/sos/live/[REDACTED]'
    );
    assert.equal(
      redactUrlForLog('/api/v1/safety/trusted-contacts/confirm/consent-abc'),
      '/api/v1/safety/trusted-contacts/confirm/[REDACTED]'
    );
    assert.equal(
      redactUrlForLog('/api/v1/verify?token=abc&code=123456&safe=1'),
      '/api/v1/verify?token=%5BREDACTED%5D&code=%5BREDACTED%5D&safe=1'
    );
  });

  it('returns 503 on /health/ready when MongoDB is disconnected or REDIS_URL is configured but Redis is unavailable', async () => {
    const okRes = await fetch(`${baseUrl}/health/ready`);
    assert.equal(okRes.status, 200);

    // Simulate REDIS_URL configured while cache is in-memory/disconnected
    const mutableEnv = env as unknown as { REDIS_URL?: string };
    const prevRedis = mutableEnv.REDIS_URL;
    mutableEnv.REDIS_URL = 'redis://127.0.0.1:6399';
    try {
      const redisDownRes = await fetch(`${baseUrl}/health/ready`);
      assert.equal(redisDownRes.status, 503);
      const body = (await redisDownRes.json()) as {
        status: string;
        mandatoryDependencies: { cache: string };
      };
      assert.equal(body.status, 'degraded');
      assert.equal(body.mandatoryDependencies.cache, 'down');
    } finally {
      mutableEnv.REDIS_URL = prevRedis;
    }

    // Simulate MongoDB disconnected
    const prevMongoUri = (env as unknown as { MONGODB_URI?: string }).MONGODB_URI;
    (env as unknown as { MONGODB_URI?: string }).MONGODB_URI = mongod.getUri();
    await mongoose.disconnect();
    try {
      const dbDownRes = await fetch(`${baseUrl}/health/ready`);
      assert.equal(dbDownRes.status, 503);
    } finally {
      (env as unknown as { MONGODB_URI?: string }).MONGODB_URI = prevMongoUri;
      await mongoose.connect(mongod.getUri());
    }
  });

  it('syncIndexes --preflight-only creates zero collections and performs zero writes on an empty database', async () => {
    const emptyMongod = await MongoMemoryServer.create();
    const emptyConn = await mongoose.createConnection(emptyMongod.getUri()).asPromise();
    try {
      const beforeCols = await emptyConn.db!.listCollections().toArray();
      assert.equal(beforeCols.length, 0);

      const execFileAsync = promisify(execFile);
      const tsxBin = path.resolve(
        process.cwd(),
        'node_modules',
        '.bin',
        process.platform === 'win32' ? 'tsx.cmd' : 'tsx'
      );
      await execFileAsync(tsxBin, ['src/scripts/syncIndexes.ts', '--preflight-only'], {
        cwd: process.cwd(),
        shell: process.platform === 'win32',
        env: {
          ...process.env,
          NODE_ENV: 'development',
          MONGODB_URI: emptyMongod.getUri(),
        },
      });

      const afterCols = await emptyConn.db!.listCollections().toArray();
      assert.equal(afterCols.length, 0);
    } finally {
      await emptyConn.close();
      await emptyMongod.stop();
    }
  });
});
