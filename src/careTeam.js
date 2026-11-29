// ─── Care team members ────────────────────────────────────────────────────────
// A care team member (doctor, nurse, therapist…) can belong to one care
// recipient, several, or everyone. Stored on each `doctors` document as:
//   recipientIds:  string[]  — the people they care for
//   sharedWithAll: boolean   — true = everyone, including people added later
//   recipientId:   string    — first id, kept for older app versions and
//                              server code that still read a single id
// Older records only have `recipientId`; an empty one meant "not assigned",
// which we now treat as shared with everyone so nobody loses track of them.
// A copy of this file lives in each app (aiden-project / aiden-web); keep them in sync.

export const CARE_TEAM_ROLES = [
  'Doctor', 'Specialist', 'Nurse', 'Therapist', 'Home health aide',
  'Pharmacist', 'Social worker', 'Other',
];

export function isSharedWithAll(m) {
  if (m.sharedWithAll) return true;
  const ids = Array.isArray(m.recipientIds) ? m.recipientIds : [];
  return ids.length === 0 && !m.recipientId;
}

export function memberRecipientIds(m) {
  if (Array.isArray(m.recipientIds) && m.recipientIds.length) return m.recipientIds.map(String);
  return m.recipientId ? [String(m.recipientId)] : [];
}

export function memberAppliesTo(m, recipientId) {
  return isSharedWithAll(m) || memberRecipientIds(m).includes(String(recipientId));
}

/** Fields to save for a member's sharing choice. */
export function sharingFields(sharedWithAll, recipientIds) {
  const ids = sharedWithAll ? [] : [...new Set(recipientIds.map(String))];
  return { sharedWithAll: !!sharedWithAll, recipientIds: ids, recipientId: ids[0] || '' };
}

/**
 * Fields that remove one person from a member. Returns null when the member
 * would be left caring for nobody (the caller should delete them instead).
 */
export function withoutRecipient(m, recipientId, allRecipients) {
  const current = isSharedWithAll(m) ? allRecipients.map(r => String(r.id)) : memberRecipientIds(m);
  const remaining = current.filter(id => id !== String(recipientId));
  return remaining.length ? sharingFields(false, remaining) : null;
}

/** "Shared with everyone" / "Also cares for Mom and Dad" style label. */
export function sharingLabel(m, recipients, currentId) {
  if (isSharedWithAll(m)) return 'Shared with everyone';
  const others = memberRecipientIds(m)
    .filter(id => id !== String(currentId))
    .map(id => recipients.find(r => String(r.id) === id))
    .filter(Boolean)
    .map(r => r.nickname || r.name.split(' ')[0]);
  if (!others.length) return '';
  const list = others.length === 1 ? others[0] : `${others.slice(0, -1).join(', ')} and ${others[others.length - 1]}`;
  return `Also cares for ${list}`;
}
