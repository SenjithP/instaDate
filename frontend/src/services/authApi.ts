import type {
  AvailabilityWindowOption,
  R1IntentionOption,
  RelationshipStructureOption,
} from '../schemas/intentAvailabilitySchema';
import type {
  MediaItemPayload,
  UserPromptsPayload,
} from '../schemas/mediaPromptsSchema';
import type {
  CompletedProfileData,
  GenderOption,
  InterestedInOption,
} from '../schemas/profileSetupSchema';
import { apiRequest } from './apiClient';
import { authStorage } from './authStorage';

export type AuthProviderType = 'email' | 'google' | 'apple' | 'whatsapp' | 'phone';
export type OnboardingStep =
  | 'NONE'
  | 'PROFILE_BASIC_COMPLETED'
  | 'MEDIA_PROMPTS_COMPLETED'
  | 'VERIFIED_COMPLETED'
  | 'ONBOARDING_COMPLETED';

export interface UserPermissions {
  location: boolean;
  notifications: boolean;
  camera: boolean;
}

export interface ProfilePreviewResponse {
  name: string;
  age: number | null;
  gender?: string;
  isPhotoVerified: boolean;
  media: MediaItemPayload[];
  about_me: UserPromptsPayload['about_me'] | null;
  date_vibes: UserPromptsPayload['date_vibes'] | null;
  lets_chat_about: UserPromptsPayload['lets_chat_about'] | null;
  onboardingStep: OnboardingStep;
}

export interface PermissionsCompleteResponse {
  isOnboardingComplete: true;
  onboardingStep: 'ONBOARDING_COMPLETED';
  permissions: UserPermissions;
}

export type VerificationGesture = 'VICTORY' | 'THUMB_UP' | 'OPEN_PALM';

export interface VerificationChallengeResponse {
  challengeId: string;
  gesture: VerificationGesture;
  instruction: string;
  expiresAt: string;
}

export type VerificationSubmitResponse =
  | {
      verified: true;
      confidenceScore: number;
      onboardingStep: 'MEDIA_PROMPTS_COMPLETED' | 'VERIFIED_COMPLETED' | 'ONBOARDING_COMPLETED';
    }
  | {
      verified: false;
      reason: string;
    };

export type VerificationStatusValue =
  | 'NOT_STARTED'
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'APPEALED';

export interface VerificationStatusResponse {
  selfieStatus: VerificationStatusValue;
  ageStatus: VerificationStatusValue;
  overallStatus: VerificationStatusValue;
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
}

export interface KycSessionResponse {
  recordId: string;
  sessionId: string;
  status: 'APPROVED' | 'PENDING' | 'REJECTED';
  provider: 'local_free';
  docType: 'DRIVING_LICENCE' | 'PASSPORT' | 'GOVT_ID';
  method: 'AGE_ESTIMATION' | 'GOVT_ID';
  extractedAge?: number;
  extractedDob?: string;
  message?: string;
}

export interface AppealSubmitResponse {
  recordId: string;
  status: 'APPEALED';
  submittedAt: string;
  targetReviewHours: number;
}

export interface MediaUploadSignatureResponse {
  signature: string;
  timestamp: number;
  cloudName: string;
  apiKey: string;
  folder: string;
  resourceType: 'image' | 'video';
  uploadUrl: string;
  expiresAt: number;
}

export interface UserProfile {
  id: string;
  email?: string;
  emailVerified: boolean;
  googleId?: string;
  phoneE164?: string;
  phoneVerified: boolean;
  displayName?: string;
  dateOfBirth?: string;
  gender?: GenderOption;
  showGender?: string;
  interestedIn?: InterestedInOption;
  isProfileComplete?: boolean;
  onboardingStep?: OnboardingStep;
  isOnboardingComplete?: boolean;
  isPhotoVerified?: boolean;
  photoVerifiedAt?: string;
  isAgeVerified?: boolean;
  ageVerifiedAt?: string;
  communityRulesAcceptedAt?: string;
  communityRulesVersion?: string;
  isUnderageBlocked?: boolean;
  isPaused?: boolean;
  permissions?: UserPermissions;
  intentions?: R1IntentionOption[];
  relationshipStructure?: RelationshipStructureOption;
  reciprocalPreferences?: RelationshipStructureOption[];
  availabilityWindow?: AvailabilityWindowOption;
  media?: MediaItemPayload[];
  prompts?: UserPromptsPayload;
  profileCompletedAt?: string;
  avatarUrl?: string;
  providers: AuthProviderType[];
  isActive: boolean;
  lastLoginAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AuthSessionResponse {
  user: UserProfile;
  tokens: {
    accessToken: string;
    refreshToken: string;
    tokenType: 'Bearer';
    expiresIn: string;
  };
}

export interface DeviceSession {
  sessionId: string;
  deviceInfo: string;
  ipAddress?: string;
  userAgent?: string;
  createdAt: string | null;
  lastActiveAt: string | null;
  isCurrent: boolean;
}

export interface SessionsResponse {
  sessions: DeviceSession[];
}

export interface OtpRequestResponse {
  sent: boolean;
  expiresInSeconds: number;
  mockMode?: boolean;
  challengeId?: string;
  channel?: string;
}

async function persistSession(data: AuthSessionResponse): Promise<AuthSessionResponse> {
  await authStorage.saveTokens({
    accessToken: data.tokens.accessToken,
    refreshToken: data.tokens.refreshToken,
  });
  return data;
}

export const authApi = {
  async registerWithEmail(input: {
    email: string;
    password: string;
    displayName?: string;
  }): Promise<AuthSessionResponse> {
    const data = await apiRequest<AuthSessionResponse>('/api/v1/auth/email/register', {
      method: 'POST',
      body: input,
    });
    return persistSession(data);
  },

  async loginWithEmail(input: {
    email: string;
    password: string;
  }): Promise<AuthSessionResponse> {
    const data = await apiRequest<AuthSessionResponse>('/api/v1/auth/email/login', {
      method: 'POST',
      body: input,
    });
    return persistSession(data);
  },

  async requestEmailOtp(email: string): Promise<OtpRequestResponse> {
    return apiRequest<OtpRequestResponse>('/api/v1/auth/email/request-otp', {
      method: 'POST',
      body: { email },
    });
  },

  async verifyEmailOtp(email: string, code: string): Promise<AuthSessionResponse> {
    const data = await apiRequest<AuthSessionResponse>('/api/v1/auth/email/verify-otp', {
      method: 'POST',
      body: { email, code },
    });
    return persistSession(data);
  },

  async signInWithApple(idToken: string): Promise<AuthSessionResponse> {
    const data = await apiRequest<AuthSessionResponse>('/api/v1/auth/apple', {
      method: 'POST', body: { idToken },
    });
    return persistSession(data);
  },

  async signInWithGoogle(idToken: string): Promise<AuthSessionResponse> {
    const data = await apiRequest<AuthSessionResponse>('/api/v1/auth/google', {
      method: 'POST',
      body: { idToken },
    });
    return persistSession(data);
  },

  async requestWhatsAppOtp(phone: string): Promise<OtpRequestResponse> {
    return apiRequest<OtpRequestResponse>('/api/v1/auth/whatsapp/request-otp', {
      method: 'POST',
      body: { phone },
    });
  },

  async verifyWhatsAppOtp(phone: string, code: string): Promise<AuthSessionResponse> {
    const data = await apiRequest<AuthSessionResponse>('/api/v1/auth/whatsapp/verify-otp', {
      method: 'POST',
      body: { phone, code },
    });
    return persistSession(data);
  },

  async requestPhoneOtp(phone: string): Promise<OtpRequestResponse> {
    return apiRequest<OtpRequestResponse>('/api/v1/auth/phone/request-otp', {
      method: 'POST',
      body: { phone },
    });
  },

  async verifyPhoneOtp(phone: string, code: string): Promise<AuthSessionResponse> {
    const data = await apiRequest<AuthSessionResponse>('/api/v1/auth/phone/verify-otp', {
      method: 'POST',
      body: { phone, code },
    });
    return persistSession(data);
  },

  async fetchCurrentUser(): Promise<UserProfile> {
    const data = await apiRequest<{ user: UserProfile }>('/api/v1/auth/me', {
      method: 'GET',
      authenticated: true,
    });
    return data.user;
  },

  async completeProfileOnboarding(
    input: CompletedProfileData
  ): Promise<UserProfile> {
    const data = await apiRequest<{ user: UserProfile }>(
      '/api/v1/profile/onboarding',
      {
        method: 'PATCH',
        authenticated: true,
        body: input,
      }
    );
    return data.user;
  },

  async requestMediaUploadSignature(input: {
    slotIndex: number;
    mediaType: 'image' | 'video';
    mimeType: string;
    sizeBytes: number;
  }): Promise<MediaUploadSignatureResponse> {
    return apiRequest<MediaUploadSignatureResponse>(
      '/api/v1/profile/media/upload-signature',
      {
        method: 'POST',
        authenticated: true,
        body: input,
      }
    );
  },

  async saveMediaAndPrompts(input: {
    media: MediaItemPayload[];
    prompts?: Partial<UserPromptsPayload>;
  }): Promise<UserProfile> {
    const data = await apiRequest<{ user: UserProfile }>(
      '/api/v1/profile/media-prompts',
      {
        method: 'PATCH',
        authenticated: true,
        body: input,
      }
    );
    return data.user;
  },

  async createVerificationChallenge(): Promise<VerificationChallengeResponse> {
    return apiRequest<VerificationChallengeResponse>(
      '/api/v1/profile/verification/challenge',
      {
        method: 'POST',
        authenticated: true,
      }
    );
  },

  async submitPhotoVerification(input: {
    challengeId: string;
    selfieImageBase64: string;
    clientGestureConfidence?: number;
  }): Promise<VerificationSubmitResponse> {
    return apiRequest<VerificationSubmitResponse>(
      '/api/v1/profile/verification/submit',
      {
        method: 'POST',
        authenticated: true,
        body: input,
        timeoutMs: 30_000,
      }
    );
  },

  async fetchProfilePreview(): Promise<ProfilePreviewResponse> {
    return apiRequest<ProfilePreviewResponse>('/api/v1/profile/preview', {
      method: 'GET',
      authenticated: true,
    });
  },

  async completePermissionsAndOnboarding(input: {
    permissions: UserPermissions;
    coordinates?: { latitude: number; longitude: number };
    pushToken?: string;
  }): Promise<PermissionsCompleteResponse> {
    return apiRequest<PermissionsCompleteResponse>(
      '/api/v1/profile/permissions-complete',
      {
        method: 'PATCH',
        authenticated: true,
        body: input,
      }
    );
  },

  async logout(): Promise<void> {
    const tokens = await authStorage.getTokens();
    try {
      if (tokens?.accessToken) {
        await apiRequest<{ loggedOut: boolean }>('/api/v1/auth/logout', {
          method: 'POST',
          authenticated: true,
          body: tokens.refreshToken ? { refreshToken: tokens.refreshToken } : {},
        });
      }
    } finally {
      await authStorage.clearTokens();
    }
  },

  async requestReauthOtp(
    action: 'EXPORT_DATA' | 'DELETE_ACCOUNT'
  ): Promise<{ sent: boolean; channel: 'email' | 'phone'; expiresInSeconds: number; devOtp?: string }> {
    return apiRequest<{
      sent: boolean;
      channel: 'email' | 'phone';
      expiresInSeconds: number;
      devOtp?: string;
    }>('/api/v1/auth/reauthenticate/request-otp', {
      method: 'POST',
      authenticated: true,
      body: { action },
    });
  },

  async reauthenticate(
    action: 'EXPORT_DATA' | 'DELETE_ACCOUNT',
    credentials: { password?: string; otpCode?: string; googleIdToken?: string }
  ): Promise<{ reauthToken: string; expiresInSeconds: number; action: string }> {
    return apiRequest<{
      reauthToken: string;
      expiresInSeconds: number;
      action: string;
    }>('/api/v1/auth/reauthenticate', {
      method: 'POST',
      authenticated: true,
      body: {
        action,
        ...(credentials.password ? { password: credentials.password } : {}),
        ...(credentials.otpCode ? { otpCode: credentials.otpCode } : {}),
        ...(credentials.googleIdToken
          ? { googleIdToken: credentials.googleIdToken }
          : {}),
      },
    });
  },

  async getSessions(): Promise<DeviceSession[]> {
    const data = await apiRequest<SessionsResponse>('/api/v1/auth/sessions', {
      method: 'GET',
      authenticated: true,
    });
    return data.sessions;
  },

  async revokeSession(sessionId: string): Promise<void> {
    await apiRequest<void>(`/api/v1/auth/sessions/${sessionId}`, {
      method: 'DELETE',
      authenticated: true,
    });
  },

  async revokeOtherSessions(): Promise<{ revokedCount: number }> {
    return apiRequest<{ revokedCount: number }>('/api/v1/auth/sessions', {
      method: 'DELETE',
      authenticated: true,
    });
  },

  async requestPasswordReset(email: string): Promise<{
    sent: boolean;
    message: string;
    expiresInSeconds: number;
  }> {
    return apiRequest<{
      sent: boolean;
      message: string;
      expiresInSeconds: number;
    }>('/api/v1/auth/password/forgot', {
      method: 'POST',
      body: { email },
    });
  },

  async validatePasswordResetToken(token: string): Promise<{ valid: true }> {
    return apiRequest<{ valid: true }>('/api/v1/auth/password/reset/validate', {
      method: 'POST',
      body: { token },
    });
  },

  async resetPassword(
    token: string,
    newPassword: string,
    confirmPassword?: string
  ): Promise<{ reset: true; requiresSignIn: true }> {
    return apiRequest<{ reset: true; requiresSignIn: true }>('/api/v1/auth/password/reset', {
      method: 'POST',
      body: {
        token,
        password: newPassword,
        ...(confirmPassword !== undefined ? { confirmPassword } : {}),
      },
    });
  },

  async submitSupportTicket(input: {
    category: 'AGE_RESTRICTION' | 'ACCOUNT_ACCESS' | 'SAFETY' | 'OTHER';
    contactEmail: string;
    message: string;
  }): Promise<{ id: string; category: string; status: string; createdAt: string }> {
    const data = await apiRequest<{
      ticket: { id: string; category: string; status: string; createdAt: string };
    }>('/api/v1/support/tickets', {
      method: 'POST',
      authenticated: true,
      body: input,
    });
    return data.ticket;
  },

  async fetchVerificationStatus(): Promise<VerificationStatusResponse> {
    return apiRequest<VerificationStatusResponse>(
      '/api/v1/profile/verification/status',
      {
        method: 'GET',
        authenticated: true,
      }
    );
  },

  async createAgeVerificationSession(input: {
    docType?: 'DRIVING_LICENCE' | 'PASSPORT' | 'GOVT_ID';
    method?: 'AGE_ESTIMATION' | 'GOVT_ID';
    imageBase64?: string;
    consentAccepted: true;
    callbackUrl?: string;
  }): Promise<KycSessionResponse> {
    return apiRequest<KycSessionResponse>('/api/v1/profile/kyc/session', {
      method: 'POST',
      authenticated: true,
      body: input,
    });
  },

  async createAppealEvidenceSignature(input: {
    mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
    sizeBytes: number;
  }): Promise<MediaUploadSignatureResponse> {
    return apiRequest<MediaUploadSignatureResponse>(
      '/api/v1/profile/verification/appeal/evidence-signature',
      {
        method: 'POST',
        authenticated: true,
        body: input,
      }
    );
  },

  async submitVerificationAppeal(input: {
    reason: string;
    evidenceUrls?: string[];
    verificationType?: 'LIVE_SELFIE' | 'AGE_ASSURANCE';
  }): Promise<AppealSubmitResponse> {
    return apiRequest<AppealSubmitResponse>(
      '/api/v1/profile/verification/appeal',
      {
        method: 'POST',
        authenticated: true,
        body: input,
      }
    );
  },

  async completeVerifiedOnboarding(): Promise<{
    isOnboardingComplete: true;
    onboardingStep: 'ONBOARDING_COMPLETED';
    isPhotoVerified: true;
    isAgeVerified: true;
  }> {
    return apiRequest('/api/v1/profile/verification/complete', {
      method: 'POST',
      authenticated: true,
    });
  },

  async updateIntentions(
    intentions: R1IntentionOption[]
  ): Promise<{ user: UserProfile }> {
    return apiRequest<{ user: UserProfile }>('/api/v1/profile/intentions', {
      method: 'PATCH',
      authenticated: true,
      body: { intentions },
    });
  },

  async updateRelationshipPreferences(input: {
    relationshipStructure?: RelationshipStructureOption | null;
    reciprocalPreferences?: RelationshipStructureOption[];
  }): Promise<{ user: UserProfile }> {
    return apiRequest<{ user: UserProfile }>(
      '/api/v1/profile/relationship-preferences',
      {
        method: 'PATCH',
        authenticated: true,
        body: input,
      }
    );
  },
};
