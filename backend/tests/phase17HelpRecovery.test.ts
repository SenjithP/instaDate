import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { after, before, describe, it } from 'node:test';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { initCache } from '../src/config/cache.js';
import { env } from '../src/config/env.js';
import { compareSemver, getAppVersionPolicy } from '../src/modules/appVersion/appVersion.service.js';
import {
  clearLocalTestMailbox,
  getLocalTestMailbox,
} from '../src/modules/auth/providers/email.provider.js';
import { SupportTicketModel } from '../src/modules/support/supportTicket.model.js';
import { supportRepository } from '../src/modules/support/support.repository.js';
import { UserModel } from '../src/modules/users/user.model.js';
import { createApp } from '../src/server.js';

let mongod: MongoMemoryServer;
let server: Server;
let baseUrl = '';

async function requestJson(
  path: string,
  options: {
    method?: string;
    token?: string;
    headers?: Record<string, string>;
    body?: unknown;
  } = {}
) {
  const res = await fetch(`${baseUrl}${path}`, {
    method: options.method ?? 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      ...(options.headers ?? {}),
    },
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = JSON.parse(text) as Record<string, unknown>;
  } catch {
    json = { raw: text };
  }
  return { status: res.status, json };
}

async function registerUser(email: string, password = 'ValidPassword!123') {
  const reg = await requestJson('/api/v1/auth/email/register', {
    method: 'POST',
    body: { email, password },
  });
  assert.equal(reg.status, 201);
  const data = reg.json.data as {
    user: { id: string };
    tokens: { accessToken: string };
  };
  await UserModel.updateOne(
    { _id: new mongoose.Types.ObjectId(data.user.id) },
    {
      $set: {
        displayName: 'Phase 17 User',
        dateOfBirth: new Date('1996-05-15'),
        age: 30,
        gender: 'Women',
        interestedIn: 'Men',
        isActive: true,
        isProfileComplete: true,
        isPhotoVerified: true,
        isAgeVerified: true,
        isOnboardingComplete: true,
        onboardingStep: 'ONBOARDING_COMPLETED',
        communityRulesAcceptedAt: new Date(),
        permissionsComplete: true,
      },
    }
  );
  return {
    userId: data.user.id,
    token: data.tokens.accessToken,
  };
}

describe('Phase 17 — Help, Support Tickets, Health & Minimum Version', () => {
  before(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
    await SupportTicketModel.syncIndexes();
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

  it('compares semver versions and enforces minimum version policy per platform', async () => {
    assert.equal(compareSemver('1.0.0', '1.0.0'), 0);
    assert.equal(compareSemver('1.0.0', '1.1.0'), -1);
    assert.equal(compareSemver('2.0.0', '1.9.9'), 1);

    const prevMinIos = process.env.MIN_SUPPORTED_VERSION_IOS;
    const prevMinAndroid = process.env.MIN_SUPPORTED_VERSION_ANDROID;
    const prevIosUrl = process.env.STORE_URL_IOS;
    try {
      process.env.MIN_SUPPORTED_VERSION_IOS = '1.2.0';
      process.env.MIN_SUPPORTED_VERSION_ANDROID = '1.3.0';
      process.env.STORE_URL_IOS = 'https://apps.apple.com/app/meetnow-test';

      const equalPolicy = getAppVersionPolicy('ios', '1.2.0');
      assert.equal(equalPolicy.updateRequired, false);
      assert.equal(equalPolicy.minSupportedVersion, '1.2.0');
      assert.equal(equalPolicy.storeUrl, 'https://apps.apple.com/app/meetnow-test');

      const outdatedIos = await requestJson('/api/v1/app-version?platform=ios&version=1.0.0');
      assert.equal(outdatedIos.status, 200);
      const outdatedData = outdatedIos.json.data as {
        updateRequired: boolean;
        minSupportedVersion: string;
        storeUrl: string;
      };
      assert.equal(outdatedData.updateRequired, true);
      assert.equal(outdatedData.minSupportedVersion, '1.2.0');
      assert.equal(outdatedData.storeUrl, 'https://apps.apple.com/app/meetnow-test');

      const okAndroid = await requestJson('/api/v1/app-version?platform=android&version=1.3.0');
      assert.equal(okAndroid.status, 200);
      assert.equal((okAndroid.json.data as { updateRequired: boolean }).updateRequired, false);

      const webRes = await requestJson('/api/v1/app-version?platform=web&version=1.0.0');
      assert.equal(webRes.status, 200);
      assert.equal((webRes.json.data as { platform: string }).platform, 'web');
    } finally {
      process.env.MIN_SUPPORTED_VERSION_IOS = prevMinIos;
      process.env.MIN_SUPPORTED_VERSION_ANDROID = prevMinAndroid;
      process.env.STORE_URL_IOS = prevIosUrl;
    }
  });

  it('creates support tickets idempotently with clientSubmissionId and scopes ticket reads to owner', async () => {
    const userA = await registerUser(`p17-a-${Date.now()}@example.com`);
    const userB = await registerUser(`p17-b-${Date.now()}@example.com`);
    const clientSubmissionId = `sub-${Date.now()}-001`;

    const first = await requestJson('/api/v1/support/tickets', {
      method: 'POST',
      token: userA.token,
      body: {
        category: 'ACCOUNT_ACCESS',
        contactEmail: 'usera@example.com',
        message: 'Radar stays empty after switching back from Wi-Fi to mobile data.',
        clientSubmissionId,
      },
    });
    assert.equal(first.status, 201);
    const firstData = first.json.data as {
      deduplicated: boolean;
      ticket: { id: string; status: string; category: string };
    };
    assert.equal(firstData.ticket.status, 'OPEN');
    assert.equal(firstData.ticket.category, 'ACCOUNT_ACCESS');
    assert.equal(firstData.deduplicated, false);

    // Retry with identical clientSubmissionId returns existing ticket without creating duplicate
    const retry = await requestJson('/api/v1/support/tickets', {
      method: 'POST',
      token: userA.token,
      body: {
        category: 'ACCOUNT_ACCESS',
        contactEmail: 'usera@example.com',
        message: 'Radar stays empty after switching back from Wi-Fi to mobile data.',
        clientSubmissionId,
      },
    });
    assert.equal(retry.status, 200);
    const retryData = retry.json.data as { deduplicated: boolean; ticket: { id: string } };
    assert.equal(retryData.ticket.id, firstData.ticket.id);
    assert.equal(retryData.deduplicated, true);

    const listA = await requestJson('/api/v1/support/tickets', { token: userA.token });
    assert.equal(listA.status, 200);
    const ticketsA = (listA.json.data as { tickets: Array<{ id: string; message: string }> }).tickets;
    assert.equal(ticketsA.length, 1);
    assert.equal(ticketsA[0].id, firstData.ticket.id);

    const detailA = await requestJson(`/api/v1/support/tickets/${firstData.ticket.id}`, {
      token: userA.token,
    });
    assert.equal(detailA.status, 200);
    assert.equal((detailA.json.data as { ticket: { id: string } }).ticket.id, firstData.ticket.id);

    // User B cannot view User A's ticket
    const detailB = await requestJson(`/api/v1/support/tickets/${firstData.ticket.id}`, {
      token: userB.token,
    });
    assert.equal(detailB.status, 404);
  });

  it('enforces authorized support ticket status transitions and dispatches email notifications', async () => {
    const user = await registerUser(`p17-lifecycle-${Date.now()}@example.com`);
    const created = await requestJson('/api/v1/support/tickets', {
      method: 'POST',
      token: user.token,
      body: {
        category: 'AGE_RESTRICTION',
        contactEmail: 'lifecycle@example.com',
        message: 'Please review my date of birth correction request.',
      },
    });
    assert.equal(created.status, 201);
    const ticketId = (created.json.data as { ticket: { id: string } }).ticket.id;

    const prevSecret = process.env.MODERATOR_API_SECRET;
    process.env.MODERATOR_API_SECRET = 'test-support-moderator-secret-123';
    clearLocalTestMailbox();

    try {
      const unauthorized = await requestJson(`/api/v1/support/tickets/${ticketId}/status`, {
        method: 'PATCH',
        headers: { 'x-moderator-secret': 'wrong-secret' },
        body: { status: 'IN_PROGRESS' },
      });
      assert.equal(unauthorized.status, 403);

      const inProgress = await requestJson(`/api/v1/support/tickets/${ticketId}/status`, {
        method: 'PATCH',
        headers: { 'x-moderator-secret': 'test-support-moderator-secret-123' },
        body: {
          status: 'IN_PROGRESS',
          resolutionNote: 'Verification specialist assigned.',
        },
      });
      assert.equal(inProgress.status, 200);
      const inProgData = inProgress.json.data as {
        emailNotified: boolean;
        ticket: { status: string; resolutionNote?: string };
      };
      assert.equal(inProgData.ticket.status, 'IN_PROGRESS');
      assert.equal(inProgData.ticket.resolutionNote, 'Verification specialist assigned.');
      assert.equal(inProgData.emailNotified, true);

      const resolved = await requestJson(`/api/v1/support/tickets/${ticketId}/status`, {
        method: 'PATCH',
        headers: { 'x-moderator-secret': 'test-support-moderator-secret-123' },
        body: {
          status: 'RESOLVED',
          resolutionNote: 'Date of birth verified.',
        },
      });
      assert.equal(resolved.status, 200);
      assert.equal((resolved.json.data as { ticket: { status: string } }).ticket.status, 'RESOLVED');

      // Cannot transition backward from RESOLVED
      const invalid = await requestJson(`/api/v1/support/tickets/${ticketId}/status`, {
        method: 'PATCH',
        headers: { 'x-moderator-secret': 'test-support-moderator-secret-123' },
        body: { status: 'IN_PROGRESS' },
      });
      assert.equal(invalid.status, 400);

      const mailbox = getLocalTestMailbox();
      assert.equal(mailbox.length, 2);
      assert.equal(mailbox[0].to, 'lifecycle@example.com');
      assert.ok(mailbox[1].subject.includes('RESOLVED'));

      // Concurrent status updates on an OPEN ticket: only one RESOLVED transition succeeds, no duplicate email
      clearLocalTestMailbox();
      const raceTicketRes = await requestJson('/api/v1/support/tickets', {
        method: 'POST',
        token: user.token,
        body: {
          category: 'SAFETY',
          contactEmail: 'race@example.com',
          message: 'Testing concurrent atomic status transitions.',
        },
      });
      assert.equal(raceTicketRes.status, 201);
      const raceTicketId = (raceTicketRes.json.data as { ticket: { id: string } }).ticket.id;

      const [resA, resB] = await Promise.all([
        requestJson(`/api/v1/support/tickets/${raceTicketId}/status`, {
          method: 'PATCH',
          headers: { 'x-moderator-secret': 'test-support-moderator-secret-123' },
          body: { status: 'RESOLVED' },
        }),
        requestJson(`/api/v1/support/tickets/${raceTicketId}/status`, {
          method: 'PATCH',
          headers: { 'x-moderator-secret': 'test-support-moderator-secret-123' },
          body: { status: 'IN_PROGRESS' },
        }),
      ]);
      const statuses = [resA.status, resB.status].sort((a, b) => a - b);
      assert.deepEqual(statuses, [200, 400]);
      assert.equal(getLocalTestMailbox().length, 1);
    } finally {
      process.env.MODERATOR_API_SECRET = prevSecret;
      clearLocalTestMailbox();
    }
  });

  it('reports 503 on readiness probe and support storage unavailability when database is disconnected', async () => {
    const user = await registerUser(`p17-health-${Date.now()}@example.com`);
    const prevMongoUri = env.MONGODB_URI;
    env.MONGODB_URI = mongod.getUri();

    await mongoose.disconnect();
    try {
      const readyDown = await requestJson('/health/ready');
      assert.equal(readyDown.status, 503);
      assert.equal(readyDown.json.status, 'degraded');

      await assert.rejects(
        () =>
          supportRepository.createTicket({
            userId: user.userId,
            category: 'OTHER',
            contactEmail: 'outage@example.com',
            message: 'Testing storage unavailable response during outage.',
          }),
        (err: unknown) =>
          Boolean(err && typeof err === 'object' && (err as { statusCode?: number }).statusCode === 503)
      );
    } finally {
      env.MONGODB_URI = prevMongoUri;
      await mongoose.connect(mongod.getUri());
    }
  });
});
