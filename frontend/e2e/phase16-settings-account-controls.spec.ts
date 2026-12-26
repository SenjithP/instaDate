import mongoose from 'mongoose';
import { test, expect } from './support/isolatedTest';
import { getApiUrl, getMongoUri, nextSyntheticClientIp } from './support/e2eHelpers';

test('Phase 16 E2E: Settings Hub -> Privacy -> Notifications -> Accessibility -> Export -> Logout', async ({
  page,
}) => {
  test.setTimeout(60_000);
  const apiUrl = getApiUrl();

  const email = `e2e-p16-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@example.com`;
  const password = 'ValidPassword!123';
  const regRes = await page.request.post(`${apiUrl}/api/v1/auth/email/register`, {
    data: { email, password },
    headers: { 'X-Forwarded-For': nextSyntheticClientIp() },
  });
  expect(regRes.status()).toBe(201);
  const regJson = (await regRes.json()) as {
    data: { user: { id: string } };
  };
  const userId = regJson.data.user.id;

  const conn = await mongoose.createConnection(getMongoUri()).asPromise();
  try {
    await conn.collection('users').updateOne(
      { _id: new mongoose.Types.ObjectId(userId) },
      {
        $set: {
          displayName: 'Phase Sixteen User',
          dateOfBirth: new Date('1996-05-15'),
          age: 30,
          gender: 'Women',
          interestedIn: 'Men',
          isActive: true,
          isProfileComplete: true,
          isPhotoVerified: true,
          isAgeVerified: true,
          isOnboardingComplete: true,
          onboardingStep: 'ONBOARDING_COMPLETED',
          communityRulesAcceptedAt: new Date(),
          permissionsComplete: true,
          media: [
            {
              slotIndex: 0,
              publicId: `users/${userId}/onboarding/slot-0`,
              url: `https://res.cloudinary.com/demo/image/upload/users/${userId}/onboarding/slot-0.jpg`,
              type: 'image',
              mimeType: 'image/jpeg',
              sizeBytes: 1024,
            },
          ],
        },
      }
    );
  } finally {
    await conn.close();
  }

  await page.goto('/?authMethod=email&emailMode=password');
  await page.getByPlaceholder('you@example.com').fill(email);
  await page.getByPlaceholder('Password (min 8 chars)').fill(password);
  await page.getByText('Continue', { exact: true }).click();
  await page.waitForURL((url) => !url.pathname.includes('auth') && url.pathname !== '/', {
    timeout: 15_000,
  });

  // Me -> Settings Hub
  await page.getByText('Me', { exact: true }).click();
  await page.getByTestId('me-settings-btn').click();
  await expect(page.getByTestId('settings-screen-title')).toBeVisible({ timeout: 10_000 });

  // Privacy Settings
  await page.getByTestId('settings-privacy-btn').click();
  await expect(page.getByTestId('privacy-screen-title')).toBeVisible({ timeout: 10_000 });
  await Promise.all([
    page.waitForResponse((r) => r.url().includes('/api/v1/settings') && r.request().method() === 'PATCH'),
    page.getByText('Contacts Only', { exact: true }).click(),
  ]);
  await page.getByTestId('privacy-back-btn').click();

  // Notification Settings
  await page.getByTestId('settings-notifications-btn').click();
  await expect(page.getByTestId('notifications-screen-title')).toBeVisible({ timeout: 10_000 });
  await Promise.all([
    page.waitForResponse((r) => r.url().includes('/api/v1/settings') && r.request().method() === 'PATCH'),
    page.getByTestId('quiet-hours-save-btn').click(),
  ]);
  await page.getByTestId('notifications-back-btn').click();

  // Accessibility Settings
  await page.getByTestId('settings-accessibility-btn').click();
  await expect(page.getByTestId('accessibility-screen-title')).toBeVisible({ timeout: 10_000 });
  await Promise.all([
    page.waitForResponse((r) => r.url().includes('/api/v1/settings') && r.request().method() === 'PATCH'),
    page.getByText('Large', { exact: true }).click(),
  ]);
  await page.getByTestId('accessibility-back-btn').click();

  // Export My Data with ReauthModal
  await page.getByTestId('settings-export-data-btn').click();
  await expect(page.getByTestId('export-data-title')).toBeVisible({ timeout: 10_000 });
  await page.getByTestId('export-request-btn').click();
  await page.getByTestId('reauth-password-input').fill(password);
  await Promise.all([
    page.waitForResponse((r) => r.url().includes('/api/v1/exports') && r.request().method() === 'POST'),
    page.getByTestId('reauth-confirm-btn').click(),
  ]);
  await expect(page.getByTestId('export-status-card')).toBeVisible({ timeout: 10_000 });
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('export-download-btn').click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^purpleflag-export-.*\.json$/);
  await expect(page.getByTestId('export-preview-card')).toBeVisible({ timeout: 10_000 });
  await page.getByTestId('export-data-back-btn').click();

  // Help navigation -> Help Center
  await page.getByTestId('settings-help-btn').click();
  await expect(page.getByText('Help Center', { exact: true })).toBeVisible({ timeout: 10_000 });
  await page.goBack();
  await expect(page.getByTestId('settings-screen-title')).toBeVisible({ timeout: 10_000 });

  // Account Settings -> Logout Cancel -> Confirm -> Re-login -> Confirmed Account Deletion
  await page.getByTestId('settings-logout-btn').click();
  await expect(page.getByTestId('logout-confirm-modal')).toBeVisible({ timeout: 10_000 });
  await page.getByTestId('logout-cancel-btn').click();
  await expect(page.getByTestId('settings-screen-title')).toBeVisible();

  // Confirm Account Deletion via Account Settings -> Delete Account
  await page.getByTestId('settings-account-btn').click();
  await expect(page.getByTestId('account-settings-title')).toBeVisible({ timeout: 10_000 });
  await page.getByTestId('account-delete-btn').click();
  await expect(page.getByTestId('delete-account-title')).toBeVisible({ timeout: 10_000 });
  await page.getByTestId('delete-account-reason-input').fill('Testing complete deletion flow');
  await page.getByTestId('delete-account-confirm-btn').click();
  await page.getByTestId('reauth-password-input').fill(password);
  await Promise.all([
    page.waitForResponse((r) => r.url().includes('/api/v1/settings/account') && r.request().method() === 'DELETE'),
    page.getByTestId('reauth-confirm-btn').click(),
  ]);
  await expect(page.getByText('Continue with WhatsApp')).toBeVisible({ timeout: 15_000 });
});
