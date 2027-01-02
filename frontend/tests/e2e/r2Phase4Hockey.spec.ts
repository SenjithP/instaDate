import { test, expect, type APIRequestContext } from '@playwright/test';
import { randomUUID } from 'node:crypto';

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
  expect(verifyBody.tokens?.accessToken).toBeTruthy();
  expect(verifyBody.tokens?.refreshToken).toBeTruthy();
  expect(verifyBody.user?.id).toBeTruthy();

  return {
    accessToken: verifyBody.tokens!.accessToken!,
    refreshToken: verifyBody.tokens!.refreshToken!,
    userId: verifyBody.user!.id!,
  };
}

test.describe('Release 2 Phase 4 — Neon Air Hockey Two-User E2E (G63)', () => {
  test('plays warm-up, ready countdown, live controls, reactions, pause/resume, 5-goal result, post-match reactions, and mutual rematch', async ({
    browser,
    request,
  }) => {
    const health = await request.get(`${API_URL}/health`).catch(() => null);
    test.skip(
      !health || !health.ok(),
      `Backend not running at ${API_URL}; start backend + Expo web to run live E2E.`
    );

    const p1Auth = await authenticatePhoneUser(
      request,
      process.env.E2E_USER1_PHONE ?? '+919900004401'
    );
    const p2Auth = await authenticatePhoneUser(
      request,
      process.env.E2E_USER2_PHONE ?? '+919900004402'
    );

    const [prep1, prep2] = await Promise.all([
      request.post(`${API_URL}/api/v1/__test/users/${p1Auth.userId}/prepare-eligible`, {
        data: { displayName: 'Hockey Host', gender: 'MAN', interestedIn: 'EVERYONE' },
      }),
      request.post(`${API_URL}/api/v1/__test/users/${p2Auth.userId}/prepare-eligible`, {
        data: { displayName: 'Hockey Guest', gender: 'WOMAN', interestedIn: 'EVERYONE' },
      }),
    ]);
    expect(prep1.ok()).toBeTruthy();
    expect(prep2.ok()).toBeTruthy();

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

    const preMatchesRes = await request.get(`${API_URL}/api/v1/matches`, {
      headers: { Authorization: `Bearer ${p1Auth.accessToken}` },
    });
    const preMatches = unwrap<{ activeMatches?: Array<{ id: string; peer: { id: string } }> }>(
      await preMatchesRes.json()
    );
    let match = preMatches.activeMatches?.find((m) => m.peer.id === p2Auth.userId);
    if (!match) {
      const iRes = await request.post(`${API_URL}/api/v1/interest`, {
        headers: { Authorization: `Bearer ${p1Auth.accessToken}` },
        data: { toUserId: p2Auth.userId, action: 'INTERESTED' },
      });
      expect(iRes.ok()).toBeTruthy();
      const iBody = unwrap<{ interest?: { id?: string } }>(await iRes.json());
      if (iBody.interest?.id) {
        await request.post(`${API_URL}/api/v1/interest/${iBody.interest.id}/respond`, {
          headers: { Authorization: `Bearer ${p2Auth.accessToken}` },
          data: { action: 'ACCEPT' },
        });
      }
      const mRes = await request.get(`${API_URL}/api/v1/matches`, {
        headers: { Authorization: `Bearer ${p1Auth.accessToken}` },
      });
      const mData = unwrap<{ activeMatches?: Array<{ id: string; peer: { id: string } }> }>(
        await mRes.json()
      );
      match = mData.activeMatches?.find((m) => m.peer.id === p2Auth.userId);
    }
    expect(match).toBeTruthy();
    const matchId = match!.id;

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
      // Create G63 invitation and accept into lobby
      const invRes = await request.post(`${API_URL}/api/v1/games/invitations`, {
        headers: { Authorization: `Bearer ${p1Auth.accessToken}` },
        data: { gameId: 'G63', matchId, idempotencyKey: `e2e-g63-${Date.now()}` },
      });
      expect(invRes.ok()).toBeTruthy();
      const invData = unwrap<{ invitation: { id: string } }>(await invRes.json());

      const accRes = await request.post(
        `${API_URL}/api/v1/games/invitations/${invData.invitation.id}/respond`,
        {
          headers: { Authorization: `Bearer ${p2Auth.accessToken}` },
          data: { action: 'ACCEPT' },
        }
      );
      expect(accRes.ok()).toBeTruthy();
      const accData = unwrap<{ session: { id: string } }>(await accRes.json());
      const sessionId = accData.session.id;

      // 1. Both players enter lobby and practice HockeyWarmup (zero score impact)
      await p1.goto(`${FRONTEND_URL}/play/lobby/${sessionId}`);
      await p2.goto(`${FRONTEND_URL}/play/lobby/${sessionId}`);
      await expect(p1.getByTestId('hockey-warmup')).toBeVisible();
      await expect(p2.getByTestId('hockey-warmup')).toBeVisible();
      await p1.getByLabel('Move warm-up paddle right').click();

      // 2. Both confirm Ready -> live HockeyRink with own goal at bottom
      await p1.getByRole('button', { name: "I'm Ready" }).click();
      await p2.getByRole('button', { name: "I'm Ready" }).click();
      await p1.waitForURL(/\/play\/session\//);
      await p2.waitForURL(/\/play\/session\//);
      await expect(p1.getByTestId('hockey-rink')).toBeVisible();
      await expect(p2.getByTestId('hockey-rink')).toBeVisible();

      // 3. Accessible paddle controls & reaction preserving live hockey rink
      await p1.getByLabel('Move paddle left').click();
      await p2.getByLabel('Move paddle right').click();
      await p1.getByRole('button', { name: 'Wave 👋' }).click();
      await expect(p1.getByTestId('hockey-rink')).toBeVisible();
      await expect(p1.getByTestId('hockey-live-reaction')).toContainText('Wave 👋');

      // 4. Simultaneous paddle moves succeed without 409 and duplicate actionId retry is safe
      const dupActionId = randomUUID();
      const [sim1, sim2] = await Promise.all([
        request.post(`${API_URL}/api/v1/games/${sessionId}/make-move`, {
          headers: { Authorization: `Bearer ${p1Auth.accessToken}` },
          data: {
            actionId: dupActionId,
            expectedSeq: 0,
            moveType: 'HOCKEY_PADDLE',
            moveData: { x: 0.52, y: 0.82 },
          },
        }),
        request.post(`${API_URL}/api/v1/games/${sessionId}/make-move`, {
          headers: { Authorization: `Bearer ${p2Auth.accessToken}` },
          data: {
            actionId: randomUUID(),
            expectedSeq: 0,
            moveType: 'HOCKEY_PADDLE',
            moveData: { x: 0.48, y: 0.18 },
          },
        }),
      ]);
      expect(sim1.ok()).toBeTruthy();
      expect(sim2.ok()).toBeTruthy();

      const moveDup = await request.post(
        `${API_URL}/api/v1/games/${sessionId}/make-move`,
        {
          headers: { Authorization: `Bearer ${p1Auth.accessToken}` },
          data: {
            actionId: dupActionId,
            expectedSeq: 0,
            moveType: 'HOCKEY_PADDLE',
            moveData: { x: 0.52, y: 0.82 },
          },
        }
      );
      expect(moveDup.ok()).toBeTruthy();

      // 5. Pause & resume recovery check (restores READY_COUNTDOWN if paused during countdown, then transitions to PLAYING)
      await p1.getByRole('button', { name: 'Pause' }).click();
      await p1.waitForURL(/\/play\/paused\//);
      await p1.getByRole('button', { name: 'Resume Game', exact: true }).click();
      await p1.waitForURL(/\/play\/session\//);
      await expect(p1.getByTestId('hockey-rink')).toBeVisible();

      const resumedCheck = unwrap<{
        session: { status: string; publicState: { hockey: { phase: string } } };
      }>(
        await (
          await request.get(`${API_URL}/api/v1/games/${sessionId}`, {
            headers: { Authorization: `Bearer ${p1Auth.accessToken}` },
          })
        ).json()
      );
      expect(resumedCheck.session.status).toBe('ACTIVE');
      expect(['READY_COUNTDOWN', 'PLAYING']).toContain(
        resumedCheck.session.publicState.hockey.phase
      );

      // Wait for automatic transition to PLAYING if countdown was restored
      if (resumedCheck.session.publicState.hockey.phase === 'READY_COUNTDOWN') {
        await expect
          .poll(
            async () => {
              const snap = unwrap<{
                session: { publicState?: { hockey?: { phase?: string } } };
              }>(
                await (
                  await request.get(`${API_URL}/api/v1/games/${sessionId}`, {
                    headers: { Authorization: `Bearer ${p1Auth.accessToken}` },
                  })
                ).json()
              );
              return snap.session.publicState?.hockey?.phase;
            },
            { timeout: 6000, intervals: [200] }
          )
          .toBe('PLAYING');
      }

      // 6. Keep both paddles aside so the server-controlled physics loop scores naturally to 5 goals
      // (no /finalize shortcut, no manual navigation to /play/result)
      await Promise.all([
        request.post(`${API_URL}/api/v1/games/${sessionId}/make-move`, {
          headers: { Authorization: `Bearer ${p1Auth.accessToken}` },
          data: {
            actionId: randomUUID(),
            expectedSeq: 0,
            moveType: 'HOCKEY_PADDLE',
            moveData: { x: 0.12, y: 0.85 },
          },
        }),
        request.post(`${API_URL}/api/v1/games/${sessionId}/make-move`, {
          headers: { Authorization: `Bearer ${p2Auth.accessToken}` },
          data: {
            actionId: randomUUID(),
            expectedSeq: 0,
            moveType: 'HOCKEY_PADDLE',
            moveData: { x: 0.88, y: 0.15 },
          },
        }),
      ]);

      // Observe intermediate score progression before the match reaches 5 goals
      let sawIntermediateScore = false;
      const pollDeadline = Date.now() + 55000;
      while (Date.now() < pollDeadline) {
        const snapRes = await request.get(`${API_URL}/api/v1/games/${sessionId}`, {
          headers: { Authorization: `Bearer ${p1Auth.accessToken}` },
        });
        if (snapRes.ok()) {
          const snapData = unwrap<{
            session: {
              status: string;
              publicState?: { hockey?: { scores?: Record<string, number> } };
            };
          }>(await snapRes.json());
          const scores = snapData.session.publicState?.hockey?.scores ?? {};
          const s1 = scores[p1Auth.userId] ?? 0;
          const s2 = scores[p2Auth.userId] ?? 0;
          const maxScore = Math.max(s1, s2);
          if (maxScore > 0 && maxScore < 5) {
            sawIntermediateScore = true;
          }
          if (snapData.session.status === 'COMPLETED' || maxScore >= 5) {
            break;
          }
        }
        await p1.waitForTimeout(350);
      }
      expect(sawIntermediateScore).toBeTruthy();

      // Wait for server physics loop to complete the match naturally and auto-navigate both players
      await p1.waitForURL(new RegExp(`/play/result/${sessionId}`), { timeout: 60000 });
      await p2.waitForURL(new RegExp(`/play/result/${sessionId}`), { timeout: 60000 });
      const p1ScoreBox = p1.getByTestId('final-scores-box');
      const p2ScoreBox = p2.getByTestId('final-scores-box');
      await expect(p1ScoreBox).toBeVisible();
      await expect(p2ScoreBox).toBeVisible();
      await expect(p1ScoreBox.getByText('5 goals', { exact: true })).toBeVisible();
      await expect(p2ScoreBox.getByText('5 goals', { exact: true })).toBeVisible();

      // Verify both players see the same authoritative winner and scores via API
      const [s1FinalRes, s2FinalRes] = await Promise.all([
        request.get(`${API_URL}/api/v1/games/${sessionId}`, {
          headers: { Authorization: `Bearer ${p1Auth.accessToken}` },
        }),
        request.get(`${API_URL}/api/v1/games/${sessionId}`, {
          headers: { Authorization: `Bearer ${p2Auth.accessToken}` },
        }),
      ]);
      const s1Final = unwrap<{
        session: {
          status: string;
          winnerId?: string;
          finalSummary?: { scores?: Record<string, number> };
        };
      }>(await s1FinalRes.json());
      const s2Final = unwrap<{
        session: {
          status: string;
          winnerId?: string;
          finalSummary?: { scores?: Record<string, number> };
        };
      }>(await s2FinalRes.json());
      expect(s1Final.session.status).toBe('COMPLETED');
      expect(s2Final.session.status).toBe('COMPLETED');
      expect(s1Final.session.winnerId).toBeTruthy();
      expect(s1Final.session.winnerId).toBe(s2Final.session.winnerId);
      expect(s1Final.session.finalSummary?.scores).toEqual(s2Final.session.finalSummary?.scores);

      // Verify each player's own "You" / "Match" perspective matches player IDs
      const finalScores = s1Final.session.finalSummary?.scores ?? {};
      const p1Goals = finalScores[p1Auth.userId] ?? 0;
      const p2Goals = finalScores[p2Auth.userId] ?? 0;
      const formatGoals = (n: number) => `${n} ${n === 1 ? 'goal' : 'goals'}`;

      const p1Text = await p1ScoreBox.innerText();
      const p2Text = await p2ScoreBox.innerText();
      expect(p1Text).toMatch(new RegExp(`You\\s+${formatGoals(p1Goals)}`));
      expect(p1Text).toMatch(new RegExp(`Match\\s+${formatGoals(p2Goals)}`));
      expect(p2Text).toMatch(new RegExp(`You\\s+${formatGoals(p2Goals)}`));
      expect(p2Text).toMatch(new RegExp(`Match\\s+${formatGoals(p1Goals)}`));

      const winnerId = s1Final.session.winnerId;
      await expect(
        p1.getByText(winnerId === p1Auth.userId ? 'You Won!' : 'Match Won!', { exact: true })
      ).toBeVisible();
      await expect(
        p2.getByText(winnerId === p2Auth.userId ? 'You Won!' : 'Match Won!', { exact: true })
      ).toBeVisible();

      // 7. Post-match reactions visible to both players without altering score
      await p1.getByLabel('Send post-match reaction GG! ✨').click();
      await expect(p1.getByTestId('latest-post-match-reaction')).toContainText('GG! ✨');
      await expect(p2.getByTestId('latest-post-match-reaction')).toContainText('GG! ✨');

      // 8. Mutual rematch creates fresh 0-0 session lobby for both players
      await p1.getByRole('button', { name: 'Rematch' }).click();
      await p2.getByRole('button', { name: 'Accept Rematch' }).click();
      await p1.waitForURL(/\/play\/lobby\//);
      await p2.waitForURL(/\/play\/lobby\//);
      const rematchId = new URL(p1.url()).pathname.split('/').pop()!;
      expect(rematchId).not.toBe(sessionId);

      const rematchSnap = unwrap<{
        session: { publicState?: { hockey?: { scores?: Record<string, number>; phase?: string } } };
      }>(
        await (
          await request.get(`${API_URL}/api/v1/games/${rematchId}`, {
            headers: { Authorization: `Bearer ${p1Auth.accessToken}` },
          })
        ).json()
      );
      expect(rematchSnap.session.publicState?.hockey?.scores?.[p1Auth.userId]).toBe(0);
      expect(rematchSnap.session.publicState?.hockey?.scores?.[p2Auth.userId]).toBe(0);
      expect(rematchSnap.session.publicState?.hockey?.phase).toBe('READY_COUNTDOWN');
    } finally {
      await ctx1.close();
      await ctx2.close();
    }
  });
});
