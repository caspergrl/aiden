import { getFunctions, httpsCallable } from 'firebase/functions';
import { sendEmailVerification } from 'firebase/auth';

/**
 * Sends the Aiden-branded verification email (Cloud Function
 * `sendVerificationEmail`). If that function can't be reached — e.g. it hasn't
 * been deployed yet — falls back to Firebase's standard verification email so
 * the person still gets a link. Throws { code: 'auth/too-many-requests' } when
 * they've asked again too soon.
 * A copy of this file lives in each app (aiden-project / aiden-web); keep them in sync.
 */
export async function sendBrandedVerification(user) {
  try {
    await httpsCallable(getFunctions(), 'sendVerificationEmail')();
  } catch (e) {
    if (e?.code === 'functions/resource-exhausted') {
      const err = new Error('Too many requests'); err.code = 'auth/too-many-requests'; throw err;
    }
    console.warn('Branded verification email unavailable, using Firebase default:', e?.code, e?.message);
    await sendEmailVerification(user, { url: 'https://aidencare.co', handleCodeInApp: false });
  }
}

/**
 * The security rules read "verified" from the sign-in token, which can be up to
 * an hour old. If the account is verified but the token doesn't say so yet, get
 * a new one; otherwise the first reads after verifying are refused.
 */
export async function ensureVerifiedToken(user) {
  if (!user?.emailVerified) return;
  try {
    const { claims } = await user.getIdTokenResult();
    if (!claims.email_verified) await user.getIdToken(true);
  } catch (e) {
    console.warn('Could not refresh the sign-in token:', e?.code, e?.message);
  }
}
