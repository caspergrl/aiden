import { useState, useMemo } from 'react';
import { Plus, X, ChevronDown, FileText, AlertCircle, CheckCircle, Clock, Ban, RotateCcw } from 'lucide-react';
import { C, serif, sans } from '../../theme';
import EmptyState from '../../components/EmptyState';

// ── Status config ─────────────────────────────────────────────────────────────
const STATUSES = [
  { id: 'pending',   label: 'Pending',   color: '#b45309', bg: '#fef3c7', Icon: Clock },
  { id: 'processed', label: 'Processed', color: C.primary, bg: C.blueLight, Icon: FileText },
  { id: 'denied',    label: 'Denied',    color: '#b91c1c', bg: '#fee2e2', Icon: Ban },
  { id: 'appealing', label: 'Appealing', color: C.lavender, bg: C.lavenderLight, Icon: RotateCcw },
  { id: 'paid',      label: 'Paid',      color: C.sage,  bg: '#ecfdf5', Icon: CheckCircle },
];

function statusFor(id) {
  return STATUSES.find(s => s.id === id) || STATUSES[0];
}

function StatusBadge({ status, size = 'md' }) {
  const s = statusFor(status);
  const sm = size === 'sm';
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: sm ? 4 : 5,
      background: s.bg, color: s.color,
      borderRadius: 20, padding: sm ? '2px 8px' : '4px 11px',
      fontSize: sm ? 11 : 12, fontWeight: 700, fontFamily: sans,
    }}>
      <s.Icon size={sm ? 10 : 11} />
      {s.label}
    </span>
  );
}

function fmt$(n) {
  if (n == null || n === '') return '—';
  const v = parseFloat(n);
  if (isNaN(v)) return '—';
  return v.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2 });
}

function fmtDate(ds) {
  if (!ds) return '';
  return new Date(ds + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

// ── Claim modal ───────────────────────────────────────────────────────────────
const BLANK = {
  recipientId: '', claimNumber: '', serviceDate: '', provider: '',
  service: '', billed: '', allowed: '', paid: '', owed: '',
  status: 'pending', insurancePlan: '', notes: '',
};

function ClaimModal({ initial, recipients, onSave, onDelete, onClose }) {
  const [form, setForm] = useState(() => initial ? { ...BLANK, ...initial } : { ...BLANK, recipientId: recipients[0]?.id || '' });
  const [confirmDelete, setConfirmDelete] = useState(false);

  function set(field, val) { setForm(f => ({ ...f, [field]: val })); }

  const isEdit = !!initial?.id;

  const recipient = recipients.find(r => r.id === form.recipientId);
  const plans = recipient?.insurancePlans || [];

  function handleSave() {
    if (!form.service && !form.claimNumber) return;
    onSave(form);
    onClose();
  }

  const LBL = { fontSize: 11, fontWeight: 700, color: C.mutedLight, letterSpacing: 0.6, textTransform: 'uppercase', fontFamily: sans, marginBottom: 5 };
  const INP = { width: '100%', border: `1px solid ${C.border}`, borderRadius: 8, padding: '8px 11px', fontSize: 13, fontFamily: sans, color: C.text, background: '#fff', outline: 'none', boxSizing: 'border-box' };
  const ROW = { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}
      onClick={e => e.target === e.currentTarget && onClose()}>
      <div style={{ background: '#fff', borderRadius: 20, width: '100%', maxWidth: 560, maxHeight: '90vh', display: 'flex', flexDirection: 'column', overflow: 'hidden', boxShadow: '0 20px 60px rgba(0,0,0,0.18)' }}>
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '18px 24px', borderBottom: `1px solid ${C.border}` }}>
          <h2 style={{ fontFamily: serif, fontSize: 20, color: C.text }}>{isEdit ? 'Edit claim' : 'Log a claim'}</h2>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 4 }}><X size={18} color={C.muted} /></button>
        </div>

        {/* Body */}
        <div style={{ overflowY: 'auto', padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Care recipient */}
          <div>
            <p style={LBL}>Care recipient</p>
            <select value={form.recipientId} onChange={e => set('recipientId', e.target.value)} style={INP}>
              {recipients.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </div>

          {/* Service + status */}
          <div style={ROW}>
            <div>
              <p style={LBL}>Service / description</p>
              <input value={form.service} onChange={e => set('service', e.target.value)} placeholder="e.g. Cardiologist visit" style={INP} />
            </div>
            <div>
              <p style={LBL}>Status</p>
              <select value={form.status} onChange={e => set('status', e.target.value)} style={INP}>
                {STATUSES.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
              </select>
            </div>
          </div>

          {/* Claim # + service date */}
          <div style={ROW}>
            <div>
              <p style={LBL}>Claim number</p>
              <input value={form.claimNumber} onChange={e => set('claimNumber', e.target.value)} placeholder="Optional" style={INP} />
            </div>
            <div>
              <p style={LBL}>Service date</p>
              <input type="date" value={form.serviceDate} onChange={e => set('serviceDate', e.target.value)} style={INP} />
            </div>
          </div>

          {/* Provider + insurance plan */}
          <div style={ROW}>
            <div>
              <p style={LBL}>Provider</p>
              <input value={form.provider} onChange={e => set('provider', e.target.value)} placeholder="Doctor / facility" style={INP} />
            </div>
            <div>
              <p style={LBL}>Insurance plan</p>
              {plans.length > 0 ? (
                <select value={form.insurancePlan} onChange={e => set('insurancePlan', e.target.value)} style={INP}>
                  <option value="">— select —</option>
                  {plans.map(p => <option key={p} value={p}>{p}</option>)}
                </select>
              ) : (
                <input value={form.insurancePlan} onChange={e => set('insurancePlan', e.target.value)} placeholder="Plan name" style={INP} />
              )}
            </div>
          </div>

          {/* Dollar amounts */}
          <div>
            <p style={{ ...LBL, marginBottom: 10 }}>Amounts</p>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 10 }}>
              {[['billed', 'Billed'], ['allowed', 'Allowed'], ['paid', 'Paid by ins.'], ['owed', 'Patient owes']].map(([f, label]) => (
                <div key={f}>
                  <p style={{ fontSize: 11, color: C.mutedLight, fontFamily: sans, marginBottom: 4 }}>{label}</p>
                  <div style={{ position: 'relative' }}>
                    <span style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', fontSize: 13, color: C.muted, fontFamily: sans }}>$</span>
                    <input
                      type="number" min="0" step="0.01"
                      value={form[f]} onChange={e => set(f, e.target.value)}
                      placeholder="0.00"
                      style={{ ...INP, paddingLeft: 22 }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Notes */}
          <div>
            <p style={LBL}>Notes</p>
            <textarea value={form.notes} onChange={e => set('notes', e.target.value)} rows={3}
              placeholder="EOB details, next steps, appeal info…"
              style={{ ...INP, resize: 'vertical', lineHeight: 1.5 }} />
          </div>
        </div>

        {/* Footer */}
        <div style={{ padding: '16px 24px', borderTop: `1px solid ${C.border}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            {isEdit && !confirmDelete && (
              <button onClick={() => setConfirmDelete(true)} style={{ background: 'none', border: `1px solid #fca5a5`, borderRadius: 8, padding: '7px 14px', fontSize: 13, fontWeight: 600, color: '#b91c1c', cursor: 'pointer', fontFamily: sans }}>
                Delete
              </button>
            )}
            {confirmDelete && (
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <span style={{ fontSize: 13, color: C.muted, fontFamily: sans }}>Sure?</span>
                <button onClick={() => { onDelete(initial.id); onClose(); }} style={{ background: '#b91c1c', border: 'none', borderRadius: 8, padding: '7px 14px', fontSize: 13, fontWeight: 600, color: '#fff', cursor: 'pointer', fontFamily: sans }}>Yes, delete</button>
                <button onClick={() => setConfirmDelete(false)} style={{ background: 'none', border: `1px solid ${C.border}`, borderRadius: 8, padding: '7px 14px', fontSize: 13, fontWeight: 600, color: C.muted, cursor: 'pointer', fontFamily: sans }}>Cancel</button>
              </div>
            )}
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button onClick={onClose} style={{ background: 'none', border: `1px solid ${C.border}`, borderRadius: 10, padding: '9px 20px', fontSize: 14, fontWeight: 600, color: C.muted, cursor: 'pointer', fontFamily: sans }}>Cancel</button>
            <button onClick={handleSave} style={{ background: C.roseDark, border: 'none', borderRadius: 10, padding: '9px 22px', fontSize: 14, fontWeight: 700, color: '#fff', cursor: 'pointer', fontFamily: sans }}>
              {isEdit ? 'Save changes' : 'Log claim'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function Claims({ claims = [], recipients = [], onAdd, onUpdate, onDelete, embedded = false }) {
  const [modal, setModal] = useState(null); // null | 'new' | claim object
  const [filterRecip, setFilterRecip] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');

  const filtered = useMemo(() => {
    return claims.filter(c => {
      if (filterRecip !== 'all' && c.recipientId !== filterRecip) return false;
      if (filterStatus !== 'all' && c.status !== filterStatus) return false;
      return true;
    }).sort((a, b) => (b.serviceDate || b.createdAt || '').localeCompare(a.serviceDate || a.createdAt || ''));
  }, [claims, filterRecip, filterStatus]);

  // Summary stats
  const totalBilled = claims.reduce((s, c) => s + (parseFloat(c.billed) || 0), 0);
  const totalOwed   = claims.reduce((s, c) => s + (parseFloat(c.owed) || 0), 0);
  const openCount   = claims.filter(c => c.status === 'pending' || c.status === 'appealing').length;
  const deniedCount = claims.filter(c => c.status === 'denied').length;

  function handleSave(form) {
    const { id, ...data } = form;
    if (id) {
      onUpdate(id, data);
    } else {
      onAdd({ ...data, createdAt: new Date().toISOString() });
    }
  }

  const SEL = { border: `1px solid ${C.border}`, borderRadius: 10, padding: '7px 12px', fontSize: 13, fontFamily: sans, color: C.text, background: '#fff', cursor: 'pointer', outline: 'none' };

  return (
    <div className={embedded ? undefined : 'page-body'}>
      {!embedded ? (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24 }}>
          <div>
            <p style={{ fontSize: 12, fontWeight: 700, color: C.roseDark, letterSpacing: 0.8, textTransform: 'uppercase', marginBottom: 6 }}>Insurance</p>
            <h1 style={{ fontFamily: serif, fontSize: 30, color: C.text, letterSpacing: -0.5 }}>Claims tracker</h1>
            <p style={{ fontSize: 14, color: C.muted, marginTop: 6 }}>Log and track insurance claims for every care recipient</p>
          </div>
          <button onClick={() => setModal('new')}
            style={{ display: 'flex', alignItems: 'center', gap: 7, background: C.roseDark, border: 'none', borderRadius: 12, padding: '10px 20px', fontSize: 14, fontWeight: 700, color: '#fff', cursor: 'pointer', fontFamily: sans, flexShrink: 0 }}>
            <Plus size={15} /> Log a claim
          </button>
        </div>
      ) : (
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 20 }}>
          <button onClick={() => setModal('new')}
            style={{ display: 'flex', alignItems: 'center', gap: 7, background: C.roseDark, border: 'none', borderRadius: 12, padding: '10px 20px', fontSize: 14, fontWeight: 700, color: '#fff', cursor: 'pointer', fontFamily: sans }}>
            <Plus size={15} /> Log a claim
          </button>
        </div>
      )}

      {/* Summary cards */}
      {claims.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 24 }}>
          {[
            { label: 'Total billed', value: fmt$(totalBilled), color: C.text },
            { label: 'Patient owes', value: fmt$(totalOwed), color: totalOwed > 0 ? '#b91c1c' : C.text },
            { label: 'Open / appealing', value: openCount, color: openCount > 0 ? '#b45309' : C.text },
            { label: 'Denied', value: deniedCount, color: deniedCount > 0 ? '#b91c1c' : C.text },
          ].map(({ label, value, color }) => (
            <div key={label} style={{ background: '#fff', border: `1px solid ${C.border}`, borderRadius: 14, padding: '14px 18px' }}>
              <p style={{ fontSize: 11, fontWeight: 700, color: C.mutedLight, letterSpacing: 0.6, textTransform: 'uppercase', fontFamily: sans, marginBottom: 6 }}>{label}</p>
              <p style={{ fontSize: 20, fontWeight: 800, color, fontFamily: sans }}>{value}</p>
            </div>
          ))}
        </div>
      )}

      {/* Filters */}
      {claims.length > 0 && (
        <div style={{ display: 'flex', gap: 10, marginBottom: 20, flexWrap: 'wrap' }}>
          <select value={filterRecip} onChange={e => setFilterRecip(e.target.value)} style={SEL}>
            <option value="all">All recipients</option>
            {recipients.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
          <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)} style={SEL}>
            <option value="all">All statuses</option>
            {STATUSES.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </div>
      )}

      {/* Claims list */}
      {claims.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="No claims yet"
          body="Log insurance claims to track what was billed, what insurance paid, and what's still owed — all in one place."
          actionLabel="Log a claim"
          onAction={() => setModal('new')}
        />
      ) : filtered.length === 0 ? (
        <p style={{ fontSize: 14, color: C.muted, fontFamily: sans, padding: '32px 0', textAlign: 'center' }}>No claims match your filters.</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {filtered.map(claim => {
            const recip = recipients.find(r => r.id === claim.recipientId);
            return (
              <button key={claim.id} onClick={() => setModal(claim)}
                style={{ width: '100%', background: '#fff', border: `1px solid ${C.border}`, borderRadius: 16, padding: '16px 20px', textAlign: 'left', cursor: 'pointer', display: 'flex', gap: 16, alignItems: 'flex-start', transition: 'box-shadow 0.15s' }}
                onMouseEnter={e => e.currentTarget.style.boxShadow = '0 4px 16px rgba(80,60,40,0.1)'}
                onMouseLeave={e => e.currentTarget.style.boxShadow = 'none'}>

                {/* Status dot */}
                <div style={{ width: 10, height: 10, borderRadius: '50%', background: statusFor(claim.status).color, flexShrink: 0, marginTop: 5 }} />

                {/* Main info */}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
                    <div>
                      <p style={{ fontSize: 14, fontWeight: 700, color: C.text, fontFamily: sans, marginBottom: 3 }}>{claim.service || claim.claimNumber || 'Unnamed claim'}</p>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                        {claim.serviceDate && <span style={{ fontSize: 12, color: C.muted, fontFamily: sans }}>{fmtDate(claim.serviceDate)}</span>}
                        {claim.provider && <span style={{ fontSize: 12, color: C.muted, fontFamily: sans }}>· {claim.provider}</span>}
                        {recip && <span style={{ background: C.roseLight, color: C.roseDark, borderRadius: 10, padding: '2px 8px', fontSize: 11, fontWeight: 700, fontFamily: sans }}>{recip.nickname || recip.name.split(' ')[0]}</span>}
                        {claim.insurancePlan && <span style={{ background: C.blueLight, color: C.primaryDark, borderRadius: 10, padding: '2px 8px', fontSize: 11, fontWeight: 600, fontFamily: sans }}>{claim.insurancePlan}</span>}
                      </div>
                    </div>
                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                      <StatusBadge status={claim.status} size="sm" />
                      {claim.owed && parseFloat(claim.owed) > 0 && (
                        <p style={{ fontSize: 13, fontWeight: 700, color: '#b91c1c', fontFamily: sans, marginTop: 4 }}>Owes {fmt$(claim.owed)}</p>
                      )}
                    </div>
                  </div>

                  {/* Amount row */}
                  {(claim.billed || claim.paid) && (
                    <div style={{ display: 'flex', gap: 20, marginTop: 10 }}>
                      {[['Billed', claim.billed], ['Allowed', claim.allowed], ['Paid', claim.paid], ['Owes', claim.owed]].map(([label, val]) =>
                        val ? (
                          <div key={label}>
                            <p style={{ fontSize: 10, fontWeight: 700, color: C.mutedLight, letterSpacing: 0.5, textTransform: 'uppercase', fontFamily: sans }}>{label}</p>
                            <p style={{ fontSize: 13, fontWeight: 600, color: label === 'Owes' && parseFloat(val) > 0 ? '#b91c1c' : C.text, fontFamily: sans }}>{fmt$(val)}</p>
                          </div>
                        ) : null
                      )}
                    </div>
                  )}

                  {claim.notes && (
                    <p style={{ fontSize: 12, color: C.muted, fontFamily: sans, marginTop: 8, lineHeight: 1.5, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>{claim.notes}</p>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Modal */}
      {modal && (
        <ClaimModal
          initial={modal === 'new' ? null : modal}
          recipients={recipients}
          onSave={handleSave}
          onDelete={onDelete}
          onClose={() => setModal(null)}
        />
      )}
    </div>
  );
}
