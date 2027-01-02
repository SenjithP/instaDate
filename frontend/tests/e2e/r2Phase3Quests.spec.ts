import { test, expect, type APIRequestContext } from '@playwright/test';
import jsQR from 'jsqr';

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

test.describe('Release 2 Phase 3 — Treasure Hunt Two-User E2E (2.021–2.028)', () => {
  test('authenticates two matched users and executes all 8 Treasure Hunt stories end-to-end', async ({
    browser,
    request,
  }) => {
    const health = await request.get(`${API_URL}/health`).catch(() => null);
    test.skip(
      !health || !health.ok(),
      `Backend not running at ${API_URL}; start backend + Expo web to run live E2E.`
    );

    const u1 = await authenticatePhoneUser(request, '+919900000201');
    const u2 = await authenticatePhoneUser(request, '+919900000202');

    const [prep1, prep2] = await Promise.all([
      request.post(`${API_URL}/api/v1/__test/users/${u1.userId}/prepare-eligible`, {
        data: { displayName: 'Hunt Explorer', gender: 'MAN', interestedIn: 'EVERYONE' },
      }),
      request.post(`${API_URL}/api/v1/__test/users/${u2.userId}/prepare-eligible`, {
        data: { displayName: 'Hunt Treasure', gender: 'WOMAN', interestedIn: 'EVERYONE' },
      }),
    ]);
    expect(prep1.ok()).toBeTruthy();
    expect(prep2.ok()).toBeTruthy();

    const capturedAt = new Date().toISOString();
    await Promise.all([
      request.post(`${API_URL}/api/v1/location/update`, {
        headers: { Authorization: `Bearer ${u1.accessToken}` },
        data: { latitude: 12.9716, longitude: 77.5946, accuracyMeters: 15, capturedAt },
      }),
      request.post(`${API_URL}/api/v1/location/update`, {
        headers: { Authorization: `Bearer ${u2.accessToken}` },
        data: { latitude: 12.972, longitude: 77.595, accuracyMeters: 15, capturedAt },
      }),
    ]);

    const preMatchesRes = await request.get(`${API_URL}/api/v1/matches`, {
      headers: { Authorization: `Bearer ${u1.accessToken}` },
    });
    const preMatches = unwrap<{ activeMatches?: Array<{ id: string; peer: { id: string } }> }>(
      await preMatchesRes.json()
    );
    let match = preMatches.activeMatches?.find((m) => m.peer.id === u2.userId);
    if (!match) {
      const iRes = await request.post(`${API_URL}/api/v1/interest`, {
        headers: { Authorization: `Bearer ${u1.accessToken}` },
        data: { toUserId: u2.userId, action: 'INTERESTED' },
      });
      expect(iRes.ok()).toBeTruthy();
      const iBody = unwrap<{ interest?: { id?: string } }>(await iRes.json());
      if (iBody.interest?.id) {
        await request.post(`${API_URL}/api/v1/interest/${iBody.interest.id}/respond`, {
          headers: { Authorization: `Bearer ${u2.accessToken}` },
          data: { action: 'ACCEPT' },
        });
      }
      const mRes = await request.get(`${API_URL}/api/v1/matches`, {
        headers: { Authorization: `Bearer ${u1.accessToken}` },
      });
      const mData = unwrap<{ activeMatches?: Array<{ id: string; peer: { id: string } }> }>(
        await mRes.json()
      );
      match = mData.activeMatches?.find((m) => m.peer.id === u2.userId);
    }
    expect(match).toBeTruthy();

    const p1Ctx = await browser.newContext();
    const p2Ctx = await browser.newContext();
    await p1Ctx.addInitScript(({ accessToken, refreshToken }) => {
      window.sessionStorage.setItem('meetnow_access_token', accessToken);
      window.sessionStorage.setItem('meetnow_refresh_token', refreshToken);
    }, u1);
    await p2Ctx.addInitScript(({ accessToken, refreshToken }) => {
      window.sessionStorage.setItem('meetnow_access_token', accessToken);
      window.sessionStorage.setItem('meetnow_refresh_token', refreshToken);
    }, u2);

    const p1 = await p1Ctx.newPage();
    const p2 = await p2Ctx.newPage();

    try {
      // 2.021 Setup from Play Hub with explicit user input (no hardcoded defaults)
      await p1.goto(`${FRONTEND_URL}/play`);
      await p1.getByText('Treasure Hunt (2 Players)').click();
      await p1.waitForURL(/\/quest\/setup/);
      await p1
        .getByPlaceholder('Public park, cafe plaza, or museum')
        .fill('Cubbon Park Bandstand');
      await p1
        .getByPlaceholder('Well-lit public walkways only')
        .fill('Main paved walkways near the central bandstand');
      const tomorrowDate = new Date(Date.now() + 24 * 60 * 60_000);
      const tomorrowIso = `${tomorrowDate.getFullYear()}-${String(
        tomorrowDate.getMonth() + 1
      ).padStart(2, '0')}-${String(tomorrowDate.getDate()).padStart(2, '0')}`;
      await p1
        .getByPlaceholder('e.g. Today 4:00 PM - 6:00 PM')
        .fill(`${tomorrowIso} 4:00 PM - 6:00 PM`);
      await p1.getByText('Invite Match to Treasure Hunt').click();
      await p1.waitForURL(/\/quest\/area-agreement/);
      const huntId = new URL(p1.url()).searchParams.get('huntId');
      expect(huntId).toBeTruthy();

      // 2.022 Invited user sees hunt on Play Hub -> Accept -> Mutual Area Approval
      await p2.goto(`${FRONTEND_URL}/play`);
      await expect(p2.getByText(/Cubbon Park Bandstand/)).toBeVisible();
      await p2.getByText(/Cubbon Park Bandstand/).click();
      await p2.waitForURL(/\/quest\/area-agreement/);
      await p2.getByRole('button', { name: 'Accept Hunt Invitation', exact: true }).click();
      await p2.getByRole('button', { name: 'Approve Public Area', exact: true }).click();

      await p1.waitForURL(/\/quest\/hunt-progress/);
      await p2.waitForURL(/\/quest\/clue-editor/);

      // 2.023 & 2.024 Clue Editor & Clue Review (decode rendered QR SVG via jsQR!)
      await p2.getByPlaceholder(/Public landmark/i).fill('Bandstand');
      await p2.getByPlaceholder(/Write your clue/i).fill('Find the central stone steps.');
      await p2.getByRole('button', { name: 'Submit Clue for Moderation', exact: true }).click();
      const qrSvg = p2.locator('svg').last();
      await expect(qrSvg).toBeVisible();
      const decodedQr = await qrSvg.evaluate((svgEl) => {
        const viewBox = svgEl.getAttribute('viewBox') ?? '0 0 144 144';
        const [, , wStr, hStr] = viewBox.split(' ');
        const size = Math.ceil(Number(wStr) || 144);
        const height = Math.ceil(Number(hStr) || 144);
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, size, height);
        const rects = svgEl.querySelectorAll('rect');
        rects.forEach((r) => {
          const fill = r.getAttribute('fill') ?? '#FFFFFF';
          ctx.fillStyle = fill;
          ctx.fillRect(
            Number(r.getAttribute('x') ?? 0),
            Number(r.getAttribute('y') ?? 0),
            Number(r.getAttribute('width') ?? 0),
            Number(r.getAttribute('height') ?? 0)
          );
        });
        return {
          data: Array.from(ctx.getImageData(0, 0, size, height).data),
          width: size,
          height,
        };
      });
      expect(decodedQr).toBeTruthy();
      const qrResult = jsQR(
        new Uint8ClampedArray(decodedQr!.data),
        decodedQr!.width,
        decodedQr!.height
      );
      expect(qrResult?.data).toMatch(/^THQR\./);
      const qrTokenText = qrResult!.data;

      await p2.getByRole('button', { name: /Go to Clue Review/ }).click();
      await p2.waitForURL(/\/quest\/clue-review/);
      await p2.getByRole('button', { name: 'Publish Clue', exact: true }).click();

      // 2.025 & 2.026 Real-time sync delivers published clue -> verify with decoded QR token
      await expect(p1.getByText('Find the central stone steps.')).toBeVisible();
      await p1.getByRole('button', { name: 'Verify Checkpoint', exact: true }).click();
      await p1.waitForURL(/\/quest\/checkpoint/);
      const clueId = new URL(p1.url()).searchParams.get('clueId');
      if (!huntId || !clueId) throw new Error('Missing hunt or checkpoint identifier');
      await p1.getByPlaceholder(/Paste signed QR token/i).fill(qrTokenText);
      await p1.getByRole('button', { name: 'Confirm Checkpoint', exact: true }).click();

      // 2.027 Mutual Final Meeting Point Reveal (real-time sync to both screens)
      await p1.waitForURL(/\/quest\/final-meeting-point/);
      await p2.waitForURL(/\/quest\/final-meeting-point/);
      // TC-R2-BND-006: a retry after navigation must not advance the hunt twice.
      const retry = await request.post(
        `${API_URL}/api/v1/quests/hunts/${huntId}/checkpoints/${clueId}/verify`,
        {
          headers: { Authorization: `Bearer ${u1.accessToken}` },
          data: { method: 'QR', qrToken: qrTokenText },
        }
      );
      expect(retry.status()).toBe(200);
      const result = unwrap<{ verified: boolean; duplicate: boolean; hunt: { status: string } }>(
        await retry.json()
      );
      expect(result.verified).toBe(true);
      expect(result.duplicate).toBe(true);
      expect(result.hunt.status).toBe('FINAL_MEETING');
      await p1
        .getByRole('button', { name: 'Consent to Reveal Public Meeting Spot', exact: true })
        .click();
      await expect(p1.getByText('Waiting for Match Consent...', { exact: true })).toBeVisible();
      await expect(p1.getByTestId('final-meeting-revealed-venue')).toHaveCount(0);
      await expect(p2.getByTestId('final-meeting-revealed-venue')).toHaveCount(0);
      await p2
        .getByRole('button', { name: 'Consent to Reveal Public Meeting Spot', exact: true })
        .click();
      await expect(p1.getByTestId('final-meeting-revealed-venue')).toHaveText(
        'Cubbon Park Bandstand'
      );

      // 2.028 Quest Completion
      await p1.getByRole('button', { name: 'Continue to Completion', exact: true }).click();
      await p1.waitForURL(/\/quest\/complete/);
      await p1.getByRole('button', { name: 'Finish Treasure Hunt', exact: true }).click();
      await p1.waitForURL(/\/play/);
    } finally {
      await p1Ctx.close();
      await p2Ctx.close();
    }
  });
});
