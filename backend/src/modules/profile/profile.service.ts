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
  type SignedUploadResult,
} from '../../services/storage.service.js';
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
} from '../../utils/errors.js';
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

const PROFILE_CACHE_TTL_SECONDS = 120;
const VERIFICATION_CHALLENGE_TTL_SECONDS = 5 * 60;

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
    if (!existing.isActive) {
      throw new ForbiddenError('Account is disabled', 'ACCOUNT_DISABLED');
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
    if (!existing.isActive) {
      throw new ForbiddenError('Account is disabled', 'ACCOUNT_DISABLED');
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
    if (!existing.isActive) {
      throw new ForbiddenError('Account is disabled', 'ACCOUNT_DISABLED');
    }

    assertValidUserMedia(input.media, userId);

    const sortedMedia = [...input.media].sort(
      (a, b) => a.slotIndex - b.slotIndex
    );
    const nextPublicIds = new Set(sortedMedia.map((m) => m.publicId));
    const orphanedAssets = (existing.media ?? []).filter(
      (prev) => !nextPublicIds.has(prev.publicId)
    );

    const updated = await userRepository.updateById(userId, {
      media: sortedMedia,
      prompts: {
        about_me: {
          relationshipGoal: input.prompts.about_me.relationshipGoal,
          drinking: input.prompts.about_me.drinking,
          smoking: input.prompts.about_me.smoking,
          workout: input.prompts.about_me.workout,
          pets: input.prompts.about_me.pets,
          ...(input.prompts.about_me.diet
            ? { diet: input.prompts.about_me.diet }
            : {}),
          ...(input.prompts.about_me.personalityType
            ? { personalityType: input.prompts.about_me.personalityType }
            : {}),
          occupation: input.prompts.about_me.occupation,
          livesIn: input.prompts.about_me.livesIn,
          languages: input.prompts.about_me.languages,
        },
        date_vibes: {
          idealFirstDate: input.prompts.date_vibes.idealFirstDate,
          bestTimeOfDay: input.prompts.date_vibes.bestTimeOfDay,
          budgetVibe: input.prompts.date_vibes.budgetVibe,
          travelDistance: input.prompts.date_vibes.travelDistance,
          whoPays: input.prompts.date_vibes.whoPays,
          meetingPlace: input.prompts.date_vibes.meetingPlace,
          readyWithin: input.prompts.date_vibes.readyWithin,
          perfectFirstDate: input.prompts.date_vibes.perfectFirstDate,
          goToDateSpot: input.prompts.date_vibes.goToDateSpot,
          winMeOver: input.prompts.date_vibes.winMeOver,
        },
        lets_chat_about: {
          topics: input.prompts.lets_chat_about.topics,
          chatPreference: input.prompts.lets_chat_about.chatPreference,
          replySpeed: input.prompts.lets_chat_about.replySpeed,
          humor: input.prompts.lets_chat_about.humor,
          askMeAbout: input.prompts.lets_chat_about.askMeAbout,
          debateMeOn: input.prompts.lets_chat_about.debateMeOn,
          talkForHoursAbout: input.prompts.lets_chat_about.talkForHoursAbout,
        },
      },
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
    if (!existing.media || existing.media.length === 0) {
      throw new BadRequestError(
        'Please upload your profile photos before starting photo verification',
        'MEDIA_REQUIRED'
      );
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
        onboardingStep: 'VERIFIED_COMPLETED' | 'ONBOARDING_COMPLETED';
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
    if (!existing.media || existing.media.length === 0) {
      throw new BadRequestError(
        'Please upload your profile photos before verifying',
        'MEDIA_REQUIRED'
      );
    }

    const challengeKey = getVerificationChallengeCacheKey(userId);
    const challenge = await cache.get<StoredVerificationChallenge>(challengeKey);

    if (
      !challenge ||
      challenge.userId !== userId ||
      challenge.challengeId !== input.challengeId ||
      new Date(challenge.expiresAt).getTime() <= Date.now()
    ) {
      throw new BadRequestError(
        'Verification challenge is invalid or expired. Please request a new challenge.',
        'INVALID_OR_EXPIRED_CHALLENGE'
      );
    }

    // Consume immediately (single-use) to prevent replay attacks
    await cache.del(challengeKey);

    // Decode in memory and never persist or expose the raw selfie
    const selfieBuffer = decodeBase64Selfie(input.selfieImageBase64);

    const outcome = await getFaceVerificationService().verifySelfieAgainstMedia({
      selfieBuffer,
      media: existing.media.map((m) => ({ url: m.url, type: m.type })),
      threshold: env.FACE_MATCH_THRESHOLD,
      minMatchedPhotos: env.FACE_MIN_MATCHED_PHOTOS,
      ...(input.clientGestureConfidence !== undefined
        ? { clientGestureConfidence: input.clientGestureConfidence }
        : {}),
    });

    if (!outcome.verified) {
      return {
        verified: false,
        reason: outcome.reason,
      };
    }

    const nextStep =
      existing.onboardingStep === 'ONBOARDING_COMPLETED'
        ? 'ONBOARDING_COMPLETED'
        : 'VERIFIED_COMPLETED';

    const updated = await userRepository.updateById(userId, {
      isPhotoVerified: true,
      photoVerifiedAt: new Date(),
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

  async editProfile(
    userId: string,
    input: ProfileEditInput
  ): Promise<PublicUserProfile> {
    const existing = await userRepository.findById(userId);
    if (!existing) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }
    if (!existing.isActive) {
      throw new ForbiddenError('Account is disabled', 'ACCOUNT_DISABLED');
    }

    let sortedMedia = existing.media;
    let orphanedAssets: UserMediaItem[] = [];
    let mediaChanged = false;

    if (input.media) {
      assertValidUserMedia(input.media, userId);
      sortedMedia = [...input.media].sort((a, b) => a.slotIndex - b.slotIndex);
      const prevSig = (existing.media ?? [])
        .map((m) => `${m.slotIndex}:${m.publicId}:${m.url}`)
        .join('|');
      const nextSig = sortedMedia
        .map((m) => `${m.slotIndex}:${m.publicId}:${m.url}`)
        .join('|');
      mediaChanged = prevSig !== nextSig;

      const nextIds = new Set(sortedMedia.map((m) => m.publicId));
      orphanedAssets = (existing.media ?? []).filter(
        (prev) => !nextIds.has(prev.publicId)
      );
    }

    const aboutMeSource = input.about_me ?? existing.prompts?.about_me;
    const dateVibesSource = input.date_vibes ?? existing.prompts?.date_vibes;
    const letsChatSource =
      input.lets_chat_about ?? existing.prompts?.lets_chat_about;

    const requestedPromptEdit = Boolean(
      input.about_me || input.date_vibes || input.lets_chat_about
    );
    if (
      requestedPromptEdit &&
      (!aboutMeSource || !dateVibesSource || !letsChatSource)
    ) {
      throw new BadRequestError(
        'Complete all three prompt sections before editing individual prompts',
        'PROMPTS_INCOMPLETE'
      );
    }

    const nextPrompts =
      aboutMeSource && dateVibesSource && letsChatSource
        ? {
            about_me: {
              relationshipGoal: aboutMeSource.relationshipGoal,
              drinking: aboutMeSource.drinking,
              smoking: aboutMeSource.smoking,
              workout: aboutMeSource.workout,
              pets: aboutMeSource.pets,
              ...(aboutMeSource.diet ? { diet: aboutMeSource.diet } : {}),
              ...(aboutMeSource.personalityType
                ? { personalityType: aboutMeSource.personalityType }
                : {}),
              occupation: aboutMeSource.occupation,
              livesIn: aboutMeSource.livesIn,
              languages: aboutMeSource.languages,
            },
            date_vibes: dateVibesSource,
            lets_chat_about: letsChatSource,
          }
        : undefined;

    const updated = await userRepository.updateById(userId, {
      ...(sortedMedia ? { media: sortedMedia } : {}),
      ...(nextPrompts ? { prompts: nextPrompts } : {}),
      ...(mediaChanged && existing.isPhotoVerified
        ? { isPhotoVerified: false }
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
  },
};
