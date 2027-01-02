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

test.describe('Release 2 Phase 9 — Four in a Row Two-User E2E (G68)', () => {
  test('power selection, alternating drops, winning line, and result screen', async ({
    browser,
    request,
  }) => {
    test.setTimeout(90000);
    const health = await request.get(`${API_URL}/health`).catch(() => null);
    test.skip(
      !health || !health.ok(),
      `Backend not running at ${API_URL}; start backend + Expo web to run live E2E.`
    );

    const p1Auth = await authenticatePhoneUser(request, process.env.E2E_USER1_PHONE ?? '+919900009901');
    const p2Auth = await authenticatePhoneUser(request, process.env.E2E_USER2_PHONE ?? '+919900009902');

    await Promise.all([
      request.post(`${API_URL}/api/v1/__test/users/${p1Auth.userId}/prepare-eligible`, {
        data: { displayName: 'Four Host', gender: 'MAN', interestedIn: 'EVERYONE' },
      }),
      request.post(`${API_URL}/api/v1/__test/users/${p2Auth.userId}/prepare-eligible`, {
        data: { displayName: 'Four Guest', gender: 'WOMAN', interestedIn: 'EVERYONE' },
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
          data: { gameId: 'G68', matchId: match!.id, idempotencyKey: `e2e-g68-${Date.now()}` },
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
      await expect(p1.getByTestId('four-setup')).toBeVisible();
      await expect(p2.getByTestId('four-setup')).toBeVisible();

      await p1.getByTestId('four-power-block-btn').click();
      await p1.getByRole('button', { name: "I'm Ready" }).click();
      await expect(p1.getByText(/Waiting for Match .*Tap to Unready/)).toBeVisible();
      await p1.reload();
      await expect(p1.getByTestId('four-power-block-btn')).toHaveAttribute('aria-checked', 'true');
      await expect(p1.getByText(/Waiting for Match .*Tap to Unready/)).toBeVisible();
      await p2.getByTestId('four-power-remove-btn').click();
      await p2.getByRole('button', { name: "I'm Ready" }).click();

      await p1.waitForURL(/\/play\/session\//);
      await p2.waitForURL(/\/play\/session\//);
      await expect(p1.getByTestId('four-board')).toBeVisible();
      await expect(p2.getByTestId('four-board')).toBeVisible();

      // Use both powers, then verify the block expires after one opposing turn.
      await p1.getByTestId('four-col-0').click();
      await p2.getByTestId('four-power-toggle-btn').click();
      await p2.getByTestId('four-cell-5-0').click();
      await p1.getByTestId('four-power-toggle-btn').click();
      await p1.getByTestId('four-col-2').click();
      await expect(p2.getByTestId('four-blocked-notice')).toBeVisible();
      await expect(p2.getByTestId('four-col-2')).toBeDisabled();
      await p2.getByTestId('four-col-1').click();
      await p1.getByTestId('four-col-0').click();
      await expect(p2.getByTestId('four-col-2')).toBeEnabled();
      await expect(p2.getByTestId('four-power-toggle-btn')).toBeDisabled();
      for (const col of [3, 4, 3]) {
        await p2.getByTestId('four-col-' + col).click();
        await p1.getByTestId('four-col-0').click();
      }

      await expect(p1.getByTestId('four-result-box')).toBeVisible({ timeout: 10000 });
      await expect(p2.getByTestId('four-result-box')).toBeVisible({ timeout: 10000 });
      for (const page of [p1, p2]) {
        await expect(page.getByTestId(/^four-win-cell-/)).toHaveCount(4);
        await expect(page.getByRole('button', { name: 'Finish', exact: true })).toBeVisible();
      }
    } finally {
      await ctx1.close();
      await ctx2.close();
    }
  });
});
