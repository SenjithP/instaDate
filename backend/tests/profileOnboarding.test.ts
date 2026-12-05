import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import type { Server } from 'node:http';
import { cache } from '../src/config/cache.js';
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
  const testEmail = `alex.${Date.now()}@example.com`;
  let accessToken = '';
  let refreshToken = '';
  let userId = '';

  before(async () => {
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
    server.closeAllConnections?.();
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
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

  it('rejects invalid payloads (underage, future date, bad name, bad enum, missing fields)', async () => {
    const underageDob = new Date();
    underageDob.setUTCFullYear(underageDob.getUTCFullYear() - 17);

    const futureDob = new Date();
    futureDob.setUTCFullYear(futureDob.getUTCFullYear() + 1);

    const overMaxAgeDob = new Date();
    overMaxAgeDob.setUTCFullYear(overMaxAgeDob.getUTCFullYear() - 101);

    const invalidCases = [
      {
        name: 'Alex Rivera',
        dateOfBirth: underageDob.toISOString().split('T')[0],
        gender: 'Man',
        showGenderOnProfile: true,
        interestedIn: 'Women',
      },
      {
        name: 'Alex Rivera',
        dateOfBirth: futureDob.toISOString().split('T')[0],
        gender: 'Man',
        showGenderOnProfile: true,
        interestedIn: 'Women',
      },
      {
        name: 'Alex Rivera',
        dateOfBirth: overMaxAgeDob.toISOString().split('T')[0],
        gender: 'Man',
        showGenderOnProfile: true,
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
});
