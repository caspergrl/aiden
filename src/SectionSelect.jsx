import { ChevronDown } from 'lucide-react';

// The sections of a profile as a dropdown, for phones, where a row of tabs
// doesn't fit. `sections` is [[id, label], …].
// (This file is the same in the web and mobile apps.)
export default function SectionSelect({ sections, value, onChange, label = 'Section of the profile', style }) {
  return (
    <div style={{ position: 'relative', ...style }}>
      <select aria-label={label} value={value} onChange={e => onChange(e.target.value)}
        style={{ width: '100%', minHeight: 48, appearance: 'none', WebkitAppearance: 'none', background: '#fff', border: '1px solid #8A7D82', borderRadius: 14, padding: '10px 44px 10px 16px', fontSize: 16, fontWeight: 600, fontFamily: 'inherit', color: '#2B2528', cursor: 'pointer' }}>
        {sections.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select>
      <ChevronDown size={20} color="#71656B" aria-hidden="true" style={{ position: 'absolute', right: 14, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
    </div>
  );
}
