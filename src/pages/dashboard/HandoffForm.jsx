import { useState, useEffect } from 'react';
import { X, ChevronDown, Search, AlertTriangle, Check, UserPlus } from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../../firebase';
import { C, serif, sans } from '../../theme';
import { useAuth } from '../../App';
import { matchesRecipient } from '../../components/RecipientSearch';
import { BLANK_SECTION, hasDetails, hasIncident, tasksOf, noteTitle } from '../../handoff';

const MOOD_OPTIONS     = ['Great', 'Good', 'Okay', 'Tired', 'Anxious', 'Confused', 'In pain', 'Agitated'];
const PAIN_OPTIONS     = ['None', '1–2 (mild)', '3–4 (moderate)', '5–6 (noticeable)', '7–8 (significant)', '9–10 (severe)'];
const APPETITE_OPTIONS = ['Ate well', 'Ate some', 'Barely ate', 'Refused food'];
const SHIFT_OPTIONS    = ['Morning', 'Afternoon', 'Evening', 'Overnight'];

// The date where the caregiver is: an evening shift must not be dated tomorrow.
export function todayLocal() { return new Date().toLocaleDateString('en-CA'); }

export function fmtDate(ds) {
  if (!ds) return '';
  return new Date(ds + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}
export function fmtDateTime(ds, time) { return time ? `${fmtDate(ds)} · ${time}` : fmtDate(ds); }

function convertTo24(time12) {
  const [time, meridiem] = time12.split(' ');
  let [h, m] = time.split(':').map(Number);
  if (meridiem === 'PM' && h !== 12) h += 12;
  if (meridiem === 'AM' && h === 12) h = 0;
  return `${String(h).padStart(2, '0')}:${String(m || 0).padStart(2, '0')}`;
}

function apptsNext48h(appointments, recipientId) {
  const today = todayLocal();
  const limit = Date.now() + 48 * 3600 * 1000;
  return appointments
    .filter(a => a.recipientId === recipientId && a.date && a.date >= today
      && new Date(`${a.date}T${a.time ? convertTo24(a.time) : '00:00'}`).getTime() <= limit)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map(a => ({ title: a.title || '', date: a.date, time: a.time || '', location: a.location || '' }));
}

const medsOf = r => (r?.medications || []).map(m => typeof m === 'string'
  ? { name: m, dosage: '', frequency: '' }
  : { name: m.name || '', dosage: m.dosage || '', frequency: m.frequency || '' });

const LBL = { display: 'block', fontSize: 13, fontWeight: 600, color: C.text, fontFamily: sans, marginBottom: 6 };
const INP = { width: '100%', border: `1px solid ${C.border}`, borderRadius: 10, padding: '9px 12px', fontSize: 14, fontFamily: sans, color: C.text, background: '#fff', boxSizing: 'border-box' };
const AREA = { ...INP, resize: 'vertical', lineHeight: 1.5 };
const ROW2 = { display: 'grid', gridTemplateColumns: 'var(--form-cols)', gap: 14 };
const HEAD = { fontSize: 16, fontWeight: 700, color: C.text, fontFamily: sans };
const COL = { display: 'flex', flexDirection: 'column', gap: 14 };
const LINK = { background: 'none', border: 'none', padding: '6px 0', fontSize: 13, fontWeight: 600, color: C.roseDark, cursor: 'pointer', fontFamily: sans };

/** Pick one, or none. */
function Pills({ label, options, value, onChange }) {
  return (
    <div role="group" aria-label={label}>
      <p style={LBL}>{label}</p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {options.map(o => {
          const on = value === o;
          return (
            <button key={o} type="button" aria-pressed={on} onClick={() => onChange(on ? '' : o)}
              style={{ background: on ? C.roseDark : '#fff', border: `1px solid ${on ? C.roseDark : C.border}`, borderRadius: 20, padding: '6px 13px', fontSize: 13, fontWeight: 600, color: on ? '#fff' : C.text, cursor: 'pointer', fontFamily: sans }}>
              {o}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Field({ label, children }) {
  return <label style={{ display: 'block' }}><span style={LBL}>{label}</span>{children}</label>;
}

function ResidentPicker({ residents, selected, onToggle, onAddMany, myShift, noun }) {
  const [query, setQuery] = useState('');
  const shown = residents.filter(r => matchesRecipient(r, query));
  const unpicked = shown.filter(r => !selected.includes(r.id));
  const shiftLeft = myShift.filter(id => !selected.includes(id));
  return (
    <div style={{ background: '#faf8f6', borderRadius: 16, padding: 16 }}>
      {residents.length > 5 && (
        <div style={{ position: 'relative', marginBottom: 8 }}>
          <Search size={15} color={C.muted} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
          <input value={query} onChange={e => setQuery(e.target.value)} aria-label={`Search ${noun}s`} placeholder="Search by name, room, care level…" style={{ ...INP, paddingLeft: 36 }} />
        </div>
      )}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0 20px', marginBottom: 4 }}>
        {shiftLeft.length > 0 && <button type="button" style={LINK} onClick={() => onAddMany(shiftLeft)}>Add my shift residents ({shiftLeft.length})</button>}
        {unpicked.length > 1 && <button type="button" style={LINK} onClick={() => onAddMany(unpicked.map(r => r.id))}>{query.trim() ? 'Add all results' : 'Add everyone'} ({unpicked.length})</button>}
      </div>
      <div style={{ maxHeight: 260, overflowY: 'auto', display: 'flex', flexDirection: 'column' }}>
        {shown.map(r => (
          <label key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '9px 4px', cursor: 'pointer', fontSize: 14, color: C.text, fontFamily: sans }}>
            <input type="checkbox" checked={selected.includes(r.id)} onChange={() => onToggle(r.id)} style={{ width: 18, height: 18, accentColor: C.roseDark, flexShrink: 0 }} />
            <span style={{ fontWeight: 600 }}>{r.name}</span>
            {r.room && <span style={{ color: C.muted, fontSize: 13 }}>Room {r.room}</span>}
          </label>
        ))}
        {!shown.length && <p style={{ fontSize: 13, color: C.muted, padding: '12px 4px' }}>No {noun}s match “{query.trim()}”.</p>}
      </div>
    </div>
  );
}

function ResidentSection({ r, section, set, appts, open, onOpen, onRemove, onNext, noun }) {
  const tasks = tasksOf(section).length;
  const done = hasDetails(section);
  const summary = [section.mood, section.pain && `Pain: ${section.pain}`, section.appetite, tasks > 0 && `${tasks} task${tasks === 1 ? '' : 's'}`].filter(Boolean).join(' · ');
  const meds = medsOf(r);
  const text = f => ({ value: section[f], onChange: e => set(f, e.target.value) });
  return (
    <div id={`handoff-${r.id}`} style={{ border: `1px solid ${C.border}`, borderRadius: 16, scrollMarginTop: 8 }}>
      <button type="button" aria-expanded={open} onClick={onOpen}
        style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: 16, background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left', fontFamily: sans }}>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 15, fontWeight: 700, color: C.text }}>
            {r.name}{r.room && <span style={{ fontWeight: 500, color: C.muted, fontSize: 13 }}> · Room {r.room}</span>}
          </span>
          {!open && <span style={{ display: 'block', fontSize: 13, color: C.muted, marginTop: 3 }}>{done ? summary || 'Notes added' : 'No notes yet'}</span>}
        </span>
        {hasIncident(section)
          ? <span style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, fontWeight: 700, color: '#b91c1c' }}><AlertTriangle size={14} /> Incident</span>
          : done && <Check size={16} color="#3a7a5c" aria-label="Notes added" />}
        <ChevronDown size={18} color={C.muted} style={{ flexShrink: 0, transform: open ? 'rotate(180deg)' : 'none' }} />
      </button>

      {open && (
        <div style={{ ...COL, gap: 18, padding: '0 16px 16px' }}>
          <Pills label="Mood / energy" options={MOOD_OPTIONS} value={section.mood} onChange={v => set('mood', v)} />
          <Pills label="Pain level" options={PAIN_OPTIONS} value={section.pain} onChange={v => set('pain', v)} />
          <Pills label="Appetite" options={APPETITE_OPTIONS} value={section.appetite} onChange={v => set('appetite', v)} />
          <Field label="Last meal time"><input {...text('lastMealTime')} placeholder="e.g. 12:30 PM" style={INP} /></Field>
          <Field label="Incidents or concerns">
            <textarea {...text('incidents')} rows={2} style={AREA} placeholder="Falls, skin issues, complaints, urgent things to watch…" />
          </Field>
          <Field label="Behavior / cognitive notes">
            <textarea {...text('behaviorNotes')} rows={2} style={AREA} placeholder="Confusion, agitation, any changes from usual…" />
          </Field>
          {meds.length > 0 && (
            <div style={{ background: '#faf8f6', borderRadius: 12, padding: '12px 14px' }}>
              <p style={{ ...LBL, marginBottom: 8 }}>Current medications</p>
              {meds.map((m, i) => <p key={i} style={{ fontSize: 13, color: C.text, fontFamily: sans, marginTop: i ? 4 : 0 }}><strong>{m.name}</strong>{[m.dosage, m.frequency].filter(Boolean).map(x => ` · ${x}`)}</p>)}
            </div>
          )}
          <div style={ROW2}>
            <Field label="Medication last given at"><input {...text('lastMedTime')} placeholder="e.g. 2:00 PM" style={INP} /></Field>
            <Field label="Medication next due at"><input {...text('nextMedTime')} placeholder="e.g. 8:00 PM" style={INP} /></Field>
          </div>
          <Field label="Medication notes">
            <textarea {...text('medNotes')} rows={2} style={AREA} placeholder="Skipped doses, as-needed medications given, refills needed…" />
          </Field>
          {appts.length > 0 && (
            <div style={{ background: C.blueLight, borderRadius: 12, padding: '12px 14px' }}>
              <p style={{ ...LBL, marginBottom: 8 }}>Appointments in the next 48 hours</p>
              {appts.map((a, i) => <p key={i} style={{ fontSize: 13, color: C.text, fontFamily: sans, marginTop: i ? 4 : 0 }}><strong>{a.title}</strong> · {fmtDateTime(a.date, a.time)}{a.location && ` · ${a.location}`}</p>)}
            </div>
          )}
          <Field label="Tasks for the next caregiver">
            <textarea {...text('tasksRaw')} rows={3} style={AREA} placeholder={'One task per line:\nHelp with shower\nCall Dr. Chen if pain gets worse'} />
          </Field>
          <Field label="Other notes"><textarea {...text('notes')} rows={2} style={AREA} /></Field>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
            <button type="button" onClick={onRemove} style={{ ...LINK, color: C.muted }}>Remove {noun} from note</button>
            {onNext && <button type="button" onClick={onNext} style={LINK}>Next {noun}</button>}
          </div>
        </div>
      )}
    </div>
  );
}

/** `onSave(note)` resolves false when it could not be saved; the form then stays open with everything typed. */
export default function HandoffForm({ recipients, appointments, onSave, onClose }) {
  const { profile, user, org } = useAuth();
  const noun = org ? 'resident' : 'care recipient';
  const only = recipients.length === 1 ? recipients[0].id : null;
  const [shift, setShift] = useState({
    handoffDate: todayLocal(),
    handoffTime: new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }),
    shiftType: '', incomingCaregiver: '', shiftNotes: '',
  });
  const [selected, setSelected] = useState(only ? [only] : []);
  const [sections, setSections] = useState({}); // kept when someone is removed, so adding them back restores it
  const [open, setOpen] = useState(only);
  const [picking, setPicking] = useState(!only);
  const [myShift, setMyShift] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [discarding, setDiscarding] = useState(false);
  const me = profile?.name || user?.email || '';

  // Residents this person pinned in My Shift
  useEffect(() => {
    if (!org || !user?.uid) return;
    getDoc(doc(db, 'users', user.uid))
      .then(s => setMyShift((s.data()?.shiftResidents || []).filter(id => recipients.some(r => r.id === id))))
      .catch(() => {});
  }, [org?.id, user?.uid]);

  const sectionOf = id => sections[id] || BLANK_SECTION;
  const setSF = (f, v) => setShift(p => ({ ...p, [f]: v }));
  const setField = (id, f, v) => setSections(p => ({ ...p, [id]: { ...(p[id] || BLANK_SECTION), [f]: v } }));
  const people = selected.map(id => recipients.find(r => r.id === id)).filter(Boolean);
  const empty = people.filter(r => !hasDetails(sectionOf(r.id))).length;
  const dirty = shift.shiftNotes.trim() || shift.incomingCaregiver.trim() || Object.values(sections).some(hasDetails);

  function toggle(id) {
    setError('');
    setSelected(p => p.includes(id) ? p.filter(x => x !== id) : [...p, id]);
  }
  function openResident(id) {
    setOpen(id);
    if (id) setTimeout(() => document.getElementById(`handoff-${id}`)?.scrollIntoView({ block: 'start' }), 0);
  }
  function tryClose() { if (saving) return; if (dirty) setDiscarding(true); else onClose(); }

  async function handleSave() {
    if (!people.length) { setError(`Choose at least one ${noun}.`); setPicking(true); return; }
    setSaving(true); setError('');
    const ok = await onSave({
      ...shift,
      title: noteTitle(shift.shiftType, people.length),
      outgoingCaregiver: me,
      submittedBy: user?.uid || null,
      submittedByName: me,
      status: 'submitted',
      createdAt: new Date().toISOString(),
      residents: people.map(r => ({ recipientId: r.id, ...sectionOf(r.id), meds: medsOf(r), upcomingAppts: apptsNext48h(appointments, r.id) })),
    });
    if (ok === false) { setSaving(false); setError('This note could not be saved. Everything you typed is still here, so please try again.'); }
  }

  const BTN = { borderRadius: 12, padding: '10px 20px', fontSize: 14, fontWeight: 700, cursor: 'pointer', fontFamily: sans };
  const QUIET = { ...BTN, background: '#fff', border: `1px solid ${C.border}`, color: C.text };
  const MAIN = { ...BTN, background: C.roseDark, border: 'none', color: '#fff' };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 'clamp(8px, 3vw, 24px)' }}
      onClick={e => e.target === e.currentTarget && tryClose()}>
      <div role="dialog" aria-modal="true" aria-labelledby="handoff-form-title" style={{ background: '#fff', borderRadius: 20, width: '100%', maxWidth: 680, maxHeight: '92vh', display: 'flex', flexDirection: 'column', overflow: 'hidden', boxShadow: '0 20px 60px rgba(0,0,0,0.18)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '20px 24px 12px' }}>
          <h2 id="handoff-form-title" style={{ fontFamily: serif, fontSize: 20, color: C.text }}>New handoff note</h2>
          <button onClick={tryClose} aria-label="Close" style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 4 }}><X size={18} color={C.muted} /></button>
        </div>

        <div style={{ overflowY: 'auto', padding: '8px 24px 24px', display: 'flex', flexDirection: 'column', gap: 28 }}>
          <section style={COL}>
            <h3 style={HEAD}>Shift</h3>
            <Pills label="Shift ending" options={SHIFT_OPTIONS} value={shift.shiftType} onChange={v => setSF('shiftType', v)} />
            <div style={ROW2}>
              <Field label="Date"><input type="date" value={shift.handoffDate} onChange={e => setSF('handoffDate', e.target.value)} style={INP} /></Field>
              <Field label="Time"><input value={shift.handoffTime} onChange={e => setSF('handoffTime', e.target.value)} placeholder="e.g. 3:00 PM" style={INP} /></Field>
            </div>
            <div style={ROW2}>
              <div><p style={LBL}>From</p><p style={{ ...INP, background: '#faf8f6', borderColor: '#faf8f6' }}>{me || '—'}</p></div>
              <Field label="To"><input value={shift.incomingCaregiver} onChange={e => setSF('incomingCaregiver', e.target.value)} placeholder="Incoming caregiver’s name" style={INP} /></Field>
            </div>
          </section>

          <section style={COL}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
              <h3 style={HEAD}>{org ? 'Residents' : 'Care recipients'}{people.length > 0 && ` (${people.length})`}</h3>
              {recipients.length > 1 && people.length > 0 && (
                <button type="button" style={{ ...LINK, display: 'flex', alignItems: 'center', gap: 6 }} aria-expanded={picking} onClick={() => setPicking(p => !p)}>
                  {picking ? 'Done choosing' : <><UserPlus size={15} /> Add or remove</>}
                </button>
              )}
            </div>
            {recipients.length === 0 && <p style={{ fontSize: 14, color: C.muted }}>Add a {noun} on the Care page first.</p>}
            {picking && recipients.length > 1 && (
              <ResidentPicker residents={recipients} selected={selected} myShift={myShift} noun={noun} onToggle={toggle}
                onAddMany={ids => { setError(''); setSelected(p => [...p, ...ids.filter(id => !p.includes(id))]); }} />
            )}
            {people.map((r, i) => (
              <ResidentSection key={r.id} r={r} noun={noun} section={sectionOf(r.id)} set={(f, v) => setField(r.id, f, v)}
                appts={apptsNext48h(appointments, r.id)} open={open === r.id}
                onOpen={() => openResident(open === r.id ? null : r.id)}
                onRemove={() => { toggle(r.id); setOpen(null); }}
                onNext={people[i + 1] && (() => openResident(people[i + 1].id))} />
            ))}
          </section>

          <section>
            <Field label="Notes for the whole shift">
              <textarea value={shift.shiftNotes} onChange={e => setSF('shiftNotes', e.target.value)} rows={3} style={AREA} placeholder="Staffing, supplies, visitors, building issues…" />
            </Field>
          </section>
        </div>

        <div style={{ padding: '14px 24px 18px', background: '#fff', boxShadow: '0 -4px 16px rgba(0,0,0,0.05)' }}>
          {error && <p role="alert" style={{ fontSize: 13, color: '#b91c1c', fontFamily: sans, marginBottom: 10 }}>{error}</p>}
          {discarding ? (
            <div role="alert" style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <span style={{ fontSize: 14, color: C.text, fontFamily: sans, marginRight: 'auto' }}>Discard this note? It hasn’t been saved.</span>
              <button onClick={onClose} style={{ ...QUIET, color: '#b91c1c' }}>Discard</button>
              <button onClick={() => setDiscarding(false)} style={MAIN}>Keep writing</button>
            </div>
          ) : (
            <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              {empty > 0 && people.length > 1 && <span style={{ fontSize: 13, color: C.muted, fontFamily: sans, marginRight: 'auto' }}>{empty} of {people.length} have no notes yet</span>}
              <button onClick={tryClose} disabled={saving} style={QUIET}>Cancel</button>
              <button onClick={handleSave} disabled={saving} style={{ ...MAIN, opacity: saving ? 0.7 : 1 }}>{saving ? 'Saving…' : 'Save note'}</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
