import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import type { Server } from 'node:http';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { cache } from '../src/config/cache.js';
import { supportRepository } from '../src/modules/support/support.repository.js';
import { SupportTicketModel } from '../src/modules/support/supportTicket.model.js';
import { createApp } from '../src/server.js';

let server: Server;
let baseUrl: string;

async function requestJson(
  path: string,
  options: {
    method?: string;
    token?: string;
    body?: unknown;
  } = {}
): Promise<{ status: number; json: Record<string, unknown> }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  const res = await fetch(`${baseUrl}${path}`, {
    method: options.method ?? 'GET',
    headers,
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });

  const json = (await res.json()) as Record<string, unknown>;
  return { status: res.status, json };
}

describe('Profile Onboarding & Auth Regression Suite', () => {
  let mongod: MongoMemoryServer;
  const testEmail = `alex.${Date.now()}@example.com`;
  let accessToken = '';
  let refreshToken = '';
  let userId = '';

  before(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await cache.close();
    if (server) {
      server.closeAllConnections?.();
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
    }
    await mongoose.disconnect();
    await mongod?.stop();
  });

  it('registers a new user with isProfileComplete = false and authenticates', async () => {
    const { status, json } = await requestJson('/api/v1/auth/email/register', {
      method: 'POST',
      body: {
        email: testEmail,
        password: 'StrongPassword123!',
      },
    });

    assert.equal(status, 201);
    assert.equal(json.success, true);

    const data = json.data as {
      user: { id: string; isProfileComplete: boolean; passwordHash?: string };
      tokens: { accessToken: string; refreshToken: string };
    };
    assert.equal(data.user.isProfileComplete, false);
    assert.equal(data.user.passwordHash, undefined);
    assert.ok(data.tokens.accessToken);
    assert.ok(data.tokens.refreshToken);

    accessToken = data.tokens.accessToken;
    refreshToken = data.tokens.refreshToken;
    userId = data.user.id;
  });

  it('rejects unauthorized requests to /api/v1/profile/onboarding', async () => {
    const noAuth = await requestJson('/api/v1/profile/onboarding', {
      method: 'PATCH',
      body: {
        name: 'Alex Rivera',
        dateOfBirth: '1999-05-15',
        gender: 'Man',
        showGenderOnProfile: true,
        interestedIn: 'Women',
      },
    });
    assert.equal(noAuth.status, 401);

    const badAuth = await requestJson('/api/v1/profile/onboarding', {
      method: 'PATCH',
      token: 'invalid.jwt.token',
      body: {
        name: 'Alex Rivera',
        dateOfBirth: '1999-05-15',
        gender: 'Man',
        showGenderOnProfile: true,
        interestedIn: 'Women',
      },
    });
    assert.equal(badAuth.status, 401);
  });

  it('rejects invalid payloads (future date, bad name, bad enum, missing fields)', async () => {
    const futureDob = new Date();
    futureDob.setUTCFullYear(futureDob.getUTCFullYear() + 1);

    const invalidCases = [
      {
        name: 'Alex Rivera',
        dateOfBirth: futureDob.toISOString().split('T')[0],
        gender: 'Man',
        interestedIn: 'Women',
      },
      {
        name: 'Alex Rivera',
        dateOfBirth: '2000-02-30',
        gender: 'Man',
        showGenderOnProfile: true,
        interestedIn: 'Women',
      },
      {
        name: 'Alex123!',
        dateOfBirth: '1999-05-15',
        gender: 'Man',
        showGenderOnProfile: true,
        interestedIn: 'Women',
      },
      {
        name: '   ',
        dateOfBirth: '1999-05-15',
        gender: 'Man',
        showGenderOnProfile: true,
        interestedIn: 'Women',
      },
      {
        name: 'A',
        dateOfBirth: '1999-05-15',
        gender: 'Man',
        showGenderOnProfile: true,
        interestedIn: 'Women',
      },
      {
        name: 'Alex Rivera',
        dateOfBirth: '1999-05-15',
        gender: 'InvalidGender',
        showGenderOnProfile: true,
        interestedIn: 'Women',
      },
      {
        name: 'Alex Rivera',
        dateOfBirth: '1999-05-15',
        gender: 'Man',
        showGenderOnProfile: 'Yes',
        interestedIn: 'Women',
      },
      {
        name: 'Alex Rivera',
      },
    ];

    for (const payload of invalidCases) {
      const { status, json } = await requestJson('/api/v1/profile/onboarding', {
        method: 'PATCH',
        token: accessToken,
        body: payload,
      });
      assert.equal(status, 400, `Expected 400 for payload: ${JSON.stringify(payload)}`);
      assert.equal(json.success, false);
    }
  });

  it('completes onboarding, updates cache, and ignores injected id fields', async () => {
    // Prime cache first via /auth/me
    const beforeMe = await requestJson('/api/v1/auth/me', { token: accessToken });
    assert.equal(beforeMe.status, 200);
    assert.equal(
      (beforeMe.json.data as { user: { isProfileComplete: boolean } }).user
        .isProfileComplete,
      false
    );

    const { status, json } = await requestJson('/api/v1/profile/onboarding', {
      method: 'PATCH',
      token: accessToken,
      body: {
        id: 'forged-user-id',
        userId: 'forged-user-id',
        name: "  Alex O'Connor-Smith  ",
        dateOfBirth: '1999-05-15',
        gender: 'Man',
        showGenderOnProfile: true,
        interestedIn: 'Women',
      },
    });

    assert.equal(status, 200);
    assert.equal(json.success, true);

    const user = (json.data as { user: Record<string, unknown> }).user;
    assert.equal(user.id, userId);
    assert.equal(user.displayName, "Alex O'Connor-Smith");
    assert.equal(user.gender, 'Man');
    assert.equal(user.showGenderOnProfile, true);
    assert.equal(user.interestedIn, 'Women');
    assert.equal(user.isProfileComplete, true);
    assert.ok(user.profileCompletedAt);
    assert.equal(user.passwordHash, undefined);

    // Verify cache reflects updated onboarding state immediately
    const afterMe = await requestJson('/api/v1/auth/me', { token: accessToken });
    assert.equal(afterMe.status, 200);
    assert.equal(
      (afterMe.json.data as { user: { isProfileComplete: boolean } }).user
        .isProfileComplete,
      true
    );

    const profileGet = await requestJson('/api/v1/profile', { token: accessToken });
    assert.equal(profileGet.status, 200);
    assert.equal(
      (profileGet.json.data as { user: { displayName: string } }).user.displayName,
      "Alex O'Connor-Smith"
    );
  });

  it('preserves existing login and refresh token flows without regression', async () => {
    const loginRes = await requestJson('/api/v1/auth/email/login', {
      method: 'POST',
      body: {
        email: testEmail,
        password: 'StrongPassword123!',
      },
    });
    assert.equal(loginRes.status, 200);
    const loginUser = (loginRes.json.data as { user: { isProfileComplete: boolean } }).user;
    assert.equal(loginUser.isProfileComplete, true);

    const refreshRes = await requestJson('/api/v1/auth/refresh', {
      method: 'POST',
      body: { refreshToken },
    });
    assert.equal(refreshRes.status, 200);
    assert.equal(refreshRes.json.success, true);
  });

  it('allows users turning 18 today and users over 100 without showGenderOnProfile', async () => {
    const turning18Email = `turn18.${Date.now()}@example.com`;
    const reg18 = await requestJson('/api/v1/auth/email/register', {
      method: 'POST',
      body: { email: turning18Email, password: 'StrongPassword123!' },
    });
    assert.equal(reg18.status, 201);
    const token18 = (reg18.json.data as { tokens: { accessToken: string } }).tokens.accessToken;

    const now = new Date();
    const dob18Today = new Date(
      Date.UTC(now.getUTCFullYear() - 18, now.getUTCMonth(), now.getUTCDate())
    )
      .toISOString()
      .split('T')[0];

    const res18 = await requestJson('/api/v1/profile/onboarding', {
      method: 'PATCH',
      token: token18,
      body: {
        name: 'Maya Lin',
        dateOfBirth: dob18Today,
        gender: 'Women',
        interestedIn: 'Everyone',
      },
    });
    assert.equal(res18.status, 200);
    const user18 = (res18.json.data as { user: { isUnderageBlocked: boolean; isAgeVerified: boolean } }).user;
    assert.equal(user18.isUnderageBlocked, false);
    // DOB submission must NEVER grant independent age assurance (Phase 4)
    assert.equal(Boolean(user18.isAgeVerified), false);

    const over100Email = `over100.${Date.now()}@example.com`;
    const reg105 = await requestJson('/api/v1/auth/email/register', {
      method: 'POST',
      body: { email: over100Email, password: 'StrongPassword123!' },
    });
    assert.equal(reg105.status, 201);
    const token105 = (reg105.json.data as { tokens: { accessToken: string } }).tokens.accessToken;

    const dob105 = new Date(
      Date.UTC(now.getUTCFullYear() - 105, now.getUTCMonth(), now.getUTCDate())
    )
      .toISOString()
      .split('T')[0];

    const res105 = await requestJson('/api/v1/profile/onboarding', {
      method: 'PATCH',
      token: token105,
      body: {
        name: 'Elder Tester',
        dateOfBirth: dob105,
        gender: 'Others',
        interestedIn: 'Everyone',
      },
    });
    assert.equal(res105.status, 200);
    const user105 = (res105.json.data as { user: { isUnderageBlocked: boolean } }).user;
    assert.equal(user105.isUnderageBlocked, false);
  });

  it('persistently blocks underage users across onboarding, community rules, nearby API, and re-login', async () => {
    const underageEmail = `underage.${Date.now()}@example.com`;
    const reg = await requestJson('/api/v1/auth/email/register', {
      method: 'POST',
      body: { email: underageEmail, password: 'StrongPassword123!' },
    });
    assert.equal(reg.status, 201);
    const token = (reg.json.data as { tokens: { accessToken: string } }).tokens.accessToken;

    const now = new Date();
    const underageDob = new Date(
      Date.UTC(now.getUTCFullYear() - 18, now.getUTCMonth(), now.getUTCDate() + 1)
    )
      .toISOString()
      .split('T')[0];

    const submitUnderage = await requestJson('/api/v1/profile/onboarding', {
      method: 'PATCH',
      token,
      body: {
        name: 'Young User',
        dateOfBirth: underageDob,
        gender: 'Women',
        interestedIn: 'Everyone',
      },
    });
    assert.equal(submitUnderage.status, 403);
    assert.equal((submitUnderage.json.error as { code: string }).code, 'UNDERAGE_BLOCKED');

    const meBlocked = await requestJson('/api/v1/auth/me', { token });
    assert.equal(meBlocked.status, 200);
    const blockedUser = (meBlocked.json.data as {
      user: { isUnderageBlocked: boolean; isAgeVerified: boolean; onboardingStep: string };
    }).user;
    assert.equal(blockedUser.isUnderageBlocked, true);
    assert.equal(blockedUser.isAgeVerified, false);
    assert.equal(blockedUser.onboardingStep, 'NONE');

    // Cannot resubmit a different DOB once blocked
    const resubmit = await requestJson('/api/v1/profile/onboarding', {
      method: 'PATCH',
      token,
      body: {
        name: 'Young User',
        dateOfBirth: '1995-01-01',
        gender: 'Women',
        interestedIn: 'Everyone',
      },
    });
    assert.equal(resubmit.status, 403);
    assert.equal((resubmit.json.error as { code: string }).code, 'UNDERAGE_BLOCKED');

    // Blocked from community rules and nearby discovery
    const rulesAttempt = await requestJson('/api/v1/profile/community-rules', {
      method: 'POST',
      token,
      body: { accepted: true },
    });
    assert.equal(rulesAttempt.status, 403);

    const nearbyAttempt = await requestJson('/api/v1/nearby', { token });
    assert.equal(nearbyAttempt.status, 403);

    // Cannot accept community rules before completing Basic Details
    const freshEmail = `norules.${Date.now()}@example.com`;
    const freshReg = await requestJson('/api/v1/auth/email/register', {
      method: 'POST',
      body: { email: freshEmail, password: 'StrongPassword123!' },
    });
    assert.equal(freshReg.status, 201);
    const freshToken = (freshReg.json.data as { tokens: { accessToken: string } }).tokens.accessToken;
    const earlyRules = await requestJson('/api/v1/profile/community-rules', {
      method: 'POST',
      token: freshToken,
      body: { accepted: true },
    });
    assert.equal(earlyRules.status, 403);
    assert.equal((earlyRules.json.error as { code: string }).code, 'BASIC_DETAILS_REQUIRED');

    // Block persists across re-login; underage user can still submit a support ticket
    const ticketRes = await requestJson('/api/v1/support/tickets', {
      method: 'POST',
      token,
      body: {
        category: 'AGE_RESTRICTION',
        contactEmail: underageEmail,
        message: 'I entered my birth year incorrectly by mistake and am over 18.',
      },
    });
    assert.equal(ticketRes.status, 201);
    const ticketId = (ticketRes.json.data as { ticket: { id: string } }).ticket.id;
    assert.ok(ticketId);
    const saved = await SupportTicketModel.findById(ticketId).lean();
    assert.equal(saved?.contactEmail, underageEmail);
    assert.equal(saved?.category, 'AGE_RESTRICTION');

    const listTickets = await requestJson('/api/v1/support/tickets', { token });
    assert.equal(listTickets.status, 200);
    assert.equal(
      (listTickets.json.data as { tickets: Array<{ id: string }> }).tickets[0]?.id,
      ticketId
    );

    const relogin = await requestJson('/api/v1/auth/email/login', {
      method: 'POST',
      body: { email: underageEmail, password: 'StrongPassword123!' },
    });
    assert.equal(relogin.status, 200);
    assert.equal(
      (relogin.json.data as { user: { isUnderageBlocked: boolean } }).user.isUnderageBlocked,
      true
    );
  });

  it('rejects ticket reads and writes during disconnection and persists a retry exactly once', async () => {
    const input = {
      userId, category: 'ACCOUNT_ACCESS' as const, contactEmail: testEmail,
      message: 'Please review my account access.',
    };
    const unavailable = { statusCode: 503, code: 'SUPPORT_STORAGE_UNAVAILABLE' };
    await mongoose.disconnect();
    try {
      await assert.rejects(supportRepository.createTicket(input), unavailable);
      await assert.rejects(supportRepository.listByUserId(userId), unavailable);
    } finally {
      await mongoose.connect(mongod.getUri());
    }
    assert.equal(await SupportTicketModel.countDocuments({ userId }), 0);
    const ticket = await supportRepository.createTicket(input);
    await mongoose.disconnect();
    await mongoose.connect(mongod.getUri());
    const saved = await supportRepository.listByUserId(userId);
    assert.deepEqual(saved.map(item => item.id), [ticket.id]);
  });
});
