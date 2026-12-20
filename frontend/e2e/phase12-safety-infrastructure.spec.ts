import mongoose from 'mongoose';
import { test, expect } from './support/isolatedTest';
import { getApiUrl, getMongoUri, nextSyntheticClientIp } from './support/e2eHelpers';

async function createConfirmedDateForTwoUsers(
  page: import('@playwright/test').Page,
  apiUrl: string
) {
  const createUser = async (
    tag: string,
    gender: 'Man' | 'Women',
    interestedIn: 'Men' | 'Women',
    lat: number,
    lng: number
  ) => {
    const email = `p12-${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@example.com`;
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
      data: { name: `Phase12 ${tag}`, dateOfBirth: '1996-05-15', gender, interestedIn },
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
            displayName: `Phase12 ${tag}`,
            dateOfBirth: new Date('1996-05-15'),
            gender,
            interestedIn,
            phoneE164: tag === 'a' ? '+14155550101' : '+14155550102',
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
                publicId: `p12-${tag}`,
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

  const userA = await createUser('a', 'Man', 'Women', 12.9, 77.5946);
  const userB = await createUser('b', 'Women', 'Men', 12.902, 77.5946);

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

test('Phase 12 E2E: Trusted Contact Opt-In -> Share Date Plan -> 2.5s SOS Hold & Live Link -> Cancel & Revoke', async ({
  page,
  context,
}) => {
  test.setTimeout(60_000);
  const apiUrl = getApiUrl();
  const { userA, matchId, dateId } = await createConfirmedDateForTwoUsers(page, apiUrl);

  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 12.9716, longitude: 77.5946 });

  // Log in User A
  await page.goto('/?authMethod=email&emailMode=password');
  await page.getByPlaceholder('you@example.com').fill(userA.email);
  await page.getByPlaceholder('Password (min 8 chars)').fill(userA.password);
  await page.getByText('Continue', { exact: true }).click();
  await page.waitForURL((url) => !url.pathname.includes('auth') && url.pathname !== '/', {
    timeout: 15_000,
  });

  // 1. Safety Center: Add trusted contact, edit name, confirm via token, trigger 2.5s SOS
  await page.goto('/safety-center');
  await expect(page.getByText('Safety center')).toBeVisible({ timeout: 10_000 });

  await page.getByPlaceholder('Name').fill('Sam Safety');
  await page.getByPlaceholder('Phone number').fill('+14155550200');
  await page.getByText('Add trusted contact', { exact: true }).click();

  await expect(page.getByText('Pending confirmation')).toBeVisible({ timeout: 10_000 });

  // Fetch consentToken from MongoDB and confirm contact opt-in
  const conn = await mongoose.createConnection(getMongoUri()).asPromise();
  let contactId = '';
  try {
    const doc = await conn.collection('trustedcontacts').findOne({ userId: userA.userId });
    expect(doc).toBeTruthy();
    contactId = String(doc?._id);
    const consentToken = String(doc?.consentToken);
    const confirmRes = await page.request.get(`${apiUrl}/api/v1/safety/trusted-contacts/confirm/${consentToken}`);
    expect(confirmRes.status()).toBe(200);
  } finally {
    await conn.close();
  }

  await page.reload();
  await expect(page.getByTestId(`contact-consent-badge-${contactId}`)).toHaveText('Confirmed', {
    timeout: 10_000,
  });

  // Hold SOS button for 2.6 seconds
  const holdBtn = page.getByTestId('safety-sos-hold-btn');
  await holdBtn.scrollIntoViewIfNeeded();
  const box = await holdBtn.boundingBox();
  expect(box).toBeTruthy();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(2800);

  await expect(page.getByTestId('safety-sos-status-card')).toBeVisible({ timeout: 10_000 });
  await page.mouse.up();
  const activeSosRes = await page.request.get(`${apiUrl}/api/v1/sos/active?source=SAFETY_CENTER`, {
    headers: { Authorization: `Bearer ${userA.token}` },
  });
  expect(activeSosRes.status()).toBe(200);
  const activeSosBody = (await activeSosRes.json()) as {
    data?: { activeSos?: Array<{ failedRecipients?: unknown[] }> };
  };
  expect(Array.isArray(activeSosBody.data?.activeSos?.[0]?.failedRecipients)).toBe(true);
  await page.getByTestId('safety-cancel-sos-btn').click();
  await expect(page.getByTestId('safety-sos-status-card')).toBeHidden({ timeout: 10_000 });

  // 2. Date Confirmed: Share date plan with 8h expiry, verify public HTML, then revoke
  await page.goto(`/date-confirmed?dateId=${dateId}&matchId=${matchId}`);
  await expect(page.getByTestId('date-confirmed-title')).toBeVisible({ timeout: 10_000 });

  await page.getByTestId('date-confirmed-share').click();
  await page.getByTestId('share-expiry-8h').click();
  await page.getByText('Create & Share Link', { exact: true }).click();

  const shareUrlText = await page.getByTestId('share-link-url').textContent();
  expect(shareUrlText).toContain('/safety/share/');
  const sharePathMatch = shareUrlText?.match(/(\/safety\/share\/[^\s]+)/);
  expect(sharePathMatch?.[1]).toBeTruthy();

  const publicHtmlRes = await page.request.get(`${apiUrl}${sharePathMatch![1]}`);
  expect(publicHtmlRes.status()).toBe(200);
  const publicHtml = await publicHtmlRes.text();
  expect(publicHtml).toContain('Third Wave Coffee');

  await page.getByText('Revoke link', { exact: true }).click();
  await expect(page.getByTestId('share-link-url')).toBeHidden({ timeout: 10_000 });

  const revokedHtmlRes = await page.request.get(`${apiUrl}${sharePathMatch![1]}`);
  expect(revokedHtmlRes.status()).toBe(410);
});
