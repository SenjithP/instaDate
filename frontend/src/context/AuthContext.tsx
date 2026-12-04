import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  authApi,
  type OtpRequestResponse,
  type UserProfile,
} from '../services/authApi';
import { signOutFirebaseAndGoogle } from '../config/firebase';
import { authStorage } from '../services/authStorage';

interface AuthContextValue {
  user: UserProfile | null;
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
  refreshProfile: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let active = true;

    async function bootstrap() {
      try {
        const tokens = await authStorage.getTokens();
        if (!tokens) return;
        const profile = await authApi.fetchCurrentUser();
        if (active) setUser(profile);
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
    setUser(res.user);
  };

  const loginWithEmail: AuthContextValue['loginWithEmail'] = async (input) => {
    const res = await authApi.loginWithEmail(input);
    setUser(res.user);
  };

  const requestEmailOtp: AuthContextValue['requestEmailOtp'] = async (email) => {
    return authApi.requestEmailOtp(email);
  };

  const verifyEmailOtp: AuthContextValue['verifyEmailOtp'] = async (email, code) => {
    const res = await authApi.verifyEmailOtp(email, code);
    setUser(res.user);
  };

  const signInWithGoogle: AuthContextValue['signInWithGoogle'] = async (idToken) => {
    const res = await authApi.signInWithGoogle(idToken);
    setUser(res.user);
  };

  const requestWhatsAppOtp: AuthContextValue['requestWhatsAppOtp'] = async (phone) => {
    return authApi.requestWhatsAppOtp(phone);
  };

  const verifyWhatsAppOtp: AuthContextValue['verifyWhatsAppOtp'] = async (phone, code) => {
    const res = await authApi.verifyWhatsAppOtp(phone, code);
    setUser(res.user);
  };

  const refreshProfile = async () => {
    const profile = await authApi.fetchCurrentUser();
    setUser(profile);
  };

  const logout = async () => {
    await authApi.logout();
    await signOutFirebaseAndGoogle();
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isAuthenticated: Boolean(user),
        registerWithEmail,
        loginWithEmail,
        requestEmailOtp,
        verifyEmailOtp,
        signInWithGoogle,
        requestWhatsAppOtp,
        verifyWhatsAppOtp,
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
