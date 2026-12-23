import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { signOutFirebaseAndGoogle } from '../config/firebase';
import {
  ApiError,
  onTerminalSessionExpiry,
  resetSessionExpiryGuard,
} from '../services/apiClient';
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
import { disconnectSocket } from '../services/socketClient';
import { draftStorage, type DraftData } from '../services/draftStorage';
import { datingApi } from '../services/datingApi';
import {
  clearUserLocalCache,
  recordUserLegacyContextIds,
  retryPendingUserCleanups,
  type LegacyUserContextIds,
} from '../utils/localCache';

async function syncLegacyContextIds(
  targetUserId: string
): Promise<LegacyUserContextIds> {
  const legacyContextIds: LegacyUserContextIds = {};
  try {
    const [matchesRes, historyRes, reportsRes] = await Promise.race([
      Promise.allSettled([
        datingApi.getMatches(),
        datingApi.getDateHistory(),
        datingApi.getMySafetyReports(),
      ]),
      new Promise<never>((_res, rej) =>
        setTimeout(() => rej(new Error('timeout')), 1500)
      ),
    ]);
    const matchIds = new Set<string>();
    const peerIds = new Set<string>();
    const dateIds = new Set<string>();
    const reportIds = new Set<string>();

    if (matchesRes.status === 'fulfilled') {
      for (const m of matchesRes.value.activeMatches ?? []) {
        if (m.id) matchIds.add(m.id);
        if (m.peer?.id) peerIds.add(m.peer.id);
      }
      for (const d of matchesRes.value.confirmedDates ?? []) {
        if (d.id) matchIds.add(d.id);
        if (d.peer?.id) peerIds.add(d.peer.id);
      }
    }
    if (historyRes.status === 'fulfilled') {
      for (const h of historyRes.value ?? []) {
        if (h.dateId) dateIds.add(h.dateId);
        if (h.planId) dateIds.add(h.planId);
        if (h.matchId) matchIds.add(h.matchId);
        if (h.peerUserId) peerIds.add(h.peerUserId);
      }
    }
    if (reportsRes.status === 'fulfilled') {
      for (const r of reportsRes.value ?? []) {
        if (r.id) reportIds.add(r.id);
        if (r.reportedUserId) peerIds.add(r.reportedUserId);
        if (r.matchId) matchIds.add(r.matchId);
        if (r.datePlanId) dateIds.add(r.datePlanId);
      }
    }
    legacyContextIds.matchIds = Array.from(matchIds);
    legacyContextIds.peerIds = Array.from(peerIds);
    legacyContextIds.dateIds = Array.from(dateIds);
    legacyContextIds.reportIds = Array.from(reportIds);
    await recordUserLegacyContextIds(targetUserId, legacyContextIds);
  } catch {
    // Best-effort context collection; offline logout continues immediately.
  }
  return legacyContextIds;
}

type DraftValue = Record<string, unknown> | unknown;

interface AuthContextValue {
  user: UserProfile | null;
  profileData: CompletedProfileData | null;
  isProfileComplete: boolean;
  isPhotoVerified: boolean;
  isOnboardingComplete: boolean;
  onboardingStep: OnboardingStep;
  isLoading: boolean;
  isAuthenticated: boolean;
  authStatus: 'checking' | 'authenticated' | 'unauthenticated' | 'unavailable';
  registerWithEmail: (input: {
    email: string;
    password: string;
    displayName?: string;
  }) => Promise<void>;
  loginWithEmail: (input: { email: string; password: string }) => Promise<void>;
  requestEmailOtp: (email: string) => Promise<OtpRequestResponse>;
  verifyEmailOtp: (email: string, code: string) => Promise<void>;
  requestPasswordReset: (email: string) => Promise<{
    sent: boolean;
    message: string;
    expiresInSeconds: number;
  }>;
  resetPassword: (
    token: string,
    newPassword: string,
    confirmPassword?: string
  ) => Promise<{ reset: true; requiresSignIn: true }>;
  signInWithGoogle: (idToken: string) => Promise<void>;
  signInWithApple: (idToken: string) => Promise<void>;
  requestWhatsAppOtp: (phone: string) => Promise<OtpRequestResponse>;
  verifyWhatsAppOtp: (phone: string, code: string) => Promise<void>;
  requestPhoneOtp: (phone: string) => Promise<OtpRequestResponse>;
  verifyPhoneOtp: (phone: string, code: string) => Promise<void>;
  completeProfileSetup: (data: CompletedProfileData) => Promise<UserProfile>;
  acceptCommunityRules: () => Promise<void>;
  completeMediaPrompts: (payload: {
    media: MediaItemPayload[];
    prompts?: Partial<UserPromptsPayload>;
  }) => Promise<void>;
  completePermissionsOnboarding: (input: {
    permissions: UserPermissions;
    coordinates?: { latitude: number; longitude: number };
    pushToken?: string;
  }) => Promise<PermissionsCompleteResponse>;
  refreshProfile: () => Promise<void>;
  retryBootstrap: () => void;
  logout: () => Promise<void>;
  // Draft management
  saveDraft: (draftType: string, data: DraftValue) => Promise<void>;
  getDraft: <T>(draftType: string) => Promise<T | null>;
  getAllDrafts: () => Promise<DraftData>;
  clearDrafts: () => Promise<void>;
  clearDraft: (draftType: string) => Promise<void>;
  hasDrafts: () => Promise<boolean>;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const BOOTSTRAP_RETRY_DELAYS_MS = [2000, 4000, 8000, 16000] as const;

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [profileData, setProfileData] = useState<CompletedProfileData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [authStatus, setAuthStatus] = useState<
    'checking' | 'authenticated' | 'unauthenticated' | 'unavailable'
  >('checking');
  const [bootstrapRetryTick, setBootstrapRetryTick] = useState(0);
  const authEpochRef = useRef(0);
  const bootstrapInFlightRef = useRef(false);
  const bootstrapAutoRetryCountRef = useRef(0);

  const retryBootstrap = useCallback(() => {
    if (bootstrapInFlightRef.current) return;
    bootstrapAutoRetryCountRef.current = 0;
    setBootstrapRetryTick((t) => t + 1);
  }, []);

  const hydrateUserAndProfile = useCallback(async (nextUser: UserProfile) => {
    const storedProfile = await authStorage.getProfile(nextUser.id);
    setUser(nextUser);
    setProfileData(storedProfile);
    setAuthStatus('authenticated');
  }, []);

  // Draft management methods
  const saveDraft = useCallback(
    async (draftType: string, data: unknown) => {
      if (!user) return;
      await draftStorage.saveDraft(user.id, draftType, data);
    },
    [user]
  );

  const getDraft = useCallback(
    async <T,>(draftType: string): Promise<T | null> => {
      if (!user) return null;
      return draftStorage.getDraft<T>(user.id, draftType);
    },
    [user]
  );

  const getAllDrafts = useCallback(async (): Promise<DraftData> => {
    if (!user) return {};
    return draftStorage.getAllDrafts(user.id);
  }, [user]);

  const clearDrafts = useCallback(async () => {
    if (!user) return;
    await draftStorage.clearDrafts(user.id);
  }, [user]);

  const clearDraft = useCallback(
    async (draftType: string) => {
      if (!user) return;
      await draftStorage.clearDraft(user.id, draftType);
    },
    [user]
  );

  const hasDrafts = useCallback(async (): Promise<boolean> => {
    if (!user) return false;
    return draftStorage.hasDrafts(user.id);
  }, [user]);

  // Authoritative terminal session expiry listener (P2-FINAL-01):
  // Clears in-memory user/profile while keeping eligible drafts & pendingRecovery intact.
  useEffect(() => {
    return onTerminalSessionExpiry(() => {
      authEpochRef.current += 1;
      disconnectSocket();
      setUser(null);
      setProfileData(null);
      setAuthStatus('unauthenticated');
    });
  }, []);

  useEffect(() => {
    let active = true;
    const isInitial = bootstrapRetryTick === 0;

    async function bootstrap() {
      if (bootstrapInFlightRef.current) return;
      bootstrapInFlightRef.current = true;
      const epoch = authEpochRef.current;

      try {
        await retryPendingUserCleanups().catch(() => undefined);
        const tokens = await authStorage.getTokens();
        if (!tokens) {
          if (active && authEpochRef.current === epoch) {
            setAuthStatus('unauthenticated');
          }
          return;
        }
        const profile = await authApi.fetchCurrentUser();
        const storedProfile = await authStorage.getProfile(profile.id);
        if (active && authEpochRef.current === epoch) {
          setUser(profile);
          setProfileData(storedProfile);
          setAuthStatus('authenticated');
          void syncLegacyContextIds(profile.id);
        }
      } catch (err) {
        // P2-FINAL-02 & RC-01: ONLY clear tokens on terminal auth errors (401/403/SESSION_EXPIRED).
        // Preserve stored credentials & drafts on offline, timeout, or 5xx transient failures
        // and mark authStatus = 'unavailable' so connectivity restoration revalidates automatically!
        const isTerminal =
          err instanceof ApiError &&
          (err.status === 401 ||
            err.status === 403 ||
            err.code === 'SESSION_EXPIRED' ||
            err.code === 'INVALID_TOKEN' ||
            err.code === 'SESSION_REVOKED');
        if (active && authEpochRef.current === epoch) {
          if (isTerminal) {
            disconnectSocket();
            await authStorage.clearTokens();
            setUser(null);
            setProfileData(null);
            setAuthStatus('unauthenticated');
          } else {
            setAuthStatus('unavailable');
          }
        }
      } finally {
        bootstrapInFlightRef.current = false;
        if (active && isInitial) {
          setIsLoading(false);
        }
      }
    }

    void bootstrap();
    return () => {
      active = false;
    };
  }, [bootstrapRetryTick]);

  // RC-01 & A-04: Automatically revalidate stored credentials when connectivity returns
  // (web `online` event), app returns to foreground (native AppState), OR via bounded
  // server-only backoff retries when the device stays online after a transient HTTP 503.
  useEffect(() => {
    if (authStatus !== 'unavailable') {
      bootstrapAutoRetryCountRef.current = 0;
      return;
    }

    const triggerRetry = () => {
      if (bootstrapInFlightRef.current) return;
      setBootstrapRetryTick((t) => t + 1);
    };

    let cleanupWeb: (() => void) | undefined;
    if (typeof window !== 'undefined' && window.addEventListener) {
      window.addEventListener('online', triggerRetry);
      cleanupWeb = () => window.removeEventListener('online', triggerRetry);
    }

    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        triggerRetry();
      }
    });

    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    const attemptIdx = bootstrapAutoRetryCountRef.current;
    if (attemptIdx < BOOTSTRAP_RETRY_DELAYS_MS.length) {
      const delayMs = BOOTSTRAP_RETRY_DELAYS_MS[attemptIdx];
      retryTimer = setTimeout(() => {
        if (bootstrapInFlightRef.current) return;
        bootstrapAutoRetryCountRef.current += 1;
        setBootstrapRetryTick((t) => t + 1);
      }, delayMs);
    }

    return () => {
      cleanupWeb?.();
      appStateSub.remove();
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [authStatus, bootstrapRetryTick]);

  const registerWithEmail: AuthContextValue['registerWithEmail'] = async (input) => {
    const res = await authApi.registerWithEmail(input);
    authEpochRef.current += 1;
    resetSessionExpiryGuard();
    await hydrateUserAndProfile(res.user);
  };

  const loginWithEmail: AuthContextValue['loginWithEmail'] = async (input) => {
    const res = await authApi.loginWithEmail(input);
    authEpochRef.current += 1;
    resetSessionExpiryGuard();
    await hydrateUserAndProfile(res.user);
  };

  const requestEmailOtp: AuthContextValue['requestEmailOtp'] = async (email) => {
    return authApi.requestEmailOtp(email);
  };

  const verifyEmailOtp: AuthContextValue['verifyEmailOtp'] = async (email, code) => {
    const res = await authApi.verifyEmailOtp(email, code);
    authEpochRef.current += 1;
    resetSessionExpiryGuard();
    await hydrateUserAndProfile(res.user);
  };

  const signInWithApple: AuthContextValue['signInWithApple'] = async (idToken) => {
    const res = await authApi.signInWithApple(idToken);
    authEpochRef.current += 1;
    resetSessionExpiryGuard();
    await hydrateUserAndProfile(res.user);
  };

  const signInWithGoogle: AuthContextValue['signInWithGoogle'] = async (idToken) => {
    const res = await authApi.signInWithGoogle(idToken);
    authEpochRef.current += 1;
    resetSessionExpiryGuard();
    await hydrateUserAndProfile(res.user);
  };

  const requestWhatsAppOtp: AuthContextValue['requestWhatsAppOtp'] = async (phone) => {
    return authApi.requestWhatsAppOtp(phone);
  };

  const verifyWhatsAppOtp: AuthContextValue['verifyWhatsAppOtp'] = async (phone, code) => {
    const res = await authApi.verifyWhatsAppOtp(phone, code);
    authEpochRef.current += 1;
    resetSessionExpiryGuard();
    await hydrateUserAndProfile(res.user);
  };

  const requestPhoneOtp: AuthContextValue['requestPhoneOtp'] = async (phone) => {
    return authApi.requestPhoneOtp(phone);
  };

  const verifyPhoneOtp: AuthContextValue['verifyPhoneOtp'] = async (phone, code) => {
    const res = await authApi.verifyPhoneOtp(phone, code);
    authEpochRef.current += 1;
    resetSessionExpiryGuard();
    await hydrateUserAndProfile(res.user);
  };

  const completeProfileSetup: AuthContextValue['completeProfileSetup'] = async (data) => {
    if (!user) {
      throw new Error('You must be signed in to complete your profile.');
    }
    try {
      const updatedUser = await authApi.completeProfileOnboarding(data);
      await authStorage.saveProfile(user.id, data);
      setProfileData(data);
      setUser(updatedUser);
      await clearDraft('profileSetup');
      return updatedUser;
    } catch (err) {
      if (err instanceof ApiError && err.status === 403 && err.code === 'UNDERAGE_BLOCKED') {
        const blockedUser = await authApi.fetchCurrentUser();
        setUser(blockedUser);
        await clearDraft('profileSetup');
        return blockedUser;
      }
      throw err;
    }
  };

  const acceptCommunityRules: AuthContextValue['acceptCommunityRules'] = async () => {
    if (!user) {
      throw new Error('You must be signed in to accept community rules.');
    }
    const res = await datingApi.acceptCommunityRules(true);
    if (!res.accepted || !res.communityRulesAcceptedAt) {
      throw new Error('Community rules acceptance was not acknowledged by the server.');
    }
    setUser((prev) =>
      prev
        ? { ...prev, communityRulesAcceptedAt: res.communityRulesAcceptedAt }
        : prev
    );
    await refreshProfile();
  };

  const completeMediaPrompts: AuthContextValue['completeMediaPrompts'] = async (
    payload
  ) => {
    if (!user) {
      throw new Error('You must be signed in to complete your profile.');
    }
    const updatedUser = await authApi.saveMediaAndPrompts(payload);
    setUser(updatedUser);
    // Clear media prompts drafts on completion
    await clearDraft('aboutMe');
    await clearDraft('dateVibes');
    await clearDraft('letsChat');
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
      // Clear all drafts on complete onboarding
      await clearDrafts();
      return res;
    };

  const refreshProfile = async () => {
    const profile = await authApi.fetchCurrentUser();
    await hydrateUserAndProfile(profile);
  };

  const logout = async () => {
    const outgoingUserId = user?.id;
    authEpochRef.current += 1;
    bootstrapAutoRetryCountRef.current = 0;
    resetSessionExpiryGuard();
    disconnectSocket();

    const legacyContextIds = outgoingUserId
      ? await syncLegacyContextIds(outgoingUserId)
      : {};

    try {
      await authApi.logout();
    } catch {
      // Offline logout must still discard local credentials and exit protected routes.
      await authStorage.clearTokens().catch(() => undefined);
    } finally {
      setUser(null);
      setProfileData(null);
      setAuthStatus('unauthenticated');
      await Promise.allSettled([
        authStorage.clearPendingOtpChallenge(),
        authStorage.clearPhoneAuthDraft(),
        draftStorage.clearRecoveryContext(),
        clearUserLocalCache(outgoingUserId, legacyContextIds),
        retryPendingUserCleanups(),
        signOutFirebaseAndGoogle(),
      ]);
    }
  };

  const requestPasswordReset: AuthContextValue['requestPasswordReset'] = async (
    email
  ) => {
    return authApi.requestPasswordReset(email);
  };

  const resetPassword: AuthContextValue['resetPassword'] = async (
    token,
    newPassword,
    confirmPassword
  ) => {
    // Password reset never auto-authenticates; user must sign in again with the new password
    return authApi.resetPassword(token, newPassword, confirmPassword);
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
        isPhotoVerified: Boolean(user?.isPhotoVerified),
        isOnboardingComplete: Boolean(
          user?.isOnboardingComplete ||
            user?.onboardingStep === 'ONBOARDING_COMPLETED'
        ),
        onboardingStep,
        isLoading,
        isAuthenticated: Boolean(user),
        authStatus,
        registerWithEmail,
        loginWithEmail,
        requestEmailOtp,
        verifyEmailOtp,
        requestPasswordReset,
        resetPassword,
        signInWithGoogle,
        signInWithApple,
        requestWhatsAppOtp,
        verifyWhatsAppOtp,
        requestPhoneOtp,
        verifyPhoneOtp,
        completeProfileSetup,
        acceptCommunityRules,
        completeMediaPrompts,
        completePermissionsOnboarding,
        refreshProfile,
        retryBootstrap,
        logout,
        // Draft management
        saveDraft,
        getDraft,
        getAllDrafts,
        clearDrafts,
        clearDraft,
        hasDrafts,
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
