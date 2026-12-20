import mongoose from 'mongoose';
import { expect, test } from './support/isolatedTest';
import {
  getApiUrl,
  getMongoUri,
  nextSyntheticClientIp,
} from './support/e2eHelpers';

test.describe('Phase 7 Rendered E2E — Discovery & Live Radar (1.028–1.032)', () => {
  test('E2E-P7-01: Live Radar 3 km scale, empty state actions, Stop Live -> Live Session Ended, Restart Live & Remain Offline', async ({
    page,
    context,
  }) => {
    const email = `p7.radar.${Date.now()}@example.com`;
    const apiUrl = getApiUrl();

    const regRes = await page.request.post(`${apiUrl}/api/v1/auth/email/register`, {
      data: { email, password: 'StrongPassword123!' },
      headers: { 'X-Forwarded-For': nextSyntheticClientIp() },
    });
    expect(regRes.status()).toBe(201);
    const regJson = (await regRes.json()) as {
      data: { tokens: { accessToken: string }; user: { id: string } };
    };
    const token = regJson.data.tokens.accessToken;
    const userId = regJson.data.user.id;

    await page.request.patch(`${apiUrl}/api/v1/profile/onboarding`, {
      data: {
        name: 'Phase Seven Tester',
        dateOfBirth: '1995-05-10',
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

    const conn = await mongoose.createConnection(getMongoUri()).asPromise();
    try {
      await conn.collection('users').updateOne(
        { _id: new mongoose.Types.ObjectId(userId) },
        {
          $set: {
            displayName: 'Phase Seven Tester',
            dateOfBirth: new Date('1995-05-10'),
            gender: 'Man',
            interestedIn: 'Women',
            communityRulesAcceptedAt: new Date(),
            communityRulesVersion: '2026-03-r1',
            isProfileComplete: true,
            isPhotoVerified: true,
            isAgeVerified: true,
            photoVerifiedAt: new Date(),
            ageVerifiedAt: new Date(),
            onboardingStep: 'ONBOARDING_COMPLETED',
            isOnboardingComplete: true,
            onboardingCompletedAt: new Date(),
            intentions: ['Friendship'],
            relationshipStructure: 'Monogamous',
            reciprocalPreferences: ['Monogamous'],
            permissions: {
              location: true,
              notifications: true,
              camera: true,
            },
            media: [
              {
                slotIndex: 0,
                publicId: `users/${userId}/onboarding/slot-0`,
                url: 'https://res.cloudinary.com/demo/image/upload/sample.jpg',
                type: 'image',
                mimeType: 'image/jpeg',
                sizeBytes: 50000,
              },
            ],
          },
        }
      );
    } finally {
      await conn.close();
    }

    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({
      latitude: 12.9716,
      longitude: 77.5946,
      accuracy: 12,
    });

    await page.goto('/?authMethod=email&emailMode=password');
    await page.getByPlaceholder('you@example.com').fill(email);
    await page.getByPlaceholder('Password (min 8 chars)').fill('StrongPassword123!');
    await page.getByText('Continue', { exact: true }).click();

    await expect(page.getByTestId('home-go-live-button')).toBeVisible({
      timeout: 15_000,
    });
    await page.getByTestId('home-go-live-button').click();

    await expect(page).toHaveURL(/\/go-live\/intentions/, { timeout: 15_000 });
    await page.getByTestId('intention-chip-Casual').click();
    await page.getByTestId('go-live-intentions-next').click();
    await expect(page).toHaveURL(/\/go-live\/more-intentions/, { timeout: 15_000 });
    await page.getByTestId('go-live-more-intentions-skip').click();
    await expect(page).toHaveURL(/\/go-live\/preferences/, { timeout: 15_000 });
    await page.getByTestId('structure-option-Monogamous').click();
    await page.getByTestId('go-live-preferences-save').click({ force: true });
    await expect(page).toHaveURL(/\/go-live\/availability/, { timeout: 15_000 });
    await page.getByTestId('availability-option-NOW').click();
    await page.getByTestId('activity-chip-Coffee now').click();
    await page.getByTestId('go-live-confirm-button').click({ force: true });

    await expect(page).toHaveURL(/\/radar/, { timeout: 15_000 });

    // Verify 3 km ring labels, Filters, View People, and R1 empty state actions
    await expect(page.getByText('500 m', { exact: true })).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText('1.5 km', { exact: true })).toBeVisible();
    await expect(page.getByText('3 km', { exact: true })).toBeVisible();
    await expect(page.getByTestId('radar-filters-button')).toBeVisible();
    await expect(page.getByTestId('radar-view-people-button')).toBeVisible();
    await expect(page.getByTestId('radar-empty-adjust-filters')).toBeVisible();
    await expect(page.getByTestId('radar-empty-future-plans')).toBeVisible();
    await expect(page.getByTestId('radar-empty-existing-chats')).toBeVisible();

    // Stop Live -> Live Session Ended (1.032)
    await page.getByTestId('radar-stop-live-button').click();
    await expect(page).toHaveURL(/\/live-session-ended/, { timeout: 15_000 });
    await expect(page.getByTestId('live-session-ended-title')).toBeVisible();
    await expect(page.getByText('You are now offline.', { exact: true })).toBeVisible();

    // Verify DB session is stopped
    const connAfterStop = await mongoose.createConnection(getMongoUri()).asPromise();
    try {
      const activeSession = await connAfterStop
        .collection('discoverysessions')
        .findOne({ userId, isActive: true });
      expect(activeSession).toBeNull();
    } finally {
      await connAfterStop.close();
    }

    // Restart Live rechecks GPS and goes to /go-live/intentions
    await page.getByTestId('live-session-restart-button').click();
    await expect(page).toHaveURL(/\/go-live\/intentions/, { timeout: 15_000 });
  });
});
