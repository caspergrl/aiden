// Medication model shared with the mobile app: one document per medication in a
// `medications` collection (org-scoped for team accounts, user-scoped otherwise):
//   { recipientId, name, dosage, frequency, times: ['8:00 AM'], prescribingDoctor,
//     notes, refillDate: 'YYYY-MM-DD', active, createdAt }
// Older web data kept medications as an array on the recipient. `legacyMedsOf`
// reads that shape so nothing disappears before it has been migrated.

export const MED_FREQUENCIES = ['Once daily', 'Twice daily', 'Three times daily', 'Every morning', 'Every evening', 'Every bedtime', 'As needed', 'Weekly', 'Other'];

export const normMedName = n => (n || '').toLowerCase().replace(/\s+/g, ' ').trim();

function hash(s) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

// Deterministic, so a migration that runs twice (two devices, a retry) can never
// create the same medication twice.
export const legacyMedId = (recipientId, name) => `mig_${recipientId}_${hash(normMedName(name))}`;

export function legacyMedsOf(r) {
  if (!r || r.isSample || !Array.isArray(r.medications)) return [];
  const seen = new Set();
  const out = [];
  r.medications.forEach(m => {
    const o = typeof m === 'string' ? { name: m } : (m || {});
    const name = (o.name || '').trim();
    if (!name) return;
    const id = legacyMedId(r.id, name);
    if (seen.has(id)) return;
    seen.add(id);
    out.push({
      id, recipientId: r.id, name,
      dosage: o.dosage || '', frequency: o.frequency || '',
      times: [], prescribingDoctor: '', notes: o.instructions || o.notes || '',
      refillDate: '', active: true,
    });
  });
  return out;
}

// What the rest of the app (digest, appeal letter, prep sheet…) reads from
// `recipient.medications`.
export const toLegacyShape = m => ({
  name: m.name, dosage: m.dosage || '', frequency: m.frequency || '', instructions: m.notes || '',
});

export function daysUntil(dateStr) {
  if (!dateStr) return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y) return null;
  const t = new Date(); t.setHours(0, 0, 0, 0);
  return Math.round((new Date(y, m - 1, d) - t) / 86400000);
}

// Times are stored the way mobile writes them: '8:00 AM'.
export function to24h(t) {
  const m = (t || '').match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!m) return '';
  let h = +m[1] % 12;
  if (m[3].toUpperCase() === 'PM') h += 12;
  return `${String(h).padStart(2, '0')}:${m[2]}`;
}
export function from24h(raw) {
  if (!raw) return '';
  const [h, mi] = raw.split(':').map(Number);
  const h12 = h === 0 ? 12 : h > 12 ? h - 12 : h;
  return `${h12}:${String(mi).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
}
