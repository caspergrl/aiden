import { useState, useEffect } from 'react';
import { CalendarDays, ChevronRight, Plus, AlertCircle, Pencil, Pill, FileText, CalendarPlus, UserPlus, Activity, MessageSquare, X, Users, Clock } from 'lucide-react';
import { collection, query, orderBy, limit, getDocs } from 'firebase/firestore';
import { db } from '../../firebase';
import AppointmentModal from '../../components/AppointmentModal';
import { C, serif, shadow, shadowSm, radius } from '../../theme';
import { INSURANCE_INFO } from '../../data';
import { SAMPLE_BADGE_STYLE } from '../../sampleData';
import { AddRecipientModal, CareTeamMemberModal, AddChangeModal } from './Care';
import EmptyState from '../../components/EmptyState';
import { useAuth } from '../../App';

function rColor(id, recipients) {
  const idx = recipients.findIndex(r => r.id === id);
  const palette = [C.rose, C.primary, '#3a8a5c', '#7a4a90', '#c07030', '#2a6090'];
  return palette[idx % palette.length] || C.primary;
}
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
function relativeTime(ts) {
  if (!ts) return '';
  const ms = ts?.toDate ? ts.toDate().getTime() : new Date(ts).getTime();
  const diff = Date.now() - ms;
  const mins = Math.floor(diff / 60000);
  if (mins < 1)  return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24)  return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

const ADD_ACTIONS = [
  { type: 'note',     icon: FileText,      label: 'Add a note' },
  { type: 'event',    icon: CalendarPlus,  label: 'Add an event' },
  { type: 'team',     icon: UserPlus,      label: 'Add care team member' },
  { type: 'change',   icon: Activity,      label: 'Log a change' },
  { type: 'guidance', icon: MessageSquare, label: 'Get guidance' },
];

const ACTION_COLOR = { added: '#3a8a5c', updated: '#2a6090', deleted: '#b04040', assigned: '#7a4a90' };
const ENTITY_LABEL = { recipient: 'care recipient', appointment: 'appointment', doctor: 'care team member', careChange: 'care change', handoffNote: 'handoff note' };

function MemberAvatar({ name, uid, size = 24, fontSize = 10 }) {
  let hue = 0;
  for (let i = 0; i < (uid || '').length; i++) hue = (hue * 31 + (uid || '').charCodeAt(i)) % 360;
  const bg = `hsl(${hue}, 55%, 88%)`;
  const fg = `hsl(${hue}, 55%, 32%)`;
  const ini = (name || '?').split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase();
  return <div title={name} style={{ width: size, height: size, borderRadius: '50%', background: bg, color: fg, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize, fontWeight: 800, flexShrink: 0 }}>{ini}</div>;
}

// ── Org header stats strip ───────────────────────────────────────────────────
function OrgStatsStrip({ org, recipients, appointments, orgMembers, onNavigate }) {
  const now = Date.now();
  const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
  const todayEnd   = new Date(); todayEnd.setHours(23, 59, 59, 999);
  const todayAppts = appointments.filter(a => {
    const ms = apptMs(a);
    return ms >= todayStart.getTime() && ms <= todayEnd.getTime();
  });
  const weekEnd = new Date(todayStart); weekEnd.setDate(weekEnd.getDate() + 7);
  const weekAppts = appointments.filter(a => {
    const ms = apptMs(a);
    return ms >= now && ms < weekEnd.getTime();
  });

  const stats = [
    { label: 'Recipients', value: recipients.length, color: C.rose,    onClick: () => onNavigate('care') },
    { label: 'Today',      value: todayAppts.length, color: C.primary, onClick: () => onNavigate('calendar'), sublabel: 'appointments' },
    { label: 'This week',  value: weekAppts.length,  color: '#3a8a5c', onClick: () => onNavigate('calendar'), sublabel: 'appointments' },
    { label: 'Team',       value: orgMembers.length, color: '#7a4a90', onClick: () => {}, sublabel: 'members' },
  ];

  return (
    <div style={{ background: `linear-gradient(135deg, ${C.rose}12 0%, ${C.primary}10 100%)`, borderRadius: 20, padding: '20px 24px', marginBottom: 24, border: `1px solid ${C.border}20` }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 16 }}>
        <h2 style={{ fontFamily: serif, fontSize: 20, fontWeight: 700, color: C.text, margin: 0 }}>{org?.name || 'Your team'}</h2>
        <span style={{ fontSize: 12, color: C.muted }}>·</span>
        <span style={{ fontSize: 13, color: C.muted }}>{todayStr()}</span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12 }}>
        {stats.map(s => (
          <button key={s.label} onClick={s.onClick}
            style={{ background: 'rgba(255,255,255,0.75)', border: 'none', borderRadius: 14, padding: '14px 16px', textAlign: 'left', cursor: s.onClick ? 'pointer' : 'default' }}
            onMouseEnter={e => { if (s.onClick) e.currentTarget.style.background = 'rgba(255,255,255,0.95)'; }}
            onMouseLeave={e => e.currentTarget.style.background = 'rgba(255,255,255,0.75)'}>
            <p style={{ fontSize: 28, fontWeight: 900, color: s.color, margin: 0, letterSpacing: -1, lineHeight: 1 }}>{s.value}</p>
            <p style={{ fontSize: 11, fontWeight: 700, color: C.muted, textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 4 }}>{s.label}</p>
            {s.sublabel && <p style={{ fontSize: 11, color: C.mutedLight, margin: 0 }}>{s.sublabel}</p>}
          </button>
        ))}
      </div>
    </div>
  );
}

// ── Today's schedule ─────────────────────────────────────────────────────────
function TodaySchedule({ appointments, recipients, onNavigate }) {
  const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
  const todayEnd   = new Date(); todayEnd.setHours(23, 59, 59, 999);
  const todays = appointments
    .filter(a => { const ms = apptMs(a); return ms >= todayStart.getTime() && ms <= todayEnd.getTime(); })
    .sort((a, b) => apptMs(a) - apptMs(b));

  if (todays.length === 0) return null;

  return (
    <div style={{ background: '#fff', borderRadius: radius.lg, padding: '20px 24px', marginBottom: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
        <p style={{ fontSize: 15, fontWeight: 700, color: C.text, display: 'flex', alignItems: 'center', gap: 8 }}>
          <Clock size={15} color={C.primary} /> Today's schedule
        </p>
        <button onClick={() => onNavigate('calendar')} style={{ fontSize: 12, color: C.primary, background: 'none', border: 'none', cursor: 'pointer', fontWeight: 600 }}>View calendar →</button>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {todays.map(a => {
          const r = recipients.find(r => r.id === a.recipientId);
          const col = r ? rColor(r.id, recipients) : C.primary;
          return (
            <button key={a.id} onClick={() => onNavigate('calendar')}
              style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px', background: col + '0c', borderRadius: 12, border: `1px solid ${col}20`, cursor: 'pointer', textAlign: 'left' }}>
              <div style={{ width: 36, height: 36, borderRadius: 10, background: col + '20', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <CalendarDays size={16} color={col} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{ fontSize: 13, fontWeight: 700, color: C.text, margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.title || 'Appointment'}</p>
                <p style={{ fontSize: 12, color: C.muted, margin: 0 }}>{a.time || ''}{r ? ` · ${r.nickname || r.name.split(' ')[0]}` : ''}</p>
              </div>
              <ChevronRight size={14} color={C.border} style={{ flexShrink: 0 }} />
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ── Mini recent activity ─────────────────────────────────────────────────────
function RecentActivity({ org, orgMembers, onNavigate }) {
  const [items, setItems] = useState([]);

  useEffect(() => {
    if (!org?.id) return;
    getDocs(query(collection(db, 'organizations', org.id, 'activity'), orderBy('createdAt', 'desc'), limit(5)))
      .then(snap => setItems(snap.docs.map(d => ({ id: d.id, ...d.data() }))))
      .catch(() => {});
  }, [org?.id]);

  if (items.length === 0) return null;

  return (
    <div style={{ background: '#fff', borderRadius: radius.lg, padding: '20px 24px', marginBottom: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
        <p style={{ fontSize: 15, fontWeight: 700, color: C.text, display: 'flex', alignItems: 'center', gap: 8 }}>
          <Activity size={15} color={C.muted} /> Recent activity
        </p>
        <button onClick={() => onNavigate('activity')} style={{ fontSize: 12, color: C.primary, background: 'none', border: 'none', cursor: 'pointer', fontWeight: 600 }}>View all →</button>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        {items.map(item => {
          const color = ACTION_COLOR[item.action] || C.muted;
          const entity = ENTITY_LABEL[item.entityType] || item.entityType;
          return (
            <div key={item.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', borderBottom: `1px solid ${C.border}15` }}>
              <MemberAvatar name={item.userName} uid={item.uid} size={28} fontSize={10} />
              <p style={{ fontSize: 13, color: C.text, flex: 1, margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                <span style={{ fontWeight: 700 }}>{item.userName}</span>
                {' '}<span style={{ color, fontWeight: 600 }}>{item.action}</span>
                {' '}<span>{entity}</span>
                {item.entityName ? <span style={{ color: C.muted }}> — {item.entityName}</span> : null}
              </p>
              <span style={{ fontSize: 11, color: C.mutedLight, flexShrink: 0 }}>{relativeTime(item.createdAt)}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function Home({ recipients, appointments, logistics, onNavigate, onAddRecipient, onAddAppointment, onUpdateAppointment, onDeleteAppointment, onUpdateRecipient, onAddChange, onAddDoctor, doctors, changes = [], orgMembers = [], orgRole = null }) {
  const { org, profile } = useAuth();
  const [activeAppt, setActiveAppt] = useState(null);
  const [showAddRecipient, setShowAddRecipient] = useState(false);
  const [qa, setQa] = useState(null);
  const [openDropdown, setOpenDropdown] = useState(null);
  const pending = logistics.filter(l => !l.completed).length;
  const now = Date.now();

  // For org caregivers, default to their assigned recipients
  const isViewer = orgRole === 'viewer';
  const isCaregiverOrBelow = org && !['owner', 'admin'].includes(orgRole);
  const myRecipients = isCaregiverOrBelow
    ? recipients.filter(r => (r.assignedTo || []).includes(profile?.uid || ''))
    : recipients;
  // Fall back to all if none are assigned yet
  const displayRecipients = (myRecipients.length > 0 || !isCaregiverOrBelow) ? myRecipients : recipients;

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

      {/* ── Org header or personal greeting ──────────────────────────────── */}
      {org ? (
        <OrgStatsStrip org={org} recipients={recipients} appointments={appointments} orgMembers={orgMembers} onNavigate={onNavigate} />
      ) : (
        <>
          <p style={{ fontSize: 13, color: C.mutedLight, marginBottom: 6 }}>{todayStr()}</p>
          <h1 style={{ fontFamily: serif, fontSize: 36, fontWeight: 600, color: C.text, marginBottom: 32, letterSpacing: -0.5 }}>
            {getGreeting()}
          </h1>
        </>
      )}

      {/* Alert */}
      {pending > 0 && (
        <button onClick={() => onNavigate('todo')} style={{ width: '100%', background: '#fff', borderRadius: 12, padding: '14px 18px', marginBottom: 24, display: 'flex', gap: 12, alignItems: 'center', cursor: 'pointer', textAlign: 'left', boxShadow: '0 1px 2px rgba(0,0,0,0.05)', border: 'none' }}>
          <AlertCircle size={18} color={C.coral} style={{ flexShrink: 0 }} />
          <div style={{ flex: 1 }}>
            <p style={{ fontSize: 14, fontWeight: 700, color: '#7a3a34' }}>{pending} logistics items need your attention</p>
            <p style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>HIPAA forms, Power of Attorney, financial access, and more.</p>
          </div>
          <ChevronRight size={16} color={C.coral} style={{ flexShrink: 0 }} />
        </button>
      )}

      {/* ── Today's schedule (org only) ───────────────────────────────────── */}
      {org && <TodaySchedule appointments={appointments} recipients={recipients} onNavigate={onNavigate} />}

      {/* Care recipients */}
      <div style={{ background: '#fff', borderRadius: radius.lg, overflow: 'hidden' }}>
        <div style={{ padding: '20px 24px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <p style={{ fontSize: 15, fontWeight: 600, color: C.text }}>
            {org
              ? (isCaregiverOrBelow && myRecipients.length > 0 ? 'My Assigned Recipients' : 'All Recipients')
              : 'People I\'m Caring For'}
          </p>
          {!isViewer && (
            <button onClick={() => setShowAddRecipient(true)} style={{ display: 'flex', alignItems: 'center', gap: 4, background: '#f0ece8', border: 'none', borderRadius: 8, padding: '5px 12px', fontSize: 12, fontWeight: 500, color: C.muted, cursor: 'pointer' }}>
              <Plus size={12} /> Add care recipient
            </button>
          )}
        </div>
        {displayRecipients.length === 0 && (
          <EmptyState
            art="people"
            title="Who are you caring for?"
            body="Add the people in your care — a parent, sibling, partner, or anyone you support. Your home screen will show their next appointments, to-dos and medications."
            actionLabel={isViewer ? null : 'Add your first care recipient'}
            onAction={isViewer ? null : () => setShowAddRecipient(true)}
            style={{ padding: '16px 24px 40px' }}
          />
        )}
        {displayRecipients.length > 0 && (
          <div style={{ display: 'grid', gridTemplateColumns: displayRecipients.length === 1 ? '1fr' : 'repeat(2, 1fr)', gap: 20, padding: '24px' }}>
            {displayRecipients.map((r) => {
              const col = rColor(r.id, recipients);
              const nextAppt = [...appointments]
                .filter(a => a.recipientId === r.id && apptMs(a) >= now)
                .sort((a, b) => apptMs(a) - apptMs(b))[0];
              const topTodos = logistics.filter(l => l.recipientId === r.id && !l.completed).slice(0, 3);
              const medCount = (r.medications || []).length;
              const assignedMembers = orgMembers.length > 0
                ? (r.assignedTo || []).map(uid => orgMembers.find(m => m.uid === uid)).filter(Boolean)
                : [];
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
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flexWrap: 'wrap' }}>
                        <p style={{ fontSize: 16, fontWeight: 700, color: C.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.nickname || r.name.split(' ')[0]}</p>
                        {r.isSample && <span style={SAMPLE_BADGE_STYLE}>Sample</span>}
                      </div>
                      <p style={{ fontSize: 13, color: C.muted, marginTop: 2 }}>{r.name}</p>
                      {(calcAge(r.birthdate) ?? r.age) ? <p style={{ fontSize: 12, color: col, fontWeight: 600, marginTop: 2 }}>Age {calcAge(r.birthdate) ?? r.age}</p> : null}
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
                  {!isViewer && (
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
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ── Recent activity (org only) ────────────────────────────────────── */}
      {org && <div style={{ marginTop: 20 }}><RecentActivity org={org} orgMembers={orgMembers} onNavigate={onNavigate} /></div>}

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
