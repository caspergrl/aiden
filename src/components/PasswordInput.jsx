import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

/** Password field with an eye button that shows or hides what's typed. */
export default function PasswordInput({ style, ...props }) {
  const [shown, setShown] = useState(false);
  return (
    <div style={{ position: 'relative' }}>
      <input {...props} type={shown ? 'text' : 'password'} autoCapitalize="none" autoCorrect="off" spellCheck={false} style={{ ...style, paddingRight: 48 }} />
      <button type="button" onClick={() => setShown(s => !s)} onMouseDown={e => e.preventDefault() /* keep typing in the field */}
        aria-label={shown ? 'Hide password' : 'Show password'}
        style={{ position: 'absolute', right: 2, top: 0, bottom: 0, width: 44, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'none', border: 'none', cursor: 'pointer', color: '#71656B' }}>
        {shown ? <EyeOff size={18} /> : <Eye size={18} />}
      </button>
    </div>
  );
}
