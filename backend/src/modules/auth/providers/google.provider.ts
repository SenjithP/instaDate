import { cert, getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { env } from '../../../config/env.js';
import { ServiceUnavailableError, UnauthorizedError } from '../../../utils/errors.js';

export interface VerifiedGoogleProfile {
  googleId: string;
  email: string;
  emailVerified: boolean;
  displayName?: string;
  avatarUrl?: string;
}

function getFirebaseAuth() {
  if (!env.hasFirebaseAdmin) {
    return null;
  }

  const app =
    getApps().length > 0
      ? getApp()
      : initializeApp({
          credential: cert({
            projectId: env.FIREBASE_PROJECT_ID!,
            clientEmail: env.FIREBASE_CLIENT_EMAIL!,
            privateKey: env.FIREBASE_PRIVATE_KEY!,
          }),
        });

  return getAuth(app);
}

export async function verifyAppleIdToken(idToken: string) {
  const auth = getFirebaseAuth();
  if (!auth) throw new ServiceUnavailableError('Apple sign-in unavailable', 'FIREBASE_NOT_CONFIGURED');
  const decoded = await auth.verifyIdToken(idToken, true).catch(() => null);
  const subject = decoded?.firebase.identities?.['apple.com']?.[0];
  if (decoded?.firebase.sign_in_provider !== 'apple.com' || !decoded.email_verified ||
      !decoded.email || typeof subject !== 'string' || !subject) {
    throw new UnauthorizedError('Unable to verify Apple sign-in', 'INVALID_APPLE_TOKEN');
  }
  return { appleId: subject, email: decoded.email.toLowerCase() };
}

export async function verifyGoogleIdToken(
  idToken: string
): Promise<VerifiedGoogleProfile> {
  if (env.isMockMode && idToken.startsWith('mock-google-')) {
    const suffix = idToken.slice('mock-google-'.length) || 'user';
    return {
      googleId: `mock_google_${suffix}`,
      email: `${suffix}@mock.meetnow.dev`.toLowerCase(),
      emailVerified: true,
      displayName: 'Mock Google User',
    };
  }

  const firebaseAuth = getFirebaseAuth();
  if (!firebaseAuth) {
    throw new ServiceUnavailableError(
      'Firebase Admin is not configured',
      'FIREBASE_NOT_CONFIGURED'
    );
  }

  try {
    const decoded = await firebaseAuth.verifyIdToken(idToken, true);
    if (!decoded.email || decoded.firebase.sign_in_provider !== 'google.com') {
      throw new UnauthorizedError(
        'A verified Google sign-in is required',
        'INVALID_GOOGLE_TOKEN'
      );
    }

    const identities = decoded.firebase?.identities as
      | Record<string, string[] | undefined>
      | undefined;
    const googleSubject = identities?.['google.com']?.[0] ?? decoded.uid;
    const picture =
      typeof decoded.picture === 'string' ? decoded.picture : undefined;
    const name = typeof decoded.name === 'string' ? decoded.name : undefined;

    return {
      googleId: googleSubject,
      email: decoded.email.toLowerCase(),
      emailVerified: Boolean(decoded.email_verified),
      ...(name ? { displayName: name } : {}),
      ...(picture ? { avatarUrl: picture } : {}),
    };
  } catch (err) {
    if (err instanceof UnauthorizedError) throw err;
    throw new UnauthorizedError(
      'Firebase token verification failed',
      'INVALID_GOOGLE_TOKEN'
    );
  }
}
