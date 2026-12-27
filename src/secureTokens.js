/**
 * Token storage for OAuth credentials — web version.
 * Uses localStorage (persists across sessions, same as browser password manager behaviour).
 * Never stores tokens in Firestore or transmits them server-side.
 * Kept per login, so two people sharing a browser never use each other's.
 */
const PREFIX = 'aiden_tokens_';
const keyFor = (uid, service) => `${PREFIX}${uid}_${service}`;

export async function saveTokens(uid, service, tokens) {
  try { localStorage.setItem(keyFor(uid, service), JSON.stringify(tokens)); } catch {}
}

export async function loadTokens(uid, service) {
  try {
    const v = localStorage.getItem(keyFor(uid, service));
    return v ? JSON.parse(v) : null;
  } catch { return null; }
}

export async function clearTokens(uid, service) {
  try { localStorage.removeItem(keyFor(uid, service)); } catch {}
}

// Before tokens were kept per login they had no owner in their name. Nobody can
// tell whose those are, so they are removed; Sync asks that person to reconnect.
try {
  Object.keys(localStorage)
    .filter(k => /^aiden_tokens_(gcal|epic)_/.test(k))
    .forEach(k => localStorage.removeItem(k));
} catch { /* storage blocked */ }
