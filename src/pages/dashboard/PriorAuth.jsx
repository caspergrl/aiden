import { useState, useMemo } from 'react';
import { Plus, X, ShieldCheck, Clock, CheckCircle, Ban, RotateCcw, AlertTriangle } from 'lucide-react';
import { C, serif, sans } from '../../theme';
import EmptyState from '../../components/EmptyState';

// ── Status config ─────────────────────────────────────────────────────────────
const STATUSES = [
  { id: 'submitted', label: 'Submitted',  color: C.primary,   bg: C.blueLight,     Icon: Clock },
  { id: 'approved',  label: 'Approved',   color: C.sage,      bg: '#ecfdf5',       Icon: CheckCircle },
  { id: 'denied',    label: 'Denied',     color: '#b91c1c',   bg: '#fee2e2',       Icon: Ban },
  { id: 'appealing', label: 'Appealing',  color: C.lavender,  bg: C.lavenderLight, Icon: RotateCcw },
  { id: 'expired',   label: 'Expired',    color: C.muted,     bg: '#f5f5f5',       Icon: AlertTriangle },
];

function statusFor(id) { return STATUSES.find(s => s.id === id) || STATUSES[0]; }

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

function fmtDate(ds) {
  if (!ds) return '';
  return new Date(ds + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function daysUntil(ds) {
  if (!ds) return null;
  const diff = Math.round((new Date(ds + 'T12:00:00') - new Date()) / 86400000);
  return diff;
}

// ── Modal ─────────────────────────────────────────────────────────────────────
const BLANK = {
  recipientId: '', service: '', provider: '', insurancePlan: '',
  submittedDate: '', decisionDate: '', expiresDate: '',
  authNumber: '', status: 'submitted', urgency: 'routine', notes: '',
};

function PriorAuthModal({ initial, recipients, onSave, onDelete, onClose }) {
  const [form, setForm] = useState(() => initial ? { ...BLANK, ...initial } : { ...BLANK, recipientId: recipients[0]?.id || '' });
  const [confirmDelete, setConfirmDelete] = useState(false);

  function set(field, val) { setForm(f => ({ ...f, [field]: val })); }

  const isEdit = !!initial?.id;
  const recipient = recipients.find(r => r.id === form.recipientId);
  const plans = recipient?.insurancePlans || [];

  function handleSave() {
    if (!form.service) return;
    onSave(form);
    onClose();
  }

  const LBL = { fontSize: 11, fontWeight: 700, color: C.mutedLight, letterSpacing: 0.6, textTransform: 'uppercase', fontFamily: sans, marginBottom: 5 };
  const INP = { width: '100%', border: `1px solid ${C.border}`, borderRadius: 8, padding: '8px 11px', fontSize: 13, fontFamily: sans, color: C.text, background: '#fff', outline: 'none', boxSizing: 'border-box' };
  const ROW2 = { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 };

  const showApprovalFields = form.status === 'approved';

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}
      onClick={e => e.target === e.currentTarget && onClose()}>
      <div style={{ background: '#fff', borderRadius: 20, width: '100%', maxWidth: 560, maxHeight: '90vh', display: 'flex', flexDirection: 'column', overflow: 'hidden', boxShadow: '0 20px 60px rgba(0,0,0,0.18)' }}>
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '18px 24px', borderBottom: `1px solid ${C.border}` }}>
          <h2 style={{ fontFamily: serif, fontSize: 20, color: C.text }}>{isEdit ? 'Edit prior auth' : 'Log a prior auth'}</h2>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 4 }}><X size={18} color={C.muted} /></button>
        </div>

        <div style={{ overflowY: 'auto', padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Care recipient */}
          <div>
            <p style={LBL}>Care recipient</p>
            <select value={form.recipientId} onChange={e => set('recipientId', e.target.value)} style={INP}>
              {recipients.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </div>

          {/* Service + status */}
          <div style={ROW2}>
            <div>
              <p style={LBL}>Service / procedure</p>
              <input value={form.service} onChange={e => set('service', e.target.value)} placeholder="e.g. MRI lumbar spine" style={INP} />
            </div>
            <div>
              <p style={LBL}>Status</p>
              <select value={form.status} onChange={e => set('status', e.target.value)} style={INP}>
                {STATUSES.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
              </select>
            </div>
          </div>

          {/* Provider + insurance plan */}
          <div style={ROW2}>
            <div>
              <p style={LBL}>Requesting provider</p>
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

          {/* Urgency + submitted date */}
          <div style={ROW2}>
            <div>
              <p style={LBL}>Urgency</p>
              <select value={form.urgency} onChange={e => set('urgency', e.target.value)} style={INP}>
                <option value="routine">Routine</option>
                <option value="urgent">Urgent</option>
                <option value="emergent">Emergent</option>
              </select>
            </div>
            <div>
              <p style={LBL}>Date submitted</p>
              <input type="date" value={form.submittedDate} onChange={e => set('submittedDate', e.target.value)} style={INP} />
            </div>
          </div>

          {/* Decision date */}
          <div style={ROW2}>
            <div>
              <p style={LBL}>Decision date</p>
              <input type="date" value={form.decisionDate} onChange={e => set('decisionDate', e.target.value)} style={INP} />
            </div>
            <div />
          </div>

          {/* Approval-specific fields */}
          {showApprovalFields && (
            <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 12, padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 14 }}>
              <p style={{ fontSize: 12, fontWeight: 700, color: C.sage, fontFamily: sans, letterSpacing: 0.4 }}>Approval details</p>
              <div style={ROW2}>
                <div>
                  <p style={LBL}>Auth number</p>
                  <input value={form.authNumber} onChange={e => set('authNumber', e.target.value)} placeholder="From EOB or letter" style={INP} />
                </div>
                <div>
                  <p style={LBL}>Expires</p>
                  <input type="date" value={form.expiresDate} onChange={e => set('expiresDate', e.target.value)} style={INP} />
                </div>
              </div>
            </div>
          )}

          {/* Notes */}
          <div>
            <p style={LBL}>Notes</p>
            <textarea value={form.notes} onChange={e => set('notes', e.target.value)} rows={3}
              placeholder="Reference numbers, next steps, appeal info, contact names…"
              style={{ ...INP, resize: 'vertical', lineHeight: 1.5 }} />
          </div>
        </div>

        {/* Footer */}
        <div style={{ padding: '16px 24px', borderTop: `1px solid ${C.border}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            {isEdit && !confirmDelete && (
              <button onClick={() => setConfirmDelete(true)} style={{ background: 'none', border: `1px solid #fca5a5`, borderRadius: 8, padding: '7px 14px', fontSize: 13, fontWeight: 600, color: '#b91c1c', cursor: 'pointer', fontFamily: sans }}>Delete</button>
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
            <button onClick={handleSave} disabled={!form.service}
              style={{ background: form.service ? C.roseDark : C.border, border: 'none', borderRadius: 10, padding: '9px 22px', fontSize: 14, fontWeight: 700, color: '#fff', cursor: form.service ? 'pointer' : 'default', fontFamily: sans }}>
              {isEdit ? 'Save changes' : 'Log prior auth'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function PriorAuth({ priorAuths = [], recipients = [], onAdd, onUpdate, onDelete, embedded = false }) {
  const [modal, setModal] = useState(null);
  const [filterRecip, setFilterRecip] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');

  const filtered = useMemo(() => {
    return priorAuths.filter(p => {
      if (filterRecip !== 'all' && p.recipientId !== filterRecip) return false;
      if (filterStatus !== 'all' && p.status !== filterStatus) return false;
      return true;
    }).sort((a, b) => (b.submittedDate || b.createdAt || '').localeCompare(a.submittedDate || a.createdAt || ''));
  }, [priorAuths, filterRecip, filterStatus]);

  const pendingCount  = priorAuths.filter(p => p.status === 'submitted' || p.status === 'appealing').length;
  const approvedCount = priorAuths.filter(p => p.status === 'approved').length;
  const deniedCount   = priorAuths.filter(p => p.status === 'denied').length;

  // Auths expiring within 30 days
  const expiringSoon = priorAuths.filter(p => {
    if (p.status !== 'approved' || !p.expiresDate) return false;
    const d = daysUntil(p.expiresDate);
    return d != null && d >= 0 && d <= 30;
  });

  function handleSave(form) {
    const { id, ...data } = form;
    if (id) onUpdate(id, data);
    else onAdd({ ...data, createdAt: new Date().toISOString() });
  }

  const SEL = { border: `1px solid ${C.border}`, borderRadius: 10, padding: '7px 12px', fontSize: 13, fontFamily: sans, color: C.text, background: '#fff', cursor: 'pointer', outline: 'none' };

  return (
    <div className={embedded ? undefined : 'page-body'}>
      {!embedded ? (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24 }}>
          <div>
            <p style={{ fontSize: 12, fontWeight: 700, color: C.roseDark, letterSpacing: 0.8, textTransform: 'uppercase', marginBottom: 6 }}>Insurance</p>
            <h1 style={{ fontFamily: serif, fontSize: 30, color: C.text, letterSpacing: -0.5 }}>Prior auth log</h1>
            <p style={{ fontSize: 14, color: C.muted, marginTop: 6 }}>Track prior authorization requests and decisions</p>
          </div>
          <button onClick={() => setModal('new')}
            style={{ display: 'flex', alignItems: 'center', gap: 7, background: C.roseDark, border: 'none', borderRadius: 12, padding: '10px 20px', fontSize: 14, fontWeight: 700, color: '#fff', cursor: 'pointer', fontFamily: sans, flexShrink: 0 }}>
            <Plus size={15} /> Log a prior auth
          </button>
        </div>
      ) : (
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 20 }}>
          <button onClick={() => setModal('new')}
            style={{ display: 'flex', alignItems: 'center', gap: 7, background: C.roseDark, border: 'none', borderRadius: 12, padding: '10px 20px', fontSize: 14, fontWeight: 700, color: '#fff', cursor: 'pointer', fontFamily: sans }}>
            <Plus size={15} /> Log a prior auth
          </button>
        </div>
      )}

      {/* Expiring soon banner */}
      {expiringSoon.length > 0 && (
        <div style={{ background: '#fef3c7', border: '1px solid #fcd34d', borderRadius: 14, padding: '12px 18px', marginBottom: 20, display: 'flex', gap: 10, alignItems: 'flex-start' }}>
          <AlertTriangle size={16} color="#b45309" style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <p style={{ fontSize: 13, fontWeight: 700, color: '#92400e', fontFamily: sans }}>
              {expiringSoon.length === 1 ? '1 authorization expires' : `${expiringSoon.length} authorizations expire`} within 30 days
            </p>
            <p style={{ fontSize: 12, color: '#b45309', fontFamily: sans, marginTop: 2 }}>
              {expiringSoon.map(p => `${p.service} (${fmtDate(p.expiresDate)})`).join(' · ')}
            </p>
          </div>
        </div>
      )}

      {/* Summary cards */}
      {priorAuths.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12, marginBottom: 24 }}>
          {[
            { label: 'Pending / appealing', value: pendingCount, color: pendingCount > 0 ? '#b45309' : C.text },
            { label: 'Approved',            value: approvedCount, color: approvedCount > 0 ? C.sage : C.text },
            { label: 'Denied',              value: deniedCount,  color: deniedCount > 0 ? '#b91c1c' : C.text },
          ].map(({ label, value, color }) => (
            <div key={label} style={{ background: '#fff', border: `1px solid ${C.border}`, borderRadius: 14, padding: '14px 18px' }}>
              <p style={{ fontSize: 11, fontWeight: 700, color: C.mutedLight, letterSpacing: 0.6, textTransform: 'uppercase', fontFamily: sans, marginBottom: 6 }}>{label}</p>
              <p style={{ fontSize: 24, fontWeight: 800, color, fontFamily: sans }}>{value}</p>
            </div>
          ))}
        </div>
      )}

      {/* Filters */}
      {priorAuths.length > 0 && (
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

      {/* List */}
      {priorAuths.length === 0 ? (
        <EmptyState
          icon={ShieldCheck}
          title="No prior auths yet"
          body="Log prior authorization requests to track what's been submitted, approved, or denied — and get a heads-up when approvals are about to expire."
          actionLabel="Log a prior auth"
          onAction={() => setModal('new')}
        />
      ) : filtered.length === 0 ? (
        <p style={{ fontSize: 14, color: C.muted, fontFamily: sans, padding: '32px 0', textAlign: 'center' }}>No prior auths match your filters.</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {filtered.map(pa => {
            const recip = recipients.find(r => r.id === pa.recipientId);
            const expDays = daysUntil(pa.expiresDate);
            const expWarn = pa.status === 'approved' && expDays != null && expDays >= 0 && expDays <= 30;
            return (
              <button key={pa.id} onClick={() => setModal(pa)}
                style={{ width: '100%', background: '#fff', border: `1px solid ${expWarn ? '#fcd34d' : C.border}`, borderRadius: 16, padding: '16px 20px', textAlign: 'left', cursor: 'pointer', display: 'flex', gap: 16, alignItems: 'flex-start', transition: 'box-shadow 0.15s' }}
                onMouseEnter={e => e.currentTarget.style.boxShadow = '0 4px 16px rgba(80,60,40,0.1)'}
                onMouseLeave={e => e.currentTarget.style.boxShadow = 'none'}>

                <div style={{ width: 10, height: 10, borderRadius: '50%', background: statusFor(pa.status).color, flexShrink: 0, marginTop: 5 }} />

                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
                    <div>
                      <p style={{ fontSize: 14, fontWeight: 700, color: C.text, fontFamily: sans, marginBottom: 3 }}>{pa.service}</p>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                        {pa.provider && <span style={{ fontSize: 12, color: C.muted, fontFamily: sans }}>{pa.provider}</span>}
                        {recip && <span style={{ background: C.roseLight, color: C.roseDark, borderRadius: 10, padding: '2px 8px', fontSize: 11, fontWeight: 700, fontFamily: sans }}>{recip.nickname || recip.name.split(' ')[0]}</span>}
                        {pa.insurancePlan && <span style={{ background: C.blueLight, color: C.primaryDark, borderRadius: 10, padding: '2px 8px', fontSize: 11, fontWeight: 600, fontFamily: sans }}>{pa.insurancePlan}</span>}
                        {pa.urgency && pa.urgency !== 'routine' && (
                          <span style={{ background: '#fef3c7', color: '#92400e', borderRadius: 10, padding: '2px 8px', fontSize: 11, fontWeight: 700, fontFamily: sans, textTransform: 'capitalize' }}>{pa.urgency}</span>
                        )}
                      </div>
                    </div>
                    <div style={{ textAlign: 'right', flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-end' }}>
                      <StatusBadge status={pa.status} size="sm" />
                      {pa.authNumber && <span style={{ fontSize: 11, color: C.muted, fontFamily: sans }}>Auth #{pa.authNumber}</span>}
                    </div>
                  </div>

                  {/* Date row */}
                  <div style={{ display: 'flex', gap: 20, marginTop: 10, flexWrap: 'wrap' }}>
                    {pa.submittedDate && (
                      <div>
                        <p style={{ fontSize: 10, fontWeight: 700, color: C.mutedLight, letterSpacing: 0.5, textTransform: 'uppercase', fontFamily: sans }}>Submitted</p>
                        <p style={{ fontSize: 13, color: C.text, fontFamily: sans }}>{fmtDate(pa.submittedDate)}</p>
                      </div>
                    )}
                    {pa.decisionDate && (
                      <div>
                        <p style={{ fontSize: 10, fontWeight: 700, color: C.mutedLight, letterSpacing: 0.5, textTransform: 'uppercase', fontFamily: sans }}>Decision</p>
                        <p style={{ fontSize: 13, color: C.text, fontFamily: sans }}>{fmtDate(pa.decisionDate)}</p>
                      </div>
                    )}
                    {pa.expiresDate && (
                      <div>
                        <p style={{ fontSize: 10, fontWeight: 700, color: C.mutedLight, letterSpacing: 0.5, textTransform: 'uppercase', fontFamily: sans }}>Expires</p>
                        <p style={{ fontSize: 13, color: expWarn ? '#b45309' : C.text, fontFamily: sans, fontWeight: expWarn ? 700 : 400 }}>
                          {fmtDate(pa.expiresDate)}
                          {expWarn && ` · ${expDays === 0 ? 'today' : `${expDays}d`}`}
                        </p>
                      </div>
                    )}
                  </div>

                  {pa.notes && (
                    <p style={{ fontSize: 12, color: C.muted, fontFamily: sans, marginTop: 8, lineHeight: 1.5, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>{pa.notes}</p>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {modal && (
        <PriorAuthModal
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
