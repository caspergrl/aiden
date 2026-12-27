import { useState, useEffect } from 'react';
import { getDocs } from 'firebase/firestore';
import { ArrowLeft, ChevronRight, MessageSquare } from 'lucide-react';
import { db } from '../../firebase';
import { useAuth } from '../../App';
import { spaceCol } from '../../space';
import { C, serif, card } from '../../theme';
import EmptyState from '../../components/EmptyState';

const when = c => (c.updatedAt?.toDate ? c.updatedAt.toDate() : null);
const fmt = c => when(c)?.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) || '';

// Owner only (the security rules refuse everyone else): the team's Ask Aiden
// chats, to read but never change.
export default function StaffChats() {
  const { user, org, orgRole } = useAuth();
  const [chats, setChats] = useState(null);
  const [error, setError] = useState(false);
  const [openId, setOpenId] = useState(null);
  const isOwner = orgRole === 'owner';

  useEffect(() => {
    if (!org?.id || !isOwner) return;
    getDocs(spaceCol(db, user.uid, org.id, 'conversations'))
      .then(snap => setChats(snap.docs.map(d => ({ ...d.data(), id: d.id }))
        .filter(c => c.createdBy !== user.uid && c.messages?.length)
        .sort((a, b) => (when(b) || 0) - (when(a) || 0))))
      .catch(e => { console.error('Staff chats failed to load:', e?.code); setError(true); });
  }, [org?.id, isOwner, user.uid]);

  const open = chats?.find(c => c.id === openId);

  return (
    <div className="page-body">
      {open ? (
        <>
          <button onClick={() => setOpenId(null)}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 44, background: 'none', border: 'none', color: C.roseDark, fontSize: 14, fontWeight: 700, cursor: 'pointer', padding: 0 }}>
            <ArrowLeft size={16} /> All staff chats
          </button>
          <h1 style={{ fontFamily: serif, fontSize: 26, fontWeight: 600, color: C.text, margin: '8px 0 4px' }}>{open.title || 'Untitled chat'}</h1>
          <p style={{ fontSize: 13, color: C.muted, marginBottom: 24 }}>{open.createdByName || 'A team member'} · {fmt(open)} · Read only</p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {open.messages.map((m, i) => (
              <div key={i} style={card}>
                <p style={{ fontSize: 12, fontWeight: 700, color: C.muted, marginBottom: 6 }}>{m.role === 'user' ? (open.createdByName || 'Team member') : 'Aiden'}</p>
                <p style={{ fontSize: 14, color: C.text, lineHeight: 1.65, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{m.text}</p>
              </div>
            ))}
          </div>
        </>
      ) : (
        <>
          <h1 style={{ fontFamily: serif, fontSize: 32, fontWeight: 600, color: C.text, letterSpacing: -0.5 }}>Staff Chats</h1>
          <p style={{ fontSize: 14, color: C.muted, margin: '4px 0 28px' }}>Your team's Ask Aiden chats at {org?.name}. Staff are told you can see these. Their personal chats never appear here.</p>
          {!isOwner ? <p style={{ fontSize: 14, color: C.muted }}>Only the organization's owner can see staff chats.</p>
            : error ? <p role="alert" style={{ fontSize: 14, color: C.roseDark }}>We couldn't load staff chats. Please refresh to try again.</p>
            : !chats ? <p style={{ fontSize: 14, color: C.muted }}>Loading…</p>
            : chats.length === 0 ? <EmptyState icon={MessageSquare} title="No staff chats yet" body="When your team uses Ask Aiden at work, their chats will appear here." />
            : chats.map(c => (
              <button key={c.id} onClick={() => setOpenId(c.id)} className="card-link"
                style={{ ...card, width: '100%', border: 'none', textAlign: 'left', cursor: 'pointer', marginBottom: 16, display: 'flex', alignItems: 'center', gap: 16 }}>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 15, fontWeight: 700, color: C.text }}>{c.title || 'Untitled chat'}</span>
                  <span style={{ display: 'block', fontSize: 13, color: C.muted, marginTop: 4 }}>{c.createdByName || 'A team member'} · {fmt(c)}</span>
                </span>
                <ChevronRight size={18} color={C.muted} style={{ flexShrink: 0 }} />
              </button>
            ))}
        </>
      )}
    </div>
  );
}
