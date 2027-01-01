import { useState, useEffect, useRef } from 'react';
import { collection, getDocs } from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import {
  Users, Search, Plus, Edit2, Trash2, X, Check, Shield,
  ChevronDown, AlertCircle, RefreshCw,
} from 'lucide-react';
import { db, auth } from '../firebase';
import PasswordInput from '../components/PasswordInput';
import { useAuth } from '../App';
import { pendo } from '../pendo';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import { C, serif, shadow } from '../theme';
import ModalFooter from '../components/ModalFooter';
import EmptyState from '../components/EmptyState';
import { useFieldErrors, FieldError, errBorder, requiredError, emailError, firstError } from '../validation';
import { serverMessage } from '../serverMessage';

// ─── helpers ──────────────────────────────────────────────────────────────────
const ROLES    = ['user', 'admin'];
const STATUSES = ['active', 'disabled'];

function fmtDate(ts) {
  if (!ts) return '—';
  const d = ts.toDate ? ts.toDate() : new Date(ts);
  if (isNaN(d)) return '—';
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

// createdAt is a Firestore Timestamp on most profiles, an ISO string on some
// older ones, and missing on incomplete ones (sorted last)
function createdMs(u) {
  const ts = u.createdAt;
  if (!ts) return -Infinity;
  const ms = ts.toMillis ? ts.toMillis() : new Date(ts).getTime();
  return isNaN(ms) ? -Infinity : ms;
}

function Avatar({ name, email, size = 36 }) {
  const ch = (name || email || '?')[0].toUpperCase();
  return (
    <div style={{ width: size, height: size, borderRadius: '50%', background: C.roseDark, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: size * 0.38, fontWeight: 800, flexShrink: 0 }}>{ch}</div>
  );
}

function Badge({ label, color }) {
  return (
    <span style={{ background: color + '18', color, border: `1px solid ${color}30`, borderRadius: 20, padding: '2px 10px', fontSize: 11, fontWeight: 700, whiteSpace: 'nowrap' }}>{label}</span>
  );
}

// ─── User modal (create / edit) ───────────────────────────────────────────────
function UserModal({ user: u, onClose, onSave }) {
  const isNew = !u;
  const [name,     setName]     = useState(u?.name     || '');
  const [email,    setEmail]    = useState(u?.email    || '');
  const [password, setPassword] = useState('');
  const [role,     setRole]     = useState(u?.role     || 'user');
  const [status,   setStatus]   = useState(u?.status   || 'active');
  const [notes,    setNotes]    = useState(u?.notes    || '');
  const [saving,   setSaving]   = useState(false);
  const [error,    setError]    = useState('');
  const [serverErr, setServerErr] = useState({ field: null, msg: '' });
  const srv = f => (serverErr.field === f ? serverErr.msg : '');
  const { errors, check } = useFieldErrors(sub => ({
    email:    isNew ? firstError(requiredError(email, 'Email', sub), emailError(email, sub), srv('email')) : '',
    password: isNew ? firstError(
      requiredError(password, 'Password', sub),
      sub && password && password.length < 6 ? 'Password must be at least 6 characters' : '',
      srv('password'),
    ) : '',
  }));

  async function handleSave() {
    setServerErr({ field: null, msg: '' });
    if (!check()) return;
    setSaving(true); setError('');
    try {
      if (isNew) {
        // Created on the server: signing up here in the browser would sign the
        // admin out and in as the new person, and the rules would then refuse
        // the role/status in their profile. They still have to verify their email.
        const { data } = await httpsCallable(getFunctions(), 'adminCreateUser')({
          email: email.trim(), password, name: name.trim(), role, status, notes: notes.trim(),
        });
        pendo.track('admin_user_created', {
          admin_uid: auth.currentUser?.uid,
          new_user_uid: data.uid,
          role,
          status,
          has_name: !!name.trim(),
          has_notes: !!notes.trim(),
        });
        onSave({ uid: data.uid, email: email.trim().toLowerCase(), name: name.trim(), role, status, notes: notes.trim(), createdAt: new Date() });
      } else {
        // On the server, because Disabled also has to block the sign-in account
        await httpsCallable(getFunctions(), 'adminUpdateUser')({
          uid: u.uid, name: name.trim(), role, status, notes: notes.trim(),
        });
        pendo.track('admin_user_updated', {
          target_uid: u.uid,
          previous_role: u.role || 'user',
          new_role: role,
          previous_status: u.status || 'active',
          new_status: status,
          role_changed: (u.role || 'user') !== role,
          status_changed: (u.status || 'active') !== status,
          notes_changed: (u.notes || '') !== notes.trim(),
        });
        onSave({ ...u, name: name.trim(), role, status, notes: notes.trim() });
      }
      onClose();
    } catch (e) {
      // adminCreateUser puts the reason in the message
      const fieldMsgs = {
        'email-already-in-use': ['email', 'An account with this email already exists.'],
        'invalid-email':        ['email', 'Invalid email address.'],
        'weak-password':        ['password', 'Password must be at least 6 characters.'],
      };
      const hit = fieldMsgs[serverMessage(e)];
      if (hit) setServerErr({ field: hit[0], msg: hit[1] });
      else if (serverMessage(e) === 'cannot-disable-self') setError("You can't disable your own account.");
      else setError(e?.code === 'functions/permission-denied' ? 'Only Aiden admins can do this.' : (serverMessage(e) || 'Something went wrong.'));
    }
    setSaving(false);
  }

  const inputStyle = { width: '100%', background: C.bgWarm, border: `1px solid ${C.border}`, borderRadius: 10, padding: '10px 14px', fontSize: 14, color: C.text, outline: 'none' };
  const labelStyle = { display: 'block', fontSize: 11, fontWeight: 700, color: C.mutedLight, letterSpacing: 0.8, textTransform: 'uppercase', marginBottom: 6 };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(38,32,26,0.5)', zIndex: 200, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}
      onClick={e => e.target === e.currentTarget && onClose()}>
      <div style={{ background: '#fff', borderRadius: 20, padding: '32px 32px 0', width: '100%', maxWidth: 480, maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 24px 80px rgba(40,30,20,0.22)' }}>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
          <h2 style={{ fontFamily: serif, fontSize: 22, color: C.text }}>{isNew ? 'Add user' : 'Edit user'}</h2>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: C.muted }}><X size={20} /></button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div>
            <label style={labelStyle}>Name</label>
            <input value={name} onChange={e => setName(e.target.value)} placeholder="Full name" style={inputStyle} />
          </div>
          <div>
            <label style={labelStyle}>Email {!isNew && <span style={{ fontWeight: 400, textTransform: 'none', letterSpacing: 0 }}>(read only)</span>}</label>
            <input type="email" value={email} onChange={e => { setEmail(e.target.value); setServerErr({ field: null, msg: '' }); }} placeholder="user@example.com" disabled={!isNew} style={{ ...inputStyle, opacity: isNew ? 1 : 0.6, ...errBorder(errors.email) }} />
            <FieldError msg={errors.email} />
          </div>
          {isNew && (
            <div>
              <label style={labelStyle}>Password</label>
              <PasswordInput autoComplete="new-password" value={password} onChange={e => { setPassword(e.target.value); setServerErr({ field: null, msg: '' }); }} placeholder="Min 6 characters" style={{ ...inputStyle, ...errBorder(errors.password) }} />
              <FieldError msg={errors.password} />
            </div>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <label style={labelStyle}>Role</label>
              <select value={role} onChange={e => setRole(e.target.value)} style={{ ...inputStyle, cursor: 'pointer' }}>
                {ROLES.map(r => <option key={r} value={r}>{r.charAt(0).toUpperCase() + r.slice(1)}</option>)}
              </select>
            </div>
            <div>
              <label style={labelStyle}>Status</label>
              <select value={status} onChange={e => setStatus(e.target.value)} style={{ ...inputStyle, cursor: 'pointer' }}>
                {STATUSES.map(s => <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label style={labelStyle}>Notes (internal)</label>
            <textarea value={notes} onChange={e => setNotes(e.target.value)} placeholder="Any admin notes about this user…" rows={3}
              style={{ ...inputStyle, resize: 'vertical', lineHeight: 1.6 }} />
          </div>
        </div>

        {error && (
          <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start', background: '#fdf5f5', border: `1px solid ${C.coral}30`, borderRadius: 10, padding: '10px 14px', marginTop: 16 }}>
            <AlertCircle size={15} color={C.coral} style={{ flexShrink: 0, marginTop: 1 }} />
            <p style={{ fontSize: 13, color: C.coral }}>{error}</p>
          </div>
        )}

        <ModalFooter>
          <button onClick={handleSave} disabled={saving}
            style={{ flex: 1, background: C.roseDark, color: '#fff', border: 'none', borderRadius: 10, padding: 13, fontSize: 14, fontWeight: 700, cursor: saving ? 'default' : 'pointer' }}>
            {saving ? 'Saving…' : isNew ? 'Create user' : 'Save changes'}
          </button>
          <button onClick={onClose} style={{ flex: 1, background: C.bgWarm, color: C.muted, border: `1px solid ${C.border}`, borderRadius: 10, padding: 13, fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>
            Cancel
          </button>
        </ModalFooter>
      </div>
    </div>
  );
}

// ─── Delete confirmation modal ─────────────────────────────────────────────────
function DeleteModal({ user: u, onClose, onDelete }) {
  const [confirm, setConfirm] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');
  // Profiles without an email are confirmed with their account id instead
  const confirmText = u.email || u.uid;
  const matches = confirm.trim() === confirmText;

  // Full removal on the server (care data, files, share links, org membership,
  // sign-in account) — see the adminDeleteUser function
  async function handleDelete() {
    if (!matches || deleting) return;
    setDeleting(true); setError('');
    try {
      await httpsCallable(getFunctions(), 'adminDeleteUser', { timeout: 300000 })({ uid: u.uid });
      pendo.track('admin_user_deleted', {
        target_uid: u.uid,
        target_role: u.role || 'user',
        target_status: u.status || 'active',
        target_account_age_days: u.createdAt?.toDate ? Math.floor((Date.now() - u.createdAt.toDate()) / 86400000) : null,
      });
      onDelete(u.uid);
      onClose();
    } catch (e) {
      const reason = serverMessage(e);
      if (reason.includes('org-owner-with-members')) {
        setError('This person owns a Business organization that still has other members. Transfer ownership or remove the other members first. Nothing was deleted.');
      } else if (e?.code === 'functions/permission-denied') {
        setError('Only Aiden admins can delete accounts.');
      } else {
        setError(`Could not delete this account (${reason || 'unknown error'}). It may be partly removed; trying again is safe.`);
      }
      setDeleting(false);
    }
  }

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(38,32,26,0.5)', zIndex: 200, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}
      onClick={e => e.target === e.currentTarget && onClose()}>
      <div style={{ background: '#fff', borderRadius: 20, padding: '32px 32px 0', width: '100%', maxWidth: 420, maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 24px 80px rgba(40,30,20,0.22)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <h2 style={{ fontFamily: serif, fontSize: 20, color: C.text }}>Delete user</h2>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: C.muted }}><X size={20} /></button>
        </div>
        <p style={{ fontSize: 14, color: C.muted, lineHeight: 1.7, marginBottom: 6 }}>
          This permanently deletes <strong style={{ color: C.text }}>{u.name || u.email || u.uid}</strong>'s whole account: their profile, all care data, uploaded files, medication share links, organization membership and their sign-in account. If they are the only member of an organization they own, that organization is deleted too. This cannot be undone.
        </p>
        <p style={{ fontSize: 13, color: C.muted, marginBottom: 10 }}>
          Type <strong style={{ wordBreak: 'break-all' }}>{confirmText}</strong> to confirm{u.email ? '' : ' (this profile has no email, so use its account id)'}:
        </p>
        <input value={confirm} onChange={e => setConfirm(e.target.value)} placeholder={confirmText} disabled={deleting}
          style={{ width: '100%', background: C.bgWarm, border: `1px solid ${C.border}`, borderRadius: 10, padding: '10px 14px', fontSize: 14, color: C.text, outline: 'none', marginBottom: 16 }} />
        {error && (
          <div role="alert" style={{ display: 'flex', gap: 8, alignItems: 'flex-start', background: '#fdf5f5', border: `1px solid ${C.coral}30`, borderRadius: 10, padding: '10px 14px', marginBottom: 16 }}>
            <AlertCircle size={15} color={C.coral} style={{ flexShrink: 0, marginTop: 1 }} />
            <p style={{ fontSize: 13, color: C.coral }}>{error}</p>
          </div>
        )}
        <ModalFooter>
          <button onClick={handleDelete} disabled={!matches || deleting}
            style={{ flex: 1, background: matches ? C.coral : C.border, color: '#fff', border: 'none', borderRadius: 10, padding: 13, fontSize: 14, fontWeight: 700, cursor: matches && !deleting ? 'pointer' : 'default' }}>
            {deleting ? 'Deleting…' : 'Delete user'}
          </button>
          <button onClick={onClose} disabled={deleting} style={{ flex: 1, background: C.bgWarm, color: C.muted, border: `1px solid ${C.border}`, borderRadius: 10, padding: 13, fontSize: 14, fontWeight: 700, cursor: deleting ? 'default' : 'pointer' }}>
            Cancel
          </button>
        </ModalFooter>
      </div>
    </div>
  );
}

// ─── Main admin page ───────────────────────────────────────────────────────────

// ─── Old demo data cleanup ─────────────────────────────────────────────────────
// Scan first (read-only), review, then delete exactly what the scan found.
function DemoDataCleanup() {
  const [state, setState]   = useState('idle'); // idle | scanning | scanned | deleting | done | error
  const [accounts, setAccounts] = useState([]);
  const [error, setError]   = useState('');
  const [confirm, setConfirm] = useState('');
  const call = httpsCallable(getFunctions(), 'cleanupDemoData', { timeout: 300000 });

  async function run(dryRun) {
    setError(''); setState(dryRun ? 'scanning' : 'deleting');
    try {
      const { data } = await call({ dryRun });
      setAccounts(data.accounts || []);
      setState(dryRun ? 'scanned' : 'done');
      setConfirm('');
    } catch (e) {
      setError(serverMessage(e) || 'Something went wrong.');
      setState('error');
    }
  }

  const totals = accounts.reduce((t, a) => ({
    recipients: t.recipients + a.recipients, doctors: t.doctors + a.doctors,
    appointments: t.appointments + a.appointments, todos: t.todos + a.todos,
  }), { recipients: 0, doctors: 0, appointments: 0, todos: 0 });
  const busy = state === 'scanning' || state === 'deleting';
  const th = { textAlign: 'left', fontSize: 11, fontWeight: 700, color: C.mutedLight, textTransform: 'uppercase', letterSpacing: 0.6, padding: '8px 10px' };
  const td = { fontSize: 13, color: C.text, padding: '10px', borderTop: `1px solid ${C.border}` };

  return (
    <div style={{ background: '#fff', borderRadius: 16, border: `1px solid ${C.border}`, padding: '22px 24px', marginBottom: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
        <div style={{ maxWidth: 620 }}>
          <h2 style={{ fontSize: 16, fontWeight: 800, color: C.text, marginBottom: 6 }}>Old demo data</h2>
          <p style={{ fontSize: 13, color: C.muted, lineHeight: 1.6 }}>
            Earlier versions copied sample care recipients (the Chens and Thompsons), their doctors, appointments and eight to-dos into new accounts.
            Scan to see exactly what would be removed — nothing changes until you press Delete. Records people added themselves are always kept.
          </p>
        </div>
        <button onClick={() => run(true)} disabled={busy}
          style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#fff', border: `1px solid ${C.border}`, borderRadius: 10, padding: '9px 16px', fontSize: 13, fontWeight: 700, color: C.text, cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.6 : 1 }}>
          <Search size={14} /> {state === 'scanning' ? 'Scanning…' : state === 'scanned' || state === 'done' ? 'Scan again' : 'Scan accounts'}
        </button>
      </div>

      {error && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', background: '#fdf5f5', border: `1px solid ${C.coral}30`, borderRadius: 10, padding: '10px 14px', marginTop: 16 }}>
          <AlertCircle size={15} color={C.coral} /><p style={{ fontSize: 13, color: C.coral }}>{error}</p>
        </div>
      )}

      {(state === 'scanned' || state === 'done') && (
        <div style={{ marginTop: 18 }}>
          {state === 'done' && (
            <p style={{ fontSize: 13, fontWeight: 700, color: '#3a7a5a', background: '#f0f7f4', borderRadius: 10, padding: '10px 14px', marginBottom: 14 }}>
              Deleted demo data from {accounts.length} account{accounts.length !== 1 ? 's' : ''}. Scan again to confirm nothing is left.
            </p>
          )}
          {accounts.length === 0 ? (
            <p style={{ fontSize: 14, color: C.muted }}>No demo data found in any account.</p>
          ) : (
            <>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead><tr>
                    <th style={th}>Account</th><th style={th}>Care recipients</th><th style={th}>Doctors</th><th style={th}>Appointments</th><th style={th}>To-dos</th><th style={th}>Their own items kept</th>
                  </tr></thead>
                  <tbody>
                    {accounts.map(a => (
                      <tr key={a.uid}>
                        <td style={td}>{a.email || a.uid}</td>
                        <td style={td}>{a.recipients}{a.recipientNames?.length ? <span style={{ color: C.mutedLight }}> ({a.recipientNames.join(', ')})</span> : null}</td>
                        <td style={td}>{a.doctors}</td><td style={td}>{a.appointments}</td><td style={td}>{a.todos}</td>
                        <td style={td}>{a.linkedKept ? <span title="Records this person added that point to a demo care recipient">{a.linkedKept}</span> : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {state === 'scanned' && (
                <div style={{ marginTop: 18, paddingTop: 16, borderTop: `1px solid ${C.border}` }}>
                  <p style={{ fontSize: 13, color: C.text, marginBottom: 10 }}>
                    This permanently deletes {totals.recipients} care recipients, {totals.doctors} doctors, {totals.appointments} appointments and {totals.todos} to-dos
                    across {accounts.length} account{accounts.length !== 1 ? 's' : ''}. It can't be undone. Type <strong>DELETE</strong> to confirm.
                  </p>
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    <input value={confirm} onChange={e => setConfirm(e.target.value)} placeholder="DELETE"
                      style={{ border: `1px solid ${C.border}`, borderRadius: 10, padding: '9px 12px', fontSize: 14, width: 140, outline: 'none' }} />
                    <button onClick={() => run(false)} disabled={confirm !== 'DELETE' || busy}
                      style={{ display: 'flex', alignItems: 'center', gap: 6, background: confirm === 'DELETE' ? C.coral : C.border, color: '#fff', border: 'none', borderRadius: 10, padding: '9px 18px', fontSize: 13, fontWeight: 700, cursor: confirm === 'DELETE' && !busy ? 'pointer' : 'default' }}>
                      <Trash2 size={14} /> {state === 'deleting' ? 'Deleting…' : 'Delete demo data'}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}
      {state === 'deleting' && <p style={{ fontSize: 13, color: C.muted, marginTop: 12 }}>Deleting… this can take a minute.</p>}
    </div>
  );
}

export default function Admin() {
  const { user: me } = useAuth();
  const [users,    setUsers]    = useState([]);
  const [loading,  setLoading]  = useState(true);
  const [search,   setSearch]   = useState('');
  const [roleFilter, setRole]   = useState('all');
  const [statusFilter, setStatus] = useState('all');

  const [editUser,   setEditUser]   = useState(null);  // null = closed, false = new, obj = editing
  const [deleteUser, setDeleteUser] = useState(null);

  // No orderBy: Firestore leaves out every document that lacks the ordered
  // field, which hid incomplete profiles. Sort here instead, newest first,
  // with undated profiles last. The document id is the account id; a uid
  // field inside the data can be missing or wrong, so it never wins.
  async function loadUsers() {
    setLoading(true);
    try {
      const snap = await getDocs(collection(db, 'users'));
      const list = snap.docs.map(d => ({ ...d.data(), uid: d.id }));
      list.sort((a, b) => createdMs(b) - createdMs(a));
      setUsers(list);
    } catch (e) { console.error('Loading users failed:', e?.code, e?.message); }
    setLoading(false);
  }

  useEffect(() => { loadUsers(); }, []);

  const filtered = users.filter(u => {
    const q = search.toLowerCase();
    const matchQ = !q || u.email?.toLowerCase().includes(q) || u.name?.toLowerCase().includes(q);
    const matchR = roleFilter   === 'all' || u.role   === roleFilter;
    const matchS = statusFilter === 'all' || u.status === statusFilter;
    return matchQ && matchR && matchS;
  });

  const stats = {
    total:    users.length,
    admins:   users.filter(u => u.role === 'admin').length,
    active:   users.filter(u => u.status === 'active').length,
    disabled: users.filter(u => u.status === 'disabled').length,
  };

  const roleColor  = r => r === 'admin'    ? C.roseDark : C.primary;
  const statColor  = s => s === 'active'   ? C.sage     : C.coral;

  const filterBtn = (val, cur, fn) => ({
    background: cur === val ? C.roseDark : C.bgWarm,
    color:      cur === val ? '#fff'     : C.muted,
    border: `1px solid ${cur === val ? C.roseDark : C.border}`,
    borderRadius: 8, padding: '5px 12px', fontSize: 12, fontWeight: 700,
    cursor: 'pointer', transition: 'all 0.15s',
  });

  return (
    <div style={{ minHeight: '100vh', background: C.bgWarm }}>
      <Navbar />

      {editUser !== null && (
        <UserModal
          user={editUser === false ? null : editUser}
          onClose={() => setEditUser(null)}
          onSave={saved => {
            if (editUser === false) {
              setUsers(u => [saved, ...u]);
            } else {
              setUsers(u => u.map(x => x.uid === saved.uid ? saved : x));
            }
          }}
        />
      )}

      {deleteUser && (
        <DeleteModal
          user={deleteUser}
          onClose={() => setDeleteUser(null)}
          onDelete={uid => setUsers(u => u.filter(x => x.uid !== uid))}
        />
      )}

      <div style={{ maxWidth: 1100, margin: '0 auto', padding: '100px 24px 60px' }}>

        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 16, marginBottom: 32 }}>
          <div>
            <p style={{ fontSize: 12, fontWeight: 800, letterSpacing: 1, color: C.roseDark, textTransform: 'uppercase', marginBottom: 8 }}>Admin</p>
            <h1 style={{ fontFamily: serif, fontSize: 32, color: C.text, letterSpacing: -0.5 }}>User management</h1>
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button onClick={loadUsers} style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#fff', border: `1px solid ${C.border}`, borderRadius: 10, padding: '10px 16px', fontSize: 13, fontWeight: 700, color: C.muted, cursor: 'pointer' }}>
              <RefreshCw size={14} /> Refresh
            </button>
            <button onClick={() => setEditUser(false)} style={{ display: 'flex', alignItems: 'center', gap: 6, background: C.roseDark, color: '#fff', border: 'none', borderRadius: 10, padding: '10px 18px', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
              <Plus size={14} /> Add user
            </button>
          </div>
        </div>

        {/* Stats */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 14, marginBottom: 28 }}>
          {[
            { label: 'Total users',   value: stats.total,    color: C.primary },
            { label: 'Admins',        value: stats.admins,   color: C.roseDark },
            { label: 'Active',        value: stats.active,   color: C.sage },
            { label: 'Disabled',      value: stats.disabled, color: C.coral },
          ].map(({ label, value, color }) => (
            <div key={label} style={{ background: '#fff', borderRadius: 14, padding: '18px 20px', border: `1px solid ${C.border}`, boxShadow: '0 2px 8px rgba(80,60,40,0.04)' }}>
              <p style={{ fontSize: 28, fontWeight: 900, color, lineHeight: 1, marginBottom: 6 }}>{loading ? '—' : value}</p>
              <p style={{ fontSize: 12, color: C.muted, fontWeight: 600 }}>{label}</p>
            </div>
          ))}
        </div>

        {/* Filters */}
        <div style={{ background: '#fff', borderRadius: 14, padding: '16px 20px', border: `1px solid ${C.border}`, marginBottom: 16, display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: C.bgWarm, border: `1px solid ${C.border}`, borderRadius: 10, padding: '8px 14px', flex: '1 1 200px', minWidth: 180 }}>
            <Search size={15} color={C.mutedLight} />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by name or email…"
              style={{ background: 'none', border: 'none', outline: 'none', fontSize: 14, color: C.text, flex: 1 }} />
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 12, color: C.mutedLight, fontWeight: 600, alignSelf: 'center' }}>Role:</span>
            {['all', 'user', 'admin'].map(r => (
              <button key={r} onClick={() => setRole(r)} style={filterBtn(r, roleFilter, setRole)}>{r === 'all' ? 'All' : r.charAt(0).toUpperCase() + r.slice(1)}</button>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 12, color: C.mutedLight, fontWeight: 600, alignSelf: 'center' }}>Status:</span>
            {['all', 'active', 'disabled'].map(s => (
              <button key={s} onClick={() => setStatus(s)} style={filterBtn(s, statusFilter, setStatus)}>{s === 'all' ? 'All' : s.charAt(0).toUpperCase() + s.slice(1)}</button>
            ))}
          </div>
        </div>

        {/* Table */}
        <div style={{ background: '#fff', borderRadius: 16, border: `1px solid ${C.border}`, overflow: 'hidden', boxShadow: '0 2px 12px rgba(80,60,40,0.05)' }}>
          {loading ? (
            <div style={{ padding: 48, textAlign: 'center', color: C.mutedLight }}>
              <RefreshCw size={24} style={{ animation: 'spin 1s linear infinite', marginBottom: 12 }} />
              <p>Loading users…</p>
              <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
            </div>
          ) : filtered.length === 0 ? (search || roleFilter !== 'all' || statusFilter !== 'all' ? (
            <div style={{ padding: 48, textAlign: 'center', color: C.mutedLight }}>
              <p style={{ fontSize: 15, fontWeight: 600 }}>No users match your filters.</p>
            </div>
          ) : (
            <EmptyState icon={Users} title="No users yet" body="People who sign up for Aiden will appear here. You can also add someone yourself."
              actionLabel="Add user" onAction={() => setEditUser(false)} />
          )
          ) : (
            <>
              {/* Table header */}
              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 1fr auto', gap: 12, padding: '12px 20px', borderBottom: `1px solid ${C.border}`, background: C.bgWarm }}>
                {['User', 'Role', 'Status', 'Joined', ''].map(h => (
                  <span key={h} style={{ fontSize: 11, fontWeight: 800, color: C.mutedLight, letterSpacing: 0.7, textTransform: 'uppercase' }}>{h}</span>
                ))}
              </div>

              {/* Rows */}
              {filtered.map(u => (
                <div key={u.uid} style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 1fr auto', gap: 12, padding: '14px 20px', borderBottom: `1px solid ${C.border}`, alignItems: 'center', transition: 'background 0.15s' }}
                  onMouseEnter={e => e.currentTarget.style.background = C.bgWarm}
                  onMouseLeave={e => e.currentTarget.style.background = '#fff'}>

                  {/* User info */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                    <Avatar name={u.name} email={u.email} />
                    <div style={{ minWidth: 0 }}>
                      <p style={{ fontSize: 14, fontWeight: 700, color: C.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{u.name || <span style={{ color: C.mutedLight, fontStyle: 'italic' }}>No name</span>}</p>
                      <p style={{ fontSize: 12, color: C.muted, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{u.email}</p>
                      {u.uid === me?.uid && <span style={{ fontSize: 10, fontWeight: 700, color: C.primary, background: C.primaryLight, borderRadius: 4, padding: '1px 6px' }}>YOU</span>}
                    </div>
                  </div>

                  {/* Role */}
                  <div><Badge label={u.role || 'user'} color={roleColor(u.role)} /></div>

                  {/* Status */}
                  <div><Badge label={u.status || 'active'} color={statColor(u.status)} /></div>

                  {/* Joined */}
                  <p style={{ fontSize: 12, color: C.muted }}>{fmtDate(u.createdAt)}</p>

                  {/* Actions */}
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button onClick={() => setEditUser(u)} title="Edit user"
                      style={{ width: 32, height: 32, background: C.primaryLight, border: 'none', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
                      <Edit2 size={13} color={C.primaryDark} />
                    </button>
                    <button onClick={() => setDeleteUser(u)} title="Delete user" disabled={u.uid === me?.uid}
                      style={{ width: 32, height: 32, background: u.uid === me?.uid ? C.bgWarm : '#fdf5f5', border: 'none', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: u.uid === me?.uid ? 'not-allowed' : 'pointer', opacity: u.uid === me?.uid ? 0.4 : 1 }}>
                      <Trash2 size={13} color={C.coral} />
                    </button>
                  </div>
                </div>
              ))}

              {/* Footer */}
              <div style={{ padding: '12px 20px', background: C.bgWarm, borderTop: `1px solid ${C.border}` }}>
                <p style={{ fontSize: 12, color: C.mutedLight }}>
                  Showing {filtered.length} of {users.length} user{users.length !== 1 ? 's' : ''}
                </p>
              </div>
            </>
          )}
        </div>

        <DemoDataCleanup />

        {/* Note */}
        <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', background: C.primaryLight, border: `1px solid ${C.primary}30`, borderRadius: 12, padding: '14px 16px', marginTop: 20 }}>
          <Shield size={15} color={C.primaryDark} style={{ flexShrink: 0, marginTop: 1 }} />
          <p style={{ fontSize: 13, color: C.primaryDark, lineHeight: 1.65 }}>
            <strong>Note:</strong> Deleting a user here removes their whole account, including their care data, files and sign-in account. Setting their status to Disabled keeps their data but signs them out, blocks all access and stops their medication share links until you set them back to Active. People you add here still need to verify their email before they can use Aiden.
          </p>
        </div>
      </div>

      <Footer />
    </div>
  );
}
