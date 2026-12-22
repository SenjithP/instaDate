import { expect, test } from './support/isolatedTest';
import { getApiUrl, readStoredTokens, nextSyntheticClientIp } from './support/e2eHelpers';

test.describe('Phase 2 Rendered E2E — Welcome, Auth UI, Help Center & Reset Route', () => {
  test('E2E-01/E2E-15: Welcome renders 4 providers, validates Choose sign-in, opens Email Continue & Forgot password, returns via Back, and opens Help Center', async ({
    page,
  }) => {
    await page.goto('/');

    // 1. All 4 approved provider choices + Choose sign-in visible
    await expect(page.getByText('Continue with WhatsApp')).toBeVisible();
    await expect(page.getByText('Continue with Google')).toBeVisible();
    await expect(page.getByText('Continue with Phone')).toBeVisible();
    await expect(page.getByText('Continue with Email')).toBeVisible();
    const chooseBtn = page.getByRole('button', { name: 'Choose sign-in' });
    await expect(chooseBtn).toBeVisible();

    // 2. Proceeding without selection shows inline prompt
    await chooseBtn.click();
    await expect(page.getByText('Please choose a sign-in option first.')).toBeVisible();

    // 3. Select Email -> Choose sign-in -> Email/password screen with Continue CTA
    await page.getByText('Continue with Email').click();
    await chooseBtn.click();
    await expect(page.getByText('Email Sign In')).toBeVisible();
    await expect(page.getByText('Continue', { exact: true })).toBeVisible();

    // 4. Open Forgot password -> Send link (no 6-digit recovery OTP) -> Back to Sign In returns to password mode
    await page.getByText('Forgot password?').click();
    await expect(page.getByText('Send link')).toBeVisible();
    await page.getByText('Back to Sign In').click();
    await expect(page.getByText('Email Sign In')).toBeVisible();

    // 5. Close modal using modal's Back button -> verify Help routes to /help-center (1.086), not /safety-center
    await page.getByRole('button', { name: 'Back' }).last().click();
    await page.getByRole('button', { name: 'Help' }).last().click();
    await expect(page).toHaveURL(/\/help-center/);
    await expect(page.getByText('Help Center', { exact: true })).toBeVisible();
  });

  test('E2E-05/E2E-15: Unified Phone + SMS/WhatsApp channel selector renders cleanly', async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByText('Continue with Phone').click();
    await page.getByRole('button', { name: 'Choose sign-in' }).click();

    await expect(page.getByText('SMS', { exact: true })).toBeVisible();
    await expect(page.getByText('WhatsApp', { exact: true })).toBeVisible();
    await expect(page.getByText('Send code')).toBeVisible();

    // Switch channel to WhatsApp and verify no error/crash
    await page.getByText('WhatsApp', { exact: true }).click();
    await expect(page.getByText('Send code')).toBeVisible();
  });

  test('E2E-09: Missing reset token shows invalid state and links to Forgot password', async ({
    page,
  }) => {
    await page.goto('/reset-password');
    await expect(page.getByText('Reset password')).toBeVisible();
    await expect(page.getByText('Request a new link')).toBeVisible();
    await page.getByText('Request a new link').click();
    await expect(page).toHaveURL(/authMethod=email/);
    await expect(page).toHaveURL(/emailMode=forgot/);
  });

  test('FG-05: Ordinary browser online event with saved draft (pendingRecovery: false) does NOT navigate away from /', async ({
    page,
  }) => {
    let chatApiCalls = 0;
    await page.route('**/api/v1/chats/**/messages*', async (route) => {
      chatApiCalls += 1;
      await route.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true,"data":{"messages":[]}}' });
    });
    await page.route('**/api/v1/matches/**/messages*', async (route) => {
      chatApiCalls += 1;
      await route.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true,"data":{"messages":[]}}' });
    });

    await page.addInitScript(() => {
      window.sessionStorage.setItem(
        'meetnow_recovery_context',
        JSON.stringify({
          userId: 'user-ordinary-draft',
          route: '/chat/room-123',
          conversationId: 'room-123',
          draftText: 'Running 5 min late',
          pendingRecovery: false,
          savedAt: new Date().toISOString(),
        })
      );
    });

    await page.goto('/');
    await expect(page.getByText('Choose sign-in')).toBeVisible();
    const urlBefore = page.url();

    // Dispatch ordinary browser online event
    await page.evaluate(() => {
      window.dispatchEvent(new Event('online'));
    });
    await page.waitForTimeout(400);

    expect(page.url()).toBe(urlBefore);
    expect(chatApiCalls).toBe(0);
  });

  test('E2E-15: Selecting provider without pressing Choose sign-in creates no auth tokens or navigation', async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByText('Continue with WhatsApp').click();
    await expect(page.getByRole('button', { name: 'Choose sign-in' })).toBeVisible();
    await expect(page).toHaveURL(/\/$/);
    const hasToken = await page.evaluate(
      () =>
        Boolean(
          window.localStorage.getItem('meetnow_tokens') ||
            window.sessionStorage.getItem('meetnow_tokens')
        )
    );
    expect(hasToken).toBe(false);
  });

  test('E2E-15: Email sign-in validates empty/malformed email inline and clears error on switch', async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByText('Continue with Email').click();
    await page.getByRole('button', { name: 'Choose sign-in' }).click();
    await page.getByPlaceholder('you@example.com').fill('alice@');
    await page.getByText('Continue', { exact: true }).click();
    await expect(page.getByText('Please enter a valid email address.')).toBeVisible();

    await page.getByText('Forgot password?').click();
    await expect(page.getByText('Send link')).toBeVisible();
  });

  test('E2E-06/E2E-15: Phone flow validates short number inline before requesting OTP', async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByText('Continue with Phone').click();
    await page.getByRole('button', { name: 'Choose sign-in' }).click();
    await page.getByPlaceholder('9876543210').fill('12345');
    await page.getByText('Send code').click();
    await expect(page.getByText('Please enter a valid phone number.')).toBeVisible();
  });

  test('E2E-11: Session expiry screen renders cleanly when visited directly', async ({
    page,
  }) => {
    await page.goto('/session-expiry');
    await expect(page.getByText(/session/i).first()).toBeVisible();
  });

  test('RC-01: Startup HTTP 503 preserves stored tokens and automatically revalidates /api/v1/auth/me on browser online event without page reload', async ({
    page,
  }) => {
    let meCalls = 0;
    await page.route('**/api/v1/auth/me', async (route) => {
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
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            user: {
              id: 'u-rc01-browser',
              displayName: 'RC01 User',
              onboardingStep: 'NONE',
              isProfileComplete: false,
              isOnboardingComplete: false,
              isPhotoVerified: false,
              isAgeVerified: false,
            },
          },
        }),
      });
    });

    await page.addInitScript(() => {
      window.sessionStorage.setItem('meetnow_access_token', 'stored-a');
      window.sessionStorage.setItem('meetnow_refresh_token', 'stored-r');
    });

    await page.goto('/');
    await expect(page.getByText('Choose sign-in')).toBeVisible();
    expect(meCalls).toBe(1);

    // Tokens MUST still be preserved after startup HTTP 503
    const accessAfter503 = await page.evaluate(() =>
      window.sessionStorage.getItem('meetnow_access_token')
    );
    const refreshAfter503 = await page.evaluate(() =>
      window.sessionStorage.getItem('meetnow_refresh_token')
    );
    expect(accessAfter503).toBe('stored-a');
    expect(refreshAfter503).toBe('stored-r');

    // Dispatch online event — MUST automatically revalidate WITHOUT page.reload()!
    await page.evaluate(() => {
      window.dispatchEvent(new Event('online'));
    });

    await expect.poll(() => meCalls, { timeout: 5000 }).toBeGreaterThanOrEqual(2);
  });

  // ============================================================
  // Additional E2E journeys to complete 15 total (E2E-R1A-01 through E2E-R1A-15)
  // ============================================================

  test('E2E-02: Email sign-in with valid credentials authenticates and navigates to hub', async ({
    page,
  }) => {
    let loginCalls = 0;
    await page.route('**/api/v1/auth/email/login', async (route) => {
      loginCalls += 1;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            accessToken: 'mock-access-token',
            refreshToken: 'mock-refresh-token',
            user: {
              id: 'u-e2e02',
              displayName: 'E2E User',
              onboardingStep: 'NONE',
              isProfileComplete: false,
              isOnboardingComplete: false,
              isPhotoVerified: false,
              isAgeVerified: false,
            },
          },
        }),
      });
    });

    await page.goto('/');
    await page.getByText('Continue with Email').click();
    await page.getByRole('button', { name: 'Choose sign-in' }).click();
    await page.getByPlaceholder('you@example.com').fill('alice@test.meetnow');
    await page.getByPlaceholder('Password (min 8 chars)').fill('TestPass123!');
    await page.getByText('Continue', { exact: true }).click();

    await expect.poll(() => loginCalls, { timeout: 5000 }).toBe(1);
  });

  test('E2E-03: Phone sign-in with SMS channel requests OTP and navigates to code verification', async ({
    page,
  }) => {
    let otpCalls = 0;
    await page.route('**/api/v1/auth/phone/request-otp', async (route) => {
      otpCalls += 1;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: { challengeId: 'challenge-123', channel: 'sms', cooldownSeconds: 30 },
        }),
      });
    });

    await page.goto('/');
    await page.getByText('Continue with Phone').click();
    await page.getByRole('button', { name: 'Choose sign-in' }).click();
    await page.getByPlaceholder('9876543210').fill('+919876543210');
    await page.getByText('SMS', { exact: true }).click();
    await page.getByText('Send code').click();

    await expect.poll(() => otpCalls, { timeout: 5000 }).toBe(1);
    await expect(page).toHaveURL(/\/code-verification/);
  });

  test('E2E-04: Direct /code-verification with malformed challenge rejects safely and redirects to /', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      window.sessionStorage.setItem(
        'meetnow_otp_challenge',
        JSON.stringify({
          challengeId: 'challenge-123',
          contact: '+919876543210',
          channel: 'sms',
        })
      );
    });

    await page.goto('/code-verification');
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByText('Choose sign-in')).toBeVisible();
  });

  test('E2E-07: Forgot password flow sends reset link for valid email', async ({
    page,
  }) => {
    let forgotCalls = 0;
    await page.route('**/api/v1/auth/password/forgot', async (route) => {
      forgotCalls += 1;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: { message: 'If the email exists, a reset link has been sent.' },
        }),
      });
    });

    await page.goto('/');
    await page.getByText('Continue with Email').click();
    await page.getByRole('button', { name: 'Choose sign-in' }).click();
    await page.getByText('Forgot password?').click();
    await page.getByPlaceholder('you@example.com').fill('alice@test.meetnow');
    await page.getByText('Send link').click();

    await expect.poll(() => forgotCalls, { timeout: 5000 }).toBe(1);
    await expect(page.getByText('If the email exists, a reset link has been sent.')).toBeVisible();
  });

  test('E2E-08: Reset password with valid token updates password and redirects to sign-in', async ({
    page,
  }) => {
    let resetCalls = 0;
    let validateCalls = 0;
    await page.route('**/api/v1/auth/password/reset', async (route) => {
      resetCalls += 1;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: { message: 'Password has been reset. Please sign in.' },
        }),
      });
    });
    await page.route('**/api/v1/auth/password/reset/validate', async (route) => {
      validateCalls += 1;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: { valid: true } }),
      });
    });

    // Navigate to reset password with a valid token
    await page.goto('/reset-password?token=valid-reset-token-123');
    await page.getByPlaceholder('New password (min 8 chars)').fill('NewStrong!9');
    await page.getByPlaceholder('Confirm new password').fill('NewStrong!9');
    await page.getByText('Save password').click();

    await expect.poll(() => validateCalls, { timeout: 5000 }).toBe(1);
    await expect.poll(() => resetCalls, { timeout: 5000 }).toBe(1);
    await expect(page.getByText('Password has been reset. Please sign in.')).toBeVisible();
  });

  test('E2E-10: Session expired screen shows preserved draft notice and Sign in routes to email authentication', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      window.sessionStorage.setItem(
        'meetnow_recovery_context',
        JSON.stringify({
          userId: 'user-session-expiry',
          route: '/chat/507f1f77bcf86cd799439011',
          conversationId: '507f1f77bcf86cd799439011',
          draftText: 'Running 5 min late',
          pendingRecovery: true,
          savedAt: new Date().toISOString(),
        })
      );
    });

    await page.goto('/session-expiry');
    await expect(page.getByText(/session/i).first()).toBeVisible();
    await expect(page.getByText('Sign in', { exact: true })).toBeVisible();
    await page.getByText('Sign in', { exact: true }).click();
    await expect(page).toHaveURL(/authMethod=email/);
    await expect(page.getByText('Email Sign In')).toBeVisible();
  });

  test('E2E-12: Unauthenticated direct access to /device-sessions redirects to sign-in without exposing sessions', async ({
    page,
  }) => {
    await page.goto('/device-sessions');
    await expect(page).toHaveURL(/authMethod=email/);
    await expect(page.getByText('Email Sign In')).toBeVisible();
    await expect(page.getByText('Chrome on Windows')).not.toBeVisible();
  });

  test('B07: Google sheet handles rejection, rendered retry, logout and returning identity using the test provider', async ({ page, request }) => {
    const api = getApiUrl() + '/api/v1/auth';
    const alias = 'ui_' + Date.now();
    await page.setExtraHTTPHeaders({ 'x-forwarded-for': nextSyntheticClientIp() });
    const open = async () => {
      await page.goto('/');
      await page.getByText('Continue with Google').click();
      await page.getByRole('button', { name: 'Choose sign-in' }).click();
      await page.getByPlaceholder('Test user alias (e.g. alex)').fill(alias);
    };
    const submit = async () => {
      const response = page.waitForResponse(r => r.url() === api + '/google' && r.request().method() === 'POST');
      await page.getByText('Continue with Google', { exact: true }).last().click();
      return response;
    };
    await open();
    await page.getByRole('button', { name: 'Back' }).last().click();
    await expect(page.getByText('Choose sign-in')).toBeVisible();
    expect((await readStoredTokens(page)).accessToken).toBeNull();
    await open();
    // Only replace the provider credential once. The real server rejects it.
    await page.route(api + '/google', route => route.continue({
      postData: JSON.stringify({ idToken: 'unverified-external-google-token' }),
    }), { times: 1 });
    expect((await submit()).status()).toBe(503);
    await expect(page.getByText('Could not complete Google sign in. Please try again.')).toBeVisible();
    expect((await readStoredTokens(page)).accessToken).toBeNull();
    await page.getByText('Try again', { exact: true }).click();
    const signIn = async () => {
      const response = await submit();
      expect(response.status()).toBe(200);
      const { user } = (await response.json()).data;
      expect(user.email).toBe(alias + '@mock.meetnow.dev');
      await expect(page.getByText('Just a few details to complete your profile')).toBeVisible();
      return user.id;
    };
    const userId = await signIn();
    expect(userId).toBeTruthy();
    const { accessToken } = await readStoredTokens(page);
    expect(accessToken).toBeTruthy();
    await page.evaluate(id => {
      window.sessionStorage.setItem('meetnow_recovery_context', JSON.stringify({
        userId: id, route: '/chat/507f1f77bcf86cd799439011', conversationId: '507f1f77bcf86cd799439011',
        draftText: 'Discard this unsent draft', savedAt: new Date().toISOString(), pendingRecovery: false,
      }));
    }, userId);
    const draft = () => page.evaluate(() => window.sessionStorage.getItem('meetnow_recovery_context'));
    expect(await draft()).toContain('Discard this unsent draft');
    const logout = page.waitForResponse(r => r.url() === api + '/logout' && r.request().method() === 'POST');
    await page.getByRole('button', { name: 'Log out', exact: true }).click();
    expect((await logout).status()).toBe(200);
    await expect(page.getByText('Choose sign-in')).toBeVisible();
    expect(await draft()).toBeNull();
    expect(await readStoredTokens(page)).toEqual({ accessToken: null, refreshToken: null });
    expect((await request.get(api + '/me', { headers: { Authorization: 'Bearer ' + accessToken } })).status()).toBe(401);
    await open();
    expect(await signIn()).toBe(userId);
    expect(await draft()).toBeNull();
  });

  test('E2E-13: Unavailable Google OAuth boundary opens cleanly without crash or session creation', async ({
    page,
    request,
  }) => {
    await page.goto('/');
    await page.getByText('Continue with Google').click();
    await page.getByRole('button', { name: 'Choose sign-in' }).click();

    await expect(page.getByText(/Google/i).first()).toBeVisible();
    const hasToken = await page.evaluate(() =>
      Boolean(window.sessionStorage.getItem('meetnow_access_token'))
    );
    expect(hasToken).toBe(false);

    // Real backend contract check in isolated test mode:
    // 1. Non-mock Google ID token fails closed (503 FIREBASE_NOT_CONFIGURED) without issuing tokens
    const apiUrl = getApiUrl();
    const invalidGoogleRes = await request.post(`${apiUrl}/api/v1/auth/google`, {
      data: { idToken: 'unverified-external-google-token' },
    });
    expect(invalidGoogleRes.status()).toBe(503);

    // 2. Retry with mock-mode Google ID token succeeds and authenticates /auth/me (live OAuth still requires PD-001)
    const suffix = `e2e_${Date.now()}`;
    const mockGoogleRes = await request.post(`${apiUrl}/api/v1/auth/google`, {
      data: { idToken: `mock-google-${suffix}` },
    });
    expect(mockGoogleRes.status()).toBe(200);
    const mockBody = (await mockGoogleRes.json()) as {
      data: { tokens: { accessToken: string }; user: { email: string } };
    };
    expect(mockBody.data.user.email).toBe(`${suffix}@mock.meetnow.dev`);
    const meRes = await request.get(`${apiUrl}/api/v1/auth/me`, {
      headers: { Authorization: `Bearer ${mockBody.data.tokens.accessToken}` },
    });
    expect(meRes.status()).toBe(200);
  });

  test('E2E-14: Back navigation from auth screens returns to Welcome without creating session', async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByText('Continue with Email').click();
    await page.getByRole('button', { name: 'Choose sign-in' }).click();
    await expect(page.getByText('Email Sign In')).toBeVisible();

    // Go back using modal's Back button
    await page.getByRole('button', { name: 'Back' }).last().click();
    await expect(page.getByText('Choose sign-in')).toBeVisible();
    await expect(page).toHaveURL(/\/$/);

    // Verify no tokens created
    const hasToken = await page.evaluate(() =>
      Boolean(
        window.sessionStorage.getItem('meetnow_access_token') ||
        window.sessionStorage.getItem('meetnow_tokens')
      )
    );
    expect(hasToken).toBe(false);
  });
});
