import { test, expect, type APIRequestContext } from '@playwright/test';

const FRONTEND_URL = process.env.E2E_FRONTEND_URL ?? 'http://localhost:8081';
const API_URL = process.env.E2E_API_URL ?? 'http://localhost:4000';

interface AuthSession {
  accessToken: string;
  refreshToken: string;
  userId: string;
}

function unwrap<T>(json: any): T {
  return (json && typeof json === 'object' && 'data' in json ? json.data : json) as T;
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

test.describe('Release 2 Phase 7 — Speed Draw & Guess Two-User E2E (G66)', () => {
  test('setup, secret word privacy, artist stroke, correct guess, and role swap', async ({
    browser,
    request,
  }) => {
    test.setTimeout(90000);
    const health = await request.get(`${API_URL}/health`).catch(() => null);
    test.skip(
      !health || !health.ok(),
      `Backend not running at ${API_URL}; start backend + Expo web to run live E2E.`
    );

    const p1Auth = await authenticatePhoneUser(request, process.env.E2E_USER1_PHONE ?? '+919900007701');
    const p2Auth = await authenticatePhoneUser(request, process.env.E2E_USER2_PHONE ?? '+919900007702');

    await Promise.all([
      request.post(`${API_URL}/api/v1/__test/users/${p1Auth.userId}/prepare-eligible`, {
        data: { displayName: 'Draw Host', gender: 'MAN', interestedIn: 'EVERYONE' },
      }),
      request.post(`${API_URL}/api/v1/__test/users/${p2Auth.userId}/prepare-eligible`, {
        data: { displayName: 'Draw Guest', gender: 'WOMAN', interestedIn: 'EVERYONE' },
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
      const m2 = unwrap<{ activeMatches?: Array<{ id: string; peer: { id: string } }> }>(
        await (await request.get(`${API_URL}/api/v1/matches`, {
          headers: { Authorization: `Bearer ${p1Auth.accessToken}` },
        })).json()
      );
      match = m2.activeMatches?.find((m) => m.peer.id === p2Auth.userId);
    }
    expect(match).toBeTruthy();

    const invData = unwrap<{ invitation: { id: string } }>(
      await (await request.post(`${API_URL}/api/v1/games/invitations`, {
        headers: { Authorization: `Bearer ${p1Auth.accessToken}` },
        data: { gameId: 'G66', matchId: match!.id, idempotencyKey: `e2e-g66-${Date.now()}` },
      })).json()
    );
    const accData = unwrap<{ session: { id: string } }>(
      await (await request.post(`${API_URL}/api/v1/games/invitations/${invData.invitation.id}/respond`, {
        headers: { Authorization: `Bearer ${p2Auth.accessToken}` },
        data: { action: 'ACCEPT' },
      })).json()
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
    let syncFrames = 0;
    let promptExposed = false;
    p2.on('websocket', (socket) => {
      socket.on('framereceived', ({ payload }) => {
        const frame = payload.toString();
        if (frame.includes('game:state_sync')) syncFrames++;
        if (frame.includes('"secretWord"')) promptExposed = true;
      });
    });

    try {
      await p1.goto(`${FRONTEND_URL}/play/lobby/${sessionId}`);
      await p2.goto(`${FRONTEND_URL}/play/lobby/${sessionId}`);
      await expect(p1.getByTestId('draw-setup')).toBeVisible();
      await expect(p2.getByTestId('draw-setup')).toBeVisible();

      await p1.getByRole('button', { name: "I'm Ready" }).click();
      await p2.getByRole('button', { name: "I'm Ready" }).click();
      await p1.waitForURL(/\/play\/session\//);
      await p2.waitForURL(/\/play\/session\//);
      await expect(p1.getByTestId('draw-board')).toBeVisible();
      await expect(p2.getByTestId('draw-board')).toBeVisible();

      // Artist sees secret word; guesser does NOT
      await expect(p1.getByTestId('draw-secret-word')).toBeVisible();
      await expect(p2.getByTestId('draw-secret-word')).toHaveCount(0);

      // Artist draws a real stroke on the canvas
      const canvasBox = await p1.getByTestId('draw-canvas').boundingBox();
      expect(canvasBox).toBeTruthy();
      await p1.mouse.move(canvasBox!.x + 40, canvasBox!.y + 40);
      await p1.mouse.down();
      await p1.mouse.move(canvasBox!.x + 140, canvasBox!.y + 120, { steps: 6 });
      await p1.mouse.up();

      // Guesser sees the remote stroke rendered live on their canvas
      await expect(p2.locator('[data-testid="draw-canvas"] svg polyline').first()).toBeVisible({
        timeout: 5000,
      });

      const artistApi = unwrap<{ privateState?: { secretWord?: string } }>(
        await (await request.get(`${API_URL}/api/v1/games/${sessionId}`, {
          headers: { Authorization: `Bearer ${p1Auth.accessToken}` },
        })).json()
      );
      const guesserApi = unwrap<{ privateState?: { secretWord?: string } }>(
        await (await request.get(`${API_URL}/api/v1/games/${sessionId}`, {
          headers: { Authorization: `Bearer ${p2Auth.accessToken}` },
        })).json()
      );
      expect(artistApi.privateState?.secretWord).toBeTruthy();
      expect(guesserApi.privateState?.secretWord).toBeUndefined();
      await expect.poll(() => syncFrames).toBeGreaterThan(0);
      expect(promptExposed).toBe(false);

      // Failed-action recovery: simulate one aborted guess POST and verify input text is preserved
      let failOnce = true;
      await p2.route(`**/api/v1/games/${sessionId}/make-move`, async (route) => {
        if (failOnce && route.request().postData()?.includes('GUESS')) {
          failOnce = false;
          await route.abort();
          return;
        }
        await route.continue();
      });
      await p2.getByTestId('draw-guess-input').fill(artistApi.privateState!.secretWord!);
      await p2.getByTestId('draw-guess-btn').click();
      await expect(p2.getByTestId('draw-error')).toBeVisible();
      expect(failOnce).toBe(false);
      await expect(p2.getByTestId('draw-guess-input')).toHaveValue(
        artistApi.privateState!.secretWord!,
        { timeout: 5000 }
      );
      await p2.unroute(`**/api/v1/games/${sessionId}/make-move`);

      // Retry guess -> turn resolves, reveal box & Switch Roles appear
      await p2.getByTestId('draw-guess-btn').click();
      await expect(p1.getByTestId('draw-reveal-box')).toBeVisible({ timeout: 5000 });
      await expect(p2.getByTestId('draw-reveal-box')).toBeVisible({ timeout: 5000 });

      // Complete remaining turns (default 4-turn game: T1=p1, T2=p2, T3=p1, T4=p2)
      await p1.getByTestId('draw-switch-roles-btn').click();
      const remainingTurns = [
        { artistPage: p2, guesserPage: p1, artistAuth: p2Auth, guesserAuth: p1Auth, isFinal: false },
        { artistPage: p1, guesserPage: p2, artistAuth: p1Auth, guesserAuth: p2Auth, isFinal: false },
        { artistPage: p2, guesserPage: p1, artistAuth: p2Auth, guesserAuth: p1Auth, isFinal: true },
      ];
      for (const turn of remainingTurns) {
        await expect(turn.artistPage.getByTestId('draw-secret-word')).toBeVisible({ timeout: 5000 });
        await expect(turn.guesserPage.getByTestId('draw-secret-word')).toHaveCount(0);
        const tArtistApi = unwrap<{ privateState?: { secretWord?: string } }>(
          await (await request.get(`${API_URL}/api/v1/games/${sessionId}`, {
            headers: { Authorization: `Bearer ${turn.artistAuth.accessToken}` },
          })).json()
        );
        const tGuesserApi = unwrap<{ privateState?: { secretWord?: string } }>(
          await (await request.get(`${API_URL}/api/v1/games/${sessionId}`, {
            headers: { Authorization: `Bearer ${turn.guesserAuth.accessToken}` },
          })).json()
        );
        expect(tArtistApi.privateState?.secretWord).toBeTruthy();
        expect(tGuesserApi.privateState?.secretWord).toBeUndefined();

        await turn.guesserPage.getByTestId('draw-guess-input').fill(tArtistApi.privateState!.secretWord!);
        await turn.guesserPage.getByTestId('draw-guess-btn').click();
        if (turn.isFinal) {
          await expect(p1.getByTestId('draw-result-box')).toBeVisible({ timeout: 10000 });
          await expect(p2.getByTestId('draw-result-box')).toBeVisible({ timeout: 10000 });
          for (const page of [p1, p2]) {
            const result = page.getByTestId('draw-result-box');
            await expect(result.getByText('2 pts', { exact: true })).toHaveCount(2);
            await expect(result.getByText('Guessed', { exact: true })).toHaveCount(4);
          }
        } else {
          await expect(p1.getByTestId('draw-reveal-box')).toBeVisible({ timeout: 5000 });
          await expect(p2.getByTestId('draw-reveal-box')).toBeVisible({ timeout: 5000 });
          await turn.artistPage.getByTestId('draw-switch-roles-btn').click();
        }
      }

      // Mutual rematch with delayed readiness -> fresh ~20s timer after both players ready
      await p1.getByRole('button', { name: 'Rematch', exact: true }).click();
      await p2.getByRole('button', { name: 'Accept Rematch', exact: true }).click();
      await p1.waitForURL(/\/play\/lobby\//, { timeout: 10000 });
      await p2.waitForURL(/\/play\/lobby\//, { timeout: 10000 });
      await expect(p1.getByTestId('draw-setup')).toBeVisible();
      await p1.getByRole('button', { name: "I'm Ready" }).click();
      // Wait beyond a full turn to catch timers accidentally started in the lobby.
      await p2.waitForTimeout(21000);
      await p2.getByRole('button', { name: "I'm Ready" }).click();
      await p1.waitForURL(/\/play\/session\//, { timeout: 10000 });
      await p2.waitForURL(/\/play\/session\//, { timeout: 10000 });
      await expect(p1.getByTestId('draw-secret-word')).toBeVisible();
      const timerText = await p1.getByTestId('draw-timer').textContent();
      const secs = parseInt((timerText ?? '0').replace(/\D/g, ''), 10);
      expect(secs).toBeGreaterThanOrEqual(17);
    } finally {
      await ctx1.close();
      await ctx2.close();
    }
  });
});
