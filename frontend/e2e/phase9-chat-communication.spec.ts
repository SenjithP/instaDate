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
  const email = `p9.${tag}.${Date.now()}@example.com`;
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
          displayName: `Phase9 ${tag}`,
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

  return { email, password: 'StrongPassword123!', token, userId };
}

test.describe('Phase 9 — Chat & Communication', () => {
  test('allows messaging, chat options (mute & report independently), and unmatching', async ({
    page,
    context,
  }) => {
    const apiUrl = getApiUrl();
    const alice = await createReadyUser(page, 'alice', 'Women', 'Men');
    const bob = await createReadyUser(page, 'bob', 'Man', 'Women');

    // Create a match via API (Bob sends interest to Alice, Alice likes back)
    const bobInterest = await page.request.post(`${apiUrl}/api/v1/interest`, {
      data: { toUserId: alice.userId, action: 'INTERESTED' },
      headers: {
        Authorization: `Bearer ${bob.token}`,
        'X-Forwarded-For': nextSyntheticClientIp(),
      },
    });
    expect(bobInterest.status()).toBe(200);

    const aliceLike = await page.request.post(`${apiUrl}/api/v1/interest`, {
      data: { toUserId: bob.userId, action: 'INTERESTED' },
      headers: {
        Authorization: `Bearer ${alice.token}`,
        'X-Forwarded-For': nextSyntheticClientIp(),
      },
    });
    expect(aliceLike.status()).toBe(200);

    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({
      latitude: 12.9716,
      longitude: 77.5946,
      accuracy: 12,
    });

    // Log in as Alice in browser
    await page.goto('/?authMethod=email&emailMode=password');
    await page.getByPlaceholder('you@example.com').fill(alice.email);
    await page.getByPlaceholder('Password (min 8 chars)').fill(alice.password);
    await page.getByText('Continue', { exact: true }).click();
    await page.waitForURL(/\/(tabs|home)/);

    // Open Chats tab and enter conversation with Bob
    await page.goto('/(tabs)/chats');
    await expect(page.getByText(`Phase9 bob`).first()).toBeVisible();
    await page.getByText(`Phase9 bob`).first().click();

    await expect(page.getByText('Never share OTPs, money or home address.')).toBeVisible();

    // Send a message
    await page.getByPlaceholder('Type a message...').fill('Hello from Phase 9!');
    await page.getByLabel('Send message').click();
    await expect(page.getByText('Hello from Phase 9!').last()).toBeVisible();

    // Unsent draft persists across immediate conversation reload
    await page.getByPlaceholder('Type a message...').fill('Unsent draft survives reload');
    await page.reload();
    await expect(page.getByPlaceholder('Type a message...')).toHaveValue(
      'Unsent draft survives reload'
    );

    // Deleting a draft and reloading must not bring the deleted draft back
    await page.getByPlaceholder('Type a message...').fill('');
    await page.reload();
    await expect(page.getByPlaceholder('Type a message...')).toHaveValue('');

    // Hold the actual server response so the next edit occurs before send completion.
    const composer = page.getByPlaceholder('Type a message...');
    const messages = '**/api/v1/chats/*/messages';
    for (const discard of [false, true]) {
      let release!: () => void;
      const gate = new Promise<void>((resolve) => { release = resolve; });
      let held = false;
      await page.route(messages, async (route) => {
        const response = await route.fetch();
        held = true;
        await gate;
        await route.fulfill({ response });
      }, { times: 1 });
      const sent = page.waitForResponse((response) =>
        response.request().method() === 'POST' && response.url().endsWith('/messages')
      );
      const next = discard ? 'Draft to discard' : 'Draft to keep';
      try {
        await composer.fill(discard ? 'Delayed message two' : 'Delayed message one');
        await page.getByLabel('Send message').click();
        await expect.poll(() => held).toBe(true);
        await composer.fill(next);
        if (discard) await composer.fill('');
      } finally {
        release();
      }
      expect((await sent).status()).toBe(201);
      const expected = discard ? '' : next;
      await expect(composer).toHaveValue(expected);
      await expect.poll(() => page.evaluate(() => {
        const saved = sessionStorage.getItem('meetnow_recovery_context');
        return saved ? JSON.parse(saved).draftText : '';
      })).toBe(expected);
      await page.reload();
      await expect(page.getByText('Delayed message one', { exact: true }).first()).toBeVisible();
      await expect(composer).toHaveValue(expected);
    }

    // Open Chat Options -> Mute & Report independently
    await page.getByLabel('Chat options').click();
    await expect(page.getByText('Chat Options')).toBeVisible();

    await expect(page.getByRole('switch')).toBeEnabled({ timeout: 10_000 });
    await page.getByRole('switch').click();
    await expect(page.getByText('Notifications muted for this chat.')).toBeVisible();

    await page.getByTestId('chat-options-report-btn').click();
    await page.getByTestId('chat-options-report-submit-btn').click();
    await expect(page.getByText('Thank you for reporting. Our team will review.')).toBeVisible();

    // Report leaves the match active. Unmatch must remove even the last cached row.
    await page.getByTestId('chat-options-unmatch-btn').click();
    await page.getByTestId('chat-options-confirm-btn').click();
    await expect(page.getByTestId('chat-options-unmatched-state')).toBeVisible();
    await page.getByTestId('chat-options-back-to-chats-btn').click();
    await expect(page.getByText('No matches yet')).toBeVisible();
    await page.reload();
    await expect(page.getByText('No matches yet')).toBeVisible();
    await expect(page.getByText('Phase9 bob')).toHaveCount(0);
  });
});
