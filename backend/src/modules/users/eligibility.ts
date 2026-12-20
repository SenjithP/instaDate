import { ForbiddenError, NotFoundError } from '../../utils/errors.js';
import { verificationRecordRepository } from '../kyc/verificationRecord.repository.js';
import { computeAge } from '../profile/profile.service.js';
import type { UserRecord } from './user.repository.js';

export interface EligibilityEvaluation {
  eligible: boolean;
  accountBlockedCode?: 'ACCOUNT_DISABLED' | 'ACCOUNT_PAUSED' | 'UNDERAGE_BLOCKED';
  missing: string[];
}

export async function evaluateUserEligibility(
  user: UserRecord,
  options: { checkVerificationRecords?: boolean } = {}
): Promise<EligibilityEvaluation> {
  if (!user.isActive || user.deletedAt) {
    return { eligible: false, accountBlockedCode: 'ACCOUNT_DISABLED', missing: [] };
  }
  if (user.isUnderageBlocked) {
    return { eligible: false, accountBlockedCode: 'UNDERAGE_BLOCKED', missing: [] };
  }
  if (user.isPaused) {
    return { eligible: false, accountBlockedCode: 'ACCOUNT_PAUSED', missing: [] };
  }

  const missing: string[] = [];

  // A. Basic Details & 18th birthday boundary
  if (!user.displayName || !user.dateOfBirth || !user.gender || !user.interestedIn) {
    missing.push('basicDetails');
  } else {
    const dob = new Date(user.dateOfBirth);
    const now = new Date();
    if (Number.isNaN(dob.getTime()) || dob.getTime() > now.getTime()) {
      missing.push('basicDetails');
    } else if (computeAge(dob, now) < 18) {
      missing.push('adultEligibility');
    }
  }

  // B. Explicit Community Rules Acceptance
  if (
    !(user.communityRulesAcceptedAt instanceof Date) ||
    Number.isNaN(user.communityRulesAcceptedAt.getTime())
  ) {
    missing.push('communityRules');
  }

  // C & D. Independent Photo Verification and Age Assurance
  let photoApproved = Boolean(user.isPhotoVerified);
  let ageApproved = Boolean(user.isAgeVerified);

  if (options.checkVerificationRecords) {
    const records = await verificationRecordRepository.findByUserId(user.id);
    const latestPhoto = records.find((r) => r.type === 'LIVE_SELFIE');
    const latestAge = records.find((r) => r.type === 'AGE_ASSURANCE');
    if (latestPhoto && latestPhoto.status !== 'APPROVED') {
      photoApproved = false;
    }
    if (latestAge && latestAge.status !== 'APPROVED') {
      ageApproved = false;
    }
  }

  if (!photoApproved) {
    missing.push('photoVerification');
  }
  if (!ageApproved) {
    missing.push('ageAssurance');
  }

  return {
    eligible: missing.length === 0,
    missing,
  };
}

export async function assertUserDiscoveryEligible(
  user: UserRecord | null | undefined,
  options: { checkVerificationRecords?: boolean } = { checkVerificationRecords: true }
): Promise<UserRecord> {
  if (!user) {
    throw new NotFoundError('User not found', 'USER_NOT_FOUND');
  }

  const evalRes = await evaluateUserEligibility(user, options);
  if (evalRes.accountBlockedCode === 'ACCOUNT_DISABLED') {
    throw new ForbiddenError('Account is disabled or deleted.', 'ACCOUNT_DISABLED');
  }
  if (evalRes.accountBlockedCode === 'UNDERAGE_BLOCKED') {
    throw new ForbiddenError(
      'Your account is restricted due to age eligibility (18+ required).',
      'UNDERAGE_BLOCKED'
    );
  }
  if (evalRes.accountBlockedCode === 'ACCOUNT_PAUSED') {
    throw new ForbiddenError(
      'Resume your account in Settings before starting or using discovery.',
      'ACCOUNT_PAUSED'
    );
  }
  if (!evalRes.eligible) {
    throw new ForbiddenError(
      'Complete required profile, community rules, and verification prerequisites before using discovery.',
      'PREREQUISITES_INCOMPLETE',
      { missing: evalRes.missing }
    );
  }

  return user;
}
