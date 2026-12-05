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

export type AuthProviderType = 'email' | 'google' | 'whatsapp';
export type OnboardingStep =
  | 'NONE'
  | 'PROFILE_BASIC_COMPLETED'
  | 'MEDIA_PROMPTS_COMPLETED';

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
  showGenderOnProfile?: boolean;
  interestedIn?: InterestedInOption;
  isProfileComplete?: boolean;
  onboardingStep?: OnboardingStep;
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

export interface OtpRequestResponse {
  sent: boolean;
  expiresInSeconds: number;
  mockMode?: boolean;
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
    prompts: UserPromptsPayload;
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
};
