import { useState, useEffect, useRef } from 'react';
import { CalendarDays, Plus, Pencil, Pill, FileText, CalendarPlus, UserPlus, Activity, MessageSquare, Users } from 'lucide-react';
import { C, card } from '../theme';
import { residentFacts, FamilyContactLine } from './ResidentFacts';
import { CareLevelTags } from './CareLevels';
import { SAMPLE_BADGE_STYLE } from '../sampleData';

export function rColor(id, recipients) {
  const idx = recipients.findIndex(r => r.id === id);
  const palette = [C.rose, C.primary, '#3a8a5c', '#7a4a90', '#c07030', '#2a6090'];
  return palette[idx % palette.length] || C.primary;
}
export function calcAge(birthdate) {
  if (!birthdate) return null;
  const today = new Date();
  const bd = new Date(birthdate + 'T00:00:00');
  let age = today.getFullYear() - bd.getFullYear();
  const m = today.getMonth() - bd.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < bd.getDate())) age--;
  return age;
}
export function initials(name) { return name.split(' ').map(n => n[0]).join('').slice(0, 2); }
export function fmtDate(d) {
  const dt = new Date(d + 'T00:00:00');
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', weekday: 'short' });
}
export function apptMs(a) {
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

const ADD_ACTIONS = [
  { type: 'note',     icon: FileText,      label: 'Add a note' },
  { type: 'event',    icon: CalendarPlus,  label: 'Add an event' },
  { type: 'team',     icon: UserPlus,      label: 'Add care team member' },
  { type: 'change',   icon: Activity,      label: 'Log a change' },
  { type: 'guidance', icon: MessageSquare, label: 'Get guidance' },
];

export function MemberAvatar({ name, uid, size = 24, fontSize = 10 }) {
  let hue = 0;
  for (let i = 0; i < (uid || '').length; i++) hue = (hue * 31 + (uid || '').charCodeAt(i)) % 360;
  const bg = `hsl(${hue}, 55%, 88%)`;
  const fg = `hsl(${hue}, 55%, 32%)`;
  const ini = (name || '?').split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase();
  return <div title={name} style={{ width: size, height: size, borderRadius: '50%', background: bg, color: fg, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize, fontWeight: 800, flexShrink: 0 }}>{ini}</div>;
}

// One person, with their next appointment, medications and to-dos
export default function RecipientCard({ r, recipients, appointments, logistics, orgMembers = [], readOnly = false, business = false, onNavigate, onAdd }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);
  useEffect(() => {
    if (!menuOpen) return;
    const close = e => { if (!menuRef.current?.contains(e.target)) setMenuOpen(false); };
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, [menuOpen]);

  const col = rColor(r.id, recipients);
  const nextAppt = [...appointments]
    .filter(a => a.recipientId === r.id && apptMs(a) >= Date.now())
    .sort((a, b) => apptMs(a) - apptMs(b))[0];
  const topTodos = logistics.filter(l => l.recipientId === r.id && !l.completed).slice(0, 3);
  const medCount = (r.medications || []).length;
  const assignedMembers = orgMembers.length > 0
    ? (r.assignedTo || []).map(uid => orgMembers.find(m => m.uid === uid)).filter(Boolean)
    : [];
  return (
    <div style={{ ...card, padding: 0, display: 'flex', flexDirection: 'column', position: 'relative' }}>
      {/* Header */}
      <button onClick={() => onNavigate('care', r.id)}
        style={{ display: 'flex', alignItems: 'center', gap: 14, padding: 16, background: col + '10', border: 'none', cursor: 'pointer', textAlign: 'left', borderRadius: `${card.borderRadius}px ${card.borderRadius}px 0 0` }}
        onMouseEnter={e => e.currentTarget.style.background = col + '1e'}
        onMouseLeave={e => e.currentTarget.style.background = col + '10'}>
        {r.photo
          ? <div style={{ width: 65, height: 65, borderRadius: 14, overflow: 'hidden', flexShrink: 0 }}><img src={r.photo} alt={r.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /></div>
          : <div style={{ width: 65, height: 65, borderRadius: 14, background: col, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 20, fontWeight: 800, flexShrink: 0 }}>{initials(r.name)}</div>
        }
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flexWrap: 'wrap' }}>
            <p style={{ fontSize: 16, fontWeight: 700, color: C.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.nickname || r.name.split(' ')[0]}</p>
            {r.isSample && <span style={SAMPLE_BADGE_STYLE}>Sample</span>}
          </div>
          <p style={{ fontSize: 13, color: C.muted, marginTop: 2 }}>{r.name}</p>
          {business && <p style={{ fontSize: 13, color: C.text, fontWeight: 600, marginTop: 2 }}>{residentFacts(r)}</p>}
          {(calcAge(r.birthdate) ?? r.age) ? <p style={{ fontSize: 12, color: col, fontWeight: 600, marginTop: 2 }}>Age {calcAge(r.birthdate) ?? r.age}</p> : null}
          {r.careLevels?.length > 0 && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}><CareLevelTags levels={r.careLevels} /></div>}
          {/* Assigned caregivers */}
          {assignedMembers.length > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 6, flexWrap: 'wrap' }}>
              <Users size={11} color={C.mutedLight} />
              {assignedMembers.slice(0, 4).map(m => (
                <MemberAvatar key={m.uid} name={m.name || m.email} uid={m.uid} size={20} fontSize={8} />
              ))}
              {assignedMembers.length > 4 && <span style={{ fontSize: 11, color: C.mutedLight }}>+{assignedMembers.length - 4}</span>}
            </div>
          )}
        </div>
      </button>

      {/* Body */}
      <div style={{ display: 'flex', flexDirection: 'column', padding: 16, gap: 12, flex: 1 }}>
        {business && <FamilyContactLine r={r} callable />}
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
      {!readOnly && (
        <div style={{ padding: '0 16px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <button onClick={() => onNavigate('care', r.id)} style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 'none', cursor: 'pointer', padding: 0, fontSize: 13, fontWeight: 600, color: C.muted }}>
            <Pencil size={12} /> Edit details
          </button>
          <div ref={menuRef} style={{ position: 'relative' }}>
            <button
              onClick={() => setMenuOpen(o => !o)}
              style={{ display: 'flex', alignItems: 'center', gap: 5, background: C.roseDark, border: 'none', borderRadius: 8, padding: '6px 12px', fontSize: 12, fontWeight: 700, color: '#fff', cursor: 'pointer' }}>
              <Plus size={12} /> Add
            </button>
            {menuOpen && (
              <div style={{ position: 'absolute', bottom: 'calc(100% + 6px)', right: 0, background: '#fff', borderRadius: 12, boxShadow: '0 4px 20px rgba(0,0,0,0.13)', border: `1px solid ${C.border}`, padding: 6, zIndex: 200, minWidth: 200 }}>
                {ADD_ACTIONS.map(({ type, icon: Icon, label }) => (
                  <button key={type} onClick={() => { setMenuOpen(false); onAdd(type); }}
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
      )}
    </div>
  );
}
