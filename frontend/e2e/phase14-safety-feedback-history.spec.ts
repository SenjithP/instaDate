import mongoose from 'mongoose';
import { test, expect } from './support/isolatedTest';
import { getApiUrl, getMongoUri, nextSyntheticClientIp } from './support/e2eHelpers';

test('Phase 14 E2E: unmatch with reason, post-unmatch reporting, report status, and date history', async ({
  page,
}) => {
  test.setTimeout(60_000);
  const apiUrl = getApiUrl();

  const createUser = async (tag: string, gender: 'Man' | 'Women', interestedIn: 'Men' | 'Women') => {
    const email = `e2e-p14-${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@example.com`;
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
      data: { name: `Phase14 ${tag}`, dateOfBirth: '1996-05-15', gender, interestedIn },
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
            displayName: `Phase14 ${tag}`,
            dateOfBirth: new Date('1996-05-15'),
            age: 26,
            gender,
            interestedIn,
            isActive: true,
            isProfileComplete: true,
            isPhotoVerified: true,
            isAgeVerified: true,
            isOnboardingComplete: true,
            onboardingStep: 'COMPLETED',
            communityRulesAcceptedAt: new Date(),
            permissionsComplete: true,
            photos: [
              'https://example.com/p1.jpg',
              'https://example.com/p2.jpg',
              'https://example.com/p3.jpg',
            ],
            media: [
              { id: 'm1', type: 'PHOTO', url: 'https://example.com/p1.jpg', order: 0 },
              { id: 'm2', type: 'PHOTO', url: 'https://example.com/p2.jpg', order: 1 },
            ],
            intentions: ['Coffee'],
            relationshipStructure: 'Monogamous',
            reciprocalPreferences: ['Monogamous'],
            isFreeNow: true,
            freeNowExpiresAt: new Date(Date.now() + 90 * 60 * 1000),
            location: {
              type: 'Point',
              coordinates: [-73.9857, 40.7484],
              updatedAt: new Date(),
              accuracyMeters: 15,
            },
            locationUpdatedAt: new Date(),
          },
        }
      );
    } finally {
      await conn.close();
    }
    await page.request.post(`${apiUrl}/api/v1/location/update`, {
      data: {
        latitude: 40.7484,
        longitude: -73.9857,
        accuracyMeters: 15,
        capturedAt: new Date().toISOString(),
      },
      headers: { Authorization: `Bearer ${token}`, 'X-Forwarded-For': nextSyntheticClientIp() },
    });
    await page.request.patch(`${apiUrl}/api/v1/discover/free-now`, {
      data: { enabled: true, latitude: 40.7484, longitude: -73.9857 },
      headers: { Authorization: `Bearer ${token}`, 'X-Forwarded-For': nextSyntheticClientIp() },
    });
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

  await page.goto('/?authMethod=email&emailMode=password');
  await page.getByPlaceholder('you@example.com').fill(userA.email);
  await page.getByPlaceholder('Password (min 8 chars)').fill(userA.password);
  await page.getByText('Continue', { exact: true }).click();
  await page.waitForURL((url) => !url.pathname.includes('auth') && url.pathname !== '/', {
    timeout: 15_000,
  });

  await page.goto(
    `/chat-options?matchId=${encodeURIComponent(matchId)}&peerId=${encodeURIComponent(userB.userId)}&peerName=Phase14%20B`
  );
  await page.getByTestId('chat-options-unmatch-btn').click();
  await page.getByTestId('chat-options-unmatch-reason-input').fill('Scheduling mismatch');
  await page.getByTestId('chat-options-confirm-btn').click();
  await expect(page.getByTestId('chat-options-unmatched-state')).toBeVisible({ timeout: 10_000 });
  await page.getByTestId('chat-options-post-unmatch-report-btn').click();
  await page.getByTestId('chat-options-report-submit-btn').click();
  await expect(page.getByText('Thank you for reporting. Our team will review.')).toBeVisible({
    timeout: 10_000,
  });

  await page.goto('/report-status');
  await expect(page.getByTestId('report-status-title')).toBeVisible({ timeout: 10_000 });
  const viewStatusBtn = page.locator('[data-testid^="report-status-view-"]').first();
  await expect(viewStatusBtn).toBeVisible({ timeout: 10_000 });
  await viewStatusBtn.click();
  await expect(page.locator('[data-testid^="report-status-timeline-"]').first()).toBeVisible({
    timeout: 5_000,
  });

  await page.goto('/date-history');
  await expect(page.getByTestId('date-history-title')).toBeVisible({ timeout: 10_000 });

  // Create a second active matched pair (userC + userD) + userE for incoming Like verification
  const userC = await createUser('C', 'Women', 'Men');
  const userD = await createUser('D', 'Man', 'Women');
  const userE = await createUser('E', 'Man', 'Women');

  // Verify Discovery shows both users before blocking
  const preDiscC = await page.request.get(`${apiUrl}/api/v1/discover`, {
    headers: { Authorization: `Bearer ${userC.token}`, 'X-Forwarded-For': nextSyntheticClientIp() },
  });
  expect(preDiscC.status()).toBe(200);
  const preDiscCJson = (await preDiscC.json()) as { data?: { profiles?: { id: string }[] } };
  expect((preDiscCJson.data?.profiles ?? []).map((p) => p.id)).toContain(userD.userId);

  const preDiscD = await page.request.get(`${apiUrl}/api/v1/discover`, {
    headers: { Authorization: `Bearer ${userD.token}`, 'X-Forwarded-For': nextSyntheticClientIp() },
  });
  expect(preDiscD.status()).toBe(200);
  const preDiscDJson = (await preDiscD.json()) as { data?: { profiles?: { id: string }[] } };
  expect((preDiscDJson.data?.profiles ?? []).map((p) => p.id)).toContain(userC.userId);

  // Verify real Likes endpoint: userE likes userC -> visible in GET /api/v1/likes -> disappears after block
  const likeERes = await page.request.post(`${apiUrl}/api/v1/discover/swipe`, {
    data: { targetUserId: userC.userId, action: 'LIKE' },
    headers: { Authorization: `Bearer ${userE.token}`, 'X-Forwarded-For': nextSyntheticClientIp() },
  });
  expect(likeERes.status()).toBe(200);

  const preLikesC = await page.request.get(`${apiUrl}/api/v1/likes`, {
    headers: { Authorization: `Bearer ${userC.token}`, 'X-Forwarded-For': nextSyntheticClientIp() },
  });
  expect(preLikesC.status()).toBe(200);
  const preLikesCJson = (await preLikesC.json()) as { data?: { likes?: { id: string }[] } };
  expect((preLikesCJson.data?.likes ?? []).map((l) => l.id)).toContain(userE.userId);

  const blockERes = await page.request.post(`${apiUrl}/api/v1/safety/block`, {
    data: { targetUserId: userE.userId, reason: 'E2E like block check' },
    headers: { Authorization: `Bearer ${userC.token}`, 'X-Forwarded-For': nextSyntheticClientIp() },
  });
  expect(blockERes.status()).toBe(201);

  const postLikesC = await page.request.get(`${apiUrl}/api/v1/likes`, {
    headers: { Authorization: `Bearer ${userC.token}`, 'X-Forwarded-For': nextSyntheticClientIp() },
  });
  expect(postLikesC.status()).toBe(200);
  const postLikesCJson = (await postLikesC.json()) as { data?: { likes?: { id: string }[] } };
  expect((postLikesCJson.data?.likes ?? []).map((l) => l.id)).not.toContain(userE.userId);

  const conn2 = await mongoose.createConnection(getMongoUri()).asPromise();
  let activeMatchId = '';
  let completedPlanId = '';
  try {
    const [cId, dId] = [userC.userId, userD.userId].sort();
    const m2Res = await conn2.collection('matches').insertOne({
      users: [cId, dId],
      userPairKey: `${cId}:${dId}`,
      status: 'PENDING_DATE',
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    activeMatchId = m2Res.insertedId.toString();

    const planRes = await conn2.collection('dateplans').insertOne({
      matchId: activeMatchId,
      users: [cId, dId],
      proposerId: userC.userId,
      status: 'COMPLETED',
      version: 1,
      scheduledFor: new Date(Date.now() - 2 * 60 * 60 * 1000),
      activity: 'Coffee',
      budgetTier: '$',
      venue: {
        name: 'E2E Cafe',
        provider: 'google_places',
        externalId: 'gp-e2e-14',
        placeId: 'gp-e2e-14',
      },
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    completedPlanId = planRes.insertedId.toString();
  } finally {
    await conn2.close();
  }

  // Establish genuine mutual Compass / location consent before blocking
  const consentCRes = await page.request.post(
    `${apiUrl}/api/v1/matches/${activeMatchId}/location-consent`,
    {
      data: { enabled: true },
      headers: { Authorization: `Bearer ${userC.token}`, 'X-Forwarded-For': nextSyntheticClientIp() },
    }
  );
  expect(consentCRes.status()).toBe(200);

  const consentDRes = await page.request.post(
    `${apiUrl}/api/v1/matches/${activeMatchId}/location-consent`,
    {
      data: { enabled: true },
      headers: { Authorization: `Bearer ${userD.token}`, 'X-Forwarded-For': nextSyntheticClientIp() },
    }
  );
  expect(consentDRes.status()).toBe(200);

  const preConsentStatus = await page.request.get(
    `${apiUrl}/api/v1/matches/${activeMatchId}/location-consent`,
    {
      headers: { Authorization: `Bearer ${userC.token}`, 'X-Forwarded-For': nextSyntheticClientIp() },
    }
  );
  expect(preConsentStatus.status()).toBe(200);
  const preConsentJson = (await preConsentStatus.json()) as {
    data?: {
      myConsent?: boolean;
      peerConsent?: boolean;
      active?: boolean;
      expiresAt?: string | null;
    };
  };
  expect(preConsentJson.data?.myConsent).toBe(true);
  expect(preConsentJson.data?.peerConsent).toBe(true);
  expect(preConsentJson.data?.active).toBe(true);
  expect(preConsentJson.data?.expiresAt).toBeTruthy();

  // Private feedback submitted by userC must remain invisible to userD
  const fbCRes = await page.request.post(`${apiUrl}/api/v1/dates/${completedPlanId}/feedback`, {
    data: { meetAgain: 'NO', respectful: false, privateNotes: 'PRIVATE_USER_C_NOTE' },
    headers: { Authorization: `Bearer ${userC.token}`, 'X-Forwarded-For': nextSyntheticClientIp() },
  });
  expect(fbCRes.status()).toBe(200);

  const histDRes = await page.request.get(`${apiUrl}/api/v1/dates/history`, {
    headers: { Authorization: `Bearer ${userD.token}`, 'X-Forwarded-For': nextSyntheticClientIp() },
  });
  expect(histDRes.status()).toBe(200);
  const histDText = await histDRes.text();
  expect(histDText).not.toContain('PRIVATE_USER_C_NOTE');
  const histDJson = JSON.parse(histDText) as {
    data?: { planId: string; myFeedbackSubmitted: boolean }[];
  };
  const dPlan = (histDJson.data ?? []).find((p) => p.planId === completedPlanId);
  expect(dPlan?.myFeedbackSubmitted).toBe(false);

  // UserC blocks UserD and both directions of discovery, matches, chat, and compass are terminated/rejected
  const blockRes = await page.request.post(`${apiUrl}/api/v1/safety/block`, {
    data: { targetUserId: userD.userId, reason: 'E2E two-user block check' },
    headers: { Authorization: `Bearer ${userC.token}`, 'X-Forwarded-For': nextSyntheticClientIp() },
  });
  expect(blockRes.status()).toBe(201);

  const postDiscC = await page.request.get(`${apiUrl}/api/v1/discover`, {
    headers: { Authorization: `Bearer ${userC.token}`, 'X-Forwarded-For': nextSyntheticClientIp() },
  });
  expect(postDiscC.status()).toBe(200);
  const postDiscCJson = (await postDiscC.json()) as { data?: { profiles?: { id: string }[] } };
  expect((postDiscCJson.data?.profiles ?? []).map((p) => p.id)).not.toContain(userD.userId);

  const postDiscD = await page.request.get(`${apiUrl}/api/v1/discover`, {
    headers: { Authorization: `Bearer ${userD.token}`, 'X-Forwarded-For': nextSyntheticClientIp() },
  });
  expect(postDiscD.status()).toBe(200);
  const postDiscDJson = (await postDiscD.json()) as { data?: { profiles?: { id: string }[] } };
  expect((postDiscDJson.data?.profiles ?? []).map((p) => p.id)).not.toContain(userC.userId);

  const dMatchesRes = await page.request.get(`${apiUrl}/api/v1/matches`, {
    headers: { Authorization: `Bearer ${userD.token}`, 'X-Forwarded-For': nextSyntheticClientIp() },
  });
  expect(dMatchesRes.status()).toBe(200);
  const dMatchesJson = (await dMatchesRes.json()) as {
    data?: {
      activeMatches?: { peer?: { id: string } }[];
      confirmedDates?: { peer?: { id: string } }[];
    };
  };
  const dPeerIds = [
    ...(dMatchesJson.data?.activeMatches ?? []),
    ...(dMatchesJson.data?.confirmedDates ?? []),
  ].map((m) => m.peer?.id);
  expect(dPeerIds).not.toContain(userC.userId);

  // Verify real chat endpoint (/api/v1/chats/:matchId/messages) denies both blocked directions with 403
  const dChatRes = await page.request.post(`${apiUrl}/api/v1/chats/${activeMatchId}/messages`, {
    data: { text: 'Should be blocked D->C' },
    headers: { Authorization: `Bearer ${userD.token}`, 'X-Forwarded-For': nextSyntheticClientIp() },
  });
  expect(dChatRes.status()).toBe(403);

  const cChatRes = await page.request.post(`${apiUrl}/api/v1/chats/${activeMatchId}/messages`, {
    data: { text: 'Should be blocked C->D' },
    headers: { Authorization: `Bearer ${userC.token}`, 'X-Forwarded-For': nextSyntheticClientIp() },
  });
  expect(cChatRes.status()).toBe(403);

  // Verify Compass / location-consent is revoked in storage and neither user can restart sharing
  const connPostBlock = await mongoose.createConnection(getMongoUri()).asPromise();
  try {
    const matchDoc = await connPostBlock.collection('matches').findOne({
      _id: new mongoose.Types.ObjectId(activeMatchId),
    });
    const consentMap = (matchDoc?.locationConsent ?? {}) as Record<string, boolean>;
    expect(consentMap[userC.userId]).not.toBe(true);
    expect(consentMap[userD.userId]).not.toBe(true);
    expect(matchDoc?.locationShareExpiresAt ?? null).toBeNull();
  } finally {
    await connPostBlock.close();
  }

  const postConsentD = await page.request.post(
    `${apiUrl}/api/v1/matches/${activeMatchId}/location-consent`,
    {
      data: { enabled: true },
      headers: { Authorization: `Bearer ${userD.token}`, 'X-Forwarded-For': nextSyntheticClientIp() },
    }
  );
  expect([403, 404]).toContain(postConsentD.status());

  const postConsentC = await page.request.post(
    `${apiUrl}/api/v1/matches/${activeMatchId}/location-consent`,
    {
      data: { enabled: true },
      headers: { Authorization: `Bearer ${userC.token}`, 'X-Forwarded-For': nextSyntheticClientIp() },
    }
  );
  expect([403, 404]).toContain(postConsentC.status());
});
