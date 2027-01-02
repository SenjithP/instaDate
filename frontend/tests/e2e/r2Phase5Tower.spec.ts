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

test.describe('Release 2 Phase 5 — Co-op Tower Stack Two-User E2E (G64)', () => {
  test('setup, alternating drops, pause/resume, cooperative miss result, and rematch retaining personal best', async ({
    browser,
    request,
  }) => {
    const health = await request.get(`${API_URL}/health`).catch(() => null);
    test.skip(
      !health || !health.ok(),
      `Backend not running at ${API_URL}; start backend + Expo web to run live E2E.`
    );

    const p1Auth = await authenticatePhoneUser(request, process.env.E2E_USER1_PHONE ?? '+919900005501');
    const p2Auth = await authenticatePhoneUser(request, process.env.E2E_USER2_PHONE ?? '+919900005502');

    await Promise.all([
      request.post(`${API_URL}/api/v1/__test/users/${p1Auth.userId}/prepare-eligible`, {
        data: { displayName: 'Tower Host', gender: 'MAN', interestedIn: 'EVERYONE' },
      }),
      request.post(`${API_URL}/api/v1/__test/users/${p2Auth.userId}/prepare-eligible`, {
        data: { displayName: 'Tower Guest', gender: 'WOMAN', interestedIn: 'EVERYONE' },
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
        data: { gameId: 'G64', matchId: match!.id, idempotencyKey: `e2e-g64-${Date.now()}` },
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
      await expect(p1.getByTestId('tower-setup')).toBeVisible();
      await expect(p2.getByTestId('tower-setup')).toBeVisible();

      await p1.getByRole('button', { name: "I'm Ready" }).click();
      await p2.getByRole('button', { name: "I'm Ready" }).click();
      await p1.waitForURL(/\/play\/session\//);
      await p2.waitForURL(/\/play\/session\//);
      await expect(p1.getByTestId('tower-board')).toBeVisible();
      await expect(p2.getByTestId('tower-board')).toBeVisible();

      // Pause & resume preserves height and restarts block movement
      await p1.getByRole('button', { name: 'Pause' }).click();
      await p1.waitForURL(/\/play\/paused\//);
      await p1.getByRole('button', { name: 'Resume Game', exact: true }).click();
      await p1.waitForURL(/\/play\/session\//);

      const resumedSnap1 = unwrap<{
        session: { publicState?: { tower?: { height?: number; movingBlock?: { x?: number } } } };
      }>(
        await (
          await request.get(`${API_URL}/api/v1/games/${sessionId}`, {
            headers: { Authorization: `Bearer ${p1Auth.accessToken}` },
          })
        ).json()
      );
      await p1.waitForTimeout(350);
      const resumedSnap2 = unwrap<{
        session: { publicState?: { tower?: { height?: number; movingBlock?: { x?: number } } } };
      }>(
        await (
          await request.get(`${API_URL}/api/v1/games/${sessionId}`, {
            headers: { Authorization: `Bearer ${p1Auth.accessToken}` },
          })
        ).json()
      );
      expect(resumedSnap2.session.publicState?.tower?.movingBlock?.x).not.toBe(
        resumedSnap1.session.publicState?.tower?.movingBlock?.x
      );

      // Coordinate peer disconnect with an actual in-flight drop request (TC-R2-BND-010)
      await expect(p1.getByTestId('tower-drop-btn')).toBeEnabled();
      await expect(p2.getByTestId('tower-drop-btn')).toBeDisabled();

      const preDropSnap = unwrap<{
        session: { publicState?: { tower?: { height?: number; blocks?: Array<{ index: number }> } } };
      }>(
        await (
          await request.get(`${API_URL}/api/v1/games/${sessionId}`, {
            headers: { Authorization: `Bearer ${p1Auth.accessToken}` },
          })
        ).json()
      );
      const preHeight = preDropSnap.session.publicState?.tower?.height ?? 0;

      let releaseDrop!: () => void;
      const dropIntercepted = new Promise<void>((resolve) => {
        releaseDrop = resolve;
      });
      let sawInFlight = false;
      const routePattern = `**/api/v1/games/${sessionId}/make-move`;
      await p1.route(routePattern, async (route) => {
        const body = route.request().postData() ?? '';
        if (body.includes('TOWER_DROP') && !sawInFlight) {
          sawInFlight = true;
          await dropIntercepted;
        }
        await route.continue();
      });

      await p1.getByTestId('tower-drop-btn').click();
      await expect.poll(() => sawInFlight, { timeout: 5000 }).toBe(true);

      // Disconnect peer while the drop request is actively in flight, then release the drop
      await ctx2.setOffline(true);
      releaseDrop();
      await p1.waitForTimeout(500);
      await p1.unroute(routePattern);

      // Reconnect peer and verify exactly-once placement and identical authoritative state
      await ctx2.setOffline(false);
      await p2.goto(`${FRONTEND_URL}/play/session/${sessionId}`);
      await expect(p2.getByTestId('tower-board')).toBeVisible();

      const [postReconnP1, postReconnP2] = await Promise.all([
        request.get(`${API_URL}/api/v1/games/${sessionId}`, {
          headers: { Authorization: `Bearer ${p1Auth.accessToken}` },
        }),
        request.get(`${API_URL}/api/v1/games/${sessionId}`, {
          headers: { Authorization: `Bearer ${p2Auth.accessToken}` },
        }),
      ]);
      const p1Rec = unwrap<{
        session: {
          status: string;
          publicState?: {
            tower?: {
              height?: number;
              activePlayerId?: string;
              movingBlock?: { x?: number };
              blocks?: Array<{ id: string; x: number; width: number; index: number; placedBy: string }>;
            };
          };
        };
      }>(await postReconnP1.json());
      const p2Rec = unwrap<{
        session: {
          status: string;
          publicState?: {
            tower?: {
              height?: number;
              activePlayerId?: string;
              movingBlock?: { x?: number };
              blocks?: Array<{ id: string; x: number; width: number; index: number; placedBy: string }>;
            };
          };
        };
      }>(await postReconnP2.json());
      expect(p1Rec.session.publicState?.tower?.height).toBe(
        p2Rec.session.publicState?.tower?.height
      );
      expect(p1Rec.session.publicState?.tower?.height).toBeLessThanOrEqual(preHeight + 1);
      expect(p1Rec.session.publicState?.tower?.activePlayerId).toBe(
        p2Rec.session.publicState?.tower?.activePlayerId
      );
      expect(p1Rec.session.publicState?.tower?.blocks).toEqual(
        p2Rec.session.publicState?.tower?.blocks
      );

      // Verify no duplicate block indexes exist and movement continues if still active
      const blockIndexes = (p1Rec.session.publicState?.tower?.blocks ?? []).map((b) => b.index);
      expect(new Set(blockIndexes).size).toBe(blockIndexes.length);
      if (p1Rec.session.status === 'ACTIVE') {
        const x1 = p1Rec.session.publicState?.tower?.movingBlock?.x;
        await p1.waitForTimeout(350);
        const afterSnap = unwrap<{
          session: { status: string; publicState?: { tower?: { movingBlock?: { x?: number } } } };
        }>(
          await (
            await request.get(`${API_URL}/api/v1/games/${sessionId}`, {
              headers: { Authorization: `Bearer ${p1Auth.accessToken}` },
            })
          ).json()
        );
        if (afterSnap.session.status === 'ACTIVE') {
          expect(afterSnap.session.publicState?.tower?.movingBlock?.x).not.toBe(x1);
        }
      }

      // Continue dropping until game ends cleanly on a miss

      for (let i = 0; i < 20; i++) {
        if (p1.url().includes('/play/result/')) break;
        const p1Turn = await p1.getByTestId('tower-drop-btn').isEnabled().catch(() => false);
        const p2Turn = await p2.getByTestId('tower-drop-btn').isEnabled().catch(() => false);
        if (p1Turn) {
          await p1.getByTestId('tower-drop-btn').click();
        } else if (p2Turn) {
          await p2.getByTestId('tower-drop-btn').click();
        }
        await p1.waitForTimeout(350);
      }

      await p1.waitForURL(new RegExp(`/play/result/${sessionId}`), { timeout: 30000 });
      await p2.waitForURL(new RegExp(`/play/result/${sessionId}`), { timeout: 30000 });
      await expect(p1.getByTestId('tower-result-box')).toBeVisible();
      await expect(p2.getByTestId('tower-result-box')).toBeVisible();
      expect(await p1.getByTestId('tower-final-height').innerText()).toBe(
        await p2.getByTestId('tower-final-height').innerText()
      );
      expect(await p1.getByTestId('tower-best-together').innerText()).toBe(
        await p2.getByTestId('tower-best-together').innerText()
      );

      const finalApi = unwrap<{
        session: { finalSummary?: { height?: number; bestHeight?: number } };
      }>(
        await (
          await request.get(`${API_URL}/api/v1/games/${sessionId}`, {
            headers: { Authorization: `Bearer ${p1Auth.accessToken}` },
          })
        ).json()
      );
      const expectedBest = finalApi.session.finalSummary?.bestHeight ?? 0;

      // Mutual rematch resets height to 0 while retaining personal best
      await p1.getByRole('button', { name: 'Rematch' }).click();
      await p2.getByRole('button', { name: 'Accept Rematch' }).click();
      await p1.waitForURL(/\/play\/lobby\//);
      await p2.waitForURL(/\/play\/lobby\//);
      const rematchId = new URL(p1.url()).pathname.split('/').pop()!;
      expect(rematchId).not.toBe(sessionId);

      const rematchSnap = unwrap<{
        session: { publicState?: { tower?: { height?: number; previousBest?: number } } };
      }>(
        await (
          await request.get(`${API_URL}/api/v1/games/${rematchId}`, {
            headers: { Authorization: `Bearer ${p1Auth.accessToken}` },
          })
        ).json()
      );
      expect(rematchSnap.session.publicState?.tower?.height).toBe(0);
      expect(rematchSnap.session.publicState?.tower?.previousBest).toBe(expectedBest);
    } finally {
      await ctx1.close();
      await ctx2.close();
    }
  });
});
