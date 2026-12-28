import { Phone } from 'lucide-react';
import { C } from '../theme';
import { sexLabel } from '../personBasics';

/** "Room 104 · Female" for a business's resident cards. */
export function residentFacts(r) {
  return [r.room && `Room ${r.room}`, r.sex ? sexLabel(r.sex) : 'Sex not added'].filter(Boolean).join(' · ');
}

/** The first emergency contact. `callable` makes the phone number a link; leave it off inside a button. */
export function FamilyContactLine({ r, callable = false, icon = true, style }) {
  const c = r.emergencyContacts?.find(x => x.name);
  return (
    <p style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 13, color: C.muted, ...style }}>
      {icon && <Phone size={14} color={C.muted} aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }} />}
      <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
        {c ? <>
          Family contact: <span style={{ color: C.text, fontWeight: 600 }}>{c.name}</span>{c.relationship && ` (${c.relationship})`}
          {c.phone && <>, {callable ? <a href={`tel:${c.phone.replace(/[^\d+]/g, '')}`} style={{ color: C.roseDark, fontWeight: 600, whiteSpace: 'nowrap' }}>{c.phone}</a> : <span style={{ whiteSpace: 'nowrap' }}>{c.phone}</span>}</>}
        </> : 'No family contact added'}
      </span>
    </p>
  );
}
