import { expect, test } from './support/isolatedTest';
import mongoose from 'mongoose';
import {
  apiRegisterSyntheticUser,
  getApiUrl,
  getMongoUri,
  makeUniqueEmail,
  openEmailPasswordSheet,
  readStoredTokens,
} from './support/e2eHelpers';

test.describe('Backend-Connected E2E — Email Registration & Login (E2E-02, E2E-03, E2E-04)', () => {
  test('E2E-04/E2E-02/E2E-03: real registration persists in MongoDB, wrong password returns 401 keeping email & clearing password, valid login returns 200', async ({
    browser,
    page,
  }) => {
    const email = makeUniqueEmail('reg-login');
    const password = 'ValidPassword!123';
    const apiUrl = getApiUrl();

    // 1. Real Registration via rendered UI (no mocked auth routes)
    await openEmailPasswordSheet(page);
    await page.getByText('Need an account? Register').click();
    await expect(page.getByText('Create Email Account')).toBeVisible();

    await page.getByPlaceholder('you@example.com').fill(email);
    await page.getByPlaceholder('Password (min 8 chars)').fill(password);

    const registerResponsePromise = page.waitForResponse(
      (res) => res.url().startsWith(`${apiUrl}/api/v1/auth/email/register`) && res.request().method() === 'POST'
    );
    await page.getByText('Create Account', { exact: true }).click();
    const registerResponse = await registerResponsePromise;
    expect(registerResponse.status()).toBe(201);

    // Verify tokens persisted in browser
    await expect.poll(async () => Boolean((await readStoredTokens(page)).accessToken)).toBe(true);

    // Verify user actually persisted in isolated MongoDB
    const conn = await mongoose.createConnection(getMongoUri()).asPromise();
    try {
      const userDoc = await conn.db!.collection('users').findOne({ email: email.toLowerCase() });
      expect(userDoc).not.toBeNull();
      expect(userDoc?.email).toBe(email.toLowerCase());
    } finally {
      await conn.close();
    }

    // Verify explicit authenticated onboarding destination (B-01: neither blank nor wrong screen)
    await expect(page.getByText('Choose sign-in')).not.toBeVisible();
    await expect(page.getByText('Just a few details to complete your profile')).toBeVisible();

    // 2. Independent browser context: invalid password (401) retains email and clears password
    const secondContext = await browser.newContext();
    const secondPage = await secondContext.newPage();
    try {
      await openEmailPasswordSheet(secondPage);
      await secondPage.getByPlaceholder('you@example.com').fill(email);
      await secondPage.getByPlaceholder('Password (min 8 chars)').fill('WrongPass!999');

      const badLoginPromise = secondPage.waitForResponse(
        (res) => res.url().startsWith(`${apiUrl}/api/v1/auth/email/login`) && res.request().method() === 'POST'
      );
      await secondPage.getByText('Continue', { exact: true }).click();
      const badLoginRes = await badLoginPromise;
      expect(badLoginRes.status()).toBe(401);

      // Email remains populated, password is cleared, no tokens created
      await expect(secondPage.getByPlaceholder('you@example.com')).toHaveValue(email);
      await expect(secondPage.getByPlaceholder('Password (min 8 chars)')).toHaveValue('');
      const tokensAfterBad = await readStoredTokens(secondPage);
      expect(tokensAfterBad.accessToken).toBeNull();
      expect(tokensAfterBad.refreshToken).toBeNull();

      // 3. Successful retry with correct password (200)
      await secondPage.getByPlaceholder('Password (min 8 chars)').fill(password);
      const goodLoginPromise = secondPage.waitForResponse(
        (res) => res.url().startsWith(`${apiUrl}/api/v1/auth/email/login`) && res.request().method() === 'POST'
      );
      await secondPage.getByText('Continue', { exact: true }).click();
      const goodLoginRes = await goodLoginPromise;
      expect(goodLoginRes.status()).toBe(200);

      await expect.poll(async () => Boolean((await readStoredTokens(secondPage)).accessToken)).toBe(true);
      await expect(secondPage.getByText('Choose sign-in')).not.toBeVisible();
      await expect(secondPage.getByText('Just a few details to complete your profile')).toBeVisible();
    } finally {
      await secondContext.close();
    }
  });

  test('E2E-04: duplicate email registration is rejected by real backend without creating session', async ({
    page,
    request,
  }) => {
    const email = makeUniqueEmail('dup-reg');
    const password = 'ValidPassword!123';
    const apiUrl = getApiUrl();

    await apiRegisterSyntheticUser(request, { email, password });

    await openEmailPasswordSheet(page);
    await page.getByText('Need an account? Register').click();
    await page.getByPlaceholder('you@example.com').fill(email);
    await page.getByPlaceholder('Password (min 8 chars)').fill(password);

    const dupPromise = page.waitForResponse(
      (res) => res.url().startsWith(`${apiUrl}/api/v1/auth/email/register`) && res.request().method() === 'POST'
    );
    await page.getByText('Create Account', { exact: true }).click();
    const dupRes = await dupPromise;
    expect(dupRes.status()).toBe(409);

    const tokens = await readStoredTokens(page);
    expect(tokens.accessToken).toBeNull();
  });

  test('B01-R1: existing onboarded eligible account email login routes to authenticated hub, not onboarding', async ({
    page,
    request,
  }) => {
    const email = makeUniqueEmail('onboarded-login');
    const password = 'ValidPassword!123';
    const apiUrl = getApiUrl();

    const user = await apiRegisterSyntheticUser(request, { email, password });

    // Mark account as fully onboarded & eligible in isolated MongoDB
    const conn = await mongoose.createConnection(getMongoUri()).asPromise();
    try {
      await conn.db!.collection('users').updateOne(
        { _id: new mongoose.Types.ObjectId(user.userId) },
        {
          $set: {
            displayName: 'Eligible User',
            isProfileComplete: true,
            isPhotoVerified: true,
            isOnboardingComplete: true,
            onboardingStep: 'ONBOARDING_COMPLETED',
            communityRulesAcceptedAt: new Date(),
          },
        }
      );
    } finally {
      await conn.close();
    }

    await openEmailPasswordSheet(page);
    await page.getByPlaceholder('you@example.com').fill(email);
    await page.getByPlaceholder('Password (min 8 chars)').fill(password);

    const loginPromise = page.waitForResponse(
      (res) => res.url().startsWith(`${apiUrl}/api/v1/auth/email/login`) && res.request().method() === 'POST'
    );
    await page.getByText('Continue', { exact: true }).click();
    expect((await loginPromise).status()).toBe(200);

    await expect.poll(async () => Boolean((await readStoredTokens(page)).accessToken)).toBe(true);
    await expect(page.getByText('Ready to go out?', { exact: true })).toBeVisible();
    await expect(page.getByText('Just a few details to complete your profile')).not.toBeVisible();
    await expect(page.getByText('Choose sign-in')).not.toBeVisible();
  });
});
