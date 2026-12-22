import mongoose from 'mongoose';
import { test, expect } from './support/isolatedTest';
import { getApiUrl, getMongoUri, nextSyntheticClientIp } from './support/e2eHelpers';

test('Phase 15 E2E: Me hub -> Edit Essentials -> Personal Details -> Profile Preview -> Done', async ({
  page,
}) => {
  test.setTimeout(60_000);
  const apiUrl = getApiUrl();

  const email = `e2e-p15-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@example.com`;
  const password = 'ValidPassword!123';
  const regRes = await page.request.post(`${apiUrl}/api/v1/auth/email/register`, {
    data: { email, password },
    headers: { 'X-Forwarded-For': nextSyntheticClientIp() },
  });
  expect(regRes.status()).toBe(201);
  const regJson = (await regRes.json()) as {
    data: { tokens: { accessToken: string }; user: { id: string } };
  };
  const userId = regJson.data.user.id;

  const conn = await mongoose.createConnection(getMongoUri()).asPromise();
  try {
    await conn.collection('users').updateOne(
      { _id: new mongoose.Types.ObjectId(userId) },
      {
        $set: {
          displayName: 'Phase15 User',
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
            {
              slotIndex: 1,
              publicId: `users/${userId}/onboarding/slot-1`,
              url: `https://res.cloudinary.com/demo/image/upload/users/${userId}/onboarding/slot-1.jpg`,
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

  // Navigate via Me tab -> Settings -> back
  await page.getByText('Me', { exact: true }).click();
  await expect(page.getByTestId('me-settings-btn')).toBeVisible({ timeout: 10_000 });
  await page.getByTestId('me-settings-btn').click();
  await expect(page.getByTestId('settings-screen-title')).toBeVisible({ timeout: 10_000 });
  await page.getByTestId('settings-back-btn').click();

  // Me -> Edit profile -> Edit Essentials -> save -> back
  await page.getByTestId('me-edit-profile-btn').click();
  await page.getByTestId('edit-profile-essentials-btn').click();
  await expect(page.getByTestId('edit-essentials-title')).toBeVisible({ timeout: 10_000 });
  await page.getByTestId('edit-essentials-name-input').fill('Phase Fifteen Renamed');
  await Promise.all([
    page.waitForResponse(
      (r) => r.url().includes('/api/v1/profile/edit') && r.request().method() === 'PATCH'
    ),
    page.getByText('Save Essentials', { exact: true }).click(),
  ]);

  // Edit profile -> Personal Details -> save -> back
  await expect(page.getByTestId('edit-profile-personal-details-btn')).toBeVisible({ timeout: 10_000 });
  await page.getByTestId('edit-profile-personal-details-btn').click();
  await expect(page.getByTestId('personal-details-title')).toBeVisible({ timeout: 10_000 });
  await page.getByTestId('personal-details-city-input').fill('Bengaluru');
  await Promise.all([
    page.waitForResponse(
      (r) => r.url().includes('/api/v1/profile/edit') && r.request().method() === 'PATCH'
    ),
    page.getByText('Save Details', { exact: true }).click(),
  ]);

  // Skip Date vibes and Lets chat about modals, then Cancel back from Edit profile to Me hub
  await page.getByText('Date vibes', { exact: true }).click();
  await expect(page.getByTestId('date-vibes-skip-btn')).toBeVisible({ timeout: 10_000 });
  await page.getByTestId('date-vibes-skip-btn').click();
  await page.getByText('Lets chat about', { exact: true }).click();
  await expect(page.getByTestId('lets-chat-skip-btn')).toBeVisible({ timeout: 10_000 });
  await page.getByTestId('lets-chat-skip-btn').click();
  await expect(page.getByTestId('edit-profile-cancel-btn')).toBeVisible({ timeout: 10_000 });
  await page.getByTestId('edit-profile-cancel-btn').click();

  // Me -> Manage photos -> reorder -> delete -> save -> back
  await expect(page.getByTestId('me-manage-photos-btn')).toBeVisible({ timeout: 10_000 });
  await page.getByTestId('me-manage-photos-btn').click();
  await expect(page.getByTestId('manage-photos-title')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId('manage-photo-slot-1')).toBeVisible();
  await page.getByTestId('manage-photo-down-0').click();
  await page.getByTestId('manage-photo-delete-1').click();
  await Promise.all([
    page.waitForResponse(
      (r) => r.url().includes('/api/v1/profile/edit') && r.request().method() === 'PATCH'
    ),
    page.getByText('Save Photos', { exact: true }).click(),
  ]);

  // Me -> Preview profile -> verify updates -> Edit -> back -> Done
  await expect(page.getByTestId('me-preview-profile-btn')).toBeVisible({ timeout: 10_000 });
  await page.getByTestId('me-preview-profile-btn').click();
  await expect(page.getByText(/Phase Fifteen Renamed/).last()).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId('profile-preview-about-me-card').getByText(/Bengaluru/)).toBeVisible({
    timeout: 10_000,
  });
  await page.getByTestId('profile-preview-edit-btn').click();
  await expect(page.getByTestId('edit-profile-cancel-btn')).toBeVisible({ timeout: 10_000 });
  await page.getByTestId('edit-profile-cancel-btn').click();
  await expect(page.getByText('Done', { exact: true })).toBeVisible({ timeout: 10_000 });
  await page.getByText('Done', { exact: true }).click();
  await expect(page.getByTestId('me-edit-profile-btn')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText(/Phase Fifteen Renamed/).first()).toBeVisible({ timeout: 10_000 });
});
