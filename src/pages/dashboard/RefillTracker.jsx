import { isoDate, todayISO } from '../../localDate';
import { useState, useMemo } from 'react';
import { Plus, X, Pill, AlertTriangle, CheckCircle, Clock, PauseCircle, XCircle, RefreshCw } from 'lucide-react';
import useReadOnly from '../../useReadOnly';
import AddedBy from '../../components/AddedBy';
import { C, serif, sans, card, cardOutline } from '../../theme';
import EmptyState from '../../components/EmptyState';

// ── Status config ──────────────────────────────────────────────────────────────
const STATUSES = [
  { id: 'on_track',     label: 'On track',    color: C.sage,    bg: '#ecfdf5',       Icon: CheckCircle },
  { id: 'refill_soon',  label: 'Refill soon', color: '#b45309', bg: '#fef3c7',       Icon: Clock },
  { id: 'overdue',      label: 'Overdue',     color: '#b91c1c', bg: '#fee2e2',       Icon: AlertTriangle },
  { id: 'on_hold',      label: 'On hold',     color: C.muted,   bg: '#f5f5f4',       Icon: PauseCircle },
  { id: 'discontinued', label: 'Discontinued',color: C.mutedLight, bg: '#f5f5f4',   Icon: XCircle },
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

// Compute next refill date from last filled + days supply
function computeNextRefill(lastFilled, daysSupply) {
  if (!lastFilled || !daysSupply) return '';
  const d = new Date(lastFilled + 'T12:00:00');
  d.setDate(d.getDate() + parseInt(daysSupply, 10));
  return isoDate(d);
}

// Auto-derive status from nextRefill date (unless manually overridden)
function deriveStatus(nextRefill, manualStatus) {
  if (manualStatus === 'on_hold' || manualStatus === 'discontinued') return manualStatus;
  if (!nextRefill) return manualStatus || 'on_track';
  const days = daysUntil(nextRefill);
  if (days < 0) return 'overdue';
  if (days <= 7) return 'refill_soon';
  return 'on_track';
}

// ── Modal ──────────────────────────────────────────────────────────────────────
const BLANK = {
  recipientId: '', name: '', dosage: '', frequency: '', instructions: '',
  pharmacy: '', prescriber: '', daysSupply: '', refillsRemaining: '',
  lastFilled: '', nextRefill: '', autoNextRefill: true,
  status: 'on_track', notes: '',
};

function RefillModal({ initial, recipients, onSave, onDelete, onClose }) {
  const [form, setForm] = useState(() => {
    if (initial) return { ...BLANK, ...initial };
    return { ...BLANK, recipientId: recipients[0]?.id || '' };
  });
  const [confirmDelete, setConfirmDelete] = useState(false);

  const isEdit = !!initial?.id;

  function set(field, val) {
    setForm(f => {
      const next = { ...f, [field]: val };
      // Recompute next refill when lastFilled or daysSupply change, if auto mode
      if ((field === 'lastFilled' || field === 'daysSupply') && next.autoNextRefill) {
        next.nextRefill = computeNextRefill(next.lastFilled, next.daysSupply);
      }
      return next;
    });
  }

  // When picking a med from recipient's list, pre-fill name/dosage/frequency
  const recipient = recipients.find(r => r.id === form.recipientId);
  const existingMeds = (recipient?.medications || []).map(m =>
    typeof m === 'string' ? { name: m, dosage: '', frequency: '' } : m
  );

  function applyMed(medName) {
    if (!medName) return;
    const med = existingMeds.find(m => m.name === medName);
    if (med) {
      setForm(f => ({ ...f, name: med.name, dosage: med.dosage || '', frequency: med.frequency || '', instructions: med.instructions || '' }));
    }
  }

  const displayStatus = deriveStatus(form.nextRefill, form.status);

  function handleSave() {
    if (!form.name) return;
    onSave({ ...form, status: displayStatus });
    onClose();
  }

  const LBL = { fontSize: 11, fontWeight: 700, color: C.mutedLight, letterSpacing: 0.6, textTransform: 'uppercase', fontFamily: sans, marginBottom: 5 };
  const INP = { width: '100%', border: `1px solid ${C.border}`, borderRadius: 8, padding: '8px 11px', fontSize: 13, fontFamily: sans, color: C.text, background: '#fff', outline: 'none', boxSizing: 'border-box' };
  const ROW2 = { display: 'grid', gridTemplateColumns: 'var(--form-cols)', gap: 14 };

  const daysLeft = daysUntil(form.nextRefill);

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}
      onClick={e => e.target === e.currentTarget && onClose()}>
      <div style={{ background: '#fff', borderRadius: 20, width: '100%', maxWidth: 560, maxHeight: '90vh', display: 'flex', flexDirection: 'column', overflow: 'hidden', boxShadow: '0 20px 60px rgba(0,0,0,0.18)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '18px 24px', borderBottom: `1px solid ${C.border}` }}>
          <h2 style={{ fontFamily: serif, fontSize: 20, color: C.text }}>{isEdit ? 'Edit prescription' : 'Track a prescription'}</h2>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 4 }}><X size={18} color={C.muted} /></button>
        </div>

        <div style={{ overflowY: 'auto', padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Care recipient */}
          <div>
            <p style={LBL}>Care recipient</p>
            <select value={form.recipientId} onChange={e => { set('recipientId', e.target.value); }} style={INP}>
              {recipients.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </div>

          {/* Pre-fill from existing meds */}
          {existingMeds.length > 0 && (
            <div style={{ background: C.blueLight, border: `1px solid ${C.primary}30`, borderRadius: 12, padding: '12px 16px' }}>
              <p style={{ fontSize: 12, fontWeight: 700, color: C.primaryDark, fontFamily: sans, marginBottom: 8 }}>Pre-fill from existing medications</p>
              <select defaultValue="" onChange={e => applyMed(e.target.value)} style={{ ...INP, background: '#fff' }}>
                <option value="">— choose a medication —</option>
                {existingMeds.map((m, i) => <option key={i} value={m.name}>{m.name}{m.dosage ? ` · ${m.dosage}` : ''}</option>)}
              </select>
            </div>
          )}

          {/* Medication name + dosage */}
          <div style={ROW2}>
            <div>
              <p style={LBL}>Medication name *</p>
              <input value={form.name} onChange={e => set('name', e.target.value)} placeholder="e.g. Lisinopril" style={INP} />
            </div>
            <div>
              <p style={LBL}>Dosage</p>
              <input value={form.dosage} onChange={e => set('dosage', e.target.value)} placeholder="e.g. 10mg" style={INP} />
            </div>
          </div>

          {/* Frequency + instructions */}
          <div style={ROW2}>
            <div>
              <p style={LBL}>Frequency</p>
              <input value={form.frequency} onChange={e => set('frequency', e.target.value)} placeholder="e.g. Once daily" style={INP} />
            </div>
            <div>
              <p style={LBL}>Instructions</p>
              <input value={form.instructions} onChange={e => set('instructions', e.target.value)} placeholder="e.g. Take with food" style={INP} />
            </div>
          </div>

          {/* Pharmacy + prescriber */}
          <div style={ROW2}>
            <div>
              <p style={LBL}>Pharmacy</p>
              <input value={form.pharmacy} onChange={e => set('pharmacy', e.target.value)} placeholder="Name or location" style={INP} />
            </div>
            <div>
              <p style={LBL}>Prescribing doctor</p>
              <input value={form.prescriber} onChange={e => set('prescriber', e.target.value)} placeholder="Dr. name" style={INP} />
            </div>
          </div>

          {/* Last filled + days supply */}
          <div style={ROW2}>
            <div>
              <p style={LBL}>Last filled</p>
              <input type="date" value={form.lastFilled} onChange={e => set('lastFilled', e.target.value)} style={INP} />
            </div>
            <div>
              <p style={LBL}>Days supply</p>
              <input type="number" min="1" max="365" value={form.daysSupply} onChange={e => set('daysSupply', e.target.value)} placeholder="e.g. 30" style={INP} />
            </div>
          </div>

          {/* Next refill — auto or manual */}
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <p style={{ ...LBL, marginBottom: 0 }}>Next refill date</p>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: C.muted, fontFamily: sans, cursor: 'pointer' }}>
                <input type="checkbox" checked={form.autoNextRefill}
                  onChange={e => setForm(f => {
                    const auto = e.target.checked;
                    const next = { ...f, autoNextRefill: auto };
                    if (auto) next.nextRefill = computeNextRefill(f.lastFilled, f.daysSupply);
                    return next;
                  })} style={{ cursor: 'pointer' }} />
                Auto from last filled + days supply
              </label>
            </div>
            <input type="date" value={form.nextRefill} onChange={e => set('nextRefill', e.target.value)}
              disabled={form.autoNextRefill && !!(form.lastFilled && form.daysSupply)}
              style={{ ...INP, opacity: form.autoNextRefill && !!(form.lastFilled && form.daysSupply) ? 0.6 : 1 }} />
            {form.nextRefill && daysLeft !== null && (
              <p style={{ fontSize: 12, fontFamily: sans, marginTop: 5, color: daysLeft < 0 ? '#b91c1c' : daysLeft <= 7 ? '#b45309' : C.sage, fontWeight: 600 }}>
                {daysLeft < 0 ? `${Math.abs(daysLeft)} days overdue` : daysLeft === 0 ? 'Due today' : `${daysLeft} days away`}
              </p>
            )}
          </div>

          {/* Refills remaining + status override */}
          <div style={ROW2}>
            <div>
              <p style={LBL}>Refills remaining</p>
              <input type="number" min="0" value={form.refillsRemaining} onChange={e => set('refillsRemaining', e.target.value)} placeholder="e.g. 3" style={INP} />
            </div>
            <div>
              <p style={LBL}>Status override</p>
              <select value={form.status} onChange={e => set('status', e.target.value)} style={INP}>
                <option value="on_track">Auto (from refill date)</option>
                <option value="on_hold">On hold</option>
                <option value="discontinued">Discontinued</option>
              </select>
              <p style={{ fontSize: 11, color: C.mutedLight, fontFamily: sans, marginTop: 4 }}>
                Current: <strong>{statusFor(displayStatus).label}</strong>
              </p>
            </div>
          </div>

          {/* Notes */}
          <div>
            <p style={LBL}>Notes</p>
            <textarea value={form.notes} onChange={e => set('notes', e.target.value)} rows={3}
              placeholder="Prior auth required, mail-order info, special instructions…"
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
            <button onClick={handleSave} disabled={!form.name}
              style={{ background: form.name ? C.roseDark : C.border, border: 'none', borderRadius: 10, padding: '9px 22px', fontSize: 14, fontWeight: 700, color: '#fff', cursor: form.name ? 'pointer' : 'default', fontFamily: sans }}>
              {isEdit ? 'Save changes' : 'Track prescription'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Main page ──────────────────────────────────────────────────────────────────
export default function RefillTracker({ refills = [], recipients = [], onAdd, onUpdate, onDelete, embedded = false }) {
  const readOnly = useReadOnly();
  const [modal, setModal] = useState(null);
  const [filterRecip, setFilterRecip] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');

  // Re-derive status from nextRefill on each render so the list stays current
  const refillsWithStatus = useMemo(() =>
    refills.map(r => ({ ...r, status: deriveStatus(r.nextRefill, r.status) })),
  [refills]);

  const filtered = useMemo(() => {
    return refillsWithStatus.filter(r => {
      if (filterRecip !== 'all' && r.recipientId !== filterRecip) return false;
      if (filterStatus !== 'all' && r.status !== filterStatus) return false;
      return true;
    }).sort((a, b) => {
      const priority = { overdue: 0, refill_soon: 1, on_track: 2, on_hold: 3, discontinued: 4 };
      const pa = priority[a.status] ?? 9;
      const pb = priority[b.status] ?? 9;
      if (pa !== pb) return pa - pb;
      // Within same status, sort by days until refill ascending
      const da = daysUntil(a.nextRefill) ?? 999;
      const db = daysUntil(b.nextRefill) ?? 999;
      return da - db;
    });
  }, [refillsWithStatus, filterRecip, filterStatus]);

  const overdueCount    = refillsWithStatus.filter(r => r.status === 'overdue').length;
  const soonCount       = refillsWithStatus.filter(r => r.status === 'refill_soon').length;
  const activeCount     = refillsWithStatus.filter(r => r.status !== 'discontinued').length;
  const noRefillsLeft   = refillsWithStatus.filter(r => r.status !== 'discontinued' && r.status !== 'on_hold' && r.refillsRemaining !== '' && parseInt(r.refillsRemaining, 10) === 0).length;

  function handleSave(form) {
    const { id, ...data } = form;
    if (id) onUpdate(id, data);
    else onAdd({ ...data, createdAt: new Date().toISOString() });
  }

  // "Log refill" — updates lastFilled to today and recomputes nextRefill
  function logRefill(refill) {
    const today = todayISO();
    const nextRefill = computeNextRefill(today, refill.daysSupply);
    const newRefillsRemaining = refill.refillsRemaining !== '' && parseInt(refill.refillsRemaining, 10) > 0
      ? String(parseInt(refill.refillsRemaining, 10) - 1)
      : refill.refillsRemaining;
    onUpdate(refill.id, { lastFilled: today, nextRefill, refillsRemaining: newRefillsRemaining, autoNextRefill: true });
  }

  const SEL = { border: `1px solid ${C.border}`, borderRadius: 10, padding: '7px 12px', fontSize: 13, fontFamily: sans, color: C.text, background: '#fff', cursor: 'pointer', outline: 'none' };

  return (
    <div className={embedded ? undefined : 'page-body'}>
      {!embedded ? (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24 }}>
          <div>
            <p style={{ fontSize: 12, fontWeight: 700, color: C.roseDark, letterSpacing: 0.8, textTransform: 'uppercase', marginBottom: 6 }}>Medications</p>
            <h1 style={{ fontFamily: serif, fontSize: 30, color: C.text, letterSpacing: -0.5 }}>Prescription refills</h1>
            <p style={{ fontSize: 14, color: C.muted, marginTop: 6 }}>Track when each prescription needs to be refilled</p>
          </div>
          {!readOnly && <button onClick={() => setModal('new')}
            style={{ display: 'flex', alignItems: 'center', gap: 7, background: C.roseDark, border: 'none', borderRadius: 12, padding: '10px 20px', fontSize: 14, fontWeight: 700, color: '#fff', cursor: 'pointer', fontFamily: sans, flexShrink: 0 }}>
            <Plus size={15} /> Track a prescription
          </button>}
        </div>
      ) : (
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 20 }}>
          {!readOnly && <button onClick={() => setModal('new')}
            style={{ display: 'flex', alignItems: 'center', gap: 7, background: C.roseDark, border: 'none', borderRadius: 12, padding: '10px 20px', fontSize: 14, fontWeight: 700, color: '#fff', cursor: 'pointer', fontFamily: sans }}>
            <Plus size={15} /> Track a prescription
          </button>}
        </div>
      )}

      {/* Alert banner */}
      {(overdueCount > 0 || soonCount > 0) && (
        <div style={{ background: overdueCount > 0 ? '#fee2e2' : '#fef3c7', border: `1px solid ${overdueCount > 0 ? '#fca5a5' : '#fcd34d'}`, borderRadius: 14, padding: '12px 18px', marginBottom: 20, display: 'flex', gap: 10, alignItems: 'flex-start' }}>
          <AlertTriangle size={16} color={overdueCount > 0 ? '#b91c1c' : '#b45309'} style={{ flexShrink: 0, marginTop: 2 }} />
          <p style={{ fontSize: 13, fontWeight: 600, color: overdueCount > 0 ? '#991b1b' : '#92400e', fontFamily: sans }}>
            {overdueCount > 0 && `${overdueCount} prescription${overdueCount > 1 ? 's' : ''} overdue`}
            {overdueCount > 0 && soonCount > 0 && ' · '}
            {soonCount > 0 && `${soonCount} due within 7 days`}
            {noRefillsLeft > 0 && ` · ${noRefillsLeft} with no refills remaining`}
          </p>
        </div>
      )}

      {/* Summary cards */}
      {refills.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 24 }}>
          {[
            { label: 'Active',           value: activeCount,   color: C.text },
            { label: 'On track',         value: refillsWithStatus.filter(r => r.status === 'on_track').length, color: C.sage },
            { label: 'Refill soon',      value: soonCount,     color: soonCount > 0 ? '#b45309' : C.text },
            { label: 'Overdue',          value: overdueCount,  color: overdueCount > 0 ? '#b91c1c' : C.text },
          ].map(({ label, value, color }) => (
            <div key={label} style={card}>
              <p style={{ fontSize: 11, fontWeight: 700, color: C.mutedLight, letterSpacing: 0.6, textTransform: 'uppercase', fontFamily: sans, marginBottom: 6 }}>{label}</p>
              <p style={{ fontSize: 20, fontWeight: 800, color, fontFamily: sans }}>{value}</p>
            </div>
          ))}
        </div>
      )}

      {/* Filters */}
      {refills.length > 0 && (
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
      {refills.length === 0 ? (
        <EmptyState
          icon={Pill}
          title="No prescriptions tracked yet"
          body="Add prescriptions to stay ahead of refills — Aiden will flag when it's time to call the pharmacy, based on the last fill date and days supply."
          actionLabel="Track a prescription"
          onAction={readOnly ? null : () => setModal('new')}
        />
      ) : filtered.length === 0 ? (
        <p style={{ fontSize: 14, color: C.muted, fontFamily: sans, padding: '32px 0', textAlign: 'center' }}>No prescriptions match your filters.</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {filtered.map(rx => {
            const recip = recipients.find(r => r.id === rx.recipientId);
            const daysLeft = daysUntil(rx.nextRefill);
            const isUrgent = rx.status === 'overdue' || rx.status === 'refill_soon';
            const noRefills = rx.refillsRemaining !== '' && parseInt(rx.refillsRemaining, 10) === 0;

            return (
              <div key={rx.id}
                style={{ ...card, display: 'flex', gap: 16, alignItems: 'flex-start', boxShadow: cardOutline(rx.status === 'overdue' ? '#fca5a5' : rx.status === 'refill_soon' ? '#fcd34d' : undefined) }}>

                <div style={{ width: 10, height: 10, borderRadius: '50%', background: statusFor(rx.status).color, flexShrink: 0, marginTop: 5 }} />

                <div style={{ flex: 1, minWidth: 0, cursor: 'pointer' }} onClick={() => !readOnly && setModal(rx)}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
                    <div>
                      <p style={{ fontSize: 14, fontWeight: 700, color: C.text, fontFamily: sans, marginBottom: 3 }}>
                        {rx.name}
                        {rx.dosage && <span style={{ fontSize: 13, fontWeight: 400, color: C.muted, marginLeft: 6 }}>{rx.dosage}</span>}
                      </p>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                        {rx.frequency && <span style={{ fontSize: 12, color: C.muted, fontFamily: sans }}>{rx.frequency}</span>}
                        {recip && <span style={{ background: C.roseLight, color: C.roseDark, borderRadius: 10, padding: '2px 8px', fontSize: 11, fontWeight: 700, fontFamily: sans }}>{recip.nickname || recip.name.split(' ')[0]}</span>}
                        {rx.pharmacy && <span style={{ background: C.blueLight, color: C.primaryDark, borderRadius: 10, padding: '2px 8px', fontSize: 11, fontWeight: 600, fontFamily: sans }}>{rx.pharmacy}</span>}
                        {noRefills && rx.status !== 'discontinued' && rx.status !== 'on_hold' && (
                          <span style={{ background: '#fee2e2', color: '#b91c1c', borderRadius: 10, padding: '2px 8px', fontSize: 11, fontWeight: 700, fontFamily: sans }}>No refills left</span>
                        )}
                      </div>
                      <AddedBy item={rx} />
                    </div>
                    <StatusBadge status={rx.status} size="sm" />
                  </div>

                  {/* Date / supply row */}
                  <div style={{ display: 'flex', gap: 20, marginTop: 10, flexWrap: 'wrap' }}>
                    {rx.lastFilled && (
                      <div>
                        <p style={{ fontSize: 10, fontWeight: 700, color: C.mutedLight, letterSpacing: 0.5, textTransform: 'uppercase', fontFamily: sans }}>Last filled</p>
                        <p style={{ fontSize: 13, color: C.text, fontFamily: sans }}>{fmtDate(rx.lastFilled)}</p>
                      </div>
                    )}
                    {rx.nextRefill && (
                      <div>
                        <p style={{ fontSize: 10, fontWeight: 700, color: C.mutedLight, letterSpacing: 0.5, textTransform: 'uppercase', fontFamily: sans }}>Next refill</p>
                        <p style={{ fontSize: 13, fontFamily: sans, fontWeight: isUrgent ? 700 : 400, color: rx.status === 'overdue' ? '#b91c1c' : rx.status === 'refill_soon' ? '#b45309' : C.text }}>
                          {fmtDate(rx.nextRefill)}
                          {daysLeft !== null && (
                            <span style={{ marginLeft: 6, fontSize: 12 }}>
                              ({daysLeft < 0 ? `${Math.abs(daysLeft)}d overdue` : daysLeft === 0 ? 'today' : `${daysLeft}d`})
                            </span>
                          )}
                        </p>
                      </div>
                    )}
                    {rx.daysSupply && (
                      <div>
                        <p style={{ fontSize: 10, fontWeight: 700, color: C.mutedLight, letterSpacing: 0.5, textTransform: 'uppercase', fontFamily: sans }}>Days supply</p>
                        <p style={{ fontSize: 13, color: C.text, fontFamily: sans }}>{rx.daysSupply}d</p>
                      </div>
                    )}
                    {rx.refillsRemaining !== '' && rx.refillsRemaining !== undefined && (
                      <div>
                        <p style={{ fontSize: 10, fontWeight: 700, color: C.mutedLight, letterSpacing: 0.5, textTransform: 'uppercase', fontFamily: sans }}>Refills left</p>
                        <p style={{ fontSize: 13, fontFamily: sans, color: parseInt(rx.refillsRemaining, 10) === 0 ? '#b91c1c' : C.text, fontWeight: parseInt(rx.refillsRemaining, 10) === 0 ? 700 : 400 }}>{rx.refillsRemaining}</p>
                      </div>
                    )}
                  </div>

                  {rx.notes && (
                    <p style={{ fontSize: 12, color: C.muted, fontFamily: sans, marginTop: 8, lineHeight: 1.5, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>{rx.notes}</p>
                  )}
                </div>

                {/* Log refill button — only for active, non-discontinued */}
                {!readOnly && rx.status !== 'discontinued' && rx.status !== 'on_hold' && rx.daysSupply && (
                  <button onClick={() => logRefill(rx)}
                    title="Log as refilled today"
                    style={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: 5, background: isUrgent ? C.roseDark : '#fff', border: `1px solid ${isUrgent ? C.roseDark : C.border}`, borderRadius: 10, padding: '7px 13px', fontSize: 12, fontWeight: 700, color: isUrgent ? '#fff' : C.muted, cursor: 'pointer', fontFamily: sans, whiteSpace: 'nowrap' }}>
                    <RefreshCw size={12} /> Filled
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {modal && (
        <RefillModal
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
