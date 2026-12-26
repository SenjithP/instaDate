import mongoose from 'mongoose';
import { expect, test } from './support/isolatedTest';
import { getMongoUri, getApiUrl, nextSyntheticClientIp } from './support/e2eHelpers';

const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO7+X2QAAAAASUVORK5CYII=';

test.use({ extraHTTPHeaders: {} });

test.describe('Phase 4 Rendered E2E — Identity & Age Verification (1.013–1.019)', () => {
  test('E2E-P4-01: Verification restrictions, Camera Permission (1.013), Age Assurance gate & Status screen flow', async ({
    page,
  }) => {
    const email = `p4.verify.${Date.now()}@example.com`;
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

    await page.request.patch(`${apiUrl}/api/v1/profile/onboarding`, {
      data: {
        name: 'Verify Tester',
        dateOfBirth: '1996-08-12',
        gender: 'Man',
        interestedIn: 'Women',
      },
      headers: {
        Authorization: `Bearer ${token}`,
        'X-Forwarded-For': nextSyntheticClientIp(),
      },
    });
    await page.request.post(`${apiUrl}/api/v1/profile/community-rules`, {
      data: { accepted: true },
      headers: {
        Authorization: `Bearer ${token}`,
        'X-Forwarded-For': nextSyntheticClientIp(),
      },
    });

    // Sign in via UI -> lands on /media-prompts
    await page.goto('/?authMethod=email&emailMode=password');
    await page.getByPlaceholder('you@example.com').fill(email);
    await page.getByPlaceholder('Password (min 8 chars)').fill('StrongPassword123!');
    await page.getByText('Continue', { exact: true }).click();

    await expect(page).toHaveURL(/\/media-prompts/, { timeout: 15_000 });

    // Upload 1 real photo via Cloudinary to reach Phase 4 (/camera-permission)
    const fileChooserPromise = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: /Photo slot 1/i }).click();
    await page.getByText('Choose from Gallery').click();
    const fileChooser = await fileChooserPromise;
    await fileChooser.setFiles({
      name: 'avatar.png',
      mimeType: 'image/png',
      buffer: Buffer.from(TINY_PNG_BASE64, 'base64'),
    });

    const continueBtn = page.getByText('Continue', { exact: true });
    await expect(continueBtn).toBeEnabled({ timeout: 20_000 });
    await continueBtn.click();

    await expect(page).toHaveURL(/\/camera-permission/, { timeout: 15_000 });
    await expect(page.getByText('Camera access for live selfie')).toBeVisible({
      timeout: 15_000,
    });

    // Direct navigation to /verified MUST redirect away when unverified (1.019 restriction)
    await page.goto('/verified');
    await expect(page).not.toHaveURL(/\/verified/);

    // Direct navigation to /age-assurance MUST redirect back to /camera-permission when selfie not yet passed
    await page.goto('/age-assurance');
    await expect(page).not.toHaveURL(/\/age-assurance/);

    // Verification Status screen renders without granting discovery access
    await page.goto('/verification-status');
    await expect(page.getByText('Reviewing your verification')).toBeVisible({
      timeout: 15_000,
    });
  });
});

test('E2E-P4-02: rejected age check, appeal, polling and verified entry', async ({ page }) => {
  test.setTimeout(60000);
  const uri = getMongoUri();
  if (!uri.startsWith('mongodb://127.0.0.1:')) throw new Error('Isolated runner required');
  const conn = await mongoose.createConnection(uri).asPromise();
  try {
    const email = 'verification-' + Date.now() + '@example.com';
    const password = 'StrongPassword123!';
    const response = await page.request.post(getApiUrl() + '/api/v1/auth/email/register', {
      data: { email, password }, headers: { 'X-Forwarded-For': nextSyntheticClientIp() }
    });
    expect(response.status()).toBe(201);
    const users = conn.db!.collection('users');
    const account = await users.findOne({ email });
    expect(account).toBeTruthy();
    const userId = account!._id.toString();
    const now = new Date();
    await users.updateOne({ email }, { $set: {
      communityRulesAcceptedAt: now, isPhotoVerified: true, isAgeVerified: false,
      isProfileComplete: true, onboardingStep: 'MEDIA_PROMPTS_COMPLETED',
      displayName: 'Review Tester', dateOfBirth: new Date('1995-08-12'),
    } });
    const records = conn.db!.collection('verificationrecords');
    const base = { userId, provider: 'test', mediaUrls: [], createdAt: now, updatedAt: now };
    await records.insertOne({ ...base, type: 'LIVE_SELFIE', status: 'APPROVED' });
    const age = await records.insertOne({ ...base, type: 'AGE_ASSURANCE', status: 'REJECTED',
      failureReason: 'Please verify your age.' });
    await page.goto('/?authMethod=email&emailMode=password');
    await page.getByPlaceholder('you@example.com').fill(email);
    await page.getByPlaceholder('Password (min 8 chars)').fill(password);
    await page.getByText('Continue', { exact: true }).click();
    await expect(page).toHaveURL(/\/age-assurance/, { timeout: 15000 });
    await expect(page.getByTestId('age-consent-checkbox')).toBeVisible();
    // A government-ID retry must still require the live selfie. Simulate the
    // two persisted photo states without accessing a camera or live provider.
    await users.updateOne({ email }, { $set: { isPhotoVerified: false } });
    await page.goto('/age-assurance?method=GOVT_ID');
    await expect(page).toHaveURL(/\/camera-permission\?method=GOVT_ID/, { timeout: 15000 });
    await users.updateOne({ email }, { $set: { isPhotoVerified: true } });
    await page.goto('/photo-verification?method=GOVT_ID');
    await expect(page.getByText('Document type')).toBeVisible({ timeout: 15000 });
    await page.goto('/verification-status');
    await expect(page.getByTestId('verification-appeal-button')).toBeVisible({ timeout: 15000 });
    await page.getByTestId('verification-appeal-button').click();
    await page.getByTestId('appeal-reason-input').fill('Please review my verification again.');
    await page.getByTestId('appeal-submit-button').click();
    await expect(page.getByTestId('verification-status-card')).toBeVisible();
    expect((await records.findOne({ _id: age.insertedId }))?.status).toBe('APPEALED');
    expect((await users.findOne({ email }))?.isOnboardingComplete).toBe(false);
    // Drive the isolated reviewer state without contacting a production moderator.
    await users.updateOne({ email }, { $set: { isAgeVerified: true, ageVerifiedAt: new Date() } });
    await records.updateOne({ _id: age.insertedId }, { $set: {
      status: 'APPROVED', 'appeal.decision': 'APPROVED', 'appeal.reviewedAt': new Date()
    } });
    await page.getByTestId('verification-check-status').click();
    await expect(page.getByTestId('verified-safety-disclaimer')).toBeVisible({ timeout: 15000 });
    await page.getByTestId('verified-enter-app').click();
    await expect(page).toHaveURL(/\/($|\(tabs\)|home)/, { timeout: 15000 });
    await expect(page.getByTestId('home-go-live-button')).toBeVisible({ timeout: 15000 });
    expect((await users.findOne({ email }))?.isOnboardingComplete).toBe(true);
  } finally {
    await conn.close();
  }
});
