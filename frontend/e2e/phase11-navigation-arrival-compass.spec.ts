import mongoose from 'mongoose';
import { test, expect } from './support/isolatedTest';
import { getApiUrl, getMongoUri, nextSyntheticClientIp } from './support/e2eHelpers';

async function createConfirmedDateForTwoUsers(
  page: import('@playwright/test').Page,
  apiUrl: string
) {
  const createUser = async (tag: string, gender: 'Man' | 'Women', interestedIn: 'Men' | 'Women', lat: number, lng: number) => {
    const email = `p11-${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@example.com`;
    const password = 'ValidPassword!123';
    const regRes = await page.request.post(`${apiUrl}/api/v1/auth/email/register`, {
      data: { email, password },
      headers: { 'X-Forwarded-For': nextSyntheticClientIp() },
    });
    expect(regRes.status()).toBe(201);
    const regJson = (await regRes.json()) as {
      data: { tokens: { accessToken: string }; user: { id: string } };
    };
    const token = regJson.data.tokens.accessToken;
    const userId = regJson.data.user.id;

    await page.request.patch(`${apiUrl}/api/v1/profile/onboarding`, {
      data: { name: `Phase11 ${tag}`, dateOfBirth: '1996-05-15', gender, interestedIn },
      headers: { Authorization: `Bearer ${token}`, 'X-Forwarded-For': nextSyntheticClientIp() },
    });
    await page.request.post(`${apiUrl}/api/v1/profile/community-rules`, {
      data: { accepted: true },
      headers: { Authorization: `Bearer ${token}`, 'X-Forwarded-For': nextSyntheticClientIp() },
    });

    const conn = await mongoose.createConnection(getMongoUri()).asPromise();
    try {
      await conn.collection('users').updateOne(
        { _id: new mongoose.Types.ObjectId(userId) },
        {
          $set: {
            displayName: `Phase11 ${tag}`,
            dateOfBirth: new Date('1996-05-15'),
            gender,
            interestedIn,
            communityRulesAcceptedAt: new Date(),
            communityRulesVersion: '2026-03-r1',
            isProfileComplete: true,
            isPhotoVerified: true,
            isAgeVerified: true,
            photoVerifiedAt: new Date(),
            ageVerifiedAt: new Date(),
            isOnboardingComplete: true,
            onboardingStep: 'ONBOARDING_COMPLETED',
            onboardingCompletedAt: new Date(),
            isPremium: false,
            intentions: ['Friendship'],
            relationshipStructure: 'Monogamous',
            reciprocalPreferences: ['Monogamous'],
            availabilityWindow: 'NOW',
            preferredActivity: 'Coffee now',
            media: [
              {
                slotIndex: 0,
                url: 'https://res.cloudinary.com/demo/image/upload/v1/sample.jpg',
                publicId: `p11-${tag}`,
              },
            ],
          },
        }
      );
    } finally {
      await conn.close();
    }

    await page.request.post(`${apiUrl}/api/v1/location/update`, {
      data: { latitude: lat, longitude: lng, accuracyMeters: 12, capturedAt: new Date().toISOString() },
      headers: { Authorization: `Bearer ${token}`, 'X-Forwarded-For': nextSyntheticClientIp() },
    });
    return { email, password, token, userId };
  };

  // User A is South (12.9000), User B is North (12.9020) (~222m apart, within 500m discovery range)
  const userA = await createUser('a', 'Man', 'Women', 12.9000, 77.5946);
  const userB = await createUser('b', 'Women', 'Men', 12.9020, 77.5946);

  const likeA = await page.request.post(`${apiUrl}/api/v1/interest`, {
    data: { toUserId: userB.userId, action: 'INTERESTED' },
    headers: { Authorization: `Bearer ${userA.token}`, 'X-Forwarded-For': nextSyntheticClientIp() },
  });
  expect(likeA.status()).toBe(200);
  const likeB = await page.request.post(`${apiUrl}/api/v1/interest`, {
    data: { toUserId: userA.userId, action: 'INTERESTED' },
    headers: { Authorization: `Bearer ${userB.token}`, 'X-Forwarded-For': nextSyntheticClientIp() },
  });
  expect(likeB.status()).toBe(200);

  const matchesRes = await page.request.get(`${apiUrl}/api/v1/matches`, {
    headers: { Authorization: `Bearer ${userA.token}` },
  });
  const matchId = ((await matchesRes.json()) as { data: { activeMatches: { id: string }[] } }).data
    .activeMatches[0].id;

  const inviteRes = await page.request.post(`${apiUrl}/api/v1/dates/invite`, {
    data: {
      matchId,
      placeId: 'gp-cafe-1',
      spotName: 'Third Wave Coffee',
      scheduledTime: 'Tomorrow evening',
      scheduledFor: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      activity: 'Coffee',
      budgetTier: '$$',
    },
    headers: { Authorization: `Bearer ${userA.token}`, 'X-Forwarded-For': nextSyntheticClientIp() },
  });
  expect(inviteRes.status()).toBe(201);
  const dateId = ((await inviteRes.json()) as { data: { dateInvite: { id: string } } }).data
    .dateInvite.id;

  const acceptRes = await page.request.patch(`${apiUrl}/api/v1/dates/${dateId}/respond`, {
    data: { action: 'ACCEPT', version: 1 },
    headers: { Authorization: `Bearer ${userB.token}`, 'X-Forwarded-For': nextSyntheticClientIp() },
  });
  expect(acceptRes.status()).toBe(200);

  return { userA, userB, matchId, dateId };
}

test('Phase 11 E2E: Confirmed Date -> Directions fallback -> Independent Arrival Status -> Two-User Compass N/S & Stop', async ({
  page,
  context,
  browser,
}) => {
  test.setTimeout(60_000);
  const apiUrl = getApiUrl();
  const { userA, userB, matchId, dateId } = await createConfirmedDateForTwoUsers(page, apiUrl);

  const contextB = await browser.newContext();
  try {
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({ latitude: 12.90, longitude: 77.5946 });
    await contextB.grantPermissions(['geolocation']);
    await contextB.setGeolocation({ latitude: 13.00, longitude: 77.5946 });

    // Log in User A and verify Confirmed Date has Directions, Arrival Status, and Compass
    await page.goto('/?authMethod=email&emailMode=password');
    await page.getByPlaceholder('you@example.com').fill(userA.email);
    await page.getByPlaceholder('Password (min 8 chars)').fill(userA.password);
    await page.getByText('Continue', { exact: true }).click();
    await page.waitForURL(/\/(tabs|home)/);

    await page.goto(`/date-confirmed?dateId=${encodeURIComponent(dateId)}&matchId=${encodeURIComponent(matchId)}`);
    await expect(page.getByText('Directions', { exact: true })).toBeVisible();
    await expect(page.getByText('Arrival Status', { exact: true })).toBeVisible();
    await expect(page.getByText('Compass', { exact: true })).toBeVisible();

    // Directions screen displays verified venue card + Open Maps + Copy Address
    await page.getByText('Directions', { exact: true }).click();
    await expect(page.getByTestId('directions-venue-card')).toBeVisible();
    await expect(page.getByTestId('directions-venue-card').getByText('Third Wave Coffee')).toBeVisible();
    await expect(page.getByTestId('directions-open-maps')).toBeVisible();
    await expect(page.getByTestId('directions-copy-address')).toBeVisible();

    // User A sets Arrival Status = EN_ROUTE using explicit Update button
    await page.goto(`/arrival-status?dateId=${encodeURIComponent(dateId)}`);
    await page.getByTestId('arrival-option-en-route').click();
    await page.getByTestId('arrival-update-btn').click();
    await expect(page.getByTestId('my-arrival-confirmed-badge')).toHaveText('Confirmed: On the way');

    // User B logs in and sets Arrival Status = ARRIVED independently
    const pageB = await contextB.newPage();
    await pageB.goto('/?authMethod=email&emailMode=password');
    await pageB.getByPlaceholder('you@example.com').fill(userB.email);
    await pageB.getByPlaceholder('Password (min 8 chars)').fill(userB.password);
    await pageB.getByText('Continue', { exact: true }).click();
    await pageB.waitForURL(/\/(tabs|home)/);

    await pageB.goto(`/arrival-status?dateId=${encodeURIComponent(dateId)}`);
    await expect(pageB.getByTestId('peer-arrival-badge')).toHaveText('On the way');
    await pageB.getByTestId('arrival-option-arrived').click();
    await pageB.getByTestId('arrival-update-btn').click();
    await expect(pageB.getByTestId('my-arrival-confirmed-badge')).toHaveText('Confirmed: I have arrived');

    // Reload User A's Arrival Status -> both statuses persist independently
    await page.reload();
    await expect(page.getByTestId('my-arrival-confirmed-badge')).toHaveText('Confirmed: On the way');
    await expect(page.getByTestId('peer-arrival-badge')).toHaveText('I have arrived');

    // Two-user Compass: both toggle ON -> User A sees North, User B sees South, no distance
    await page.goto(`/location-share/${encodeURIComponent(matchId)}?peerName=Priya`);
    await pageB.goto(`/location-share/${encodeURIComponent(matchId)}?peerName=Alex`);

    await page.getByRole('switch').click();
    await pageB.getByRole('switch').click();

    await expect(page.getByTestId('compass-headline')).toHaveText('Priya is N of you', { timeout: 10_000 });
    await expect(pageB.getByTestId('compass-headline')).toHaveText('Alex is S of you', { timeout: 10_000 });

    // Offline Stop while leaving Compass screen -> app-level recovery revokes when back online
    await page.context().setOffline(true);
    await page.getByText('Stop sharing').click();
    await expect(page.getByText('Compass is locked')).toBeVisible({ timeout: 10_000 });
    await page.goBack();
    await page.context().setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));

    // Verify server-side revocation completed even though userA left the Compass screen
    await expect
      .poll(
        async () => {
          const res = await page.request.get(`${apiUrl}/api/v1/matches/${matchId}/location-consent`, {
            headers: { Authorization: `Bearer ${userA.token}` },
          });
          const json = (await res.json()) as { data: { myConsent: boolean; active: boolean } };
          return json.data.myConsent === false && json.data.active === false;
        },
        { timeout: 10_000 }
      )
      .toBe(true);
  } finally {
    await contextB.close();
    const cleanupConn = await mongoose.createConnection(getMongoUri()).asPromise();
    try {
      const ids = [userA.userId, userB.userId];
      const objIds = ids.map((id) => new mongoose.Types.ObjectId(id));
      await cleanupConn.collection('users').deleteMany({ _id: { $in: objIds } });
      await cleanupConn.collection('radarlocations').deleteMany({ userId: { $in: ids } });
    } finally {
      await cleanupConn.close();
    }
  }
});
