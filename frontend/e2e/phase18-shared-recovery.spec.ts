import mongoose from 'mongoose';
import { test, expect } from './support/isolatedTest';
import { getApiUrl, getMongoUri, nextSyntheticClientIp } from './support/e2eHelpers';

test('Phase 18 E2E: Submission Lock & Retry -> Mutually Exclusive States -> Chat Undo/Done -> Draft Recovery', async ({
  page,
}) => {
  test.setTimeout(60_000);
  const apiUrl = getApiUrl();

  const email = `e2e-p18-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@example.com`;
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
  const matchObjectId = new mongoose.Types.ObjectId();
  const peerObjectId = new mongoose.Types.ObjectId();
  try {
    await conn.collection('users').updateOne(
      { _id: new mongoose.Types.ObjectId(userId) },
      {
        $set: {
          displayName: 'Phase Eighteen User',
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
    await conn.collection('users').insertOne({
      _id: peerObjectId,
      email: `e2e-p18-peer-${Date.now()}@example.com`,
      displayName: 'Jordan',
      dateOfBirth: new Date('1995-05-15'),
      age: 31,
      gender: 'Men',
      interestedIn: 'Women',
      isActive: true,
      isProfileComplete: true,
      isPhotoVerified: true,
      isAgeVerified: true,
      isOnboardingComplete: true,
      onboardingStep: 'ONBOARDING_COMPLETED',
    });
    const pairSorted = [userId, peerObjectId.toString()].sort();
    await conn.collection('matches').insertOne({
      _id: matchObjectId,
      users: [userId, peerObjectId.toString()],
      userPairKey: `${pairSorted[0]}:${pairSorted[1]}`,
      status: 'ACTIVE',
      expiresAt: new Date(Date.now() + 24 * 60 * 60_000),
      createdAt: new Date(),
      updatedAt: new Date(),
    });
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

  // 1. Notification Settings: double-tap submission lock + retry failed patch
  await page.goto('/notification-settings');
  await expect(page.getByTestId('quiet-hours-save-btn')).toBeVisible({ timeout: 10_000 });

  let patchCount = 0;
  await page.route('**/api/v1/settings', async (route) => {
    if (route.request().method() === 'PATCH') {
      patchCount += 1;
      if (patchCount === 1) {
        await new Promise((r) => setTimeout(r, 350));
        await route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ success: false, message: 'Temporary settings failure' }),
        });
        return;
      }
    }
    await route.continue();
  });

  // Double-click rapidly -> locked to 1 request while in flight
  await page.getByTestId('quiet-hours-save-btn').click();
  await page.getByTestId('quiet-hours-save-btn').click({ force: true });
  await expect(page.getByTestId('notifications-retry-btn')).toBeVisible({ timeout: 10_000 });
  expect(patchCount).toBe(1);

  await page.getByTestId('notifications-retry-btn').click();
  await expect(page.getByTestId('notifications-retry-btn')).toBeHidden({ timeout: 10_000 });
  expect(patchCount).toBe(2);
  await page.unroute('**/api/v1/settings');

  // 2. Blocked Users: mutually exclusive Error -> Retry -> Empty
  let blockedFails = true;
  await page.route('**/api/v1/safety/blocked', async (route) => {
    if (blockedFails) {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ success: false, message: 'Blocked list unavailable' }),
      });
      return;
    }
    await route.continue();
  });

  await page.goto('/blocked-users');
  await expect(page.getByTestId('blocked-users-error-box')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId('blocked-users-empty-box')).toBeHidden();

  blockedFails = false;
  await page.getByTestId('blocked-users-retry-btn').click();
  await expect(page.getByTestId('blocked-users-empty-box')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId('blocked-users-error-box')).toBeHidden();
  await page.unroute('**/api/v1/safety/blocked');

  // 3. Chat Options: Mute -> SuccessState -> Undo -> Re-mute -> Done navigates back
  await page.goto('/(tabs)/chats');
  await page.goto(
    `/chat-options?matchId=${matchObjectId.toString()}&peerId=${peerObjectId.toString()}&peerName=Jordan`
  );
  await expect(page.getByTestId('chat-options-mute-switch')).toBeVisible({ timeout: 10_000 });
  await page.getByTestId('chat-options-mute-switch').click();
  await expect(page.getByTestId('chat-options-success-state')).toBeVisible({ timeout: 10_000 });
  await page.getByTestId('chat-options-success-state-undo-btn').click();
  await expect(page.getByTestId('chat-options-success-state')).toBeHidden({ timeout: 10_000 });

  await page.getByTestId('chat-options-mute-switch').click();
  await expect(page.getByTestId('chat-options-success-state-done-btn')).toBeVisible({
    timeout: 10_000,
  });
  await page.getByTestId('chat-options-success-state-done-btn').click();
  await page.waitForURL((url) => !url.pathname.includes('chat-options'), { timeout: 10_000 });

  // 4. Support Ticket: offline network abort -> draft preserved across reload -> reconnect & retry creates 1 record
  await page.goto('/support-ticket');
  await expect(page.getByTestId('support-ticket-message-input')).toBeVisible({ timeout: 10_000 });
  const draftMessage = 'Preserved support draft across network disconnect, reload, and retry.';
  await page.getByTestId('support-ticket-email-input').fill(email);
  await page.getByTestId('support-ticket-message-input').fill(draftMessage);

  await page.route('**/api/v1/support/tickets', async (route) => {
    if (route.request().method() === 'POST') {
      await route.abort('internetdisconnected');
      return;
    }
    await route.continue();
  });

  await page.getByTestId('support-ticket-submit-btn').click();
  await expect(page.getByTestId('support-ticket-error')).toBeVisible({ timeout: 10_000 });
  await page.unroute('**/api/v1/support/tickets');

  await page.reload();
  await expect(page.getByTestId('support-ticket-message-input')).toHaveValue(draftMessage, {
    timeout: 10_000,
  });

  await page.getByTestId('support-ticket-submit-btn').click();
  await expect(page.getByTestId('support-ticket-confirmation')).toBeVisible({ timeout: 10_000 });

  const verifyConn = await mongoose.createConnection(getMongoUri()).asPromise();
  try {
    const ticketCount = await verifyConn.collection('supporttickets').countDocuments({
      userId,
    });
    expect(ticketCount).toBe(1);
  } finally {
    await verifyConn.close();
  }
});
