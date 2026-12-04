import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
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
  const googleIdToken = response.data?.idToken;
  if (!googleIdToken) {
    throw new Error('No Google ID token returned from account picker');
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
