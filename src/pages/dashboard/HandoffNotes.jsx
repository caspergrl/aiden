import { useState, useMemo } from 'react';
import { Plus, X, ArrowRightLeft, Printer, Copy, Check, Mail, ChevronLeft, Send, Trash2, Sparkles, CheckCircle2, Clock } from 'lucide-react';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { C, serif, sans } from '../../theme';
import EmptyState from '../../components/EmptyState';
import { useAuth } from '../../App';

// ── Helpers ───────────────────────────────────────────────────────────────────
function todayISO() { return new Date().toISOString().slice(0, 10); }

function fmtDate(ds) {
  if (!ds) return '';
  return new Date(ds + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

function fmtDateTime(ds, time) {
  const d = fmtDate(ds);
  return time ? `${d} · ${time}` : d;
}

function fmtNow() {
  return new Date().toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

const MOOD_OPTIONS     = ['Great', 'Good', 'Okay', 'Tired', 'Anxious', 'Confused', 'In pain', 'Agitated'];
const PAIN_OPTIONS     = ['None', '1–2 (mild)', '3–4 (moderate)', '5–6 (noticeable)', '7–8 (significant)', '9–10 (severe)'];
const APPETITE_OPTIONS = ['Ate well', 'Ate some', 'Barely ate', 'Refused food'];
const SHIFT_OPTIONS    = ['Morning', 'Afternoon', 'Evening', 'Overnight'];

// ── Email send modal ──────────────────────────────────────────────────────────
function SendEmailModal({ noteText, recipientName, onClose }) {
  const [to,      setTo]      = useState('');
  const [sending, setSending] = useState(false);
  const [sent,    setSent]    = useState(false);
  const [err,     setErr]     = useState('');

  async function handleSend() {
    if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) { setErr('Please enter a valid email.'); return; }
    setSending(true); setErr('');
    try {
      const fn = httpsCallable(getFunctions(), 'sendEventEmail');
      await fn({ to, notificationType: 'handoff_note' });
      setSent(true);
    } catch (e) { setErr(e.message || 'Could not send. Please try again.'); }
    setSending(false);
  }

  const INP = { width: '100%', border: `1px solid ${C.border}`, borderRadius: 8, padding: '8px 11px', fontSize: 13, fontFamily: sans, color: C.text, background: '#fff', outline: 'none', boxSizing: 'border-box' };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)', zIndex: 1100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}
      onClick={e => e.target === e.currentTarget && onClose()}>
      <div style={{ background: '#fff', borderRadius: 20, width: '100%', maxWidth: 400, padding: 28, boxShadow: '0 20px 60px rgba(0,0,0,0.18)' }}>
        {sent ? (
          <div style={{ textAlign: 'center', padding: '12px 0' }}>
            <div style={{ width: 52, height: 52, background: '#ecfdf5', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
              <Check size={24} color={C.sage} />
            </div>
            <p style={{ fontSize: 16, fontWeight: 700, color: C.text, fontFamily: sans, marginBottom: 20 }}>Sent to {to}</p>
            <button onClick={onClose} style={{ background: C.roseDark, border: 'none', borderRadius: 10, padding: '10px 24px', fontSize: 14, fontWeight: 700, color: '#fff', cursor: 'pointer', fontFamily: sans }}>Done</button>
          </div>
        ) : (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
              <h3 style={{ fontFamily: serif, fontSize: 18, color: C.text }}>Email handoff notes</h3>
              <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 4 }}><X size={16} color={C.muted} /></button>
            </div>
            <p style={{ fontSize: 11, fontWeight: 700, color: C.mutedLight, letterSpacing: 0.6, textTransform: 'uppercase', fontFamily: sans, marginBottom: 5 }}>Send to</p>
            <input value={to} onChange={e => setTo(e.target.value)} type="email" placeholder="incoming.caregiver@example.com" style={INP} onKeyDown={e => e.key === 'Enter' && handleSend()} />
            {err && <p style={{ fontSize: 12, color: '#b91c1c', fontFamily: sans, marginTop: 6 }}>{err}</p>}
            <div style={{ display: 'flex', gap: 10, marginTop: 20, justifyContent: 'flex-end' }}>
              <button onClick={onClose} style={{ background: 'none', border: `1px solid ${C.border}`, borderRadius: 10, padding: '9px 18px', fontSize: 13, fontWeight: 600, color: C.muted, cursor: 'pointer', fontFamily: sans }}>Cancel</button>
              <button onClick={handleSend} disabled={sending}
                style={{ display: 'flex', alignItems: 'center', gap: 6, background: C.roseDark, border: 'none', borderRadius: 10, padding: '9px 20px', fontSize: 13, fontWeight: 700, color: '#fff', cursor: sending ? 'default' : 'pointer', fontFamily: sans, opacity: sending ? 0.7 : 1 }}>
                <Send size={13} /> {sending ? 'Sending…' : 'Send'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ── Handoff form ──────────────────────────────────────────────────────────────
const BLANK_FORM = {
  recipientId: '', handoffDate: '', handoffTime: '', shiftType: '',
  incomingCaregiver: '',
  mood: '', pain: '', appetite: '', lastMealTime: '',
  medNotes: '', lastMedTime: '', nextMedTime: '',
  incidents: '', behaviorNotes: '',
  tasksRaw: '',
  notes: '',
};

function HandoffForm({ recipients, appointments, onSave, onClose }) {
  const { profile, user } = useAuth();
  const [form, setForm] = useState({
    ...BLANK_FORM,
    recipientId: recipients[0]?.id || '',
    handoffDate: todayISO(),
    handoffTime: new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }),
  });

  function set(f, v) { setForm(prev => ({ ...prev, [f]: v })); }

  const recipient = recipients.find(r => r.id === form.recipientId);

  // Next 48h appointments for this recipient
  const today = todayISO();
  const in48h = new Date(); in48h.setHours(in48h.getHours() + 48);
  const upcomingAppts = appointments.filter(a => {
    if (a.recipientId !== form.recipientId) return false;
    if (!a.date || a.date < today) return false;
    const apptD = new Date(a.date + 'T' + (a.time ? convertTo24(a.time) : '00:00'));
    return apptD <= in48h;
  }).sort((a, b) => a.date.localeCompare(b.date));

  // Meds from recipient profile
  const meds = (recipient?.medications || []).map(m =>
    typeof m === 'string' ? { name: m, dosage: '', frequency: '' } : m
  );

  function handleSave() {
    if (!form.recipientId) return;
    onSave({
      ...form,
      outgoingCaregiver: profile?.name || user?.email || '',
      submittedBy: user?.uid || null,
      submittedByName: profile?.name || user?.email || '',
      status: 'submitted',
      createdAt: new Date().toISOString(),
      upcomingAppts,
      meds,
    });
    onClose();
  }

  const LBL = { fontSize: 11, fontWeight: 700, color: C.mutedLight, letterSpacing: 0.6, textTransform: 'uppercase', fontFamily: sans, marginBottom: 5 };
  const INP = { width: '100%', border: `1px solid ${C.border}`, borderRadius: 8, padding: '8px 11px', fontSize: 13, fontFamily: sans, color: C.text, background: '#fff', outline: 'none', boxSizing: 'border-box' };
  const ROW2 = { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 };
  const SEC = { fontSize: 13, fontWeight: 700, color: C.text, fontFamily: sans, marginBottom: 14, paddingBottom: 8, borderBottom: `1px solid ${C.border}` };
  const PILL_ROW = { display: 'flex', flexWrap: 'wrap', gap: 8 };

  function Pill({ label, active, onClick }) {
    return (
      <button onClick={onClick} type="button"
        style={{ background: active ? C.roseDark : '#fff', border: `1px solid ${active ? C.roseDark : C.border}`, borderRadius: 20, padding: '5px 13px', fontSize: 12, fontWeight: 600, color: active ? '#fff' : C.muted, cursor: 'pointer', fontFamily: sans }}>
        {label}
      </button>
    );
  }

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}
      onClick={e => e.target === e.currentTarget && onClose()}>
      <div style={{ background: '#fff', borderRadius: 20, width: '100%', maxWidth: 600, maxHeight: '92vh', display: 'flex', flexDirection: 'column', overflow: 'hidden', boxShadow: '0 20px 60px rgba(0,0,0,0.18)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '18px 24px', borderBottom: `1px solid ${C.border}` }}>
          <h2 style={{ fontFamily: serif, fontSize: 20, color: C.text }}>New handoff note</h2>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 4 }}><X size={18} color={C.muted} /></button>
        </div>

        <div style={{ overflowY: 'auto', padding: 24, display: 'flex', flexDirection: 'column', gap: 20 }}>

          {/* ── Who & when ── */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <p style={SEC}>Who & when</p>
            <div>
              <p style={LBL}>Care recipient</p>
              <select value={form.recipientId} onChange={e => set('recipientId', e.target.value)} style={INP}>
                {recipients.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            </div>
            <div style={ROW2}>
              <div>
                <p style={LBL}>Date</p>
                <input type="date" value={form.handoffDate} onChange={e => set('handoffDate', e.target.value)} style={INP} />
              </div>
              <div>
                <p style={LBL}>Time</p>
                <input value={form.handoffTime} onChange={e => set('handoffTime', e.target.value)} placeholder="e.g. 3:00 PM" style={INP} />
              </div>
            </div>
            <div>
              <p style={LBL}>Shift</p>
              <div style={PILL_ROW}>
                {SHIFT_OPTIONS.map(o => <Pill key={o} label={o} active={form.shiftType === o} onClick={() => set('shiftType', form.shiftType === o ? '' : o)} />)}
              </div>
            </div>
            <div style={ROW2}>
              <div>
                <p style={LBL}>Outgoing caregiver</p>
                <p style={{ fontSize: 13, color: C.text, fontFamily: sans, padding: '8px 11px', background: '#faf8f6', borderRadius: 8, border: `1px solid ${C.border}` }}>{profile?.name || user?.email || '—'}</p>
              </div>
              <div>
                <p style={LBL}>Incoming caregiver</p>
                <input value={form.incomingCaregiver} onChange={e => set('incomingCaregiver', e.target.value)} placeholder="Their name" style={INP} />
              </div>
            </div>
          </div>

          {/* ── Current status ── */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <p style={SEC}>Current status</p>
            <div>
              <p style={LBL}>Mood / energy</p>
              <div style={PILL_ROW}>
                {MOOD_OPTIONS.map(o => <Pill key={o} label={o} active={form.mood === o} onClick={() => set('mood', form.mood === o ? '' : o)} />)}
              </div>
            </div>
            <div>
              <p style={LBL}>Pain level</p>
              <div style={PILL_ROW}>
                {PAIN_OPTIONS.map(o => <Pill key={o} label={o} active={form.pain === o} onClick={() => set('pain', form.pain === o ? '' : o)} />)}
              </div>
            </div>
            <div>
              <p style={LBL}>Appetite / last meal</p>
              <div style={{ ...PILL_ROW, marginBottom: 8 }}>
                {APPETITE_OPTIONS.map(o => <Pill key={o} label={o} active={form.appetite === o} onClick={() => set('appetite', form.appetite === o ? '' : o)} />)}
              </div>
              <input value={form.lastMealTime} onChange={e => set('lastMealTime', e.target.value)} placeholder="Last meal time (e.g. 12:30 PM)" style={INP} />
            </div>
            <div>
              <p style={LBL}>Behavior / cognitive notes</p>
              <textarea value={form.behaviorNotes} onChange={e => set('behaviorNotes', e.target.value)} rows={2}
                placeholder="Confusion, agitation, repetitive questions, falls, any changes from baseline…"
                style={{ ...INP, resize: 'vertical', lineHeight: 1.5 }} />
            </div>
            <div>
              <p style={LBL}>Incidents or concerns</p>
              <textarea value={form.incidents} onChange={e => set('incidents', e.target.value)} rows={2}
                placeholder="Falls, skin issues, complaints, urgent items for incoming caregiver to watch…"
                style={{ ...INP, resize: 'vertical', lineHeight: 1.5 }} />
            </div>
          </div>

          {/* ── Medications ── */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <p style={SEC}>Medications</p>
            {meds.length > 0 && (
              <div style={{ background: '#faf8f6', borderRadius: 12, padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 4 }}>
                {meds.map((m, i) => (
                  <p key={i} style={{ fontSize: 13, color: C.text, fontFamily: sans }}>
                    <strong>{m.name}</strong>
                    {m.dosage ? ` · ${m.dosage}` : ''}
                    {m.frequency ? ` · ${m.frequency}` : ''}
                  </p>
                ))}
              </div>
            )}
            <div style={ROW2}>
              <div>
                <p style={LBL}>Last given at</p>
                <input value={form.lastMedTime} onChange={e => set('lastMedTime', e.target.value)} placeholder="e.g. 2:00 PM" style={INP} />
              </div>
              <div>
                <p style={LBL}>Next due at</p>
                <input value={form.nextMedTime} onChange={e => set('nextMedTime', e.target.value)} placeholder="e.g. 8:00 PM" style={INP} />
              </div>
            </div>
            <div>
              <p style={LBL}>Medication notes</p>
              <textarea value={form.medNotes} onChange={e => set('medNotes', e.target.value)} rows={2}
                placeholder="Any doses skipped, PRN medications given, refills needed…"
                style={{ ...INP, resize: 'vertical', lineHeight: 1.5 }} />
            </div>
          </div>

          {/* ── Upcoming appointments ── */}
          {upcomingAppts.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <p style={SEC}>Upcoming appointments (next 48h)</p>
              {upcomingAppts.map((a, i) => (
                <div key={i} style={{ background: C.blueLight, borderRadius: 10, padding: '10px 14px' }}>
                  <p style={{ fontSize: 13, fontWeight: 700, color: C.text, fontFamily: sans }}>{a.title}</p>
                  <p style={{ fontSize: 12, color: C.muted, fontFamily: sans, marginTop: 2 }}>
                    {fmtDateTime(a.date, a.time)}{a.location ? ` · ${a.location}` : ''}
                  </p>
                </div>
              ))}
            </div>
          )}

          {/* ── Tasks for incoming caregiver ── */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <p style={SEC}>Tasks for incoming caregiver</p>
            <textarea value={form.tasksRaw} onChange={e => set('tasksRaw', e.target.value)} rows={4}
              placeholder={'One task per line:\nGive evening medications at 8 PM\nHelp with shower\nCall Dr. Chen if pain worsens'}
              style={{ ...INP, resize: 'vertical', lineHeight: 1.7 }} />
          </div>

          {/* ── Additional notes ── */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <p style={SEC}>Additional notes</p>
            <textarea value={form.notes} onChange={e => set('notes', e.target.value)} rows={3}
              placeholder="Anything else the incoming caregiver should know…"
              style={{ ...INP, resize: 'vertical', lineHeight: 1.5 }} />
          </div>
        </div>

        <div style={{ padding: '16px 24px', borderTop: `1px solid ${C.border}`, display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <button onClick={onClose} style={{ background: 'none', border: `1px solid ${C.border}`, borderRadius: 10, padding: '9px 20px', fontSize: 14, fontWeight: 600, color: C.muted, cursor: 'pointer', fontFamily: sans }}>Cancel</button>
          <button onClick={handleSave}
            style={{ background: C.roseDark, border: 'none', borderRadius: 10, padding: '9px 22px', fontSize: 14, fontWeight: 700, color: '#fff', cursor: 'pointer', fontFamily: sans }}>
            Save &amp; view
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Note detail / print view ──────────────────────────────────────────────────
function NoteDetail({ note, recipients, onBack, onDelete, onAcknowledge, canEdit = true }) {
  const { user, profile } = useAuth();
  const [copied,      setCopied]      = useState(false);
  const [showEmail,   setShowEmail]   = useState(false);
  const [confirmDel,  setConfirmDel]  = useState(false);
  const [acking,      setAcking]      = useState(false);

  const recip = recipients.find(r => r.id === note.recipientId);
  const name  = recip?.name || 'Care recipient';

  const isAcknowledged  = note.status === 'acknowledged';
  const isMyNote        = note.submittedBy && note.submittedBy === user?.uid;
  const canAcknowledge  = canEdit && !isAcknowledged && !isMyNote && onAcknowledge;

  async function handleAcknowledge() {
    setAcking(true);
    await onAcknowledge(note.id, {
      status: 'acknowledged',
      acknowledgedBy: user?.uid,
      acknowledgedByName: profile?.name || user?.email || '',
      acknowledgedAt: new Date().toISOString(),
    });
    setAcking(false);
  }
  const tasks = (note.tasksRaw || '').split('\n').map(t => t.trim()).filter(Boolean);

  // Build plain-text version for copy/email
  const lines = [
    `HANDOFF NOTES — ${name.toUpperCase()}`,
    `${note.handoffDate ? fmtDate(note.handoffDate) : ''}${note.handoffTime ? ' · ' + note.handoffTime : ''}`,
    note.outgoingCaregiver && note.incomingCaregiver ? `From: ${note.outgoingCaregiver}  →  To: ${note.incomingCaregiver}` : '',
    '',
    'CURRENT STATUS',
    note.mood      ? `Mood / energy: ${note.mood}` : '',
    note.pain      ? `Pain level: ${note.pain}` : '',
    note.appetite  ? `Appetite: ${note.appetite}${note.lastMealTime ? ' · Last meal: ' + note.lastMealTime : ''}` : '',
    note.behaviorNotes ? `\nBehavior notes:\n${note.behaviorNotes}` : '',
    note.incidents     ? `\nIncidents / concerns:\n${note.incidents}` : '',
    '',
    'MEDICATIONS',
    ...(note.meds || []).map(m => `  ${m.name}${m.dosage ? ' ' + m.dosage : ''}${m.frequency ? ', ' + m.frequency : ''}`),
    note.lastMedTime ? `Last given: ${note.lastMedTime}` : '',
    note.nextMedTime ? `Next due:   ${note.nextMedTime}` : '',
    note.medNotes    ? `Notes: ${note.medNotes}` : '',
    '',
    ...(note.upcomingAppts?.length ? [
      'UPCOMING APPOINTMENTS (NEXT 48H)',
      ...note.upcomingAppts.map(a => `  ${fmtDateTime(a.date, a.time)}: ${a.title}${a.location ? ' at ' + a.location : ''}`),
      '',
    ] : []),
    ...(tasks.length ? [
      'TASKS FOR INCOMING CAREGIVER',
      ...tasks.map(t => `  ☐ ${t}`),
      '',
    ] : []),
    ...(note.notes ? [`NOTES\n${note.notes}`, ''] : []),
    `Generated by Aiden · ${fmtNow()}`,
  ].filter(l => l !== false && l !== undefined);

  const plainText = lines.join('\n').replace(/\n{3,}/g, '\n\n');

  function handleCopy() {
    navigator.clipboard.writeText(plainText).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); });
  }

  const SH = { fontSize: 11, fontWeight: 700, color: C.roseDark, letterSpacing: 1, textTransform: 'uppercase', fontFamily: sans, marginBottom: 10 };
  const DIV = { borderTop: `1px solid ${C.border}`, margin: '18px 0' };

  return (
    <>
      <style>{`
        @media print {
          body > * { display: none !important; }
          #handoff-print-root { display: block !important; }
          #handoff-print-root * { display: revert !important; }
        }
      `}</style>

      {/* Toolbar */}
      <div className="no-print" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, flexWrap: 'wrap', gap: 10 }}>
        <button onClick={onBack} style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: `1px solid ${C.border}`, borderRadius: 10, padding: '8px 16px', fontSize: 13, fontWeight: 600, color: C.muted, cursor: 'pointer', fontFamily: sans }}>
          <ChevronLeft size={15} /> All notes
        </button>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {canAcknowledge && (
            <button onClick={handleAcknowledge} disabled={acking}
              style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#3a8a5c', border: 'none', borderRadius: 10, padding: '8px 16px', fontSize: 13, fontWeight: 700, color: '#fff', cursor: acking ? 'default' : 'pointer', fontFamily: sans, opacity: acking ? 0.7 : 1 }}>
              <CheckCircle2 size={14} /> {acking ? 'Acknowledging…' : 'Acknowledge handoff'}
            </button>
          )}
          {isAcknowledged && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#ecfdf5', border: '1px solid #6ee7b7', borderRadius: 10, padding: '8px 14px', fontSize: 13, fontWeight: 700, color: '#065f46', fontFamily: sans }}>
              <CheckCircle2 size={14} /> Acknowledged{note.acknowledgedByName ? ` by ${note.acknowledgedByName}` : ''}
            </div>
          )}
          {canEdit && (!confirmDel ? (
            <button onClick={() => setConfirmDel(true)} style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#fff', border: `1px solid #fca5a5`, borderRadius: 10, padding: '8px 14px', fontSize: 13, fontWeight: 600, color: '#b91c1c', cursor: 'pointer', fontFamily: sans }}>
              <Trash2 size={13} /> Delete
            </button>
          ) : (
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <span style={{ fontSize: 13, color: C.muted, fontFamily: sans }}>Delete this note?</span>
              <button onClick={() => { onDelete(note.id); onBack(); }} style={{ background: '#b91c1c', border: 'none', borderRadius: 8, padding: '7px 14px', fontSize: 13, fontWeight: 600, color: '#fff', cursor: 'pointer', fontFamily: sans }}>Yes</button>
              <button onClick={() => setConfirmDel(false)} style={{ background: 'none', border: `1px solid ${C.border}`, borderRadius: 8, padding: '7px 14px', fontSize: 13, fontWeight: 600, color: C.muted, cursor: 'pointer', fontFamily: sans }}>No</button>
            </div>
          ))}
          <button onClick={handleCopy} style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#fff', border: `1px solid ${C.border}`, borderRadius: 10, padding: '8px 14px', fontSize: 13, fontWeight: 600, color: copied ? C.sage : C.muted, cursor: 'pointer', fontFamily: sans }}>
            {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? 'Copied!' : 'Copy'}
          </button>
          <button onClick={() => setShowEmail(true)} style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#fff', border: `1px solid ${C.border}`, borderRadius: 10, padding: '8px 14px', fontSize: 13, fontWeight: 600, color: C.muted, cursor: 'pointer', fontFamily: sans }}>
            <Mail size={13} /> Email
          </button>
          <button onClick={() => window.print()} style={{ display: 'flex', alignItems: 'center', gap: 6, background: C.roseDark, border: 'none', borderRadius: 10, padding: '8px 14px', fontSize: 13, fontWeight: 700, color: '#fff', cursor: 'pointer', fontFamily: sans }}>
            <Printer size={13} /> Print / PDF
          </button>
        </div>
      </div>

      {/* Note content */}
      <div id="handoff-print-root" style={{ background: '#fff', border: `1px solid ${C.border}`, borderRadius: 18, padding: '28px 32px', maxWidth: 680 }}>
        {/* Header */}
        <p style={{ fontSize: 11, fontWeight: 700, color: C.roseDark, letterSpacing: 1, textTransform: 'uppercase', fontFamily: sans, marginBottom: 4 }}>Handoff Notes</p>
        <h2 style={{ fontFamily: serif, fontSize: 24, color: C.text, marginBottom: 4 }}>{name}</h2>
        <p style={{ fontSize: 14, color: C.muted, fontFamily: sans }}>
          {note.shiftType ? `${note.shiftType} shift · ` : ''}
          {note.handoffDate ? fmtDate(note.handoffDate) : ''}
          {note.handoffTime ? ` · ${note.handoffTime}` : ''}
          {note.outgoingCaregiver ? ` · ${note.outgoingCaregiver}` : ''}
          {note.incomingCaregiver ? ` → ${note.incomingCaregiver}` : ''}
        </p>

        <div style={DIV} />

        {/* Status */}
        <p style={SH}>Current status</p>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px 20px', marginBottom: 14 }}>
          {note.mood     && <Stat label="Mood" value={note.mood} />}
          {note.pain     && <Stat label="Pain" value={note.pain} />}
          {note.appetite && <Stat label="Appetite" value={`${note.appetite}${note.lastMealTime ? ' · ' + note.lastMealTime : ''}`} />}
        </div>
        {note.behaviorNotes && <NoteBlock label="Behavior notes" text={note.behaviorNotes} />}
        {note.incidents     && <NoteBlock label="Incidents / concerns" text={note.incidents} urgent />}

        {/* Medications */}
        {((note.meds?.length > 0) || note.lastMedTime || note.nextMedTime || note.medNotes) && (
          <>
            <div style={DIV} />
            <p style={SH}>Medications</p>
            {note.meds?.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 12 }}>
                {note.meds.map((m, i) => (
                  <p key={i} style={{ fontSize: 13, color: C.text, fontFamily: sans }}>
                    <strong>{m.name}</strong>
                    {m.dosage ? ` · ${m.dosage}` : ''}
                    {m.frequency ? ` · ${m.frequency}` : ''}
                  </p>
                ))}
              </div>
            )}
            <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', marginBottom: note.medNotes ? 10 : 0 }}>
              {note.lastMedTime && <Stat label="Last given" value={note.lastMedTime} />}
              {note.nextMedTime && <Stat label="Next due" value={note.nextMedTime} highlight />}
            </div>
            {note.medNotes && <NoteBlock label="Medication notes" text={note.medNotes} />}
          </>
        )}

        {/* Upcoming appointments */}
        {note.upcomingAppts?.length > 0 && (
          <>
            <div style={DIV} />
            <p style={SH}>Upcoming appointments</p>
            {note.upcomingAppts.map((a, i) => (
              <div key={i} style={{ display: 'flex', gap: 10, marginBottom: 8 }}>
                <div style={{ width: 6, height: 6, borderRadius: '50%', background: C.primary, flexShrink: 0, marginTop: 5 }} />
                <div>
                  <p style={{ fontSize: 13, fontWeight: 700, color: C.text, fontFamily: sans }}>{a.title}</p>
                  <p style={{ fontSize: 12, color: C.muted, fontFamily: sans }}>{fmtDateTime(a.date, a.time)}{a.location ? ` · ${a.location}` : ''}</p>
                </div>
              </div>
            ))}
          </>
        )}

        {/* Tasks */}
        {tasks.length > 0 && (
          <>
            <div style={DIV} />
            <p style={SH}>Tasks for incoming caregiver</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {tasks.map((t, i) => (
                <div key={i} style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                  <div style={{ width: 16, height: 16, borderRadius: 4, border: `1.5px solid ${C.border}`, flexShrink: 0, marginTop: 1 }} />
                  <p style={{ fontSize: 13, color: C.text, fontFamily: sans, lineHeight: 1.5 }}>{t}</p>
                </div>
              ))}
            </div>
          </>
        )}

        {/* Notes */}
        {note.notes && (
          <>
            <div style={DIV} />
            <p style={SH}>Additional notes</p>
            <p style={{ fontSize: 13, color: C.text, fontFamily: sans, lineHeight: 1.7, whiteSpace: 'pre-wrap' }}>{note.notes}</p>
          </>
        )}

        <p style={{ fontSize: 11, color: C.border, fontFamily: sans, textAlign: 'right', marginTop: 24 }}>Generated by Aiden · {fmtNow()}</p>
      </div>

      {showEmail && <SendEmailModal noteText={plainText} recipientName={name} onClose={() => setShowEmail(false)} />}
    </>
  );
}

function Stat({ label, value, highlight }) {
  return (
    <div>
      <p style={{ fontSize: 10, fontWeight: 700, color: C.mutedLight, letterSpacing: 0.5, textTransform: 'uppercase', fontFamily: sans }}>{label}</p>
      <p style={{ fontSize: 13, fontWeight: highlight ? 700 : 500, color: highlight ? C.roseDark : C.text, fontFamily: sans, marginTop: 2 }}>{value}</p>
    </div>
  );
}

function NoteBlock({ label, text, urgent }) {
  return (
    <div style={{ background: urgent ? '#fff5f5' : '#faf8f6', border: `1px solid ${urgent ? '#fca5a5' : C.border}`, borderRadius: 10, padding: '10px 14px', marginBottom: 10 }}>
      <p style={{ fontSize: 11, fontWeight: 700, color: urgent ? '#b91c1c' : C.mutedLight, letterSpacing: 0.5, textTransform: 'uppercase', fontFamily: sans, marginBottom: 4 }}>{label}</p>
      <p style={{ fontSize: 13, color: C.text, fontFamily: sans, lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>{text}</p>
    </div>
  );
}

// 12-hour to 24-hour (approximate, for filtering)
function convertTo24(time12) {
  if (!time12) return '00:00';
  const [time, meridiem] = time12.split(' ');
  let [h, m] = time.split(':').map(Number);
  if (meridiem === 'PM' && h !== 12) h += 12;
  if (meridiem === 'AM' && h === 12) h = 0;
  return `${String(h).padStart(2, '0')}:${String(m || 0).padStart(2, '0')}`;
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function HandoffNotes({ handoffNotes = [], recipients = [], appointments = [], onAdd, onDelete, onAcknowledge, onAddChange, orgRole = null }) {
  const { user } = useAuth();
  const [showForm,    setShowForm]    = useState(false);
  const [viewing,     setViewing]     = useState(null);
  const [filterRecip, setFilterRecip] = useState('all');
  const [changeNudge, setChangeNudge] = useState(null);

  const sorted = useMemo(() =>
    [...handoffNotes].sort((a, b) => (b.createdAt || b.handoffDate || '').localeCompare(a.createdAt || a.handoffDate || '')),
  [handoffNotes]);

  const filtered = useMemo(() =>
    filterRecip === 'all' ? sorted : sorted.filter(n => n.recipientId === filterRecip),
  [sorted, filterRecip]);

  const viewingNote = viewing ? handoffNotes.find(n => n.id === viewing) : null;
  const canEdit     = orgRole !== 'viewer';

  const today          = todayISO();
  const needsReview    = handoffNotes.filter(n =>
    n.status !== 'acknowledged' && n.handoffDate === today && n.submittedBy !== user?.uid
  );

  if (viewingNote) {
    return (
      <div className="page-body">
        <NoteDetail
          note={viewingNote}
          recipients={recipients}
          onBack={() => setViewing(null)}
          onDelete={id => { onDelete(id); setViewing(null); }}
          onAcknowledge={onAcknowledge}
          canEdit={canEdit}
        />
      </div>
    );
  }

  const SEL = { border: `1px solid ${C.border}`, borderRadius: 10, padding: '7px 12px', fontSize: 13, fontFamily: sans, color: C.text, background: '#fff', cursor: 'pointer', outline: 'none' };

  return (
    <div className="page-body">
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24 }}>
        <div>
          <p style={{ fontSize: 12, fontWeight: 700, color: C.roseDark, letterSpacing: 0.8, textTransform: 'uppercase', marginBottom: 6 }}>Coordination</p>
          <h1 style={{ fontFamily: serif, fontSize: 30, color: C.text, letterSpacing: -0.5 }}>Handoff notes</h1>
          <p style={{ fontSize: 14, color: C.muted, marginTop: 6 }}>Document care transitions so nothing gets lost between shifts</p>
        </div>
        {canEdit && (
          <button onClick={() => setShowForm(true)}
            style={{ display: 'flex', alignItems: 'center', gap: 7, background: C.roseDark, border: 'none', borderRadius: 12, padding: '10px 20px', fontSize: 14, fontWeight: 700, color: '#fff', cursor: 'pointer', fontFamily: sans, flexShrink: 0 }}>
            <Plus size={15} /> New handoff note
          </button>
        )}
      </div>

      {/* Needs-review banner */}
      {needsReview.length > 0 && (
        <div style={{ background: '#fffbeb', border: '1px solid #fcd34d', borderRadius: 14, padding: '12px 18px', marginBottom: 20, display: 'flex', alignItems: 'center', gap: 12 }}>
          <Clock size={16} color="#b45309" style={{ flexShrink: 0 }} />
          <div style={{ flex: 1 }}>
            <p style={{ fontSize: 13, fontWeight: 700, color: '#78350f', fontFamily: sans, margin: 0 }}>
              {needsReview.length} handoff note{needsReview.length !== 1 ? 's' : ''} need{needsReview.length === 1 ? 's' : ''} your acknowledgment today
            </p>
            <p style={{ fontSize: 12, color: '#92400e', fontFamily: sans, margin: '2px 0 0' }}>
              {needsReview.map(n => recipients.find(r => r.id === n.recipientId)?.nickname || recipients.find(r => r.id === n.recipientId)?.name?.split(' ')[0] || 'Resident').join(', ')}
            </p>
          </div>
        </div>
      )}

      {/* Filter */}
      {handoffNotes.length > 1 && (
        <div style={{ marginBottom: 20 }}>
          <select value={filterRecip} onChange={e => setFilterRecip(e.target.value)} style={SEL}>
            <option value="all">All recipients</option>
            {recipients.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </div>
      )}

      {/* List */}
      {handoffNotes.length === 0 ? (
        <EmptyState
          icon={ArrowRightLeft}
          title="No handoff notes yet"
          body="Create a handoff note at the end of a care shift — mood, medications, incidents, tasks — so the incoming caregiver has everything they need."
          actionLabel={canEdit ? 'New handoff note' : null}
          onAction={canEdit ? () => setShowForm(true) : null}
        />
      ) : filtered.length === 0 ? (
        <p style={{ fontSize: 14, color: C.muted, fontFamily: sans, padding: '32px 0', textAlign: 'center' }}>No notes for this recipient.</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {filtered.map(note => {
            const recip  = recipients.find(r => r.id === note.recipientId);
            const tasks  = (note.tasksRaw || '').split('\n').map(t => t.trim()).filter(Boolean);
            const urgent = note.incidents && note.incidents.trim();
            return (
              <button key={note.id} onClick={() => setViewing(note.id)}
                style={{ width: '100%', background: '#fff', border: `1px solid ${urgent ? '#fca5a5' : C.border}`, borderRadius: 16, padding: '16px 20px', textAlign: 'left', cursor: 'pointer', display: 'flex', gap: 16, alignItems: 'flex-start', transition: 'box-shadow 0.15s' }}
                onMouseEnter={e => e.currentTarget.style.boxShadow = '0 4px 16px rgba(80,60,40,0.1)'}
                onMouseLeave={e => e.currentTarget.style.boxShadow = 'none'}>

                <div style={{ width: 10, height: 10, borderRadius: '50%', background: urgent ? '#b91c1c' : note.status === 'acknowledged' ? '#3a8a5c' : C.sage, flexShrink: 0, marginTop: 5 }} />

                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
                    <div>
                      <p style={{ fontSize: 14, fontWeight: 700, color: C.text, fontFamily: sans, marginBottom: 3 }}>
                        {note.handoffDate ? fmtDate(note.handoffDate) : 'Handoff note'}
                        {note.handoffTime ? ` · ${note.handoffTime}` : ''}
                      </p>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                        {recip && <span style={{ background: C.roseLight, color: C.roseDark, borderRadius: 10, padding: '2px 8px', fontSize: 11, fontWeight: 700, fontFamily: sans }}>{recip.nickname || recip.name.split(' ')[0]}</span>}
                        {note.outgoingCaregiver && <span style={{ fontSize: 12, color: C.muted, fontFamily: sans }}>{note.outgoingCaregiver} →{note.incomingCaregiver ? ` ${note.incomingCaregiver}` : ''}</span>}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                      {note.shiftType && <span style={{ background: '#f0f4ff', color: '#3a4a90', borderRadius: 10, padding: '2px 8px', fontSize: 11, fontWeight: 600, fontFamily: sans }}>{note.shiftType}</span>}
                      {note.mood && <span style={{ background: C.blueLight, color: C.primaryDark, borderRadius: 10, padding: '2px 8px', fontSize: 11, fontWeight: 600, fontFamily: sans }}>{note.mood}</span>}
                      {urgent && <span style={{ background: '#fee2e2', color: '#b91c1c', borderRadius: 10, padding: '2px 8px', fontSize: 11, fontWeight: 700, fontFamily: sans }}>Incident noted</span>}
                      {note.status === 'acknowledged'
                        ? <span style={{ display: 'flex', alignItems: 'center', gap: 4, background: '#ecfdf5', color: '#065f46', borderRadius: 10, padding: '2px 8px', fontSize: 11, fontWeight: 700, fontFamily: sans }}><CheckCircle2 size={10} /> Acknowledged</span>
                        : note.submittedBy && note.submittedBy !== user?.uid && note.handoffDate === today
                          ? <span style={{ display: 'flex', alignItems: 'center', gap: 4, background: '#fffbeb', color: '#92400e', borderRadius: 10, padding: '2px 8px', fontSize: 11, fontWeight: 700, fontFamily: sans }}><Clock size={10} /> Needs review</span>
                          : null}
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 16, marginTop: 10, flexWrap: 'wrap' }}>
                    {note.pain     && <span style={{ fontSize: 12, color: C.muted, fontFamily: sans }}>Pain: {note.pain}</span>}
                    {note.nextMedTime && <span style={{ fontSize: 12, color: C.muted, fontFamily: sans }}>Next meds: {note.nextMedTime}</span>}
                    {tasks.length  > 0 && <span style={{ fontSize: 12, color: C.muted, fontFamily: sans }}>{tasks.length} task{tasks.length !== 1 ? 's' : ''}</span>}
                    {(note.upcomingAppts?.length > 0) && <span style={{ fontSize: 12, color: C.muted, fontFamily: sans }}>{note.upcomingAppts.length} upcoming appt{note.upcomingAppts.length !== 1 ? 's' : ''}</span>}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {changeNudge && onAddChange && (() => {
        const r = recipients.find(rec => rec.id === changeNudge.note.recipientId);
        const firstName = r?.nickname || r?.name?.split(' ')[0] || 'your care recipient';
        const preview = [
          changeNudge.note.incidents && `Incident: ${changeNudge.note.incidents.slice(0, 80)}`,
          changeNudge.note.medNotes && `Med notes: ${changeNudge.note.medNotes.slice(0, 80)}`,
        ].filter(Boolean).join(' · ');
        return (
          <div style={{ background: 'linear-gradient(135deg, #f0f4ff, #f8f0ff)', border: '1px solid #c8b8e840', borderRadius: 14, padding: '14px 18px', marginBottom: 20, display: 'flex', gap: 14, alignItems: 'flex-start' }}>
            <div style={{ width: 36, height: 36, background: 'linear-gradient(135deg, #dde8f6, #f0dde6)', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <Sparkles size={16} color="#7a50a0" />
            </div>
            <div style={{ flex: 1 }}>
              <p style={{ fontSize: 14, fontWeight: 700, color: '#3a2060', marginBottom: 4 }}>Log this to {firstName}'s timeline?</p>
              <p style={{ fontSize: 13, color: '#5a4080', lineHeight: 1.5, marginBottom: 10 }}>
                Your handoff note mentions {[changeNudge.note.incidents && 'an incident', changeNudge.note.medNotes && 'medication notes'].filter(Boolean).join(' and ')}. Add it to the care change log so it shows up in the timeline and digest.
              </p>
              {preview && <p style={{ fontSize: 12, color: '#7a60a0', background: 'rgba(255,255,255,0.6)', borderRadius: 8, padding: '6px 10px', marginBottom: 10 }}>{preview}</p>}
              <div style={{ display: 'flex', gap: 8 }}>
                <button onClick={() => {
                  onAddChange({
                    recipientId: changeNudge.note.recipientId,
                    type: changeNudge.note.incidents ? 'Incident' : 'Medication',
                    description: [changeNudge.note.incidents, changeNudge.note.medNotes].filter(Boolean).join('\n\n'),
                    date: changeNudge.note.handoffDate || new Date().toISOString().slice(0, 10),
                    createdAt: new Date().toISOString(),
                  });
                  setChangeNudge(null);
                }} style={{ background: '#7a50a0', color: '#fff', border: 'none', borderRadius: 8, padding: '7px 14px', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
                  Yes, log it
                </button>
                <button onClick={() => setChangeNudge(null)} style={{ background: 'none', border: 'none', fontSize: 13, color: '#7a60a0', cursor: 'pointer', padding: '7px 10px' }}>Skip</button>
              </div>
            </div>
            <button onClick={() => setChangeNudge(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#9a80c0', flexShrink: 0 }}><X size={14} /></button>
          </div>
        );
      })()}

      {showForm && (
        <HandoffForm
          recipients={recipients}
          appointments={appointments}
          onSave={note => {
            onAdd(note);
            setShowForm(false);
            setViewing(null);
            if (note.incidents?.trim() || note.medNotes?.trim()) {
              setChangeNudge({ note });
            }
          }}
          onClose={() => setShowForm(false)}
        />
      )}
    </div>
  );
}
