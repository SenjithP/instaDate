import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { after, before, describe, it } from 'node:test';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { initCache } from '../src/config/cache.js';
import { MatchModel } from '../src/modules/matches/match.model.js';
import { MessageModel } from '../src/modules/chat/message.model.js';
import { SupportTicketModel } from '../src/modules/support/supportTicket.model.js';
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
        displayName: 'Phase 18 User',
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

describe('Phase 18 — Shared Recovery Backend Idempotency & Concurrency', () => {
  before(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
    await SupportTicketModel.syncIndexes();
    await MessageModel.syncIndexes();
    await MatchModel.syncIndexes();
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

  it('deduplicates concurrent and retried support ticket submissions via clientSubmissionId', async () => {
    const user = await registerUser(`p18-ticket-${Date.now()}@example.com`);
    const clientSubmissionId = `sub-${Date.now()}-abc123`;
    const payload = {
      category: 'ACCOUNT_ACCESS',
      contactEmail: 'recovery@example.com',
      message: 'Testing idempotent support submission across rapid retries.',
      clientSubmissionId,
    };

    const [r1, r2] = await Promise.all([
      requestJson('/api/v1/support/tickets', {
        method: 'POST',
        token: user.token,
        body: payload,
      }),
      requestJson('/api/v1/support/tickets', {
        method: 'POST',
        token: user.token,
        body: payload,
      }),
    ]);

    assert.ok([200, 201].includes(r1.status));
    assert.ok([200, 201].includes(r2.status));
    const t1 = (r1.json.data as { ticket: { id: string } }).ticket;
    const t2 = (r2.json.data as { ticket: { id: string } }).ticket;
    assert.equal(t1.id, t2.id);

    const retry = await requestJson('/api/v1/support/tickets', {
      method: 'POST',
      token: user.token,
      body: payload,
    });
    assert.equal(retry.status, 200);
    assert.equal((retry.json.data as { deduplicated: boolean }).deduplicated, true);
    assert.equal((retry.json.data as { ticket: { id: string } }).ticket.id, t1.id);

    const count = await SupportTicketModel.countDocuments({
      userId: new mongoose.Types.ObjectId(user.userId),
      clientSubmissionId,
    });
    assert.equal(count, 1);
  });

  it('deduplicates retried chat messages via clientMessageId without creating duplicates', async () => {
    const userA = await registerUser(`p18-chata-${Date.now()}@example.com`);
    const userB = await registerUser(`p18-chatb-${Date.now()}@example.com`);
    const sorted = [userA.userId, userB.userId].sort();
    const match = await MatchModel.create({
      users: [userA.userId, userB.userId],
      userPairKey: `${sorted[0]}:${sorted[1]}`,
      status: 'PENDING_DATE',
      expiresAt: new Date(Date.now() + 24 * 60 * 60_000),
    });

    const clientMessageId = `msg-${Date.now()}-xyz`;
    const first = await requestJson(`/api/v1/chats/${match.id}/messages`, {
      method: 'POST',
      token: userA.token,
      body: {
        text: 'Hello idempotency check',
        clientMessageId,
      },
    });
    assert.equal(first.status, 201);
    const firstMsg = (first.json.data as { message: { id: string } }).message;

    const retry = await requestJson(`/api/v1/chats/${match.id}/messages`, {
      method: 'POST',
      token: userA.token,
      body: {
        text: 'Hello idempotency check',
        clientMessageId,
      },
    });
    assert.ok([200, 201].includes(retry.status));
    const retryMsg = (retry.json.data as { message: { id: string } }).message;
    assert.equal(retryMsg.id, firstMsg.id);

    const storedCount = await MessageModel.countDocuments({
      matchId: match._id,
      clientMessageId,
    });
    assert.equal(storedCount, 1);
  });

  it('preserves unrelated settings fields during concurrent partial settings updates', async () => {
    const user = await registerUser(`p18-settings-${Date.now()}@example.com`);

    const [privacyRes, notifRes] = await Promise.all([
      requestJson('/api/v1/settings', {
        method: 'PATCH',
        token: user.token,
        body: {
          privacy: {
            visibility: 'hidden',
            hideAge: true,
          },
        },
      }),
      requestJson('/api/v1/settings', {
        method: 'PATCH',
        token: user.token,
        body: {
          notifications: {
            promotions: true,
            quietHours: {
              enabled: true,
              startHour: 23,
              startMinute: 0,
              endHour: 6,
              endMinute: 30,
              timezone: 'UTC',
            },
          },
        },
      }),
    ]);

    assert.equal(privacyRes.status, 200);
    assert.equal(notifRes.status, 200);

    const finalRes = await requestJson('/api/v1/settings', {
      token: user.token,
    });
    assert.equal(finalRes.status, 200);
    const settings = (
      finalRes.json.data as {
        settings: {
          privacy: { visibility: string; hideAge: boolean };
          notifications: { promotions: boolean; quietHours: { enabled: boolean; startHour: number } };
        };
      }
    ).settings;

    assert.equal(settings.privacy.visibility, 'hidden');
    assert.equal(settings.privacy.hideAge, true);
    assert.equal(settings.notifications.promotions, true);
    assert.equal(settings.notifications.quietHours.enabled, true);
    assert.equal(settings.notifications.quietHours.startHour, 23);
  });
});
