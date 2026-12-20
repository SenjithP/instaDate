import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import type { Server } from 'node:http';
import { after, before, describe, it } from 'node:test';
import { initCache } from '../src/config/cache.js';
import { verificationRecordRepository } from '../src/modules/kyc/verificationRecord.repository.js';
import { matchesGesture } from '../src/services/faceVerification.service.js';
import { canonicalizeDiditPayload, extractAgeFromDecision, kycVerificationService } from '../src/modules/kyc/kyc.service.js';
import { userRepository } from '../src/modules/users/user.repository.js';
import { createApp } from '../src/server.js';
import {
  setFaceVerificationService,
  type FaceVerificationService,
} from '../src/services/faceVerification.service.js';

let server: Server;
let baseUrl = '';

const VALID_SELFIE_JPEG_BASE64 =
  'data:image/jpeg;base64,' +
  Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
    Buffer.alloc(64, 0x11),
  ]).toString('base64');

function signDiditV2(payload: unknown, secret: string): string {
  const canonical = canonicalizeDiditPayload(payload);
  return createHmac('sha256', secret).update(canonical, 'utf8').digest('hex');
}

async function requestJson(
  path: string,
  options: {
    method?: string;
    token?: string;
    body?: unknown;
    headers?: Record<string, string>;
  } = {}
): Promise<{ status: number; json: Record<string, unknown> }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers ?? {}),
  };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  const res = await fetch(`${baseUrl}${path}`, {
    method: options.method ?? 'GET',
    headers,
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });

  const text = await res.text();
  const json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  return { status: res.status, json };
}

async function createOnboardedUser(tag: string) {
  const email = `p4-${tag}-${Date.now()}@example.com`;
  const reg = await requestJson('/api/v1/auth/email/register', {
    method: 'POST',
    body: { email, password: 'Password123!' },
  });
  assert.equal(reg.status, 201);
  const tokens = (reg.json.data as { tokens: { accessToken: string } }).tokens;
  const user = (reg.json.data as { user: { id: string } }).user;
  const token = tokens.accessToken;

  await requestJson('/api/v1/profile/onboarding', {
    method: 'PATCH',
    token,
    body: {
      name: 'Alex Test',
      dateOfBirth: '1995-05-15',
      gender: 'Man',
      interestedIn: 'Women',
    },
  });

  await requestJson('/api/v1/profile/community-rules', {
    method: 'POST',
    token,
    body: { accepted: true },
  });

  await userRepository.updateById(user.id, {
    onboardingStep: 'MEDIA_PROMPTS_COMPLETED',
    media: [
      {
        slotIndex: 0,
        publicId: `meetnow/profiles/${user.id}/slot-0`,
        url: 'https://res.cloudinary.com/demo/image/upload/v1/sample.jpg',
        type: 'image',
        mimeType: 'image/jpeg',
        sizeBytes: 120_000,
      },
    ],
  });

  return { userId: user.id, token, email };
}

describe('Phase 4 — Identity & Age Verification (1.013–1.019)', () => {
  before(async () => {
    initCache();
    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  after(async () => {
    setFaceVerificationService(null);
    server.closeAllConnections?.();
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it('requires matching age evidence and ignores unrelated results', () => {
    assert.equal(extractAgeFromDecision({}, 'AGE_ESTIMATION'), null);
    assert.equal(extractAgeFromDecision({ age: 25 }, 'GOVT_ID'), null);
    const id = { id_verifications: [{ status: 'Approved', age: 21 }] };
    assert.equal(extractAgeFromDecision(id, 'AGE_ESTIMATION'), null);
    assert.equal(extractAgeFromDecision(id, 'GOVT_ID'), 21);
    assert.equal(extractAgeFromDecision({ id_verifications: [{ status: 'Approved', date_of_birth: '2000-02-31' }] }, 'GOVT_ID'), null);
    assert.equal(extractAgeFromDecision({ liveness_checks: [{ status: 'Approved', age_estimation: 17.9 }] }, 'AGE_ESTIMATION'), 17.9);
    const up = { curl: 'none', direction: 'verticalUp' };
    const down = { curl: 'full', direction: 'verticalDown' };
    const hand = { index: up, middle: up, thumb: down, ring: down, pinky: down };
    assert.equal(matchesGesture(hand, 'VICTORY'), true);
    assert.equal(matchesGesture(hand, 'THUMB_UP'), false);
    assert.equal(matchesGesture(hand, 'OPEN_PALM'), false);
    assert.equal(matchesGesture({ ...hand, thumb: up, ring: up, pinky: up }, 'OPEN_PALM'), true);
    assert.equal(matchesGesture({ ...hand, index: down, middle: down, thumb: up }, 'THUMB_UP'), true);
  });

  it('rejects incomplete and underage decisions, repairs interrupted writes and ignores stale sessions', async () => {
    const { userId } = await createOnboardedUser('decisions');
    const oldEnv = { ...process.env };
    const original = globalThis.fetch;
    const originalUpdate = userRepository.updateById;
    try {
      process.env.DIDIT_API_KEY = 'local-test-key';
      process.env.DIDIT_WEBHOOK_SECRET = 'local-test-secret';
      process.env.DIDIT_WORKFLOW_ID = 'estimate';
      process.env.DIDIT_ID_WORKFLOW_ID = 'document';
      const session = async (id: string) => {
        await verificationRecordRepository.create({ type: 'AGE_ASSURANCE', userId, provider: 'didit',
          legacySource: 'didit', legacySourceId: id, mediaUrls: [],
          meta: { method: 'AGE_ESTIMATION', workflowId: 'estimate', consentAcceptedAt: new Date().toISOString() } });
        return { session_id: id, status: 'Approved', workflow_id: 'estimate', vendor_data: userId };
      };
      const empty = await session('missing-age');
      const processEvent = kycVerificationService.processDiditWebhook;
      await assert.rejects(processEvent({ ...empty, vendor_data: 'wrong' }));
      await assert.rejects(processEvent({ ...empty, workflow_id: 'document' }));
      await assert.rejects(processEvent({ ...empty, session_id: 'unknown' }));
      globalThis.fetch = async () => Response.json(empty);
      assert.equal((await processEvent(empty)).status, 'REJECTED');
      assert.equal((await userRepository.findById(userId))?.isAgeVerified, false);
      const adult = await session('adult');
      assert.equal((await processEvent(empty)).processed, false);
      globalThis.fetch = async () => Response.json({ ...adult, liveness_checks: [{ status: 'Approved', age_estimation: 24 }] });
      userRepository.updateById = async () => { throw new Error('Interrupted write'); };
      await assert.rejects(processEvent(adult), /Interrupted write/);
      userRepository.updateById = originalUpdate;
      const retried = await processEvent(adult);
      assert.equal(retried.deduplicated, true);
      assert.equal((await userRepository.findById(userId))?.isAgeVerified, true);
      const minor = await session('minor');
      globalThis.fetch = async () => Response.json({ ...minor, liveness_checks: [{ status: 'Approved', age_estimation: 17 }] });
      const results = await Promise.all([processEvent(minor), processEvent(minor)]);
      assert.equal(results.filter(r => r.deduplicated).length, 1);
      assert.equal((await userRepository.findById(userId))?.isUnderageBlocked, true);
      assert.equal((await userRepository.findById(userId))?.isAgeVerified, false);
    } finally {
      userRepository.updateById = originalUpdate;
      globalThis.fetch = original;
      for (const name of ['DIDIT_API_KEY', 'DIDIT_WEBHOOK_SECRET', 'DIDIT_WORKFLOW_ID', 'DIDIT_ID_WORKFLOW_ID']) {
        if (oldEnv[name] === undefined) delete process.env[name];
        else process.env[name] = oldEnv[name];
      }
    }
  });

  it('uses a distinct consented government ID workflow and requires its document result', async () => {
    const { userId } = await createOnboardedUser('id-method');
    const originalFetch = globalThis.fetch;
    const config = {
      DIDIT_API_KEY: 'test-api', DIDIT_WEBHOOK_SECRET: 'test-webhook',
      DIDIT_WORKFLOW_ID: 'estimate', DIDIT_ID_WORKFLOW_ID: 'document',
      DIDIT_API_BASE_URL: 'https://verification.didit.me',
    };
    const originalEnv = { ...process.env };
    const start = (consentAccepted: boolean) => kycVerificationService.startAgeVerificationSession({
      userId, consentAccepted, method: 'GOVT_ID', docType: 'PASSPORT',
    });
    try {
      Object.assign(process.env, config);
      globalThis.fetch = async () => { throw new Error('Unexpected provider request'); };
      await assert.rejects(start(false), /privacy/i);
      await assert.rejects(start(true), /live selfie/i);
      const selfie = await verificationRecordRepository.create({ userId, type: 'LIVE_SELFIE', mediaUrls: [] });
      await verificationRecordRepository.updateStatus(selfie.id, 'APPROVED', 'APPROVED');
      await userRepository.updateById(userId, { isPhotoVerified: true });
      process.env.DIDIT_ID_WORKFLOW_ID = 'estimate';
      await assert.rejects(start(true), /not configured/i);
      process.env.DIDIT_ID_WORKFLOW_ID = 'document';
      const event = { session_id: 'id-flow', workflow_id: 'document', vendor_data: userId, status: 'Approved' };
      globalThis.fetch = async (url, init) => {
        if (String(url).endsWith('/v3/session/')) {
          const body = JSON.parse(String(init?.body));
          assert.equal(body.workflow_id, 'document');
          assert.equal(body.vendor_data, userId);
          assert.equal(body.metadata.docType, 'PASSPORT');
          return Response.json({ session_id: event.session_id, url: 'https://verify.didit.me/session/id-flow' });
        }
        assert.equal(String(url), 'https://verification.didit.me/v3/session/id-flow/decision/');
        return Response.json({ ...event, id_verifications: [{ status: 'Approved', date_of_birth: '1992-05-23' }] });
      };
      const session = await start(true);
      assert.equal(session.status, 'PENDING');
      assert.equal(Boolean((await userRepository.findById(userId))?.isAgeVerified), false);
      await kycVerificationService.processDiditWebhook(event);
      assert.equal((await userRepository.findById(userId))?.isAgeVerified, true);
    } finally {
      globalThis.fetch = originalFetch;
      for (const key of Object.keys(config)) {
        if (originalEnv[key] === undefined) delete process.env[key];
        else process.env[key] = originalEnv[key];
      }
    }
  });

  it('fails closed (503) when Didit credentials are missing or placeholder', async () => {
    const { token } = await createOnboardedUser('unconfigured');
    const prevKey = process.env.DIDIT_API_KEY;
    const prevWf = process.env.DIDIT_WORKFLOW_ID;
    process.env.DIDIT_API_KEY = 'your_didit_api_key_here';
    process.env.DIDIT_WORKFLOW_ID = '';

    try {
      const res = await requestJson('/api/v1/profile/kyc/session', {
        method: 'POST',
        token,
        body: { consentAccepted: true, method: 'AGE_ESTIMATION' },
      });
      assert.equal(res.status, 503);
      assert.equal(
        (res.json.error as { code: string }).code,
        'AGE_VERIFICATION_UNCONFIGURED'
      );
    } finally {
      if (prevKey !== undefined) process.env.DIDIT_API_KEY = prevKey;
      else delete process.env.DIDIT_API_KEY;
      if (prevWf !== undefined) process.env.DIDIT_WORKFLOW_ID = prevWf;
      else delete process.env.DIDIT_WORKFLOW_ID;
    }
  });

  it('prevents concurrent challenge replay on live selfie submit (1.014)', async () => {
    const { token } = await createOnboardedUser('concurrent-selfie');
    const mockFace: FaceVerificationService = {
      providerName: 'test-face',
      async verifySelfieAgainstMedia() {
        await new Promise((r) => setTimeout(r, 25));
        return { verified: true, confidenceScore: 0.94, matchedPhotoCount: 1 };
      },
    };
    setFaceVerificationService(mockFace);

    try {
      const chRes = await requestJson('/api/v1/profile/verification/challenge', {
        method: 'POST',
        token,
      });
      assert.equal(chRes.status, 200);
      const challengeId = (chRes.json.data as { challengeId: string }).challengeId;

      const [r1, r2] = await Promise.all([
        requestJson('/api/v1/profile/verification/submit', {
          method: 'POST',
          token,
          body: {
            challengeId,
            selfieImageBase64: VALID_SELFIE_JPEG_BASE64,
            clientGestureConfidence: 0.9,
          },
        }),
        requestJson('/api/v1/profile/verification/submit', {
          method: 'POST',
          token,
          body: {
            challengeId,
            selfieImageBase64: VALID_SELFIE_JPEG_BASE64,
            clientGestureConfidence: 0.9,
          },
        }),
      ]);

      const statuses = [r1.status, r2.status].sort((a, b) => a - b);
      assert.deepEqual(statuses, [200, 400]);
    } finally {
      setFaceVerificationService(null);
    }
  });

  it('verifies Didit HMAC-SHA256 webhook, replay window, idempotency, underage block & 1.019 gate', async () => {
    const { userId, token } = await createOnboardedUser('didit-flow');
    setFaceVerificationService({
      providerName: 'test-face',
      async verifySelfieAgainstMedia() {
        return { verified: true, confidenceScore: 0.95, matchedPhotoCount: 1 };
      },
    });

    const prevKey = process.env.DIDIT_API_KEY;
    const prevSecret = process.env.DIDIT_WEBHOOK_SECRET;
    const prevWf = process.env.DIDIT_WORKFLOW_ID;
    const prevMod = process.env.MODERATOR_API_SECRET;
    const prevFetch = globalThis.fetch;

    process.env.DIDIT_API_KEY = 'didit_live_test_key_123';
    process.env.DIDIT_WEBHOOK_SECRET = 'didit_webhook_secret_test_abc';
    process.env.DIDIT_WORKFLOW_ID = 'wf_test_123';
    process.env.MODERATOR_API_SECRET = 'mod_secret_test_xyz';

    try {
      // 1. Pass live selfie first
      const ch = await requestJson('/api/v1/profile/verification/challenge', {
        method: 'POST',
        token,
      });
      const selfieSubmit = await requestJson('/api/v1/profile/verification/submit', {
        method: 'POST',
        token,
        body: {
          challengeId: (ch.json.data as { challengeId: string }).challengeId,
          selfieImageBase64: VALID_SELFIE_JPEG_BASE64,
          clientGestureConfidence: 0.92,
        },
      });
      assert.equal(selfieSubmit.status, 200);

      // 1.019 gate must reject before age assurance is approved
      const earlyComplete = await requestJson('/api/v1/profile/verification/complete', {
        method: 'POST',
        token,
      });
      assert.equal(earlyComplete.status, 403);

      // 2. Start Didit session (intercept Didit HTTP call only)
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url.endsWith('/didit-sess-100/decision/')) {
          return Response.json({ session_id: 'didit-sess-100', workflow_id: 'wf_test_123',
            vendor_data: userId, status: 'Declined',
            id_verifications: [{ warnings: [{ short_description: 'Document image was too blurry.' }] }] });
        }
        if (url.includes('verification.didit.me')) {
          assert.equal(JSON.parse(String(init?.body)).workflow_id, 'wf_test_123');
          return new Response(
            JSON.stringify({
              session_id: 'didit-sess-100',
              url: 'https://verify.didit.me/session/didit-sess-100',
            }),
            { status: 201, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return prevFetch(input, init);
      }) as typeof fetch;

      const sessionRes = await requestJson('/api/v1/profile/kyc/session', {
        method: 'POST',
        token,
        body: { consentAccepted: true, method: 'AGE_ESTIMATION' },
      });
      assert.equal(sessionRes.status, 200);
      assert.equal(
        (sessionRes.json.data as { sessionId: string }).sessionId,
        'didit-sess-100'
      );

      // Discovery MUST stay blocked while PENDING
      const pendingDiscovery = await requestJson('/api/v1/discovery/start', {
        method: 'POST',
        token,
        body: { vibe: 'Coffee now' },
      });
      assert.equal(pendingDiscovery.status, 403);

      // 3. Reject stale webhook timestamp (> 300s) and bad HMAC signature
      const nowSec = Math.floor(Date.now() / 1000);
      const declinedPayload = {
        event_id: 'evt-decline-1',
        workflow_id: 'wf_test_123',
        session_id: 'didit-sess-100',
        status: 'Declined',
        vendor_data: userId,
        decision: {
          id_verifications: [
            { warnings: [{ short_description: 'Document image was too blurry.' }] },
          ],
        },
      };

      const staleWebhook = await requestJson('/api/v1/webhooks/didit', {
        method: 'POST',
        headers: {
          'X-Timestamp': String(nowSec - 400),
          'X-Signature-V2': signDiditV2(
            declinedPayload,
            process.env.DIDIT_WEBHOOK_SECRET!
          ),
        },
        body: declinedPayload,
      });
      assert.equal(staleWebhook.status, 401);

      const badSigWebhook = await requestJson('/api/v1/webhooks/didit', {
        method: 'POST',
        headers: {
          'X-Timestamp': String(nowSec),
          'X-Signature-V2': 'deadbeef'.repeat(8),
        },
        body: declinedPayload,
      });
      assert.equal(badSigWebhook.status, 401);

      // 4. Valid Declined webhook updates status to REJECTED without leaking reviewerNotes
      const declinedRes = await requestJson('/api/v1/webhooks/didit', {
        method: 'POST',
        headers: {
          'X-Timestamp': String(nowSec),
          'X-Signature-V2': signDiditV2(
            declinedPayload,
            process.env.DIDIT_WEBHOOK_SECRET!
          ),
        },
        body: declinedPayload,
      });
      assert.equal(declinedRes.status, 200);

      // Idempotent duplicate delivery
      const dupDeclinedRes = await requestJson('/api/v1/webhooks/didit', {
        method: 'POST',
        headers: {
          'X-Timestamp': String(nowSec),
          'X-Signature-V2': signDiditV2(
            declinedPayload,
            process.env.DIDIT_WEBHOOK_SECRET!
          ),
        },
        body: declinedPayload,
      });
      assert.equal(dupDeclinedRes.status, 200);
      assert.equal(
        (dupDeclinedRes.json.data as { deduplicated?: boolean }).deduplicated,
        true
      );

      const statusAfterDecline = await requestJson(
        '/api/v1/profile/verification/status',
        { token }
      );
      assert.equal(statusAfterDecline.status, 200);
      const stData = statusAfterDecline.json.data as Record<string, unknown>;
      assert.equal(stData.overallStatus, 'REJECTED');
      assert.equal(stData.failureReason, 'Document image was too blurry.');
      assert.equal(stData.reviewerNotes, undefined);

      // 5. Appeal submission & duplicate prevention (1.018)
      const publicEvidence = await requestJson('/api/v1/profile/verification/appeal', {
        method: 'POST', token, body: { reason: 'Reject public evidence links',
          evidenceUrls: ['https://res.cloudinary.com/demo/image/upload/v1/id.jpg'] }
      });
      assert.equal(publicEvidence.status, 400);
      const appealRes = await requestJson('/api/v1/profile/verification/appeal', {
        method: 'POST',
        token,
        body: {
          reason: 'Lighting caused blur on my ID card, attaching clearer photo.',
        },
      });
      assert.equal(appealRes.status, 201);
      const recordId = (appealRes.json.data as { recordId: string }).recordId;

      const dupAppeal = await requestJson('/api/v1/profile/verification/appeal', {
        method: 'POST',
        token,
        body: {
          reason: 'Submitting a duplicate appeal that should be blocked.',
        },
      });
      assert.equal(dupAppeal.status, 409);

      // Discovery MUST remain blocked while APPEALED
      const appealDiscovery = await requestJson('/api/v1/discovery/start', {
        method: 'POST',
        token,
        body: { vibe: 'Coffee now' },
      });
      assert.equal(appealDiscovery.status, 403);

      // 6. Moderator approves appeal with internal notes (never leaked)
      const badMod = await requestJson(
        `/api/v1/profile/verification/appeals/${recordId}/review`,
        {
          method: 'POST',
          headers: { 'x-moderator-secret': 'wrong-secret' },
          body: { decision: 'APPROVED' },
        }
      );
      assert.equal(badMod.status, 403);

      const modApprove = await requestJson(
        `/api/v1/profile/verification/appeals/${recordId}/review`,
        {
          method: 'POST',
          headers: { 'x-moderator-secret': process.env.MODERATOR_API_SECRET! },
          body: {
            decision: 'APPROVED',
            reviewerNotes: 'Internal audit note: manual review passed',
          },
        }
      );
      assert.equal(modApprove.status, 200);

      const statusAfterApprove = await requestJson(
        '/api/v1/profile/verification/status',
        { token }
      );
      assert.equal(
        (statusAfterApprove.json.data as { overallStatus: string }).overallStatus,
        'APPROVED'
      );
      assert.equal(
        (statusAfterApprove.json.data as Record<string, unknown>).reviewerNotes,
        undefined
      );

      // 7. 1.019 Verified Screen Enter App completes onboarding
      const completeRes = await requestJson(
        '/api/v1/profile/verification/complete',
        { method: 'POST', token }
      );
      assert.equal(completeRes.status, 200);
      assert.equal(
        (completeRes.json.data as { onboardingStep: string }).onboardingStep,
        'ONBOARDING_COMPLETED'
      );
    } finally {
      globalThis.fetch = prevFetch;
      setFaceVerificationService(null);
      if (prevKey !== undefined) process.env.DIDIT_API_KEY = prevKey;
      else delete process.env.DIDIT_API_KEY;
      if (prevSecret !== undefined) process.env.DIDIT_WEBHOOK_SECRET = prevSecret;
      else delete process.env.DIDIT_WEBHOOK_SECRET;
      if (prevWf !== undefined) process.env.DIDIT_WORKFLOW_ID = prevWf;
      else delete process.env.DIDIT_WORKFLOW_ID;
      if (prevMod !== undefined) process.env.MODERATOR_API_SECRET = prevMod;
      else delete process.env.MODERATOR_API_SECRET;
    }
  });
});
