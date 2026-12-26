import { useState } from 'react';
import { X } from 'lucide-react';
import AppointmentModal from '../../components/AppointmentModal';
import { CareTeamMemberModal, AddChangeModal } from './Care';
import { C } from '../../theme';

// The pop-up for whichever "Add" action was picked on a recipient's card.
// action: { type: 'note' | 'event' | 'team' | 'change', recipient } or null
export default function QuickAdd({ action, recipients, doctors, onClose, onUpdateRecipient, onAddAppointment, onAddDoctor, onAddChange }) {
  if (!action) return null;
  return (
    <>
      {action.type === 'note' && (
        <NoteModal
          recipient={action.recipient}
          onClose={onClose}
          onSave={(notes) => { onUpdateRecipient(action.recipient.id, { notes }); onClose(); }}
        />
      )}
      {action.type === 'event' && (
        <AppointmentModal
          appt={{ recipientId: action.recipient.id }}
          recipients={recipients}
          doctors={doctors}
          onAdd={data => { onAddAppointment(data); onClose(); }}
          onClose={onClose}
        />
      )}
      {action.type === 'team' && (
        <CareTeamMemberModal
          recipient={action.recipient}
          recipients={recipients}
          onClose={onClose}
          onSave={(data) => { onAddDoctor(data); onClose(); }}
        />
      )}
      {action.type === 'change' && (
        <AddChangeModal
          recipient={action.recipient}
          recipientId={action.recipient.id}
          onClose={onClose}
          onAdd={(data) => { onAddChange(data); onClose(); }}
        />
      )}
    </>
  );
}

function NoteModal({ recipient, onClose, onSave }) {
  const [notes, setNotes] = useState(recipient.notes || '');
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <div style={{ background: '#fff', borderRadius: 20, padding: 28, width: '100%', maxWidth: 480, boxShadow: '0 8px 32px rgba(0,0,0,0.12)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <div>
            <p style={{ fontSize: 18, fontWeight: 700, color: C.text }}>Care notes</p>
            <p style={{ fontSize: 13, color: C.muted, marginTop: 2 }}>{recipient.nickname || recipient.name.split(' ')[0]}</p>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 4 }}><X size={20} color={C.muted} /></button>
        </div>
        <textarea
          value={notes}
          onChange={e => setNotes(e.target.value)}
          rows={6}
          placeholder="Add notes about care preferences, routines, or anything helpful…"
          style={{ width: '100%', border: `1.5px solid ${C.border}`, borderRadius: 12, padding: '12px 14px', fontSize: 14, color: C.text, resize: 'vertical', outline: 'none', fontFamily: 'inherit', boxSizing: 'border-box' }}
        />
        <div style={{ display: 'flex', gap: 10, marginTop: 16, justifyContent: 'flex-end' }}>
          <button onClick={onClose} style={{ padding: '9px 20px', borderRadius: 10, border: `1.5px solid ${C.border}`, background: '#fff', fontSize: 14, fontWeight: 600, color: C.muted, cursor: 'pointer' }}>Cancel</button>
          <button onClick={() => onSave(notes)} style={{ padding: '9px 20px', borderRadius: 10, border: 'none', background: C.roseDark, fontSize: 14, fontWeight: 600, color: '#fff', cursor: 'pointer' }}>Save</button>
        </div>
      </div>
    </div>
  );
}
