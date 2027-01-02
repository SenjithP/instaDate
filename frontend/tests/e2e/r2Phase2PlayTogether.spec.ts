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
    tokens?: {
      accessToken?: string;
      refreshToken?: string;
    };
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

test.describe('Release 2 Phase 2 — Two-User Play Together E2E (2.001–2.004, 2.130–2.132, 2.029–2.032)', () => {
  test('authenticates two matched users and executes all 11 Play Together, completion, abandonment, recovery, and rematch stories', async ({
    browser,
    request,
  }) => {
    const health = await request.get(`${API_URL}/health`).catch(() => null);
    test.skip(
      !health || !health.ok(),
      `Backend not running at ${API_URL}; start backend + Expo web to run live E2E.`
    );

    const usingEnvTokens = Boolean(
      process.env.E2E_USER1_TOKEN &&
        process.env.E2E_USER1_REFRESH_TOKEN &&
        process.env.E2E_USER1_ID &&
        process.env.E2E_USER2_TOKEN &&
        process.env.E2E_USER2_REFRESH_TOKEN &&
        process.env.E2E_USER2_ID
    );

    const u1: AuthSession = usingEnvTokens
      ? {
          accessToken: process.env.E2E_USER1_TOKEN!,
          refreshToken: process.env.E2E_USER1_REFRESH_TOKEN!,
          userId: process.env.E2E_USER1_ID!,
        }
      : await authenticatePhoneUser(request, '+919900000101');

    const u2: AuthSession = usingEnvTokens
      ? {
          accessToken: process.env.E2E_USER2_TOKEN!,
          refreshToken: process.env.E2E_USER2_REFRESH_TOKEN!,
          userId: process.env.E2E_USER2_ID!,
        }
      : await authenticatePhoneUser(request, '+919900000102');

    if (!usingEnvTokens) {
      const [prep1, prep2] = await Promise.all([
        request.post(`${API_URL}/api/v1/__test/users/${u1.userId}/prepare-eligible`, {
          data: { displayName: 'E2E Player One', gender: 'MAN', interestedIn: 'EVERYONE' },
        }),
        request.post(`${API_URL}/api/v1/__test/users/${u2.userId}/prepare-eligible`, {
          data: { displayName: 'E2E Player Two', gender: 'WOMAN', interestedIn: 'EVERYONE' },
        }),
      ]);
      expect(prep1.ok()).toBeTruthy();
      expect(prep2.ok()).toBeTruthy();
    }

    // Establish an active match through the actual /api/v1/interest workflow if not already matched
    const preMatchesRes = await request.get(`${API_URL}/api/v1/matches`, {
      headers: { Authorization: `Bearer ${u1.accessToken}` },
    });
    expect(preMatchesRes.ok()).toBeTruthy();
    const preMatchesData = unwrap<{
      activeMatches?: Array<{ id: string; peer: { id: string } }>;
    }>(await preMatchesRes.json());
    let match = preMatchesData.activeMatches?.find(
      (m) => m.peer.id === u2.userId
    );

    if (!match) {
      const capturedAt = new Date().toISOString();
      const [loc1, loc2] = await Promise.all([
        request.post(`${API_URL}/api/v1/location/update`, {
          headers: { Authorization: `Bearer ${u1.accessToken}` },
          data: {
            latitude: 12.9716,
            longitude: 77.5946,
            accuracyMeters: 15,
            capturedAt,
          },
        }),
        request.post(`${API_URL}/api/v1/location/update`, {
          headers: { Authorization: `Bearer ${u2.accessToken}` },
          data: {
            latitude: 12.972,
            longitude: 77.595,
            accuracyMeters: 15,
            capturedAt,
          },
        }),
      ]);
      expect(loc1.ok()).toBeTruthy();
      expect(loc2.ok()).toBeTruthy();

      const interestRes = await request.post(`${API_URL}/api/v1/interest`, {
        headers: { Authorization: `Bearer ${u1.accessToken}` },
        data: { toUserId: u2.userId, action: 'INTERESTED' },
      });
      expect(interestRes.ok()).toBeTruthy();
      const interestBody = unwrap<{ interest?: { id?: string } }>(
        await interestRes.json()
      );
      if (interestBody.interest?.id) {
        const respondRes = await request.post(
          `${API_URL}/api/v1/interest/${interestBody.interest.id}/respond`,
          {
            headers: { Authorization: `Bearer ${u2.accessToken}` },
            data: { action: 'ACCEPT' },
          }
        );
        expect(respondRes.ok()).toBeTruthy();
      }

      const matchesRes = await request.get(`${API_URL}/api/v1/matches`, {
        headers: { Authorization: `Bearer ${u1.accessToken}` },
      });
      expect(matchesRes.ok()).toBeTruthy();
      const matchesData = unwrap<{
        activeMatches?: Array<{ id: string; peer: { id: string } }>;
      }>(await matchesRes.json());
      match = matchesData.activeMatches?.find((m) => m.peer.id === u2.userId);
    }

    expect(match).toBeTruthy();
    if (!match) return;

    const p1Context = await browser.newContext();
    const p2Context = await browser.newContext();

    await p1Context.addInitScript(
      ({ accessToken, refreshToken }) => {
        window.sessionStorage.setItem('meetnow_access_token', accessToken);
        if (refreshToken) {
          window.sessionStorage.setItem('meetnow_refresh_token', refreshToken);
        }
      },
      u1
    );
    await p2Context.addInitScript(
      ({ accessToken, refreshToken }) => {
        window.sessionStorage.setItem('meetnow_access_token', accessToken);
        if (refreshToken) {
          window.sessionStorage.setItem('meetnow_refresh_token', refreshToken);
        }
      },
      u2
    );

    const p1 = await p1Context.newPage();
    const p2 = await p2Context.newPage();

    try {
      // 2.001 Play Hub & 2.002 Game Details -> Send invitation via UI
      await p1.goto(`${FRONTEND_URL}/play`);
      await expect(p1.getByText('Play Hub')).toBeVisible();
      await p1.getByText('Neon Air Hockey').click();
      await expect(p1.getByText('Safety & Accessibility')).toBeVisible();

      // 2.130 Chat Play Together -> select game -> 2.003 Invitation -> 2.030 Decline
      await p1.goto(`${FRONTEND_URL}/chat/${match.id}`);
      await expect(p1.getByLabel('Play Together')).toBeVisible();
      await p1.getByLabel('Play Together').click();
      await expect(p1.getByText('Neon Air Hockey')).toBeVisible();
      await p1.getByText('Neon Air Hockey').click();
      await p1.waitForURL(/\/play\/details\/G63/);

      await p1.getByText('Send Game Invitation').click();
      await p1.waitForURL(/\/play\/invitation\//);
      const declineInviteId = p1.url().split('/play/invitation/')[1]?.split('?')[0];
      expect(declineInviteId).toBeTruthy();

      await p2.goto(`${FRONTEND_URL}/play/invitation/${declineInviteId}`);
      await expect(p2.getByText('Decline')).toBeVisible();
      await p2.getByText('Decline').click();
      await p2.waitForURL(/\/play\/declined/);
      await expect(p2.getByText('Return to Normal Chat')).toBeVisible();

      // 2.003 Send second invitation via details UI -> Accept & Enter Lobby -> 2.004 Mutual Readiness
      await p1.goto(`${FRONTEND_URL}/play/details/G63?matchId=${match.id}`);
      await p1.getByText('Send Game Invitation').click();
      await p1.waitForURL(/\/play\/invitation\//);
      const acceptInviteId = p1.url().split('/play/invitation/')[1]?.split('?')[0];
      expect(acceptInviteId).toBeTruthy();

      await p2.goto(`${FRONTEND_URL}/play/invitation/${acceptInviteId}`);
      await expect(p2.getByText('Accept & Enter Lobby')).toBeVisible();
      await p2.getByText('Accept & Enter Lobby').click();
      await p2.waitForURL(/\/play\/lobby\//);
      const sessionId = p2.url().split('/play/lobby/')[1]?.split('?')[0];
      expect(sessionId).toBeTruthy();
      if (!sessionId) return;

      await p1.waitForURL(new RegExp(`/play/lobby/${sessionId}`));
      await expect(p1.getByText("I'm Ready")).toBeVisible();
      await expect(p2.getByText("I'm Ready")).toBeVisible();

      await p1.getByText("I'm Ready").click();
      await p2.getByText("I'm Ready").click();

      await p1.waitForURL(new RegExp(`/play/session/${sessionId}`));
      await p2.waitForURL(new RegExp(`/play/session/${sessionId}`));
      await expect(p1.getByText('Live Session Connected')).toBeVisible();
      await expect(p2.getByText('Live Session Connected')).toBeVisible();

      // 2.131 Synchronized action & verify movement via /make-move does NOT allow premature completion
      await p1.getByText('Wave 👋').click();
      await expect(p2.getByText(/Latest reaction: Wave/)).toBeVisible();

      for (let i = 0; i < 5; i++) {
        const moveRes = await request.post(
          `${API_URL}/api/v1/games/${sessionId}/make-move`,
          {
            headers: { Authorization: `Bearer ${u1.accessToken}` },
            data: {
              actionId: `e2e00000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
              expectedSeq: i + 1,
              moveType: 'PADDLE_UPDATE',
              moveData: { yNorm: 0.5 },
            },
          }
        );
        expect(moveRes.ok()).toBeTruthy();
      }
      await expect(p1.getByText('Complete & View Results')).toHaveCount(0);
      const prematureCompleteRes = await request.post(
        `${API_URL}/api/v1/games/${sessionId}/complete`,
        {
          headers: { Authorization: `Bearer ${u1.accessToken}` },
          data: { reason: 'COMPLETED' },
        }
      );
      expect(prematureCompleteRes.status()).toBe(409);

      // 2.029 Manual Pause & Resume
      await p1.getByText('Pause').click();
      await p1.waitForURL(new RegExp(`/play/paused/${sessionId}`));
      await expect(p1.getByText('Game Paused', { exact: true })).toBeVisible();
      await expect(p1.getByText(/Game paused manually/)).toBeVisible();
      await p1.getByRole('button', { name: 'Resume Game', exact: true }).click();
      await p1.waitForURL(new RegExp(`/play/session/${sessionId}`));

      // 2.132 Successful server-controlled completion via isolated test harness -> both reach Result with winner & scores -> two-user Rematch
      const finalizeRes = await request.post(
        `${API_URL}/api/v1/__test/games/${sessionId}/finalize`,
        {
          data: {
            winnerId: u1.userId,
            reason: 'COMPLETED',
            scores: { [u1.userId]: 3, [u2.userId]: 1 },
          },
        }
      );
      expect(finalizeRes.ok()).toBeTruthy();

      await p1.waitForURL(new RegExp(`/play/result/${sessionId}`));
      await p2.waitForURL(new RegExp(`/play/result/${sessionId}`));
      await expect(p1.getByText('You Won!')).toBeVisible();
      await expect(p2.getByText('Match Won!')).toBeVisible();
      await expect(p1.getByText('3 pts')).toBeVisible();
      await expect(p2.getByText('3 pts')).toBeVisible();

      const startRematch = async () => {
        await expect(p1.getByText('Rematch')).toBeVisible();
        await p1.getByText('Rematch').click();
        await expect(p2.getByText('Accept Rematch')).toBeVisible();
        await p2.getByText('Accept Rematch').click();

        await p1.waitForURL(/\/play\/lobby\//);
        await p2.waitForURL(/\/play\/lobby\//);
        expect(p1.url()).toBe(p2.url());
        const rematchSessionId = p1.url().split('/play/lobby/')[1]?.split('?')[0];
        expect(rematchSessionId).toBeTruthy();

        await p1.getByText("I'm Ready").click();
        await p2.getByText("I'm Ready").click();
        await p1.waitForURL(new RegExp(`/play/session/${rematchSessionId}`));
        await p2.waitForURL(new RegExp(`/play/session/${rematchSessionId}`));
        await expect(p1.getByText('Live Session Connected')).toBeVisible();
        await expect(p2.getByText('Live Session Connected')).toBeVisible();
        return rematchSessionId;
      };

      // 2.031 Replace an unsafe clue, then stop the game independently.
      const rematchSessionId = await startRematch();
      await p1.getByText('Report / Unsafe').click();
      await p1.waitForURL(/\/play\/unsafe-clue/);
      await p1
        .getByPlaceholder('Enter a safe public-place replacement clue...')
        .fill('Meet near the main library fountain');
      await p1.getByText('Submit Safe Replacement Clue').click();
      await expect(p1.getByText(/Clue replaced:/)).toBeVisible();

      // Return to live session and verify abandonment via Stop Game
      await p1.goBack();
      await p1.waitForURL(new RegExp(`/play/session/${rematchSessionId}`));
      await expect(p1.getByText('Stop Game')).toBeVisible();
      await p1.getByText('Stop Game').click();
      await p1.waitForURL(new RegExp(`/play/result/${rematchSessionId}`));
      await p2.waitForURL(new RegExp(`/play/result/${rematchSessionId}`));
      await expect(p1.getByText('Game Ended Early')).toBeVisible();

      await expect(p2.getByText('Game Ended Early')).toBeVisible();

      // 2.032 Start a fresh game so a previous Stop cannot mask a failed leave.
      const liveId = await startRematch();
      expect(liveId).not.toBe(rematchSessionId);
      const switchButton = p1.getByRole('button', { name: 'Switch to Date', exact: true });
      await switchButton.click();
      await expect(p1.getByText('Review Your Plan First')).toBeVisible();
      expect(new URL(p1.url()).searchParams.get('sessionId')).toBe(liveId);
      expect(new URL(p1.url()).searchParams.get('matchId')).toBe(match.id);
      await p1.getByRole('button', { name: 'Keep Current Screen' }).click();
      await expect(switchButton).toBeVisible();
      await expect(p2.getByText('Live Session Connected')).toBeVisible();

      await switchButton.click();
      const venueLookup = p1.waitForResponse(response => {
        const url = new URL(response.url());
        return response.request().method() === 'GET' &&
          url.pathname === '/api/v1/dates/spots' && url.searchParams.get('matchId') === match.id;
      });
      await p1.getByRole('button', { name: 'Review Date Plan' }).click();
      await p1.waitForURL(url =>
        url.pathname === '/plan-date' && url.searchParams.get('matchId') === match.id
      );
      const venues = await venueLookup;
      if (venues.status() === 503) {
        expect((await venues.json()).error.code).toBe('VENUES_UNAVAILABLE');
        await expect(p1.getByTestId('venues-retry-btn')).toBeVisible();
      } else {
        expect(venues.ok()).toBeTruthy();
      }
      await expect(p1.getByText('Plan the date', { exact: true })).toBeVisible();
      await p2.waitForURL(new RegExp(`/play/result/${liveId}`));
      await expect(p2.getByText('Game Ended Early')).toBeVisible();
      await expect(p1.getByTestId('plan-mode-now')).toBeVisible();
    } finally {
      await p1Context.close();
      await p2Context.close();
    }
  });
});
