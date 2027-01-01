import { AiPermission, TermsGate } from './Agreements';
import { needsTerms, termsFields } from './consent';
import { useState, useEffect, useRef, createContext, useContext } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AccessibilityProvider } from './contexts/AccessibilityContext';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { doc, getDocFromServer, onSnapshot, updateDoc, collection, query, where, getDocs, writeBatch, serverTimestamp } from 'firebase/firestore';
import { auth, db } from './firebase';

import Landing         from './pages/Landing';
import ForIndividuals  from './pages/ForIndividuals';
import ForBusinesses   from './pages/ForBusinesses';
import Org             from './pages/Org';
import FAQ           from './pages/FAQ';
import Contact       from './pages/Contact';
import Login         from './pages/Login';
import Account       from './pages/Account';
import Admin         from './pages/Admin';
import Dashboard     from './pages/Dashboard';
import PrivacyPolicy from './pages/PrivacyPolicy';
import Terms         from './pages/Terms';
import PublicMeds    from './pages/PublicMeds';
import HelpPage from './pages/HelpPage';
import VerifyEmail   from './pages/VerifyEmail';
import JoinOrg       from './pages/JoinOrg';
import { sendBrandedVerification, ensureVerifiedToken } from './sendVerification';
import { profileIncomplete, completeProfileOnServer } from './profileRepair';

// ─── Auth context ──────────────────────────────────────────────────────────────
export const AuthCtx = createContext(null);
export function useAuth() { return useContext(AuthCtx); }

export const DISABLED_NOTE = 'aiden_account_disabled';

const IDLE_TIMEOUT_MS = 30 * 60 * 1000; // 30-minute inactivity logout

// The profile and organization for a login. Throws when either can't be read, so
// the caller can ask to try again instead of assuming a personal account.
async function resolveAccount(u, current) {
  const userRef = doc(db, 'users', u.uid);
  let snap = await getDocFromServer(userRef);
  // A missing or partial profile is completed on the server, which only
  // adds missing fields and never changes role or status. Done before
  // any other write here, so those merge writes find a whole profile.
  if (current() && profileIncomplete(snap.exists() ? snap.data() : null)) {
    try {
      await completeProfileOnServer();
      snap = await getDocFromServer(userRef);
    } catch (e) {
      console.warn('Could not complete the profile:', e?.code, e?.message);
    }
  }
  const profile = snap.exists() ? snap.data() : null;
  const personal = { profile, org: null, orgRole: null };

  // Unverified accounts only see the verify screen (the page reloads after), and
  // disabled ones are being signed out
  if (!current() || !u.emailVerified || profile?.status === 'disabled') return personal;

  if (profile?.orgId) {
    // Verify membership is still active (handles removed members)
    const memSnap = await getDocFromServer(doc(db, 'organizations', profile.orgId, 'members', u.uid)).catch(e => {
      // The rules only let members look, so a removed member is refused
      if (e?.code === 'permission-denied') return null;
      throw e;
    });
    if (!memSnap?.exists()) {
      // Not caught: if this is refused too, the refusal wasn't about membership
      await updateDoc(userRef, { orgId: null, orgRole: null });
      return { ...personal, profile: { ...profile, orgId: null, orgRole: null } };
    }
    const orgSnap = await getDocFromServer(doc(db, 'organizations', profile.orgId));
    if (!orgSnap.exists()) return personal;
    return { profile, org: { id: orgSnap.id, ...orgSnap.data() }, orgRole: memSnap.data().role || null };
  }

  // Check for a pending invite matching this email
  let joined = null;
  try {
    const inviteSnap = await getDocs(query(
      collection(db, 'orgInvites'),
      where('email', '==', (u.email || '').toLowerCase()), // invites are stored lowercase
      where('status', '==', 'pending'),
    ));
    if (!inviteSnap.empty && current()) {
      const inviteDoc = inviteSnap.docs[0];
      const invite    = inviteDoc.data();
      const batch     = writeBatch(db);
      batch.set(doc(db, 'organizations', invite.orgId, 'members', u.uid), {
        uid: u.uid, email: u.email, name: profile?.name || '',
        role: invite.role, addedAt: serverTimestamp(), addedBy: invite.invitedBy,
        inviteId: inviteDoc.id, // security rules check this pending invite
      });
      batch.set(userRef, { orgId: invite.orgId, orgRole: invite.role }, { merge: true });
      batch.update(inviteDoc.ref, { status: 'accepted', acceptedAt: serverTimestamp() });
      await batch.commit();
      joined = invite;
    }
  } catch (e) {
    console.warn('No usable invite:', e?.code);
  }
  if (!joined) return personal;
  // They belong to the organization now, so failing to read it must not fall back to personal
  const orgSnap = await getDocFromServer(doc(db, 'organizations', joined.orgId));
  return {
    profile: { ...profile, orgId: joined.orgId, orgRole: joined.role },
    org: { id: joined.orgId, ...orgSnap.data() }, orgRole: joined.role,
  };
}

// createdAt is a Firestore Timestamp, but the legacy seeding path in Dashboard.jsx wrote an
// ISO string — accept both so Pendo always receives an ISO 8601 date (or nothing).
function toIsoDate(ts) {
  if (!ts) return undefined;
  const d = ts.toDate ? ts.toDate() : new Date(ts);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

// Tell Pendo who signed in, with what the profile says about them
function identifyVisitor(u, profile) {
  pendo.identify({
    visitor: {
      id:        u.uid,
      email:     u.email,
      full_name: profile?.name,
      role:      profile?.role,
      status:    profile?.status,
      createdAt: toIsoDate(profile?.createdAt),
    },
  });
}

function AuthProvider({ children }) {
  const [user,    setUser]    = useState(undefined); // undefined = loading
  const [profile, setProfile] = useState(null);
  const [org,     setOrg]     = useState(null);
  const [orgRole, setOrgRole] = useState(null);
  const [accountError, setAccountError] = useState(false);
  const idleTimer = useRef(null);

  // ── Session timeout: sign out after 30 min of inactivity ─────────────────
  function resetIdleTimer() {
    clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(() => signOut(auth), IDLE_TIMEOUT_MS);
  }

  useEffect(() => {
    const events = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll'];
    events.forEach(e => window.addEventListener(e, resetIdleTimer, { passive: true }));
    resetIdleTimer(); // start the clock
    return () => {
      events.forEach(e => window.removeEventListener(e, resetIdleTimer));
      clearTimeout(idleTimer.current);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Nothing is shown or loaded until we know which side of Aiden this login is
  // on. Guessing "personal" while the organization loads would put someone's
  // family records inside their employer's account.
  useEffect(() => {
    let run = 0;
    let signedIn = false;
    const stop = onAuthStateChanged(auth, async (u) => {
      const mine = ++run;
      const current = () => mine === run;
      setAccountError(false);
      setProfile(null); setOrg(null); setOrgRole(null);
      setUser(u ? undefined : null); // undefined clears every page of the last account
      if (!u) {
        // Only on an actual sign-out: resetting on every signed-out page load would turn each
        // anonymous visit into a new visitor. clearSession isn't part of the snippet's stub, so
        // it only exists once the agent has loaded (it may never load behind an ad blocker).
        if (signedIn && typeof pendo.clearSession === 'function') pendo.clearSession();
        signedIn = false;
        return;
      }
      signedIn = true;
      await ensureVerifiedToken(u);
      let account;
      try {
        account = await resolveAccount(u, current);
      } catch (e) {
        console.error('Could not load the account:', e?.code, e?.message);
        if (!current()) return;
        // Unverified accounts only see the verify screen, which needs no profile
        if (u.emailVerified) { setAccountError(true); identifyVisitor(u, null); return; }
        account = { profile: null, org: null, orgRole: null };
      }
      if (!current()) return;
      // Skipped above if the user signed out (or another user signed in) while the account was loading
      identifyVisitor(u, account.profile);
      setProfile(account.profile);
      setOrg(account.org);
      setOrgRole(account.orgRole);
      setUser(u);
    });
    return () => { run++; stop(); };
  }, []);

  // Sign out as soon as an Aiden admin disables this account, even mid-session.
  // The security rules already refuse everything else by then; the sign-in page
  // reads the note left here to say why.
  useEffect(() => {
    if (!user) return;
    return onSnapshot(doc(db, 'users', user.uid), { includeMetadataChanges: true }, snap => {
      // Only trust the server's answer: a remembered copy could still say
      // "disabled" after the account has been turned back on.
      if (snap.metadata.fromCache || snap.data()?.status !== 'disabled') return;
      try { sessionStorage.setItem(DISABLED_NOTE, '1'); } catch { /* storage blocked */ }
      signOut(auth);
    }, e => console.warn('Account status check stopped:', e?.code));
  }, [user]);

  return (
    <AuthCtx.Provider value={{ user, profile, setProfile, org, setOrg, orgRole, setOrgRole, loading: user === undefined, accountError }}>
      {children}
    </AuthCtx.Provider>
  );
}

// ─── Email verification wall ───────────────────────────────────────────────────
const VERIFY_CHECK_MS = 4000;

function VerifyEmailWall({ user }) {
  const [sent, setSent]       = useState(false);
  const [offline, setOffline]   = useState(false);
  const [cooldown, setCooldown] = useState(false);
  const [sendError, setSendError] = useState('');

  async function resend() {
    if (cooldown) return;
    setSendError(''); setSent(false);
    try {
      await sendBrandedVerification(user);
      setSent(true);
      setCooldown(true);
      setTimeout(() => setCooldown(false), 60000);
    } catch (e) {
      console.error('Verification email failed:', e?.code, e?.message);
      const msgs = {
        'auth/too-many-requests':          "We've sent several emails already. Please wait a few minutes, then try again.",
        'auth/unauthorized-continue-uri':  "We couldn't send the email because of a setup problem on our side. Please contact support.",
        'auth/invalid-continue-uri':       "We couldn't send the email because of a setup problem on our side. Please contact support.",
        'auth/network-request-failed':     'Check your internet connection and try again.',
      };
      setSendError(msgs[e?.code] || `We couldn't send the email (${e?.code || 'unknown error'}). Please try again.`);
    }
  }

  // Move on by itself once the link has been opened, in this browser or on
  // another device: check when they come back to this tab, and every few seconds
  // while it's on screen.
  useEffect(() => {
    let checking = false, stopped = false;
    async function check() {
      if (checking || stopped || document.visibilityState !== 'visible') return;
      checking = true;
      try {
        await user.reload();
        if (user.emailVerified) {
          await user.getIdToken(true); // security rules read the verified flag from the token
          if (stopped) return;
          stopped = true;
          // Neither call above fires onAuthStateChanged, so reload the page: that
          // clears this screen and re-runs the pending-invite check as verified.
          window.location.reload();
          return;
        }
        if (!stopped) setOffline(false);
      } catch (e) {
        console.error('Verification check failed:', e?.code, e?.message);
        if (!stopped) setOffline(true);
      } finally {
        checking = false;
      }
    }
    check();
    const timer = setInterval(check, VERIFY_CHECK_MS);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
    };
  }, [user]);

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'linear-gradient(160deg, #fdf6f5 0%, #ffffff 60%)', padding: 24 }}>
      <div style={{ maxWidth: 420, width: '100%', background: '#fff', borderRadius: 24, padding: '40px 36px', boxShadow: '0 4px 32px rgba(80,40,30,0.08)', textAlign: 'center' }}>
        <div style={{ width: 56, height: 56, borderRadius: '50%', background: '#fdf0f0', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px' }}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#c06060" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>
        </div>
        <h2 style={{ fontFamily: '"Lora", Georgia, serif', fontSize: 22, color: '#26201a', marginBottom: 10 }}>Verify your email</h2>
        <p style={{ fontSize: 14, color: '#8a7a6a', lineHeight: 1.65, marginBottom: 28 }}>
          We sent a verification link to <strong>{user.email}</strong>. Click the link in that email and Aiden will open by itself. If you don't see it within a few minutes, check your spam or junk folder.
        </p>
        {sent && (
          <p style={{ fontSize: 13, color: '#5a8a6a', background: '#f0f7f4', borderRadius: 10, padding: '10px 14px', marginBottom: 16 }}>
            Verification email sent — check your inbox, and your spam or junk folder.
          </p>
        )}
        {offline && (
          <p role="status" style={{ fontSize: 13, color: '#8a6126', background: '#fdf8ec', borderRadius: 10, padding: '10px 14px', marginBottom: 16 }}>
            We're having trouble checking your email status. Check your internet connection. We'll keep trying.
          </p>
        )}
        {sendError && (
          <p role="alert" style={{ fontSize: 13, color: '#c0392b', background: '#fdf5f5', borderRadius: 10, padding: '10px 14px', marginBottom: 16 }}>
            {sendError}
          </p>
        )}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <button onClick={resend} disabled={cooldown}
            style={{ background: 'none', border: '1px solid #ede5d8', borderRadius: 12, padding: '12px 0', fontSize: 14, fontWeight: 600, color: cooldown ? '#b4aca2' : '#26201a', cursor: cooldown ? 'default' : 'pointer' }}>
            {cooldown ? 'Email sent (wait 60s to resend)' : 'Resend verification email'}
          </button>
          <button onClick={() => signOut(auth)}
            style={{ background: 'none', border: 'none', fontSize: 13, color: '#b4aca2', cursor: 'pointer', padding: '6px 0' }}>
            Sign out
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Route guards ──────────────────────────────────────────────────────────────
function ProtectedRoute({ children }) {
  const { user, profile, setProfile, loading, accountError } = useAuth();
  if (accountError) return <AccountRetry />;
  if (loading) return <Spinner />;
  if (!user) return <Navigate to="/login" replace />;
  // Disabled by an admin: AuthProvider is signing them out
  if (profile?.status === 'disabled') return <Spinner />;
  // Require email verification (Google sign-in users are always verified)
  if (!user.emailVerified) return <VerifyEmailWall user={user} />;
  if (needsTerms(profile)) {
    return (
      <div style={{ height: '100vh' }}>
        <TermsGate uid={user.uid} onAgreed={() => setProfile(p => ({ ...p, ...termsFields() }))} onSignOut={() => signOut(auth)} />
      </div>
    );
  }
  return <>{children}<AiPermission uid={user.uid} /></>;
}

function AdminRoute({ children }) {
  const { user, profile, loading, accountError } = useAuth();
  if (accountError) return <AccountRetry />;
  if (loading) return <Spinner />;
  if (!user) return <Navigate to="/login" replace />;
  if (!user.emailVerified) return <VerifyEmailWall user={user} />;
  if (profile?.status === 'disabled') return <Spinner />;
  if (profile?.role !== 'admin') return <Navigate to="/account" replace />;
  return children;
}

// Invites can be viewed signed out, but accepting one needs a verified email
function InviteRoute({ children }) {
  const { user, accountError } = useAuth();
  if (accountError) return <AccountRetry />;
  if (user && !user.emailVerified) return <VerifyEmailWall user={user} />;
  return children;
}

function AccountRetry() {
  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <div role="alert" style={{ maxWidth: 360, textAlign: 'center' }}>
        <h2 style={{ fontFamily: '"Lora", Georgia, serif', fontSize: 22, color: '#26201a', marginBottom: 10 }}>We couldn't load your account</h2>
        <p style={{ fontSize: 14, color: '#6b5c52', lineHeight: 1.65, marginBottom: 24 }}>
          Your records are safe. We're not showing them yet so nothing gets saved to the wrong place. Check your internet connection and try again.
        </p>
        <button onClick={() => window.location.reload()}
          style={{ width: '100%', background: '#904848', color: '#fff', border: 'none', borderRadius: 12, padding: '13px 0', fontSize: 15, fontWeight: 700, cursor: 'pointer', marginBottom: 6 }}>
          Try again
        </button>
        <button onClick={() => signOut(auth)}
          style={{ background: 'none', border: 'none', fontSize: 14, color: '#6b5c52', cursor: 'pointer', padding: '10px 0' }}>
          Sign out
        </button>
      </div>
    </div>
  );
}

function Spinner() {
  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ width: 36, height: 36, border: '3px solid #ede5d8', borderTopColor: '#904848', borderRadius: '50%', animation: 'spin 0.7s linear infinite' }} />
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}

// ─── App ───────────────────────────────────────────────────────────────────────
export default function App() {
  return (
    <AccessibilityProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/"             element={<Landing />} />
            <Route path="/individuals"  element={<ForIndividuals />} />
            <Route path="/businesses"   element={<ForBusinesses />} />
            <Route path="/faq"          element={<FAQ />} />
            <Route path="/contact"      element={<Contact />} />
            <Route path="/login"   element={<Login />} />
            <Route path="/home"      element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
            <Route path="/care"      element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
            <Route path="/calendar"  element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
            <Route path="/todo"      element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
            <Route path="/resources" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
            <Route path="/handoff"   element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
            <Route path="/myshift"   element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
            <Route path="/activity"  element={<Navigate to="/home" replace />} />
            <Route path="/reports"   element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
            <Route path="/staffchats" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
            <Route path="/overview"  element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
            <Route path="/chat"      element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
            <Route path="/settings"  element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
            <Route path="/dashboard" element={<Navigate to="/home" replace />} />
            <Route path="/account"   element={<ProtectedRoute><Account /></ProtectedRoute>} />
            <Route path="/org"       element={<ProtectedRoute><Org /></ProtectedRoute>} />
            <Route path="/admin"     element={<AdminRoute><Admin /></AdminRoute>} />
            <Route path="/privacy"   element={<PrivacyPolicy />} />
            <Route path="/terms"     element={<Terms />} />
            <Route path="/meds/:token"   element={<PublicMeds />} />
            <Route path="/help/:token"   element={<HelpPage />} />
            <Route path="/verify-email"  element={<VerifyEmail />} />
            <Route path="/join"          element={<InviteRoute><JoinOrg /></InviteRoute>} />
            <Route path="*"              element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </AccessibilityProvider>
  );
}
