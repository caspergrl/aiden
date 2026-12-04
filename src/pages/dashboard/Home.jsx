import { useState } from 'react';
import { CalendarDays, ChevronRight, Plus, AlertCircle, Pencil, Pill, FileText, CalendarPlus, UserPlus, Activity, MessageSquare, X } from 'lucide-react';
import AppointmentModal from '../../components/AppointmentModal';
import { C, serif, shadow, shadowSm, radius } from '../../theme';
import { INSURANCE_INFO } from '../../data';
import { SAMPLE_BADGE_STYLE } from '../../sampleData';
import { AddRecipientModal, CareTeamMemberModal, AddChangeModal } from './Care';
import EmptyState from '../../components/EmptyState';

function rColor(id) { return id === 1 ? C.rose : C.primary; }
function calcAge(birthdate) {
  if (!birthdate) return null;
  const today = new Date();
  const bd = new Date(birthdate + 'T00:00:00');
  let age = today.getFullYear() - bd.getFullYear();
  const m = today.getMonth() - bd.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < bd.getDate())) age--;
  return age;
}
function initials(name) { return name.split(' ').map(n => n[0]).join('').slice(0, 2); }
function fmtDate(d) {
  const dt = new Date(d + 'T00:00:00');
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', weekday: 'short' });
}
function apptMs(a) {
  const [y, mo, d] = (a.date || '').split('-').map(Number);
  if (!y) return Infinity;
  const t = a.time || '12:00 AM';
  const match = t.match(/(\d+):(\d+)\s*(AM|PM)/i);
  if (!match) return new Date(y, mo - 1, d, 23, 59).getTime();
  let h = parseInt(match[1]);
  const min = parseInt(match[2]);
  const ampm = match[3].toUpperCase();
  if (ampm === 'PM' && h !== 12) h += 12;
  if (ampm === 'AM' && h === 12) h = 0;
  return new Date(y, mo - 1, d, h, min).getTime();
}
function getGreeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}
function todayStr() {
  return new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
}

const ADD_ACTIONS = [
  { type: 'note',     icon: FileText,      label: 'Add a note' },
  { type: 'event',    icon: CalendarPlus,  label: 'Add an event' },
  { type: 'team',     icon: UserPlus,      label: 'Add care team member' },
  { type: 'change',   icon: Activity,      label: 'Log a change' },
  { type: 'guidance', icon: MessageSquare, label: 'Get guidance' },
];

export default function Home({ recipients, appointments, logistics, onNavigate, onAddRecipient, onAddAppointment, onUpdateAppointment, onDeleteAppointment, onUpdateRecipient, onAddChange, onAddDoctor, doctors }) {
  const [activeAppt, setActiveAppt] = useState(null);
  const [showAddRecipient, setShowAddRecipient] = useState(false);

  const [qa, setQa] = useState(null); // { type: 'note'|'event'|'team'|'change', recipient: obj }
  const [openDropdown, setOpenDropdown] = useState(null); // recipientId | null
  const pending = logistics.filter(l => !l.completed).length;
  const now = Date.now();

  function handleAction(type, recipient) {
    setOpenDropdown(null);
    if (type === 'guidance') { onNavigate('chat'); return; }
    setQa({ type, recipient });
  }
  function closeQa() { setQa(null); }

  return (
    <div className="page-body" onClick={e => { if (openDropdown && !e.target.closest('[data-dropdown]')) setOpenDropdown(null); }}>
      {showAddRecipient && (
        <AddRecipientModal
          onClose={() => setShowAddRecipient(false)}
          onAdd={data => { onAddRecipient(data); setShowAddRecipient(false); }}
        />
      )}

      {/* Quick action modals */}
      {qa?.type === 'note' && (
        <NoteModal
          recipient={qa.recipient}
          onClose={closeQa}
          onSave={(notes) => { onUpdateRecipient(qa.recipient.id, { notes }); closeQa(); }}
        />
      )}
      {qa?.type === 'event' && (
        <AppointmentModal
          appt={{ recipientId: qa.recipient.id }}
          recipients={recipients}
          onAdd={data => { onAddAppointment(data); closeQa(); }}
          onClose={closeQa}
        />
      )}
      {qa?.type === 'team' && (
        <CareTeamMemberModal
          recipient={qa.recipient}
          recipients={recipients}
          onClose={closeQa}
          onSave={(data) => { onAddDoctor(data); closeQa(); }}
        />
      )}
      {qa?.type === 'change' && (
        <AddChangeModal
          recipient={qa.recipient}
          recipientId={qa.recipient.id}
          onClose={closeQa}
          onAdd={(data) => { onAddChange(data); closeQa(); }}
        />
      )}

      {/* Greeting */}
      <p style={{ fontSize: 13, color: C.mutedLight, marginBottom: 6 }}>{todayStr()}</p>
      <h1 style={{ fontFamily: serif, fontSize: 36, fontWeight: 600, color: C.text, marginBottom: 32, letterSpacing: -0.5 }}>
        {getGreeting()}
      </h1>

      {/* Alert */}
      {pending > 0 && (
        <button onClick={() => onNavigate('todo')} style={{ width: '100%', background: '#fff', borderRadius: 12, padding: '14px 18px', marginBottom: 28, display: 'flex', gap: 12, alignItems: 'center', cursor: 'pointer', textAlign: 'left', boxShadow: '0 1px 2px rgba(0,0,0,0.05)', border: 'none' }}>
          <AlertCircle size={18} color={C.coral} style={{ flexShrink: 0 }} />
          <div style={{ flex: 1 }}>
            <p style={{ fontSize: 14, fontWeight: 700, color: '#7a3a34' }}>{pending} logistics items need your attention</p>
            <p style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>HIPAA forms, Power of Attorney, financial access, and more.</p>
          </div>
          <ChevronRight size={16} color={C.coral} style={{ flexShrink: 0 }} />
        </button>
      )}

      {/* Care recipients */}
      <div style={{ background: '#fff', borderRadius: radius.lg, overflow: 'hidden' }}>
          <div style={{ padding: '20px 24px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <p style={{ fontSize: 15, fontWeight: 600, color: C.text }}>People I'm Caring For</p>
            <button onClick={() => setShowAddRecipient(true)} style={{ display: 'flex', alignItems: 'center', gap: 4, background: '#f0ece8', border: 'none', borderRadius: 8, padding: '5px 12px', fontSize: 12, fontWeight: 500, color: C.muted, cursor: 'pointer' }}>
              <Plus size={12} /> Add care recipient
            </button>
          </div>
          {recipients.length === 0 && (
            <EmptyState
              art="people"
              title="Who are you caring for?"
              body="Add the people in your care — a parent, sibling, partner, or anyone you support. Your home screen will show their next appointments, to-dos and medications."
              actionLabel="Add your first care recipient"
              onAction={() => setShowAddRecipient(true)}
              style={{ padding: '16px 24px 40px' }}
            />
          )}
          {recipients.length > 0 && <div style={{ display: 'grid', gridTemplateColumns: recipients.length === 1 ? '1fr' : 'repeat(2, 1fr)', gap: 20, padding: '24px' }}>
            {recipients.map((r) => {
              const col = rColor(r.id);
              const nextAppt = [...appointments]
                .filter(a => a.recipientId === r.id && apptMs(a) >= now)
                .sort((a, b) => apptMs(a) - apptMs(b))[0];
              const topTodos = logistics
                .filter(l => l.recipientId === r.id && !l.completed)
                .slice(0, 3);
              const medCount = (r.medications || []).length;
              return (
                <div key={r.id} style={{ display: 'flex', flexDirection: 'column', background: '#fff', borderRadius: radius.lg, boxShadow: '0 1px 3px rgba(0,0,0,0.06)', position: 'relative' }}>
                  {/* Header */}
                  <button onClick={() => onNavigate('care', r.id)}
                    style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '20px 20px 18px', background: col + '10', border: 'none', cursor: 'pointer', textAlign: 'left', borderRadius: `${radius.lg}px ${radius.lg}px 0 0` }}
                    onMouseEnter={e => e.currentTarget.style.background = col + '1e'}
                    onMouseLeave={e => e.currentTarget.style.background = col + '10'}>
                    {r.photo
                      ? <div style={{ width: 65, height: 65, borderRadius: 14, overflow: 'hidden', flexShrink: 0 }}><img src={r.photo} alt={r.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /></div>
                      : <div style={{ width: 65, height: 65, borderRadius: 14, background: col, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 20, fontWeight: 800, flexShrink: 0 }}>{initials(r.name)}</div>
                    }
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                        <p style={{ fontSize: 16, fontWeight: 700, color: C.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.nickname || r.name.split(' ')[0]}</p>
                        {r.isSample && <span style={SAMPLE_BADGE_STYLE}>Sample</span>}
                      </div>
                      <p style={{ fontSize: 13, color: C.muted, marginTop: 2 }}>{r.name}</p>
                      {(calcAge(r.birthdate) ?? r.age) ? <p style={{ fontSize: 12, color: col, fontWeight: 600, marginTop: 2 }}>Age {calcAge(r.birthdate) ?? r.age}</p> : null}
                    </div>
                  </button>

                  {/* Body */}
                  <div style={{ display: 'flex', flexDirection: 'column', padding: '16px 20px', gap: 12, flex: 1 }}>
                    {/* Next appointment */}
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                      {nextAppt ? (
                        <button onClick={() => onNavigate('calendar')} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, background: 'none', border: 'none', cursor: 'pointer', padding: 0, textAlign: 'left', flex: 1 }}>
                          <CalendarDays size={14} color={C.primary} style={{ marginTop: 2, flexShrink: 0 }} />
                          <div style={{ minWidth: 0 }}>
                            <p style={{ fontSize: 12, color: C.mutedLight, fontWeight: 500, marginBottom: 2 }}>Next appointment</p>
                            <p style={{ fontSize: 13, color: C.text, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{nextAppt.title}</p>
                            <p style={{ fontSize: 12, color: C.muted }}>{fmtDate(nextAppt.date)}</p>
                          </div>
                        </button>
                      ) : (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1 }}>
                          <CalendarDays size={14} color={C.mutedLight} />
                          <p style={{ fontSize: 13, color: C.mutedLight, fontStyle: 'italic' }}>No upcoming appointments</p>
                        </div>
                      )}
                    </div>

                    {/* Medications */}
                    {medCount > 0 && (
                      <button onClick={() => onNavigate('care', r.id)} style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'none', border: 'none', cursor: 'pointer', padding: 0, textAlign: 'left' }}>
                        <Pill size={14} color={C.peach} style={{ flexShrink: 0 }} />
                        <p style={{ fontSize: 13, color: C.muted }}>{medCount} medication{medCount !== 1 ? 's' : ''}</p>
                      </button>
                    )}

                    {/* Top To Dos */}
                    {topTodos.length > 0 && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <p style={{ fontSize: 12, fontWeight: 500, color: C.mutedLight }}>To do</p>
                        {topTodos.map((todo, i) => (
                          <button key={i} onClick={() => onNavigate('todo')} style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'none', border: 'none', cursor: 'pointer', padding: 0, textAlign: 'left' }}>
                            <div style={{ width: 12, height: 12, borderRadius: 3, border: `1.5px solid ${C.border}`, flexShrink: 0 }} />
                            <p style={{ fontSize: 13, color: C.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{todo.task || todo.title || 'Task'}</p>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Footer */}
                  <div style={{ padding: '12px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderTop: `1px solid ${C.border}` }}>
                    <button onClick={() => onNavigate('care', r.id)} style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 'none', cursor: 'pointer', padding: 0, fontSize: 13, fontWeight: 600, color: C.muted }}>
                      <Pencil size={12} /> Edit details
                    </button>
                    <div data-dropdown style={{ position: 'relative' }}>
                      <button
                        onClick={e => { e.stopPropagation(); setOpenDropdown(openDropdown === r.id ? null : r.id); }}
                        style={{ display: 'flex', alignItems: 'center', gap: 5, background: C.roseDark, border: 'none', borderRadius: 8, padding: '6px 12px', fontSize: 12, fontWeight: 700, color: '#fff', cursor: 'pointer' }}>
                        <Plus size={12} /> Add
                      </button>
                      {openDropdown === r.id && (
                        <div style={{ position: 'absolute', bottom: 'calc(100% + 6px)', right: 0, background: '#fff', borderRadius: 12, boxShadow: '0 4px 20px rgba(0,0,0,0.13)', border: `1px solid ${C.border}`, padding: 6, zIndex: 200, minWidth: 200 }}>
                          {ADD_ACTIONS.map(({ type, icon: Icon, label }) => (
                            <button key={type} onClick={() => handleAction(type, r)}
                              style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', padding: '8px 12px', background: 'none', border: 'none', borderRadius: 8, cursor: 'pointer', fontSize: 13, color: C.text, fontWeight: 500, textAlign: 'left' }}
                              onMouseEnter={e => e.currentTarget.style.background = '#faf8f6'}
                              onMouseLeave={e => e.currentTarget.style.background = 'none'}>
                              <Icon size={14} color={C.roseDark} />
                              {label}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>}
        </div>
      {activeAppt && (
        <AppointmentModal
          appt={activeAppt}
          recipients={recipients}
          onUpdate={onUpdateAppointment}
          onDelete={onDeleteAppointment}
          onClose={() => setActiveAppt(null)}
        />
      )}
    </div>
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

function StatCard({ label, value, color, onClick, onAdd }) {
  return (
    <div style={{ background: '#fff', borderRadius: radius.lg, boxShadow: shadowSm, position: 'relative', overflow: 'hidden' }}>
      <button onClick={onClick} style={{ width: '100%', padding: '20px 22px', border: 'none', background: 'none', cursor: 'pointer', textAlign: 'left', transition: 'box-shadow 0.2s, transform 0.15s', display: 'block' }}
        onMouseEnter={e => { e.currentTarget.closest('div').style.boxShadow = shadow; e.currentTarget.closest('div').style.transform = 'translateY(-2px)'; }}
        onMouseLeave={e => { e.currentTarget.closest('div').style.boxShadow = shadowSm; e.currentTarget.closest('div').style.transform = 'translateY(0)'; }}>
        <p style={{ fontSize: 34, fontWeight: 900, color, lineHeight: 1, marginBottom: 7, letterSpacing: -1 }}>{value}</p>
        <p style={{ fontSize: 11, color: C.muted, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.6 }}>{label}</p>
      </button>
      {onAdd && (
        <button onClick={e => { e.stopPropagation(); onAdd(); }} style={{ position: 'absolute', top: 12, right: 12, display: 'flex', alignItems: 'center', gap: 3, background: color + '18', border: 'none', borderRadius: 8, padding: '4px 10px', fontSize: 11, fontWeight: 700, color, cursor: 'pointer' }}>
          <Plus size={11} /> Add
        </button>
      )}
    </div>
  );
}
