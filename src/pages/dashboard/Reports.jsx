import { useState, useMemo, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { collection, query, orderBy, getDocs } from 'firebase/firestore';
import { db } from '../../firebase';
import { useAuth } from '../../App';
import { noteResidents, namesLine } from '../../handoff';
import { C, serif, sans, card } from '../../theme';
import { Download, Printer, FileText, Users, ClipboardCheck, ChevronDown, CheckCircle2, Clock, AlertCircle } from 'lucide-react';

// ── Helpers ───────────────────────────────────────────────────────────────────
function todayISO() { return new Date().toISOString().slice(0, 10); }

function nDaysAgo(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
}

function fmtDate(ds) {
  if (!ds) return '—';
  return new Date(ds + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function fmtTS(ts) {
  if (!ts) return '—';
  const d = ts?.toDate ? ts.toDate() : new Date(ts);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function inRange(dateStr, from, to) {
  if (!dateStr) return false;
  return dateStr >= from && dateStr <= to;
}

function inRangeTS(ts, from, to) {
  if (!ts) return false;
  const d = ts?.toDate ? ts.toDate() : new Date(ts);
  const ds = d.toISOString().slice(0, 10);
  return ds >= from && ds <= to;
}

function downloadCSV(filename, headers, rows) {
  const escape = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [headers.map(escape).join(','), ...rows.map(r => r.map(escape).join(','))];
  const blob  = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url   = URL.createObjectURL(blob);
  const a     = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

const CHANGE_TYPE_LABELS = { health: 'Health', location: 'Location', medication: 'Medication', other: 'Other' };

// ── Shared components ─────────────────────────────────────────────────────────
function DateRangeFilter({ from, to, onChange }) {
  const presets = [
    { label: 'Last 7 days',  from: nDaysAgo(7),  to: todayISO() },
    { label: 'Last 30 days', from: nDaysAgo(30), to: todayISO() },
    { label: 'Last 90 days', from: nDaysAgo(90), to: todayISO() },
    { label: 'This year',    from: `${new Date().getFullYear()}-01-01`, to: todayISO() },
  ];
  const INP = { border: `1px solid ${C.border}`, borderRadius: 8, padding: '6px 10px', fontSize: 13, fontFamily: sans, color: C.text, background: '#fff', outline: 'none' };
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
      <span style={{ fontSize: 12, fontWeight: 700, color: C.mutedLight, fontFamily: sans, letterSpacing: 0.5 }}>DATE RANGE</span>
      <input type="date" value={from} onChange={e => onChange(e.target.value, to)} style={INP} max={to} />
      <span style={{ fontSize: 13, color: C.muted }}>to</span>
      <input type="date" value={to}   onChange={e => onChange(from, e.target.value)} style={INP} min={from} max={todayISO()} />
      <div style={{ display: 'flex', gap: 6 }}>
        {presets.map(p => (
          <button key={p.label} onClick={() => onChange(p.from, p.to)}
            style={{ background: from === p.from && to === p.to ? C.primary : '#fff', color: from === p.from && to === p.to ? '#fff' : C.muted, border: `1px solid ${C.border}`, borderRadius: 8, padding: '5px 11px', fontSize: 11, fontWeight: 700, cursor: 'pointer', fontFamily: sans }}>
            {p.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function StatBadge({ value, label, accent = C.primary }) {
  return (
    <div style={{ ...card, minWidth: 100 }}>
      <p style={{ fontSize: 28, fontWeight: 800, color: accent, margin: 0, letterSpacing: -1 }}>{value}</p>
      <p style={{ fontSize: 11, fontWeight: 700, color: C.mutedLight, textTransform: 'uppercase', letterSpacing: 0.6, margin: '4px 0 0', fontFamily: sans }}>{label}</p>
    </div>
  );
}

function TableWrap({ children }) {
  return (
    <div style={{ overflowX: 'auto', borderRadius: 14, border: `1px solid ${C.border}`, marginTop: 16 }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: sans, fontSize: 13 }}>
        {children}
      </table>
    </div>
  );
}

function TH({ children, style }) {
  return <th style={{ padding: '10px 14px', textAlign: 'left', fontSize: 11, fontWeight: 800, color: C.mutedLight, letterSpacing: 0.6, textTransform: 'uppercase', background: '#faf8f6', borderBottom: `1px solid ${C.border}`, whiteSpace: 'nowrap', ...style }}>{children}</th>;
}

function TD({ children, style }) {
  return <td style={{ padding: '10px 14px', borderBottom: `1px solid ${C.border}20`, color: C.text, verticalAlign: 'top', ...style }}>{children}</td>;
}

// ── Report: Care Changes ──────────────────────────────────────────────────────
function CareChangesReport({ changes, recipients }) {
  const [from, setFrom]   = useState(nDaysAgo(30));
  const [to,   setTo]     = useState(todayISO());
  const [resId, setResId] = useState('all');
  const [type,  setType]  = useState('all');

  const filtered = useMemo(() =>
    changes.filter(c =>
      inRange(c.date || (c.createdAt || '').slice(0, 10), from, to) &&
      (resId === 'all' || c.recipientId === resId) &&
      (type  === 'all' || c.type === type)
    ).sort((a, b) => (b.date || b.createdAt || '').localeCompare(a.date || a.createdAt || '')),
  [changes, from, to, resId, type]);

  function handleExport() {
    downloadCSV(
      `aiden-care-changes-${from}-to-${to}.csv`,
      ['Date', 'Resident', 'Type', 'Title', 'Details'],
      filtered.map(c => [
        c.date || (c.createdAt || '').slice(0, 10),
        recipients.find(r => r.id === c.recipientId)?.name || '',
        CHANGE_TYPE_LABELS[c.type] || c.type || '',
        c.title || '',
        c.details || '',
      ])
    );
  }

  const SEL = { border: `1px solid ${C.border}`, borderRadius: 8, padding: '6px 10px', fontSize: 13, fontFamily: sans, color: C.text, background: '#fff', outline: 'none' };

  return (
    <div>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: 16 }}>
        <DateRangeFilter from={from} to={to} onChange={(f, t) => { setFrom(f); setTo(t); }} />
        <select value={resId} onChange={e => setResId(e.target.value)} style={SEL}>
          <option value="all">All residents</option>
          {recipients.filter(r => !r.isSample).map(r => <option key={r.id} value={r.id}>{r.nickname || r.name}</option>)}
        </select>
        <select value={type} onChange={e => setType(e.target.value)} style={SEL}>
          <option value="all">All types</option>
          {Object.entries(CHANGE_TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>

      <div style={{ display: 'flex', gap: 10, marginBottom: 16, flexWrap: 'wrap' }}>
        <StatBadge value={filtered.length} label="Changes" />
        <StatBadge value={new Set(filtered.map(c => c.recipientId)).size} label="Residents" accent="#7a5090" />
        <StatBadge value={filtered.filter(c => c.type === 'health').length} label="Health" accent="#7a9dc2" />
        <StatBadge value={filtered.filter(c => c.type === 'medication').length} label="Medication" accent="#7daa94" />
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginBottom: 4 }}>
        <button onClick={handleExport} style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#fff', border: `1px solid ${C.border}`, borderRadius: 10, padding: '8px 16px', fontSize: 13, fontWeight: 600, color: C.muted, cursor: 'pointer', fontFamily: sans }}>
          <Download size={13} /> Download CSV
        </button>
        <button onClick={() => window.print()} style={{ display: 'flex', alignItems: 'center', gap: 6, background: C.primary, border: 'none', borderRadius: 10, padding: '8px 16px', fontSize: 13, fontWeight: 700, color: '#fff', cursor: 'pointer', fontFamily: sans }}>
          <Printer size={13} /> Print / PDF
        </button>
      </div>

      {filtered.length === 0 ? (
        <p style={{ fontSize: 14, color: C.muted, padding: '32px 0', textAlign: 'center' }}>No care changes in this date range.</p>
      ) : (
        <TableWrap>
          <thead>
            <tr>
              <TH>Date</TH>
              <TH>Resident</TH>
              <TH>Type</TH>
              <TH>Title</TH>
              <TH>Details</TH>
            </tr>
          </thead>
          <tbody>
            {filtered.map((c, i) => {
              const recip = recipients.find(r => r.id === c.recipientId);
              return (
                <tr key={c.id || i}>
                  <TD style={{ whiteSpace: 'nowrap' }}>{fmtDate(c.date || (c.createdAt || '').slice(0, 10))}</TD>
                  <TD style={{ whiteSpace: 'nowrap', fontWeight: 600 }}>{recip?.nickname || recip?.name || '—'}</TD>
                  <TD>
                    <span style={{ background: '#f0f4ff', color: '#3a4a90', borderRadius: 8, padding: '2px 8px', fontSize: 11, fontWeight: 700 }}>
                      {CHANGE_TYPE_LABELS[c.type] || c.type || '—'}
                    </span>
                  </TD>
                  <TD style={{ fontWeight: 600 }}>{c.title || '—'}</TD>
                  <TD style={{ color: C.muted, maxWidth: 320 }}>{c.details || '—'}</TD>
                </tr>
              );
            })}
          </tbody>
        </TableWrap>
      )}
    </div>
  );
}

// ── Report: Handoff Compliance ────────────────────────────────────────────────
function HandoffReport({ handoffNotes, recipients }) {
  const [from, setFrom] = useState(nDaysAgo(30));
  const [to,   setTo]   = useState(todayISO());

  const filtered = useMemo(() =>
    handoffNotes
      .filter(n => inRange(n.handoffDate || (n.createdAt || '').slice(0, 10), from, to))
      .sort((a, b) => (b.handoffDate || b.createdAt || '').localeCompare(a.handoffDate || a.createdAt || '')),
  [handoffNotes, from, to]);

  const nameOf = id => recipients.find(r => r.id === id)?.name || 'Former resident';

  const acknowledged   = filtered.filter(n => n.status === 'acknowledged').length;
  const unacknowledged = filtered.length - acknowledged;
  const pct            = filtered.length ? Math.round((acknowledged / filtered.length) * 100) : 0;

  function handleExport() {
    downloadCSV(
      `aiden-handoff-compliance-${from}-to-${to}.csv`,
      ['Date', 'Shift', 'Residents', 'Submitted by', 'Incoming caregiver', 'Status', 'Acknowledged by'],
      filtered.map(n => [
        n.handoffDate || (n.createdAt || '').slice(0, 10),
        n.shiftType || '',
        noteResidents(n).map(s => nameOf(s.recipientId)).join('; '),
        n.submittedByName || n.outgoingCaregiver || '',
        n.incomingCaregiver || '',
        n.status || 'submitted',
        n.acknowledgedByName || '',
      ])
    );
  }

  return (
    <div>
      <div style={{ marginBottom: 16 }}>
        <DateRangeFilter from={from} to={to} onChange={(f, t) => { setFrom(f); setTo(t); }} />
      </div>

      <div style={{ display: 'flex', gap: 10, marginBottom: 16, flexWrap: 'wrap' }}>
        <StatBadge value={filtered.length} label="Total handoffs" />
        <StatBadge value={acknowledged}   label="Acknowledged" accent="#3a8a5c" />
        <StatBadge value={unacknowledged} label="Unacknowledged" accent={unacknowledged > 0 ? '#b45309' : C.mutedLight} />
        <StatBadge value={`${pct}%`}      label="Completion rate" accent={pct >= 80 ? '#3a8a5c' : pct >= 50 ? '#b45309' : '#b04040'} />
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginBottom: 4 }}>
        <button onClick={handleExport} style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#fff', border: `1px solid ${C.border}`, borderRadius: 10, padding: '8px 16px', fontSize: 13, fontWeight: 600, color: C.muted, cursor: 'pointer', fontFamily: sans }}>
          <Download size={13} /> Download CSV
        </button>
        <button onClick={() => window.print()} style={{ display: 'flex', alignItems: 'center', gap: 6, background: C.primary, border: 'none', borderRadius: 10, padding: '8px 16px', fontSize: 13, fontWeight: 700, color: '#fff', cursor: 'pointer', fontFamily: sans }}>
          <Printer size={13} /> Print / PDF
        </button>
      </div>

      {filtered.length === 0 ? (
        <p style={{ fontSize: 14, color: C.muted, padding: '32px 0', textAlign: 'center' }}>No handoff notes in this date range.</p>
      ) : (
        <TableWrap>
          <thead>
            <tr>
              <TH>Date</TH>
              <TH>Shift</TH>
              <TH>Residents</TH>
              <TH>Submitted by</TH>
              <TH>Incoming</TH>
              <TH>Status</TH>
            </tr>
          </thead>
          <tbody>
            {filtered.map((n, i) => {
              const isAck = n.status === 'acknowledged';
              return (
                <tr key={n.id || i}>
                  <TD style={{ whiteSpace: 'nowrap' }}>{fmtDate(n.handoffDate || (n.createdAt || '').slice(0, 10))}</TD>
                  <TD style={{ whiteSpace: 'nowrap' }}>{n.shiftType || '—'}</TD>
                  <TD style={{ fontWeight: 600 }}>{namesLine(noteResidents(n).map(s => nameOf(s.recipientId))) || '—'}</TD>
                  <TD>{n.submittedByName || n.outgoingCaregiver || '—'}</TD>
                  <TD style={{ color: C.muted }}>{n.incomingCaregiver || '—'}</TD>
                  <TD>
                    {isAck ? (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: '#ecfdf5', color: '#065f46', borderRadius: 8, padding: '3px 9px', fontSize: 11, fontWeight: 700 }}>
                        <CheckCircle2 size={10} /> Acknowledged
                      </span>
                    ) : (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: '#fffbeb', color: '#92400e', borderRadius: 8, padding: '3px 9px', fontSize: 11, fontWeight: 700 }}>
                        <Clock size={10} /> Pending
                      </span>
                    )}
                  </TD>
                </tr>
              );
            })}
          </tbody>
        </TableWrap>
      )}
    </div>
  );
}

// ── Report: Team Activity ─────────────────────────────────────────────────────
function TeamActivityReport({ orgMembers }) {
  const { org } = useAuth();
  const [from,       setFrom]       = useState(nDaysAgo(30));
  const [to,         setTo]         = useState(todayISO());
  const [memberId,   setMemberId]   = useState('all');
  const [activity,   setActivity]   = useState([]);
  const [loading,    setLoading]    = useState(true);

  useEffect(() => {
    if (!org?.id) return;
    setLoading(true);
    getDocs(query(collection(db, 'organizations', org.id, 'activity'), orderBy('createdAt', 'desc')))
      .then(snap => setActivity(snap.docs.map(d => ({ id: d.id, ...d.data() }))))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [org?.id]);

  const filtered = useMemo(() =>
    activity.filter(a =>
      inRangeTS(a.createdAt, from, to) &&
      (memberId === 'all' || a.uid === memberId)
    ),
  [activity, from, to, memberId]);

  // Counts per member
  const memberCounts = useMemo(() => {
    const counts = {};
    filtered.forEach(a => { counts[a.uid] = (counts[a.uid] || 0) + 1; });
    return counts;
  }, [filtered]);

  const topMembers = Object.entries(memberCounts)
    .sort((a, b) => b[1] - a[1])
    .map(([uid, count]) => ({ uid, count, name: activity.find(a => a.uid === uid)?.userName || uid }));

  function handleExport() {
    downloadCSV(
      `aiden-team-activity-${from}-to-${to}.csv`,
      ['Date', 'Team member', 'Action', 'Entity type', 'Name', 'Resident'],
      filtered.map(a => [
        fmtTS(a.createdAt),
        a.userName || '',
        a.action || '',
        a.entityType || '',
        a.entityName || '',
        a.recipientName || '',
      ])
    );
  }

  const SEL = { border: `1px solid ${C.border}`, borderRadius: 8, padding: '6px 10px', fontSize: 13, fontFamily: sans, color: C.text, background: '#fff', outline: 'none' };

  return (
    <div>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: 16 }}>
        <DateRangeFilter from={from} to={to} onChange={(f, t) => { setFrom(f); setTo(t); }} />
        <select value={memberId} onChange={e => setMemberId(e.target.value)} style={SEL}>
          <option value="all">All team members</option>
          {orgMembers.map(m => <option key={m.uid} value={m.uid}>{m.name || m.email}</option>)}
        </select>
      </div>

      {/* Per-member summary */}
      {topMembers.length > 0 && (
        <div style={{ display: 'flex', gap: 10, marginBottom: 16, flexWrap: 'wrap' }}>
          <StatBadge value={filtered.length} label="Total actions" />
          {topMembers.slice(0, 4).map(m => (
            <StatBadge key={m.uid} value={m.count} label={m.name.split(' ')[0]} accent="#7a5090" />
          ))}
        </div>
      )}

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginBottom: 4 }}>
        <button onClick={handleExport} style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#fff', border: `1px solid ${C.border}`, borderRadius: 10, padding: '8px 16px', fontSize: 13, fontWeight: 600, color: C.muted, cursor: 'pointer', fontFamily: sans }}>
          <Download size={13} /> Download CSV
        </button>
        <button onClick={() => window.print()} style={{ display: 'flex', alignItems: 'center', gap: 6, background: C.primary, border: 'none', borderRadius: 10, padding: '8px 16px', fontSize: 13, fontWeight: 700, color: '#fff', cursor: 'pointer', fontFamily: sans }}>
          <Printer size={13} /> Print / PDF
        </button>
      </div>

      {loading ? (
        <p style={{ fontSize: 14, color: C.muted, padding: '32px 0', textAlign: 'center' }}>Loading activity…</p>
      ) : filtered.length === 0 ? (
        <p style={{ fontSize: 14, color: C.muted, padding: '32px 0', textAlign: 'center' }}>No activity in this date range.</p>
      ) : (
        <TableWrap>
          <thead>
            <tr>
              <TH>Date</TH>
              <TH>Team member</TH>
              <TH>Action</TH>
              <TH>What</TH>
              <TH>Resident</TH>
            </tr>
          </thead>
          <tbody>
            {filtered.slice(0, 200).map((a, i) => (
              <tr key={a.id || i}>
                <TD style={{ whiteSpace: 'nowrap', color: C.muted }}>{fmtTS(a.createdAt)}</TD>
                <TD style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{a.userName || '—'}</TD>
                <TD>
                  <span style={{ background: '#f0f4ff', color: '#3a4a90', borderRadius: 8, padding: '2px 8px', fontSize: 11, fontWeight: 700 }}>{a.action}</span>
                </TD>
                <TD style={{ color: C.muted }}>{[a.entityType, a.entityName].filter(Boolean).join(' · ') || '—'}</TD>
                <TD style={{ color: C.muted }}>{a.recipientName || '—'}</TD>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}
      {filtered.length > 200 && (
        <p style={{ fontSize: 12, color: C.mutedLight, textAlign: 'center', marginTop: 10 }}>Showing 200 of {filtered.length} — download CSV for full export.</p>
      )}
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────
const REPORT_TABS = [
  { id: 'care',     label: 'Care changes',      Icon: FileText },
  { id: 'handoff',  label: 'Handoff compliance', Icon: ClipboardCheck },
  { id: 'activity', label: 'Team activity',      Icon: Users },
];

export default function Reports({ changes = [], handoffNotes = [], recipients = [], orgMembers = [] }) {
  const [searchParams] = useSearchParams();
  const linkedTab = searchParams.get('tab'); // "View all" on Home and Overview opens Team activity
  const [activeTab, setActiveTab] = useState(REPORT_TABS.some(t => t.id === linkedTab) ? linkedTab : 'care');
  const { org } = useAuth();

  return (
    <div className="page-body">
      <div style={{ marginBottom: 28 }}>
        <p style={{ fontSize: 12, fontWeight: 700, color: C.primary, letterSpacing: 0.8, textTransform: 'uppercase', marginBottom: 6 }}>Admin</p>
        <h1 style={{ fontFamily: serif, fontSize: 32, fontWeight: 600, color: C.text, letterSpacing: -0.5 }}>Reports</h1>
        <p style={{ fontSize: 14, color: C.muted, marginTop: 4 }}>{org?.name} · Export and review care data for your team</p>
      </div>

      {/* Tab bar */}
      <div style={{ display: 'flex', gap: 4, background: '#faf8f6', borderRadius: 14, padding: 4, marginBottom: 24, width: 'fit-content' }}>
        {REPORT_TABS.map(tab => (
          <button key={tab.id} onClick={() => setActiveTab(tab.id)}
            style={{ display: 'flex', alignItems: 'center', gap: 7, background: activeTab === tab.id ? '#fff' : 'transparent', border: 'none', borderRadius: 10, padding: '9px 18px', fontSize: 13, fontWeight: 700, color: activeTab === tab.id ? C.text : C.muted, cursor: 'pointer', fontFamily: sans, boxShadow: activeTab === tab.id ? '0 1px 4px rgba(0,0,0,0.08)' : 'none', transition: 'all 0.15s' }}>
            <tab.Icon size={14} /> {tab.label}
          </button>
        ))}
      </div>

      {/* Report content */}
      <div style={card}>
        {activeTab === 'care'     && <CareChangesReport    changes={changes}         recipients={recipients} />}
        {activeTab === 'handoff'  && <HandoffReport        handoffNotes={handoffNotes} recipients={recipients} />}
        {activeTab === 'activity' && <TeamActivityReport   orgMembers={orgMembers} />}
      </div>
    </div>
  );
}
