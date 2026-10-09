import { AiSetting } from '../Agreements';
import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { updatePassword, updateEmail, deleteUser, EmailAuthProvider, reauthenticateWithCredential, sendPasswordResetEmail, signOut } from 'firebase/auth';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { doc, updateDoc, deleteDoc, collection, getDocs, writeBatch, setDoc } from 'firebase/firestore';
import { ref as storageRef, uploadBytes, getDownloadURL } from 'firebase/storage';
import { User, Shield, Trash2, Save, ArrowRight, Heart, Check, Building2, Users, ChevronRight, Camera, Bell, RefreshCw, FileText, Activity } from 'lucide-react';
import { Switch } from '@base-ui-components/react/switch';
import { auth, db, storage } from '../firebase';
import { useAuth } from '../App';
import { pendo } from '../pendo';
import DashboardLayout from './dashboard/DashboardLayout';
import { C, serif, card, cardOutline } from '../theme';
import { useFieldErrors, FieldError, errBorder, requiredError, emailError, phoneError, firstError } from '../validation';
import { saveTokens } from '../secureTokens';
import { gcalTokenKey, exchangeGCalCode, fetchGCalUserEmail } from '../gcal';
import { epicAccountKey, exchangeEpicCode, EPIC_FHIR_R4 } from '../epic';
import { fetchEpicPatientProfile } from '../epicProfile';
import { UpgradeModal, RoleBadge, ORG_TYPES } from './Org';
import { useBusinessAllowed } from '../businessBeta';
import { serverMessage } from '../serverMessage';

function Card({ children, style }) {
  return (
    <div style={{ ...card, ...style }}>
      {children}
    </div>
  );
}

export default function Account() {
  const { user, profile, setProfile, org, orgRole } = useAuth();
  const navigate = useNavigate();
  const [showUpgrade, setShowUpgrade] = useState(false);
  const businessAllowed = useBusinessAllowed(user?.uid, !org);

  const origName  = profile?.name || '';
  const origEmail = user?.email || '';

  const [fullName,  setFullName]  = useState(origName);
  const [emailEdit, setEmailEdit] = useState(origEmail);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSaved, setProfileSaved]   = useState(false);
  const [profileError, setProfileError]   = useState('');

  const [emailServerErr, setEmailServerErr] = useState('');
  const isDirty = fullName.trim() !== origName || emailEdit.trim() !== origEmail;
  const canSave = isDirty && !savingProfile;
  const { errors: profileErrors, check: checkProfile } = useFieldErrors(sub => ({
    name:  requiredError(fullName, 'Full name', sub),
    email: firstError(requiredError(emailEdit, 'Email address', sub), emailError(emailEdit, sub), emailServerErr),
  }));

  const [avatarUrl, setAvatarUrl]     = useState(profile?.avatarUrl || null);
  const [avatarUploading, setAvatarUploading] = useState(false);

  const [resetSent, setResetSent] = useState(false);
  const [resetting, setResetting] = useState(false);

  const [delConfirm, setDelConfirm] = useState('');
  const [deleting, setDeleting]   = useState(false);
  const [delError, setDelError]   = useState('');

  // ── Reminder & notification preferences ──────────────────────────────────────
  const [notifEmail,        setNotifEmail]        = useState(profile?.notifEmail        ?? true);
  const [notifSms,          setNotifSms]           = useState(profile?.notifSms          ?? false);
  const [notifPhone,        setNotifPhone]         = useState(profile?.notifPhone         || '');
  const [notifHandoffNotes, setNotifHandoffNotes]  = useState(profile?.notifHandoffNotes  ?? true);
  const [notifTeamActivity, setNotifTeamActivity]  = useState(profile?.notifTeamActivity  ?? true);
  const [notifSaving,       setNotifSaving]        = useState(false);
  const [notifSaved,        setNotifSaved]         = useState(false);
  const { errors: notifErrors, check: checkNotif } = useFieldErrors(sub => ({
    phone: firstError(notifSms ? requiredError(notifPhone, 'Phone number', sub) : '', phoneError(notifPhone, sub)),
  }));

  async function saveNotifPrefs() {
    if (!checkNotif()) return;
    setNotifSaving(true);
    try {
      const updates = { notifEmail, notifSms, notifPhone: notifPhone.trim(), notifHandoffNotes, notifTeamActivity };
      await updateDoc(doc(db, 'users', user.uid), updates);
      setProfile(p => ({ ...p, ...updates }));
      setNotifSaved(true);
      setTimeout(() => setNotifSaved(false), 2500);
    } catch (e) { console.error('Failed to save reminder prefs:', e); }
    setNotifSaving(false);
  }

  const [demoResetting, setDemoResetting] = useState(false);
  async function handleResetDemoData() {
    if (!user) return;
    setDemoResetting(true);
    const SUBCOLS = ['recipients', 'appointments', 'doctors', 'logistics', 'resources', 'careChanges', 'medications', 'medicationSchedules', 'doseLogs'];
    try {
      const batch = writeBatch(db);
      for (const col of SUBCOLS) {
        const snap = await getDocs(collection(db, 'users', user.uid, col));
        snap.docs.forEach(d => batch.delete(d.ref));
      }
      batch.update(doc(db, 'users', user.uid), { seeded: false });
      await batch.commit();
      window.location.href = '/';
    } catch (e) {
      console.error('Reset failed:', e);
      setDemoResetting(false);
    }
  }

  // ── OAuth callbacks — exchange code, write tokens, redirect to /settings ──────
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code   = params.get('code');
    const state  = params.get('state');
    if (!code || state !== 'gcal_connect' || !user) return;
    window.history.replaceState({}, '', window.location.pathname);
    (async () => {
      try {
        const tokens = await exchangeGCalCode(code, user.uid);
        if (tokens.access_token) {
          const email = await fetchGCalUserEmail(tokens.access_token);
          const key   = email ? gcalTokenKey(email) : 'gcal_unknown';
          await saveTokens(user.uid, key, { accessToken: tokens.access_token, refreshToken: tokens.refresh_token || null, expiresAt: Date.now() + (tokens.expires_in || 3600) * 1000 });
          await setDoc(doc(db, 'users', user.uid, 'connections', 'status'), { googleCalendars: { [key]: { email: email || '', connectedAt: Date.now() } } }, { merge: true });
        }
      } catch (e) { console.error('GCal exchange error:', e); }
      navigate('/settings?connected=gcal');
    })();
  }, [user]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code   = params.get('code');
    const state  = params.get('state');
    if (!code || state !== 'epic_connect' || !user) return;
    window.history.replaceState({}, '', window.location.pathname);
    (async () => {
      try {
        const tokens = await exchangeEpicCode(code, user.uid);
        if (tokens.access_token) {
          const patientId = tokens.patient || '';
          const key       = epicAccountKey(patientId);
          await saveTokens(user.uid, key, { accessToken: tokens.access_token, refreshToken: tokens.refresh_token || null, expiresAt: Date.now() + (tokens.expires_in || 3600) * 1000, patientId });
          const profile   = await fetchEpicPatientProfile(EPIC_FHIR_R4, tokens.access_token, patientId);
          await setDoc(doc(db, 'users', user.uid, 'connections', 'status'), { epicAccounts: { [key]: { connectedAt: Date.now(), patientId, ...profile } } }, { merge: true });
        }
      } catch (e) { console.error('Epic exchange error:', e); }
      navigate('/settings?connected=epic');
    })();
  }, [user]); // eslint-disable-line react-hooks/exhaustive-deps

  async function resizeImage(file, maxSize = 200) {
    return new Promise(resolve => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        const scale = Math.min(maxSize / img.width, maxSize / img.height, 1);
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        const canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(url);
        canvas.toBlob(resolve, 'image/jpeg', 0.85);
      };
      img.src = url;
    });
  }

  async function handleAvatarChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setAvatarUploading(true);
    try {
      const blob = await resizeImage(file, 200);
      const sRef = storageRef(storage, `users/${user.uid}/avatar.jpg`);
      await uploadBytes(sRef, blob, { contentType: 'image/jpeg' });
      const url = await getDownloadURL(sRef);
      await updateDoc(doc(db, 'users', user.uid), { avatarUrl: url });
      setAvatarUrl(url);
      setProfile(p => ({ ...p, avatarUrl: url }));
    } catch { /* silently ignore upload errors */ }
    setAvatarUploading(false);
  }

  async function saveProfile() {
    if (savingProfile) return;
    setEmailServerErr('');
    if (!checkProfile()) return;
    setSavingProfile(true); setProfileError(''); setProfileSaved(false);
    try {
      const updates = { name: fullName.trim() };
      await updateDoc(doc(db, 'users', user.uid), updates);
      if (updates.name !== origName) pendo.track('profile_name_updated', { is_first_time_set: !origName });
      setProfile(p => ({ ...p, ...updates }));

      if (emailEdit.trim() && emailEdit.trim() !== user.email) {
        await updateEmail(auth.currentUser, emailEdit.trim());
        await updateDoc(doc(db, 'users', user.uid), { email: emailEdit.trim() });
      }

      setProfileSaved(true);
      setTimeout(() => setProfileSaved(false), 2500);
    } catch (e) {
      const emailMsgs = {
        'auth/requires-recent-login': 'Please sign out and sign in again before changing your email.',
        'auth/email-already-in-use': 'That email is already in use by another account.',
        'auth/invalid-email': 'Please enter a valid email address.',
      };
      if (emailMsgs[e.code]) setEmailServerErr(emailMsgs[e.code]);
      else setProfileError('Could not save — please try again.');
    }
    setSavingProfile(false);
  }

  async function sendReset() {
    setResetting(true);
    await sendPasswordResetEmail(auth, user.email);
    pendo.track('password_reset_requested', { source: 'account_settings' });
    setResetSent(true); setResetting(false);
  }

  // Deletes everything on the server (profile, all care data, uploaded files,
  // share links, org membership, sign-in account) — see the deleteAccount function
  async function handleDelete() {
    if (delConfirm !== user.email) return;
    setDeleting(true); setDelError('');
    try {
      await httpsCallable(getFunctions(), 'deleteAccount', { timeout: 300000 })();
      pendo.track('account_deleted', {
        account_age_days: profile?.createdAt?.toDate ? Math.floor((Date.now() - profile.createdAt.toDate()) / 86400000) : null,
        role: profile?.role || 'user',
      });
      await signOut(auth).catch(() => {});
      navigate('/');
    } catch (e) {
      const reason = serverMessage(e);
      pendo.track('account_deletion_failed', {
        error_code: e.code || 'unknown',
        requires_recent_login: reason.includes('recent-login-required'),
      });
      if (reason.includes('recent-login-required')) {
        setDelError('For security, please sign out and sign in again, then delete your account within 10 minutes.');
      } else if (reason.includes('org-owner-with-members')) {
        setDelError('You own a Business organization that still has other members. On the team page, make someone else the owner, or dissolve the organization, first.');
      } else {
        setDelError('Something went wrong. Please try again.');
      }
      setDeleting(false);
    }
  }

  const memberSince = profile?.createdAt?.toDate
    ? profile.createdAt.toDate().toLocaleDateString('en-US', { year: 'numeric', month: 'long' })
    : 'N/A';

  return (
    <DashboardLayout active="account">
      {showUpgrade && (
        <UpgradeModal
          onClose={() => setShowUpgrade(false)}
          onUpgraded={() => { setShowUpgrade(false); navigate('/org'); }}
        />
      )}
      <div className="page-body" style={{ maxWidth: 680, margin: '0 auto', paddingBottom: 60 }}>

        {/* Header */}
        <div style={{ marginBottom: 32 }}>
          <p style={{ fontSize: 12, fontWeight: 800, letterSpacing: 1, color: C.roseDark, textTransform: 'uppercase', marginBottom: 8 }}>
            {org ? org.name : 'My Account'}
          </p>
          <h1 style={{ fontFamily: serif, fontSize: 32, color: C.text, letterSpacing: -0.5 }}>Settings</h1>
        </div>

        {/* Profile */}
        <Card style={{ marginBottom: 16 }}>
          {/* Avatar + summary row */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 24, paddingBottom: 24, borderBottom: `1px solid ${C.border}` }}>
            {/* Avatar with upload */}
            <div style={{ position: 'relative', flexShrink: 0 }}>
              <div style={{ width: 72, height: 72, borderRadius: '50%', background: C.roseDark, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 24, fontWeight: 800, overflow: 'hidden' }}>
                {avatarUrl
                  ? <img src={avatarUrl} alt="avatar" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  : (profile?.name || '?')[0].toUpperCase()
                }
              </div>
              <label title="Upload photo" style={{ position: 'absolute', bottom: 0, right: 0, width: 24, height: 24, borderRadius: '50%', background: '#fff', border: `1.5px solid ${C.border}`, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', boxShadow: '0 1px 4px rgba(0,0,0,0.12)' }}>
                {avatarUploading
                  ? <div style={{ width: 10, height: 10, border: '2px solid #ccc', borderTopColor: C.roseDark, borderRadius: '50%', animation: 'spin 0.6s linear infinite' }} />
                  : <Camera size={12} color={C.muted} />
                }
                <input type="file" accept="image/*" style={{ display: 'none' }} onChange={handleAvatarChange} />
              </label>
            </div>
            {/* Name / type badge / since */}
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <p style={{ fontSize: 17, fontWeight: 800, color: C.text, margin: 0 }}>
                  {profile?.name || 'Your name not set'}
                </p>
                <span style={{ background: org ? C.primary + '18' : C.rose + '30', color: org ? C.primary : C.roseDark, borderRadius: 20, padding: '3px 10px', fontSize: 11, fontWeight: 800, letterSpacing: 0.5, whiteSpace: 'nowrap' }}>
                  {org ? 'BUSINESS' : 'INDIVIDUAL'}
                </span>
              </div>
              <p style={{ fontSize: 12, color: C.mutedLight, margin: '4px 0 0' }}>Member since {memberSince}</p>
            </div>
            {profile?.role === 'admin' && (
              <span style={{ marginLeft: 'auto', flexShrink: 0, background: C.roseDark + '15', color: C.roseDark, border: `1px solid ${C.roseDark}30`, borderRadius: 20, padding: '4px 12px', fontSize: 11, fontWeight: 800, letterSpacing: 0.5 }}>ADMIN</span>
            )}
          </div>

          {/* Edit fields */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: C.mutedLight, letterSpacing: 0.8, textTransform: 'uppercase', marginBottom: 6 }}>Full name</label>
            <input value={fullName} onChange={e => setFullName(e.target.value)} placeholder="Your name"
              style={{ width: '100%', background: C.bgWarm, border: `1px solid ${C.border}`, borderRadius: 10, padding: '11px 14px', fontSize: 14, color: C.text, outline: 'none', boxSizing: 'border-box', ...errBorder(profileErrors.name) }} />
            <FieldError msg={profileErrors.name} />
          </div>
          <div style={{ marginBottom: 16 }}>
            <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: C.mutedLight, letterSpacing: 0.8, textTransform: 'uppercase', marginBottom: 6 }}>Email address</label>
            <input value={emailEdit} onChange={e => { setEmailEdit(e.target.value); setEmailServerErr(''); }} type="email" placeholder="your@email.com"
              style={{ width: '100%', background: C.bgWarm, border: `1px solid ${C.border}`, borderRadius: 10, padding: '11px 14px', fontSize: 14, color: C.text, outline: 'none', boxSizing: 'border-box', ...errBorder(profileErrors.email) }} />
            <FieldError msg={profileErrors.email} />
          </div>

          {profileError && <p style={{ fontSize: 13, color: C.coral, marginBottom: 12 }}>{profileError}</p>}

          <button onClick={saveProfile} disabled={!canSave}
            style={{ display: 'flex', alignItems: 'center', gap: 6, background: profileSaved ? '#4a9e7a' : canSave ? C.roseDark : C.border, color: canSave || profileSaved ? '#fff' : C.mutedLight, border: 'none', borderRadius: 10, padding: '11px 20px', fontSize: 13, fontWeight: 700, cursor: canSave ? 'pointer' : 'default', transition: 'background 0.3s' }}>
            {profileSaved ? <><Check size={14} /> Saved</> : savingProfile ? 'Saving…' : <><Save size={14} /> Save changes</>}
          </button>
          <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
        </Card>

        {/* Organization — shown when user is in an org */}
        {org && (() => {
          const canAdmin  = orgRole === 'owner' || orgRole === 'admin';
          const roleDescs = {
            owner:     'Full control — org settings, all members, and all data.',
            admin:     'Invite/remove members, edit org settings, and manage all care data.',
            caregiver: 'Add, edit, and view all care recipients and their information.',
            viewer:    'Read-only access to care recipients. Cannot make changes.',
          };
          return (
            <Card style={{ marginBottom: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 20 }}>
                <Building2 size={17} color={C.primary} />
                <h2 style={{ fontSize: 16, fontWeight: 800, color: C.text }}>Organization</h2>
                <span style={{ marginLeft: 'auto', background: C.primary + '15', color: C.primary, borderRadius: 20, padding: '3px 10px', fontSize: 11, fontWeight: 800, letterSpacing: 0.5 }}>BUSINESS</span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '14px 16px', background: C.bgWarm, borderRadius: 12, marginBottom: 16 }}>
                <div style={{ width: 42, height: 42, borderRadius: 12, background: C.primary + '20', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <Building2 size={20} color={C.primary} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p style={{ fontSize: 15, fontWeight: 800, color: C.text, margin: 0 }}>{org.name}</p>
                  <p style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>{ORG_TYPES.find(t => t.value === org.type)?.label || org.type}</p>
                </div>
                <RoleBadge role={orgRole} />
              </div>

              <div style={{ padding: '12px 16px', background: '#f8f4f0', borderRadius: 10, marginBottom: 16, display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                <Shield size={14} color={C.muted} style={{ marginTop: 1, flexShrink: 0 }} />
                <p style={{ fontSize: 13, color: C.muted, margin: 0, lineHeight: 1.55 }}>
                  <strong>Your role: </strong>{roleDescs[orgRole] || ''}
                </p>
              </div>

              {canAdmin && (
                <button onClick={() => navigate('/org')}
                  style={{ display: 'flex', alignItems: 'center', gap: 6, background: C.primary, color: '#fff', border: 'none', borderRadius: 10, padding: '10px 18px', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
                  <Users size={14} /> Manage team & org settings <ChevronRight size={13} />
                </button>
              )}
              {!canAdmin && (
                <button onClick={() => navigate('/org')}
                  style={{ display: 'flex', alignItems: 'center', gap: 6, background: C.bgWarm, color: C.muted, border: `1px solid ${C.border}`, borderRadius: 10, padding: '10px 18px', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
                  <Users size={14} /> View team
                </button>
              )}
            </Card>
          );
        })()}

        {/* Password */}
        <Card style={{ marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 20 }}>
            <Shield size={17} color={C.primary} />
            <h2 style={{ fontSize: 16, fontWeight: 800, color: C.text }}>Password</h2>
          </div>
          {resetSent ? (
            <div style={{ background: '#f0f7f4', border: '1px solid #8ab5a060', borderRadius: 12, padding: 16 }}>
              <p style={{ fontSize: 14, fontWeight: 700, color: '#3a6e58', marginBottom: 4 }}>Reset email sent!</p>
              <p style={{ fontSize: 13, color: '#5a8e78', lineHeight: 1.65 }}>Check your inbox at <strong>{user?.email}</strong> for a password reset link.</p>
            </div>
          ) : (
            <>
              <p style={{ fontSize: 14, color: C.muted, marginBottom: 16, lineHeight: 1.65 }}>We'll email you a secure link to reset your password.</p>
              <button onClick={sendReset} disabled={resetting}
                style={{ display: 'flex', alignItems: 'center', gap: 6, background: C.primaryLight, color: C.primaryDark, border: `1px solid ${C.primary}30`, borderRadius: 10, padding: '11px 18px', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
                {resetting ? 'Sending…' : <><ArrowRight size={14} /> Send password reset email</>}
              </button>
            </>
          )}
        </Card>

        {/* Notifications */}
        <Card style={{ marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
            <Bell size={17} color={C.primary} />
            <h2 style={{ fontSize: 16, fontWeight: 800, color: C.text }}>Notifications</h2>
          </div>
          <p style={{ fontSize: 14, color: C.muted, marginBottom: 20, lineHeight: 1.65 }}>
            {org ? 'Control how Aiden keeps you in the loop for your team and residents.' : 'Get notified 1 week and 1 day before upcoming appointments.'}
          </p>

          {org && (
            <>
              <p style={{ fontSize: 11, fontWeight: 800, color: C.mutedLight, letterSpacing: 0.8, textTransform: 'uppercase', marginBottom: 10 }}>Team alerts</p>

              {/* Handoff notes */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10, padding: '12px 14px', background: C.bgWarm, borderRadius: 12, border: `1px solid ${C.border}` }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <FileText size={15} color={C.muted} />
                  <div>
                    <p style={{ fontSize: 14, fontWeight: 700, color: C.text, margin: 0 }}>Handoff notes</p>
                    <p style={{ fontSize: 12, color: C.mutedLight, margin: '2px 0 0' }}>When a teammate posts a new handoff note</p>
                  </div>
                </div>
                <Switch.Root checked={notifHandoffNotes} onCheckedChange={setNotifHandoffNotes}
                  style={{ width: 44, height: 24, borderRadius: 12, background: notifHandoffNotes ? C.roseDark : C.border, border: 'none', cursor: 'pointer', position: 'relative', flexShrink: 0, padding: 0 }}>
                  <Switch.Thumb style={{ position: 'absolute', top: 3, left: notifHandoffNotes ? 22 : 3, width: 18, height: 18, borderRadius: '50%', background: '#fff', transition: 'left 0.2s', boxShadow: '0 1px 3px rgba(0,0,0,0.2)' }} />
                </Switch.Root>
              </div>

              {/* Team activity — owner/admin only */}
              {(orgRole === 'owner' || orgRole === 'admin') && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10, padding: '12px 14px', background: C.bgWarm, borderRadius: 12, border: `1px solid ${C.border}` }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <Activity size={15} color={C.muted} />
                    <div>
                      <p style={{ fontSize: 14, fontWeight: 700, color: C.text, margin: 0 }}>Team activity digest</p>
                      <p style={{ fontSize: 12, color: C.mutedLight, margin: '2px 0 0' }}>Daily summary of care changes logged by your team</p>
                    </div>
                  </div>
                  <Switch.Root checked={notifTeamActivity} onCheckedChange={setNotifTeamActivity}
                    style={{ width: 44, height: 24, borderRadius: 12, background: notifTeamActivity ? C.roseDark : C.border, border: 'none', cursor: 'pointer', position: 'relative', flexShrink: 0, padding: 0 }}>
                    <Switch.Thumb style={{ position: 'absolute', top: 3, left: notifTeamActivity ? 22 : 3, width: 18, height: 18, borderRadius: '50%', background: '#fff', transition: 'left 0.2s', boxShadow: '0 1px 3px rgba(0,0,0,0.2)' }} />
                  </Switch.Root>
                </div>
              )}

              <p style={{ fontSize: 11, fontWeight: 800, color: C.mutedLight, letterSpacing: 0.8, textTransform: 'uppercase', margin: '18px 0 10px' }}>Appointment reminders</p>
            </>
          )}

          {/* Email toggle */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14, padding: '12px 14px', background: C.bgWarm, borderRadius: 12, border: `1px solid ${C.border}` }}>
            <div>
              <p style={{ fontSize: 14, fontWeight: 700, color: C.text, margin: 0 }}>Email reminders</p>
              <p style={{ fontSize: 12, color: C.mutedLight, margin: '2px 0 0' }}>A week before and the day before, to {user?.email}</p>
            </div>
            <Switch.Root checked={notifEmail} onCheckedChange={setNotifEmail}
              style={{ width: 44, height: 24, borderRadius: 12, background: notifEmail ? C.roseDark : C.border, border: 'none', cursor: 'pointer', position: 'relative', flexShrink: 0, padding: 0 }}>
              <Switch.Thumb style={{ position: 'absolute', top: 3, left: notifEmail ? 22 : 3, width: 18, height: 18, borderRadius: '50%', background: '#fff', transition: 'left 0.2s', boxShadow: '0 1px 3px rgba(0,0,0,0.2)' }} />
            </Switch.Root>
          </div>

          {/* Phone number */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: C.mutedLight, letterSpacing: 0.8, textTransform: 'uppercase', marginBottom: 6 }}>
              Phone number for text reminders
            </label>
            <input
              value={notifPhone}
              onChange={e => setNotifPhone(e.target.value)}
              placeholder="+1 (555) 200-1000"
              type="tel"
              style={{ width: '100%', background: C.bgWarm, border: `1px solid ${C.border}`, borderRadius: 10, padding: '11px 14px', fontSize: 14, color: C.text, outline: 'none', boxSizing: 'border-box', ...errBorder(notifErrors.phone) }}
            />
            <FieldError msg={notifErrors.phone} />
          </div>

          {/* SMS toggle — only shown when a phone number is entered */}
          {notifPhone.trim() && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14, padding: '12px 14px', background: C.bgWarm, borderRadius: 12, border: `1px solid ${C.border}` }}>
              <div>
                <p style={{ fontSize: 14, fontWeight: 700, color: C.text, margin: 0 }}>Text reminders</p>
                <p style={{ fontSize: 12, color: C.mutedLight, margin: '2px 0 0' }}>SMS to {notifPhone}</p>
              </div>
              <Switch.Root checked={notifSms} onCheckedChange={setNotifSms}
                style={{ width: 44, height: 24, borderRadius: 12, background: notifSms ? C.roseDark : C.border, border: 'none', cursor: 'pointer', position: 'relative', flexShrink: 0, padding: 0 }}>
                <Switch.Thumb style={{ position: 'absolute', top: 3, left: notifSms ? 22 : 3, width: 18, height: 18, borderRadius: '50%', background: '#fff', transition: 'left 0.2s', boxShadow: '0 1px 3px rgba(0,0,0,0.2)' }} />
              </Switch.Root>
            </div>
          )}

          <button onClick={saveNotifPrefs} disabled={notifSaving}
            style={{ display: 'flex', alignItems: 'center', gap: 6, background: notifSaved ? '#4a9e7a' : C.roseDark, color: '#fff', border: 'none', borderRadius: 10, padding: '11px 20px', fontSize: 13, fontWeight: 700, cursor: notifSaving ? 'default' : 'pointer', transition: 'background 0.3s' }}>
            {notifSaved ? <><Check size={14} /> Saved</> : notifSaving ? 'Saving…' : <><Save size={14} /> Save settings</>}
          </button>
        </Card>

        {/* AI features */}
        <Card style={{ marginBottom: 16 }}>
          <AiSetting uid={user.uid} />
        </Card>

        {/* Account type — only shown for individual accounts (org users see the Organization card above) */}
        {!org && (
          <Card style={{ marginBottom: 16 }}>
            <p style={{ fontSize: 11, fontWeight: 800, color: C.mutedLight, letterSpacing: 1, textTransform: 'uppercase', marginBottom: 14 }}>Account type</p>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
              <div style={{ width: 36, height: 36, borderRadius: 10, background: C.rose + '30', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <Heart size={18} color={C.roseDark} />
              </div>
              <div>
                <span style={{ fontSize: 16, fontWeight: 800, color: C.text }}>Individual</span>
                <p style={{ fontSize: 13, color: C.muted, marginTop: 2 }}>Up to 3 care recipients</p>
              </div>
            </div>
            {businessAllowed && (
              <button onClick={() => setShowUpgrade(true)}
                style={{ display: 'flex', alignItems: 'center', gap: 7, background: 'none', border: `1px solid ${C.border}`, borderRadius: 10, padding: '9px 16px', fontSize: 13, fontWeight: 700, color: C.text, cursor: 'pointer' }}>
                <Building2 size={14} color={C.muted} /> Upgrade to Business
              </button>
            )}
          </Card>
        )}

        {/* Admin link */}
        {profile?.role === 'admin' && (
          <Card style={{ marginBottom: 16, background: C.roseDark + '08', boxShadow: cardOutline(`${C.roseDark}20`) }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div>
                <p style={{ fontSize: 15, fontWeight: 800, color: C.roseDark, marginBottom: 4 }}>Admin panel</p>
                <p style={{ fontSize: 13, color: C.muted }}>Manage all users, roles, and account statuses.</p>
              </div>
              <a href="/admin" style={{ display: 'flex', alignItems: 'center', gap: 6, background: C.roseDark, color: '#fff', textDecoration: 'none', borderRadius: 10, padding: '10px 18px', fontSize: 13, fontWeight: 700 }}>
                Open admin <ArrowRight size={14} />
              </a>
            </div>
          </Card>
        )}

        {/* Dev-only: reset account to its new-account state */}
        {import.meta.env.DEV && (
          <Card style={{ marginBottom: 16, boxShadow: cardOutline('#e0c060'), background: '#fffdf0' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
              <RefreshCw size={16} color="#b08000" />
              <h2 style={{ fontSize: 15, fontWeight: 800, color: '#7a5c00' }}>Reset to new account</h2>
              <span style={{ fontSize: 11, fontWeight: 700, color: '#b08000', background: '#fff0c0', border: '1px solid #e0c060', borderRadius: 6, padding: '2px 7px' }}>DEV ONLY</span>
            </div>
            <p style={{ fontSize: 13, color: '#8a7020', lineHeight: 1.6, marginBottom: 14 }}>
              Deletes all your care data and returns the account to how a new account starts: empty for Individual accounts, one sample recipient and to-do for Business accounts. Redirects to home on completion.
            </p>
            <button onClick={handleResetDemoData} disabled={demoResetting}
              style={{ display: 'flex', alignItems: 'center', gap: 7, background: demoResetting ? C.border : '#c09000', color: '#fff', border: 'none', borderRadius: 10, padding: '10px 18px', fontSize: 13, fontWeight: 700, cursor: demoResetting ? 'default' : 'pointer' }}>
              <RefreshCw size={13} /> {demoResetting ? 'Resetting…' : 'Reset account data'}
            </button>
          </Card>
        )}

        {/* Delete account */}
        <Card style={{ boxShadow: cardOutline(`${C.coral}30`), background: '#fffaf9' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
            <Trash2 size={17} color={C.coral} />
            <h2 style={{ fontSize: 16, fontWeight: 800, color: C.text }}>Delete account</h2>
          </div>
          <p style={{ fontSize: 14, color: C.muted, lineHeight: 1.65, marginBottom: 16 }}>
            This permanently deletes your account and all associated data. This cannot be undone.
          </p>
          <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: C.muted, marginBottom: 8 }}>
            Type your email address to confirm: <strong>{user?.email}</strong>
          </label>
          <input value={delConfirm} onChange={e => setDelConfirm(e.target.value)} placeholder={user?.email}
            style={{ width: '100%', background: '#fff', border: `1px solid ${C.border}`, borderRadius: 10, padding: '11px 14px', fontSize: 14, color: C.text, outline: 'none', marginBottom: 12 }} />
          {delError && <p style={{ fontSize: 12, color: C.coral, marginBottom: 10 }}>{delError}</p>}
          <button onClick={handleDelete} disabled={delConfirm !== user?.email || deleting}
            style={{ display: 'flex', alignItems: 'center', gap: 6, background: delConfirm === user?.email ? C.coral : C.border, color: '#fff', border: 'none', borderRadius: 10, padding: '11px 18px', fontSize: 13, fontWeight: 700, cursor: delConfirm === user?.email ? 'pointer' : 'default', transition: 'background 0.2s' }}>
            <Trash2 size={14} /> {deleting ? 'Deleting…' : 'Delete my account'}
          </button>
        </Card>
      </div>
    </DashboardLayout>
  );
}
