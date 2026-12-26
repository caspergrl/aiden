import { getFunctions, httpsCallable } from 'firebase/functions';

// A profile needs these to work everywhere: the rules read role/status, the
// admin list reads email and createdAt. role and status are checked for being
// present at all (the server only fills a field that is absent).
export function profileIncomplete(p) {
  if (!p) return true;
  return !p.uid || !p.email || !('role' in p) || !('status' in p) || !p.createdAt;
}

// Asks the server to fill in whatever the profile is missing (the
// completeProfile function). It only ever adds missing fields, never changes
// existing ones, so it is safe to call more than once.
export async function completeProfileOnServer(name = '') {
  const fn = httpsCallable(getFunctions(), 'completeProfile', { timeout: 15000 });
  const { data } = await fn(name ? { name } : {});
  return data;
}
