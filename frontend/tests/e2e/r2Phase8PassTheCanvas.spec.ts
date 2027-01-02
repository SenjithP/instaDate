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

test.describe('Release 2 Phase 8 — Pass-the-Canvas Two-User E2E (G67)', () => {
  test('setup, live top lock sync, hidden top half, bottom marks-only draw, reveal, and mutual save to chat', async ({
    browser,
    request,
  }) => {
    test.setTimeout(90000);
    const health = await request.get(`${API_URL}/health`).catch(() => null);
    test.skip(
      !health || !health.ok(),
      `Backend not running at ${API_URL}; start backend + Expo web to run live E2E.`
    );

    const p1Auth = await authenticatePhoneUser(request, process.env.E2E_USER1_PHONE ?? '+919900008801');
    const p2Auth = await authenticatePhoneUser(request, process.env.E2E_USER2_PHONE ?? '+919900008802');

    await Promise.all([
      request.post(`${API_URL}/api/v1/__test/users/${p1Auth.userId}/prepare-eligible`, {
        data: { displayName: 'Canvas Top', gender: 'MAN', interestedIn: 'EVERYONE' },
      }),
      request.post(`${API_URL}/api/v1/__test/users/${p2Auth.userId}/prepare-eligible`, {
        data: { displayName: 'Canvas Bottom', gender: 'WOMAN', interestedIn: 'EVERYONE' },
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
          data: { gameId: 'G67', matchId: match!.id, idempotencyKey: `e2e-g67-${Date.now()}` },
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

    const ctx1 = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const ctx2 = await browser.newContext({ viewport: { width: 430, height: 932 } });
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
      await expect(p1.getByTestId('canvas-setup')).toBeVisible();
      await expect(p2.getByTestId('canvas-setup')).toBeVisible();

      await p1.getByRole('button', { name: "I'm Ready" }).click();
      await p2.getByRole('button', { name: "I'm Ready" }).click();
      await p1.waitForURL(/\/play\/session\//);
      await p2.waitForURL(/\/play\/session\//);

      // Top artist draws head & shoulders and sends half; BOTH screens must auto-update with NO refresh!
      await expect(p1.getByTestId('canvas-top')).toBeVisible();
      await expect(p2.getByTestId('canvas-waiting-top')).toBeVisible();
      const topBox = await p1.getByTestId('canvas-top-surface').boundingBox();
      await p1.mouse.move(topBox!.x + 60, topBox!.y + 40);
      await p1.mouse.down();
      await p1.mouse.move(topBox!.x + 160, topBox!.y + 120, { steps: 5 });
      await p1.mouse.up();
      await p1.getByTestId('canvas-send-top-btn').click();

      await expect(p1.getByTestId('canvas-waiting-bottom')).toBeVisible({ timeout: 5000 });
      await expect(p2.getByTestId('canvas-bottom')).toBeVisible({ timeout: 5000 });

      const preReveal = unwrap<{ session: { publicState: { canvas: { revealedTopStrokes: unknown } } } }>(
        await (
          await request.get(`${API_URL}/api/v1/games/${sessionId}`, {
            headers: { Authorization: `Bearer ${p2Auth.accessToken}` },
          })
        ).json()
      );
      expect(preReveal.session.publicState.canvas.revealedTopStrokes).toBeNull();

      // Bottom artist draws and sends half
      const botBox = await p2.getByTestId('canvas-bottom-surface').boundingBox();
      await p2.mouse.move(botBox!.x + 70, botBox!.y + 30);
      await p2.mouse.down();
      await p2.mouse.move(botBox!.x + 170, botBox!.y + 150, { steps: 5 });
      await p2.mouse.up();
      await p2.getByTestId('canvas-send-bottom-btn').click();

      // Big Reveal & mutual Save to Chat -> actual artwork saved in private chat
      await expect(p1.getByTestId('canvas-reveal-btn')).toBeVisible({ timeout: 5000 });
      await p1.getByTestId('canvas-reveal-btn').click();
      await expect(p1.getByTestId('canvas-combined-frame')).toBeVisible({ timeout: 5000 });
      await expect(p2.getByTestId('canvas-combined-frame')).toBeVisible({ timeout: 5000 });

      await p1.getByTestId('canvas-save-agree-btn').click();
      await p2.getByTestId('canvas-save-agree-btn').click();
      await expect(p1.getByText('Saved to Private Chat!')).toBeVisible({ timeout: 5000 });
      await expect(p2.getByText('Saved to Private Chat!')).toBeVisible({ timeout: 5000 });

      // Both players see the exact single combined artwork inside private chat
      await p1.goto(`${FRONTEND_URL}/chat/${match!.id}`);
      await p2.goto(`${FRONTEND_URL}/chat/${match!.id}`);
      await expect(p1.getByTestId('chat-canvas-artwork')).toHaveCount(1, { timeout: 5000 });
      await expect(p2.getByTestId('chat-canvas-artwork')).toHaveCount(1, { timeout: 5000 });
    } finally {
      await ctx1.close();
      await ctx2.close();
    }
  });
});
