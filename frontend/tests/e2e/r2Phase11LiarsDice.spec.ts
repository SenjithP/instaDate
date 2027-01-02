import { expect, test, type APIRequestContext } from '@playwright/test';

const API_URL = process.env.E2E_API_URL ?? 'http://127.0.0.1:4000';
const FRONTEND_URL = process.env.E2E_FRONTEND_URL ?? 'http://127.0.0.1:8081';

interface AuthSession {
  accessToken: string;
  refreshToken: string;
  userId: string;
}

function unwrap<T>(body: any): T {
  return (body && typeof body === 'object' && 'data' in body ? body.data : body) as T;
}

async function authenticatePhoneUser(
  request: APIRequestContext,
  phone: string
): Promise<AuthSession> {
  const reqRes = await request.post(`${API_URL}/api/v1/auth/phone/request-otp`, {
    data: { phone },
  });
  expect(reqRes.ok()).toBeTruthy();
  const reqBody = unwrap<{ otp?: string; devOtp?: string }>(await reqRes.json());
  const code = reqBody.otp ?? reqBody.devOtp ?? process.env.E2E_TEST_OTP ?? '123456';

  const verifyRes = await request.post(`${API_URL}/api/v1/auth/phone/verify-otp`, {
    data: { phone, code },
  });
  expect(verifyRes.ok()).toBeTruthy();
  const verifyBody = unwrap<{
    user?: { id?: string };
    tokens?: { accessToken?: string; refreshToken?: string };
  }>(await verifyRes.json());
  return {
    accessToken: verifyBody.tokens!.accessToken!,
    refreshToken: verifyBody.tokens!.refreshToken!,
    userId: verifyBody.user!.id!,
  };
}

test.describe("Release 2 Phase 11 — Liar's Dice Two-User E2E (G70)", () => {
  test('roll private dice, raise bid, challenge, reveal cups, and verify no stakes', async ({
    browser,
    request,
  }) => {
    test.setTimeout(90000);
    const health = await request.get(`${API_URL}/health`).catch(() => null);
    test.skip(
      !health || !health.ok(),
      `Backend not running at ${API_URL}; start backend + Expo web to run live E2E.`
    );

    const p1Auth = await authenticatePhoneUser(
      request,
      process.env.E2E_USER1_PHONE ?? '+919900011001'
    );
    const p2Auth = await authenticatePhoneUser(
      request,
      process.env.E2E_USER2_PHONE ?? '+919900011002'
    );

    await Promise.all([
      request.post(`${API_URL}/api/v1/__test/users/${p1Auth.userId}/prepare-eligible`, {
        data: { displayName: 'Dice Host', gender: 'MAN', interestedIn: 'EVERYONE' },
      }),
      request.post(`${API_URL}/api/v1/__test/users/${p2Auth.userId}/prepare-eligible`, {
        data: { displayName: 'Dice Guest', gender: 'WOMAN', interestedIn: 'EVERYONE' },
      }),
    ]);

    const capturedAt = new Date().toISOString();
    await Promise.all([
      request.post(`${API_URL}/api/v1/location/update`, {
        headers: { Authorization: `Bearer ${p1Auth.accessToken}` },
        data: { latitude: 12.9716, longitude: 77.5946, accuracyMeters: 15, capturedAt },
      }),
      request.post(`${API_URL}/api/v1/location/update`, {
        headers: { Authorization: `Bearer ${p2Auth.accessToken}` },
        data: { latitude: 12.972, longitude: 77.595, accuracyMeters: 15, capturedAt },
      }),
    ]);

    const mRes = await request.get(`${API_URL}/api/v1/matches`, {
      headers: { Authorization: `Bearer ${p1Auth.accessToken}` },
    });
    let match = unwrap<{ activeMatches?: Array<{ id: string; peer: { id: string } }> }>(
      await mRes.json()
    ).activeMatches?.find((m) => m.peer.id === p2Auth.userId);
    if (!match) {
      const iRes = await request.post(`${API_URL}/api/v1/interest`, {
        headers: { Authorization: `Bearer ${p1Auth.accessToken}` },
        data: { toUserId: p2Auth.userId, action: 'INTERESTED' },
      });
      const iBody = unwrap<{ interest?: { id?: string } }>(await iRes.json());
      if (iBody.interest?.id) {
        await request.post(`${API_URL}/api/v1/interest/${iBody.interest.id}/respond`, {
          headers: { Authorization: `Bearer ${p2Auth.accessToken}` },
          data: { action: 'ACCEPT' },
        });
      }
      const mRes2 = await request.get(`${API_URL}/api/v1/matches`, {
        headers: { Authorization: `Bearer ${p1Auth.accessToken}` },
      });
      match = unwrap<{ activeMatches?: Array<{ id: string; peer: { id: string } }> }>(
        await mRes2.json()
      ).activeMatches?.find((m) => m.peer.id === p2Auth.userId);
    }
    expect(match?.id).toBeTruthy();

    const invData = unwrap<{ invitation: { id: string } }>(
      await (
        await request.post(`${API_URL}/api/v1/games/invitations`, {
          headers: { Authorization: `Bearer ${p1Auth.accessToken}` },
          data: {
            gameId: 'G70',
            matchId: match!.id,
            idempotencyKey: `e2e-g70-${Date.now()}`,
          },
        })
      ).json()
    );
    const accData = unwrap<{ session: { id: string } }>(
      await (
        await request.post(
          `${API_URL}/api/v1/games/invitations/${invData.invitation.id}/respond`,
          {
            headers: { Authorization: `Bearer ${p2Auth.accessToken}` },
            data: { action: 'ACCEPT' },
          }
        )
      ).json()
    );
    const sessionId = accData.session.id;

    const ctx1 = await browser.newContext();
    const ctx2 = await browser.newContext();
    await ctx1.addInitScript(({ accessToken, refreshToken }) => {
      window.sessionStorage.setItem('meetnow_access_token', accessToken);
      window.sessionStorage.setItem('meetnow_refresh_token', refreshToken);
    }, p1Auth);
    await ctx2.addInitScript(({ accessToken, refreshToken }) => {
      window.sessionStorage.setItem('meetnow_access_token', accessToken);
      window.sessionStorage.setItem('meetnow_refresh_token', refreshToken);
    }, p2Auth);

    const page1 = await ctx1.newPage();
    const page2 = await ctx2.newPage();

    await page1.goto(`${FRONTEND_URL}/play/lobby/${sessionId}`);
    await page2.goto(`${FRONTEND_URL}/play/lobby/${sessionId}`);
    await expect(page1.getByTestId('dice-setup-panel')).toBeVisible({ timeout: 15000 });
    await expect(page2.getByTestId('dice-setup-panel')).toBeVisible({ timeout: 15000 });

    await page1.getByRole('button', { name: "I'm Ready" }).click();
    await page2.getByRole('button', { name: "I'm Ready" }).click();

    await expect(page1.getByTestId('dice-roll-btn')).toBeVisible({ timeout: 15000 });
    await expect(page2.getByTestId('dice-roll-btn')).toBeVisible({ timeout: 15000 });

    await page1.getByTestId('dice-roll-btn').click();
    await page2.getByTestId('dice-roll-btn').click();

    await expect(page1.getByTestId('dice-my-cup')).toBeVisible({ timeout: 15000 });
    const diceBeforeReload = await page1.getByTestId('dice-my-cup').innerText();

    // Verify reload preserves exact private dice values without reroll
    await page1.reload();
    await expect(page1.getByTestId('dice-board')).toBeVisible({ timeout: 15000 });
    const diceAfterReload = await page1.getByTestId('dice-my-cup').innerText();
    expect(diceAfterReload).toBe(diceBeforeReload);

    // Host places opening bid 2 x 4
    await page1.getByTestId('dice-count-2').click();
    await page1.getByTestId('dice-face-4').click();
    await page1.getByTestId('dice-raise-bid-btn').click();

    // Guest sees bid and challenges
    await expect(page2.getByTestId('dice-current-bid')).toContainText('2 × 4', {
      timeout: 15000,
    });
    await page2.getByTestId('dice-challenge-btn').click();

    // Both reach result with Reveal prompt — winner must remain hidden until Reveal
    await expect(page1.getByTestId('dice-reveal-btn')).toBeVisible({ timeout: 15000 });
    await expect(page2.getByTestId('dice-reveal-btn')).toBeVisible({ timeout: 15000 });
    await expect(page1.getByText('You Won!')).toHaveCount(0);
    await expect(page1.getByText('Match Won!')).toHaveCount(0);

    await page1.getByTestId('dice-reveal-btn').click();
    await page2.getByTestId('dice-reveal-btn').click();

    await expect(page1.getByTestId('dice-result-card')).toBeVisible({ timeout: 10000 });
    await expect(page2.getByTestId('dice-result-card')).toBeVisible({ timeout: 10000 });
    await expect(page1.getByTestId('dice-result-card')).toContainText('For fun only');

    await ctx1.close();
    await ctx2.close();
  });
});
