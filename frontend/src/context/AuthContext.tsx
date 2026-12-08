import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { signOutFirebaseAndGoogle } from '../config/firebase';
import type {
  MediaItemPayload,
  UserPromptsPayload,
} from '../schemas/mediaPromptsSchema';
import type { CompletedProfileData } from '../schemas/profileSetupSchema';
import {
  authApi,
  type OnboardingStep,
  type OtpRequestResponse,
  type PermissionsCompleteResponse,
  type UserPermissions,
  type UserProfile,
} from '../services/authApi';
import { authStorage } from '../services/authStorage';

interface AuthContextValue {
  user: UserProfile | null;
  profileData: CompletedProfileData | null;
  isProfileComplete: boolean;
  isPhotoVerified: boolean;
  isOnboardingComplete: boolean;
  onboardingStep: OnboardingStep;
  isLoading: boolean;
  isAuthenticated: boolean;
  registerWithEmail: (input: {
    email: string;
    password: string;
    displayName?: string;
  }) => Promise<void>;
  loginWithEmail: (input: { email: string; password: string }) => Promise<void>;
  requestEmailOtp: (email: string) => Promise<OtpRequestResponse>;
  verifyEmailOtp: (email: string, code: string) => Promise<void>;
  signInWithGoogle: (idToken: string) => Promise<void>;
  requestWhatsAppOtp: (phone: string) => Promise<OtpRequestResponse>;
  verifyWhatsAppOtp: (phone: string, code: string) => Promise<void>;
  completeProfileSetup: (data: CompletedProfileData) => Promise<void>;
  completeMediaPrompts: (payload: {
    media: MediaItemPayload[];
    prompts: UserPromptsPayload;
  }) => Promise<void>;
  completePermissionsOnboarding: (input: {
    permissions: UserPermissions;
    coordinates?: { latitude: number; longitude: number };
    pushToken?: string;
  }) => Promise<PermissionsCompleteResponse>;
  refreshProfile: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [profileData, setProfileData] = useState<CompletedProfileData | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const hydrateUserAndProfile = useCallback(async (nextUser: UserProfile) => {
    const storedProfile = await authStorage.getProfile(nextUser.id);
    setUser(nextUser);
    setProfileData(storedProfile);
  }, []);

  useEffect(() => {
    let active = true;

    async function bootstrap() {
      try {
        const tokens = await authStorage.getTokens();
        if (!tokens) return;
        const profile = await authApi.fetchCurrentUser();
        const storedProfile = await authStorage.getProfile(profile.id);
        if (active) {
          setUser(profile);
          setProfileData(storedProfile);
        }
      } catch {
        await authStorage.clearTokens();
      } finally {
        if (active) setIsLoading(false);
      }
    }

    void bootstrap();
    return () => {
      active = false;
    };
  }, []);

  const registerWithEmail: AuthContextValue['registerWithEmail'] = async (input) => {
    const res = await authApi.registerWithEmail(input);
    await hydrateUserAndProfile(res.user);
  };

  const loginWithEmail: AuthContextValue['loginWithEmail'] = async (input) => {
    const res = await authApi.loginWithEmail(input);
    await hydrateUserAndProfile(res.user);
  };

  const requestEmailOtp: AuthContextValue['requestEmailOtp'] = async (email) => {
    return authApi.requestEmailOtp(email);
  };

  const verifyEmailOtp: AuthContextValue['verifyEmailOtp'] = async (email, code) => {
    const res = await authApi.verifyEmailOtp(email, code);
    await hydrateUserAndProfile(res.user);
  };

  const signInWithGoogle: AuthContextValue['signInWithGoogle'] = async (idToken) => {
    const res = await authApi.signInWithGoogle(idToken);
    await hydrateUserAndProfile(res.user);
  };

  const requestWhatsAppOtp: AuthContextValue['requestWhatsAppOtp'] = async (phone) => {
    return authApi.requestWhatsAppOtp(phone);
  };

  const verifyWhatsAppOtp: AuthContextValue['verifyWhatsAppOtp'] = async (phone, code) => {
    const res = await authApi.verifyWhatsAppOtp(phone, code);
    await hydrateUserAndProfile(res.user);
  };

  const completeProfileSetup: AuthContextValue['completeProfileSetup'] = async (data) => {
    if (!user) {
      throw new Error('You must be signed in to complete your profile.');
    }
    const updatedUser = await authApi.completeProfileOnboarding(data);
    await authStorage.saveProfile(user.id, data);
    setProfileData(data);
    setUser(updatedUser);
  };

  const completeMediaPrompts: AuthContextValue['completeMediaPrompts'] = async (
    payload
  ) => {
    if (!user) {
      throw new Error('You must be signed in to complete your profile.');
    }
    const updatedUser = await authApi.saveMediaAndPrompts(payload);
    setUser(updatedUser);
  };

  const completePermissionsOnboarding: AuthContextValue['completePermissionsOnboarding'] =
    async (input) => {
      if (!user) {
        throw new Error('You must be signed in to complete onboarding.');
      }
      const res = await authApi.completePermissionsAndOnboarding(input);
      setUser((prev) =>
        prev
          ? {
              ...prev,
              isOnboardingComplete: res.isOnboardingComplete,
              onboardingStep: res.onboardingStep,
              permissions: res.permissions,
            }
          : prev
      );
      return res;
    };

  const refreshProfile = async () => {
    const profile = await authApi.fetchCurrentUser();
    await hydrateUserAndProfile(profile);
  };

  const logout = async () => {
    await authApi.logout();
    await signOutFirebaseAndGoogle();
    setUser(null);
    setProfileData(null);
  };

  const onboardingStep: OnboardingStep =
    user?.onboardingStep ??
    (user?.isProfileComplete || profileData
      ? 'PROFILE_BASIC_COMPLETED'
      : 'NONE');

  return (
    <AuthContext.Provider
      value={{
        user,
        profileData,
        isProfileComplete: Boolean(user?.isProfileComplete || profileData),
        isPhotoVerified: Boolean(
          user?.isPhotoVerified ||
            user?.onboardingStep === 'VERIFIED_COMPLETED' ||
            user?.onboardingStep === 'ONBOARDING_COMPLETED'
        ),
        isOnboardingComplete: Boolean(
          user?.isOnboardingComplete ||
            user?.onboardingStep === 'ONBOARDING_COMPLETED'
        ),
        onboardingStep,
        isLoading,
        isAuthenticated: Boolean(user),
        registerWithEmail,
        loginWithEmail,
        requestEmailOtp,
        verifyEmailOtp,
        signInWithGoogle,
        requestWhatsAppOtp,
        verifyWhatsAppOtp,
        completeProfileSetup,
        completeMediaPrompts,
        completePermissionsOnboarding,
        refreshProfile,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
