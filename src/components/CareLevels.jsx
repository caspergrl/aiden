import { C } from '../theme';
import { CARE_LEVELS, careLevelLabels } from '../careLevels';
import ChoiceChips from './ChoiceChips';

/** Filter chips with how many of `residents` have each level. */
export function CareLevelFilter({ residents, selected, onChange }) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px 12px', marginBottom: 20 }}>
      <span style={{ fontSize: 13, fontWeight: 600, color: C.muted }}>Care level</span>
      <ChoiceChips label="Filter by care level" selected={selected} onChange={onChange}
        options={CARE_LEVELS.map(l => [l.id, `${l.label} (${residents.filter(r => (r.careLevels || []).includes(l.id)).length})`])} />
      {selected.length > 0 && (
        <button onClick={() => onChange([])} style={{ background: 'none', border: 'none', padding: '7px 4px', fontSize: 13, fontWeight: 600, color: C.roseDark, cursor: 'pointer' }}>Clear</button>
      )}
    </div>
  );
}

export function CareLevelTags({ levels }) {
  return careLevelLabels(levels).map(label => (
    <span key={label} style={{ fontSize: 12, color: C.roseDark, background: C.roseLight, borderRadius: 10, padding: '2px 8px', fontWeight: 600, whiteSpace: 'nowrap' }}>{label}</span>
  ));
}
