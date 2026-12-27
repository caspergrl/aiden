import { Check } from 'lucide-react';
import { C } from '../theme';

/** Pick any number of options. `options` is [[value, text], …]. */
export default function ChoiceChips({ label, options, selected, onChange }) {
  return (
    <div role="group" aria-label={label} style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
      {options.map(([value, text]) => {
        const on = selected.includes(value);
        return (
          <button key={value} type="button" aria-pressed={on} onClick={() => onChange(on ? selected.filter(x => x !== value) : [...selected, value])}
            style={{ display: 'flex', alignItems: 'center', gap: 6, background: on ? C.roseLight : '#fff', border: `1px solid ${on ? C.roseDark : C.border}`, borderRadius: 20, padding: '7px 14px', fontSize: 13, fontWeight: 600, color: on ? C.roseDark : C.text, cursor: 'pointer' }}>
            {on && <Check size={13} />}{text}
          </button>
        );
      })}
    </div>
  );
}
