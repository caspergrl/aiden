import { useState, useEffect, useRef } from 'react';
import { collection, query, orderBy, limit, getDocs, startAfter } from 'firebase/firestore';
import { db } from '../../firebase';
import { useAuth } from '../../App';
import { C, serif, sans } from '../../theme';
import EmptyState from '../../components/EmptyState';
import { Activity, Users, ChevronDown, User } from 'lucide-react';

const PAGE_SIZE = 40;

const ACTION_LABELS = {
  added:    { label: 'added',    color: '#3a8a5c' },
  updated:  { label: 'updated',  color: '#2a6090' },
  deleted:  { label: 'deleted',  color: '#b04040' },
  assigned: { label: 'assigned', color: '#7a4a90' },
};

const ENTITY_LABELS = {
  recipient:    'care recipient',
  appointment:  'appointment',
  doctor:       'care team member',
  careChange:   'care change',
  handoffNote:  'handoff note',
};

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
  if (days < 7)  return `${days}d ago`;
  return ts?.toDate
    ? ts.toDate().toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
    : new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function MemberAvatar({ name, uid, size = 32, fontSize = 12 }) {
  // Deterministic pastel hue from uid
  let hue = 0;
  for (let i = 0; i < (uid || '').length; i++) hue = (hue * 31 + (uid || '').charCodeAt(i)) % 360;
  const bg = `hsl(${hue}, 55%, 88%)`;
  const fg = `hsl(${hue}, 55%, 32%)`;
  const initials = (name || '?').split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase();
  return (
    <div style={{ width: size, height: size, borderRadius: '50%', background: bg, color: fg, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize, fontWeight: 800, flexShrink: 0 }}>
      {initials}
    </div>
  );
}

function ActivityItem({ item }) {
  const action = ACTION_LABELS[item.action] || { label: item.action, color: C.muted };
  const entity = ENTITY_LABELS[item.entityType] || item.entityType;
  return (
    <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start', padding: '14px 0', borderBottom: `1px solid ${C.border}20` }}>
      <MemberAvatar name={item.userName} uid={item.uid} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{ fontSize: 14, color: C.text, margin: 0, lineHeight: 1.5 }}>
          <span style={{ fontWeight: 700 }}>{item.userName || 'Someone'}</span>
          {' '}
          <span style={{ color: action.color, fontWeight: 600 }}>{action.label}</span>
          {' '}
          <span style={{ fontWeight: 500 }}>{entity}</span>
          {item.entityName ? <span style={{ color: C.muted }}> — <span style={{ fontWeight: 600, color: C.text }}>{item.entityName}</span></span> : null}
          {item.recipientName ? <span style={{ color: C.mutedLight }}> (for {item.recipientName})</span> : null}
        </p>
        {item.details && (
          <p style={{ fontSize: 12, color: C.muted, margin: '3px 0 0', lineHeight: 1.4 }}>{item.details}</p>
        )}
        <p style={{ fontSize: 11, color: C.mutedLight, margin: '4px 0 0' }}>{relativeTime(item.createdAt)}</p>
      </div>
    </div>
  );
}

export default function TeamActivity({ orgMembers = [] }) {
  const { org } = useAuth();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [hasMore, setHasMore] = useState(false);
  const [filterUid, setFilterUid] = useState('all');
  const [showMemberMenu, setShowMemberMenu] = useState(false);
  const lastDocRef = useRef(null);
  const menuRef = useRef(null);

  useEffect(() => {
    function handleClick(e) {
      if (menuRef.current && !menuRef.current.contains(e.target)) setShowMemberMenu(false);
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  useEffect(() => {
    if (!org?.id) return;
    setItems([]);
    setLoading(true);
    lastDocRef.current = null;
    loadPage(true);
  }, [org?.id, filterUid]); // eslint-disable-line react-hooks/exhaustive-deps

  async function loadPage(reset = false) {
    if (!org?.id) return;
    setLoading(true);
    try {
      let q = query(
        collection(db, 'organizations', org.id, 'activity'),
        orderBy('createdAt', 'desc'),
        limit(PAGE_SIZE),
      );
      if (!reset && lastDocRef.current) q = query(q, startAfter(lastDocRef.current));

      const snap = await getDocs(q);
      let docs = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      if (filterUid !== 'all') docs = docs.filter(d => d.uid === filterUid);

      lastDocRef.current = snap.docs[snap.docs.length - 1] || null;
      setHasMore(snap.docs.length === PAGE_SIZE);
      setItems(prev => reset ? docs : [...prev, ...docs]);
    } catch (e) {
      console.error('TeamActivity load error:', e);
    }
    setLoading(false);
  }

  const selectedMember = filterUid === 'all' ? null : orgMembers.find(m => m.uid === filterUid);

  if (!org) {
    return (
      <div className="page-body">
        <EmptyState art="people" title="Team activity is an org feature" body="Create or join an organization to see shared activity." />
      </div>
    );
  }

  return (
    <div className="page-body">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 28 }}>
        <div>
          <h1 style={{ fontFamily: serif, fontSize: 32, fontWeight: 600, color: C.text, letterSpacing: -0.5 }}>Team Activity</h1>
          <p style={{ fontSize: 14, color: C.muted, marginTop: 4 }}>Changes made by all team members to shared care data</p>
        </div>

        {/* Member filter */}
        {orgMembers.length > 0 && (
          <div ref={menuRef} style={{ position: 'relative' }}>
            <button
              onClick={() => setShowMemberMenu(v => !v)}
              style={{ display: 'flex', alignItems: 'center', gap: 8, background: '#fff', border: `1px solid ${C.border}`, borderRadius: 12, padding: '8px 14px', fontSize: 13, fontWeight: 600, color: C.text, cursor: 'pointer' }}
            >
              {selectedMember
                ? <MemberAvatar name={selectedMember.name} uid={selectedMember.uid} size={20} fontSize={8} />
                : <Users size={14} color={C.muted} />}
              {selectedMember ? (selectedMember.name || selectedMember.email) : 'All members'}
              <ChevronDown size={13} color={C.muted} />
            </button>
            {showMemberMenu && (
              <div style={{ position: 'absolute', right: 0, top: 'calc(100% + 6px)', background: '#fff', border: `1px solid ${C.border}`, borderRadius: 12, boxShadow: '0 4px 20px rgba(0,0,0,0.1)', zIndex: 100, minWidth: 200, overflow: 'hidden' }}>
                <button onClick={() => { setFilterUid('all'); setShowMemberMenu(false); }}
                  style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', border: 'none', background: filterUid === 'all' ? C.bgWarm : '#fff', cursor: 'pointer', fontSize: 13, fontWeight: filterUid === 'all' ? 700 : 400, color: C.text, textAlign: 'left' }}>
                  <Users size={15} color={C.muted} /> All members
                </button>
                {orgMembers.map(m => (
                  <button key={m.uid} onClick={() => { setFilterUid(m.uid); setShowMemberMenu(false); }}
                    style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', border: 'none', background: filterUid === m.uid ? C.bgWarm : '#fff', cursor: 'pointer', fontSize: 13, fontWeight: filterUid === m.uid ? 700 : 400, color: C.text, textAlign: 'left' }}>
                    <MemberAvatar name={m.name} uid={m.uid} size={22} fontSize={9} />
                    <span style={{ flex: 1 }}>{m.name || m.email}</span>
                    <span style={{ fontSize: 11, color: C.mutedLight, textTransform: 'capitalize' }}>{m.role}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {loading && items.length === 0 ? (
        <div style={{ padding: '60px 0', textAlign: 'center', color: C.mutedLight, fontSize: 14 }}>Loading…</div>
      ) : items.length === 0 ? (
        <EmptyState
          art="clipboard"
          title="No activity yet"
          body="Changes to care recipients, appointments, and care data will appear here as your team makes them."
        />
      ) : (
        <div style={{ background: '#fff', borderRadius: 20, padding: '4px 24px' }}>
          {items.map(item => <ActivityItem key={item.id} item={item} />)}
          {hasMore && (
            <div style={{ padding: '16px 0', textAlign: 'center' }}>
              <button onClick={() => loadPage(false)}
                style={{ background: C.bgWarm, border: 'none', borderRadius: 10, padding: '8px 20px', fontSize: 13, fontWeight: 600, color: C.muted, cursor: 'pointer' }}>
                Load more
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
