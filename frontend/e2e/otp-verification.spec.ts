import { expect, test } from './support/isolatedTest';
import { createHash } from 'node:crypto';
import mongoose from 'mongoose';
import {
  getApiUrl,
  getMongoUri,
  makeUniqueIndianPhone,
  nextSyntheticClientIp,
  openPhoneSheet,
  readStoredTokens,
} from './support/e2eHelpers';

test.describe('Backend-Connected E2E — Phone, SMS & WhatsApp OTP (E2E-05, E2E-06, E2E-07, E2E-08)', () => {
  test('E2E-06/E2E-08: real SMS OTP request, wrong OTP rejection, and valid OTP creates MongoDB user & reaches onboarding', async ({
    page,
  }) => {
    const localPhone = makeUniqueIndianPhone();
    const e164Phone = `+91${localPhone}`;
    const apiUrl = getApiUrl();

    await openPhoneSheet(page, 'SMS');
    await page.getByPlaceholder('9876543210').fill(localPhone);

    const requestOtpPromise = page.waitForResponse(
      (res) => res.url().startsWith(`${apiUrl}/api/v1/auth/phone/request-otp`) && res.request().method() === 'POST'
    );
    await page.getByText('Send code', { exact: true }).click();
    const reqRes = await requestOtpPromise;
    expect(reqRes.status()).toBe(200);
    const reqBody = (await reqRes.json()) as {
      success: boolean;
      data: { challengeId?: string; sent: boolean };
    };
    expect(reqBody.success).toBe(true);
    expect(reqBody.data.challengeId).toBeTruthy();

    // Verify we landed on /code-verification WITHOUT leaking phone number in URL
    await expect(page).toHaveURL(/\/code-verification/);
    expect(page.url()).not.toContain(localPhone);
    await expect(page.getByText('Enter verification code')).toBeVisible();

    // Wrong OTP -> real backend 400/401 rejection, no tokens created
    const otpInput = page.getByTestId('otp-code-input');
    await otpInput.fill('000000');
    const badVerifyPromise = page.waitForResponse(
      (res) => res.url().startsWith(`${apiUrl}/api/v1/auth/phone/verify-otp`) && res.request().method() === 'POST'
    );
    await page.getByText('Verify', { exact: true }).click();
    const badVerifyRes = await badVerifyPromise;
    expect(badVerifyRes.status()).toBeGreaterThanOrEqual(400);
    expect(badVerifyRes.status()).toBeLessThan(500);
    await expect(page.getByText(/not matching/i)).toBeVisible();
    expect((await readStoredTokens(page)).accessToken).toBeNull();

    // Valid mock-mode OTP (123456) -> real backend 200, user persisted in MongoDB
    await otpInput.fill('123456');
    const goodVerifyPromise = page.waitForResponse(
      (res) => res.url().startsWith(`${apiUrl}/api/v1/auth/phone/verify-otp`) && res.request().method() === 'POST'
    );
    await page.getByText('Verify', { exact: true }).click();
    const goodVerifyRes = await goodVerifyPromise;
    expect(goodVerifyRes.status()).toBe(200);

    await expect.poll(async () => Boolean((await readStoredTokens(page)).accessToken)).toBe(true);
    await expect(page.getByText('Just a few details to complete your profile').last()).toBeVisible();
    await expect(page).not.toHaveURL(/\/code-verification/);

    const conn = await mongoose.createConnection(getMongoUri()).asPromise();
    try {
      const userDoc = await conn.db!.collection('users').findOne({ phoneE164: e164Phone });
      expect(userDoc).not.toBeNull();
      expect(userDoc?.phoneVerified).toBe(true);
    } finally {
      await conn.close();
    }
  });

  test('E2E-07: real WhatsApp OTP request preserves channel and authenticates through backend', async ({
    page,
  }) => {
    const localPhone = makeUniqueIndianPhone();
    const e164Phone = `+91${localPhone}`;
    const apiUrl = getApiUrl();

    await openPhoneSheet(page, 'WHATSAPP');
    await page.getByPlaceholder('9876543210').fill(localPhone);

    const requestOtpPromise = page.waitForResponse(
      (res) => res.url().startsWith(`${apiUrl}/api/v1/auth/whatsapp/request-otp`) && res.request().method() === 'POST'
    );
    await page.getByText('Send code', { exact: true }).click();
    const reqRes = await requestOtpPromise;
    expect(reqRes.status()).toBe(200);

    await expect(page).toHaveURL(/\/code-verification.*channel=WHATSAPP/);
    await expect(page.getByText(/via WhatsApp/i)).toBeVisible();

    const otpInput = page.getByTestId('otp-code-input');
    await otpInput.fill('123456');
    const verifyPromise = page.waitForResponse(
      (res) => res.url().startsWith(`${apiUrl}/api/v1/auth/whatsapp/verify-otp`) && res.request().method() === 'POST'
    );
    await page.getByText('Verify', { exact: true }).click();
    const verifyRes = await verifyPromise;
    expect(verifyRes.status()).toBe(200);

    await expect.poll(async () => Boolean((await readStoredTokens(page)).accessToken)).toBe(true);
    await expect(page.getByText('Just a few details to complete your profile').last()).toBeVisible();

    const conn = await mongoose.createConnection(getMongoUri()).asPromise();
    try {
      const userDoc = await conn.db!.collection('users').findOne({ phoneE164: e164Phone });
      expect(userDoc).not.toBeNull();
    } finally {
      await conn.close();
    }
  });

  test('E2E-08/E2E-15: SMS Back returns to editable phone entry preserving number without resending or authenticating', async ({
    page,
  }) => {
    const localPhone = makeUniqueIndianPhone();
    const apiUrl = getApiUrl();
    let smsRequestCount = 0;

    page.on('request', (req) => {
      if (req.url().startsWith(`${apiUrl}/api/v1/auth/phone/request-otp`)) {
        smsRequestCount += 1;
      }
    });

    await openPhoneSheet(page, 'SMS');
    await page.getByPlaceholder('9876543210').fill(localPhone);
    await page.getByText('Send code', { exact: true }).click();
    await expect(page).toHaveURL(/\/code-verification/);
    expect(smsRequestCount).toBe(1);

    await page.getByRole('button', { name: 'Back' }).click();
    await expect(page).toHaveURL(/authMethod=phone/);
    await expect(page.getByPlaceholder('9876543210')).toHaveValue(localPhone);
    expect(smsRequestCount).toBe(1);
    expect((await readStoredTokens(page)).accessToken).toBeNull();
  });

  test('E2E-08/E2E-15: WhatsApp Back returns to editable WhatsApp entry preserving number without resending', async ({
    page,
  }) => {
    const localPhone = makeUniqueIndianPhone();
    const apiUrl = getApiUrl();
    let waRequestCount = 0;

    page.on('request', (req) => {
      if (req.url().startsWith(`${apiUrl}/api/v1/auth/whatsapp/request-otp`)) {
        waRequestCount += 1;
      }
    });

    await openPhoneSheet(page, 'WHATSAPP');
    await page.getByPlaceholder('9876543210').fill(localPhone);
    await page.getByText('Send code', { exact: true }).click();
    await expect(page).toHaveURL(/\/code-verification.*channel=WHATSAPP/);
    expect(waRequestCount).toBe(1);

    await page.getByRole('button', { name: 'Back' }).click();
    await expect(page).toHaveURL(/authMethod=whatsapp/);
    await expect(page.getByPlaceholder('9876543210')).toHaveValue(localPhone);
    expect(waRequestCount).toBe(1);
    expect((await readStoredTokens(page)).accessToken).toBeNull();
  });

  test('B-02: expired OTP challenge is rejected by real backend without creating session', async ({
    page,
    request,
  }) => {
    const localPhone = makeUniqueIndianPhone();
    const e164Phone = `+91${localPhone}`;
    const apiUrl = getApiUrl();

    await openPhoneSheet(page, 'SMS');
    await page.getByPlaceholder('9876543210').fill(localPhone);
    const reqPromise = page.waitForResponse(
      (res) => res.url().startsWith(`${apiUrl}/api/v1/auth/phone/request-otp`) && res.request().method() === 'POST'
    );
    await page.getByText('Send code', { exact: true }).click();
    expect((await reqPromise).status()).toBe(200);
    await expect(page).toHaveURL(/\/code-verification/);

    // Expire the active SMS challenge directly in isolated MongoDB
    const conn = await mongoose.createConnection(getMongoUri()).asPromise();
    try {
      await conn.db!.collection('authchallenges').updateMany(
        { channel: 'phone_sms', target: e164Phone },
        { $set: { expiresAt: new Date(Date.now() - 60_000) } }
      );
    } finally {
      await conn.close();
    }

    const otpInput = page.getByTestId('otp-code-input');
    await otpInput.fill('123456');
    const verifyPromise = page.waitForResponse(
      (res) => res.url().startsWith(`${apiUrl}/api/v1/auth/phone/verify-otp`) && res.request().method() === 'POST'
    );
    await page.getByText('Verify', { exact: true }).click();
    const verifyRes = await verifyPromise;
    expect(verifyRes.status()).toBeGreaterThanOrEqual(400);
    await expect(page.getByText(/expired/i)).toBeVisible();
    expect((await readStoredTokens(page)).accessToken).toBeNull();

    // Simulate the TTL monitor deleting the expired record before the resend.
    const cleanup = await mongoose.createConnection(getMongoUri()).asPromise();
    try {
      await cleanup.db!.collection('authchallenges').deleteMany({
        channel: 'phone_sms', target: e164Phone, expiresAt: { $lte: new Date() },
      });
    } finally {
      await cleanup.close();
    }
    // Even a manually expired fixture cannot bypass the issuance time check.
    const cooldownRes = await request.post(`${apiUrl}/api/v1/auth/phone/request-otp`, {
      data: { phone: e164Phone },
    });
    expect(cooldownRes.status()).toBe(429);
    expect((await cooldownRes.json()).error.code).toBe('OTP_RESEND_COOLDOWN');
  });

  test('B-02: Change phone number returns to editable input preserving channel and number without auto-resend', async ({
    page,
  }) => {
    const localPhone = makeUniqueIndianPhone();
    const apiUrl = getApiUrl();
    let reqCount = 0;
    page.on('request', (req) => {
      if (req.url().startsWith(`${apiUrl}/api/v1/auth/phone/request-otp`)) reqCount += 1;
    });

    await openPhoneSheet(page, 'SMS');
    await page.getByPlaceholder('9876543210').fill(localPhone);
    await page.getByText('Send code', { exact: true }).click();
    await expect(page).toHaveURL(/\/code-verification/);
    expect(reqCount).toBe(1);

    await page.getByText('Change phone number', { exact: true }).click();
    await expect(page).toHaveURL(/authMethod=phone/);
    await expect(page.getByPlaceholder('9876543210')).toHaveValue(localPhone);
    expect(reqCount).toBe(1);
    expect((await readStoredTokens(page)).accessToken).toBeNull();
  });

  test('B02-R1: OTP maximum attempt exhaustion locks out even the valid code until a new challenge is requested', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const localPhone = makeUniqueIndianPhone();
    const apiUrl = getApiUrl();
    const clientIp = nextSyntheticClientIp();

    await page.setExtraHTTPHeaders({ 'x-forwarded-for': clientIp });
    await openPhoneSheet(page, 'SMS');
    await page.getByPlaceholder('9876543210').fill(localPhone);
    const reqPromise = page.waitForResponse(
      (res) => res.url().startsWith(`${apiUrl}/api/v1/auth/phone/request-otp`) && res.request().method() === 'POST'
    );
    await page.getByText('Send code', { exact: true }).click();
    expect((await reqPromise).status()).toBe(200);
    await expect(page).toHaveURL(/\/code-verification/);

    const submit = async (code: string) => {
      await page.getByTestId('otp-code-input').fill(code);
      const response = page.waitForResponse(res =>
        res.url() === apiUrl + '/api/v1/auth/phone/verify-otp' && res.request().method() === 'POST'
      );
      await page.getByText('Verify', { exact: true }).click();
      return response;
    };
    for (let attempt = 1; attempt <= 5; attempt++) {
      const bad = await submit('000000');
      expect(bad.status()).toBe(attempt === 5 ? 429 : 401);
      expect((await bad.json()).error.code).toBe(attempt === 5 ? 'OTP_MAX_ATTEMPTS' : 'INVALID_OTP');
    }
    await expect(page.getByText('Too many wrong attempts. Please request a new OTP.')).toBeVisible();
    const locked = await submit('123456');
    expect(locked.status()).toBe(400);
    expect((await locked.json()).error.code).toBe('OTP_EXPIRED_OR_MISSING');
    expect(await readStoredTokens(page)).toEqual({ accessToken: null, refreshToken: null });
  });

  test('B02-R2: rendered OTP resend supersedes prior challenge in MongoDB and verifies new code in UI', async ({
    page,
  }) => {
    const localPhone = makeUniqueIndianPhone();
    const e164Phone = `+91${localPhone}`;
    const apiUrl = getApiUrl();
    const clientIp = nextSyntheticClientIp();

    await page.setExtraHTTPHeaders({ 'x-forwarded-for': clientIp });
    await openPhoneSheet(page, 'SMS');
    await page.getByPlaceholder('9876543210').fill(localPhone);
    const firstReqPromise = page.waitForResponse(
      (res) => res.url().startsWith(`${apiUrl}/api/v1/auth/phone/request-otp`) && res.request().method() === 'POST'
    );
    await page.getByText('Send code', { exact: true }).click();
    const firstReqRes = await firstReqPromise;
    expect(firstReqRes.status()).toBe(200);
    const firstChallengeId = ((await firstReqRes.json()) as { data: { challengeId: string } }).data.challengeId;
    await expect(page).toHaveURL(/\/code-verification/);

    // Advance both independent clocks for this phone only. The next test waits the actual 30 seconds.
    const conn = await mongoose.createConnection(getMongoUri()).asPromise();
    try {
      await conn.db!.collection('authchallenges').updateMany(
        { channel: 'phone_sms', target: e164Phone },
        {
          $set: {
            createdAt: new Date(Date.now() - 60_000),
            expiresAt: new Date(Date.now() - 5_000),
          },
        }
      );
      const issued = await conn.db!.collection<{ _id: string; until: Date }>('otpissuances').updateOne(
        { _id: createHash('sha256').update('phone_sms:' + e164Phone).digest('hex') },
        { $set: { until: new Date(Date.now() - 30_000) } }
      );
      expect(issued.matchedCount).toBe(1);
    } finally {
      await conn.close();
    }

    // Submitting against the expired challenge triggers the real UI expired state & enables Resend code
    await page.getByTestId('otp-code-input').fill('123456');
    const expiredVerifyPromise = page.waitForResponse(
      (res) => res.url().startsWith(`${apiUrl}/api/v1/auth/phone/verify-otp`) && res.request().method() === 'POST'
    );
    await page.getByText('Verify', { exact: true }).click();
    expect((await expiredVerifyPromise).status()).toBeGreaterThanOrEqual(400);
    expect((await readStoredTokens(page)).accessToken).toBeNull();

    // Click the actual rendered Resend code button
    const resendBtn = page.getByRole('button', { name: 'Resend code' });
    await expect(resendBtn).toBeVisible({ timeout: 5_000 });
    const secondReqPromise = page.waitForResponse(
      (res) => res.url().startsWith(`${apiUrl}/api/v1/auth/phone/request-otp`) && res.request().method() === 'POST'
    );
    await resendBtn.click();
    const secondReqRes = await secondReqPromise;
    expect(secondReqRes.status()).toBe(200);
    const secondChallengeId = ((await secondReqRes.json()) as { data: { challengeId: string } }).data.challengeId;
    expect(secondChallengeId).not.toBe(firstChallengeId);

    // Prior challenge must be consumed/superseded in MongoDB
    const conn2 = await mongoose.createConnection(getMongoUri()).asPromise();
    try {
      const oldDoc = await conn2.db!.collection('authchallenges').findOne({
        _id: new mongoose.Types.ObjectId(firstChallengeId),
      });
      // An expired document may already have been deleted by MongoDB's TTL monitor.
      if (oldDoc) expect(oldDoc.consumed).toBe(true);
      const usable = await conn2.db!.collection('authchallenges').find({
        channel: 'phone_sms', target: e164Phone, consumed: false,
      }).toArray();
      expect(usable.map(doc => String(doc._id))).toEqual([secondChallengeId]);
    } finally {
      await conn2.close();
    }

    // Newest challenge verifies cleanly through the rendered UI and creates valid tokens
    await page.getByTestId('otp-code-input').fill('123456');
    const verifyPromise = page.waitForResponse(
      (res) => res.url().startsWith(`${apiUrl}/api/v1/auth/phone/verify-otp`) && res.request().method() === 'POST'
    );
    await page.getByText('Verify', { exact: true }).click();
    expect((await verifyPromise).status()).toBe(200);
    await expect
      .poll(async () => (await readStoredTokens(page)).accessToken)
      .toBeTruthy();
  });

  test('B02-R3: normal 30s OTP cooldown ticks down to Resend code without expiring challenge', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const localPhone = makeUniqueIndianPhone();
    const apiUrl = getApiUrl();
    const clientIp = nextSyntheticClientIp();

    await page.setExtraHTTPHeaders({ 'x-forwarded-for': clientIp });
    await openPhoneSheet(page, 'SMS');
    await page.getByPlaceholder('9876543210').fill(localPhone);
    const firstReqPromise = page.waitForResponse(
      (res) => res.url().startsWith(`${apiUrl}/api/v1/auth/phone/request-otp`) && res.request().method() === 'POST'
    );
    await page.getByText('Send code', { exact: true }).click();
    const firstReqRes = await firstReqPromise;
    expect(firstReqRes.status()).toBe(200);
    const firstChallengeId = ((await firstReqRes.json()) as { data: { challengeId: string } }).data.challengeId;
    await expect(page).toHaveURL(/\/code-verification/);

    // Countdown must be active initially and Resend code button must NOT yet be available
    await expect(page.getByText(/Resend code in 00:/i)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Resend code' })).not.toBeVisible();

    // Wait naturally for the real 30s client cooldown to finish without expiring the challenge
    const resendBtn = page.getByRole('button', { name: 'Resend code' });
    await expect(resendBtn).toBeVisible({ timeout: 36_000 });

    // Confirm challenge is still active (not expired) in MongoDB before resend
    const conn = await mongoose.createConnection(getMongoUri()).asPromise();
    try {
      const beforeDoc = await conn.db!.collection('authchallenges').findOne({
        _id: new mongoose.Types.ObjectId(firstChallengeId),
      });
      expect(beforeDoc?.consumed).toBe(false);
      expect(new Date(beforeDoc?.expiresAt).getTime()).toBeGreaterThan(Date.now());
      expect(Date.now() - new Date(beforeDoc?.createdAt).getTime()).toBeGreaterThanOrEqual(30_000);
    } finally {
      await conn.close();
    }

    const secondReqPromise = page.waitForResponse(
      (res) => res.url().startsWith(`${apiUrl}/api/v1/auth/phone/request-otp`) && res.request().method() === 'POST'
    );
    await resendBtn.click();
    const secondReqRes = await secondReqPromise;
    expect(secondReqRes.status()).toBe(200);
    const secondChallengeId = ((await secondReqRes.json()) as { data: { challengeId: string } }).data.challengeId;
    expect(secondChallengeId).not.toBe(firstChallengeId);

    // Prior challenge must be superseded/consumed in MongoDB
    const conn2 = await mongoose.createConnection(getMongoUri()).asPromise();
    try {
      const oldDoc = await conn2.db!.collection('authchallenges').findOne({
        _id: new mongoose.Types.ObjectId(firstChallengeId),
      });
      expect(oldDoc?.consumed).toBe(true);
    } finally {
      await conn2.close();
    }

    await expect(page.getByText(/Resend code in 00:/i)).toBeVisible();
    await expect(resendBtn).not.toBeVisible();
    // Verify new OTP challenge through the rendered UI
    await page.getByTestId('otp-code-input').fill('123456');
    const verifyPromise = page.waitForResponse(
      (res) => res.url().startsWith(`${apiUrl}/api/v1/auth/phone/verify-otp`) && res.request().method() === 'POST'
    );
    await page.getByText('Verify', { exact: true }).click();
    expect((await verifyPromise).status()).toBe(200);
    await expect
      .poll(async () => (await readStoredTokens(page)).accessToken)
      .toBeTruthy();
  });
});
