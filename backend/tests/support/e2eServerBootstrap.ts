import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { MongoMemoryServer } from 'mongodb-memory-server';

// Ensure isolated test environment BEFORE importing any app module
process.env.NODE_ENV = 'test';
process.env.AUTH_MOCK_MODE = 'true';
process.env.MOCK_OTP_CODE = '123456';
process.env.GOOGLE_PLACES_API_KEY = '';

async function main(): Promise<void> {
  const requestedApiPort = Number(process.env.E2E_API_PORT || 0);
  const requestedWebOrigin = process.env.E2E_CORS_ORIGINS || 'http://127.0.0.1:4173,http://localhost:4173';

  process.env.PORT = String(requestedApiPort > 0 ? requestedApiPort : 4174);
  process.env.CORS_ORIGINS = requestedWebOrigin;
  process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'e2e-test-access-secret-at-least-32-chars';
  process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'e2e-test-refresh-secret-at-least-32-chars';
  process.env.JWT_ACCESS_TTL = process.env.JWT_ACCESS_TTL || '15m';
  process.env.JWT_REFRESH_TTL_DAYS = process.env.JWT_REFRESH_TTL_DAYS || '30';
  process.env.REQUEST_TIMEOUT_MS = '15000';
  process.env.LOG_LEVEL = process.env.LOG_LEVEL || 'warn';

  // Explicitly disable external providers
  process.env.SMTP_HOST = '';
  process.env.SMTP_USER = '';
  process.env.SMTP_PASS = '';
  process.env.TWILIO_ACCOUNT_SID = '';
  process.env.TWILIO_AUTH_TOKEN = '';
  process.env.TWILIO_MESSAGING_SERVICE_SID = '';
  process.env.WHATSAPP_API_TOKEN = '';
  process.env.WHATSAPP_PHONE_NUMBER_ID = '';

  const explicitBinary = process.env.MONGOMS_SYSTEM_BINARY;
  const localBinary = explicitBinary && fs.existsSync(explicitBinary) ? explicitBinary : undefined;
  const mongod = await MongoMemoryServer.create({
    instance: {
      dbName: 'meetnow_e2e',
      port: 0,
    },
    ...(localBinary ? { binary: { systemBinary: localBinary } } : {}),
  });

  const mongoUri = mongod.getUri();
  process.env.MONGODB_URI = mongoUri;

  // Dynamic imports so env.ts reads the isolated test environment & MongoDB URI
  const [{ initCache, cache }, { connectDatabase, disconnectDatabase }, { createApp }, { initSocketServer, closeSocketServer }, { setPlaceValidatorForTests, setPlacesServiceForTests }, { BadRequestError }] =
    await Promise.all([
      import('../../src/config/cache.js'),
      import('../../src/config/database.js'),
      import('../../src/server.js'),
      import('../../src/realtime/socket.js'),
      import('../../src/modules/meetups/meetups.service.js'),
      import('../../src/utils/errors.js'),
    ]);

  initCache();
  await connectDatabase();

  // Isolated Places service & validator for E2E tests (no browser route stubbing required).
  setPlacesServiceForTests({
    async findPublicMidpointVenues(midLat: number, midLng: number, category = 'cafe') {
      return [
        {
          venueId: 'gp-cafe-1',
          name: 'Third Wave Coffee',
          category,
          address: 'Church Street, Bengaluru',
          lat: midLat,
          lng: midLng,
          isOpenNow: true,
          hours: 'Open now',
          accessibility: 'Wheelchair accessible',
          provider: 'google_places',
          verifiedStatus: 'OPERATIONAL',
          distanceFromMidpointMeters: 150,
        },
      ];
    },
  });

  setPlaceValidatorForTests(async (placeId: string) => {
    if (placeId.startsWith('invalid-') || placeId.startsWith('bad-')) {
      throw new BadRequestError('Venue not found or is not publicly accessible.', 'PLACE_NOT_FOUND');
    }
    const venueMap: Record<string, { name: string; address: string; category: 'cafe' | 'restaurant' | 'park' }> = {
      'gp-cafe-1': {
        name: 'Third Wave Coffee',
        address: 'Church Street, Bengaluru',
        category: 'cafe',
      },
      'gp-park-1': {
        name: 'Cubbon Park',
        address: 'Kasturba Road, Bengaluru',
        category: 'park',
      },
    };
    const venue = venueMap[placeId] ?? {
      name: `Mock Venue ${placeId}`,
      address: '123 Test St, Test City',
      category: 'cafe' as const,
    };
    return {
      placeId,
      name: venue.name,
      address: venue.address,
      category: venue.category,
      lat: 13.0827,
      lng: 80.2707,
      provider: 'google_places',
      businessStatus: 'OPERATIONAL',
      openNow: true,
      hours: 'Open now',
      accessibility: 'Wheelchair accessible',
    };
  });

  const app = createApp();
  const server: Server = await new Promise((resolve, reject) => {
    const srv = app.listen(requestedApiPort, '127.0.0.1', () => resolve(srv));
    srv.on('error', reject);
  });
  // Deliver mock mail to the isolated test worker without adding an HTTP token endpoint.
  const mailboxDir = process.env.E2E_MAILBOX_DIR;
  if (mailboxDir) {
    const { getLocalTestMailbox, clearLocalTestMailbox } =
      await import('../../src/modules/auth/providers/email.provider.js');
    const flushMailbox = () => {
      for (const { to, resetUrl } of getLocalTestMailbox()) {
        if (!resetUrl) continue;
        const name = createHash('sha256').update(to).digest('hex');
        fs.writeFileSync(path.join(mailboxDir, name), resetUrl, { mode: 0o600 });
      }
      clearLocalTestMailbox();
    };
    server.on('request', (req, res) => {
      if (req.url === '/api/v1/auth/password/forgot') res.once('finish', flushMailbox);
    });
  }

  await initSocketServer(server);

  const addr = server.address() as AddressInfo;
  const apiUrl = `http://127.0.0.1:${addr.port}`;

  // Single machine-readable ready signal for the E2E runner (no secrets)
  process.stdout.write(`E2E_READY:${JSON.stringify({ apiUrl, mongoUri, port: addr.port, localBinary: Boolean(localBinary) })}\n`);

  let stopping = false;
  const shutdown = async () => {
    if (stopping) return;
    stopping = true;
    const forceTimer = setTimeout(() => process.exit(1), 10_000);
    forceTimer.unref();
    try {
      await closeSocketServer();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await Promise.all([disconnectDatabase(), cache.close()]);
      await mongod.stop();
      process.exit(0);
    } catch {
      process.exit(1);
    }
  };

  process.on('SIGTERM', () => void shutdown());
  process.on('SIGINT', () => void shutdown());
  process.stdin.on('end', () => void shutdown());
  process.stdin.on('close', () => void shutdown());
  process.stdin.resume();
}

main().catch((err) => {
  process.stderr.write(`[E2E_BOOTSTRAP_ERROR] ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
