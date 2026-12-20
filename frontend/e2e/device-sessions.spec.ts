import { expect, test } from './support/isolatedTest';
import {
  apiRegisterSyntheticUser,
  getApiUrl,
  makeUniqueEmail,
  seedBrowserTokens,
} from './support/e2eHelpers';

test.describe('Backend-Connected E2E — Multi-Device Session Management UI (E2E-12, B-05)', () => {
  test('E2E-12/B-05: 3 independent contexts; UI Revoke & Sign out all other devices revoke tokens while current stays active', async ({
    browser,
    request,
  }) => {
    const email = makeUniqueEmail('multi-dev-ui');
    const password = 'ValidPassword!123';
    const apiUrl = getApiUrl();

    const device1 = await apiRegisterSyntheticUser(request, { email, password });

    const login2Res = await request.post(`${apiUrl}/api/v1/auth/email/login`, {
      data: { email, password },
    });
    expect(login2Res.status()).toBe(200);
    const device2Tokens = ((await login2Res.json()) as {
      data: { tokens: { accessToken: string; refreshToken: string } };
    }).data.tokens;

    const login3Res = await request.post(`${apiUrl}/api/v1/auth/email/login`, {
      data: { email, password },
    });
    expect(login3Res.status()).toBe(200);
    const device3Tokens = ((await login3Res.json()) as {
      data: { tokens: { accessToken: string; refreshToken: string } };
    }).data.tokens;

    const ctx1 = await browser.newContext();
    const ctx2 = await browser.newContext();
    const ctx3 = await browser.newContext();
    try {
      const page1 = await ctx1.newPage();
      const page2 = await ctx2.newPage();
      const page3 = await ctx3.newPage();

      await seedBrowserTokens(page1, {
        accessToken: device1.accessToken,
        refreshToken: device1.refreshToken,
      });
      await seedBrowserTokens(page2, device2Tokens);
      await seedBrowserTokens(page3, device3Tokens);

      const sessionsPromise = page1.waitForResponse(
        (res) => res.url().startsWith(`${apiUrl}/api/v1/auth/sessions`) && res.request().method() === 'GET'
      );
      await page1.goto('/device-sessions');
      const sessionsRes = await sessionsPromise;
      expect(sessionsRes.status()).toBe(200);
      const sessionsBody = (await sessionsRes.json()) as {
        data: { sessions: { sessionId: string; isCurrent: boolean }[] };
      };
      expect(sessionsBody.data.sessions.length).toBe(3);

      // 1. Revoke ONE other device via the ACTUAL rendered Revoke button + browser confirm dialog
      await expect(page1.getByText('Device Sessions')).toBeVisible();
      page1.once('dialog', async (dialog) => {
        await dialog.accept();
      });
      const singleRevokePromise = page1.waitForResponse(
        (res) =>
          res.url().startsWith(`${apiUrl}/api/v1/auth/sessions/`) &&
          res.request().method() === 'DELETE'
      );
      // Click the Revoke icon button on the first non-current session card
      await page1.getByRole('button', { name: /Revoke session for/i }).first().click();
      const singleRevokeRes = await singleRevokePromise;
      expect(singleRevokeRes.status()).toBe(200);

      // Verify individual revocation took effect BEFORE bulk revocation:
      // exactly 1 other session is now 401 while the remaining other session + current stay 200
      const sessionsAfterSingle = await request.get(`${apiUrl}/api/v1/auth/sessions`, {
        headers: { Authorization: `Bearer ${device1.accessToken}` },
      });
      expect(sessionsAfterSingle.status()).toBe(200);
      const remainingBody = (await sessionsAfterSingle.json()) as {
        data: { sessions: { sessionId: string; isCurrent: boolean }[] };
      };
      expect(remainingBody.data.sessions.length).toBe(2);

      const dev2AfterSingle = await request.get(`${apiUrl}/api/v1/auth/me`, {
        headers: { Authorization: `Bearer ${device2Tokens.accessToken}` },
      });
      const dev3AfterSingle = await request.get(`${apiUrl}/api/v1/auth/me`, {
        headers: { Authorization: `Bearer ${device3Tokens.accessToken}` },
      });
      const singleStatuses = [dev2AfterSingle.status(), dev3AfterSingle.status()].sort();
      expect(singleStatuses).toEqual([200, 401]);

      const dev1AfterSingle = await request.get(`${apiUrl}/api/v1/auth/me`, {
        headers: { Authorization: `Bearer ${device1.accessToken}` },
      });
      expect(dev1AfterSingle.status()).toBe(200);

      // 2. Verify UI updates and "Sign out all other devices" revokes remaining other session
      await expect(page1.getByText('Sign out all other devices')).toBeVisible();
      page1.once('dialog', async (dialog) => {
        await dialog.accept();
      });
      const revokeAllPromise = page1.waitForResponse(
        (res) =>
          res.url() === `${apiUrl}/api/v1/auth/sessions` &&
          res.request().method() === 'DELETE'
      );
      await page1.getByText('Sign out all other devices').click();
      const revokeAllRes = await revokeAllPromise;
      expect(revokeAllRes.status()).toBe(200);

      // Both other devices' access & refresh tokens are now rejected by real backend
      for (const devTokens of [device2Tokens, device3Tokens]) {
        const meRes = await request.get(`${apiUrl}/api/v1/auth/me`, {
          headers: { Authorization: `Bearer ${devTokens.accessToken}` },
        });
        expect(meRes.status()).toBe(401);

        const refreshRes = await request.post(`${apiUrl}/api/v1/auth/refresh`, {
          data: { refreshToken: devTokens.refreshToken },
        });
        expect(refreshRes.status()).toBe(401);
      }

      // Current device stays operational!
      const dev1MeRes = await request.get(`${apiUrl}/api/v1/auth/me`, {
        headers: { Authorization: `Bearer ${device1.accessToken}` },
      });
      expect(dev1MeRes.status()).toBe(200);

      // Device 2 opening /device-sessions triggers session expiry screen
      await page2.goto('/device-sessions');
      await expect(page2.getByText(/session/i).first()).toBeVisible();
    } finally {
      await ctx1.close();
      await ctx2.close();
      await ctx3.close();
    }
  });

  test('B-05: revocation failure shows error notice without false success and retry succeeds', async ({
    page,
    request,
  }) => {
    const email = makeUniqueEmail('revoke-fail');
    const password = 'ValidPassword!123';
    const apiUrl = getApiUrl();

    const device1 = await apiRegisterSyntheticUser(request, { email, password });
    const login2Res = await request.post(`${apiUrl}/api/v1/auth/email/login`, {
      data: { email, password },
    });
    expect(login2Res.status()).toBe(200);

    await seedBrowserTokens(page, {
      accessToken: device1.accessToken,
      refreshToken: device1.refreshToken,
    });

    let deleteCalls = 0;
    await page.route(`${apiUrl}/api/v1/auth/sessions/*`, async (route) => {
      if (route.request().method() === 'DELETE') {
        deleteCalls += 1;
        if (deleteCalls === 1) {
          await route.fulfill({
            status: 500,
            contentType: 'application/json',
            body: JSON.stringify({
              success: false,
              error: { code: 'INTERNAL_ERROR', message: 'Simulated failure' },
            }),
          });
          return;
        }
      }
      await route.continue();
    });

    await page.goto('/device-sessions');
    await expect(page.getByText('Device Sessions')).toBeVisible();
    page.once('dialog', async (dialog) => {
      await dialog.accept();
    });
    await page.getByRole('button', { name: /Revoke session for/i }).first().click();

    await expect(page.getByText(/failed to revoke session/i)).toBeVisible();
    await expect(page.getByText('Session revoked successfully')).not.toBeVisible();

    // Retry succeeds against real backend
    page.once('dialog', async (dialog) => {
      await dialog.accept();
    });
    const retryPromise = page.waitForResponse(
      (res) =>
        res.url().startsWith(`${apiUrl}/api/v1/auth/sessions/`) &&
        res.request().method() === 'DELETE'
    );
    await page.getByRole('button', { name: /Revoke session for/i }).first().click();
    expect((await retryPromise).status()).toBe(200);
    await expect(page.getByText('Session revoked successfully')).toBeVisible();

    // Unauthenticated API guard
    const unauthGet = await request.get(`${apiUrl}/api/v1/auth/sessions`);
    expect(unauthGet.status()).toBe(401);
    const unauthDelete = await request.delete(`${apiUrl}/api/v1/auth/sessions`);
    expect(unauthDelete.status()).toBe(401);
  });
});
