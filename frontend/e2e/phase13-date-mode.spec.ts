import mongoose from 'mongoose';
import { test, expect } from './support/isolatedTest';
import { getApiUrl, getMongoUri, nextSyntheticClientIp } from './support/e2eHelpers';

async function setupConfirmedDateForPhase13(
  page: import('@playwright/test').Page,
  apiUrl: string
) {
  const createUser = async (
    tag: string,
    gender: 'Man' | 'Women',
    interestedIn: 'Men' | 'Women'
  ) => {
    const email = `p13-${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@example.com`;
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
      data: { name: `Phase13 ${tag}`, dateOfBirth: '1996-05-15', gender, interestedIn },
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
            displayName: `Phase13 ${tag}`,
            dateOfBirth: new Date('1996-05-15'),
            gender,
            interestedIn,
            isProfileComplete: true,
            isPhotoVerified: true,
            isAgeVerified: true,
            isOnboardingComplete: true,
            onboardingStep: 'ONBOARDING_COMPLETED',
          },
        }
      );
    } finally {
      await conn.close();
    }
    return { email, password, token, userId };
  };

  const userA = await createUser('A', 'Women', 'Men');
  const userB = await createUser('B', 'Man', 'Women');

  const conn = await mongoose.createConnection(getMongoUri()).asPromise();
  let matchId = '';
  try {
    const [aId, bId] = [userA.userId, userB.userId].sort();
    const matchRes = await conn.collection('matches').insertOne({
      users: [aId, bId],
      userPairKey: `${aId}:${bId}`,
      status: 'PENDING_DATE',
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    matchId = matchRes.insertedId.toString();
  } finally {
    await conn.close();
  }

  const inviteRes = await page.request.post(`${apiUrl}/api/v1/dates/invite`, {
    data: {
      matchId,
      activity: 'Coffee',
      budgetTier: '$$',
      placeId: 'gp-cafe-1',
      spotName: 'Third Wave Coffee',
      scheduledTime: 'Tomorrow evening',
      scheduledFor: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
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

test('Phase 13 E2E: Explicit Start Date -> Date Mode -> Fake Call -> End Date (Leave early) & Feedback/Report options', async ({
  page,
}) => {
  test.setTimeout(60_000);
  const apiUrl = getApiUrl();
  const { userA, userB, matchId, dateId } = await setupConfirmedDateForPhase13(page, apiUrl);

  await page.goto('/?authMethod=email&emailMode=password');
  await page.getByPlaceholder('you@example.com').fill(userA.email);
  await page.getByPlaceholder('Password (min 8 chars)').fill(userA.password);
  await page.getByText('Continue', { exact: true }).click();
  await page.waitForURL((url) => !url.pathname.includes('auth') && url.pathname !== '/', {
    timeout: 15_000,
  });

  await page.goto(`/date-confirmed?dateId=${dateId}&matchId=${matchId}`);
  await expect(page.getByTestId('date-confirmed-start-date-btn')).toBeVisible({ timeout: 10_000 });

  await page.getByTestId('date-confirmed-start-date-btn').click();
  await page.waitForURL((url) => url.pathname.includes('/date-mode/'), { timeout: 10_000 });

  await expect(page.getByTestId('datemode-elapsed-meta')).toContainText('Third Wave Coffee', {
    timeout: 10_000,
  });
  const meta = await page.getByTestId('datemode-elapsed-meta').textContent();
  expect(meta).not.toContain('Public Café');

  // Fake Call works locally
  await page.getByTestId('datemode-fakecall-btn').click();
  await expect(page.getByTestId('fake-call-modal')).toBeVisible({ timeout: 5_000 });
  await page.getByTestId('fake-call-decline-btn').click();
  await expect(page.getByTestId('fake-call-modal')).toBeHidden({ timeout: 5_000 });

  // End Date with explicit Leave Date (reachedHomeSafely: false)
  await page.getByText('End Date & Check Home').click();
  await expect(page.getByTestId('end-date-modal')).toBeVisible({ timeout: 5_000 });
  await page.getByTestId('end-date-leave-btn').click();

  await expect(page.getByTestId('datemode-ended-screen')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId('datemode-feedback-btn')).toBeVisible();
  await expect(page.getByTestId('datemode-ended-report-btn')).toBeVisible();
  await expect(page.getByTestId('datemode-ended-skip-btn')).toBeVisible();

  // Click Leave Private Feedback -> opens dedicated Private Date Feedback screen (not Invitation declined)
  await page.getByTestId('datemode-feedback-btn').click();
  await expect(page.getByTestId('date-feedback-title')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText('Invitation declined')).toBeHidden();
  await page.getByTestId('date-feedback-meet-again-YES').click();
  await page.getByTestId('date-feedback-respectful-yes').click();
  await page.getByText('Submit Feedback', { exact: true }).click();
  await expect(page.getByTestId('date-feedback-submitted')).toBeVisible({ timeout: 10_000 });

  // Return to ended screen and click actual Report Partner button -> navigates to Safety Center with partner preselected & modal open
  await page.goBack();
  await expect(page.getByTestId('datemode-ended-report-btn')).toBeVisible({ timeout: 10_000 });
  await page.getByTestId('datemode-ended-report-btn').click();
  await expect(page).toHaveURL(/\/safety-center\?.*reportUserId=/);
  await expect(page.getByTestId('report-submit-btn')).toBeVisible({ timeout: 10_000 });
});
