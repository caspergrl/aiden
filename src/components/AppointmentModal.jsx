import { useState } from 'react';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { X, Pencil, Trash2, Check, MapPin, Clock, Tag, Share2, Copy, Mail, MessageSquare, Car, Send, ClipboardList, CheckCircle2, XCircle, AlertCircle } from 'lucide-react';
import { Dialog } from '@base-ui-components/react/dialog';
import { C, serif, sans } from '../theme';
import { pendo } from '../pendo';
import { useFieldErrors, FieldError, errBorder, requiredError, ERROR_RED } from '../validation';
import PlacesInput from './PlacesInput';
import { careTeamPlaces } from '../places';
import TransportSection, { MOBILITY_OPTIONS, EMPTY_TRANSPORT, detectMobility } from './TransportSection';
import PrepSheet from './PrepSheet';

const EVENT_TYPES = [
  "Doctor's Appointment",
  'Physical Therapy',
  'Occupational Therapy',
  'Family Visit',
  'Activity / Recreation',
  'Outing / Trip',
  'Birthday / Celebration',
  'Care Plan Review',
  'Meeting',
  'Consultation',
  'Other',
];

function to24h(t) {
  if (!t) return '';
  const [time, period] = t.split(' ');
  let [h, m] = time.split(':').map(Number);
  if (period === 'PM' && h !== 12) h += 12;
  if (period === 'AM' && h === 12) h = 0;
  return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}`;
}
function from24h(t) {
  if (!t) return '';
  let [h, m] = t.split(':').map(Number);
  const p = h >= 12 ? 'PM' : 'AM';
  if (h > 12) h -= 12;
  if (h === 0) h = 12;
  return `${h}:${String(m).padStart(2,'0')} ${p}`;
}
function t24ToH(t) { const h = parseInt((t||'10:00').split(':')[0]); return String(h===0?12:h>12?h-12:h); }
function t24ToM(t) { return (t||'10:00').split(':')[1]||'00'; }
function t24ToP(t) { return parseInt((t||'10:00').split(':')[0])>=12?'PM':'AM'; }
function hmpTo24(h,m,p) { let n=parseInt(h); if(p==='AM'&&n===12)n=0; if(p==='PM'&&n!==12)n+=12; return `${String(n).padStart(2,'0')}:${m}`; }
function fmtDate(ds) {
  return new Date(ds + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
}

const inputStyle = {
  width: '100%', background: '#f7f5f2', border: `1px solid ${C.border}`,
  borderRadius: 10, padding: '10px 14px', fontSize: 14, fontFamily: sans,
  color: C.text, outline: 'none', boxSizing: 'border-box',
};
const labelStyle = {
  fontSize: 11, fontWeight: 700, color: C.mutedLight, letterSpacing: 0.8,
  textTransform: 'uppercase', marginBottom: 6, fontFamily: sans,
};

const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

const STATUS_OPTIONS = [
  { id: 'confirmed', label: 'Confirmed', Icon: CheckCircle2, bg: '#ecfdf5', text: '#065f46', border: '#86efac60' },
  { id: 'pending',   label: 'Pending',   Icon: Clock,        bg: '#fffbeb', text: '#92400e', border: '#fcd34d60' },
  { id: 'cancelled', label: 'Cancelled', Icon: XCircle,      bg: '#fef2f2', text: '#991b1b', border: '#fca5a560' },
];

export default function AppointmentModal({ appt, recipients, onUpdate, onAdd, onDelete, onClose, changes = [], doctors = [] }) {
  const isNew = !appt?.id;
  const [mode, setMode]           = useState(isNew ? 'edit' : 'view'); // 'view' | 'edit' | 'prep'
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showShare, setShowShare] = useState(false);
  const [copied, setCopied]       = useState(false);
  const [shareEmail, setShareEmail] = useState('');
  const [emailSending, setEmailSending] = useState(false);
  const [emailSent, setEmailSent] = useState(false);
  const [emailError, setEmailError] = useState('');

  // Edit buffer
  const [title, setTitle]     = useState(appt?.title || '');
  const [date, setDate]       = useState(appt?.date || '');
  const { errors: dateErrors, check: checkDate } = useFieldErrors(sub => ({ date: requiredError(date, 'Date', sub) }));
  const [time24, setTime24]   = useState(to24h(appt?.time) || '10:00');
  const [type, setType]       = useState(appt?.type || '');
  const [location, setLocation] = useState(appt?.location || '');
  const [locMode, setLocMode] = useState(
    appt?.location?.startsWith('http') ? 'video' : 'inperson'
  );
  const [notes, setNotes]           = useState(appt?.notes || '');
  const [recipientId, setRecipientId] = useState(appt?.recipientId || 'myself');
  const [transport, setTransport]   = useState(appt?.transport || EMPTY_TRANSPORT);
  const [status, setStatus]         = useState(appt?.status || null);

  const r   = recipients?.find(rec => rec.id === (isNew ? recipientId : appt.recipientId));
  const col = r ? (r.id === 1 ? C.rose : C.primary) : C.muted;

  function rColor(id) { return id === 1 ? C.rose : C.primary; }
  function initials(name) { return name.split(' ').map(n => n[0]).join('').slice(0, 2); }

  function buildShareText() {
    return [
      appt.title,
      `${fmtDate(appt.date)} · ${appt.time}`,
      appt.location ? `${appt.location}` : null,
      r             ? `For: ${r.name}` : null,
      appt.notes    ? `\n${appt.notes}` : null,
      '\nSent via Aiden',
    ].filter(Boolean).join('\n');
  }

  // appointment_shared properties: no title, location text or notes
  function shareProps(method) {
    return {
      share_method: method, // 'email' | 'sms' | 'copy'
      appointment_id: appt.id,
      appointment_type: appt.type || null,
      has_location: !!appt.location,
      has_notes: !!appt.notes,
      has_recipient: !!r,
    };
  }

  function handleCopy() {
    navigator.clipboard?.writeText(buildShareText()).then(() => {
      pendo.track('appointment_shared', shareProps('copy'));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  async function handleSendEmail() {
    if (!shareEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(shareEmail)) {
      setEmailError('Enter a valid email address');
      return;
    }
    setEmailSending(true);
    setEmailError('');
    try {
      const fn = httpsCallable(getFunctions(), 'sendEventEmail');
      await fn({ to: shareEmail, notificationType: 'appointment_shared' });
      pendo.track('appointment_shared', shareProps('email'));
      setEmailSent(true);
      setShareEmail('');
      setTimeout(() => setEmailSent(false), 3000);
    } catch (e) {
      setEmailError('Failed to send. Try again.');
    } finally {
      setEmailSending(false);
    }
  }

  function handleSave() {
    if (!checkDate()) return;
    const data = {
      title:       title.trim() || appt?.title || 'Event',
      date,
      time:        from24h(time24),
      type:        type || null,
      location:    location.trim() || null,
      notes:       notes.trim() || null,
      recipientId: recipientId === 'myself' ? null : recipientId,
      transport,
      status:      status || null,
    };
    if (isNew) {
      onAdd(data);
    } else {
      // Field names only, never values ('' and null both mean "not set")
      const before = { ...appt, transport: appt.transport || EMPTY_TRANSPORT };
      const fieldsChanged = Object.keys(data).filter(k => JSON.stringify(data[k] || null) !== JSON.stringify(before[k] || null));
      pendo.track('appointment_updated', {
        appointment_id: appt.id,
        fields_changed: fieldsChanged,
        was_rescheduled: fieldsChanged.includes('date') || fieldsChanged.includes('time'),
        appointment_type: data.type,
        location_mode: locMode === 'video' ? 'video' : 'in_person',
        recipient_changed: fieldsChanged.includes('recipientId'),
      });
      onUpdate(appt.id, data);
    }
    onClose();
  }

  function handleStatusChange(newStatus) {
    const next = status === newStatus ? null : newStatus;
    setStatus(next);
    if (!isNew && appt?.id) onUpdate(appt.id, { status: next });
  }

  function handleRemoveTransport() {
    onUpdate(appt.id, { transport: EMPTY_TRANSPORT });
    setTransport(EMPTY_TRANSPORT);
  }

  function handleDelete() {
    onDelete(appt.id);
    onClose();
  }

  return (
    <Dialog.Root open={true} onOpenChange={(open) => { if (!open) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Backdrop style={{ position: 'fixed', inset: 0, background: 'rgba(38,32,26,0.5)', zIndex: 500 }} />
        <Dialog.Popup style={{ position: 'fixed', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, zIndex: 501 }}>
      <div style={{ background: '#fff', borderRadius: 22, width: '100%', maxWidth: 520, maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 8px 40px rgba(0,0,0,0.18)' }}>

        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '20px 24px', position: 'sticky', top: 0, background: '#fff', zIndex: 10 }}>
          <h2 style={{ fontSize: 18, fontWeight: 700, fontFamily: serif, color: C.text, margin: 0 }}>
            {isNew ? 'New Event' : mode === 'edit' ? 'Edit Event' : appt?.title || 'Event'}
          </h2>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 4 }}>
            <X size={20} color={C.muted} />
          </button>
        </div>

        {mode === 'prep' ? (
          <PrepSheet
            appt={appt}
            recipient={r}
            changes={changes}
            doctors={doctors}
            onBack={() => setMode('view')}
          />
        ) : mode === 'view' ? (
          <>
            <div style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 14 }}>
              {/* Title + recipient */}
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                <div style={{ flex: 1 }}>
                  <p style={{ fontSize: 22, fontWeight: 700, fontFamily: serif, color: C.text, marginBottom: 6 }}>{appt.title}</p>
                  {r && <span style={{ background: col+'18', color: col, borderRadius: 10, padding: '3px 10px', fontSize: 12, fontWeight: 700 }}>{r.nickname || r.name.split(' ')[0]}</span>}
                </div>
              </div>

              {/* Status chips */}
              <div style={{ display: 'flex', gap: 7 }}>
                {STATUS_OPTIONS.map(s => {
                  const active = status === s.id;
                  return (
                    <button key={s.id} onClick={() => handleStatusChange(s.id)}
                      style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '6px 12px', borderRadius: 20, border: `1.5px solid ${active ? s.border : C.border}`, background: active ? s.bg : 'transparent', cursor: 'pointer', fontFamily: sans, fontSize: 12, fontWeight: active ? 700 : 500, color: active ? s.text : C.mutedLight, transition: 'all 0.15s' }}>
                      <s.Icon size={11} />
                      {s.label}
                    </button>
                  );
                })}
              </div>

              {/* Details */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, background: C.bgWarm, borderRadius: 14, padding: '14px 16px' }}>
                <Detail icon={<Clock size={14} color={C.muted}/>} text={`${fmtDate(appt.date)} · ${appt.time}`} />
                {appt.location && <Detail icon={<MapPin size={14} color={C.muted}/>} text={appt.location} />}
                {appt.type    && <Detail icon={<Tag size={14} color={C.muted}/>} text={appt.type} />}
              </div>
              {appt.doctor && <p style={{ fontSize: 13, color: col, fontWeight: 600, fontFamily: sans }}>{appt.doctor}</p>}
              {appt.notes  && <p style={{ fontSize: 13, color: C.muted, lineHeight: 1.6, fontFamily: sans }}>{appt.notes}</p>}

              {/* Transport summary */}
              <div style={{ background: C.bgWarm, borderRadius: 12, padding: '12px 14px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                    <Car size={13} color={C.muted} />
                    <span style={{ fontSize: 13, fontWeight: 700, color: C.text, fontFamily: sans }}>Transportation</span>
                  </div>
                  {appt.transport?.needed ? (
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button onClick={() => setMode('edit')} style={{ fontSize: 12, fontWeight: 700, color: C.primary, background: 'none', border: 'none', cursor: 'pointer', fontFamily: sans, padding: 0 }}>Edit</button>
                      <button onClick={handleRemoveTransport} style={{ fontSize: 12, fontWeight: 700, color: C.coral, background: 'none', border: 'none', cursor: 'pointer', fontFamily: sans, padding: 0 }}>Remove</button>
                    </div>
                  ) : (
                    <button onClick={() => { setTransport({ needed: true, mobilityNeeds: detectMobility(r?.conditions), notes: '' }); setMode('edit'); }} style={{ fontSize: 12, fontWeight: 700, color: C.primary, background: 'none', border: 'none', cursor: 'pointer', fontFamily: sans, padding: 0 }}>+ Add</button>
                  )}
                </div>
                {appt.transport?.needed ? (
                  <div style={{ marginTop: 6 }}>
                    <p style={{ fontSize: 12, color: C.muted, fontFamily: sans }}>
                      {MOBILITY_OPTIONS.find(m => m.value === appt.transport.mobilityNeeds)?.label || 'Arranged'}
                    </p>
                    {appt.transport.notes && <p style={{ fontSize: 12, color: C.mutedLight, fontFamily: sans, marginTop: 2 }}>{appt.transport.notes}</p>}
                    {appt.transport.customProvider?.name && (
                      <p style={{ fontSize: 12, fontWeight: 700, color: C.text, fontFamily: sans, marginTop: 4 }}>
                        Provider: {appt.transport.customProvider.name}
                        {appt.transport.customProvider.contact && <span style={{ fontWeight: 400, color: C.muted }}> · {appt.transport.customProvider.contact}</span>}
                      </p>
                    )}
                  </div>
                ) : (
                  <p style={{ fontSize: 12, color: C.mutedLight, fontFamily: sans, marginTop: 4 }}>Not arranged</p>
                )}
              </div>
            </div>

            {/* Actions */}
            <div style={{ display: 'flex', gap: 10, padding: '16px 24px', position: 'sticky', bottom: 0, background: '#fff', borderTop: `1px solid ${C.border}`, zIndex: 10 }}>
              <button onClick={() => setMode('edit')} style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, background: C.roseLight, color: C.roseDark, border: 'none', borderRadius: 12, padding: '12px 0', fontSize: 14, fontWeight: 700, fontFamily: sans, cursor: 'pointer' }}>
                <Pencil size={14} /> Edit
              </button>
              {r && (
                <button onClick={() => { setMode('prep'); setShowShare(false); setConfirmDelete(false); }} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, background: C.bgWarm, color: C.muted, border: 'none', borderRadius: 12, padding: '12px 16px', fontSize: 14, fontWeight: 600, fontFamily: sans, cursor: 'pointer' }}>
                  <ClipboardList size={14} /> Prep sheet
                </button>
              )}
              <button onClick={() => { setShowShare(s => !s); setConfirmDelete(false); }} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, background: showShare ? '#dde8f5' : C.bgWarm, color: showShare ? C.primaryDark : C.muted, border: 'none', borderRadius: 12, padding: '12px 16px', fontSize: 14, fontWeight: 600, fontFamily: sans, cursor: 'pointer' }}>
                <Share2 size={14} /> Share
              </button>
              {confirmDelete ? (
                <>
                  <button onClick={handleDelete} style={{ flex: 1, background: C.rose, color: '#fff', border: 'none', borderRadius: 12, padding: '12px 0', fontSize: 14, fontWeight: 700, fontFamily: sans, cursor: 'pointer' }}>
                    Confirm delete
                  </button>
                  <button onClick={() => setConfirmDelete(false)} style={{ flex: 1, background: C.bgWarm, color: C.muted, border: 'none', borderRadius: 12, padding: '12px 0', fontSize: 14, fontWeight: 600, fontFamily: sans, cursor: 'pointer' }}>
                    Cancel
                  </button>
                </>
              ) : (
                <button onClick={() => { setConfirmDelete(true); setShowShare(false); }} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, background: C.bgWarm, color: C.muted, border: 'none', borderRadius: 12, padding: '12px 16px', fontSize: 14, fontWeight: 600, fontFamily: sans, cursor: 'pointer' }}>
                  <Trash2 size={14} /> Delete
                </button>
              )}
            </div>

            {/* Share panel */}
            {showShare && (
              <div style={{ padding: '16px 24px 20px', background: '#f7f5f2' }}>
                <p style={{ fontSize: 11, fontWeight: 700, color: C.mutedLight, letterSpacing: 0.8, textTransform: 'uppercase', fontFamily: sans, marginBottom: 12 }}>Share event details</p>
                <div style={{ background: '#fff', borderRadius: 12, padding: '12px 14px', marginBottom: 12, fontFamily: sans, fontSize: 13, color: C.text, lineHeight: 1.75, whiteSpace: 'pre-wrap' }}>
                  {buildShareText()}
                </div>
                {/* Email input row */}
                <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                  <input
                    type="email"
                    placeholder="Recipient email address"
                    value={shareEmail}
                    onChange={e => { setShareEmail(e.target.value); setEmailError(''); setEmailSent(false); }}
                    onKeyDown={e => e.key === 'Enter' && handleSendEmail()}
                    style={{ flex: 1, background: '#fff', border: `1px solid ${emailError ? ERROR_RED : C.border}`, borderRadius: 10, padding: '10px 14px', fontSize: 13, fontFamily: sans, color: C.text, outline: 'none', boxSizing: 'border-box' }}
                  />
                  <button onClick={handleSendEmail} disabled={emailSending || emailSent}
                    style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '10px 16px', background: emailSent ? '#eef6f1' : '#eef3fb', borderRadius: 10, border: 'none', cursor: emailSending || emailSent ? 'default' : 'pointer', fontFamily: sans, fontSize: 13, fontWeight: 700, color: emailSent ? '#3a6e58' : C.primaryDark, whiteSpace: 'nowrap' }}>
                    {emailSent ? <><Check size={14} /> Sent!</> : emailSending ? 'Sending…' : <><Send size={14} /> Send</>}
                  </button>
                </div>
                <FieldError msg={emailError} style={{ marginTop: -2, marginBottom: 8 }} />
                {/* Copy + Text row */}
                <div style={{ display: 'flex', gap: 8 }}>
                  <button onClick={handleCopy}
                    style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7, padding: '10px 0', background: copied ? '#eef6f1' : '#fff', border: `1px solid ${C.border}`, borderRadius: 10, cursor: 'pointer', fontFamily: sans, fontSize: 13, fontWeight: 700, color: copied ? '#3a6e58' : C.muted }}>
                    {copied ? <Check size={14} /> : <Copy size={14} />}
                    {copied ? 'Copied!' : 'Copy text'}
                  </button>
                  {isMobile && (
                    <a href={`sms:?&body=${encodeURIComponent(buildShareText())}`}
                      onClick={() => pendo.track('appointment_shared', shareProps('sms'))}
                      style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7, padding: '10px 0', background: '#eef6f1', borderRadius: 10, textDecoration: 'none', color: '#3a6e58', fontFamily: sans, fontSize: 13, fontWeight: 700 }}>
                      <MessageSquare size={14} /> Text
                    </a>
                  )}
                </div>
              </div>
            )}
          </>
        ) : (
          <>
            <div style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 18 }}>

              {/* For */}
              {recipients?.length > 0 && (
                <div>
                  <p style={labelStyle}>For</p>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {recipients.map(rec => {
                      const active = recipientId === rec.id;
                      const col = rColor(rec.id);
                      return (
                        <button key={rec.id} onClick={() => setRecipientId(rec.id)} style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '7px 14px', borderRadius: 20, border: `1.5px solid ${active ? col : C.border}`, background: active ? col + '14' : 'white', color: active ? col : C.muted, fontFamily: sans, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
                          <div style={{ width: 20, height: 20, borderRadius: '50%', background: col + '33', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 9, fontWeight: 700, color: col }}>{initials(rec.name)}</div>
                          {rec.nickname || rec.name.split(' ')[0]}
                        </button>
                      );
                    })}
                    <button onClick={() => setRecipientId('myself')} style={{ padding: '7px 14px', borderRadius: 20, border: `1.5px solid ${recipientId === 'myself' ? C.rose : C.border}`, background: recipientId === 'myself' ? C.roseLight : 'white', color: recipientId === 'myself' ? C.roseDark : C.muted, fontFamily: sans, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
                      Myself
                    </button>
                  </div>
                </div>
              )}

              {/* Title */}
              <div>
                <p style={labelStyle}>Event Name</p>
                <input value={title} onChange={e => setTitle(e.target.value)} style={inputStyle} />
              </div>

              {/* Status */}
              <div>
                <p style={labelStyle}>Status</p>
                <div style={{ display: 'flex', gap: 7 }}>
                  {STATUS_OPTIONS.map(s => {
                    const active = status === s.id;
                    return (
                      <button key={s.id} onClick={() => setStatus(status === s.id ? null : s.id)}
                        style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5, padding: '9px 0', borderRadius: 12, border: `1.5px solid ${active ? s.border : C.border}`, background: active ? s.bg : '#f7f5f2', cursor: 'pointer', fontFamily: sans, fontSize: 12, fontWeight: active ? 700 : 500, color: active ? s.text : C.mutedLight }}>
                        <s.Icon size={12} />
                        {s.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Type */}
              <div>
                <p style={labelStyle}>Type</p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {EVENT_TYPES.map(t => (
                    <button key={t} onClick={() => setType(type === t ? '' : t)} style={{ padding: '6px 12px', borderRadius: 20, border: `1.5px solid ${type === t ? C.rose : C.border}`, background: type === t ? C.roseLight : 'white', color: type === t ? C.roseDark : C.muted, fontFamily: sans, fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              {/* Date & Time */}
              <div>
                <p style={labelStyle}>Date & Time</p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <input type="date" value={date} onChange={e => setDate(e.target.value)} style={{ ...inputStyle, fontSize: 13, ...errBorder(dateErrors.date) }} />
                  <FieldError msg={dateErrors.date} />
                  <div style={{ display: 'flex', gap: 6 }}>
                    <select value={t24ToH(time24)} onChange={e => setTime24(hmpTo24(e.target.value, t24ToM(time24), t24ToP(time24)))} style={{ flex: 1, background: '#f7f5f2', border: `1px solid ${C.border}`, borderRadius: 10, padding: '10px 6px', fontSize: 13, fontFamily: sans, color: C.text, outline: 'none' }}>
                      {['1','2','3','4','5','6','7','8','9','10','11','12'].map(h => <option key={h} value={h}>{h}</option>)}
                    </select>
                    <select value={t24ToM(time24)} onChange={e => setTime24(hmpTo24(t24ToH(time24), e.target.value, t24ToP(time24)))} style={{ flex: 1, background: '#f7f5f2', border: `1px solid ${C.border}`, borderRadius: 10, padding: '10px 6px', fontSize: 13, fontFamily: sans, color: C.text, outline: 'none' }}>
                      {['00','05','10','15','20','25','30','35','40','45','50','55'].map(m => <option key={m} value={m}>{m}</option>)}
                    </select>
                    <select value={t24ToP(time24)} onChange={e => setTime24(hmpTo24(t24ToH(time24), t24ToM(time24), e.target.value))} style={{ flex: '0 0 72px', background: '#f7f5f2', border: `1px solid ${C.border}`, borderRadius: 10, padding: '10px 4px', fontSize: 13, fontFamily: sans, color: C.text, outline: 'none' }}>
                      <option value="AM">AM</option>
                      <option value="PM">PM</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Location */}
              <div>
                <p style={labelStyle}>Location</p>
                <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                  {[{ id: 'inperson', label: 'In person' }, { id: 'video', label: 'Video' }].map(m => (
                    <button key={m.id} onClick={() => { setLocMode(m.id); setLocation(''); }} style={{ flex: 1, padding: '8px 0', borderRadius: 10, border: `2px solid ${locMode === m.id ? C.rose : C.border}`, background: locMode === m.id ? C.roseLight : 'white', color: locMode === m.id ? C.roseDark : C.muted, fontFamily: sans, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
                      {m.label}
                    </button>
                  ))}
                </div>
                {locMode === 'inperson' ? (
                  <PlacesInput
                    value={location}
                    onChange={setLocation}
                    saved={careTeamPlaces(doctors, recipientId)}
                    placeholder="Search or type an address"
                    style={inputStyle}
                  />
                ) : (
                  <input value={location} onChange={e => setLocation(e.target.value)} placeholder="https://…" style={inputStyle} />
                )}
              </div>

              {/* Transport */}
              <TransportSection
                transport={transport}
                onChange={setTransport}
                conditions={r?.conditions}
                apptDetails={{ title, date, time: from24h(time24), location, doctor: appt.doctor, recipientName: r?.name }}
              />

              {/* Notes */}
              <div>
                <p style={labelStyle}>Notes <span style={{ fontWeight: 400, textTransform: 'none' }}>(optional)</span></p>
                <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={3} style={{ ...inputStyle, resize: 'none', lineHeight: 1.6 }} />
              </div>
            </div>

            <div style={{ display: 'flex', gap: 10, padding: '16px 24px', position: 'sticky', bottom: 0, background: '#fff', borderTop: `1px solid ${C.border}`, zIndex: 10 }}>
              <button onClick={() => isNew ? onClose() : setMode('view')} style={{ flex: 1, background: C.bgWarm, color: C.muted, border: 'none', borderRadius: 12, padding: '13px 0', fontSize: 14, fontWeight: 600, fontFamily: sans, cursor: 'pointer' }}>
                Cancel
              </button>
              <button onClick={handleSave} style={{ flex: 2, background: `linear-gradient(135deg, ${C.rose}, ${C.roseDark})`, color: '#fff', border: 'none', borderRadius: 12, padding: '13px 0', fontSize: 14, fontWeight: 700, fontFamily: sans, cursor: 'pointer' }}>
                {isNew ? 'Add event' : 'Save changes'}
              </button>
            </div>
          </>
        )}
      </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Detail({ icon, text }) {
  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
      <span style={{ marginTop: 1, flexShrink: 0 }}>{icon}</span>
      <span style={{ fontSize: 13, color: C.text, fontFamily: sans, lineHeight: 1.5 }}>{text}</span>
    </div>
  );
}
