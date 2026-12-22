import { expect, test } from './support/isolatedTest';
import mongoose from 'mongoose';
import {
  apiRegisterSyntheticUser,
  getApiUrl,
  getMongoUri,
  makeUniqueEmail,
  seedBrowserTokens,
} from './support/e2eHelpers';

test.describe('Backend-Connected E2E — Session Expiry & Interrupted Draft Recovery (E2E-11)', () => {
  test('E2E-11: terminal expiry preserves unsent chat draft; interrupted 503 destination load recovers on online event without auto-send', async ({
    page,
    request,
  }) => {
    const emailA = makeUniqueEmail('draft-a');
    const emailB = makeUniqueEmail('draft-b');
    const password = 'ValidPassword!123';
    const apiUrl = getApiUrl();

    const userA = await apiRegisterSyntheticUser(request, { email: emailA, password });
    const userB = await apiRegisterSyntheticUser(request, { email: emailB, password });

    // Create a real MongoDB-backed active match between userA and userB
    let realMatchId = '';
    const conn = await mongoose.createConnection(getMongoUri()).asPromise();
    try {
      const sorted = [userA.userId, userB.userId].sort();
      const inserted = await conn.db!.collection('matches').insertOne({
        users: sorted,
        userPairKey: `${sorted[0]}:${sorted[1]}`,
        status: 'PENDING_DATE',
        locationConsent: {},
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      realMatchId = inserted.insertedId.toString();
    } finally {
      await conn.close();
    }

    // Controlled fault injection: return HTTP 503 ONCE on the 2nd /messages request
    // (simulating destination chat temporary outage after initial authz 200)
    let messagesCalls = 0;
    let sendCalls = 0;
    await page.route(`${apiUrl}/api/v1/chats/${realMatchId}/messages*`, async (route) => {
      if (route.request().method() === 'POST') {
        sendCalls += 1;
        await route.continue();
        return;
      }
      messagesCalls += 1;
      if (messagesCalls === 2) {
        await route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({
            success: false,
            error: { code: 'SERVICE_UNAVAILABLE', message: 'Temporary outage' },
          }),
        });
        return;
      }
      await route.continue();
    });

    await seedBrowserTokens(page, {
      accessToken: userA.accessToken,
      refreshToken: userA.refreshToken,
    });
    await page.addInitScript(
      ({ userId, matchId }) => {
        window.sessionStorage.setItem(
          'meetnow_recovery_context',
          JSON.stringify({
            userId,
            route: `/chat/${matchId}`,
            conversationId: matchId,
            draftText: 'Meet near the fountain at 7pm',
            pendingRecovery: true,
            savedAt: new Date().toISOString(),
          })
        );
      },
      { userId: userA.userId, matchId: realMatchId }
    );

    await page.goto('/');

    // Wait for initial coordinator check (200) + destination chat load (injected 503)
    await expect.poll(() => messagesCalls, { timeout: 10_000 }).toBeGreaterThanOrEqual(2);

    // pendingRecovery MUST still be true and draft MUST remain stored!
    const midRecovery = await page.evaluate(() => {
      const raw = window.sessionStorage.getItem('meetnow_recovery_context');
      return raw ? (JSON.parse(raw) as { pendingRecovery: boolean; draftText: string }) : null;
    });
    expect(midRecovery?.pendingRecovery).toBe(true);
    expect(midRecovery?.draftText).toBe('Meet near the fountain at 7pm');

    // Simulate connectivity restoration -> retries destination /messages (real backend 200)
    await page.evaluate(() => {
      window.dispatchEvent(new Event('online'));
    });

    // Composer receives original draft text exactly once & pendingRecovery flips to false
    await expect(page.getByPlaceholder('Type a message...')).toHaveValue('Meet near the fountain at 7pm');
    await expect
      .poll(async () => {
        return page.evaluate(() => {
          const raw = window.sessionStorage.getItem('meetnow_recovery_context');
          return raw ? (JSON.parse(raw) as { pendingRecovery: boolean }).pendingRecovery : null;
        });
      })
      .toBe(false);

    // Never auto-sends restored draft
    expect(sendCalls).toBe(0);
  });

  test('E2E-11: different-account login never reveals another user chat draft', async ({
    page,
    request,
  }) => {
    const emailA = makeUniqueEmail('priv-a');
    const emailB = makeUniqueEmail('priv-b');
    const password = 'ValidPassword!123';

    const userA = await apiRegisterSyntheticUser(request, { email: emailA, password });
    const userB = await apiRegisterSyntheticUser(request, { email: emailB, password });

    let realMatchId = '';
    const conn = await mongoose.createConnection(getMongoUri()).asPromise();
    try {
      const sorted = [userA.userId, userB.userId].sort();
      const inserted = await conn.db!.collection('matches').insertOne({
        users: sorted,
        userPairKey: `${sorted[0]}:${sorted[1]}`,
        status: 'PENDING_DATE',
        locationConsent: {},
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      realMatchId = inserted.insertedId.toString();
    } finally {
      await conn.close();
    }

    await seedBrowserTokens(page, {
      accessToken: userB.accessToken,
      refreshToken: userB.refreshToken,
    });
    await page.addInitScript(
      ({ ownerId, matchId }) => {
        window.sessionStorage.setItem(
          'meetnow_recovery_context',
          JSON.stringify({
            userId: ownerId,
            route: `/chat/${matchId}`,
            conversationId: matchId,
            draftText: 'PRIVATE_DRAFT_USER_A',
            pendingRecovery: true,
            savedAt: new Date().toISOString(),
          })
        );
      },
      { ownerId: userA.userId, matchId: realMatchId }
    );

    await page.goto('/');
    await expect(page.getByText('PRIVATE_DRAFT_USER_A')).not.toBeVisible();
    await expect
      .poll(async () =>
        page.evaluate(() => window.sessionStorage.getItem('meetnow_recovery_context'))
      )
      .toBeNull();
  });

  test('B-04: complete lifecycle starting from pendingRecovery=false -> composer draft -> real expiry -> failed login preserves draft -> same-account login restores once', async ({
    page,
    request,
  }) => {
    const emailA = makeUniqueEmail('full-exp-a');
    const emailB = makeUniqueEmail('full-exp-b');
    const password = 'ValidPassword!123';
    const apiUrl = getApiUrl();

    const userA = await apiRegisterSyntheticUser(request, { email: emailA, password });
    const userB = await apiRegisterSyntheticUser(request, { email: emailB, password });

    let realMatchId = '';
    const conn = await mongoose.createConnection(getMongoUri()).asPromise();
    try {
      const sorted = [userA.userId, userB.userId].sort();
      const inserted = await conn.db!.collection('matches').insertOne({
        users: sorted,
        userPairKey: `${sorted[0]}:${sorted[1]}`,
        status: 'PENDING_DATE',
        locationConsent: {},
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      realMatchId = inserted.insertedId.toString();
    } finally {
      await conn.close();
    }

    // Store tokens ONCE via page.evaluate (NOT addInitScript) so persistence is real
    await page.goto('/');
    await page.evaluate(
      ({ accessToken, refreshToken }) => {
        window.sessionStorage.setItem('meetnow_access_token', accessToken);
        window.sessionStorage.setItem('meetnow_refresh_token', refreshToken);
      },
      { accessToken: userA.accessToken, refreshToken: userA.refreshToken }
    );

    // Navigate to real chat and type an unsent draft (ordinary state: pendingRecovery === false)
    await page.goto(`/chat/${realMatchId}`);
    const composer = page.getByPlaceholder('Type a message...');
    await expect(composer).toBeVisible();
    await composer.fill('Draft before real expiry');

    await expect
      .poll(async () => {
        return page.evaluate(() => {
          const raw = window.sessionStorage.getItem('meetnow_recovery_context');
          return raw ? (JSON.parse(raw) as { pendingRecovery: boolean; draftText: string }) : null;
        });
      })
      .toMatchObject({ pendingRecovery: false, draftText: 'Draft before real expiry' });

    // An ordinary reconnect must not promote a draft to a pending recovery.
    await page.context().setOffline(true);
    await page.context().setOffline(false);
    await expect(composer).toHaveValue('Draft before real expiry');
    expect(await page.evaluate(() => JSON.parse(
      window.sessionStorage.getItem('meetnow_recovery_context')!
    ).pendingRecovery)).toBe(false);

    // Revoke ALL sessions for userA in MongoDB to simulate real terminal expiration
    const conn2 = await mongoose.createConnection(getMongoUri()).asPromise();
    try {
      await conn2.db!.collection('refreshsessions').updateMany(
        { userId: new mongoose.Types.ObjectId(userA.userId) },
        { $set: { revoked: true, revokedAt: new Date() } }
      );
    } finally {
      await conn2.close();
    }

    // Trigger an authenticated request while mounted (Send message) -> real 401 -> refresh 401 -> /session-expiry with pendingRecovery=true
    await page.getByLabel('Send message').click();
    await expect(page.getByText(/session has expired/i)).toBeVisible({ timeout: 10_000 });
    const pendingCtx = await page.evaluate(() => {
      const raw = window.sessionStorage.getItem('meetnow_recovery_context');
      return raw ? (JSON.parse(raw) as { pendingRecovery: boolean; draftText: string }) : null;
    });
    expect(pendingCtx?.pendingRecovery).toBe(true);
    expect(pendingCtx?.draftText).toBe('Draft before real expiry');

    // Restart on the expiry route without reseeding tokens or draft storage.
    await page.reload();
    await expect(page.getByText(/session has expired/i)).toBeVisible();

    // Click Sign in -> wrong password (401) MUST preserve eligible draft
    await page.getByText('Sign in', { exact: true }).click();
    await expect(page.getByText('Email Sign In')).toBeVisible();
    await page.getByPlaceholder('you@example.com').fill(emailA);
    await page.getByPlaceholder('Password (min 8 chars)').fill('WrongPass!999');
    const badLoginPromise = page.waitForResponse(
      (res) => res.url().startsWith(`${apiUrl}/api/v1/auth/email/login`) && res.request().method() === 'POST'
    );
    await page.getByText('Continue', { exact: true }).click();
    expect((await badLoginPromise).status()).toBe(401);
    const preservedCtx = await page.evaluate(() => {
      const raw = window.sessionStorage.getItem('meetnow_recovery_context');
      return raw ? (JSON.parse(raw) as { pendingRecovery: boolean; draftText: string }) : null;
    });
    expect(preservedCtx?.draftText).toBe('Draft before real expiry');
    expect(preservedCtx?.pendingRecovery).toBe(true);

    // Same-account valid login -> returns to authorized chat with exact draft restored once
    await page.getByPlaceholder('Password (min 8 chars)').fill(password);
    let sendCalls = 0;
    page.on('request', (req) => {
      if (req.url().includes(`/api/v1/chats/${realMatchId}/messages`) && req.method() === 'POST') {
        sendCalls += 1;
      }
    });
    await page.getByText('Continue', { exact: true }).click();

    await expect(page.getByPlaceholder('Type a message...')).toHaveValue('Draft before real expiry', {
      timeout: 10_000,
    });
    await expect
      .poll(async () => {
        return page.evaluate(() => {
          const raw = window.sessionStorage.getItem('meetnow_recovery_context');
          return raw ? (JSON.parse(raw) as { pendingRecovery: boolean }).pendingRecovery : null;
        });
      })
      .toBe(false);
    expect(sendCalls).toBe(0);
  });

  test('B-04: unmatched conversation clears obsolete recovery context safely', async ({
    page,
    request,
  }) => {
    const emailA = makeUniqueEmail('unm-a');
    const emailB = makeUniqueEmail('unm-b');
    const password = 'ValidPassword!123';
    const userA = await apiRegisterSyntheticUser(request, { email: emailA, password });
    const userB = await apiRegisterSyntheticUser(request, { email: emailB, password });

    let realMatchId = '';
    const conn = await mongoose.createConnection(getMongoUri()).asPromise();
    try {
      const sorted = [userA.userId, userB.userId].sort();
      const inserted = await conn.db!.collection('matches').insertOne({
        users: sorted,
        userPairKey: `${sorted[0]}:${sorted[1]}`,
        status: 'UNMATCHED',
        unmatchedBy: userB.userId,
        locationConsent: {},
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      realMatchId = inserted.insertedId.toString();
    } finally {
      await conn.close();
    }

    await seedBrowserTokens(page, {
      accessToken: userA.accessToken,
      refreshToken: userA.refreshToken,
    });
    await page.addInitScript(
      ({ userId, matchId }) => {
        window.sessionStorage.setItem(
          'meetnow_recovery_context',
          JSON.stringify({
            userId,
            route: `/chat/${matchId}`,
            conversationId: matchId,
            draftText: 'Should be cleared',
            pendingRecovery: true,
            savedAt: new Date().toISOString(),
          })
        );
      },
      { userId: userA.userId, matchId: realMatchId }
    );

    await page.goto('/');
    await expect
      .poll(async () =>
        page.evaluate(() => window.sessionStorage.getItem('meetnow_recovery_context'))
      )
      .toBeNull();
  });

  test('B04-R1: blocked conversation clears obsolete recovery context safely', async ({
    page,
    request,
  }) => {
    const emailA = makeUniqueEmail('blk-a');
    const emailB = makeUniqueEmail('blk-b');
    const password = 'ValidPassword!123';
    const userA = await apiRegisterSyntheticUser(request, { email: emailA, password });
    const userB = await apiRegisterSyntheticUser(request, { email: emailB, password });

    let realMatchId = '';
    const conn = await mongoose.createConnection(getMongoUri()).asPromise();
    try {
      const sorted = [userA.userId, userB.userId].sort();
      const inserted = await conn.db!.collection('matches').insertOne({
        users: sorted,
        userPairKey: `${sorted[0]}:${sorted[1]}`,
        status: 'PENDING_DATE',
        locationConsent: {},
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      realMatchId = inserted.insertedId.toString();
      await conn.db!.collection('blocks').insertOne({
        actorUserId: userB.userId,
        targetUserId: userA.userId,
        reason: 'e2e_test_block',
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    } finally {
      await conn.close();
    }

    await seedBrowserTokens(page, {
      accessToken: userA.accessToken,
      refreshToken: userA.refreshToken,
    });
    await page.addInitScript(
      ({ userId, matchId }) => {
        window.sessionStorage.setItem(
          'meetnow_recovery_context',
          JSON.stringify({
            userId,
            route: `/chat/${matchId}`,
            conversationId: matchId,
            draftText: 'Blocked draft should clear',
            pendingRecovery: true,
            savedAt: new Date().toISOString(),
          })
        );
      },
      { userId: userA.userId, matchId: realMatchId }
    );

    await page.goto('/');
    await expect
      .poll(async () =>
        page.evaluate(() => window.sessionStorage.getItem('meetnow_recovery_context'))
      )
      .toBeNull();
  });

  test('B04-R2: server-side logout revokes session, clears stale tokens on reload, and routes to sign-in', async ({
    page,
    request,
  }) => {
    const email = makeUniqueEmail('logout-clear');
    const password = 'ValidPassword!123';
    const apiUrl = getApiUrl();
    const user = await apiRegisterSyntheticUser(request, { email, password });

    // Store recovery draft and valid tokens
    await page.goto('/');
    await page.evaluate(
      ({ accessToken, refreshToken, userId }) => {
        window.sessionStorage.setItem('meetnow_access_token', accessToken);
        window.sessionStorage.setItem('meetnow_refresh_token', refreshToken);
        window.sessionStorage.setItem(
          'meetnow_recovery_context',
          JSON.stringify({
            userId,
            route: '/chat/507f1f77bcf86cd799439011',
            conversationId: '507f1f77bcf86cd799439011',
            draftText: 'Should not remain authenticated after logout',
            pendingRecovery: false,
            savedAt: new Date().toISOString(),
          })
        );
      },
      { accessToken: user.accessToken, refreshToken: user.refreshToken, userId: user.userId }
    );

    // Call real logout endpoint and verify session token is revoked
    const logoutRes = await request.post(`${apiUrl}/api/v1/auth/logout`, {
      data: { refreshToken: user.refreshToken },
      headers: { Authorization: `Bearer ${user.accessToken}` },
    });
    expect(logoutRes.status()).toBe(200);

    // Subsequent authenticated /auth/me must return 401
    const meAfterLogout = await request.get(`${apiUrl}/api/v1/auth/me`, {
      headers: { Authorization: `Bearer ${user.accessToken}` },
    });
    expect(meAfterLogout.status()).toBe(401);

    // Reloading app after server-side logout clears stale tokens and routes to Session Expired
    await page.reload();
    await expect(page.getByText('Session Expired')).toBeVisible({ timeout: 10_000 });
    expect(await page.evaluate(() => window.sessionStorage.getItem('meetnow_access_token'))).toBeNull();
    expect(await page.evaluate(() => window.sessionStorage.getItem('meetnow_refresh_token'))).toBeNull();

    // User can proceed back to Email Sign In screen
    await expect(page.getByText('Sign in', { exact: true })).toBeVisible();
    await page.getByText('Sign in', { exact: true }).click();
    await expect(page).toHaveURL(/authMethod=email/);
    await expect(page.getByText('Email Sign In')).toBeVisible({ timeout: 10_000 });
  });
});
