import mongoose from 'mongoose';
import { expect, test } from './support/isolatedTest';
import { getApiUrl, getMongoUri, nextSyntheticClientIp } from './support/e2eHelpers';

test.describe('Phase 5 Rendered E2E — Home, Location Gates & Explore (1.020–1.023)', () => {
  test('E2E-P5-01: Live Home without emergency contact, Location Permission/Unavailable recovery to Chats & 3km Explore', async ({
    page,
  }) => {
    const email = `p5.home.${Date.now()}@example.com`;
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

    // Complete onboarding + rules via API, then mark verified+completed in isolated E2E MongoDB (0 trusted contacts)
    await page.request.patch(`${apiUrl}/api/v1/profile/onboarding`, {
      data: {
        name: 'Home Tester',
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
            isPhotoVerified: true,
            isAgeVerified: true,
            photoVerifiedAt: new Date(),
            ageVerifiedAt: new Date(),
            onboardingStep: 'ONBOARDING_COMPLETED',
            isOnboardingComplete: true,
            onboardingCompletedAt: new Date(),
          },
        }
      );
    } finally {
      await conn.close();
    }

    // Sign in via UI -> lands on Home (1.020)
    await page.goto('/?authMethod=email&emailMode=password');
    await page.getByPlaceholder('you@example.com').fill(email);
    await page.getByPlaceholder('Password (min 8 chars)').fill('StrongPassword123!');
    await page.getByText('Continue', { exact: true }).click();

    await expect(page.getByText('Go Live', { exact: true })).toBeVisible({
      timeout: 15_000,
    });
    await expect(
      page.getByText('Explore nearby (private)', { exact: true })
    ).toBeVisible();
    await expect(page.getByText(/Nearby: Within 3 km/i)).toBeVisible();

    // Location Permission (1.021) renders <=3 km explanation
    await page.goto('/location-permission?target=explore');
    await expect(page.getByText('Enable precise location')).toBeVisible({
      timeout: 15_000,
    });

    // Location Unavailable (1.022) keeps Existing Chats accessible
    await page.goto('/location-unavailable?reason=stale&target=explore');
    await expect(page.getByText('Location unavailable')).toBeVisible({
      timeout: 15_000,
    });
    await page.getByText('Existing chats', { exact: true }).click();
    await expect(page).toHaveURL(/\/chats/, { timeout: 15_000 });
  });

  test('E2E-P5-02: Explore renders <=3km candidate, navigates to profile and Back to /explore, and redirects on GPS loss', async ({
    page,
    context,
  }) => {
    const apiUrl = getApiUrl();
    const suffix = Date.now();
    const registerVerifiedUser = async (
      email: string,
      name: string,
      gender: 'Man' | 'Women',
      interestedIn: 'Men' | 'Women',
      lat: number,
      lng: number
    ) => {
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
        data: { name, dateOfBirth: '1995-05-10', gender, interestedIn },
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
                  publicId: `meetnow/e2e/${userId}/slot-0`,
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
      const locRes = await page.request.post(`${apiUrl}/api/v1/location/update`, {
        data: {
          latitude: lat,
          longitude: lng,
          accuracyMeters: 10,
          capturedAt: new Date().toISOString(),
        },
        headers: {
          Authorization: `Bearer ${token}`,
          'X-Forwarded-For': nextSyntheticClientIp(),
        },
      });
      expect(locRes.status()).toBe(200);
      return { email, token, userId };
    };

    // Use isolated region (New Delhi) so concurrent/prior specs at Bengaluru never collide in Explore
    const baseLat = 28.6139;
    const baseLng = 77.2090;
    const latOffset = (meters: number) => baseLat + (meters / 6371000) * (180 / Math.PI);

    const explorer = await registerVerifiedUser(
      `p5.exp.${suffix}@example.com`,
      'Explorer',
      'Man',
      'Women',
      baseLat,
      baseLng
    );
    const nearCand = await registerVerifiedUser(
      `p5.near.${suffix}@example.com`,
      'NearPriya',
      'Women',
      'Men',
      latOffset(1200),
      baseLng
    );
    const farCand = await registerVerifiedUser(
      `p5.far.${suffix}@example.com`,
      'FarAsha',
      'Women',
      'Men',
      latOffset(3001),
      baseLng
    );

    try {
      await context.grantPermissions(['geolocation']);
      await context.setGeolocation({ latitude: baseLat, longitude: baseLng, accuracy: 12 });

      await page.goto('/?authMethod=email&emailMode=password');
      await page.getByPlaceholder('you@example.com').fill(explorer.email);
      await page.getByPlaceholder('Password (min 8 chars)').fill('StrongPassword123!');
      await page.getByText('Continue', { exact: true }).click();
      await expect(page.getByText('Go Live', { exact: true })).toBeVisible({ timeout: 15_000 });

      await page.goto('/explore');
      await expect(page.getByText(/NearPriya/)).toBeVisible({ timeout: 15_000 });
      await expect(page.getByText(/FarAsha/)).toHaveCount(0);

      // Click card -> /explore/[userId], then Back -> /explore
      await page.getByText(/NearPriya/).click();
      await expect(page).toHaveURL(new RegExp(`/explore/${nearCand.userId}`), {
        timeout: 15_000,
      });
      await page.getByTestId('profile-back').click();
      await expect(page).toHaveURL(/\/explore$/, { timeout: 15_000 });
    } finally {
      const cleanupConn = await mongoose.createConnection(getMongoUri()).asPromise();
      try {
        const ids = [explorer.userId, nearCand.userId, farCand.userId];
        const objIds = ids.map((id) => new mongoose.Types.ObjectId(id));
        await cleanupConn.collection('users').deleteMany({ _id: { $in: objIds } });
        await cleanupConn.collection('radarlocations').deleteMany({ userId: { $in: ids } });
      } finally {
        await cleanupConn.close();
      }
    }

    // Keep the valid server fix. Permission loss alone must close the visible feed.
    await expect(page.getByRole('button', { name: 'Pass', exact: true })).toBeVisible();
    await expect(page.getByText(/NearPriya/).filter({ visible: true })).toHaveCount(1);
    await context.clearPermissions();
    await expect(page).toHaveURL(/\/location-unavailable/, { timeout: 15_000 });
    await expect(page.getByText(/NearPriya/)).toHaveCount(0);
  });
});
