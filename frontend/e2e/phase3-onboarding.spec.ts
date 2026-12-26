import { expect, test } from './support/isolatedTest';
import { getApiUrl, nextSyntheticClientIp } from './support/e2eHelpers';

const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO7+X2QAAAAASUVORK5CYII=';

// Do not inject x-forwarded-for on cross-origin Cloudinary uploads (breaks CORS preflight)
test.use({ extraHTTPHeaders: {} });

test.describe('Phase 3 Rendered E2E — Onboarding & Eligibility (1.009–1.012)', () => {
  test('E2E-P3-01: Adult onboarding -> Community Rules gate -> Real Cloudinary Photo Upload (1 photo, optional prompts) -> Phase 4 handoff & persistence', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const email = `p3.adult.${Date.now()}@example.com`;
    const apiUrl = getApiUrl();

    const regRes = await page.request.post(`${apiUrl}/api/v1/auth/email/register`, {
      data: { email, password: 'StrongPassword123!' },
      headers: { 'X-Forwarded-For': nextSyntheticClientIp() },
    });
    expect(regRes.status()).toBe(201);

    await page.goto('/?authMethod=email&emailMode=password');
    await page.getByPlaceholder('you@example.com').fill(email);
    await page.getByPlaceholder('Password (min 8 chars)').fill('StrongPassword123!');
    await page.getByText('Continue', { exact: true }).click();

    // Basic details screen (1.009): no mandatory Show Gender field, has Back & Log out
    await expect(page.getByText('Date of Birth', { exact: true })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByRole('button', { name: 'Back', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Log out', exact: true })).toBeVisible();
    await expect(page.getByText(/Show your gender on your profile/i)).toHaveCount(0);

    await page.getByPlaceholder('Enter your name').fill('Maya Lin');
    await page.getByLabel('Date of Birth').click();
    await page.getByText('Confirm').click();
    await page.getByText('Women', { exact: true }).first().click();
    await page.getByText('Everyone', { exact: true }).click();
    await page.getByText('Continue', { exact: true }).click();

    // Advances to Community Rules (1.011)
    await expect(page).toHaveURL(/\/community-rules/, { timeout: 15_000 });
    await expect(page.getByText('Community Rules')).toBeVisible();
    await expect(page.getByText(/Terms & Adult Eligibility/i)).toBeVisible();

    // Attempting to deep-link to /media-prompts before accepting redirects back to /community-rules
    await page.goto('/media-prompts');
    await expect(page).toHaveURL(/\/community-rules/, { timeout: 10_000 });

    // Accept community rules -> advances to Photo Upload (1.012)
    await page.getByTestId('community-rules-checkbox').click();
    await page.getByTestId('community-rules-continue').click();
    await expect(page).toHaveURL(/\/media-prompts/, { timeout: 15_000 });
    await expect(page.getByText(/Add 1–4 photos/i)).toBeVisible();

    // Real Cloudinary signed upload via Camera/Gallery source chooser (no mocked provider responses)
    const sigPromise = page.waitForResponse(
      (r) =>
        r.url().includes('/api/v1/profile/media/upload-signature') &&
        r.request().method() === 'POST'
    );
    const fileChooserPromise = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: /Photo slot 1/i }).click();
    await expect(page.getByText('Take Photo')).toBeVisible();
    await page.getByText('Choose from Gallery').click();
    const fileChooser = await fileChooserPromise;
    await fileChooser.setFiles({
      name: 'avatar.png',
      mimeType: 'image/png',
      buffer: Buffer.from(TINY_PNG_BASE64, 'base64'),
    });

    const sigRes = await sigPromise;
    expect(sigRes.status()).toBe(200);

    const savePromise = page.waitForResponse(
      (r) => r.url().includes('/api/v1/profile/media-prompts') && r.request().method() === 'PATCH'
    );
    const continueBtn = page.getByText('Continue', { exact: true });
    await expect(continueBtn).toBeEnabled({ timeout: 20_000 });
    await continueBtn.click();

    const saveRes = await savePromise;
    expect(saveRes.status()).toBe(200);

    // Advances to Phase 4 (/camera-permission) and persists across reload
    await expect(page).toHaveURL(/\/camera-permission/, { timeout: 15_000 });
    await page.reload();
    await expect(page).toHaveURL(/\/camera-permission/, { timeout: 15_000 });
  });

  test('E2E-P3-02: Underage user gets HTTP 403 block, routes to Age Restriction (1.010), submits Support ticket with retry, and exits cleanly', async ({
    page,
  }) => {
    const email = `p3.underage.${Date.now()}@example.com`;
    const apiUrl = getApiUrl();

    const regRes = await page.request.post(`${apiUrl}/api/v1/auth/email/register`, {
      data: { email, password: 'StrongPassword123!' },
      headers: { 'X-Forwarded-For': nextSyntheticClientIp() },
    });
    expect(regRes.status()).toBe(201);
    const regJson = (await regRes.json()) as {
      data: { tokens: { accessToken: string } };
    };
    const token = regJson.data.tokens.accessToken;

    const now = new Date();
    const underageDob = new Date(
      Date.UTC(now.getUTCFullYear() - 18, now.getUTCMonth(), now.getUTCDate() + 1)
    )
      .toISOString()
      .split('T')[0];

    const onboardRes = await page.request.patch(`${apiUrl}/api/v1/profile/onboarding`, {
      data: {
        name: 'Young Tester',
        dateOfBirth: underageDob,
        gender: 'Women',
        interestedIn: 'Everyone',
      },
      headers: {
        Authorization: `Bearer ${token}`,
        'X-Forwarded-For': nextSyntheticClientIp(),
      },
    });
    expect(onboardRes.status()).toBe(403);

    // Log in via UI -> immediately routed to /age-restriction
    await page.goto('/?authMethod=email&emailMode=password');
    await page.getByPlaceholder('you@example.com').fill(email);
    await page.getByPlaceholder('Password (min 8 chars)').fill('StrongPassword123!');
    await page.getByText('Continue', { exact: true }).click();

    await expect(page).toHaveURL(/\/age-restriction/, { timeout: 15_000 });
    await expect(page.getByText('Age Restriction')).toBeVisible();

    // Direct navigation to onboarding routes must keep underage user blocked on /age-restriction
    for (const blockedPath of ['/profile-setup', '/community-rules', '/media-prompts']) {
      await page.goto(blockedPath);
      await expect(page).toHaveURL(/\/age-restriction/, { timeout: 10_000 });
    }

    // Open in-app Support -> test network failure + retry -> real 201 ticket submission
    await page.getByText('Contact Support').click();
    await expect(page).toHaveURL(/\/help-center\?topic=age-restriction/, {
      timeout: 10_000,
    });
    await expect(page.getByText('Age Eligibility & DOB Correction')).toBeVisible();

    await page
      .getByPlaceholder('Explain your date of birth correction (min 10 chars)')
      .fill('I accidentally picked the wrong year when entering my date of birth.');

    await page.route(
      '**/api/v1/support/tickets',
      (route) => route.abort('failed'),
      { times: 1 }
    );
    await page.getByRole('button', { name: 'Submit Support Ticket' }).click();
    await expect(page.getByRole('button', { name: 'Retry support ticket' })).toBeVisible({
      timeout: 10_000,
    });

    const ticketPromise = page.waitForResponse(
      (r) => r.url().includes('/api/v1/support/tickets') && r.request().method() === 'POST'
    );
    await page.getByRole('button', { name: 'Retry support ticket' }).click();
    const ticketRes = await ticketPromise;
    expect(ticketRes.status()).toBe(201);
    await expect(page.getByText('Support Ticket Submitted')).toBeVisible();

    await page.getByRole('button', { name: 'Back' }).click();
    await expect(page).toHaveURL(/\/age-restriction/, { timeout: 10_000 });

    // Tap Exit -> signs out cleanly to Welcome (1.001)
    await page.getByText('Exit', { exact: true }).click();
    await expect(page.getByText('Continue with Email')).toBeVisible({ timeout: 15_000 });
  });
});
