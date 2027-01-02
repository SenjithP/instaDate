import { randomInt, randomUUID } from 'node:crypto';
import { cache } from '../../config/cache.js';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import {
  decodeBase64Selfie,
  getFaceVerificationService,
} from '../../services/faceVerification.service.js';
import {
  getStorageService,
  verifyPrivateEvidence,
  type SignedUploadResult,
} from '../../services/storage.service.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../utils/errors.js';
import { verificationRecordRepository } from '../kyc/verificationRecord.repository.js';
import {
  userRepository,
  type OnboardingStep,
  type UserMediaItem,
  type UserPermissions,
  type UserPrompts,
} from '../users/user.repository.js';
import { userService, type PublicUserProfile } from '../users/user.service.js';
import type {
  MediaPromptsInput,
  MediaUploadSignatureInput,
  OnboardingProfileInput,
  PermissionsCompleteInput,
  PhotoVerificationSubmitInput,
  ProfileEditInput,
} from './profile.schemas.js';
import { MIN_AGE_YEARS, calculateAge } from './profile.schemas.js';

const PROFILE_CACHE_TTL_SECONDS = 120;
const VERIFICATION_CHALLENGE_TTL_SECONDS = 5 * 60;
const APPEAL_TARGET_REVIEW_HOURS = 24;
export const CURRENT_COMMUNITY_RULES_VERSION = 'r1-v1';

export type VerificationGesture = 'VICTORY' | 'THUMB_UP' | 'OPEN_PALM';

const VERIFICATION_GESTURES: ReadonlyArray<{
  gesture: VerificationGesture;
  instruction: string;
}> = [
  {
    gesture: 'VICTORY',
    instruction: 'Hold up two fingers in a peace sign next to your face',
  },
  {
    gesture: 'THUMB_UP',
    instruction: 'Give a clear thumbs-up next to your face',
  },
  {
    gesture: 'OPEN_PALM',
    instruction: 'Show your open palm next to your face',
  },
];

interface StoredVerificationChallenge {
  challengeId: string;
  userId: string;
  gesture: VerificationGesture;
  instruction: string;
  expiresAt: string;
}

const editProfileLocks = new Map<string, Promise<unknown>>();

async function withEditProfileLock<T>(
  userId: string,
  fn: () => Promise<T>
): Promise<T> {
  const prev = editProfileLocks.get(userId) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  const chained = prev.then(() => current);
  editProfileLocks.set(userId, chained);
  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (editProfileLocks.get(userId) === chained) {
      editProfileLocks.delete(userId);
    }
  }
}

export function getVerificationChallengeCacheKey(userId: string): string {
  return `verify:challenge:${userId}`;
}

export function computeAge(
  dateOfBirth: Date,
  referenceDate: Date = new Date()
): number {
  let age = referenceDate.getUTCFullYear() - dateOfBirth.getUTCFullYear();
  const monthDiff = referenceDate.getUTCMonth() - dateOfBirth.getUTCMonth();
  if (
    monthDiff < 0 ||
    (monthDiff === 0 && referenceDate.getUTCDate() < dateOfBirth.getUTCDate())
  ) {
    age -= 1;
  }
  return Math.max(0, age);
}

export interface ProfilePreviewPayload {
  name: string;
  age: number | null;
  gender?: string;
  isPhotoVerified: boolean;
  media: UserMediaItem[];
  about_me: UserPrompts['about_me'] | null;
  date_vibes: UserPrompts['date_vibes'] | null;
  lets_chat_about: UserPrompts['lets_chat_about'] | null;
  onboardingStep: OnboardingStep;
}

export function getProfileCacheKey(userId: string): string {
  return `user:profile:${userId}`;
}

function getOnboardingMediaFolder(userId: string): string {
  return `users/${userId}/onboarding`;
}

function assertValidUserMedia(
  items: UserMediaItem[],
  userId: string
): void {
  const requiredPrefix = `${getOnboardingMediaFolder(userId)}/`;
  for (const item of items) {
    if (
      !item.publicId.startsWith(requiredPrefix) ||
      item.publicId.includes('..')
    ) {
      throw new ForbiddenError(
        'Media asset does not belong to the authenticated user',
        'INVALID_MEDIA_OWNERSHIP'
      );
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(item.url);
    } catch {
      throw new BadRequestError('Invalid media URL', 'INVALID_MEDIA_URL');
    }

    if (
      parsedUrl.protocol !== 'https:' ||
      parsedUrl.hostname !== 'res.cloudinary.com'
    ) {
      throw new ForbiddenError(
        'Media URL must be an HTTPS Cloudinary URL',
        'INVALID_MEDIA_URL'
      );
    }

    const segments = parsedUrl.pathname.split('/').filter(Boolean);
    const configuredCloud = env.CLOUDINARY_CLOUD_NAME?.trim();
    const allowedClouds = new Set(
      [configuredCloud, ...(env.NODE_ENV === 'test' ? ['demo'] : [])].filter(
        (v): v is string => Boolean(v)
      )
    );
    if (
      segments.length < 4 ||
      (allowedClouds.size > 0 && !allowedClouds.has(segments[0]!)) ||
      segments[1] !== item.type ||
      segments[2] !== 'upload'
    ) {
      throw new ForbiddenError(
        'Media URL does not match authorized Cloudinary account or resource type',
        'INVALID_MEDIA_OWNERSHIP'
      );
    }

    const afterUpload = segments.slice(3).join('/');
    const isLegacyTestSample =
      env.NODE_ENV === 'test' && afterUpload === 'v1/sample.jpg';
    const escapedPublicId = item.publicId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const publicIdMatch = new RegExp(`(?:^|/)${escapedPublicId}(?:\\.[a-z0-9]+)?$`, 'i');
    if (!isLegacyTestSample && !publicIdMatch.test(afterUpload)) {
      throw new ForbiddenError(
        'Media URL path does not match the authorized asset publicId',
        'INVALID_MEDIA_OWNERSHIP'
      );
    }
  }
}

export const profileService = {
  async getProfile(userId: string): Promise<PublicUserProfile> {
    return userService.getProfileById(userId);
  },

  async completeOnboarding(
    userId: string,
    input: OnboardingProfileInput
  ): Promise<PublicUserProfile> {
    const existing = await userRepository.findById(userId);
    if (!existing) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }
    if (!existing.isActive || existing.deletedAt) {
      throw new ForbiddenError('Account is disabled', 'ACCOUNT_DISABLED');
    }
    if (existing.isUnderageBlocked) {
      throw new ForbiddenError(
        'Your account is restricted due to age eligibility (18+ required).',
        'UNDERAGE_BLOCKED'
      );
    }

    const now = new Date();
    const todayUtc = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
    );
    const age = computeAge(input.dateOfBirth, todayUtc);

    // Check if user is underage (below minimum age)
    if (age < MIN_AGE_YEARS) {
      const updated = await userRepository.updateById(userId, {
        displayName: input.name,
        dateOfBirth: input.dateOfBirth,
        gender: input.gender,
        showGenderOnProfile: input.showGenderOnProfile,
        interestedIn: input.interestedIn,
        isUnderageBlocked: true,
        isAgeVerified: false,
        onboardingStep: 'NONE',
        isProfileComplete: false,
        profileCompletedAt: existing.profileCompletedAt ?? new Date(),
      });

      if (!updated) {
        throw new NotFoundError('User not found', 'USER_NOT_FOUND');
      }

      const publicProfile = userService.toPublicProfile(updated);

      // Write-through update so /auth/me and /profile immediately reflect the block
      await cache.set(
        getProfileCacheKey(userId),
        publicProfile,
        PROFILE_CACHE_TTL_SECONDS
      );

      throw new ForbiddenError(
        'You must be at least 18 years old to use PurpleFlag.',
        'UNDERAGE_BLOCKED'
      );
    }

    const nextStep =
      existing.onboardingStep === 'ONBOARDING_COMPLETED' ||
      existing.onboardingStep === 'VERIFIED_COMPLETED' ||
      existing.onboardingStep === 'MEDIA_PROMPTS_COMPLETED'
        ? existing.onboardingStep
        : 'PROFILE_BASIC_COMPLETED';

    const updated = await userRepository.updateById(userId, {
      displayName: input.name,
      dateOfBirth: input.dateOfBirth,
      gender: input.gender,
      showGenderOnProfile: input.showGenderOnProfile,
      interestedIn: input.interestedIn,
      isUnderageBlocked: false,
      isProfileComplete: true,
      onboardingStep: nextStep,
      profileCompletedAt: existing.profileCompletedAt ?? new Date(),
    });

    if (!updated) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }

    const publicProfile = userService.toPublicProfile(updated);

    // Write-through update so /auth/me and /profile immediately reflect onboarding completion
    await cache.set(
      getProfileCacheKey(userId),
      publicProfile,
      PROFILE_CACHE_TTL_SECONDS
    );

    return publicProfile;
  },

  async createMediaUploadSignature(
    userId: string,
    input: MediaUploadSignatureInput
  ): Promise<SignedUploadResult> {
    const existing = await userRepository.findById(userId);
    if (!existing) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }
    if (!existing.isActive || existing.deletedAt) {
      throw new ForbiddenError('Account is disabled', 'ACCOUNT_DISABLED');
    }
    if (existing.isUnderageBlocked) {
      throw new ForbiddenError(
        'Your account is restricted due to age eligibility (18+ required).',
        'UNDERAGE_BLOCKED'
      );
    }
    if (!existing.communityRulesAcceptedAt) {
      throw new ForbiddenError(
        'You must accept the Community Rules before uploading photos.',
        'COMMUNITY_RULES_REQUIRED'
      );
    }

    const folder = getOnboardingMediaFolder(userId);
    return getStorageService().createSignedUpload({
      folder,
      resourceType: input.mediaType,
    });
  },

  async saveMediaAndPrompts(
    userId: string,
    input: MediaPromptsInput
  ): Promise<PublicUserProfile> {
    const existing = await userRepository.findById(userId);
    if (!existing) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }
    if (!existing.isActive || existing.deletedAt) {
      throw new ForbiddenError('Account is disabled', 'ACCOUNT_DISABLED');
    }
    if (existing.isUnderageBlocked) {
      throw new ForbiddenError(
        'Your account is restricted due to age eligibility (18+ required).',
        'UNDERAGE_BLOCKED'
      );
    }
    if (!existing.communityRulesAcceptedAt) {
      throw new ForbiddenError(
        'You must accept the Community Rules before uploading photos.',
        'COMMUNITY_RULES_REQUIRED'
      );
    }

    assertValidUserMedia(input.media, userId);

    const sortedMedia = [...input.media].sort(
      (a, b) => a.slotIndex - b.slotIndex
    );
    const nextPublicIds = new Set(sortedMedia.map((m) => m.publicId));
    const orphanedAssets = (existing.media ?? []).filter(
      (prev) => !nextPublicIds.has(prev.publicId)
    );

    const stripUndefined = <T extends Record<string, unknown>>(obj: T): Partial<T> => {
      const out: Partial<T> = {};
      for (const [k, v] of Object.entries(obj)) {
        if (v !== undefined && v !== null) {
          (out as Record<string, unknown>)[k] = v;
        }
      }
      return out;
    };

    const nextPrompts: UserPrompts = { ...(existing.prompts ?? {}) };
    if (input.prompts?.about_me) {
      nextPrompts.about_me = stripUndefined(
        input.prompts.about_me as Record<string, unknown>
      ) as NonNullable<UserPrompts['about_me']>;
    }
    if (input.prompts?.date_vibes) {
      nextPrompts.date_vibes = stripUndefined(
        input.prompts.date_vibes as Record<string, unknown>
      ) as NonNullable<UserPrompts['date_vibes']>;
    }
    if (input.prompts?.lets_chat_about) {
      nextPrompts.lets_chat_about = stripUndefined(
        input.prompts.lets_chat_about as Record<string, unknown>
      ) as NonNullable<UserPrompts['lets_chat_about']>;
    }

    const updated = await userRepository.updateById(userId, {
      media: sortedMedia,
      ...(Object.keys(nextPrompts).length > 0 ? { prompts: nextPrompts } : {}),
      onboardingStep:
        existing.onboardingStep === 'ONBOARDING_COMPLETED' ||
        existing.onboardingStep === 'VERIFIED_COMPLETED'
          ? existing.onboardingStep
          : 'MEDIA_PROMPTS_COMPLETED',
      isProfileComplete: true,
      profileCompletedAt: existing.profileCompletedAt ?? new Date(),
    });

    if (!updated) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }

    const publicProfile = userService.toPublicProfile(updated);

    await cache.set(
      getProfileCacheKey(userId),
      publicProfile,
      PROFILE_CACHE_TTL_SECONDS
    );

    if (orphanedAssets.length > 0) {
      const storage = getStorageService();
      void Promise.allSettled(
        orphanedAssets.map((asset) =>
          storage.deleteAsset(asset.publicId, asset.type)
        )
      ).catch((err) => {
        logger.warn({ err, userId }, 'Orphan media cleanup encountered an error');
      });
    }

    return publicProfile;
  },

  async createVerificationChallenge(userId: string): Promise<{
    challengeId: string;
    gesture: VerificationGesture;
    instruction: string;
    expiresAt: string;
  }> {
    const existing = await userRepository.findById(userId);
    if (!existing) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }
    if (!existing.isActive) {
      throw new ForbiddenError('Account is disabled', 'ACCOUNT_DISABLED');
    }
    if (existing.isUnderageBlocked) {
      throw new ForbiddenError(
        'Your account is restricted due to age eligibility (18+ required).',
        'UNDERAGE_BLOCKED'
      );
    }
    if (!existing.communityRulesAcceptedAt) {
      throw new BadRequestError(
        'Please accept the Community Rules before starting verification',
        'COMMUNITY_RULES_REQUIRED'
      );
    }
    if (!existing.media || existing.media.length === 0) {
      throw new BadRequestError(
        'Please upload your profile photos before starting photo verification',
        'MEDIA_REQUIRED'
      );
    }

    const latest = await verificationRecordRepository.findLatestByUserIdAndType(userId, 'LIVE_SELFIE');
    if (latest?.status === 'APPEALED') {
      throw new ConflictError('Your appeal is under review.', 'APPEAL_ALREADY_PENDING');
    }
    const picked =
      VERIFICATION_GESTURES[randomInt(0, VERIFICATION_GESTURES.length)]!;
    const challengeId = randomUUID();
    const expiresAt = new Date(
      Date.now() + VERIFICATION_CHALLENGE_TTL_SECONDS * 1000
    ).toISOString();

    const record: StoredVerificationChallenge = {
      challengeId,
      userId,
      gesture: picked.gesture,
      instruction: picked.instruction,
      expiresAt,
    };

    await cache.set(
      getVerificationChallengeCacheKey(userId),
      record,
      VERIFICATION_CHALLENGE_TTL_SECONDS
    );

    return {
      challengeId,
      gesture: picked.gesture,
      instruction: picked.instruction,
      expiresAt,
    };
  },

  async submitVerification(
    userId: string,
    input: PhotoVerificationSubmitInput
  ): Promise<
    | {
        verified: true;
        confidenceScore: number;
        onboardingStep: 'MEDIA_PROMPTS_COMPLETED' | 'VERIFIED_COMPLETED' | 'ONBOARDING_COMPLETED';
      }
    | {
        verified: false;
        reason: string;
      }
  > {
    const existing = await userRepository.findById(userId);
    if (!existing) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }
    if (!existing.isActive) {
      throw new ForbiddenError('Account is disabled', 'ACCOUNT_DISABLED');
    }
    if (existing.isUnderageBlocked) {
      throw new ForbiddenError(
        'Your account is restricted due to age eligibility (18+ required).',
        'UNDERAGE_BLOCKED'
      );
    }
    if (!existing.communityRulesAcceptedAt) {
      throw new BadRequestError(
        'Please accept the Community Rules before starting verification',
        'COMMUNITY_RULES_REQUIRED'
      );
    }
    if (!existing.media || existing.media.length === 0) {
      throw new BadRequestError(
        'Please upload your profile photos before verifying',
        'MEDIA_REQUIRED'
      );
    }

    const latest = await verificationRecordRepository.findLatestByUserIdAndType(userId, 'LIVE_SELFIE');
    if (latest?.status === 'APPEALED') {
      throw new ConflictError('Your appeal is under review.', 'APPEAL_ALREADY_PENDING');
    }
    const challengeKey = getVerificationChallengeCacheKey(userId);
    const challenge = await cache.consumeChallenge<StoredVerificationChallenge>(challengeKey, input.challengeId);
    if (!challenge || challenge.userId !== userId || !(Date.parse(challenge.expiresAt) > Date.now())) {
      throw new BadRequestError(
        'Verification challenge is invalid or expired. Please request a new challenge.',
        'INVALID_OR_EXPIRED_CHALLENGE'
      );
    }

    // Decode in memory and never persist or expose the raw selfie
    const selfieBuffer = decodeBase64Selfie(input.selfieImageBase64);
    const faceService = getFaceVerificationService();

    const outcome = await faceService.verifySelfieAgainstMedia({
      selfieBuffer,
      gesture: challenge.gesture,
      media: existing.media.map((m) => ({ url: m.url, type: m.type })),
      threshold: env.FACE_MATCH_THRESHOLD,
      minMatchedPhotos: env.FACE_MIN_MATCHED_PHOTOS,
      ...(input.clientGestureConfidence !== undefined
        ? { clientGestureConfidence: input.clientGestureConfidence }
        : {}),
    });

    const record = await verificationRecordRepository.create({
      userId,
      type: 'LIVE_SELFIE',
      provider: faceService.providerName,
      mediaUrls: [],
      meta: {
        challengeId: input.challengeId,
        gesture: challenge.gesture,
      },
    });

    if (!outcome.verified) {
      await verificationRecordRepository.updateStatus(
        record.id,
        'REJECTED',
        'SELFIE_FAILED',
        undefined,
        {
          failureReason: outcome.reason,
          ...(typeof outcome.confidenceScore === 'number'
            ? { confidence: outcome.confidenceScore }
            : {}),
        }
      );
      if (existing.isPhotoVerified) {
        await userRepository.updateById(userId, { isPhotoVerified: false });
        await cache.del(getProfileCacheKey(userId));
      }
      return {
        verified: false,
        reason: outcome.reason,
      };
    }

    await verificationRecordRepository.updateStatus(
      record.id,
      'APPROVED',
      'APPROVED',
      undefined,
      { confidence: outcome.confidenceScore }
    );

    const nextStep =
      existing.onboardingStep === 'ONBOARDING_COMPLETED'
        ? 'ONBOARDING_COMPLETED'
        : existing.isAgeVerified ? 'VERIFIED_COMPLETED' : 'MEDIA_PROMPTS_COMPLETED';

    const updated = await userRepository.updateById(userId, {
      isPhotoVerified: true,
      photoVerifiedAt: new Date(),
      ...(existing.media?.[0]?.publicId
        ? { verifiedPrimaryPhotoId: existing.media[0].publicId }
        : {}),
      onboardingStep: nextStep,
    });

    if (!updated) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }

    await cache.del(getProfileCacheKey(userId));

    return {
      verified: true,
      confidenceScore: outcome.confidenceScore,
      onboardingStep: nextStep,
    };
  },

  async getProfilePreview(userId: string): Promise<ProfilePreviewPayload> {
    const profile = await userService.getProfileById(userId);
    if (!profile.isActive) {
      throw new ForbiddenError('Account is disabled', 'ACCOUNT_DISABLED');
    }

    const age = profile.dateOfBirth
      ? computeAge(new Date(profile.dateOfBirth))
      : null;

    const orderedMedia = [...(profile.media ?? [])].sort(
      (a, b) => a.slotIndex - b.slotIndex
    );

    return {
      name: profile.displayName ?? '',
      age,
      ...(profile.showGenderOnProfile === true && profile.gender
        ? { gender: profile.gender }
        : {}),
      isPhotoVerified: Boolean(profile.isPhotoVerified),
      media: orderedMedia,
      about_me: profile.prompts?.about_me ?? null,
      date_vibes: profile.prompts?.date_vibes ?? null,
      lets_chat_about: profile.prompts?.lets_chat_about ?? null,
      onboardingStep: profile.onboardingStep,
    };
  },

  async requireVerificationForEntry(userId: string): Promise<void> {
    const user = await userRepository.findById(userId);
    if (!user?.isActive || user.isUnderageBlocked || !user.communityRulesAcceptedAt ||
        (await this.getVerificationStatus(userId)).overallStatus !== 'APPROVED') {
      throw new ForbiddenError(
        'Both live selfie and 18+ age verification must be approved before entering the app.',
        'VERIFICATION_INCOMPLETE'
      );
    }
  },

  async completePermissionsAndOnboarding(
    userId: string,
    input: PermissionsCompleteInput
  ): Promise<{
    isOnboardingComplete: true;
    onboardingStep: 'ONBOARDING_COMPLETED';
    permissions: UserPermissions;
  }> {
    const existing = await userRepository.findById(userId);
    if (!existing) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }
    if (!existing.isActive) {
      throw new ForbiddenError('Account is disabled', 'ACCOUNT_DISABLED');
    }
    if (existing.isUnderageBlocked) {
      throw new ForbiddenError(
        'Your account is restricted due to age eligibility (18+ required).',
        'UNDERAGE_BLOCKED'
      );
    }
    if (!existing.communityRulesAcceptedAt) {
      throw new BadRequestError(
        'Please accept Community Rules first.',
        'COMMUNITY_RULES_REQUIRED'
      );
    }
    const verStatus = await this.getVerificationStatus(userId);
    if (!existing.isPhotoVerified && verStatus.selfieStatus !== 'APPROVED') {
      throw new ForbiddenError(
        'Live selfie verification must be approved before entering the app.',
        'VERIFICATION_INCOMPLETE'
      );
    }
    const updated = await userRepository.updateById(userId, {
      permissions: input.permissions,
      ...(input.permissions.location && input.coordinates
        ? {
            geoLocation: {
              type: 'Point' as const,
              coordinates: [
                input.coordinates.longitude,
                input.coordinates.latitude,
              ],
            },
            geoLocationUpdatedAt: new Date(),
          }
        : {}),
      ...(input.permissions.notifications && input.pushToken
        ? { pushToken: input.pushToken }
        : {}),
      onboardingStep: 'ONBOARDING_COMPLETED',
      isOnboardingComplete: true,
      onboardingCompletedAt: existing.onboardingCompletedAt ?? new Date(),
    });

    if (!updated) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }

    const publicProfile = userService.toPublicProfile(updated);
    await cache.set(
      getProfileCacheKey(userId),
      publicProfile,
      PROFILE_CACHE_TTL_SECONDS
    );

    return {
      isOnboardingComplete: true,
      onboardingStep: 'ONBOARDING_COMPLETED',
      permissions: input.permissions,
    };
  },

  async acceptCommunityRules(
    userId: string,
    accepted: boolean
  ): Promise<{
    accepted: true;
    communityRulesAcceptedAt: string;
    communityRulesVersion: string;
  }> {
    const existing = await userRepository.findById(userId);
    if (!existing) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }
    if (!existing.isActive || existing.deletedAt) {
      throw new ForbiddenError('Account is disabled or deleted', 'ACCOUNT_DISABLED');
    }
    if (existing.isUnderageBlocked) {
      throw new ForbiddenError(
        'Your account is restricted due to age eligibility (18+ required).',
        'UNDERAGE_BLOCKED'
      );
    }
    if (
      existing.onboardingStep === 'NONE' ||
      !existing.displayName ||
      !existing.dateOfBirth ||
      !existing.gender ||
      !existing.interestedIn
    ) {
      throw new ForbiddenError(
        'Please complete your basic profile details before accepting Community Rules.',
        'BASIC_DETAILS_REQUIRED'
      );
    }
    if (!accepted) {
      throw new BadRequestError(
        'Community rules must be explicitly accepted to use discovery',
        'COMMUNITY_RULES_DECLINED'
      );
    }

    const acceptedAt = existing.communityRulesAcceptedAt ?? new Date();
    const version = existing.communityRulesVersion ?? CURRENT_COMMUNITY_RULES_VERSION;
    if (!existing.communityRulesAcceptedAt || !existing.communityRulesVersion) {
      const updated = await userRepository.updateById(userId, {
        communityRulesAcceptedAt: acceptedAt,
        communityRulesVersion: version,
      });
      if (updated) {
        await cache.set(
          getProfileCacheKey(userId),
          userService.toPublicProfile(updated),
          PROFILE_CACHE_TTL_SECONDS
        );
      }
    }

    return {
      accepted: true,
      communityRulesAcceptedAt: acceptedAt.toISOString(),
      communityRulesVersion: version,
    };
  },

  async editProfile(
    userId: string,
    input: ProfileEditInput
  ): Promise<PublicUserProfile> {
    return withEditProfileLock(userId, async () => {
    const existing = await userRepository.findById(userId);
    if (!existing) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }
    if (!existing.isActive) {
      throw new ForbiddenError('Account is disabled', 'ACCOUNT_DISABLED');
    }

    let sortedMedia: UserMediaItem[] | undefined;
    let orphanedAssets: UserMediaItem[] = [];
    let shouldResetVerification = false;

    if (input.media) {
      assertValidUserMedia(input.media, userId);
      sortedMedia = [...input.media].sort((a, b) => a.slotIndex - b.slotIndex);

      // PD-018: Reset photo verification only when the originally verified primary photo is removed/replaced
      // or when no previously verified photos remain. Reordering existing photos preserves verification.
      const verifiedPrimaryId =
        existing.verifiedPrimaryPhotoId ?? existing.media?.[0]?.publicId;
      const prevIds = new Set((existing.media ?? []).map((m) => m.publicId));
      const nextIds = new Set(sortedMedia.map((m) => m.publicId));
      const verifiedPrimaryRemoved = verifiedPrimaryId
        ? !nextIds.has(verifiedPrimaryId)
        : false;
      const anyExistingPreserved = sortedMedia.some((m) => prevIds.has(m.publicId));
      shouldResetVerification = Boolean(
        existing.isPhotoVerified &&
          (verifiedPrimaryRemoved || !anyExistingPreserved)
      );

      orphanedAssets = (existing.media ?? []).filter(
        (prev) => !nextIds.has(prev.publicId)
      );
    }

    const aboutMeSource =
      input.about_me === null
        ? undefined
        : (input.about_me ?? existing.prompts?.about_me);
    const dateVibesSource =
      input.date_vibes === null
        ? undefined
        : (input.date_vibes ?? existing.prompts?.date_vibes);
    const letsChatSource =
      input.lets_chat_about === null
        ? undefined
        : (input.lets_chat_about ?? existing.prompts?.lets_chat_about);

    const requestedPromptEdit =
      input.about_me !== undefined ||
      input.date_vibes !== undefined ||
      input.lets_chat_about !== undefined;

    const cleanRecord = <T extends Record<string, unknown>>(obj: T): Partial<T> => {
      const out: Partial<T> = {};
      for (const [k, v] of Object.entries(obj)) {
        if (v !== undefined && v !== null) {
          (out as Record<string, unknown>)[k] = v;
        }
      }
      return out;
    };

    const nextPrompts = requestedPromptEdit
      ? {
          ...(aboutMeSource ? { about_me: cleanRecord(aboutMeSource as Record<string, unknown>) } : {}),
          ...(dateVibesSource ? { date_vibes: cleanRecord(dateVibesSource as Record<string, unknown>) } : {}),
          ...(letsChatSource ? { lets_chat_about: cleanRecord(letsChatSource as Record<string, unknown>) } : {}),
        }
      : undefined;

    const updated = await userRepository.updateById(userId, {
      ...(input.displayName !== undefined ? { displayName: input.displayName } : {}),
      ...(input.gender !== undefined ? { gender: input.gender } : {}),
      ...(input.showGenderOnProfile !== undefined
        ? { showGenderOnProfile: input.showGenderOnProfile }
        : {}),
      ...(input.interestedIn !== undefined ? { interestedIn: input.interestedIn } : {}),
      ...(sortedMedia ? { media: sortedMedia } : {}),
      ...(nextPrompts ? { prompts: nextPrompts } : {}),
      ...(shouldResetVerification
        ? { isPhotoVerified: false, verifiedPrimaryPhotoId: null }
        : existing.isPhotoVerified &&
            !existing.verifiedPrimaryPhotoId &&
            existing.media?.[0]?.publicId
          ? { verifiedPrimaryPhotoId: existing.media[0].publicId }
          : {}),
    });

    if (!updated) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }

    const publicProfile = userService.toPublicProfile(updated);
    await cache.set(
      getProfileCacheKey(userId),
      publicProfile,
      PROFILE_CACHE_TTL_SECONDS
    );

    if (orphanedAssets.length > 0) {
      const storage = getStorageService();
      void Promise.allSettled(
        orphanedAssets.map((a) => storage.deleteAsset(a.publicId, a.type))
      );
    }

    return publicProfile;
    });
  },

  async cleanupAbandonedMedia(
    userId: string,
    publicIds: string[]
  ): Promise<{
    deletedCount: number;
    deletedIds: string[];
    failedIds: string[];
    protectedIds: string[];
  }> {
    const existing = await userRepository.findById(userId);
    if (!existing) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }
    const savedIds = new Set((existing.media ?? []).map((m) => m.publicId));
    const expectedFolder = getOnboardingMediaFolder(userId);
    const uniqueIds = [...new Set(publicIds)];
    const protectedIds = uniqueIds.filter((id) => savedIds.has(id));
    const ownedCandidates = uniqueIds.filter((id) => {
      if (savedIds.has(id)) return false;
      return (
        id.startsWith(`${expectedFolder}/`) ||
        id.startsWith(`users/${userId}/`)
      );
    });
    if (ownedCandidates.length === 0) {
      return {
        deletedCount: 0,
        deletedIds: [],
        failedIds: [],
        protectedIds,
      };
    }
    const storage = getStorageService();
    const results = await Promise.allSettled(
      ownedCandidates.map((id) => storage.deleteAsset(id, 'image'))
    );
    const deletedIds: string[] = [];
    const failedIds: string[] = [];
    results.forEach((res, idx) => {
      const id = ownedCandidates[idx]!;
      if (res.status !== 'fulfilled') {
        failedIds.push(id);
        return;
      }
      if (
        res.value.status === 'deleted' ||
        res.value.status === 'not_found'
      ) {
        deletedIds.push(id);
      } else {
        failedIds.push(id);
      }
    });
    return {
      deletedCount: deletedIds.length,
      deletedIds,
      failedIds,
      protectedIds,
    };
  },

  async getVerificationStatus(userId: string): Promise<{
    selfieStatus: 'NOT_STARTED' | 'PENDING' | 'APPROVED' | 'REJECTED' | 'APPEALED';
    ageStatus: 'NOT_STARTED' | 'PENDING' | 'APPROVED' | 'REJECTED' | 'APPEALED';
    overallStatus: 'NOT_STARTED' | 'PENDING' | 'APPROVED' | 'REJECTED' | 'APPEALED';
    isPhotoVerified: boolean;
    isAgeVerified: boolean;
    isUnderageBlocked: boolean;
    onboardingStep: OnboardingStep;
    isOnboardingComplete: boolean;
    failureReason: string | null;
    canRetry: boolean;
    canAppeal: boolean;
    appeal: {
      recordId: string;
      status: 'APPEALED' | 'APPROVED' | 'REJECTED' | 'REVIEWED';
      submittedAt: string;
      targetReviewHours: number;
      decision?: string;
    } | null;
  }> {
    const user = await userRepository.findById(userId);
    if (!user) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }
    if (!user.isActive) {
      throw new ForbiddenError('Account is disabled', 'ACCOUNT_DISABLED');
    }

    const records = await verificationRecordRepository.findByUserId(userId);
    const latestSelfie = records.find((r) => r.type === 'LIVE_SELFIE');
    const latestAge = records.find((r) => r.type === 'AGE_ASSURANCE');

    const mapRecordStatus = (
      rec: typeof latestSelfie,
      flag: boolean
    ): 'NOT_STARTED' | 'PENDING' | 'APPROVED' | 'REJECTED' | 'APPEALED' => {
      if (!rec) {
        return 'NOT_STARTED';
      }
      if (rec.status === 'REVIEWED') {
        return flag && rec.decision === 'APPROVED' ? 'APPROVED' : 'REJECTED';
      }
      return rec.status;
    };

    const selfieStatus = mapRecordStatus(
      latestSelfie,
      Boolean(user.isPhotoVerified)
    );
    const ageStatus = mapRecordStatus(latestAge, Boolean(user.isAgeVerified));

    let overallStatus:
      | 'NOT_STARTED'
      | 'PENDING'
      | 'APPROVED'
      | 'REJECTED'
      | 'APPEALED' = 'NOT_STARTED';

    if (selfieStatus === 'APPEALED' || ageStatus === 'APPEALED') {
      overallStatus = 'APPEALED';
    } else if (selfieStatus === 'REJECTED' || ageStatus === 'REJECTED') {
      overallStatus = 'REJECTED';
    } else if (selfieStatus === 'PENDING' || ageStatus === 'PENDING') {
      overallStatus = 'PENDING';
    } else if (
      selfieStatus === 'APPROVED' &&
      ageStatus === 'APPROVED' &&
      user.isPhotoVerified &&
      user.isAgeVerified
    ) {
      overallStatus = 'APPROVED';
    } else if (selfieStatus === 'APPROVED' || ageStatus === 'APPROVED') {
      overallStatus = 'PENDING';
    }

    const activeAppealRecord = records.find((r) => Boolean(r.appeal));
    const latestRejected =
      (latestAge?.status === 'REJECTED' ? latestAge : null) ??
      (latestSelfie?.status === 'REJECTED' ? latestSelfie : null);

    const failureReason =
      overallStatus === 'REJECTED'
        ? latestRejected?.failureReason ??
          'Verification did not pass. Please review your lighting or try another approved method.'
        : null;

    const hasOpenAppeal = records.some((r) => r.status === 'APPEALED');

    return {
      selfieStatus,
      ageStatus,
      overallStatus,
      isPhotoVerified: Boolean(user.isPhotoVerified),
      isAgeVerified: Boolean(user.isAgeVerified),
      isUnderageBlocked: Boolean(user.isUnderageBlocked),
      onboardingStep: user.onboardingStep,
      isOnboardingComplete: Boolean(user.isOnboardingComplete),
      failureReason,
      canRetry: !user.isUnderageBlocked && overallStatus === 'REJECTED',
      canAppeal:
        !user.isUnderageBlocked &&
        !hasOpenAppeal &&
        Boolean(latestRejected && !latestRejected.appeal),
      appeal: activeAppealRecord?.appeal
        ? {
            recordId: activeAppealRecord.id,
            status:
              activeAppealRecord.status === 'APPEALED'
                ? 'APPEALED'
                : activeAppealRecord.status === 'APPROVED'
                  ? 'APPROVED'
                  : activeAppealRecord.status === 'REJECTED'
                    ? 'REJECTED'
                    : 'REVIEWED',
            submittedAt: activeAppealRecord.appeal.submittedAt.toISOString(),
            targetReviewHours: APPEAL_TARGET_REVIEW_HOURS,
            ...(activeAppealRecord.appeal.decision
              ? { decision: activeAppealRecord.appeal.decision }
              : {}),
          }
        : null,
    };
  },

  async createAppealEvidenceUploadSignature(
    userId: string,
    input: { mimeType: string; sizeBytes: number }
  ): Promise<SignedUploadResult> {
    const user = await userRepository.findById(userId);
    if (!user) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }
    if (!user.isActive) {
      throw new ForbiddenError('Account is disabled', 'ACCOUNT_DISABLED');
    }
    if (user.isUnderageBlocked) {
      throw new ForbiddenError(
        'Your account is restricted due to age eligibility (18+ required).',
        'UNDERAGE_BLOCKED'
      );
    }

    const storage = getStorageService();
    return storage.createSignedUpload({
      authenticated: true,
      folder: `meetnow/verification-appeals/${userId}`,
      resourceType: 'image',
    });
  },

  async submitVerificationAppeal(
    userId: string,
    input: {
      reason: string;
      evidenceUrls?: string[];
      verificationType?: 'LIVE_SELFIE' | 'AGE_ASSURANCE';
    }
  ): Promise<{
    recordId: string;
    status: 'APPEALED';
    submittedAt: string;
    targetReviewHours: number;
  }> {
    const user = await userRepository.findById(userId);
    if (!user) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }
    if (!user.isActive) {
      throw new ForbiddenError('Account is disabled', 'ACCOUNT_DISABLED');
    }
    if (user.isUnderageBlocked) {
      throw new ForbiddenError(
        'Your account is restricted due to age eligibility (18+ required).',
        'UNDERAGE_BLOCKED'
      );
    }

    const records = await verificationRecordRepository.findByUserId(userId);
    const existingOpenAppeal = records.find((r) => r.status === 'APPEALED');
    if (existingOpenAppeal) {
      throw new ConflictError(
        'An appeal is already under review. Please wait for our safety team to respond.',
        'APPEAL_ALREADY_PENDING'
      );
    }

    const targetRecord = records.find((r, i) =>
      (!input.verificationType || input.verificationType === r.type) &&
      records.findIndex(other => other.type === r.type) === i &&
      r.status === 'REJECTED' && !r.appeal);

    if (!targetRecord) {
      throw new BadRequestError(
        'No rejected verification record was found to appeal.',
        'NO_REJECTED_VERIFICATION'
      );
    }

    await Promise.all((input.evidenceUrls ?? []).map(url => verifyPrivateEvidence(userId, url)));
    const submittedAt = new Date();
    const updated = await verificationRecordRepository.submitAppeal(
      targetRecord.id,
      {
        reason: input.reason.trim(),
        evidenceUrls: input.evidenceUrls ?? [],
        submittedAt,
      }
    );

    if (!updated) {
      throw new ConflictError('Appeal is already submitted or closed.', 'APPEAL_ALREADY_PENDING');
    }

    await cache.del(getProfileCacheKey(userId));

    return {
      recordId: updated.id,
      status: 'APPEALED',
      submittedAt: submittedAt.toISOString(),
      targetReviewHours: APPEAL_TARGET_REVIEW_HOURS,
    };
  },

  async reviewVerificationAppeal(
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
    const existingRecord = await verificationRecordRepository.findById(recordId);
    if (!existingRecord || !existingRecord.appeal) {
      throw new NotFoundError('Appeal record not found', 'APPEAL_NOT_FOUND');
    }

    const latest = await verificationRecordRepository.findLatestByUserIdAndType(existingRecord.userId, existingRecord.type);
    if (latest?.id !== recordId || existingRecord.status !== 'APPEALED') {
      throw new ConflictError('This appeal is no longer current.', 'APPEAL_CLOSED');
    }
    const updatedRecord = await verificationRecordRepository.resolveAppeal(
      recordId,
      input.decision,
      input.reviewerNotes,
      input.decision === 'REJECTED'
        ? input.publicReason ??
            'Your appeal could not be approved. Please ensure your document and selfie are clear.'
        : undefined
    );

    if (!updatedRecord) {
      throw new NotFoundError('Appeal record not found', 'APPEAL_NOT_FOUND');
    }

    const user = await userRepository.findById(existingRecord.userId);
    if (user) {
      if (input.decision === 'APPROVED') {
        const now = new Date();
        const nextPhotoVerified =
          existingRecord.type === 'LIVE_SELFIE'
            ? true
            : Boolean(user.isPhotoVerified);
        const nextAgeVerified =
          existingRecord.type === 'AGE_ASSURANCE'
            ? true
            : Boolean(user.isAgeVerified);

        await userRepository.updateById(user.id, {
          ...(existingRecord.type === 'LIVE_SELFIE'
            ? {
                isPhotoVerified: true,
                photoVerifiedAt: now,
                ...(user.media?.[0]?.publicId
                  ? { verifiedPrimaryPhotoId: user.media[0].publicId }
                  : {}),
              }
            : { isAgeVerified: true, ageVerifiedAt: now }),
          ...(nextPhotoVerified &&
          nextAgeVerified &&
          user.onboardingStep !== 'ONBOARDING_COMPLETED'
            ? { onboardingStep: 'VERIFIED_COMPLETED' }
            : {}),
        });
      }
      await cache.del(getProfileCacheKey(user.id));
    }

    return {
      recordId: updatedRecord.id,
      userId: existingRecord.userId,
      status: input.decision,
      decision: input.decision,
    };
  },

  async completeVerifiedOnboarding(userId: string): Promise<{
    isOnboardingComplete: true;
    onboardingStep: 'ONBOARDING_COMPLETED';
    isPhotoVerified: true;
    isAgeVerified: true;
  }> {
    const user = await userRepository.findById(userId);
    if (!user) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }
    if (!user.isActive) {
      throw new ForbiddenError('Account is disabled', 'ACCOUNT_DISABLED');
    }
    if (user.isUnderageBlocked) {
      throw new ForbiddenError(
        'Your account is restricted due to age eligibility (18+ required).',
        'UNDERAGE_BLOCKED'
      );
    }
    if (!user.communityRulesAcceptedAt) {
      throw new BadRequestError(
        'Please accept Community Rules first.',
        'COMMUNITY_RULES_REQUIRED'
      );
    }

    await this.requireVerificationForEntry(userId);

    const updated = await userRepository.updateById(userId, {
      isOnboardingComplete: true,
      onboardingStep: 'ONBOARDING_COMPLETED',
      onboardingCompletedAt: user.onboardingCompletedAt ?? new Date(),
    });

    if (!updated) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }

    await cache.del(getProfileCacheKey(userId));

    return {
      isOnboardingComplete: true,
      onboardingStep: 'ONBOARDING_COMPLETED',
      isPhotoVerified: true,
      isAgeVerified: true,
    };
  },

  async updateIntentions(
    userId: string,
    input: {
      intentions: Array<
        | 'Instant'
        | 'Casual'
        | 'Chemistry'
        | 'FWB'
        | 'Situationship'
        | 'Friendship'
        | 'Adventure'
        | 'Companionship'
        | 'Romance'
        | 'Serious relationship'
        | 'Marriage'
        | 'Open to possibilities'
      >;
    }
  ): Promise<PublicUserProfile> {
    const existing = await userRepository.findById(userId);
    if (!existing) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }
    if (!existing.isActive || existing.deletedAt) {
      throw new ForbiddenError('Account is disabled', 'ACCOUNT_DISABLED');
    }
    if (existing.isUnderageBlocked) {
      throw new ForbiddenError(
        'Your account is restricted due to age eligibility (18+ required).',
        'UNDERAGE_BLOCKED'
      );
    }

    const uniqueIntentions = [...new Set(input.intentions)];
    const updated = await userRepository.updateById(userId, {
      intentions: uniqueIntentions,
    });
    if (!updated) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }
    await cache.del(getProfileCacheKey(userId));
    return userService.toPublicProfile(updated);
  },

  async updateRelationshipPreferences(
    userId: string,
    input: {
      relationshipStructure?: 'Monogamous' | 'Non-monogamous' | 'Open to either' | null;
      reciprocalPreferences?: Array<
        'Monogamous' | 'Non-monogamous' | 'Open to either'
      >;
    }
  ): Promise<PublicUserProfile> {
    const existing = await userRepository.findById(userId);
    if (!existing) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }
    if (!existing.isActive || existing.deletedAt) {
      throw new ForbiddenError('Account is disabled', 'ACCOUNT_DISABLED');
    }
    if (existing.isUnderageBlocked) {
      throw new ForbiddenError(
        'Your account is restricted due to age eligibility (18+ required).',
        'UNDERAGE_BLOCKED'
      );
    }

    const uniqueReciprocal = input.reciprocalPreferences
      ? [...new Set(input.reciprocalPreferences)]
      : [];
    const updated = await userRepository.updateById(userId, {
      relationshipStructure: input.relationshipStructure ?? null,
      reciprocalPreferences: uniqueReciprocal,
    });
    if (!updated) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }
    await cache.del(getProfileCacheKey(userId));
    return userService.toPublicProfile(updated);
  },
};
