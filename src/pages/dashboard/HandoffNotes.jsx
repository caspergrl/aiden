import { useState, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Plus, X, ArrowRightLeft, Printer, Copy, Check, Mail, ChevronLeft, Send, Trash2, Sparkles, CheckCircle2, Clock, AlertTriangle } from 'lucide-react';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { C, serif, sans, card, cardOutline } from '../../theme';
import EmptyState from '../../components/EmptyState';
import { useAuth } from '../../App';
import { serverMessage } from '../../serverMessage';
import { noteResidents, noteCovers, tasksOf, hasIncident, hasDetails, namesLine, timelineEntries } from '../../handoff';
import HandoffForm, { todayLocal, fmtDate, fmtDateTime } from './HandoffForm';

function fmtNow() {
  return new Date().toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// ── Email send modal ──────────────────────────────────────────────────────────
function SendEmailModal({ onClose }) {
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
    } catch (e) { setErr(serverMessage(e) || 'Could not send. Please try again.'); }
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

// ── Note detail / print view ──────────────────────────────────────────────────
function sectionText(s, person) {
  const tasks = tasksOf(s);
  return [
    `${person.name.toUpperCase()}${person.room ? ` (Room ${person.room})` : ''}`,
    !hasDetails(s) && 'No notes were added for this shift.',
    s.incidents     && `Incidents / concerns: ${s.incidents}`,
    s.mood          && `Mood / energy: ${s.mood}`,
    s.pain          && `Pain level: ${s.pain}`,
    s.appetite      && `Appetite: ${s.appetite}`,
    s.lastMealTime  && `Last meal: ${s.lastMealTime}`,
    s.behaviorNotes && `Behavior: ${s.behaviorNotes}`,
    ...(s.meds?.length ? ['Medications:', ...s.meds.map(m => `  ${[m.name, m.dosage, m.frequency].filter(Boolean).join(', ')}`)] : []),
    s.lastMedTime   && `Medication last given: ${s.lastMedTime}`,
    s.nextMedTime   && `Medication next due: ${s.nextMedTime}`,
    s.medNotes      && `Medication notes: ${s.medNotes}`,
    ...(s.upcomingAppts?.length ? ['Appointments in the next 48 hours:', ...s.upcomingAppts.map(a => `  ${fmtDateTime(a.date, a.time)}: ${a.title}${a.location ? ' at ' + a.location : ''}`)] : []),
    ...(tasks.length ? ['Tasks:', ...tasks.map(t => `  ☐ ${t}`)] : []),
    s.notes         && `Notes: ${s.notes}`,
  ].filter(Boolean).join('\n');
}

const shiftLine = note => [note.shiftType && `${note.shiftType} shift`, fmtDate(note.handoffDate), note.handoffTime].filter(Boolean).join(' · ');
const peopleLine = note => [note.outgoingCaregiver && `From ${note.outgoingCaregiver}`, note.incomingCaregiver && `to ${note.incomingCaregiver}`].filter(Boolean).join(' ');

function SectionView({ s, person }) {
  const tasks = tasksOf(s);
  const SUB = { fontSize: 13, fontWeight: 700, color: C.text, fontFamily: sans, marginBottom: 6 };
  const LINE = { fontSize: 14, color: C.text, fontFamily: sans, lineHeight: 1.5 };
  const stats = [['Mood', s.mood], ['Pain', s.pain], ['Appetite', s.appetite], ['Last meal', s.lastMealTime], ['Meds last given', s.lastMedTime], ['Meds next due', s.nextMedTime]].filter(([, v]) => v);
  return (
    <section style={{ ...card, boxShadow: cardOutline(hasIncident(s) ? '#fca5a5' : undefined), display: 'flex', flexDirection: 'column', gap: 14, breakInside: 'avoid' }}>
      <h3 style={{ fontSize: 17, fontWeight: 700, color: C.text, fontFamily: sans }}>
        {person.name}{person.room && <span style={{ fontSize: 14, fontWeight: 500, color: C.muted }}> · Room {person.room}</span>}
      </h3>
      {!hasDetails(s) && <p style={{ ...LINE, color: C.muted }}>No notes were added for this shift.</p>}
      {hasIncident(s) && <NoteBlock label="Incidents / concerns" text={s.incidents} urgent />}
      {stats.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: '12px 20px' }}>
          {stats.map(([label, value]) => <Stat key={label} label={label} value={value} />)}
        </div>
      )}
      {s.behaviorNotes && <NoteBlock label="Behavior notes" text={s.behaviorNotes} />}
      {s.medNotes && <NoteBlock label="Medication notes" text={s.medNotes} />}
      {s.meds?.length > 0 && (
        <div>
          <p style={SUB}>Medications</p>
          {s.meds.map((m, i) => <p key={i} style={LINE}><strong>{m.name}</strong>{[m.dosage, m.frequency].filter(Boolean).map(x => ` · ${x}`)}</p>)}
        </div>
      )}
      {s.upcomingAppts?.length > 0 && (
        <div>
          <p style={SUB}>Appointments in the next 48 hours</p>
          {s.upcomingAppts.map((a, i) => <p key={i} style={LINE}><strong>{a.title}</strong> · {fmtDateTime(a.date, a.time)}{a.location && ` · ${a.location}`}</p>)}
        </div>
      )}
      {tasks.length > 0 && (
        <div>
          <p style={SUB}>Tasks for the next caregiver</p>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
            {tasks.map((t, i) => (
              <li key={i} style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                <span aria-hidden="true" style={{ width: 16, height: 16, borderRadius: 4, border: `1.5px solid ${C.muted}`, flexShrink: 0, marginTop: 2 }} />
                <span style={LINE}>{t}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {s.notes && <NoteBlock label="Other notes" text={s.notes} />}
    </section>
  );
}

function NoteBody({ note, sections, personOf, noun }) {
  const incidents = sections.filter(hasIncident);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 720 }}>
      <div>
        <h1 style={{ fontFamily: serif, fontSize: 26, color: C.text, marginBottom: 6 }}>
          {sections.length === 1 ? `Handoff note for ${personOf(sections[0]).name}` : `Handoff note for ${count(sections.length, noun)}`}
        </h1>
        <p style={{ fontSize: 14, color: C.muted, fontFamily: sans }}>{shiftLine(note)}</p>
        <p style={{ fontSize: 14, color: C.muted, fontFamily: sans, marginTop: 2 }}>{peopleLine(note)}</p>
      </div>
      {incidents.length > 0 && sections.length > 1 && (
        <p style={{ display: 'flex', gap: 10, alignItems: 'flex-start', background: '#fff5f5', borderRadius: 16, padding: 16, fontSize: 14, fontWeight: 600, color: '#b91c1c', fontFamily: sans }}>
          <AlertTriangle size={17} style={{ flexShrink: 0, marginTop: 1 }} /> Incidents or concerns noted for {incidents.map(s => personOf(s).name).join(', ')}
        </p>
      )}
      {note.shiftNotes && (
        <section style={card}>
          <h3 style={{ fontSize: 14, fontWeight: 700, color: C.text, fontFamily: sans, marginBottom: 6 }}>Notes for the whole shift</h3>
          <p style={{ fontSize: 14, color: C.text, fontFamily: sans, lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>{note.shiftNotes}</p>
        </section>
      )}
      {sections.map(s => <SectionView key={s.recipientId} s={s} person={personOf(s)} />)}
    </div>
  );
}

function NoteDetail({ note, recipients, initialPerson, noun, onBack, onDelete, onAcknowledge, canEdit = true }) {
  const { user, profile } = useAuth();
  const [copied,      setCopied]      = useState(false);
  const [showEmail,   setShowEmail]   = useState(false);
  const [confirmDel,  setConfirmDel]  = useState(false);
  const [acking,      setAcking]      = useState(false);
  const [person,      setPerson]      = useState(initialPerson);

  const all = noteResidents(note);
  // Showing one person also limits Copy and Print to them, so a page about one
  // resident never carries another resident's details.
  const sections = person === 'all' || !all.some(s => s.recipientId === person) ? all : all.filter(s => s.recipientId === person);
  const shownNote = sections.length < all.length ? { ...note, shiftNotes: '' } : note;
  const personOf = s => recipients.find(r => r.id === s.recipientId) || { name: noun === 'resident' ? 'Former resident' : 'Care recipient' };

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

  function handleCopy() {
    const text = [
      ['HANDOFF NOTE', shiftLine(note), peopleLine(note)].filter(Boolean).join('\n'),
      shownNote.shiftNotes && `NOTES FOR THE WHOLE SHIFT\n${shownNote.shiftNotes}`,
      ...sections.map(s => sectionText(s, personOf(s))),
      `Generated by Aiden · ${fmtNow()}`,
    ].filter(Boolean).join('\n\n');
    navigator.clipboard.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); });
  }

  const BTN = { display: 'flex', alignItems: 'center', gap: 6, background: '#fff', border: `1px solid ${C.border}`, borderRadius: 10, padding: '8px 14px', fontSize: 13, fontWeight: 600, color: C.text, cursor: 'pointer', fontFamily: sans };
  const body = <NoteBody note={shownNote} sections={sections} personOf={personOf} noun={noun} />;

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, flexWrap: 'wrap', gap: 10 }}>
        <button onClick={onBack} style={BTN}><ChevronLeft size={15} /> All notes</button>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {canAcknowledge && (
            <button onClick={handleAcknowledge} disabled={acking} style={{ ...BTN, background: C.roseDark, borderColor: C.roseDark, color: '#fff', opacity: acking ? 0.7 : 1 }}>
              <CheckCircle2 size={14} /> {acking ? 'Acknowledging…' : 'Acknowledge handoff'}
            </button>
          )}
          {isAcknowledged && (
            <div style={{ ...BTN, cursor: 'default', background: '#ecfdf5', borderColor: '#ecfdf5', color: '#065f46' }}>
              <CheckCircle2 size={14} /> Acknowledged{note.acknowledgedByName ? ` by ${note.acknowledgedByName}` : ''}
            </div>
          )}
          {canEdit && (!confirmDel ? (
            <button onClick={() => setConfirmDel(true)} style={{ ...BTN, color: '#b91c1c' }}><Trash2 size={13} /> Delete</button>
          ) : (
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <span style={{ fontSize: 13, color: C.text, fontFamily: sans }}>{all.length > 1 ? `Delete this note for all ${all.length} ${noun}s?` : 'Delete this note?'}</span>
              <button onClick={() => { onDelete(note.id); onBack(); }} style={{ ...BTN, background: '#b91c1c', borderColor: '#b91c1c', color: '#fff' }}>Yes</button>
              <button onClick={() => setConfirmDel(false)} style={BTN}>No</button>
            </div>
          ))}
          <button onClick={handleCopy} style={BTN}>{copied ? <Check size={13} /> : <Copy size={13} />} {copied ? 'Copied!' : 'Copy'}</button>
          <button onClick={() => setShowEmail(true)} style={BTN}><Mail size={13} /> Email</button>
          <button onClick={() => window.print()} style={BTN}><Printer size={13} /> Print / PDF</button>
        </div>
      </div>

      {all.length > 1 && (
        <label style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 20, fontSize: 13, fontWeight: 600, color: C.muted, fontFamily: sans }}>
          View, copy or print
          <select value={sections.length === all.length ? 'all' : person} onChange={e => setPerson(e.target.value)} style={{ border: `1px solid ${C.border}`, borderRadius: 10, padding: '8px 12px', fontSize: 14, fontFamily: sans, color: C.text, background: '#fff' }}>
            <option value="all">All {all.length} {noun}s</option>
            {all.map(s => <option key={s.recipientId} value={s.recipientId}>{personOf(s).name}</option>)}
          </select>
        </label>
      )}

      {body}

      {/* The printed copy sits outside the app's layout so nothing around it prints */}
      {createPortal(
        <div id="handoff-print-root">
          <style>{`
            #handoff-print-root { display: none; }
            @media print {
              body > *:not(#handoff-print-root) { display: none !important; }
              html, body { background: #fff !important; }
              #handoff-print-root { display: block; }
            }
          `}</style>
          {body}
          <p style={{ fontSize: 12, color: C.muted, fontFamily: sans, marginTop: 16 }}>Generated by Aiden · {fmtNow()}</p>
        </div>, document.body)}

      {showEmail && <SendEmailModal onClose={() => setShowEmail(false)} />}
    </>
  );
}

function Stat({ label, value, highlight }) {
  return (
    <div>
      <p style={{ fontSize: 12, fontWeight: 700, color: C.muted, fontFamily: sans }}>{label}</p>
      <p style={{ fontSize: 14, fontWeight: highlight ? 700 : 500, color: highlight ? C.roseDark : C.text, fontFamily: sans, marginTop: 2 }}>{value}</p>
    </div>
  );
}

function NoteBlock({ label, text, urgent }) {
  return (
    <div style={{ background: urgent ? '#fff5f5' : '#faf8f6', borderRadius: 10, padding: '10px 14px' }}>
      <p style={{ fontSize: 12, fontWeight: 700, color: urgent ? '#b91c1c' : C.muted, fontFamily: sans, marginBottom: 4 }}>{label}</p>
      <p style={{ fontSize: 14, color: C.text, fontFamily: sans, lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>{text}</p>
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function HandoffNotes({ handoffNotes = [], recipients = [], appointments = [], onAdd, onDelete, onAcknowledge, onAddChange, orgRole = null }) {
  const { user, org } = useAuth();
  const noun = org ? 'resident' : 'care recipient';
  const [showForm,    setShowForm]    = useState(false);
  const [viewing,     setViewing]     = useState(null);
  const [filterRecip, setFilterRecip] = useState('all');
  const [toLog,       setToLog]       = useState(null); // timeline entries offered after saving

  const sorted = useMemo(() =>
    [...handoffNotes].sort((a, b) => (b.createdAt || b.handoffDate || '').localeCompare(a.createdAt || a.handoffDate || '')),
  [handoffNotes]);

  const filtered = useMemo(() =>
    filterRecip === 'all' ? sorted : sorted.filter(n => noteCovers(n, filterRecip)),
  [sorted, filterRecip]);

  const viewingNote = viewing ? handoffNotes.find(n => n.id === viewing) : null;
  const logPeople   = [...new Set((toLog || []).map(e => e.recipientId))];
  const canEdit     = orgRole !== 'viewer';

  const today          = todayLocal();
  const needsReview    = handoffNotes.filter(n =>
    n.status !== 'acknowledged' && n.handoffDate === today && n.submittedBy !== user?.uid
  );

  const nameOf = id => recipients.find(r => r.id === id)?.name || (org ? 'Former resident' : 'Care recipient');

  if (viewingNote) {
    return (
      <div className="page-body">
        <NoteDetail
          note={viewingNote}
          recipients={recipients}
          noun={noun}
          initialPerson={filterRecip}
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

      {/* Offer to copy incidents and medication notes to each resident's timeline */}
      {toLog && onAddChange && (
        <div role="status" style={{ background: C.roseLight, borderRadius: 20, padding: 16, marginBottom: 20, display: 'flex', gap: 14, alignItems: 'flex-start' }}>
          <Sparkles size={18} color={C.roseDark} style={{ flexShrink: 0, marginTop: 2 }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <p style={{ fontSize: 15, fontWeight: 700, color: C.text, marginBottom: 6 }}>Note saved. Add these to the care timeline{logPeople.length > 1 ? 's' : ''} too?</p>
            <ul style={{ margin: '0 0 12px', padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 8 }}>
              {toLog.map((e, i) => (
                <li key={i} style={{ fontSize: 13, color: C.text, lineHeight: 1.5, overflowWrap: 'anywhere' }}>
                  <strong>{nameOf(e.recipientId)}:</strong> {e.details.length > 100 ? `${e.details.slice(0, 100)}…` : e.details}
                </li>
              ))}
            </ul>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button onClick={() => { toLog.forEach(e => onAddChange(e)); setToLog(null); }} style={{ background: C.roseDark, color: '#fff', border: 'none', borderRadius: 10, padding: '9px 16px', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: sans }}>
                {logPeople.length > 1 ? `Add to ${logPeople.length} timelines` : `Add to ${nameOf(logPeople[0])}’s timeline`}
              </button>
              <button onClick={() => setToLog(null)} style={{ background: 'none', border: 'none', fontSize: 13, fontWeight: 600, color: C.text, cursor: 'pointer', padding: '9px 10px', fontFamily: sans }}>Not now</button>
            </div>
          </div>
        </div>
      )}

      {/* Needs-review banner */}
      {needsReview.length > 0 && (
        <div style={{ background: '#fffbeb', border: '1px solid #fcd34d', borderRadius: 14, padding: '12px 18px', marginBottom: 20, display: 'flex', alignItems: 'center', gap: 12 }}>
          <Clock size={16} color="#b45309" style={{ flexShrink: 0 }} />
          <div style={{ flex: 1 }}>
            <p style={{ fontSize: 13, fontWeight: 700, color: '#78350f', fontFamily: sans, margin: 0 }}>
              {needsReview.length} handoff note{needsReview.length !== 1 ? 's' : ''} need{needsReview.length === 1 ? 's' : ''} your acknowledgment today
            </p>
            <p style={{ fontSize: 12, color: '#92400e', fontFamily: sans, margin: '2px 0 0' }}>
              {namesLine([...new Set(needsReview.flatMap(noteResidents).map(s => nameOf(s.recipientId)))], 5)}
            </p>
          </div>
        </div>
      )}

      {/* Filter */}
      {handoffNotes.length > 1 && (
        <div style={{ marginBottom: 20 }}>
          <select aria-label="Show notes for" value={filterRecip} onChange={e => setFilterRecip(e.target.value)} style={SEL}>
            <option value="all">All {noun}s</option>
            {recipients.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </div>
      )}

      {/* List */}
      {handoffNotes.length === 0 ? (
        <EmptyState
          icon={ArrowRightLeft}
          title="No handoff notes yet"
          body="Write one note at the end of a shift, with a section for each person you cared for, so the next caregiver has everything they need."
          actionLabel={canEdit ? 'New handoff note' : null}
          onAction={canEdit ? () => setShowForm(true) : null}
        />
      ) : filtered.length === 0 ? (
        <p style={{ fontSize: 14, color: C.muted, fontFamily: sans, padding: '32px 0', textAlign: 'center' }}>No notes for this {noun}.</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {filtered.map(note => {
            const people = noteResidents(note);
            const one    = people.length === 1 ? people[0] : null;
            const tasks  = people.reduce((n, s) => n + tasksOf(s).length, 0);
            const appts  = people.reduce((n, s) => n + (s.upcomingAppts?.length || 0), 0);
            const urgent = people.filter(hasIncident).length;
            return (
              <button key={note.id} onClick={() => setViewing(note.id)}
                className="card-link" style={{ ...card, width: '100%', border: 'none', textAlign: 'left', cursor: 'pointer', display: 'flex', gap: 16, alignItems: 'flex-start', boxShadow: cardOutline(urgent ? '#fca5a5' : undefined) }}>

                <div style={{ width: 10, height: 10, borderRadius: '50%', background: urgent ? '#b91c1c' : note.status === 'acknowledged' ? '#3a8a5c' : C.sage, flexShrink: 0, marginTop: 5 }} />

                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
                    <div>
                      <p style={{ fontSize: 14, fontWeight: 700, color: C.text, fontFamily: sans, marginBottom: 3 }}>
                        {note.handoffDate ? fmtDate(note.handoffDate) : 'Handoff note'}
                        {note.handoffTime ? ` · ${note.handoffTime}` : ''}
                      </p>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                        <span style={{ fontSize: 14, color: C.text, fontFamily: sans, overflowWrap: 'anywhere' }}>{namesLine(people.map(s => nameOf(s.recipientId)))}</span>
                        {note.outgoingCaregiver && <span style={{ fontSize: 12, color: C.muted, fontFamily: sans }}>{note.outgoingCaregiver} →{note.incomingCaregiver ? ` ${note.incomingCaregiver}` : ''}</span>}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                      {note.shiftType && <span style={{ background: '#f0f4ff', color: '#3a4a90', borderRadius: 10, padding: '2px 8px', fontSize: 12, fontWeight: 600, fontFamily: sans }}>{note.shiftType}</span>}
                      {one?.mood && <span style={{ background: C.blueLight, color: C.primaryDark, borderRadius: 10, padding: '2px 8px', fontSize: 12, fontWeight: 600, fontFamily: sans }}>{one.mood}</span>}
                      {urgent > 0 && <span style={{ background: '#fee2e2', color: '#b91c1c', borderRadius: 10, padding: '2px 8px', fontSize: 12, fontWeight: 700, fontFamily: sans }}>{urgent > 1 ? `${urgent} incidents noted` : 'Incident noted'}</span>}
                      {note.status === 'acknowledged'
                        ? <span style={{ display: 'flex', alignItems: 'center', gap: 4, background: '#ecfdf5', color: '#065f46', borderRadius: 10, padding: '2px 8px', fontSize: 12, fontWeight: 700, fontFamily: sans }}><CheckCircle2 size={10} /> Acknowledged</span>
                        : note.submittedBy && note.submittedBy !== user?.uid && note.handoffDate === today
                          ? <span style={{ display: 'flex', alignItems: 'center', gap: 4, background: '#fffbeb', color: '#92400e', borderRadius: 10, padding: '2px 8px', fontSize: 12, fontWeight: 700, fontFamily: sans }}><Clock size={10} /> Needs review</span>
                          : null}
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 16, marginTop: 10, flexWrap: 'wrap' }}>
                    {people.length > 1 && <span style={{ fontSize: 12, color: C.muted, fontFamily: sans }}>{count(people.length, noun)}</span>}
                    {one?.pain && <span style={{ fontSize: 12, color: C.muted, fontFamily: sans }}>Pain: {one.pain}</span>}
                    {one?.nextMedTime && <span style={{ fontSize: 12, color: C.muted, fontFamily: sans }}>Next meds: {one.nextMedTime}</span>}
                    {tasks > 0 && <span style={{ fontSize: 12, color: C.muted, fontFamily: sans }}>{count(tasks, 'task')}</span>}
                    {appts > 0 && <span style={{ fontSize: 12, color: C.muted, fontFamily: sans }}>{count(appts, 'upcoming appointment')}</span>}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {showForm && (
        <HandoffForm
          recipients={recipients}
          appointments={appointments}
          onSave={async note => {
            if (!(await onAdd(note))) return false;
            setShowForm(false);
            setViewing(null);
            const entries = timelineEntries(note);
            setToLog(entries.length ? entries : null);
            return true;
          }}
          onClose={() => setShowForm(false)}
        />
      )}
    </div>
  );
}
