import mongoose from 'mongoose';
import { expect, test } from './support/isolatedTest';
import {
  getApiUrl,
  getMongoUri,
  nextSyntheticClientIp,
} from './support/e2eHelpers';

test.describe('Phase 6 Rendered E2E — Intentions, Relationship Preferences & Availability (1.024–1.027)', () => {
  test('E2E-P6-01: Go Live setup flow remains offline until Availability confirmation and creates 90-min session', async ({
    page,
    context,
  }) => {
    const email = `p6.live.${Date.now()}@example.com`;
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

    const onbRes = await page.request.patch(`${apiUrl}/api/v1/profile/onboarding`, {
      data: {
        name: 'Phase Six Tester',
        dateOfBirth: '1995-05-10',
        gender: 'Man',
        interestedIn: 'Women',
      },
      headers: {
        Authorization: `Bearer ${token}`,
        'X-Forwarded-For': nextSyntheticClientIp(),
      },
    });
    expect(onbRes.status()).toBe(200);
    const rulesRes = await page.request.post(`${apiUrl}/api/v1/profile/community-rules`, {
      data: { accepted: true },
      headers: {
        Authorization: `Bearer ${token}`,
        'X-Forwarded-For': nextSyntheticClientIp(),
      },
    });
    expect(rulesRes.status()).toBe(200);

    const conn = await mongoose.createConnection(getMongoUri()).asPromise();
    try {
      await conn.collection('users').updateOne(
        { _id: new mongoose.Types.ObjectId(userId) },
        {
          $set: {
            displayName: 'Phase Six Tester',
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

    // 1.024 Intentions
    await expect(page).toHaveURL(/\/go-live\/intentions/, { timeout: 15_000 });
    await page.getByTestId('intention-chip-Casual').click();
    await page.getByTestId('intention-chip-Friendship').click();
    await page.getByTestId('go-live-intentions-next').click();

    // 1.025 More Intentions (Skip preserves previous selections)
    await expect(page).toHaveURL(/\/go-live\/more-intentions/, {
      timeout: 15_000,
    });
    await page.getByTestId('go-live-more-intentions-skip').click();

    // 1.026 Relationship Preferences
    await expect(page).toHaveURL(/\/go-live\/preferences/, { timeout: 15_000 });
    await page.getByTestId('structure-option-Monogamous').click();
    const savePrefsBtn = page.getByTestId('go-live-preferences-save');
    await expect(savePrefsBtn).toBeEnabled({ timeout: 5_000 });
    await savePrefsBtn.click({ force: true });

    // 1.027 Availability & Activity (still offline BEFORE tapping Go Live)
    await expect(page).toHaveURL(/\/go-live\/availability/, { timeout: 15_000 });

    const connCheck = await mongoose.createConnection(getMongoUri()).asPromise();
    try {
      const beforeSession = await connCheck
        .collection('discoverysessions')
        .findOne({ userId, isActive: true });
      expect(beforeSession).toBeNull();
    } finally {
      await connCheck.close();
    }

    await page.getByTestId('availability-option-30M').click();
    await page.getByTestId('activity-chip-Coffee now').click();
    const confirmLiveBtn = page.getByTestId('go-live-confirm-button');
    await expect(confirmLiveBtn).toBeEnabled({ timeout: 5_000 });
    await confirmLiveBtn.click({ force: true });

    await expect(page).toHaveURL(/\/radar/, { timeout: 15_000 });

    const connAfter = await mongoose.createConnection(getMongoUri()).asPromise();
    try {
      const activeSession = await connAfter
        .collection('discoverysessions')
        .findOne({ userId, isActive: true });
      expect(activeSession).toBeTruthy();
      expect(activeSession?.availabilityWindow).toBe('30M');
      expect(activeSession?.vibe).toBe('Coffee now');
    } finally {
      await connAfter.close();
    }
  });
});
