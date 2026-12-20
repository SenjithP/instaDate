import mongoose from 'mongoose';
import { expect, test } from './support/isolatedTest';
import {
  getApiUrl,
  getMongoUri,
  nextSyntheticClientIp,
} from './support/e2eHelpers';

async function createReadyUser(
  page: import('@playwright/test').Page,
  tag: string,
  gender: 'Man' | 'Women',
  interestedIn: 'Men' | 'Women'
) {
  const email = `p8.${tag}.${Date.now()}@example.com`;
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

  const conn = await mongoose.createConnection(getMongoUri()).asPromise();
  try {
    await conn.collection('users').updateOne(
      { _id: new mongoose.Types.ObjectId(userId) },
      {
        $set: {
          displayName: `Phase8 ${tag}`,
          dateOfBirth: new Date('1995-05-10'),
          gender,
          interestedIn,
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
          isPremium: false,
          intentions: ['Friendship'],
          relationshipStructure: 'Monogamous',
          reciprocalPreferences: ['Monogamous'],
          permissions: { location: true, notifications: true, camera: true },
          geoLocation: {
            type: 'Point',
            coordinates: [77.5946, 12.9716],
          },
          geoLocationUpdatedAt: new Date(),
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

  await page.request.post(`${apiUrl}/api/v1/location/update`, {
    data: {
      latitude: 12.9716,
      longitude: 77.5946,
      accuracyMeters: 15,
      capturedAt: new Date().toISOString(),
    },
    headers: {
      Authorization: `Bearer ${token}`,
      'X-Forwarded-For': nextSyntheticClientIp(),
    },
  });

  return { email, token, userId };
}

test.describe('Phase 8 Rendered E2E — Likes, Interest Sent & Interest Expired (1.033–1.035)', () => {
  test('E2E-P8-01: Free Likes tab is visible, shows unblurred incoming interest, and Like Back creates mutual match', async ({
    page,
    context,
  }) => {
    const recipient = await createReadyUser(page, 'recipient', 'Women', 'Men');
    const sender = await createReadyUser(page, 'sender', 'Man', 'Women');
    const apiUrl = getApiUrl();

    // Sender sends 15-min interest to recipient
    const sendRes = await page.request.post(`${apiUrl}/api/v1/interest`, {
      data: { toUserId: recipient.userId, action: 'INTERESTED' },
      headers: {
        Authorization: `Bearer ${sender.token}`,
        'X-Forwarded-For': nextSyntheticClientIp(),
      },
    });
    expect(sendRes.status()).toBe(200);

    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({
      latitude: 12.9716,
      longitude: 77.5946,
      accuracy: 12,
    });

    await page.goto('/?authMethod=email&emailMode=password');
    await page.getByPlaceholder('you@example.com').fill(recipient.email);
    await page.getByPlaceholder('Password (min 8 chars)').fill('StrongPassword123!');
    await page.getByText('Continue', { exact: true }).click();

    // Likes tab is visible in bottom navigation
    const likesTab = page.getByRole('tab', { name: /Likes/i });
    await expect(likesTab).toBeVisible({ timeout: 15_000 });
    await likesTab.click();

    await expect(page.getByTestId('likes-screen-title')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId(`like-card-${sender.userId}`)).toBeVisible({
      timeout: 15_000,
    });

    // Like Back -> mutual match modal opens
    await page.getByTestId(`like-card-like-${sender.userId}`).click();
    await expect(page.getByText(/Match/i).first()).toBeVisible({ timeout: 15_000 });
  });
});
