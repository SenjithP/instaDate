import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { after, before, describe, it } from 'node:test';
import { initCache } from '../src/config/cache.js';
import {
  extractDobFromIdText,
  validateGovernmentDocumentText,
} from '../src/modules/kyc/kyc.service.js';
import { verificationRecordRepository } from '../src/modules/kyc/verificationRecord.repository.js';
import { userRepository } from '../src/modules/users/user.repository.js';
import { createApp } from '../src/server.js';
import {
  matchesGesture,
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
    prompts: {
      aboutMe: {
        smoking: 'No',
        drinking: 'Socially',
        workout: 'Often',
        diet: 'Vegetarian',
        education: 'Bachelors',
        maritalStatus: 'Single',
        religion: 'Spiritual',
        pets: 'Dog',
        occupation: 'Engineer',
        livesIn: 'Bengaluru',
        languages: ['English'],
      },
      dateVibes: {
        idealFirstDate: 'Coffee',
        preferredTime: 'Evening',
        budgetVibe: 'Casual',
        distanceWilling: 'Within 3 km',
        whoPays: 'Split',
        firstMeetupType: 'Coffee',
        firstDateRule: 'Keep it relaxed and public',
        bestWayToAskMeOut: 'Suggest a nearby cafe',
        somethingToKnowBeforeMeet: 'I arrive on time',
      },
      letsChatAbout: {
        topics: ['Travel', 'Music'],
        chatStyle: 'Playful',
        loveTalkingAbout: 'Live music',
        goodTopicForUs: 'Weekend hikes',
        askMeAbout: 'My favorite coffee spots',
      },
    },
    onboardingStep: 'MEDIA_PROMPTS_COMPLETED',
  });

  return { userId: user.id, token };
}

describe('Phase 4 — Identity & Age Verification (1.013–1.019)', () => {
  before(async () => {
    initCache();
    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => {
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
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('extracts DOB from international ID text and Passport MRZ', () => {
    const iso = extractDobFromIdText('GOVERNMENT OF INDIA DOB: 1995-05-15', new Date('2026-12-26T00:00:00Z'));
    assert.equal(iso?.dobIso, '1995-05-15');
    assert.equal(iso?.age, 31);

    const dmy = extractDobFromIdText('PASSPORT DATE OF BIRTH 15/08/1998', new Date('2026-12-26T00:00:00Z'));
    assert.equal(dmy?.dobIso, '1998-08-15');
  });

  it('validates government-issued document text and rejects non-ID text', () => {
    const valid = validateGovernmentDocumentText(
      'REPUBLIC OF INDIA PASSPORT NO A1234567 DATE OF BIRTH 15/05/1995 NATIONALITY INDIAN'
    );
    assert.equal(valid.valid, true);

    const invalid = validateGovernmentDocumentText('hello world random selfie text');
    assert.equal(invalid.valid, false);
  });

  it('completes live selfie challenge and requires consent for KYC session', async () => {
    const user = await createOnboardedUser('selfie-kyc');
    const mockProvider: FaceVerificationService = {
      providerName: 'mock-face',
      verifySelfieAgainstMedia: async () => ({
        verified: true,
        matchedSlots: [0],
        similarity: 0.94,
      }),
    };
    setFaceVerificationService(mockProvider);

    const ch = await requestJson('/api/v1/profile/verification/challenge', {
      method: 'POST',
      token: user.token,
    });
    assert.equal(ch.status, 200);
    const challengeId = (ch.json.data as { challengeId: string }).challengeId;

    const sv = await requestJson('/api/v1/profile/verification/submit', {
      method: 'POST',
      token: user.token,
      body: { challengeId, selfieImageBase64: VALID_SELFIE_JPEG_BASE64 },
    });
    assert.equal(sv.status, 200);

    const noConsent = await requestJson('/api/v1/profile/kyc/session', {
      method: 'POST',
      token: user.token,
      body: { method: 'GOVT_ID', docType: 'PASSPORT', consentAccepted: false, imageBase64: VALID_SELFIE_JPEG_BASE64 },
    });
    assert.equal(noConsent.status, 400);
  });

  it('records age assurance approval and unlocks verified status', async () => {
    const user = await createOnboardedUser('age-approve');
    await userRepository.updateById(user.userId, { isPhotoVerified: true });
    const rec = await verificationRecordRepository.create({
      userId: user.userId,
      type: 'AGE_ASSURANCE',
      provider: 'local_free',
      mediaUrls: [],
      legacySource: 'local_free',
      legacySourceId: `s-${Date.now()}`,
    });
    assert.equal(await verificationRecordRepository.finishAgeAssurance(rec.id, 'APPROVED', 'APPROVED'), true);
    await userRepository.updateById(user.userId, { isAgeVerified: true, onboardingStep: 'VERIFIED_COMPLETED' });

    const st = await requestJson('/api/v1/profile/verification/status', {
      method: 'GET',
      token: user.token,
    });
    assert.equal(st.status, 200);
    assert.equal((st.json.data as { ageStatus?: string }).ageStatus, 'APPROVED');
  });

  it('accepts natural finger curl tolerances in matchesGesture', () => {
    assert.equal(
      matchesGesture(
        {
          thumb: { curl: 'none', direction: 'verticalUp' },
          index: { curl: 'full', direction: 'verticalDown' },
          middle: { curl: 'full', direction: 'verticalDown' },
          ring: { curl: 'full', direction: 'verticalDown' },
          pinky: { curl: 'full', direction: 'verticalDown' },
        },
        'THUMB_UP'
      ),
      true
    );
    assert.equal(
      matchesGesture(
        {
          thumb: { curl: 'half', direction: 'diagonalUpRight' },
          index: { curl: 'none', direction: 'verticalUp' },
          middle: { curl: 'none', direction: 'verticalUp' },
          ring: { curl: 'full', direction: 'verticalDown' },
          pinky: { curl: 'full', direction: 'verticalDown' },
        },
        'VICTORY'
      ),
      true
    );
  });

  it('rejects underage DOB extraction and supports MMM DD YYYY and Passport MRZ formats', () => {
    const mrz = extractDobFromIdText('P<INDDOE<<JOHN<<<<<<<<<<<<<<<<<<<\nA123456789IND9208154M3001015<<<<<<<<<<<<<<00', new Date('2026-12-26T00:00:00Z'));
    assert.equal(mrz?.dobIso, '1992-08-15');
    assert.equal(mrz?.age, 34);

    const usFmt = extractDobFromIdText('DRIVER LICENSE DOB AUG 15, 1998', new Date('2026-12-26T00:00:00Z'));
    assert.equal(usFmt?.dobIso, '1998-08-15');

    const minor = extractDobFromIdText('NATIONAL ID DOB: 2012-05-10', new Date('2026-12-26T00:00:00Z'));
    assert.ok(minor && minor.age < 18);
  });

  it('requires imageBase64 for GOVT_ID KYC verification session', async () => {
    const user = await createOnboardedUser('kyc-img-req');
    await userRepository.updateById(user.userId, { isPhotoVerified: true });
    const missingImg = await requestJson('/api/v1/profile/kyc/session', {
      method: 'POST',
      token: user.token,
      body: { method: 'GOVT_ID', docType: 'PASSPORT', consentAccepted: true },
    });
    assert.equal(missingImg.status, 400);
  });
});
