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

test.describe('Release 2 Phase 10 — Hidden Treasure Grid Two-User E2E (G69)', () => {
  test('hide 3 cups, lock both grids, keep positions private, alternate searches, and win', async ({
    browser,
    request,
  }) => {
    test.setTimeout(90000);
    const health = await request.get(`${API_URL}/health`).catch(() => null);
    test.skip(
      !health || !health.ok(),
      `Backend not running at ${API_URL}; start backend + Expo web to run live E2E.`
    );

    const p1Auth = await authenticatePhoneUser(request, process.env.E2E_USER1_PHONE ?? '+919900010001');
    const p2Auth = await authenticatePhoneUser(request, process.env.E2E_USER2_PHONE ?? '+919900010002');

    await Promise.all([
      request.post(`${API_URL}/api/v1/__test/users/${p1Auth.userId}/prepare-eligible`, {
        data: { displayName: 'Treasure Host', gender: 'MAN', interestedIn: 'EVERYONE' },
      }),
      request.post(`${API_URL}/api/v1/__test/users/${p2Auth.userId}/prepare-eligible`, {
        data: { displayName: 'Treasure Guest', gender: 'WOMAN', interestedIn: 'EVERYONE' },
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
          data: { gameId: 'G69', matchId: match!.id, idempotencyKey: `e2e-g69-${Date.now()}` },
        })
      ).json()
    );
    const accData = unwrap<{ session: { id: string } }>(
      await (
        await request.post(`${API_URL}/api/v1/games/invitations/${invData.invitation.id}/respond`, {
          headers: { Authorization: `Bearer ${p2Auth.accessToken}` },
          data: { action: 'ACCEPT' },
        })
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

    const p1 = await ctx1.newPage();
    const p2 = await ctx2.newPage();

    try {
      await p1.goto(`${FRONTEND_URL}/play/lobby/${sessionId}`);
      await p2.goto(`${FRONTEND_URL}/play/lobby/${sessionId}`);
      await p1.getByRole('button', { name: "I'm Ready" }).click();
      await p2.getByRole('button', { name: "I'm Ready" }).click();
      await p1.waitForURL(/\/play\/session\//);
      await p2.waitForURL(/\/play\/session\//);

      await expect(p1.getByTestId('treasure-setup')).toBeVisible();
      await expect(p2.getByTestId('treasure-setup')).toBeVisible();

      // Both players hide 3 cups and lock grids
      await p1.getByTestId('treasure-hide-0-0').click();
      await p1.getByTestId('treasure-hide-1-1').click();
      await p1.getByTestId('treasure-hide-2-2').click();
      await p1.getByTestId('treasure-lock-btn').click();

      await p2.getByTestId('treasure-hide-0-1').click();
      await p2.getByTestId('treasure-hide-0-2').click();
      await p2.getByTestId('treasure-hide-0-3').click();
      await p2.getByTestId('treasure-lock-btn').click();

      await expect(p1.getByTestId('treasure-board')).toBeVisible({ timeout: 5000 });
      await expect(p2.getByTestId('treasure-board')).toBeVisible({ timeout: 5000 });

      // Return from chat after a reload and resume the same asynchronous game.
      await p2.getByText('Open Chat', { exact: true }).click();
      const play = p2.getByLabel('Play Together');
      await expect(play).toBeVisible();
      await expect(p1.getByTestId('treasure-turn-badge')).toContainText('Your turn');
      await p1.getByTestId('treasure-search-0-1').click();
      const alert = p2.getByTestId('game-turn-banner');
      await expect(alert).toBeVisible();
      await p2.reload();
      await expect(alert).toBeVisible();
      await play.click();
      await p2.getByTestId('resume-active-game-G69').click();
      await expect(p2.getByTestId('treasure-turn-badge')).toContainText('Your turn');
      expect(p2.url().endsWith(sessionId)).toBeTruthy();
      await p2.getByTestId('treasure-search-3-3').click();
      await expect(p1.getByTestId('treasure-turn-badge')).toContainText('Your turn');
      await p2.goBack();
      await expect(play).toBeVisible();
      await expect(alert).toBeHidden();
      await play.click();
      await p2.getByTestId('resume-active-game-G69').click();
      await expect(p2.getByTestId('treasure-board')).toBeVisible();

      const steps: Array<{ page: typeof p1; cell: string }> = [
        { page: p1, cell: 'treasure-search-0-2' },
        { page: p2, cell: 'treasure-search-3-2' },
        { page: p1, cell: 'treasure-search-0-3' },
      ];
      for (const step of steps) {
        await expect(step.page.getByTestId('treasure-turn-badge')).toContainText('Your turn', {
          timeout: 5000,
        });
        await expect(step.page.getByTestId(step.cell)).toBeEnabled({ timeout: 5000 });
        await step.page.getByTestId(step.cell).click();
      }

      await expect(p1.getByTestId('treasure-result-box')).toBeVisible({ timeout: 10000 });
      await expect(p2.getByTestId('treasure-result-box')).toBeVisible({ timeout: 10000 });
    } finally {
      await ctx1.close();
      await ctx2.close();
    }
  });
});
