import { Search, X } from 'lucide-react';
import { C } from '../theme';
import { memberAppliesTo } from '../careTeam';
import { careLevelLabels } from '../careLevels';

/**
 * True when every word typed is found somewhere in the person's details, so
 * "rosa 103" and "dementia rao" both work. `doctors` is only passed for
 * businesses, where staff also look residents up by physician.
 */
export function matchesRecipient(r, query, doctors = []) {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const text = [
    r.name, r.nickname, r.relationship === 'Resident' ? '' : r.relationship,
    r.room && `room ${r.room}`, r.city, r.state, ...(r.conditions || []), ...careLevelLabels(r.careLevels),
    ...doctors.filter(d => memberAppliesTo(d, r.id)).map(d => d.name),
  ].filter(Boolean).join('\n').toLowerCase();
  return words.every(w => text.includes(w));
}

// With only a few people the whole list is already in view, so Care hides search
export const SEARCH_MIN = 4;

export function RecipientSearch({ value, onChange, business }) {
  const label = business ? 'Search by name, room, condition, physician…' : 'Search by name, condition, relationship…';
  return (
    <div className="care-search" style={{ position: 'relative', marginBottom: 20 }}>
      <Search size={15} color={C.muted} style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
      <input
        value={value} onChange={e => onChange(e.target.value)} placeholder={label} aria-label={business ? 'Search residents' : 'Search care recipients'}
        style={{ width: '100%', boxSizing: 'border-box', background: '#fff', border: `1px solid ${C.border}`, borderRadius: 14, padding: '11px 38px', fontSize: 14, color: C.text }}
      />
      {value && (
        <button onClick={() => onChange('')} aria-label="Clear search" style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', padding: 6, display: 'flex', color: C.muted }}>
          <X size={14} />
        </button>
      )}
    </div>
  );
}

export function NoSearchResults({ query, business, careLevels = [] }) {
  const q = query.trim();
  const levels = careLevelLabels(careLevels).join(' or ');
  const title = !q ? `No residents marked ${levels}` : `No results for "${q}"${levels ? ` in ${levels}` : ''}`;
  const hint = !q ? 'To set a care level, open a resident and choose Edit profile.'
    : levels ? 'Try clearing the care level filter.'
    : business ? 'Try a name, room, condition, or physician.' : 'Try a name, condition, or relationship.';
  return (
    <div role="status" style={{ textAlign: 'center', padding: '48px 0', color: C.muted }}>
      <Search size={28} color={C.border} style={{ marginBottom: 12 }} />
      <p style={{ fontSize: 15, fontWeight: 700, color: C.text, marginBottom: 6 }}>{title}</p>
      <p style={{ fontSize: 13 }}>{hint}</p>
    </div>
  );
}
