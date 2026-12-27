import { useState, useEffect } from 'react';
import { useSearchParams, useNavigate, Link } from 'react-router-dom';
import { doc, getDoc, updateDoc, setDoc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import { useAuth } from '../App';
import Logo from '../components/Logo';
import { C, serif } from '../theme';
import { Check, Building2, Shield } from 'lucide-react';

const ROLE_INFO = {
  owner:     { label: 'Owner',     color: '#7a4a3a', bg: '#fdf0ec' },
  admin:     { label: 'Admin',     color: '#4a6d8e', bg: '#dde8f5' },
  caregiver: { label: 'Caregiver', color: '#3a6e58', bg: '#e4f0eb' },
  viewer:    { label: 'Viewer',    color: '#8a7d76', bg: '#f5f2ee' },
};

function RoleBadge({ role }) {
  const info = ROLE_INFO[role] || ROLE_INFO.viewer;
  return (
    <span style={{ background: info.bg, color: info.color, borderRadius: 20, padding: '4px 12px', fontSize: 12, fontWeight: 800, letterSpacing: 0.3 }}>
      {info.label}
    </span>
  );
}

export default function JoinOrg() {
  const [params]   = useSearchParams();
  const navigate   = useNavigate();
  const { user, profile, org, loading: accountLoading, setOrg, setOrgRole, setProfile } = useAuth();

  const inviteId = params.get('invite');

  const [invite,   setInvite]   = useState(null);
  const [loading,  setLoading]  = useState(true);
  const [error,    setError]    = useState('');
  const [accepting, setAccepting] = useState(false);
  const [accepted, setAccepted]  = useState(false);
  const [acceptedOrgId, setAcceptedOrgId] = useState(null);

  useEffect(() => {
    if (!inviteId) { setError('Invalid invite link.'); setLoading(false); return; }
    getDoc(doc(db, 'orgInvites', inviteId)).then(snap => {
      if (!snap.exists()) { setError('This invite link is invalid or has expired.'); }
      else {
        const d = snap.data();
        if (d.status === 'accepted') { setAcceptedOrgId(d.orgId); setError('This invitation has already been accepted.'); }
        else if (d.status === 'cancelled') { setError('This invitation has been cancelled.'); }
        else setInvite({ id: snap.id, ...d });
      }
      setLoading(false);
    }).catch(() => { setError('Could not load invitation.'); setLoading(false); });
  }, [inviteId]);

  // If the user is already logged in with the right email, auto-accept
  useEffect(() => {
    // Signing in accepts a waiting invite by itself, so they may already be in
    if (org && org.id === (invite?.orgId || acceptedOrgId)) {
      if (!accepting && !accepted) navigate('/home', { replace: true });
      return;
    }
    if (!invite || !user || accepting || accepted) return;
    if (user.email?.toLowerCase() === invite.email?.toLowerCase()) {
      acceptInvite();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invite, user, org, acceptedOrgId]);

  async function acceptInvite() {
    if (!user || !invite) return;
    setAccepting(true);
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'organizations', invite.orgId, 'members', user.uid), {
        uid: user.uid, email: user.email, name: profile?.name || '',
        role: invite.role, addedAt: serverTimestamp(), addedBy: invite.invitedBy,
        inviteId: invite.id,
      });
      batch.set(doc(db, 'users', user.uid), { orgId: invite.orgId, orgRole: invite.role }, { merge: true });
      batch.update(doc(db, 'orgInvites', invite.id), { status: 'accepted', acceptedAt: serverTimestamp() });
      await batch.commit();

      const orgSnap = await getDoc(doc(db, 'organizations', invite.orgId));
      const org = orgSnap.exists() ? { id: orgSnap.id, ...orgSnap.data() } : null;
      setOrg(org);
      setOrgRole(invite.role);
      setProfile(p => ({ ...p, orgId: invite.orgId, orgRole: invite.role }));
      setAccepted(true);
      setTimeout(() => navigate('/home'), 1800);
    } catch (e) {
      console.error('accept invite:', e);
      setError('Could not accept invitation. Please try again.');
    }
    setAccepting(false);
  }

  const emailMismatch = user && invite && user.email?.toLowerCase() !== invite.email?.toLowerCase();

  return (
    <div style={{ minHeight: '100vh', background: C.bgWarm, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <div style={{ background: '#fff', borderRadius: 24, padding: '48px 40px', maxWidth: 440, width: '100%', boxShadow: '0 8px 40px rgba(80,50,30,0.1)', textAlign: 'center' }}>

        <div style={{ marginBottom: 28 }}>
          <Link to="/"><Logo width={80} /></Link>
        </div>

        {(loading || accountLoading) && (
          <p style={{ fontSize: 14, color: C.muted }}>Loading invitation…</p>
        )}

        {!loading && !accountLoading && error && (
          <>
            <p style={{ fontFamily: serif, fontSize: 22, color: C.text, marginBottom: 10 }}>Invitation unavailable</p>
            <p style={{ fontSize: 14, color: C.muted, lineHeight: 1.65, marginBottom: 24 }}>{error}</p>
            <Link to="/home" style={{ display: 'inline-block', background: C.roseDark, color: '#fff', borderRadius: 12, padding: '12px 24px', fontSize: 14, fontWeight: 700, textDecoration: 'none' }}>
              Go to Aiden
            </Link>
          </>
        )}

        {!loading && !accountLoading && !error && invite && (
          <>
            {accepted ? (
              <>
                <div style={{ width: 56, height: 56, borderRadius: '50%', background: '#dcfce7', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px' }}>
                  <Check size={26} color="#16a34a" />
                </div>
                <p style={{ fontFamily: serif, fontSize: 24, color: C.text, marginBottom: 10 }}>You're in!</p>
                <p style={{ fontSize: 14, color: C.muted }}>Taking you to the dashboard…</p>
              </>
            ) : (
              <>
                <div style={{ width: 48, height: 48, borderRadius: 14, background: C.roseLight, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px' }}>
                  <Building2 size={22} color={C.roseDark} />
                </div>

                <p style={{ fontFamily: serif, fontSize: 24, color: C.text, marginBottom: 6 }}>
                  You're invited to join
                </p>
                <p style={{ fontFamily: serif, fontSize: 20, color: C.roseDark, marginBottom: 20 }}>
                  {invite.orgName}
                </p>

                <div style={{ background: C.bgWarm, borderRadius: 12, padding: '14px 18px', marginBottom: 24, display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                  <Shield size={15} color={C.muted} />
                  <span style={{ fontSize: 13, color: C.muted }}>Your role: </span>
                  <RoleBadge role={invite.role} />
                </div>

                {emailMismatch ? (
                  <div style={{ background: '#fef3c7', border: '1px solid #fcd34d', borderRadius: 12, padding: '14px 18px', marginBottom: 20, textAlign: 'left' }}>
                    <p style={{ fontSize: 13, color: '#92400e', fontWeight: 700, marginBottom: 4 }}>Wrong account</p>
                    <p style={{ fontSize: 13, color: '#a16207', lineHeight: 1.55 }}>
                      This invitation is for <strong>{invite.email}</strong>. You're currently signed in as <strong>{user.email}</strong>. Please sign in with the invited address to accept.
                    </p>
                  </div>
                ) : !user ? (
                  <>
                    <p style={{ fontSize: 13, color: C.muted, marginBottom: 20, lineHeight: 1.65 }}>
                      This invitation is for <strong>{invite.email}</strong>.<br />Sign in or create an account with that address to accept.
                    </p>
                    <Link
                      to={`/login?invite=${inviteId}&email=${encodeURIComponent(invite.email)}`}
                      style={{ display: 'block', background: C.roseDark, color: '#fff', borderRadius: 12, padding: '14px 24px', fontSize: 15, fontWeight: 700, textDecoration: 'none', marginBottom: 10 }}
                    >
                      Sign in to accept
                    </Link>
                    <Link to="/login?mode=signup" style={{ display: 'block', background: C.bgWarm, color: C.muted, borderRadius: 12, padding: '12px 24px', fontSize: 14, fontWeight: 600, textDecoration: 'none', border: `1px solid ${C.border}` }}>
                      Create an account
                    </Link>
                  </>
                ) : accepting ? (
                  <p style={{ fontSize: 14, color: C.muted }}>Accepting invitation…</p>
                ) : null}
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
