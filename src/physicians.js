// Matching physicians named in an uploaded resident list to the care team.
// A physician who cares for several residents is one care team member.
import { isSharedWithAll, memberAppliesTo, memberRecipientIds, sharingFields } from './careTeam';

const BLANKS = ['n/a', 'na', 'none', 'unknown', 'tbd', '-', '--', 'not listed'];
const CREDENTIALS = /[,\s]+(m\.?d\.?|d\.?o\.?|n\.?p\.?|p\.?a\.?(-c)?|f\.?n\.?p\.?(-c)?|a\.?p\.?r\.?n\.?|ph\.?d\.?)$/i;

/** The name as written, or '' when the cell only says there isn't one. */
export function physicianName(raw) {
  const s = (raw || '').replace(/\s+/g, ' ').trim();
  return BLANKS.includes(s.toLowerCase()) ? '' : s;
}

/** "Dr. Anita Rao", "Anita Rao, MD" and "Rao, Anita" are the same person. */
export function physicianKey(name) {
  let s = physicianName(name);
  s = s.replace(/^(dr\.?|doctor)\s+/i, '');
  // Drop "MD", "DO"… but keep surnames like Do: without a comma, a first and
  // last name must be left
  for (let m; (m = s.match(CREDENTIALS));) {
    const rest = s.slice(0, m.index);
    if (!m[0].includes(',') && !/\S[,\s]+\S/.test(rest)) break;
    if (m[0].includes(',') && !/\s/.test(rest)) break; // "Do, Paul" style
    s = rest;
  }
  const parts = s.split(',').map(p => p.trim().replace(/^(dr\.?|doctor)\s+/i, ''));
  if (parts.length === 2 && parts[0] && parts[1]) s = `${parts[1]} ${parts[0]}`;
  return s.toLowerCase().replace(/\./g, '').replace(/\s+/g, ' ').trim();
}

export function hasPhysician(doctors, name, recipientId) {
  const key = physicianKey(name);
  return doctors.some(d => physicianKey(d.name) === key && memberAppliesTo(d, recipientId));
}

/**
 * What to save for [{ name, recipientId }]: one entry per physician, either
 * { id, name, changes } for someone already on the care team or { name, data }.
 */
export function physicianPlan(doctors, links) {
  const groups = new Map();
  links.forEach(({ name, recipientId }) => {
    const key = physicianKey(name);
    if (!key) return;
    if (!groups.has(key)) groups.set(key, { name: physicianName(name), ids: [] });
    groups.get(key).ids.push(String(recipientId));
  });
  return [...groups].map(([key, { name, ids }]) => {
    const matches = doctors.filter(d => physicianKey(d.name) === key);
    const known = matches.find(isSharedWithAll) || matches[0];
    if (!known) {
      return { name, data: {
        name, role: 'Doctor', specialty: 'Primary Care', practiceName: '', phone: '', address: '', notes: '',
        ...sharingFields(false, ids),
      } };
    }
    if (isSharedWithAll(known)) return null; // already on everyone's care team
    return { id: known.id, name, changes: sharingFields(false, [...memberRecipientIds(known), ...ids]) };
  }).filter(Boolean);
}
