/// <reference types="node" />
import { expect, test } from './support/isolatedTest';
import mongoose from 'mongoose';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  apiRegisterSyntheticUser,
  getApiUrl,
  getMongoUri,
  makeUniqueEmail,
  nextSyntheticClientIp,
  openEmailPasswordSheet,
  readStoredTokens,
} from './support/e2eHelpers';

async function sha256(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function randomHex(byteLength: number): string {
  const arr = new Uint8Array(byteLength);
  globalThis.crypto.getRandomValues(arr);
  return Array.from(arr)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

test.describe('Backend-Connected E2E — Password Recovery & Reset (E2E-09, E2E-10)', () => {
  test('E2E-09: forgot password returns equivalent acknowledgment for registered and unknown emails', async ({
    page,
    request,
  }) => {
    const registeredEmail = makeUniqueEmail('forgot-known');
    const unknownEmail = makeUniqueEmail('forgot-unknown');
    const apiUrl = getApiUrl();

    await apiRegisterSyntheticUser(request, {
      email: registeredEmail,
      password: 'OldPassword!123',
    });

    await page.setExtraHTTPHeaders({ 'x-forwarded-for': nextSyntheticClientIp() });
    await openEmailPasswordSheet(page);
    await page.getByText('Forgot password?').click();
    await expect(page.getByText('Send link')).toBeVisible();

    await page.getByPlaceholder('you@example.com').fill(registeredEmail);
    const knownPromise = page.waitForResponse(
      (res) => res.url().startsWith(`${apiUrl}/api/v1/auth/password/forgot`) && res.request().method() === 'POST'
    );
    await page.getByText('Send link', { exact: true }).click();
    const knownRes = await knownPromise;
    expect(knownRes.status()).toBe(200);
    const knownBody = (await knownRes.json()) as { data: { message: string } };

    // Verify unknown email receives equivalent status and message via API (distinct client IP)
    const unknownRes = await request.post(`${apiUrl}/api/v1/auth/password/forgot`, {
      data: { email: unknownEmail },
      headers: { 'x-forwarded-for': '203.0.113.42' },
    });
    expect(unknownRes.status()).toBe(200);
    const unknownBody = (await unknownRes.json()) as { data: { message: string } };
    expect(unknownBody.data.message).toBe(knownBody.data.message);
  });

  test('E2E-10: real reset token resets password, invalidates old password & replay, and accepts new password', async ({
    page,
    request,
  }) => {
    const email = makeUniqueEmail('reset-flow');
    const oldPassword = 'OldPassword!123';
    const newPassword = 'NewPassword!456';
    const rawToken = randomHex(32);
    const apiUrl = getApiUrl();

    const user = await apiRegisterSyntheticUser(request, {
      email,
      password: oldPassword,
    });

    // Seed a deterministic active reset challenge hash directly in isolated MongoDB
    const conn = await mongoose.createConnection(getMongoUri()).asPromise();
    try {
      await conn.db!.collection('authchallenges').insertOne({
        channel: 'password_reset',
        target: email.toLowerCase(),
        codeHash: await sha256(rawToken),
        attempts: 0,
        maxAttempts: 1,
        consumed: false,
        expiresAt: new Date(Date.now() + 15 * 60_000),
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    } finally {
      await conn.close();
    }

    // Open rendered reset route with valid synthetic token (never logging raw token)
    await page.goto(`/reset-password?token=${encodeURIComponent(rawToken)}`);
    await expect(page.getByText('Reset password')).toBeVisible();
    await expect(page.getByPlaceholder('New password (min 8 chars)')).toBeVisible();

    // Password mismatch inline validation
    await page.getByPlaceholder('New password (min 8 chars)').fill(newPassword);
    await page.getByPlaceholder('Confirm new password').fill('Different!789');
    await page.getByText('Save password', { exact: true }).click();
    await expect(page.getByText(/do not match/i)).toBeVisible();

    // Successful reset -> does NOT auto-authenticate
    await page.getByPlaceholder('Confirm new password').fill(newPassword);
    const resetPromise = page.waitForResponse(
      (res) => res.url().startsWith(`${apiUrl}/api/v1/auth/password/reset`) && res.request().method() === 'POST'
    );
    await page.getByText('Save password', { exact: true }).click();
    const resetRes = await resetPromise;
    expect(resetRes.status()).toBe(200);
    expect((await readStoredTokens(page)).accessToken).toBeNull();

    // Previous session token must be invalidated by backend
    const oldSessionRes = await request.get(`${apiUrl}/api/v1/auth/me`, {
      headers: { Authorization: `Bearer ${user.accessToken}` },
    });
    expect(oldSessionRes.status()).toBe(401);

    // Old password rejected (401)
    const oldLoginRes = await request.post(`${apiUrl}/api/v1/auth/email/login`, {
      data: { email, password: oldPassword },
    });
    expect(oldLoginRes.status()).toBe(401);

    // New password accepted (200)
    const newLoginRes = await request.post(`${apiUrl}/api/v1/auth/email/login`, {
      data: { email, password: newPassword },
    });
    expect(newLoginRes.status()).toBe(200);

    // Replay of consumed token rejected (400/401)
    const replayRes = await request.post(`${apiUrl}/api/v1/auth/password/reset`, {
      data: { token: rawToken, newPassword: 'AnotherPassword!789', confirmPassword: 'AnotherPassword!789' },
    });
    expect(replayRes.status()).toBeGreaterThanOrEqual(400);
    expect(replayRes.status()).toBeLessThan(500);
  });

  test('E2E-09: invalid reset token shows invalid state without creating session', async ({ page }) => {
    await page.goto('/reset-password?token=definitely-invalid-token');
    await expect(page.getByText('Request a new link')).toBeVisible();
    expect((await readStoredTokens(page)).accessToken).toBeNull();
  });

  test('B03: mailed reset link survives a rejected MongoDB password write and works exactly once', async ({ page, request }) => {
    const dir = process.env.E2E_MAILBOX_DIR;
    if (!dir || !getMongoUri().startsWith('mongodb://127.0.0.1:')) throw new Error('Isolated runner required');
    const email = makeUniqueEmail('db-retry');
    const oldPassword = 'OldPassword!123';
    const newPassword = 'NewPassword!789';
    const api = getApiUrl() + '/api/v1/auth';
    const user = await apiRegisterSyntheticUser(request, { email, password: oldPassword });
    await page.setExtraHTTPHeaders({ 'x-forwarded-for': nextSyntheticClientIp() });
    await openEmailPasswordSheet(page);
    await page.getByText('Forgot password?').click();
    await page.getByPlaceholder('you@example.com').fill(email);
    await page.getByText('Send link', { exact: true }).click();
    const mail = path.join(dir, createHash('sha256').update(email).digest('hex'));
    await expect.poll(() => fs.existsSync(mail)).toBe(true);
    const token = new URL(fs.readFileSync(mail, 'utf8')).searchParams.get('token');
    fs.unlinkSync(mail);
    if (!token) throw new Error('Reset message has no token');
    await page.goto('/reset-password?token=' + encodeURIComponent(token));
    await page.getByPlaceholder('New password (min 8 chars)').fill(newPassword);
    await page.getByPlaceholder('Confirm new password').fill(newPassword);
    const submit = async () => {
      const response = page.waitForResponse(r => r.url() === api + '/password/reset' && r.request().method() === 'POST');
      await page.getByText('Save password', { exact: true }).click();
      return response;
    };
    const login = (password: string) => request.post(api + '/email/login', { data: { email, password } });
    const conn = await mongoose.createConnection(getMongoUri()).asPromise();
    try {
      const db = conn.db!;
      const users = db.collection('users');
      const before = await users.findOne({ email });
      if (!before?.passwordHash || String(before._id) !== user.userId) throw new Error('Fixture mismatch');
      const original = (await users.options()).validator ?? {};
      // Force a real MongoDB write rejection only for this user's password change.
      const guard = { $or: [{ _id: { $ne: before._id } }, { passwordHash: before.passwordHash }] };
      await db.command({ collMod: 'users', validator: { $and: [original, guard] } });
      try {
        const failed = await submit();
        expect(failed.status()).toBe(500);
        expect((await failed.json()).error.code).toBe('INTERNAL_ERROR');
        await expect(page.getByText('Unable to reset password right now. Please try again.')).toBeVisible();
        expect((await users.findOne({ email }))?.passwordHash === before.passwordHash).toBe(true);
        expect((await readStoredTokens(page)).accessToken).toBeNull();
      } finally {
        await db.command({ collMod: 'users', validator: original });
      }
      expect((await login(oldPassword)).status()).toBe(200);
      expect((await submit()).status()).toBe(200);
      await expect(page.getByText('Password has been reset. Please sign in.')).toBeVisible();
      expect((await readStoredTokens(page)).accessToken).toBeNull();
      expect((await login(oldPassword)).status()).toBe(401);
      expect((await login(newPassword)).status()).toBe(200);
      const replay = await request.post(api + '/password/reset', {
        data: { token, newPassword, confirmPassword: newPassword },
      });
      expect((await replay.json()).error.code).toBe('RESET_TOKEN_INVALID_OR_EXPIRED');
    } finally {
      await conn.close();
    }
  });

  test('B-03: expired reset token is rejected and controlled 503 failure allows clean retry and replay rejection', async ({
    page,
    request,
  }) => {
    const email = makeUniqueEmail('reset-retry');
    const oldPassword = 'OldPassword!123';
    const newPassword = 'NewPassword!789';
    const expiredToken = randomHex(32);
    const validToken = randomHex(32);
    const apiUrl = getApiUrl();

    await apiRegisterSyntheticUser(request, { email, password: oldPassword });

    const conn = await mongoose.createConnection(getMongoUri()).asPromise();
    try {
      await conn.db!.collection('authchallenges').insertOne({
        channel: 'password_reset',
        target: email.toLowerCase(),
        codeHash: await sha256(expiredToken),
        attempts: 0,
        maxAttempts: 1,
        consumed: false,
        expiresAt: new Date(Date.now() - 60_000),
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      await conn.db!.collection('authchallenges').insertOne({
        channel: 'password_reset',
        target: email.toLowerCase(),
        codeHash: await sha256(validToken),
        attempts: 0,
        maxAttempts: 1,
        consumed: false,
        expiresAt: new Date(Date.now() + 15 * 60_000),
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    } finally {
      await conn.close();
    }

    // 1. Expired token rejected
    await page.goto(`/reset-password?token=${encodeURIComponent(expiredToken)}`);
    await expect(page.getByText('Request a new link')).toBeVisible();
    expect((await readStoredTokens(page)).accessToken).toBeNull();

    // 2. Controlled persistence failure (503 once) -> truthful error, old password still works
    let resetAttempts = 0;
    await page.route(`${apiUrl}/api/v1/auth/password/reset`, async (route) => {
      resetAttempts += 1;
      if (resetAttempts === 1) {
        await route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({
            success: false,
            error: { code: 'SERVICE_UNAVAILABLE', message: 'Temporary persistence outage' },
          }),
        });
        return;
      }
      await route.continue();
    });

    await page.goto(`/reset-password?token=${encodeURIComponent(validToken)}`);
    await page.getByPlaceholder('New password (min 8 chars)').fill(newPassword);
    await page.getByPlaceholder('Confirm new password').fill(newPassword);
    await page.getByText('Save password', { exact: true }).click();
    await expect.poll(() => resetAttempts).toBe(1);
    await expect(
      page.getByText(/temporary persistence outage|unable to reset password|try again/i)
    ).toBeVisible();

    const oldStillValid = await request.post(`${apiUrl}/api/v1/auth/email/login`, {
      data: { email, password: oldPassword },
    });
    expect(oldStillValid.status()).toBe(200);

    // 3. Retry succeeds against restored real backend; replay rejected
    const retryPromise = page.waitForResponse(
      (res) => res.url().startsWith(`${apiUrl}/api/v1/auth/password/reset`) && res.request().method() === 'POST'
    );
    await page.getByText('Save password', { exact: true }).click();
    expect((await retryPromise).status()).toBe(200);

    const replayRes = await request.post(`${apiUrl}/api/v1/auth/password/reset`, {
      data: { token: validToken, newPassword: 'OtherPassword!999', confirmPassword: 'OtherPassword!999' },
    });
    expect(replayRes.status()).toBeGreaterThanOrEqual(400);
  });

  test('B03-R1: reset link validation is non-consuming across repeated checks and UI reaches sign-in after reset', async ({
    page,
    request,
  }) => {
    const email = makeUniqueEmail('non-consuming');
    const oldPassword = 'OldPassword!123';
    const newPassword = 'NewPassword!987';
    const rawToken = randomHex(32);
    const apiUrl = getApiUrl();

    await apiRegisterSyntheticUser(request, { email, password: oldPassword });

    const conn = await mongoose.createConnection(getMongoUri()).asPromise();
    try {
      await conn.db!.collection('authchallenges').insertOne({
        channel: 'password_reset',
        target: email.toLowerCase(),
        codeHash: await sha256(rawToken),
        attempts: 0,
        maxAttempts: 1,
        consumed: false,
        expiresAt: new Date(Date.now() + 15 * 60_000),
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    } finally {
      await conn.close();
    }

    // Two consecutive validate calls must succeed without consuming the token
    const v1 = await request.post(`${apiUrl}/api/v1/auth/password/reset/validate`, {
      data: { token: rawToken },
    });
    const v2 = await request.post(`${apiUrl}/api/v1/auth/password/reset/validate`, {
      data: { token: rawToken },
    });
    expect(v1.status()).toBe(200);
    expect(v2.status()).toBe(200);

    await page.goto(`/reset-password?token=${encodeURIComponent(rawToken)}`);
    await page.getByPlaceholder('New password (min 8 chars)').fill(newPassword);
    await page.getByPlaceholder('Confirm new password').fill(newPassword);
    await page.getByText('Save password', { exact: true }).click();
    await expect(page.getByText('Password has been reset. Please sign in.')).toBeVisible();
    expect((await readStoredTokens(page)).accessToken).toBeNull();
  });
});
