import { useState, useEffect } from 'react';
import { CalendarDays, ChevronRight, Plus, Activity, Clock } from 'lucide-react';
import { collection, query, orderBy, limit, getDocs } from 'firebase/firestore';
import { db } from '../../firebase';
import AppointmentModal from '../../components/AppointmentModal';
import RecipientCard, { MemberAvatar, apptMs, rColor } from '../../components/RecipientCard';
import TodoAlert from '../../components/TodoAlert';
import QuickAdd from './QuickAdd';
import { C, serif, shadow, shadowSm, radius, card } from '../../theme';
import { AddRecipientModal } from './Care';
import NoResidents from '../../components/NoResidents';
import ImportRecipientsModal from './ImportRecipientsModal';
import { RecipientSearch, NoSearchResults, matchesRecipient } from '../../components/RecipientSearch';
import { CareLevelFilter } from '../../components/CareLevels';
import { hasCareLevel } from '../../careLevels';
import { useAuth } from '../../App';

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

const ACTION_COLOR = { added: '#3a8a5c', updated: '#2a6090', deleted: '#b04040', assigned: '#7a4a90' };
const ENTITY_LABEL = { recipient: 'care recipient', appointment: 'appointment', doctor: 'care team member', careChange: 'care change', handoffNote: 'handoff note' };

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
    <div style={{ ...card, marginBottom: 16 }}>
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
function RecentActivity({ org, onViewAll }) {
  const [items, setItems] = useState([]);

  useEffect(() => {
    if (!org?.id) return;
    getDocs(query(collection(db, 'organizations', org.id, 'activity'), orderBy('createdAt', 'desc'), limit(5)))
      .then(snap => setItems(snap.docs.map(d => ({ id: d.id, ...d.data() }))))
      .catch(() => {});
  }, [org?.id]);

  if (items.length === 0) return null;

  return (
    <div style={{ ...card, marginBottom: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
        <p style={{ fontSize: 15, fontWeight: 700, color: C.text, display: 'flex', alignItems: 'center', gap: 8 }}>
          <Activity size={15} color={C.muted} /> Recent activity
        </p>
        {onViewAll && <button onClick={onViewAll} style={{ fontSize: 12, color: C.primary, background: 'none', border: 'none', cursor: 'pointer', fontWeight: 600 }}>View all →</button>}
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

// Business accounts only. Personal accounts get the merged Care page (FamilyCare).
export default function Home({ recipients, appointments, logistics, onNavigate, onAddRecipient, onCreateRecipient, onAddAppointment, onUpdateAppointment, onDeleteAppointment, onUpdateRecipient, onAddChange, onAddDoctor, onLinkPhysicians, doctors, changes = [], orgMembers = [], orgRole = null }) {
  const { org, profile } = useAuth();
  const [activeAppt, setActiveAppt] = useState(null);
  const [showAddRecipient, setShowAddRecipient] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const noResidents = recipients.every(r => r.isSample);
  const [qa, setQa] = useState(null);
  const pending = logistics.filter(l => !l.completed).length;

  // For org caregivers, default to their assigned recipients
  const isViewer = orgRole === 'viewer';
  const isCaregiverOrBelow = org && !['owner', 'admin'].includes(orgRole);
  const myRecipients = isCaregiverOrBelow
    ? recipients.filter(r => (r.assignedTo || []).includes(profile?.uid || ''))
    : recipients;
  // Fall back to all if none are assigned yet
  const displayRecipients = (myRecipients.length > 0 || !isCaregiverOrBelow) ? myRecipients : recipients;
  const [searchQuery, setSearchQuery] = useState('');
  const [careLevels, setCareLevels] = useState([]);
  const shownRecipients = noResidents ? displayRecipients
    : displayRecipients.filter(r => hasCareLevel(r, careLevels) && matchesRecipient(r, searchQuery, org ? doctors : []));

  function handleAction(type, recipient) {
    if (type === 'guidance') { onNavigate('chat'); return; }
    setQa({ type, recipient });
  }
  function closeQa() { setQa(null); }

  return (
    <div className="page-body">
      {showAddRecipient && (
        <AddRecipientModal
          onClose={() => setShowAddRecipient(false)}
          onAdd={onCreateRecipient}
          doctors={doctors} orgMembers={orgMembers} orgRole={orgRole}
        />
      )}

      {showImport && (
        <ImportRecipientsModal
          onClose={() => setShowImport(false)}
          onImport={r => onAddRecipient(r)}
          onUpdate={(id, data) => onUpdateRecipient(id, data)}
          existingRecipients={recipients.filter(r => !r.isSample)}
          doctors={doctors}
          onLinkPhysicians={onLinkPhysicians}
        />
      )}

      <QuickAdd action={qa} recipients={recipients} doctors={doctors} onClose={closeQa}
        onUpdateRecipient={onUpdateRecipient} onAddAppointment={onAddAppointment} onAddDoctor={onAddDoctor} onAddChange={onAddChange} />

      <OrgStatsStrip org={org} recipients={recipients} appointments={appointments} orgMembers={orgMembers} onNavigate={onNavigate} />

      <TodoAlert count={pending} onClick={() => onNavigate('todo')} />

      {/* ── Today's schedule (org only) ───────────────────────────────────── */}
      {org && <TodaySchedule appointments={appointments} recipients={recipients} onNavigate={onNavigate} />}

      {/* Care recipients */}
      <div>
        <div style={{ marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <p style={{ fontSize: 15, fontWeight: 600, color: C.text }}>
            {isCaregiverOrBelow && myRecipients.length > 0 ? 'My Assigned Recipients' : 'All Recipients'}
          </p>
          {!isViewer && !noResidents && (
            <button onClick={() => setShowAddRecipient(true)} style={{ display: 'flex', alignItems: 'center', gap: 4, background: '#f0ece8', border: 'none', borderRadius: 8, padding: '5px 12px', fontSize: 12, fontWeight: 500, color: C.muted, cursor: 'pointer' }}>
              <Plus size={12} /> Add care recipient
            </button>
          )}
        </div>
        {noResidents && (
          <div style={{ ...card, marginBottom: 16 }}><NoResidents
            onUpload={isViewer ? null : () => setShowImport(true)}
            onAdd={() => setShowAddRecipient(true)}
            style={{ padding: '16px 8px 24px' }}
          /></div>
        )}
        {!noResidents && <RecipientSearch value={searchQuery} onChange={setSearchQuery} business={!!org} />}
        {org && !noResidents && <CareLevelFilter residents={displayRecipients} selected={careLevels} onChange={setCareLevels} />}
        {(searchQuery.trim() || careLevels.length > 0) && shownRecipients.length === 0 && <NoSearchResults query={searchQuery} business={!!org} careLevels={careLevels} />}
        {shownRecipients.length > 0 && (
          <div style={{ display: 'grid', gridTemplateColumns: shownRecipients.length === 1 && displayRecipients.length === 1 ? '1fr' : 'repeat(auto-fill, minmax(min(100%, 320px), 1fr))', gap: 16 }}>
            {shownRecipients.map(r => (
              <RecipientCard key={r.id} r={r} recipients={recipients} appointments={appointments} logistics={logistics}
                orgMembers={orgMembers} readOnly={isViewer} business={!!org} onNavigate={onNavigate} onAdd={type => handleAction(type, r)} />
            ))}
          </div>
        )}
      </div>

      {/* ── Recent activity (org only) ────────────────────────────────────── */}
      {org && <div style={{ marginTop: 20 }}><RecentActivity org={org} onViewAll={isCaregiverOrBelow ? null : () => onNavigate('reports?tab=activity')} /></div>}

      {activeAppt && (
        <AppointmentModal
          appt={activeAppt}
          recipients={recipients}
          doctors={doctors}
          onUpdate={onUpdateAppointment}
          onDelete={onDeleteAppointment}
          onClose={() => setActiveAppt(null)}
        />
      )}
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
