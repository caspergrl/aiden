import { AlertCircle, ChevronRight } from 'lucide-react';
import { C, card } from '../theme';

export default function TodoAlert({ count, onClick }) {
  if (!count) return null;
  return (
    <button onClick={onClick} style={{ ...card, width: '100%', marginBottom: 16, display: 'flex', gap: 12, alignItems: 'center', cursor: 'pointer', textAlign: 'left', border: 'none' }}>
      <AlertCircle size={18} color={C.coral} style={{ flexShrink: 0 }} />
      <div style={{ flex: 1 }}>
        <p style={{ fontSize: 14, fontWeight: 700, color: '#7a3a34' }}>{count} logistics items need your attention</p>
        <p style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>HIPAA forms, Power of Attorney, financial access, and more.</p>
      </div>
      <ChevronRight size={16} color={C.coral} style={{ flexShrink: 0 }} />
    </button>
  );
}
