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

test.describe('Release 2 Phase 6 — Reaction Duel Two-User E2E (G65)', () => {
  test('setup, false start penalty, GO cue reaction, 3-win result, and mutual rematch reset', async ({
    browser,
    request,
  }) => {
    const health = await request.get(`${API_URL}/health`).catch(() => null);
    test.skip(
      !health || !health.ok(),
      `Backend not running at ${API_URL}; start backend + Expo web to run live E2E.`
    );

    const p1Auth = await authenticatePhoneUser(request, process.env.E2E_USER1_PHONE ?? '+919900006601');
    const p2Auth = await authenticatePhoneUser(request, process.env.E2E_USER2_PHONE ?? '+919900006602');

    await Promise.all([
      request.post(`${API_URL}/api/v1/__test/users/${p1Auth.userId}/prepare-eligible`, {
        data: { displayName: 'Duel Host', gender: 'MAN', interestedIn: 'EVERYONE' },
      }),
      request.post(`${API_URL}/api/v1/__test/users/${p2Auth.userId}/prepare-eligible`, {
        data: { displayName: 'Duel Guest', gender: 'WOMAN', interestedIn: 'EVERYONE' },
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
        data: { gameId: 'G65', matchId: match!.id, idempotencyKey: `e2e-g65-${Date.now()}` },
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

    try {
      await p1.goto(`${FRONTEND_URL}/play/lobby/${sessionId}`);
      await p2.goto(`${FRONTEND_URL}/play/lobby/${sessionId}`);
      await expect(p1.getByTestId('duel-setup')).toBeVisible();
      await expect(p2.getByTestId('duel-setup')).toBeVisible();

      await p1.getByRole('button', { name: "I'm Ready" }).click();
      await p2.getByRole('button', { name: "I'm Ready" }).click();
      await p1.waitForURL(/\/play\/session\//);
      await p2.waitForURL(/\/play\/session\//);
      await expect(p1.getByTestId('duel-board')).toBeVisible();
      await expect(p2.getByTestId('duel-board')).toBeVisible();

      // Play 1 genuine two-player GO reaction round first
      await expect(p1.getByTestId('duel-cue-text')).toHaveText('GO!', { timeout: 10000 });
      await expect(p2.getByTestId('duel-cue-text')).toHaveText('GO!', { timeout: 5000 });
      await p1.getByTestId('duel-tap-btn').click();
      await p1.waitForTimeout(120);
      await p2.getByTestId('duel-tap-btn').click();
      await p1.waitForTimeout(2100);

      // Finish match with false-start rounds until either player reaches 3 wins
      for (let i = 0; i < 4; i++) {
        if (p1.url().includes('/play/result/')) break;
        await expect(p1.getByTestId('duel-tap-btn')).toBeEnabled({ timeout: 10000 });
        await p1.getByTestId('duel-tap-btn').click();
        await p1.waitForTimeout(2100);
      }

      await p1.waitForURL(new RegExp(`/play/result/${sessionId}`), { timeout: 25000 });
      await p2.waitForURL(new RegExp(`/play/result/${sessionId}`), { timeout: 25000 });
      await expect(p1.getByTestId('duel-result-box')).toBeVisible();
      await expect(p2.getByTestId('duel-result-box')).toBeVisible();
      await expect(p2.getByText('You Won!', { exact: true })).toBeVisible();
      await expect(p1.getByText('Match Won!', { exact: true })).toBeVisible();

      // Mutual rematch resets scores to 0-0 and round to 1
      await p1.getByRole('button', { name: 'Rematch' }).click();
      await p2.getByRole('button', { name: 'Accept Rematch' }).click();
      await p1.waitForURL(/\/play\/lobby\//);
      await p2.waitForURL(/\/play\/lobby\//);
      const rematchId = new URL(p1.url()).pathname.split('/').pop()!;
      expect(rematchId).not.toBe(sessionId);

      const rematchSnap = unwrap<{
        session: { publicState?: { duel?: { scores?: Record<string, number>; roundNumber?: number } } };
      }>(
        await (
          await request.get(`${API_URL}/api/v1/games/${rematchId}`, {
            headers: { Authorization: `Bearer ${p1Auth.accessToken}` },
          })
        ).json()
      );
      expect(rematchSnap.session.publicState?.duel?.scores?.[p1Auth.userId]).toBe(0);
      expect(rematchSnap.session.publicState?.duel?.scores?.[p2Auth.userId]).toBe(0);
      expect(rematchSnap.session.publicState?.duel?.roundNumber).toBe(1);

      // Complete readiness in rematch lobby and verify fresh GO cue fires automatically
      await p1.getByRole('button', { name: "I'm Ready" }).click();
      await p2.getByRole('button', { name: "I'm Ready" }).click();
      await p1.waitForURL(new RegExp(`/play/session/${rematchId}`));
      await p2.waitForURL(new RegExp(`/play/session/${rematchId}`));
      await expect(p1.getByTestId('duel-cue-text')).toHaveText('GO!', { timeout: 10000 });
      await expect(p2.getByTestId('duel-cue-text')).toHaveText('GO!', { timeout: 5000 });
      await p1.getByTestId('duel-tap-btn').click();
      await p1.waitForTimeout(120);
      await p2.getByTestId('duel-tap-btn').click();
      await expect(p1.getByTestId('duel-cue-text')).not.toHaveText('GO!', { timeout: 5000 });
      const rematchAfterRound = unwrap<{
        session: { publicState?: { duel?: { scores?: Record<string, number>; history?: unknown[] } } };
      }>(
        await (
          await request.get(`${API_URL}/api/v1/games/${rematchId}`, {
            headers: { Authorization: `Bearer ${p1Auth.accessToken}` },
          })
        ).json()
      );
      const scored = rematchAfterRound.session.publicState?.duel;
      expect(scored?.history?.[0]).toMatchObject({
        outcome: 'WIN', winnerId: p1Auth.userId, reason: 'FASTER_REACTION',
      });
      expect(scored?.scores?.[p1Auth.userId]).toBe(1);
      expect(scored?.scores?.[p2Auth.userId]).toBe(0);
    } finally {
      await ctx1.close();
      await ctx2.close();
    }
  });
});
