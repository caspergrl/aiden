import { doc, setDoc } from 'firebase/firestore';
import { db } from './firebase';
import { saveTokens } from './secureTokens';
import { fetchEpicPatientProfile } from './epicProfile';

/**
 * Epic SMART on FHIR OAuth (PKCE, public client — no client secret).
 * Uses Epic's sandbox by default; swap the base URL for a specific org's endpoint in production.
 */

const EPIC_BASE      = 'https://fhir.epic.com/interconnect-fhir-oauth';
const EPIC_AUTH_URL  = `${EPIC_BASE}/oauth2/authorize`;
const EPIC_TOKEN_URL = `${EPIC_BASE}/oauth2/token`;
export const EPIC_FHIR_R4 = `${EPIC_BASE}/api/FHIR/R4`;

// Only what EpicImport.jsx offers to save. No offline_access: staying signed in
// would stop Epic from sending Aiden to health systems automatically, so people
// sign in again to refresh. Appointment isn't on Epic's automatic list either
// and has to go before Aiden is marked ready for production there.
// Epic refuses the whole request if 'launch/patient' is asked for.
const EPIC_SCOPES = [
  'openid',
  'fhirUser',
  'patient/Patient.read',
  'patient/MedicationRequest.read',
  'patient/AllergyIntolerance.read',
  'patient/Condition.read',
  'patient/Coverage.read',
  'patient/Appointment.read',
].join(' ');

export function epicClientId() {
  return import.meta.env.VITE_EPIC_CLIENT_ID || '';
}

function epicRedirectUri() {
  return window.location.origin + '/account';
}

const epicAccountKey = patientId => 'epic_' + patientId.replace(/[^a-zA-Z0-9]/g, '_');

function pkceGenerateVerifier() {
  const arr = new Uint8Array(32);
  crypto.getRandomValues(arr);
  return btoa(String.fromCharCode(...arr)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

async function pkceChallenge(verifier) {
  const data   = new TextEncoder().encode(verifier);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

/** `forWho` comes back from finishEpicSignIn: a care recipient's id, 'new' or ''. */
export async function startEpicOAuth(uid, forWho = '') {
  if (!epicClientId()) throw new Error('Epic client ID not configured');
  const verifier  = pkceGenerateVerifier();
  const challenge = await pkceChallenge(verifier);
  sessionStorage.setItem('epic_verifier', verifier);
  sessionStorage.setItem('epic_uid', uid);
  sessionStorage.setItem('epic_for', forWho || '');
  // Build the query string manually so forward slashes in scope values are not percent-encoded
  const params = new URLSearchParams({
    client_id:             epicClientId(),
    redirect_uri:          epicRedirectUri(),
    response_type:         'code',
    code_challenge:        challenge,
    code_challenge_method: 'S256',
    state:                 'epic_connect',
  });
  // Keep literal slashes in scope values — URLSearchParams encodes them as %2F which some Epic endpoints reject
  const scopeParam = EPIC_SCOPES.split(' ').join('+');
  window.location.href = `${EPIC_AUTH_URL}?${params}&scope=${scopeParam}`;
}

async function exchangeEpicCode(code, uid) {
  const startedBy = sessionStorage.getItem('epic_uid');
  sessionStorage.removeItem('epic_uid');
  const verifier = sessionStorage.getItem('epic_verifier') || '';
  sessionStorage.removeItem('epic_verifier');
  // Someone else signed in while the first person was connecting
  if (startedBy !== uid) throw new Error('This connection was started by a different login');
  const resp = await fetch(EPIC_TOKEN_URL, {
    method:  'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id:     epicClientId(),
      redirect_uri:  epicRedirectUri(),
      grant_type:    'authorization_code',
      code_verifier: verifier,
    }),
  });
  return resp.json();
}

/**
 * Finishes signing in after MyChart sends the person back, and remembers the
 * connection. Returns what to open next: { key, forWho } or { error, forWho }.
 */
export async function finishEpicSignIn(code, uid) {
  const forWho = sessionStorage.getItem('epic_for') || '';
  sessionStorage.removeItem('epic_for');
  try {
    if (!code) throw new Error('No code returned'); // they chose not to share, or backed out
    const tokens = await exchangeEpicCode(code, uid);
    if (!tokens.access_token || !tokens.patient) throw new Error(tokens.error || 'No patient returned');
    const key = epicAccountKey(tokens.patient);
    await saveTokens(uid, key, { accessToken: tokens.access_token, expiresAt: Date.now() + (tokens.expires_in || 3600) * 1000, patientId: tokens.patient });
    const profile = await fetchEpicPatientProfile(EPIC_FHIR_R4, tokens.access_token, tokens.patient);
    // Only metadata here, never tokens. Merging keeps who the record is linked to.
    await setDoc(doc(db, 'users', uid, 'connections', 'status'), { epicAccounts: { [key]: {
      connectedAt: Date.now(), patientId: tokens.patient,
      ...Object.fromEntries(Object.entries(profile).filter(([, v]) => v)),
    } } }, { merge: true });
    return { key, forWho };
  } catch (e) {
    console.error('Epic sign-in:', e?.message);
    return { error: true, forWho };
  }
}
