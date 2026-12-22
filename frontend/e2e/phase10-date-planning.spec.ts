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
  const email = `p10.${tag}.${Date.now()}@example.com`;
  const password = 'StrongPassword123!';
  const apiUrl = getApiUrl();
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

  const conn = await mongoose.createConnection(getMongoUri()).asPromise();
  try {
    await conn.collection('users').updateOne(
      { _id: new mongoose.Types.ObjectId(userId) },
      {
        $set: {
          displayName: `Phase10 ${tag}`,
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
          availabilityWindow: 'NOW',
          preferredActivity: 'Coffee now',
          media: [
            {
              slotIndex: 0,
              url: 'https://res.cloudinary.com/demo/image/upload/v1/sample.jpg',
              publicId: `p10-${tag}`,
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
      latitude: 13.0827,
      longitude: 80.2707,
      accuracyMeters: 15,
      capturedAt: new Date().toISOString(),
    },
    headers: {
      Authorization: `Bearer ${token}`,
      'X-Forwarded-For': nextSyntheticClientIp(),
    },
  });

  return { token, userId, email, password };
}

test('Phase 10 E2E: Plan Date -> Review -> Pending -> Counter -> Accept -> Confirmed -> Upcoming -> Cancel -> Decline', async ({
  page,
  context,
  browser,
}) => {
  test.setTimeout(60_000);
  const apiUrl = getApiUrl();
  const userA = await createReadyUser(page, 'a', 'Man', 'Women');
  const userB = await createReadyUser(page, 'b', 'Women', 'Men');

  // Mutual match via /api/v1/interest
  const likeA = await page.request.post(`${apiUrl}/api/v1/interest`, {
    data: { toUserId: userB.userId, action: 'INTERESTED' },
    headers: {
      Authorization: `Bearer ${userA.token}`,
      'X-Forwarded-For': nextSyntheticClientIp(),
    },
  });
  expect(likeA.status()).toBe(200);

  const likeB = await page.request.post(`${apiUrl}/api/v1/interest`, {
    data: { toUserId: userA.userId, action: 'INTERESTED' },
    headers: {
      Authorization: `Bearer ${userB.token}`,
      'X-Forwarded-For': nextSyntheticClientIp(),
    },
  });
  expect(likeB.status()).toBe(200);

  const matchesRes = await page.request.get(`${apiUrl}/api/v1/matches`, {
    headers: { Authorization: `Bearer ${userA.token}` },
  });
  const matchesJson = (await matchesRes.json()) as {
    data: { activeMatches: { id: string }[] };
  };
  const matchId = matchesJson.data.activeMatches[0].id;

  // Exercise real backend GET /api/v1/dates/spots (backed by isolated test PlacesService in e2eServerBootstrap)
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 13.0827, longitude: 80.2707 });

  // Log in as User A
  await page.goto('/?authMethod=email&emailMode=password');
  await page.getByPlaceholder('you@example.com').fill(userA.email);
  await page.getByPlaceholder('Password (min 8 chars)').fill(userA.password);
  await page.getByText('Continue', { exact: true }).click();
  await page.waitForURL(/\/(tabs|home)/);

  await page.goto(`/plan-date?matchId=${encodeURIComponent(matchId)}`);
  await expect(page.getByText('Third Wave Coffee')).toBeVisible();
  await page.getByText('Third Wave Coffee').click();
  await page.getByText('Review proposal').click();
  await expect(page.getByTestId('proposal-review-card')).toBeVisible();
  await page.getByText('Send invite').click();
  await expect(page.getByTestId('proposal-sent-state')).toBeVisible();

  // Log in as User B in an isolated browser context
  const contextB = await browser.newContext();
  await contextB.grantPermissions(['geolocation']);
  await contextB.setGeolocation({ latitude: 13.0827, longitude: 80.2707 });
  const pageB = await contextB.newPage();

  try {
    await pageB.goto('/?authMethod=email&emailMode=password');
    await pageB.getByPlaceholder('you@example.com').fill(userB.email);
    await pageB.getByPlaceholder('Password (min 8 chars)').fill(userB.password);
    await pageB.getByText('Continue', { exact: true }).click();
    await pageB.waitForURL(/\/(tabs|home)/);

    // User B counters the proposal
    await pageB.goto(`/chat/${encodeURIComponent(matchId)}`);
    await expect(pageB.getByTestId('chat-invite-banner')).toBeVisible();
    await pageB.getByTestId('chat-invite-counter').click();
    await expect(pageB.getByText('Counterproposal', { exact: true })).toBeVisible();
    await pageB.getByText('Send counterproposal').click();
    await pageB.waitForURL(/\/chat\//);

    // User A accepts the counterproposal
    await page.goto(`/chat/${encodeURIComponent(matchId)}`);
    await expect(page.getByTestId('chat-invite-banner')).toBeVisible();
    await page.getByTestId('chat-invite-accept').click();

    await expect(page.getByTestId('date-confirmed-title')).toBeVisible();
    await expect(page.getByTestId('date-confirmed-approval-badge')).toContainText('Both Approved');

    // User B navigates to Upcoming Dates (separate from chat) and sees the confirmed date
    await pageB.goto('/upcoming-dates');
    await expect(pageB.getByText('Phase10 a · Third Wave Coffee')).toBeVisible();

    // Upcoming Dates shows confirmed date with Reschedule action for User A
    await page.goto('/upcoming-dates');
    await expect(page.getByText('Phase10 b · Third Wave Coffee')).toBeVisible();

    // Cancel Date from Date Confirmed -> navigates to Cancelled outcome and auto-refreshes User B's Upcoming Dates
    await page.getByText('View plan').first().click();
    await expect(page.getByTestId('date-confirmed-title')).toBeVisible();
    await page.getByText('Cancel Date').click();
    await page.getByText('Confirm Cancel').click();
    await expect(page.getByTestId('date-outcome-title')).toHaveText('Date cancelled');

    // User B did not manually refresh, yet Upcoming Dates updates automatically
    await expect(pageB.getByTestId('upcoming-dates-empty')).toBeVisible();

    await page.goto('/upcoming-dates');
    await expect(page.getByTestId('upcoming-dates-empty')).toBeVisible();

    // Propose again and User B declines -> Declined outcome screen
    await page.goto(`/plan-date?matchId=${encodeURIComponent(matchId)}`);
    await expect(page.getByText('Third Wave Coffee')).toBeVisible();
    await page.getByText('Third Wave Coffee').click();
    await page.getByLabel('Review proposal').click({ force: true });
    await expect(page.getByTestId('proposal-review-card')).toBeVisible();
    await page.getByLabel('Send invite').click({ force: true });
    await expect(page.getByTestId('proposal-sent-state')).toBeVisible();
    // Proposer opens chat so real-time decline transitions proposer to Declined outcome too
    await page.goto(`/chat/${encodeURIComponent(matchId)}`);
    await expect(page.getByPlaceholder('Type a message...')).toBeVisible();

    await pageB.goto(`/chat/${encodeURIComponent(matchId)}`);
    await expect(pageB.getByTestId('chat-invite-banner')).toBeVisible();
    await pageB.getByTestId('chat-invite-decline').click();
    await expect(pageB.getByTestId('date-outcome-title')).toHaveText('Invitation declined');

    // Proposer (User A) also sees declined outcome and retains active chat & empty upcoming dates
    await expect(page.getByTestId('date-outcome-title')).toHaveText('Invitation declined');
    await page.goto('/upcoming-dates');
    await expect(page.getByTestId('upcoming-dates-empty')).toBeVisible();
    await page.goto(`/chat/${encodeURIComponent(matchId)}`);
    await expect(page.getByPlaceholder('Type a message...')).toBeVisible();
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

test('Phase 10 E2E: expired invitation auto-expires and cannot be accepted', async ({
  page,
  context,
}) => {
  test.setTimeout(45_000);
  const apiUrl = getApiUrl();
  const userA = await createReadyUser(page, 'exp-a', 'Man', 'Women');
  const userB = await createReadyUser(page, 'exp-b', 'Women', 'Men');

  try {
    await page.request.post(`${apiUrl}/api/v1/interest`, {
      data: { toUserId: userB.userId, action: 'INTERESTED' },
      headers: { Authorization: `Bearer ${userA.token}`, 'X-Forwarded-For': nextSyntheticClientIp() },
    });
    await page.request.post(`${apiUrl}/api/v1/interest`, {
      data: { toUserId: userA.userId, action: 'INTERESTED' },
      headers: { Authorization: `Bearer ${userB.token}`, 'X-Forwarded-For': nextSyntheticClientIp() },
    });
    const matchesRes = await page.request.get(`${apiUrl}/api/v1/matches`, {
      headers: { Authorization: `Bearer ${userA.token}` },
    });
    const matchesJson = (await matchesRes.json()) as { data: { activeMatches: { id: string }[] } };
    const matchId = matchesJson.data.activeMatches[0].id;

    // Create invite via real backend API
    const futureIso = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const inviteRes = await page.request.post(`${apiUrl}/api/v1/dates/invite`, {
      data: {
        matchId,
        placeId: 'gp-cafe-1',
        spotName: 'Third Wave Coffee',
        scheduledTime: 'Tomorrow evening',
        scheduledFor: futureIso,
        activity: 'Coffee',
        budgetTier: '$$',
      },
      headers: { Authorization: `Bearer ${userA.token}`, 'X-Forwarded-For': nextSyntheticClientIp() },
    });
    expect(inviteRes.status()).toBe(201);
    const inviteId = ((await inviteRes.json()) as { data: { dateInvite: { id: string } } }).data.dateInvite.id;

    // Backdate expiresAt in isolated MongoDB to simulate elapsed invitation TTL
    const conn = await mongoose.createConnection(getMongoUri()).asPromise();
    try {
      const past = new Date(Date.now() - 60_000);
      await conn.collection('dateinvites').updateOne(
        { _id: new mongoose.Types.ObjectId(inviteId) },
        { $set: { expiresAt: past } }
      );
      await conn.collection('dateplans').updateOne(
        { legacySourceId: inviteId },
        { $set: { expiresAt: past } }
      );
    } finally {
      await conn.close();
    }

    // Recipient attempts to accept expired invite -> rejected cleanly and marked EXPIRED
    const acceptExpiredRes = await page.request.patch(`${apiUrl}/api/v1/dates/${inviteId}/respond`, {
      data: { action: 'ACCEPT', version: 1 },
      headers: { Authorization: `Bearer ${userB.token}`, 'X-Forwarded-For': nextSyntheticClientIp() },
    });
    expect(acceptExpiredRes.status()).toBe(400);

    const detailsAfterExpiry = await page.request.get(`${apiUrl}/api/v1/dates/${inviteId}`, {
      headers: { Authorization: `Bearer ${userB.token}` },
    });
    expect(detailsAfterExpiry.status()).toBe(200);
    const detailsJson = (await detailsAfterExpiry.json()) as {
      data: { dateInvite: { status: string } };
    };
    expect(detailsJson.data.dateInvite.status).toBe('EXPIRED');

    // Log in as User B and verify chat has no active pending invite banner & outcome screen shows expired
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({ latitude: 13.0827, longitude: 80.2707 });
    await page.goto('/?authMethod=email&emailMode=password');
    await page.getByPlaceholder('you@example.com').fill(userB.email);
    await page.getByPlaceholder('Password (min 8 chars)').fill(userB.password);
    await page.getByText('Continue', { exact: true }).click();
    await page.waitForURL(/\/(tabs|home)/);

    await page.goto(`/chat/${encodeURIComponent(matchId)}`);
    await expect(page.getByTestId('chat-invite-banner')).toHaveCount(0);

    await page.goto(`/date-outcome?status=EXPIRED&matchId=${encodeURIComponent(matchId)}`);
    await expect(page.getByTestId('date-outcome-title')).toHaveText('Invitation expired');
  } finally {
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
