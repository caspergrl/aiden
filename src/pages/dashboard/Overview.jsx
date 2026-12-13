import { useState, useEffect } from 'react';
import { collection, query, orderBy, limit, getDocs } from 'firebase/firestore';
import { db } from '../../firebase';
import { useAuth } from '../../App';
import { C, serif } from '../../theme';
import {
  Users, CalendarDays, ClipboardCheck, Activity,
  TrendingUp, AlertCircle, ChevronRight, Clock,
} from 'lucide-react';
import { RoleBadge } from '../Org';

// ── Helpers ───────────────────────────────────────────────────────────────────
function relativeTime(ts) {
  if (!ts) return '';
  const ms = ts?.toDate ? ts.toDate().getTime() : new Date(ts).getTime();
  const diff = Date.now() - ms;
  const mins = Math.floor(diff / 60000);
  if (mins < 1)  return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24)  return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days === 1) return 'yesterday';
  if (days < 7)  return `${days}d ago`;
  return ts?.toDate
    ? ts.toDate().toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
    : new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function isToday(ts) {
  if (!ts) return false;
  const d = ts?.toDate ? ts.toDate() : new Date(ts);
  const n = new Date();
  return d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate();
}

function isThisWeek(ts) {
  if (!ts) return false;
  const d   = ts?.toDate ? ts.toDate() : new Date(ts);
  const now = new Date();
  const startOfWeek = new Date(now);
  startOfWeek.setDate(now.getDate() - now.getDay());
  startOfWeek.setHours(0, 0, 0, 0);
  return d >= startOfWeek;
}

function inNextDays(dateStr, days) {
  if (!dateStr) return false;
  const d   = new Date(dateStr);
  const now = new Date();
  const end = new Date();
  end.setDate(now.getDate() + days);
  return d >= now && d <= end;
}

// ── Sub-components ────────────────────────────────────────────────────────────
function StatTile({ icon: Icon, label, value, sub, accent }) {
  return (
    <div style={{ background: '#fff', borderRadius: 16, border: `1px solid ${C.border}`, padding: '20px 22px', flex: 1, minWidth: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
        <div style={{ width: 32, height: 32, borderRadius: 9, background: accent + '18', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <Icon size={16} color={accent} />
        </div>
        <span style={{ fontSize: 11, fontWeight: 800, color: C.mutedLight, letterSpacing: 0.7, textTransform: 'uppercase' }}>{label}</span>
      </div>
      <p style={{ fontSize: 32, fontWeight: 800, color: C.text, margin: 0, letterSpacing: -1 }}>{value}</p>
      {sub && <p style={{ fontSize: 12, color: C.muted, marginTop: 4 }}>{sub}</p>}
    </div>
  );
}

function MemberAvatar({ name, uid, size = 32 }) {
  let hue = 0;
  for (let i = 0; i < (uid || '').length; i++) hue = (hue * 31 + (uid || '').charCodeAt(i)) % 360;
  const bg = `hsl(${hue},55%,88%)`;
  const fg = `hsl(${hue},55%,32%)`;
  const initials = (name || '?').split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase();
  return (
    <div style={{ width: size, height: size, borderRadius: '50%', background: bg, color: fg, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: size * 0.36, fontWeight: 800, flexShrink: 0 }}>
      {initials}
    </div>
  );
}

const ACTION_COLOR = { added: '#3a8a5c', updated: '#2a6090', deleted: '#b04040', assigned: '#7a4a90', acknowledged: '#3a8a5c', viewed: '#2a6090' };
const ENTITY_LABEL = { recipient: 'resident', appointment: 'appointment', doctor: 'care team member', careChange: 'care change', handoffNote: 'handoff note' };

function ActivityRow({ item }) {
  return (
    <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '10px 0', borderBottom: `1px solid ${C.border}20` }}>
      <MemberAvatar name={item.userName} uid={item.uid} size={28} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{ fontSize: 13, color: C.text, margin: 0, lineHeight: 1.45 }}>
          <span style={{ fontWeight: 700 }}>{item.userName || 'Someone'}</span>
          {' '}
          <span style={{ color: ACTION_COLOR[item.action] || C.muted, fontWeight: 600 }}>{item.action}</span>
          {' '}{ENTITY_LABEL[item.entityType] || item.entityType}
          {item.entityName ? <span style={{ color: C.muted }}> — <strong style={{ color: C.text }}>{item.entityName}</strong></span> : null}
          {item.recipientName ? <span style={{ color: C.mutedLight }}> ({item.recipientName})</span> : null}
        </p>
        <p style={{ fontSize: 11, color: C.mutedLight, margin: '2px 0 0' }}>{relativeTime(item.createdAt)}</p>
      </div>
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────
export default function Overview({
  recipients = [],
  appointments = [],
  handoffNotes = [],
  changes = [],
  orgMembers = [],
}) {
  const { org } = useAuth();
  const [activity, setActivity] = useState([]);
  const [loadingActivity, setLoadingActivity] = useState(true);

  useEffect(() => {
    if (!org?.id) return;
    setLoadingActivity(true);
    getDocs(query(
      collection(db, 'organizations', org.id, 'activity'),
      orderBy('createdAt', 'desc'),
      limit(30),
    )).then(snap => {
      setActivity(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    }).catch(() => {}).finally(() => setLoadingActivity(false));
  }, [org?.id]);

  // ── Derived stats ─────────────────────────────────────────────────────────
  const todayChanges    = changes.filter(c => isToday(c.date || c.createdAt));
  const weekChanges     = changes.filter(c => isThisWeek(c.date || c.createdAt));
  const upcomingAppts   = appointments
    .filter(a => inNextDays(a.date, 7))
    .sort((a, b) => new Date(a.date) - new Date(b.date));
  const recentHandoffs  = [...handoffNotes]
    .sort((a, b) => {
      const ta = a.createdAt?.toDate ? a.createdAt.toDate() : new Date(a.createdAt || 0);
      const tb = b.createdAt?.toDate ? b.createdAt.toDate() : new Date(b.createdAt || 0);
      return tb - ta;
    }).slice(0, 4);

  // Last activity time per member
  const memberLastActive = {};
  activity.forEach(item => {
    if (!memberLastActive[item.uid]) memberLastActive[item.uid] = item.createdAt;
  });

  // Members sorted by last active (most recent first)
  const sortedMembers = [...orgMembers].sort((a, b) => {
    const ta = memberLastActive[a.uid]?.toDate ? memberLastActive[a.uid].toDate().getTime() : 0;
    const tb = memberLastActive[b.uid]?.toDate ? memberLastActive[b.uid].toDate().getTime() : 0;
    return tb - ta;
  });

  return (
    <div className="page-body">
      {/* Header */}
      <div style={{ marginBottom: 28 }}>
        <h1 style={{ fontFamily: serif, fontSize: 32, fontWeight: 600, color: C.text, letterSpacing: -0.5 }}>Overview</h1>
        <p style={{ fontSize: 14, color: C.muted, marginTop: 4 }}>{org?.name} · {new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</p>
      </div>

      {/* Stat tiles */}
      <div style={{ display: 'flex', gap: 12, marginBottom: 24, flexWrap: 'wrap' }}>
        <StatTile
          icon={Users}
          label="Residents"
          value={recipients.length}
          sub={`${recipients.filter(r => !r.isSample).length} active`}
          accent={C.primary}
        />
        <StatTile
          icon={Activity}
          label="Changes today"
          value={todayChanges.length}
          sub={`${weekChanges.length} this week`}
          accent="#3a8a5c"
        />
        <StatTile
          icon={CalendarDays}
          label="Upcoming appts"
          value={upcomingAppts.length}
          sub="next 7 days"
          accent="#c06060"
        />
        <StatTile
          icon={ClipboardCheck}
          label="Team members"
          value={orgMembers.length}
          sub={`${orgMembers.filter(m => memberLastActive[m.uid]).length} active today`}
          accent="#7a5090"
        />
      </div>

      {/* Main two-column layout */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 360px', gap: 20, alignItems: 'start' }}>

        {/* Left: Activity feed */}
        <div>
          <div style={{ background: '#fff', borderRadius: 20, border: `1px solid ${C.border}`, padding: '20px 24px', marginBottom: 20 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
              <Activity size={16} color={C.primary} />
              <h2 style={{ fontSize: 15, fontWeight: 800, color: C.text }}>Recent activity</h2>
            </div>
            {loadingActivity ? (
              <p style={{ fontSize: 13, color: C.mutedLight, padding: '12px 0' }}>Loading…</p>
            ) : activity.length === 0 ? (
              <p style={{ fontSize: 13, color: C.mutedLight, padding: '12px 0' }}>No activity yet. Changes logged by your team will appear here.</p>
            ) : (
              <>
                {activity.slice(0, 15).map(item => <ActivityRow key={item.id} item={item} />)}
                {activity.length > 15 && (
                  <a href="/activity" style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 13, fontWeight: 600, color: C.primary, textDecoration: 'none', marginTop: 12 }}>
                    View full activity log <ChevronRight size={13} />
                  </a>
                )}
              </>
            )}
          </div>

          {/* Upcoming appointments */}
          <div style={{ background: '#fff', borderRadius: 20, border: `1px solid ${C.border}`, padding: '20px 24px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
              <CalendarDays size={16} color="#c06060" />
              <h2 style={{ fontSize: 15, fontWeight: 800, color: C.text }}>Upcoming appointments</h2>
              <span style={{ marginLeft: 'auto', fontSize: 11, fontWeight: 700, color: C.mutedLight }}>Next 7 days</span>
            </div>
            {upcomingAppts.length === 0 ? (
              <p style={{ fontSize: 13, color: C.mutedLight }}>No appointments in the next 7 days.</p>
            ) : (
              upcomingAppts.slice(0, 8).map((a, i) => {
                const recipient = recipients.find(r => r.id === a.recipientId);
                const d = new Date(a.date);
                return (
                  <div key={a.id || i} style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '10px 0', borderBottom: `1px solid ${C.border}20` }}>
                    <div style={{ width: 42, height: 42, borderRadius: 10, background: '#fdf0ec', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <span style={{ fontSize: 10, fontWeight: 800, color: '#c06060', textTransform: 'uppercase', lineHeight: 1 }}>{d.toLocaleDateString('en-US', { month: 'short' })}</span>
                      <span style={{ fontSize: 16, fontWeight: 800, color: '#c06060', lineHeight: 1.1 }}>{d.getDate()}</span>
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ fontSize: 13, fontWeight: 700, color: C.text, margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.title || a.type || 'Appointment'}</p>
                      {recipient && <p style={{ fontSize: 11, color: C.muted, margin: '2px 0 0' }}>{recipient.nickname || recipient.name}</p>}
                    </div>
                    {a.time && <span style={{ fontSize: 12, color: C.mutedLight, flexShrink: 0 }}>{a.time}</span>}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Team + Handoff notes */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>

          {/* Team */}
          <div style={{ background: '#fff', borderRadius: 20, border: `1px solid ${C.border}`, padding: '20px 24px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
              <Users size={16} color={C.primary} />
              <h2 style={{ fontSize: 15, fontWeight: 800, color: C.text }}>Team</h2>
              <span style={{ marginLeft: 'auto', background: C.bgWarm, border: `1px solid ${C.border}`, borderRadius: 20, padding: '2px 9px', fontSize: 11, fontWeight: 700, color: C.muted }}>{orgMembers.length}</span>
            </div>
            {sortedMembers.length === 0 ? (
              <p style={{ fontSize: 13, color: C.mutedLight }}>No team members yet.</p>
            ) : sortedMembers.map(member => {
              const lastTs   = memberLastActive[member.uid];
              const wasToday = lastTs && isToday(lastTs);
              return (
                <div key={member.uid} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '8px 0', borderBottom: `1px solid ${C.border}20` }}>
                  <MemberAvatar name={member.name} uid={member.uid} size={32} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ fontSize: 13, fontWeight: 700, color: C.text, margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{member.name || member.email}</p>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 2 }}>
                      {wasToday && <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#3a8a5c', flexShrink: 0 }} />}
                      <p style={{ fontSize: 11, color: wasToday ? '#3a8a5c' : C.mutedLight, margin: 0 }}>
                        {lastTs ? relativeTime(lastTs) : 'No activity yet'}
                      </p>
                    </div>
                  </div>
                  <RoleBadge role={member.role} />
                </div>
              );
            })}
            <a href="/org" style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, fontWeight: 600, color: C.primary, textDecoration: 'none', marginTop: 12 }}>
              Manage team <ChevronRight size={12} />
            </a>
          </div>

          {/* Recent handoff notes */}
          <div style={{ background: '#fff', borderRadius: 20, border: `1px solid ${C.border}`, padding: '20px 24px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
              <ClipboardCheck size={16} color="#7a5090" />
              <h2 style={{ fontSize: 15, fontWeight: 800, color: C.text }}>Handoff notes</h2>
            </div>
            {recentHandoffs.length === 0 ? (
              <p style={{ fontSize: 13, color: C.mutedLight }}>No handoff notes yet.</p>
            ) : recentHandoffs.map((note, i) => (
              <div key={note.id || i} style={{ padding: '10px 0', borderBottom: `1px solid ${C.border}20` }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                  <p style={{ fontSize: 13, fontWeight: 700, color: C.text, margin: 0, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{note.title || 'Handoff note'}</p>
                  <span style={{ fontSize: 11, color: C.mutedLight, flexShrink: 0 }}>{relativeTime(note.createdAt)}</span>
                </div>
                {note.authorName && <p style={{ fontSize: 11, color: C.muted, margin: '3px 0 0' }}>{note.authorName}</p>}
                {note.body && <p style={{ fontSize: 12, color: C.muted, margin: '4px 0 0', lineHeight: 1.45, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{note.body}</p>}
              </div>
            ))}
            <a href="/handoff" style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, fontWeight: 600, color: '#7a5090', textDecoration: 'none', marginTop: 12 }}>
              View all handoff notes <ChevronRight size={12} />
            </a>
          </div>

          {/* Residents at a glance */}
          <div style={{ background: '#fff', borderRadius: 20, border: `1px solid ${C.border}`, padding: '20px 24px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
              <TrendingUp size={16} color="#3a8a5c" />
              <h2 style={{ fontSize: 15, fontWeight: 800, color: C.text }}>Residents</h2>
              <span style={{ marginLeft: 'auto', background: C.bgWarm, border: `1px solid ${C.border}`, borderRadius: 20, padding: '2px 9px', fontSize: 11, fontWeight: 700, color: C.muted }}>{recipients.filter(r => !r.isSample).length}</span>
            </div>
            {recipients.filter(r => !r.isSample).length === 0 ? (
              <p style={{ fontSize: 13, color: C.mutedLight }}>No residents yet. Import or add your first resident.</p>
            ) : (
              recipients.filter(r => !r.isSample).slice(0, 6).map((r, i) => {
                const recentChange = changes.filter(c => c.recipientId === r.id).sort((a, b) => {
                  const ta = a.createdAt?.toDate ? a.createdAt.toDate() : new Date(a.createdAt || 0);
                  const tb = b.createdAt?.toDate ? b.createdAt.toDate() : new Date(b.createdAt || 0);
                  return tb - ta;
                })[0];
                return (
                  <div key={r.id || i} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '8px 0', borderBottom: `1px solid ${C.border}20` }}>
                    <div style={{ width: 32, height: 32, borderRadius: '50%', background: C.roseLight, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <span style={{ fontSize: 11, fontWeight: 800, color: C.roseDark }}>{(r.name || '?').split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase()}</span>
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ fontSize: 13, fontWeight: 700, color: C.text, margin: 0 }}>{r.nickname || r.name}</p>
                      {r.room && <p style={{ fontSize: 11, color: C.muted, margin: '1px 0 0' }}>Room {r.room}</p>}
                    </div>
                    {recentChange && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        <Clock size={10} color={C.mutedLight} />
                        <span style={{ fontSize: 11, color: C.mutedLight }}>{relativeTime(recentChange.createdAt)}</span>
                      </div>
                    )}
                  </div>
                );
              })
            )}
            {recipients.filter(r => !r.isSample).length > 6 && (
              <a href="/care" style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, fontWeight: 600, color: '#3a8a5c', textDecoration: 'none', marginTop: 12 }}>
                View all {recipients.filter(r => !r.isSample).length} residents <ChevronRight size={12} />
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
