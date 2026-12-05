import { useState, useMemo } from 'react';
import { Plus, X, Scroll, CheckCircle, Clock, AlertTriangle, FileX, Edit3, RefreshCw } from 'lucide-react';
import { C, serif, sans } from '../../theme';
import EmptyState from '../../components/EmptyState';

// ── Document types ─────────────────────────────────────────────────────────────
const DOC_TYPES = [
  { id: 'poa_financial',   label: 'Power of Attorney (Financial)',  desc: 'Authorizes someone to manage financial decisions' },
  { id: 'poa_healthcare',  label: 'Healthcare Power of Attorney',   desc: 'Authorizes someone to make medical decisions' },
  { id: 'living_will',     label: 'Living Will / Advance Directive', desc: 'Documents wishes for end-of-life care' },
  { id: 'polst',           label: 'POLST / MOLST',                   desc: 'Physician Orders for Life-Sustaining Treatment' },
  { id: 'dnr',             label: 'DNR Order',                       desc: 'Do Not Resuscitate order signed by physician' },
  { id: 'hipaa_auth',      label: 'HIPAA Authorization',             desc: 'Authorizes disclosure of medical information' },
  { id: 'guardianship',    label: 'Guardianship / Conservatorship',  desc: 'Court-ordered legal authority over a person' },
  { id: 'will',            label: 'Last Will & Testament',           desc: 'Distributes assets after death' },
  { id: 'trust',           label: 'Trust Document',                  desc: 'Legal arrangement for asset management' },
  { id: 'other',           label: 'Other',                           desc: 'Custom document type' },
];

// ── Status config ──────────────────────────────────────────────────────────────
const STATUSES = [
  { id: 'not_started',    label: 'Not started',    color: C.muted,    bg: '#f5f5f4', Icon: FileX },
  { id: 'in_progress',    label: 'In progress',    color: C.primary,  bg: C.blueLight, Icon: Edit3 },
  { id: 'signed',         label: 'Signed',         color: C.sage,     bg: '#ecfdf5', Icon: CheckCircle },
  { id: 'filed',          label: 'Filed / On file', color: '#059669', bg: '#d1fae5', Icon: CheckCircle },
  { id: 'needs_renewal',  label: 'Needs renewal',  color: '#b45309',  bg: '#fef3c7', Icon: RefreshCw },
  { id: 'expired',        label: 'Expired',        color: '#b91c1c',  bg: '#fee2e2', Icon: AlertTriangle },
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
  return Math.round((new Date(ds + 'T12:00:00') - new Date()) / 86400000);
}

function docTypeLabel(id) {
  return DOC_TYPES.find(d => d.id === id)?.label || id;
}

// ── Modal ──────────────────────────────────────────────────────────────────────
const BLANK = {
  recipientId: '', docType: 'poa_healthcare', customDocType: '',
  status: 'not_started', signedDate: '', expiresDate: '',
  attorney: '', location: '', notes: '',
};

function LegalDocModal({ initial, recipients, onSave, onDelete, onClose }) {
  const [form, setForm] = useState(() => initial ? { ...BLANK, ...initial } : { ...BLANK, recipientId: recipients[0]?.id || '' });
  const [confirmDelete, setConfirmDelete] = useState(false);

  function set(field, val) { setForm(f => ({ ...f, [field]: val })); }

  const isEdit = !!initial?.id;
  const isOther = form.docType === 'other';

  function handleSave() {
    if (!form.recipientId) return;
    onSave(form);
    onClose();
  }

  const LBL = { fontSize: 11, fontWeight: 700, color: C.mutedLight, letterSpacing: 0.6, textTransform: 'uppercase', fontFamily: sans, marginBottom: 5 };
  const INP = { width: '100%', border: `1px solid ${C.border}`, borderRadius: 8, padding: '8px 11px', fontSize: 13, fontFamily: sans, color: C.text, background: '#fff', outline: 'none', boxSizing: 'border-box' };
  const ROW2 = { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 };

  const selectedType = DOC_TYPES.find(d => d.id === form.docType);
  const needsExpiry = ['poa_financial', 'poa_healthcare', 'hipaa_auth', 'guardianship'].includes(form.docType);

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}
      onClick={e => e.target === e.currentTarget && onClose()}>
      <div style={{ background: '#fff', borderRadius: 20, width: '100%', maxWidth: 540, maxHeight: '90vh', display: 'flex', flexDirection: 'column', overflow: 'hidden', boxShadow: '0 20px 60px rgba(0,0,0,0.18)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '18px 24px', borderBottom: `1px solid ${C.border}` }}>
          <h2 style={{ fontFamily: serif, fontSize: 20, color: C.text }}>{isEdit ? 'Edit document' : 'Add document'}</h2>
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

          {/* Document type */}
          <div>
            <p style={LBL}>Document type</p>
            <select value={form.docType} onChange={e => set('docType', e.target.value)} style={INP}>
              {DOC_TYPES.map(d => <option key={d.id} value={d.id}>{d.label}</option>)}
            </select>
            {selectedType && !isOther && (
              <p style={{ fontSize: 12, color: C.mutedLight, fontFamily: sans, marginTop: 5 }}>{selectedType.desc}</p>
            )}
            {isOther && (
              <input value={form.customDocType} onChange={e => set('customDocType', e.target.value)}
                placeholder="Document name" style={{ ...INP, marginTop: 8 }} />
            )}
          </div>

          {/* Status */}
          <div>
            <p style={LBL}>Status</p>
            <select value={form.status} onChange={e => set('status', e.target.value)} style={INP}>
              {STATUSES.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
          </div>

          {/* Dates */}
          <div style={ROW2}>
            <div>
              <p style={LBL}>Date signed / completed</p>
              <input type="date" value={form.signedDate} onChange={e => set('signedDate', e.target.value)} style={INP} />
            </div>
            <div>
              <p style={LBL}>Expiration / renewal date</p>
              <input type="date" value={form.expiresDate} onChange={e => set('expiresDate', e.target.value)} style={INP} />
              {needsExpiry && !form.expiresDate && (
                <p style={{ fontSize: 11, color: '#b45309', fontFamily: sans, marginTop: 4 }}>Recommended — some states require periodic renewal</p>
              )}
            </div>
          </div>

          {/* Attorney + location */}
          <div style={ROW2}>
            <div>
              <p style={LBL}>Attorney / notary</p>
              <input value={form.attorney} onChange={e => set('attorney', e.target.value)} placeholder="Name or firm" style={INP} />
            </div>
            <div>
              <p style={LBL}>Where it's stored</p>
              <input value={form.location} onChange={e => set('location', e.target.value)} placeholder="e.g. Home filing cabinet, lawyer's office" style={INP} />
            </div>
          </div>

          {/* Notes */}
          <div>
            <p style={LBL}>Notes</p>
            <textarea value={form.notes} onChange={e => set('notes', e.target.value)} rows={3}
              placeholder="Named agents, specific instructions, copies given to…"
              style={{ ...INP, resize: 'vertical', lineHeight: 1.5 }} />
          </div>
        </div>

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
            <button onClick={handleSave}
              style={{ background: C.roseDark, border: 'none', borderRadius: 10, padding: '9px 22px', fontSize: 14, fontWeight: 700, color: '#fff', cursor: 'pointer', fontFamily: sans }}>
              {isEdit ? 'Save changes' : 'Add document'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Main page ──────────────────────────────────────────────────────────────────
export default function LegalDocs({ legalDocs = [], recipients = [], onAdd, onUpdate, onDelete, embedded = false }) {
  const [modal, setModal] = useState(null);
  const [filterRecip, setFilterRecip] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');

  const filtered = useMemo(() => {
    return legalDocs.filter(d => {
      if (filterRecip !== 'all' && d.recipientId !== filterRecip) return false;
      if (filterStatus !== 'all' && d.status !== filterStatus) return false;
      return true;
    }).sort((a, b) => {
      // Sort by: needs attention first (expired/needs_renewal), then by doc type label
      const priority = { expired: 0, needs_renewal: 1, in_progress: 2, not_started: 3, signed: 4, filed: 5 };
      return (priority[a.status] ?? 9) - (priority[b.status] ?? 9);
    });
  }, [legalDocs, filterRecip, filterStatus]);

  // Summary
  const needsAttention = legalDocs.filter(d => d.status === 'expired' || d.status === 'needs_renewal').length;
  const complete       = legalDocs.filter(d => d.status === 'signed' || d.status === 'filed').length;
  const inProgress     = legalDocs.filter(d => d.status === 'in_progress' || d.status === 'not_started').length;

  // Docs expiring soon (within 90 days)
  const expiringSoon = legalDocs.filter(d => {
    if (!d.expiresDate || d.status === 'expired') return false;
    const days = daysUntil(d.expiresDate);
    return days != null && days >= 0 && days <= 90;
  });

  function handleSave(form) {
    const { id, ...data } = form;
    if (id) onUpdate(id, data);
    else onAdd({ ...data, createdAt: new Date().toISOString() });
  }

  const SEL = { border: `1px solid ${C.border}`, borderRadius: 10, padding: '7px 12px', fontSize: 13, fontFamily: sans, color: C.text, background: '#fff', cursor: 'pointer', outline: 'none' };

  return (
    <div className={embedded ? undefined : 'page-body'}>
      {/* Header — hidden when embedded inside another page */}
      {!embedded && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24 }}>
          <div>
            <p style={{ fontSize: 12, fontWeight: 700, color: C.roseDark, letterSpacing: 0.8, textTransform: 'uppercase', marginBottom: 6 }}>Legal</p>
            <h1 style={{ fontFamily: serif, fontSize: 30, color: C.text, letterSpacing: -0.5 }}>Legal documents</h1>
            <p style={{ fontSize: 14, color: C.muted, marginTop: 6 }}>Track POAs, advance directives, and other critical legal documents</p>
          </div>
          <button onClick={() => setModal('new')}
            style={{ display: 'flex', alignItems: 'center', gap: 7, background: C.roseDark, border: 'none', borderRadius: 12, padding: '10px 20px', fontSize: 14, fontWeight: 700, color: '#fff', cursor: 'pointer', fontFamily: sans, flexShrink: 0 }}>
            <Plus size={15} /> Add document
          </button>
        </div>
      )}
      {embedded && (
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 20 }}>
          <button onClick={() => setModal('new')}
            style={{ display: 'flex', alignItems: 'center', gap: 7, background: C.roseDark, border: 'none', borderRadius: 12, padding: '10px 20px', fontSize: 14, fontWeight: 700, color: '#fff', cursor: 'pointer', fontFamily: sans }}>
            <Plus size={15} /> Add document
          </button>
        </div>
      )}

      {/* Expiring soon banner */}
      {expiringSoon.length > 0 && (
        <div style={{ background: '#fef3c7', border: '1px solid #fcd34d', borderRadius: 14, padding: '12px 18px', marginBottom: 20, display: 'flex', gap: 10, alignItems: 'flex-start' }}>
          <AlertTriangle size={16} color="#b45309" style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <p style={{ fontSize: 13, fontWeight: 700, color: '#92400e', fontFamily: sans }}>
              {expiringSoon.length === 1 ? '1 document expires' : `${expiringSoon.length} documents expire`} within 90 days
            </p>
            <p style={{ fontSize: 12, color: '#b45309', fontFamily: sans, marginTop: 2 }}>
              {expiringSoon.map(d => `${d.customDocType || docTypeLabel(d.docType)} (${fmtDate(d.expiresDate)})`).join(' · ')}
            </p>
          </div>
        </div>
      )}

      {/* Summary cards */}
      {legalDocs.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12, marginBottom: 24 }}>
          {[
            { label: 'Complete / on file', value: complete,       color: complete > 0 ? C.sage : C.text },
            { label: 'In progress',         value: inProgress,     color: inProgress > 0 ? C.primary : C.text },
            { label: 'Needs attention',      value: needsAttention, color: needsAttention > 0 ? '#b91c1c' : C.text },
          ].map(({ label, value, color }) => (
            <div key={label} style={{ background: '#fff', border: `1px solid ${C.border}`, borderRadius: 14, padding: '14px 18px' }}>
              <p style={{ fontSize: 11, fontWeight: 700, color: C.mutedLight, letterSpacing: 0.6, textTransform: 'uppercase', fontFamily: sans, marginBottom: 6 }}>{label}</p>
              <p style={{ fontSize: 24, fontWeight: 800, color, fontFamily: sans }}>{value}</p>
            </div>
          ))}
        </div>
      )}

      {/* Filters */}
      {legalDocs.length > 0 && (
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
      {legalDocs.length === 0 ? (
        <EmptyState
          icon={Scroll}
          title="No documents tracked yet"
          body="Keep tabs on critical legal documents — power of attorney, advance directives, POLST forms, and more — so nothing slips through the cracks."
          actionLabel="Add document"
          onAction={() => setModal('new')}
          features={['Power of Attorney', 'Advance Directive', 'POLST / DNR', 'HIPAA Auth', 'Guardianship']}
        />
      ) : filtered.length === 0 ? (
        <p style={{ fontSize: 14, color: C.muted, fontFamily: sans, padding: '32px 0', textAlign: 'center' }}>No documents match your filters.</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {filtered.map(doc => {
            const recip = recipients.find(r => r.id === doc.recipientId);
            const expDays = daysUntil(doc.expiresDate);
            const expWarn = doc.expiresDate && expDays != null && expDays >= 0 && expDays <= 90 && doc.status !== 'expired';
            const label = doc.docType === 'other' ? (doc.customDocType || 'Custom document') : docTypeLabel(doc.docType);
            const typeInfo = DOC_TYPES.find(d => d.id === doc.docType);

            return (
              <button key={doc.id} onClick={() => setModal(doc)}
                style={{ width: '100%', background: '#fff', border: `1px solid ${doc.status === 'expired' || doc.status === 'needs_renewal' ? '#fca5a5' : expWarn ? '#fcd34d' : C.border}`, borderRadius: 16, padding: '16px 20px', textAlign: 'left', cursor: 'pointer', display: 'flex', gap: 16, alignItems: 'flex-start', transition: 'box-shadow 0.15s' }}
                onMouseEnter={e => e.currentTarget.style.boxShadow = '0 4px 16px rgba(80,60,40,0.1)'}
                onMouseLeave={e => e.currentTarget.style.boxShadow = 'none'}>

                {/* Status dot */}
                <div style={{ width: 10, height: 10, borderRadius: '50%', background: statusFor(doc.status).color, flexShrink: 0, marginTop: 5 }} />

                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
                    <div>
                      <p style={{ fontSize: 14, fontWeight: 700, color: C.text, fontFamily: sans, marginBottom: 3 }}>{label}</p>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                        {recip && <span style={{ background: C.roseLight, color: C.roseDark, borderRadius: 10, padding: '2px 8px', fontSize: 11, fontWeight: 700, fontFamily: sans }}>{recip.nickname || recip.name.split(' ')[0]}</span>}
                        {doc.attorney && <span style={{ fontSize: 12, color: C.muted, fontFamily: sans }}>{doc.attorney}</span>}
                        {doc.location && <span style={{ fontSize: 12, color: C.mutedLight, fontFamily: sans }}>· {doc.location}</span>}
                      </div>
                    </div>
                    <StatusBadge status={doc.status} size="sm" />
                  </div>

                  {/* Date row */}
                  <div style={{ display: 'flex', gap: 20, marginTop: 10, flexWrap: 'wrap' }}>
                    {doc.signedDate && (
                      <div>
                        <p style={{ fontSize: 10, fontWeight: 700, color: C.mutedLight, letterSpacing: 0.5, textTransform: 'uppercase', fontFamily: sans }}>Signed</p>
                        <p style={{ fontSize: 13, color: C.text, fontFamily: sans }}>{fmtDate(doc.signedDate)}</p>
                      </div>
                    )}
                    {doc.expiresDate && (
                      <div>
                        <p style={{ fontSize: 10, fontWeight: 700, color: C.mutedLight, letterSpacing: 0.5, textTransform: 'uppercase', fontFamily: sans }}>
                          {doc.status === 'expired' ? 'Expired' : 'Renew by'}
                        </p>
                        <p style={{ fontSize: 13, fontFamily: sans, fontWeight: expWarn || doc.status === 'expired' ? 700 : 400, color: doc.status === 'expired' ? '#b91c1c' : expWarn ? '#b45309' : C.text }}>
                          {fmtDate(doc.expiresDate)}
                          {expWarn && expDays <= 30 && ` · ${expDays === 0 ? 'today' : `${expDays}d`}`}
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Description hint for not_started docs */}
                  {doc.status === 'not_started' && typeInfo && doc.docType !== 'other' && (
                    <p style={{ fontSize: 12, color: C.mutedLight, fontFamily: sans, marginTop: 6, fontStyle: 'italic' }}>{typeInfo.desc}</p>
                  )}

                  {doc.notes && (
                    <p style={{ fontSize: 12, color: C.muted, fontFamily: sans, marginTop: 8, lineHeight: 1.5, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>{doc.notes}</p>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {modal && (
        <LegalDocModal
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
