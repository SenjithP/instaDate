import mongoose from 'mongoose';
import { test, expect } from './support/isolatedTest';
import { getApiUrl, getMongoUri, nextSyntheticClientIp } from './support/e2eHelpers';

test('Phase 17 E2E: Help -> Support Ticket -> 503 Outage & Recovery -> Forced Update & Recheck -> Access Preview', async ({
  page,
}) => {
  test.setTimeout(60_000);
  const apiUrl = getApiUrl();

  const email = `e2e-p17-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@example.com`;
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
          displayName: 'Phase Seventeen User',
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
      email: `e2e-p17-peer-${Date.now()}@example.com`,
      displayName: 'Phase Seventeen Peer',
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
      status: 'PENDING_DATE',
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

  // Me -> Settings -> Help
  await page.getByText('Me', { exact: true }).click();
  await page.getByTestId('me-settings-btn').click();
  await expect(page.getByTestId('settings-screen-title')).toBeVisible({ timeout: 10_000 });

  await page.getByTestId('settings-help-btn').click();
  await expect(page.getByTestId('help-offline-safety-card')).toBeVisible({ timeout: 10_000 });

  // Expand interactive FAQ
  await page.getByTestId('help-faq-faq-safety-sos').click();
  await expect(
    page.getByText(/Press and hold the SOS button for 2\.5 seconds/i)
  ).toBeVisible();

  // Contact Support -> Submit ticket -> View ticket list
  await page.getByTestId('help-contact-support-btn').click();
  await expect(page.getByTestId('support-ticket-message-input')).toBeVisible({ timeout: 10_000 });
  const messageText = `Phase 17 E2E Ticket ${Date.now()} - Automated support verification.`;
  await page.getByTestId('support-ticket-email-input').fill(email);
  await page.getByTestId('support-ticket-message-input').fill(messageText);
  await page.getByTestId('support-ticket-submit-btn').click();

  await expect(page.getByTestId('support-ticket-confirmation')).toBeVisible({ timeout: 10_000 });
  await page.getByTestId('support-view-tickets-btn').click();
  await expect(page.getByText(messageText)).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText('OPEN')).toBeVisible();

  // Simulated 503 outage automatically routes to /service-unavailable and Retry restores originating route + query params
  let failWith503 = true;
  await page.route('**/api/v1/support/tickets', async (route) => {
    if (failWith503) {
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({
          success: false,
          error: { code: 'SERVICE_UNAVAILABLE', message: 'Temporarily unavailable' },
        }),
      });
      return;
    }
    await route.continue();
  });
  await page.goto('/support-tickets?filter=recent');
  await expect(page.getByTestId('service-unavailable-retry-btn')).toBeVisible({ timeout: 10_000 });

  failWith503 = false;
  await page.getByTestId('service-unavailable-retry-btn').click();
  await page.waitForURL((url) => url.pathname.includes('support-tickets') && url.search.includes('filter=recent'), {
    timeout: 15_000,
  });

  // Unsupported version startup policy automatically redirects to /update-required, and supported recheck exits
  let forceUpdate = true;
  await page.route('**/api/v1/app-version*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          platform: 'web',
          minSupportedVersion: forceUpdate ? '9.9.9' : '1.0.0',
          latestVersion: forceUpdate ? '9.9.9' : '1.0.0',
          storeUrl: 'https://meetnow.app',
          updateRequired: forceUpdate,
        },
      }),
    });
  });
  await page.goto('/settings');
  await expect(page.getByTestId('update-required-store-btn')).toBeVisible({ timeout: 10_000 });

  forceUpdate = false;
  await page.getByTestId('update-required-recheck-btn').click();
  await page.waitForURL((url) => !url.pathname.includes('update-required'), {
    timeout: 15_000,
  });
  await page.unroute('**/api/v1/app-version*');

  // Optional Research Preview: no fake signup, Dismiss returns back
  await page.goto('/settings');
  await expect(page.getByTestId('settings-premium-preview-btn')).toBeVisible({ timeout: 10_000 });
  await page.getByTestId('settings-premium-preview-btn').click();
  await expect(page.getByTestId('premium-research-preview-card')).toBeVisible({ timeout: 10_000 });
  await page.getByTestId('premium-preview-dismiss-btn').click();
  await expect(page.getByTestId('settings-screen-title')).toBeVisible({ timeout: 10_000 });

  // Browser offline / online transition shows global offline banner, preserves unsent chat draft, and clears on reconnect
  await page.goto(`/chat/${matchObjectId.toString()}`);
  const composer = page.getByPlaceholder('Type a message...');
  await expect(composer).toBeVisible({ timeout: 10_000 });
  await composer.fill('Offline unsent chat draft');

  await page.context().setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  await expect(page.getByTestId('global-offline-banner')).toBeVisible({ timeout: 10_000 });
  await expect(composer).toHaveValue('Offline unsent chat draft');

  await page.context().setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.getByTestId('global-offline-banner')).toBeHidden({ timeout: 10_000 });

  await page.reload();
  await expect(page.getByPlaceholder('Type a message...')).toHaveValue('Offline unsent chat draft');

  // Radar offline recovery: stale pin is cleared on disconnect and recovered only after reconnect
  let wentOffline = false;
  await page.route('**/api/v1/discovery/status', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          session: {
            id: 'e2e-session-1',
            vibe: 'Coffee now',
            verifiedOnly: false,
            womenFirstOnly: false,
            expiresAt: new Date(Date.now() + 3600_000).toISOString(),
            remainingSeconds: 3600,
          },
        },
      }),
    });
  });
  await page.route('**/api/v1/nearby*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          recentAreaCount: 0,
          nearby: [
            {
              userId: 'e2e-radar-peer',
              name: wentOffline ? 'FreshRadarPeer' : 'StaleRadarPeer',
              age: 27,
              gender: 'Women',
              primaryPhoto: null,
              isPhotoVerified: true,
              distanceBand: '~300 m',
              approximateAngleDeg: 60,
              sharedTopicsCount: 1,
              intentions: ['Casual'],
            },
          ],
        },
      }),
    });
  });
  await page.route('**/api/v1/location/update', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: { updated: true } }),
    });
  });
  await page.context().grantPermissions(['geolocation']);
  await page.context().setGeolocation({ latitude: 12.9716, longitude: 77.5946, accuracy: 15 });

  await page.goto('/radar');
  await page.getByTestId('radar-view-people-button').click();
  await expect(page.getByText(/StaleRadarPeer/)).toBeVisible({ timeout: 10_000 });

  wentOffline = true;
  await page.context().setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  await expect(page.getByTestId('global-offline-banner')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText(/StaleRadarPeer/)).toBeHidden({ timeout: 10_000 });

  await page.context().setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.getByText(/FreshRadarPeer/)).toBeVisible({ timeout: 10_000 });
});
