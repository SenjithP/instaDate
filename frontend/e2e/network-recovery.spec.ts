import { expect, test } from './support/isolatedTest';
import {
  apiRegisterSyntheticUser,
  getApiUrl,
  makeUniqueEmail,
  readStoredTokens,
  seedBrowserTokens,
} from './support/e2eHelpers';

test.describe('Backend-Connected E2E — Startup Recovery & Provider Boundaries (E2E-13, E2E-14)', () => {
  test('E2E-13: startup HTTP 503 preserves real tokens and recovers automatically without online event or page reload (A-04)', async ({
    page,
    request,
  }) => {
    const email = makeUniqueEmail('startup-503');
    const password = 'ValidPassword!123';
    const apiUrl = getApiUrl();

    const user = await apiRegisterSyntheticUser(request, { email, password });

    // Controlled transient outage ONLY on the very first /auth/me call
    let meCalls = 0;
    await page.route(`${apiUrl}/api/v1/auth/me`, async (route) => {
      meCalls += 1;
      if (meCalls === 1) {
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
      accessToken: user.accessToken,
      refreshToken: user.refreshToken,
    });

    await page.goto('/');
    await expect.poll(() => meCalls, { timeout: 5_000 }).toBe(1);

    // Tokens MUST remain preserved during transient 503
    const tokensDuring = await readStoredTokens(page);
    expect(tokensDuring.accessToken).toBe(user.accessToken);
    expect(tokensDuring.refreshToken).toBe(user.refreshToken);

    // Wait for bounded server-only retry (~2000ms) with NO online event and NO page reload!
    await expect.poll(() => meCalls, { timeout: 8_000 }).toBeGreaterThanOrEqual(2);
    await expect(page.getByText('Choose sign-in')).not.toBeVisible();
  });

  test('E2E-13: temporary HTTP 500, 502 and 504 startup responses preserve stored credentials', async ({
    page,
    request,
  }) => {
    const apiUrl = getApiUrl();
    const user = await apiRegisterSyntheticUser(request, {
      email: makeUniqueEmail('startup-5xx'),
      password: 'ValidPassword!123',
    });

    for (const status of [500, 502, 504]) {
      await page.unrouteAll({ behavior: 'ignoreErrors' });
      await page.route(`${apiUrl}/api/v1/auth/me`, async (route) => {
        await route.fulfill({
          status,
          contentType: 'application/json',
          body: JSON.stringify({
            success: false,
            error: { code: 'INTERNAL_ERROR', message: `Simulated ${status}` },
          }),
        });
      });

      await seedBrowserTokens(page, {
        accessToken: user.accessToken,
        refreshToken: user.refreshToken,
      });
      await page.goto('/');

      const tokens = await readStoredTokens(page);
      expect(tokens.accessToken).toBe(user.accessToken);
      expect(tokens.refreshToken).toBe(user.refreshToken);
    }
  });

  test('E2E-14/B-07: Google provider unavailable boundary shows actual error notice without creating a session', async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByText('Continue with Google').click();
    await page.getByRole('button', { name: 'Choose sign-in' }).click();

    await expect(
      page.getByText(
        /Google OAuth is not available in this environment/i
      )
    ).toBeVisible();
    const tokens = await readStoredTokens(page);
    expect(tokens.accessToken).toBeNull();
    expect(tokens.refreshToken).toBeNull();
  });

  test('B-06: network abort during email login shows error, creates no session, and allows retry', async ({
    page,
    request,
  }) => {
    const email = makeUniqueEmail('net-abort-login');
    const password = 'ValidPassword!123';
    const apiUrl = getApiUrl();

    await apiRegisterSyntheticUser(request, { email, password });

    let loginCalls = 0;
    await page.route(`${apiUrl}/api/v1/auth/email/login`, async (route) => {
      loginCalls += 1;
      if (loginCalls === 1) {
        await route.abort('internetdisconnected');
        return;
      }
      await route.continue();
    });

    await page.goto('/');
    await page.getByText('Continue with Email').click();
    await page.getByRole('button', { name: 'Choose sign-in' }).click();
    await page.getByPlaceholder('you@example.com').fill(email);
    await page.getByPlaceholder('Password (min 8 chars)').fill(password);
    await page.getByText('Continue', { exact: true }).click();

    await expect.poll(() => loginCalls).toBe(1);
    await expect(page.getByText(/internet connection|network/i)).toBeVisible();
    expect((await readStoredTokens(page)).accessToken).toBeNull();

    // Retry succeeds against real backend
    await page.getByPlaceholder('Password (min 8 chars)').fill(password);
    await page.getByText('Continue', { exact: true }).click();
    await expect.poll(async () => Boolean((await readStoredTokens(page)).accessToken)).toBe(true);
    await expect(page.getByText('Just a few details to complete your profile')).toBeVisible();
  });

  test('B-06: real storage persistence survives browser reload without addInitScript re-seeding', async ({
    page,
    request,
  }) => {
    const user = await apiRegisterSyntheticUser(request, {
      email: makeUniqueEmail('restart-persist'),
      password: 'ValidPassword!123',
    });

    await page.goto('/');
    await page.evaluate(
      ({ accessToken, refreshToken }) => {
        window.sessionStorage.setItem('meetnow_access_token', accessToken);
        window.sessionStorage.setItem('meetnow_refresh_token', refreshToken);
      },
      { accessToken: user.accessToken, refreshToken: user.refreshToken }
    );

    // A restart while the API is unreachable must preserve credentials.
    const me = getApiUrl() + '/api/v1/auth/me';
    const failed = page.waitForEvent('requestfailed', req => req.url() === me && req.method() === 'GET');
    await page.route(me, route => route.abort('internetdisconnected'), { times: 1 });
    await page.reload();
    await failed;
    await expect(page.getByText('Choose sign-in')).toBeVisible();
    expect(await readStoredTokens(page)).toEqual({
      accessToken: user.accessToken, refreshToken: user.refreshToken,
    });
    const restored = page.waitForResponse(r => r.url() === me && r.status() === 200);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await restored;
    await expect(page.getByText('Just a few details to complete your profile')).toBeVisible({
      timeout: 10_000,
    });
    await page.reload();
    await expect(page.getByText('Just a few details to complete your profile')).toBeVisible();
  });

  test('B06-R1: network abort during OTP request shows error, creates no session, and allows retry', async ({
    page,
  }) => {
    const apiUrl = getApiUrl();
    let otpCalls = 0;
    await page.route(`${apiUrl}/api/v1/auth/phone/request-otp`, async (route) => {
      otpCalls += 1;
      if (otpCalls === 1) {
        await route.abort('internetdisconnected');
        return;
      }
      await route.continue();
    });

    await page.goto('/');
    await page.getByText('Continue with Phone').click();
    await page.getByRole('button', { name: 'Choose sign-in' }).click();
    await page.getByPlaceholder('9876543210').fill('9876543211');
    await page.getByText('Send code', { exact: true }).click();

    await expect.poll(() => otpCalls).toBe(1);
    await expect(page.getByText(/internet connection|network/i)).toBeVisible();
    expect((await readStoredTokens(page)).accessToken).toBeNull();

    // Retry succeeds against real backend
    await page.getByText('Send code', { exact: true }).click();
    await expect(page).toHaveURL(/\/code-verification/);
    expect((await readStoredTokens(page)).accessToken).toBeNull();
  });

  test('B06-R2: network abort during password reset shows error, keeps old password valid, and allows retry', async ({
    page,
    request,
  }) => {
    const email = makeUniqueEmail('net-abort-reset');
    const oldPassword = 'OldPassword!123';
    const newPassword = 'NewPassword!456';
    const apiUrl = getApiUrl();

    await apiRegisterSyntheticUser(request, { email, password: oldPassword });

    const arr = new Uint8Array(32);
    globalThis.crypto.getRandomValues(arr);
    const rawToken = Array.from(arr)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(rawToken));
    const codeHash = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');

    const { default: mongoose } = await import('mongoose');
    const conn = await mongoose.createConnection(process.env.E2E_MONGO_URI!).asPromise();
    try {
      await conn.db!.collection('authchallenges').insertOne({
        channel: 'password_reset',
        target: email.toLowerCase(),
        codeHash,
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

    let resetCalls = 0;
    await page.route(`${apiUrl}/api/v1/auth/password/reset`, async (route) => {
      resetCalls += 1;
      if (resetCalls === 1) {
        await route.abort('internetdisconnected');
        return;
      }
      await route.continue();
    });

    await page.goto(`/reset-password?token=${encodeURIComponent(rawToken)}`);
    await page.getByPlaceholder('New password (min 8 chars)').fill(newPassword);
    await page.getByPlaceholder('Confirm new password').fill(newPassword);
    await page.getByText('Save password', { exact: true }).click();

    await expect.poll(() => resetCalls).toBe(1);
    await expect(page.getByText(/internet connection|network|unable to reset/i)).toBeVisible();

    const oldStillWorks = await request.post(`${apiUrl}/api/v1/auth/email/login`, {
      data: { email, password: oldPassword },
    });
    expect(oldStillWorks.status()).toBe(200);

    await page.getByText('Save password', { exact: true }).click();
    await expect(page.getByText('Password has been reset. Please sign in.')).toBeVisible();
  });
});
