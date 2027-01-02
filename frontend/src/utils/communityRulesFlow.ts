export interface CommunityRulesUserLike {
  communityRulesAcceptedAt?: string | null;
  isUnderageBlocked?: boolean;
  isAgeVerified?: boolean;
}

export type OnboardingStepLike =
  | 'NONE'
  | 'PROFILE_BASIC_COMPLETED'
  | 'MEDIA_PROMPTS_COMPLETED'
  | 'VERIFIED_COMPLETED'
  | 'ONBOARDING_COMPLETED';

export interface UserProfileWithUnderage {
  isUnderageBlocked?: boolean;
}

export function shouldRequireCommunityRules(
  user: CommunityRulesUserLike | null | undefined
): boolean {
  return Boolean(user && !user.communityRulesAcceptedAt);
}

export function resolvePostBasicProfileRoute(
  user: CommunityRulesUserLike | null | undefined
): '/community-rules' | '/media-prompts' | '/age-restriction' {
  // Check if user is underage blocked
  if (user?.isUnderageBlocked) {
    return '/age-restriction';
  }
  return shouldRequireCommunityRules(user) ? '/community-rules' : '/media-prompts';
}

export function resolveAuthenticatedEntryRoute(params: {
  user: CommunityRulesUserLike | null | undefined;
  isOnboardingComplete: boolean;
  isPhotoVerified: boolean;
  onboardingStep: OnboardingStepLike;
}):
  | '/home'
  | '/community-rules'
  | '/verified'
  | '/age-assurance'
  | '/camera-permission'
  | '/profile-preview'
  | '/photo-verification'
  | '/media-prompts'
  | '/age-restriction'
  | null {
  const { user, isOnboardingComplete, isPhotoVerified, onboardingStep } = params;
  const completed = isOnboardingComplete || onboardingStep === 'ONBOARDING_COMPLETED';

  // Check for underage block first - any user with isUnderageBlocked=true should see age restriction
  if (user?.isUnderageBlocked) {
    return '/age-restriction';
  }

  if (completed) {
    // Existing completed accounts retain access to Home, Chats, Profile, and Safety Center;
    // discovery actions enforce community rules acceptance via resolveDiscoveryActionGate.
    return '/home';
  }

  if (onboardingStep !== 'NONE' && shouldRequireCommunityRules(user)) {
    return '/community-rules';
  }

  if (isPhotoVerified && user?.isAgeVerified) {
    return '/verified';
  }

  if (isPhotoVerified || onboardingStep === 'VERIFIED_COMPLETED') {
    return '/age-assurance';
  }

  if (onboardingStep === 'MEDIA_PROMPTS_COMPLETED') {
    return '/camera-permission';
  }

  if (onboardingStep === 'PROFILE_BASIC_COMPLETED') {
    return resolvePostBasicProfileRoute(user);
  }

  return null;
}

export function resolvePostRulesAcceptRoute(params: {
  isOnboardingComplete: boolean;
  onboardingStep: OnboardingStepLike;
  isAgeVerified?: boolean;
}):
  | '/home'
  | '/verified'
  | '/age-assurance'
  | '/camera-permission'
  | '/profile-preview'
  | '/photo-verification'
  | '/media-prompts' {
  const { isOnboardingComplete, onboardingStep, isAgeVerified } = params;
  if (isOnboardingComplete || onboardingStep === 'ONBOARDING_COMPLETED') {
    return '/home';
  }
  if (onboardingStep === 'VERIFIED_COMPLETED') {
    return isAgeVerified ? '/verified' : '/age-assurance';
  }
  if (onboardingStep === 'MEDIA_PROMPTS_COMPLETED') {
    return '/camera-permission';
  }
  return '/media-prompts';
}

export interface GoLiveRequirement {
  key: 'basicDetails' | 'communityRules' | 'photoVerification' | 'ageAssurance';
  label: string;
  route: string;
}

export interface GoLiveUserLike extends CommunityRulesUserLike {
  displayName?: string | null;
  dateOfBirth?: string | null;
  gender?: string | null;
  interestedIn?: string | null;
  isPhotoVerified?: boolean;
}

export function getMissingGoLiveRequirements(
  user: GoLiveUserLike | null | undefined
): GoLiveRequirement[] {
  if (!user) {
    return [
      { key: 'basicDetails', label: 'Basic profile details (name, DOB, gender, preference)', route: '/profile-setup' },
    ];
  }
  const missing: GoLiveRequirement[] = [];
  if (!user.displayName || !user.dateOfBirth || !user.gender || !user.interestedIn) {
    missing.push({
      key: 'basicDetails',
      label: 'Basic profile details (name, DOB, gender, preference)',
      route: '/profile-setup',
    });
  }
  if (!user.communityRulesAcceptedAt) {
    missing.push({
      key: 'communityRules',
      label: 'Community rules acceptance',
      route: '/community-rules',
    });
  }
  if (!user.isPhotoVerified) {
    missing.push({
      key: 'photoVerification',
      label: 'Live selfie photo verification',
      route: '/photo-verification',
    });
  }
  if (!user.isAgeVerified) {
    missing.push({
      key: 'ageAssurance',
      label: 'Government ID age verification',
      route: '/age-assurance?fromProfile=1',
    });
  }
  return missing;
}

export function resolveDiscoveryActionGate(
  user: CommunityRulesUserLike | null | undefined
): '/community-rules' | null {
  return shouldRequireCommunityRules(user) ? '/community-rules' : null;
}

export function canAccessExistingAccountTab(params: {
  user: CommunityRulesUserLike | null | undefined;
  isOnboardingComplete: boolean;
  onboardingStep: OnboardingStepLike;
  tab: 'index' | 'radar' | 'chats' | 'likes' | 'profile';
}): boolean {
  const completed =
    params.isOnboardingComplete || params.onboardingStep === 'ONBOARDING_COMPLETED';
  if (!completed) return false;
  // Existing authorized chats, profile/settings, and home remain accessible even if
  // communityRulesAcceptedAt is missing; discovery actions check resolveDiscoveryActionGate.
  if (params.tab === 'chats' || params.tab === 'profile' || params.tab === 'index') {
    return true;
  }
  return !shouldRequireCommunityRules(params.user);
}

export function isCommunityRulesEligibilityError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = 'code' in err ? String((err as { code?: unknown }).code ?? '') : '';
  if (code === 'COMMUNITY_RULES_REQUIRED') return true;
  if (code === 'PREREQUISITES_INCOMPLETE' && 'details' in err) {
    const details = (err as { details?: { missing?: unknown } }).details;
    if (Array.isArray(details?.missing) && details.missing.includes('communityRules')) {
      return true;
    }
  }
  return false;
}

export async function submitCommunityRulesAcceptance(params: {
  isSubmitting: boolean;
  acceptFn: () => Promise<void>;
}): Promise<{ ok: true } | { ok: false; skippedDuplicate?: boolean; errorMessage?: string }> {
  if (params.isSubmitting) {
    return { ok: false, skippedDuplicate: true };
  }
  try {
    await params.acceptFn();
    return { ok: true };
  } catch (err) {
    const errorMessage =
      err instanceof Error && err.message
        ? err.message
        : 'Unable to record community rules acceptance. Please try again.';
    return { ok: false, errorMessage };
  }
}
