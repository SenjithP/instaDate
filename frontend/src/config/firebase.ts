import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  OAuthProvider,
  signInWithCredential,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import { NativeModules, Platform } from 'react-native';

const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY?.trim() || '',
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN?.trim() || '',
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID?.trim() || '',
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID?.trim() || '',
};

const googleWebClientId =
  process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim() || '';

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
    firebaseConfig.authDomain &&
    firebaseConfig.projectId &&
    firebaseConfig.appId
);

export const canUseFirebaseWebPopup =
  Platform.OS === 'web' && isFirebaseConfigured;

export const isNativeGooglePickerAvailable = Boolean(
  Platform.OS !== 'web' &&
    NativeModules.RNGoogleSignin &&
    isFirebaseConfigured &&
    googleWebClientId
);

function getFirebaseAuthInstance() {
  if (!isFirebaseConfigured) {
    throw new Error('Firebase is not configured in frontend/.env');
  }
  const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  return getAuth(app);
}

export async function signInWithNativeAppleFirebase() {
  const auth = getFirebaseAuthInstance();
  const Apple = await import('expo-apple-authentication');
  const Crypto = await import('expo-crypto');
  const rawNonce = Crypto.randomUUID();
  const result = await Apple.signInAsync({
    requestedScopes: [Apple.AppleAuthenticationScope.EMAIL],
    nonce: await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce),
  });
  if (!result.identityToken) throw new Error('Apple sign-in incomplete');
  const credential = new OAuthProvider('apple.com').credential({
    idToken: result.identityToken, rawNonce,
  });
  const session = await signInWithCredential(auth, credential);
  return session.user.getIdToken();
}

export async function signInWithFirebaseGooglePopup(): Promise<string> {
  const auth = getFirebaseAuthInstance();
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const result = await signInWithPopup(auth, provider);
  return result.user.getIdToken();
}

export async function signInWithNativeGoogleFirebase(): Promise<string> {
  if (!isNativeGooglePickerAvailable) {
    throw new Error(
      'Native Google account picker requires a Development/APK build (not Expo Go).'
    );
  }

  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { GoogleSignin } = require('@react-native-google-signin/google-signin') as typeof import('@react-native-google-signin/google-signin');

  GoogleSignin.configure({
    webClientId: googleWebClientId,
  });

  if (Platform.OS === 'android') {
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
  }

  // Clear any cached Google account so Android always shows the account picker.
  try {
    await GoogleSignin.signOut();
  } catch {
    // Ignore if no previous Google session exists
  }

  const response = await GoogleSignin.signIn();
  if ((response as { type?: string }).type === 'cancelled') {
    throw new Error('GOOGLE_SIGN_IN_CANCELLED');
  }
  const googleIdToken = response.data?.idToken;
  if (!googleIdToken) {
    throw new Error('GOOGLE_SIGN_IN_CANCELLED');
  }

  const auth = getFirebaseAuthInstance();
  const credential = GoogleAuthProvider.credential(googleIdToken);
  const userCred = await signInWithCredential(auth, credential);
  return userCred.user.getIdToken();
}

export async function signOutFirebaseAndGoogle(): Promise<void> {
  if (isFirebaseConfigured) {
    try {
      const auth = getFirebaseAuthInstance();
      await signOut(auth);
    } catch {
      // Ignore Firebase sign-out errors during logout
    }
  }

  if (isNativeGooglePickerAvailable) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { GoogleSignin } = require('@react-native-google-signin/google-signin') as typeof import('@react-native-google-signin/google-signin');
      GoogleSignin.configure({ webClientId: googleWebClientId });
      await GoogleSignin.signOut();
    } catch {
      // Ignore native Google sign-out errors during logout
    }
  }
}
