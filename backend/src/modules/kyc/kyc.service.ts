import { randomUUID } from 'node:crypto';
import { createWorker } from 'tesseract.js';
import { cache } from '../../config/cache.js';
import { isDatabaseEnabled } from '../../config/database.js';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import {
  decodeBase64Selfie,
  estimateAgeAndLiveness,
} from '../../services/faceVerification.service.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../utils/errors.js';
import { userRepository } from '../users/user.repository.js';
import { KycVerificationModel } from './kyc.model.js';
import { verificationRecordRepository } from './verificationRecord.repository.js';

export type KycDocType = 'DRIVING_LICENCE' | 'PASSPORT' | 'GOVT_ID';
export type KycMethod = 'AGE_ESTIMATION' | 'GOVT_ID';
export type KycResult = 'VERIFIED' | 'PENDING' | 'REJECTED';

export interface KycRecord {
  id: string;
  userId: string;
  docType: KycDocType;
  result: KycResult;
  reviewedAt: Date;
  sessionId?: string;
  sessionUrl?: string;
}

export interface KycSessionResult {
  recordId: string;
  sessionId: string;
  status: 'APPROVED' | 'PENDING' | 'REJECTED';
  provider: 'local_free';
  docType: KycDocType;
  method: KycMethod;
  extractedAge?: number;
  extractedDob?: string;
  message?: string;
}

export interface KycProviderAdapter {
  readonly providerName: string;
  verifyDocument(input: {
    userId: string;
    docType: KycDocType;
  }): Promise<{ result: KycResult; reviewedAt: Date }>;
}

const MONTHS: Record<string, number> = {
  JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6,
  JUL: 7, AUG: 8, SEP: 9, SEPT: 9, OCT: 10, NOV: 11, DEC: 12,
};

function computeAgeUtc(dob: Date, now: Date = new Date()): number {
  let age = now.getUTCFullYear() - dob.getUTCFullYear();
  const m = now.getUTCMonth() - dob.getUTCMonth();
  if (m < 0 || (m === 0 && now.getUTCDate() < dob.getUTCDate())) {
    age -= 1;
  }
  return age;
}

function buildValidDob(year: number, month: number, day: number): Date | null {
  if (year < 1900 || year > new Date().getUTCFullYear()) return null;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const d = new Date(Date.UTC(year, month - 1, day));
  if (
    d.getUTCFullYear() !== year ||
    d.getUTCMonth() !== month - 1 ||
    d.getUTCDate() !== day
  ) {
    return null;
  }
  return d;
}

export function extractDobFromIdText(
  rawText: string,
  now: Date = new Date()
): { dobIso: string; age: number } | null {
  const text = rawText.toUpperCase();
  const candidates: Date[] = [];

  // 1. ISO YYYY-MM-DD or YYYY/MM/DD
  for (const m of text.matchAll(/\b(19\d{2}|20[0-2]\d)[-/](0?[1-9]|1[0-2])[-/](0?[1-9]|[12]\d|3[01])\b/g)) {
    const d = buildValidDob(Number(m[1]), Number(m[2]), Number(m[3]));
    if (d) candidates.push(d);
  }

  // 2. DD/MM/YYYY, DD-MM-YYYY, DD.MM.YYYY (or MM/DD/YYYY if first > 12)
  for (const m of text.matchAll(/\b(0?[1-9]|[12]\d|3[01])[-/.](0?[1-9]|[12]\d|3[01])[-/.](19\d{2}|20[0-2]\d)\b/g)) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    const y = Number(m[3]);
    const d = b > 12 ? buildValidDob(y, a, b) : buildValidDob(y, b, a);
    if (d) candidates.push(d);
  }

  // 3. DD MMM YYYY (e.g. 15 AUG 1998)
  for (const m of text.matchAll(/\b(0?[1-9]|[12]\d|3[01])\s+(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|SEPT|OCT|NOV|DEC)[A-Z]*[\s,]+(19\d{2}|20[0-2]\d)\b/g)) {
    const month = MONTHS[m[2]!] ?? 0;
    const d = buildValidDob(Number(m[3]), month, Number(m[1]));
    if (d) candidates.push(d);
  }

  // 3b. MMM DD, YYYY (e.g. AUG 15, 1998)
  for (const m of text.matchAll(/\b(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|SEPT|OCT|NOV|DEC)[A-Z]*\s+(0?[1-9]|[12]\d|3[01])[\s,]+(19\d{2}|20[0-2]\d)\b/g)) {
    const month = MONTHS[m[1]!] ?? 0;
    const d = buildValidDob(Number(m[3]), month, Number(m[2]));
    if (d) candidates.push(d);
  }

  // 4. Passport MRZ TD3 line 2: <country3><YYMMDD><check><sex><expiry6>
  for (const m of text.matchAll(/[A-Z<]{3}(\d{2})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])\d[MFX<]\d{6}/g)) {
    const yy = Number(m[1]);
    const curTwoDigit = now.getUTCFullYear() % 100;
    const year = yy <= curTwoDigit ? 2000 + yy : 1900 + yy;
    const d = buildValidDob(year, Number(m[2]), Number(m[3]));
    if (d) candidates.push(d);
  }

  // Pick a plausible birth date (between 10 and 115 years old)
  const plausible = candidates
    .map((d) => ({ dob: d, age: computeAgeUtc(d, now) }))
    .filter((x) => x.age >= 10 && x.age <= 115);

  if (plausible.length === 0) return null;
  // Prefer oldest plausible date (avoids picking recent ID issue/expiry dates)
  plausible.sort((a, b) => b.age - a.age);
  const chosen = plausible[0]!;
  return {
    dobIso: chosen.dob.toISOString().slice(0, 10),
    age: chosen.age,
  };
}

export function validateGovernmentDocumentText(
  rawText: string,
  _docType?: KycDocType
): { valid: boolean; detectedKind: string | null } {
  const text = rawText.toUpperCase().replace(/\s+/g, ' ').trim();
  if (text.length < 20) {
    return { valid: false, detectedKind: null };
  }

  const hasPassportMrz =
    /P<[A-Z<]{3}/.test(text) ||
    /[A-Z<]{3}\d{6}\d[MFX<]\d{6}/.test(text);

  const authorityPatterns: Array<{ kind: string; pattern: RegExp }> = [
    { kind: 'PASSPORT', pattern: /\bPASSPORT\b/ },
    { kind: 'DRIVING_LICENCE', pattern: /\b(DRIVING\s+LICEN[CS]E|DRIVER'?S?\s+LICEN[CS]E|MOTOR\s+VEHICLE|TRANSPORT\s+DEPARTMENT)\b/ },
    { kind: 'AADHAAR', pattern: /\b(UIDAI|UNIQUE\s+IDENTIFICATION|AADHAAR|AADHAR|MERA\s+AADHAAR)\b/ },
    { kind: 'PAN_CARD', pattern: /\b(INCOME\s+TAX\s+DEPARTMENT|PERMANENT\s+ACCOUNT\s+NUMBER)\b/ },
    { kind: 'VOTER_ID', pattern: /\b(ELECTION\s+COMMISSION|ELECTOR'?S?\s+PHOTO\s+IDENTITY)\b/ },
    { kind: 'GOVT_ID', pattern: /\b(GOVERNMENT\s+OF|GOVT\.?\s+OF|REPUBLIC\s+OF|UNION\s+OF\s+INDIA|NATIONAL\s+ID|IDENTITY\s+CARD|IDENTIFICATION\s+CARD|DEPARTMENT\s+OF|MINISTRY\s+OF|STATE\s+OF|FEDERAL|RESIDENCE\s+PERMIT|CITIZENSHIP)\b/ },
  ];

  const matchedAuthority = authorityPatterns.find((p) => p.pattern.test(text));

  const hasIdNumber =
    hasPassportMrz ||
    /\b[A-Z]{5}\d{4}[A-Z]\b/.test(text) || // PAN
    /\b\d{4}\s?\d{4}\s?\d{4}\b/.test(text) || // Aadhaar
    /\b[A-Z]{1,4}[-/\s]?\d{4,12}\b/.test(text) || // Passport / DL / Voter / State ID
    /\b\d{2,4}[-/\s]?[A-Z]{1,4}[-/\s]?\d{4,10}\b/.test(text) ||
    /\b\d{8,16}\b/.test(text);

  const supportingKeywords = [
    /\b(DATE\s+OF\s+BIRTH|D\.?O\.?B\.?|BIRTH)\b/,
    /\b(NAME|SURNAME|GIVEN\s+NAME)\b/,
    /\b(ISSUED|ISSUE\s+DATE|VALID|EXPIRY|EXPIRES|EXP)\b/,
    /\b(SEX|GENDER|MALE|FEMALE)\b/,
    /\b(ADDRESS|NATIONALITY|COUNTRY|SIGNATURE)\b/,
    /\b(NO\.?|NUMBER|ID)\b/,
  ];
  const supportingCount = supportingKeywords.filter((rx) => rx.test(text)).length;

  if (hasPassportMrz) {
    return { valid: true, detectedKind: 'PASSPORT_MRZ' };
  }
  if (matchedAuthority && (hasIdNumber || supportingCount >= 2)) {
    return { valid: true, detectedKind: matchedAuthority.kind };
  }
  if (hasIdNumber && supportingCount >= 3) {
    return { valid: true, detectedKind: 'GOVT_ID' };
  }

  return { valid: false, detectedKind: null };
}

async function extractDocumentDetailsWithOcr(imageBuffer: Buffer): Promise<{
  rawText: string;
  textPreview: string;
  dob: { dobIso: string; age: number } | null;
} | null> {
  const worker = await createWorker('eng');
  try {
    const result = await worker.recognize(imageBuffer);
    const rawText = result?.data?.text ?? '';
    return {
      rawText,
      textPreview: rawText.replace(/\s+/g, ' ').trim().slice(0, 200),
      dob: extractDobFromIdText(rawText),
    };
  } catch (err) {
    logger.warn({ err }, 'Free OCR ID verification failed');
    return null;
  } finally {
    await worker.terminate().catch(() => undefined);
  }
}

let activeKycProvider: KycProviderAdapter | null = null;
const kycRecordsMemory = new Map<string, KycRecord>();

export function setKycProvider(provider: KycProviderAdapter | null): void {
  if (env.NODE_ENV !== 'test') throw new Error('Provider overrides require test mode');
  activeKycProvider = provider;
}

export const kycVerificationService = {
  async startAgeVerificationSession(input: {
    userId: string;
    docType?: KycDocType;
    method?: KycMethod;
    consentAccepted: boolean;
    imageBase64?: string;
    callbackUrl?: string;
  }): Promise<KycSessionResult> {
    if (!input.consentAccepted) {
      throw new BadRequestError(
        'Please accept the age verification privacy notice to continue.',
        'PRIVACY_CONSENT_REQUIRED'
      );
    }

    const user = await userRepository.findById(input.userId);
    if (!user || !user.isActive) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }
    if (user.isUnderageBlocked) {
      throw new ForbiddenError(
        'Accounts under 18 are not eligible to use PurpleFlag.',
        'UNDERAGE_BLOCKED'
      );
    }
    if (user.isAgeVerified) {
      throw new ConflictError('Age verification is already approved.', 'ALREADY_VERIFIED');
    }

    const method: KycMethod = input.method ?? 'GOVT_ID';
    const docType: KycDocType = input.docType ?? 'GOVT_ID';
    if (!input.imageBase64) {
      throw new BadRequestError(
        method === 'GOVT_ID'
          ? 'Please upload or capture a clear photo of your ID document.'
          : 'Please capture a clear selfie for your 18+ age check.',
        'VERIFICATION_IMAGE_REQUIRED'
      );
    }

    const imageBuffer = decodeBase64Selfie(input.imageBase64);
    const sessionId = `free-${randomUUID()}`;

    if (method === 'AGE_ESTIMATION') {
      const estimate = await estimateAgeAndLiveness(imageBuffer);
      const record = await verificationRecordRepository.create({
        userId: input.userId,
        type: 'AGE_ASSURANCE',
        provider: 'local_free',
        mediaUrls: [],
        meta: {
          docType,
          method,
          consentAcceptedAt: new Date().toISOString(),
          ...(estimate.estimatedAge !== undefined
            ? { estimatedAge: Number(estimate.estimatedAge.toFixed(1)) }
            : {}),
          ...(estimate.liveScore !== undefined ? { liveScore: estimate.liveScore } : {}),
          ...(estimate.realScore !== undefined ? { realScore: estimate.realScore } : {}),
        },
        legacySource: 'local_free',
        legacySourceId: sessionId,
      });

      if (!estimate.ok) {
        const reason =
          estimate.reason ??
          'We could not confirm your live selfie. Please retry in good lighting.';
        await verificationRecordRepository.finishAgeAssurance(
          record.id,
          'REJECTED',
          'DECLINED',
          reason
        );
        return {
          recordId: record.id,
          sessionId,
          status: 'REJECTED',
          provider: 'local_free',
          docType,
          method,
          message: reason,
        };
      }

      const estAge = estimate.estimatedAge;
      if (estAge !== undefined && estAge < 16) {
        const reason = 'You must be 18 or older to use PurpleFlag.';
        await verificationRecordRepository.finishAgeAssurance(
          record.id,
          'REJECTED',
          'UNDERAGE_DECLINED',
          reason
        );
        await userRepository.updateById(input.userId, {
          isAgeVerified: false,
          isUnderageBlocked: true,
        });
        await cache.del('user:profile:' + input.userId);
        return {
          recordId: record.id,
          sessionId,
          status: 'REJECTED',
          provider: 'local_free',
          docType,
          method,
          extractedAge: Math.floor(estAge),
          message: reason,
        };
      }

      const profileDobAge = user.dateOfBirth
        ? computeAgeUtc(new Date(user.dateOfBirth))
        : null;
      const profileAdultOk = profileDobAge === null || profileDobAge >= 18;

      if (estAge !== undefined && estAge >= 21 && profileAdultOk) {
        const now = new Date();
        await verificationRecordRepository.finishAgeAssurance(
          record.id,
          'APPROVED',
          'APPROVED'
        );
        await userRepository.updateById(input.userId, {
          isAgeVerified: true,
          ageVerifiedAt: now,
          ...(user.isPhotoVerified && !user.isOnboardingComplete
            ? { onboardingStep: 'VERIFIED_COMPLETED' }
            : {}),
        });
        await cache.del('user:profile:' + input.userId);
        return {
          recordId: record.id,
          sessionId,
          status: 'APPROVED',
          provider: 'local_free',
          docType,
          method,
          extractedAge: Math.floor(estAge),
          message: '18+ age check approved.',
        };
      }

      return {
        recordId: record.id,
        sessionId,
        status: 'PENDING',
        provider: 'local_free',
        docType,
        method,
        ...(estAge !== undefined ? { extractedAge: Math.floor(estAge) } : {}),
        message:
          'Your age check was submitted for manual review. You can also submit a Government ID for faster review.',
      };
    }

    // GOVT_ID: Validate both government-approved document authenticity AND 18+ DOB
    const ocrResult = await extractDocumentDetailsWithOcr(imageBuffer);
    const docValidation = ocrResult
      ? validateGovernmentDocumentText(ocrResult.rawText, docType)
      : { valid: false, detectedKind: null };
    const dobResult = ocrResult?.dob ?? null;

    const record = await verificationRecordRepository.create({
      userId: input.userId,
      type: 'AGE_ASSURANCE',
      provider: 'local_free',
      mediaUrls: [],
      meta: {
        docType,
        method,
        consentAcceptedAt: new Date().toISOString(),
        documentValid: docValidation.valid,
        ...(docValidation.detectedKind
          ? { detectedDocumentKind: docValidation.detectedKind }
          : {}),
        ...(dobResult
          ? {
              extractedDob: dobResult.dobIso,
              extractedAge: dobResult.age,
            }
          : {}),
        ...(ocrResult
          ? { ocrPreview: ocrResult.textPreview }
          : { ocrReadable: false }),
      },
      legacySource: 'local_free',
      legacySourceId: sessionId,
    });

    if (!ocrResult || !docValidation.valid) {
      const reason =
        'Could not verify a valid government-issued ID. Please upload a clear photo of an official Passport, Driver\'s Licence, or National ID.';
      await verificationRecordRepository.finishAgeAssurance(
        record.id,
        'REJECTED',
        'DECLINED',
        reason
      );
      return {
        recordId: record.id,
        sessionId,
        status: 'REJECTED',
        provider: 'local_free',
        docType,
        method,
        message: reason,
      };
    }

    if (!dobResult) {
      const reason =
        'Could not read your Date of Birth from this document. Please upload a clear photo where your full Date of Birth is visible.';
      await verificationRecordRepository.finishAgeAssurance(
        record.id,
        'REJECTED',
        'DECLINED',
        reason
      );
      return {
        recordId: record.id,
        sessionId,
        status: 'REJECTED',
        provider: 'local_free',
        docType,
        method,
        message: reason,
      };
    }

    if (dobResult.age < 18) {
      const reason = 'You must be 18 or older to use PurpleFlag.';
      await verificationRecordRepository.finishAgeAssurance(
        record.id,
        'REJECTED',
        'UNDERAGE_DECLINED',
        reason
      );
      await userRepository.updateById(input.userId, {
        isAgeVerified: false,
        isUnderageBlocked: true,
      });
      await cache.del('user:profile:' + input.userId);
      return {
        recordId: record.id,
        sessionId,
        status: 'REJECTED',
        provider: 'local_free',
        docType,
        method,
        extractedAge: dobResult.age,
        extractedDob: dobResult.dobIso,
        message: reason,
      };
    }

    if (user.dateOfBirth) {
      const profileDobIso = new Date(user.dateOfBirth).toISOString().slice(0, 10);
      if (dobResult.dobIso !== profileDobIso) {
        const reason =
          'The Date of Birth on your ID does not match the Date of Birth on your profile.';
        await verificationRecordRepository.finishAgeAssurance(
          record.id,
          'REJECTED',
          'DECLINED',
          reason
        );
        return {
          recordId: record.id,
          sessionId,
          status: 'REJECTED',
          provider: 'local_free',
          docType,
          method,
          extractedAge: dobResult.age,
          extractedDob: dobResult.dobIso,
          message: reason,
        };
      }
    }

    const now = new Date();
    await verificationRecordRepository.finishAgeAssurance(
      record.id,
      'APPROVED',
      'APPROVED'
    );
    await userRepository.updateById(input.userId, {
      isAgeVerified: true,
      ageVerifiedAt: now,
      ...(user.isPhotoVerified && !user.isOnboardingComplete
        ? { onboardingStep: 'VERIFIED_COMPLETED' }
        : {}),
    });
    await cache.del('user:profile:' + input.userId);

    return {
      recordId: record.id,
      sessionId,
      status: 'APPROVED',
      provider: 'local_free',
      docType,
      method,
      extractedAge: dobResult.age,
      extractedDob: dobResult.dobIso,
      message: 'Government ID and 18+ age verified.',
    };
  },

  async listPendingAgeVerifications() {
    return verificationRecordRepository.listPendingAgeAssurances(50);
  },

  async reviewPendingAgeVerification(
    recordId: string,
    input: {
      decision: 'APPROVED' | 'REJECTED';
      reviewerNotes?: string;
      publicReason?: string;
    }
  ): Promise<{
    recordId: string;
    userId: string;
    status: 'APPROVED' | 'REJECTED';
    decision: 'APPROVED' | 'REJECTED';
  }> {
    const existing = await verificationRecordRepository.findById(recordId);
    if (!existing || existing.type !== 'AGE_ASSURANCE') {
      throw new NotFoundError('Verification record not found', 'VERIFICATION_NOT_FOUND');
    }
    const latest = await verificationRecordRepository.findLatestByUserIdAndType(
      existing.userId,
      'AGE_ASSURANCE'
    );
    if (latest?.id !== recordId || existing.status !== 'PENDING') {
      throw new ConflictError('This verification is no longer pending.', 'VERIFICATION_CLOSED');
    }

    const updated = await verificationRecordRepository.resolvePendingAgeAssurance(
      recordId,
      input.decision,
      input.reviewerNotes,
      input.decision === 'REJECTED'
        ? input.publicReason ?? 'Your age verification could not be approved. Please retry with a clear ID.'
        : undefined
    );
    if (!updated) {
      throw new ConflictError('This verification is no longer pending.', 'VERIFICATION_CLOSED');
    }

    const user = await userRepository.findById(existing.userId);
    if (user) {
      if (input.decision === 'APPROVED') {
        const now = new Date();
        await userRepository.updateById(user.id, {
          isAgeVerified: true,
          ageVerifiedAt: now,
          ...(user.isPhotoVerified && !user.isOnboardingComplete
            ? { onboardingStep: 'VERIFIED_COMPLETED' }
            : {}),
        });
      } else {
        await userRepository.updateById(user.id, {
          isAgeVerified: false,
        });
      }
      await cache.del('user:profile:' + user.id);
    }

    return {
      recordId: updated.id,
      userId: updated.userId,
      status: input.decision,
      decision: input.decision,
    };
  },

  async submitKyc(userId: string, docType: KycDocType): Promise<KycRecord> {
    if (env.NODE_ENV !== 'test' || !activeKycProvider) {
      throw new BadRequestError('Start a consented verification session.', 'KYC_SESSION_REQUIRED');
    }
    const outcome = await activeKycProvider.verifyDocument({ userId, docType });
    const mappedStatus =
      outcome.result === 'VERIFIED'
        ? 'APPROVED'
        : outcome.result === 'REJECTED'
          ? 'REJECTED'
          : 'PENDING';

    const canonical = await verificationRecordRepository.create({
      userId,
      type: 'AGE_ASSURANCE',
      provider: activeKycProvider.providerName,
      mediaUrls: [],
      meta: { docType, provider: activeKycProvider.providerName },
    });
    if (mappedStatus !== 'PENDING') {
      await verificationRecordRepository.updateStatus(
        canonical.id,
        mappedStatus,
        outcome.result
      );
    }

    await userRepository.updateById(userId, {
      isAgeVerified: outcome.result === 'VERIFIED',
      ...(outcome.result === 'VERIFIED' ? { ageVerifiedAt: outcome.reviewedAt } : {}),
    });
    await cache.del('user:profile:' + userId);

    const record: KycRecord = {
      id: canonical.id,
      userId,
      docType,
      result: outcome.result,
      reviewedAt: outcome.reviewedAt,
    };
    if (isDatabaseEnabled()) {
      await KycVerificationModel.create({
        userId,
        docType,
        result: outcome.result,
        reviewedAt: outcome.reviewedAt,
      });
    } else {
      kycRecordsMemory.set(userId, record);
    }

    return record;
  },

  async getLatestByUserId(userId: string): Promise<KycRecord | null> {
    const latest = await verificationRecordRepository.findLatestByUserIdAndType(
      userId,
      'AGE_ASSURANCE'
    );
    if (latest) {
      const mappedResult: KycResult =
        latest.status === 'APPROVED'
          ? 'VERIFIED'
          : latest.status === 'REJECTED'
            ? 'REJECTED'
            : 'PENDING';
      return {
        id: latest.id,
        userId: latest.userId,
        docType: (latest.meta?.docType as KycDocType) ?? 'GOVT_ID',
        result: mappedResult,
        reviewedAt: latest.reviewedAt ?? latest.submittedAt,
        ...(latest.legacySourceId ? { sessionId: latest.legacySourceId } : {}),
      };
    }

    if (!isDatabaseEnabled()) {
      return kycRecordsMemory.get(userId) ?? null;
    }

    const doc = await KycVerificationModel.findOne({ userId })
      .sort({ createdAt: -1 })
      .lean();
    if (!doc) return null;

    return {
      id: doc._id.toString(),
      userId: doc.userId,
      docType: doc.docType as KycDocType,
      result: doc.result as KycResult,
      reviewedAt: doc.reviewedAt,
    };
  },
};
