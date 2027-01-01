// What a person has agreed to, kept on their own profile: our terms, and
// sending information to the AI service. (This file is the same in the web and
// mobile apps.)
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { db } from './firebase';

// The effective date of the published terms and privacy policy. Everyone is
// asked again when it changes.
export const TERMS_VERSION = '2027-01-15';
// Change this, here and in functions/index.js, whenever Aiden starts sending
// something new to the AI service or uses another company for it.
export const AI_VERSION = '2026-12-31';

const agreed = version => ({ version, at: serverTimestamp() });
const save = (uid, fields) => setDoc(doc(db, 'users', uid), fields, { merge: true });

export const termsFields = () => ({ termsAccepted: agreed(TERMS_VERSION) });
export const needsTerms  = profile => profile?.termsAccepted?.version !== TERMS_VERSION;
export const acceptTerms = uid => save(uid, termsFields());

export const aiIsOn = profile => profile?.aiConsent?.version === AI_VERSION;
export const turnAi = (uid, on) => save(uid, { aiConsent: agreed(on ? AI_VERSION : null) });

// <AiPermission> (Agreements.jsx) sets this while someone is signed in
let asker = null;
export const setAiAsker = fn => { asker = fn; };

/**
 * Call before sending anything to the AI service, and stop if it's false. Asks
 * the person the first time; after that it answers straight away.
 */
export const aiAllowed = async () => (asker ? asker() : false);
