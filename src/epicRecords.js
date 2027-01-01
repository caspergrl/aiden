// Reads someone's MyChart record from Epic and works out what could be added to
// their profile. Nothing here saves anything: EpicImport.jsx shows the result
// and saves what the caregiver checks. (Same in the web and mobile apps.)
import { isoDate, todayISO } from './localDate';
import { US_STATES, addressParts, addressRecord, formatAddress } from './address';
import { cardTitle, emptyCard } from './insuranceCard';
import { memberAppliesTo, memberRecipientIds, sharingFields } from './careTeam';
import { physicianKey } from './physicians';

export const SIGN_IN_AGAIN = 'sign-in-again';

// ── Reading from Epic ─────────────────────────────────────────────────────────
async function get(url, token) {
  const resp = await fetch(url, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/fhir+json' } });
  if (resp.status === 401) throw new Error(SIGN_IN_AGAIN);
  if (!resp.ok) throw new Error(`Epic FHIR error ${resp.status}`);
  return resp.json();
}

async function search(base, token, type, params) {
  const found = [];
  let url = `${base}/${type}?${new URLSearchParams(params)}`;
  for (let page = 0; url; page++) {
    // A half-read list could hide a medicine, so it counts as not read at all
    if (page === 20) throw new Error(`Too many ${type} pages`);
    const bundle = await get(url, token);
    found.push(...(bundle.entry || []).map(e => e.resource).filter(r => r?.resourceType === type));
    const next = (bundle.link || []).find(l => l.relation === 'next')?.url;
    url = next && next.startsWith(`${base}/`) ? next : null; // never send the sign-in anywhere else
    if (next && !url) throw new Error('Unexpected next page');
  }
  return found;
}

/** `missing` names the parts MyChart didn't share, so nobody takes silence for "none". */
export async function fetchEpicRecords(base, token, patientId) {
  const patient = await get(`${base}/Patient/${encodeURIComponent(patientId)}`, token);
  const parts = {
    medications:  ['medications',  'MedicationRequest',  { patient: patientId, status: 'active' }],
    allergies:    ['allergies',    'AllergyIntolerance', { patient: patientId }],
    conditions:   ['conditions',   'Condition',          { patient: patientId, category: 'problem-list-item' }],
    coverage:     ['insurance',    'Coverage',           { patient: patientId }],
    appointments: ['appointments', 'Appointment',        { patient: patientId, date: `ge${todayISO()}` }],
  };
  const out = { patient, missing: [] };
  await Promise.all(Object.entries(parts).map(async ([key, [label, type, params]]) => {
    try { out[key] = await search(base, token, type, params); }
    catch (e) {
      if (e.message === SIGN_IN_AGAIN) throw e;
      console.warn(`Epic ${type}:`, e.message);
      out[key] = null;
      out.missing.push(label);
    }
  }));
  return out;
}

// ── Turning Epic's records into Aiden's ───────────────────────────────────────
const clean  = s => String(s || '').replace(/\s+/g, ' ').trim();
const norm   = s => clean(s).toLowerCase();
const concept = c => clean(c?.text || c?.coding?.find(x => x.display)?.display);
const codes  = c => (c?.coding || []).map(x => x.code);
const wrong  = r => codes(r.verificationStatus).some(c => ['entered-in-error', 'refuted'].includes(c)) || r.status === 'entered-in-error';
const current = r => !codes(r.clinicalStatus).length || codes(r.clinicalStatus).some(c => ['active', 'recurrence', 'relapse'].includes(c));
const unique = (list, keyOf) => { const seen = new Set(); return list.filter(x => { const k = keyOf(x); return k && !seen.has(k) && seen.add(k); }); };

function personName(names = []) {
  const n = names.find(x => x.use === 'official') || names.find(x => x.use === 'usual') || names[0];
  return clean(n && (n.text || [...(n.given || []), n.family].filter(Boolean).join(' ')));
}

export function epicPerson(p = {}) {
  const telecom = system => (p.telecom || []).filter(t => t.system === system && t.use !== 'old' && t.value);
  const phones = telecom('phone');
  const a = (p.address || []).find(x => x.use === 'home') || (p.address || []).find(x => x.use !== 'old') || {};
  const state = US_STATES.find(s => [s.code, s.name].some(n => norm(n) === norm(a.state)))?.code || '';
  const usual = (p.name || []).find(x => x.use === 'usual' || x.use === 'nickname');
  return {
    name: personName(p.name),
    nickname: clean(usual?.given?.[0] || (p.name || []).find(n => n.given?.length)?.given[0]),
    birthdate: /^\d{4}-\d{2}-\d{2}$/.test(p.birthDate || '') ? p.birthDate : '',
    sex: ['female', 'male'].includes(p.gender) ? p.gender : '',
    phone: clean((phones.find(t => t.use === 'mobile') || phones.find(t => t.use === 'home') || phones[0])?.value),
    email: clean(telecom('email')[0]?.value),
    street: clean((a.line || []).join(', ')), city: clean(a.city), state, zip: clean(a.postalCode),
  };
}

const words = s => norm(s).split(/[^\p{L}]+/u).filter(w => w.length > 1);

/** False when the MyChart record looks like it belongs to somebody else. */
export function looksLikeSamePerson(person, recipient) {
  if (person.birthdate && recipient.birthdate) return person.birthdate === recipient.birthdate;
  const theirs = words(recipient.name);
  return words(person.name).some(w => theirs.includes(w));
}

const EVERY = { '1/1/d': 'Once daily', '2/1/d': 'Twice daily', '3/1/d': 'Three times daily', '1/1/wk': 'Weekly', '1/24/h': 'Once daily', '1/12/h': 'Twice daily', '1/8/h': 'Three times daily' };
const WHEN  = { HS: 'Every bedtime', MORN: 'Every morning', EVE: 'Every evening' };

function toMedication(m) {
  const held = m.medicationReference?.reference?.startsWith('#')
    ? (m.contained || []).find(c => `#${c.id}` === m.medicationReference.reference) : null;
  const name = clean(m.medicationReference?.display) || concept(m.medicationCodeableConcept) || concept(held?.code);
  const how  = m.dosageInstruction || [];
  // A dose that changes over time can't be one dosage and frequency: its
  // instructions are kept word for word in the notes instead.
  const one  = how.length === 1 ? how[0] : null;
  const dose = (one?.doseAndRate || []).find(d => d.doseQuantity?.value != null && codes(d.type).includes('ordered'))
    || (one?.doseAndRate || []).find(d => d.doseQuantity?.value != null);
  const r = one?.timing?.repeat;
  const exact = r && !r.frequencyMax && !r.periodMax && !(r.dayOfWeek || []).length;
  const frequency = !one ? ''
    : one.asNeededBoolean || one.asNeededCodeableConcept ? 'As needed'
    : (exact && r.when?.length === 1 && (!r.period || (r.period === 1 && r.periodUnit === 'd')) && WHEN[r.when[0]])
      || (exact && !r.when?.length && EVERY[`${r.frequency || 1}/${r.period}/${r.periodUnit}`])
      || concept(one.timing?.code);
  return {
    epicId: m.id, name, frequency,
    dosage: dose ? clean(`${dose.doseQuantity.value} ${dose.doseQuantity.unit || ''}`) : '',
    prescribingDoctor: clean(m.requester?.display),
    notes: unique(how.map(d => clean(d.patientInstruction || d.text)), norm).join('; '),
  };
}

// Only exact synonyms, so "Chronic kidney disease, stage 3" keeps its detail.
// Aiden's own names are what its care guidance goes by.
const SAME_CONDITION = [
  [/^(essential|primary|benign essential)?\s*(\(primary\) )?hypertension$|^high blood pressure$/, 'Hypertension'],
  [/^(type (2|ii) diabetes( mellitus)?|diabetes mellitus,? type (2|ii))$/, 'Diabetes (Type 2)'],
  [/^(type (1|i) diabetes( mellitus)?|diabetes mellitus,? type (1|i))$/, 'Diabetes (Type 1)'],
  [/^(hyperlipidemia|hypercholesterolemia|high cholesterol)$/, 'High Cholesterol'],
  [/^(copd|chronic obstructive pulmonary disease)( \(copd\))?$/, 'COPD'],
  [/^(chf|congestive heart failure)( \(chf\))?$/, 'Congestive Heart Failure'],
  [/^(gerd|gastroesophageal reflux disease)( \(gerd\))?$/, 'GERD / Acid Reflux'],
  [/^(alzheimer'?s disease|alzheimer'?s)$/, "Alzheimer's Disease"],
  [/^(parkinson'?s disease|parkinson'?s)$/, "Parkinson's Disease"],
  [/^atrial fibrillation$/, 'Atrial Fibrillation'],
  [/^osteoarthritis$/, 'Osteoarthritis'], [/^osteoporosis$/, 'Osteoporosis'], [/^dementia$/, 'Dementia'],
  [/^asthma$/, 'Asthma'], [/^hypothyroidism$/, 'Hypothyroidism'],
];
export const conditionName = raw => SAME_CONDITION.find(([re]) => re.test(norm(raw).replace(/’/g, "'")))?.[1] || clean(raw);

function toAllergy(a) {
  const name = concept(a.code);
  if (!name || /^(no known|nka\b|nkda\b|not on file|no active)/i.test(name) || codes(a.code).includes('716186003')) return null;
  const reactions = unique((a.reaction || []).flatMap(r => (r.manifestation || []).map(concept)), norm);
  return { name, text: reactions.length ? `${name} (${reactions.join(', ').toLowerCase()})` : name };
}

function toCard(c) {
  const insurer = clean(c.payor?.[0]?.display);
  const classOf = type => (c.class || []).find(x => codes(x.type).includes(type));
  if (!insurer) return null;
  return {
    ...emptyCard(), insurer, planName: clean(classOf('plan')?.name), planType: concept(c.type),
    memberId: clean((c.identifier || []).find(i => codes(i.type).includes('MB'))?.value || c.subscriberId),
    groupNumber: clean(classOf('group')?.value),
  };
}

const time12 = d => `${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${d.getHours() < 12 ? 'AM' : 'PM'}`;

function toAppointment(a) {
  const at = a.start ? new Date(a.start) : null;
  if (!at || Number.isNaN(+at)) return null;
  const actor = type => clean((a.participant || []).find(p => p.actor?.reference?.includes(`${type}/`))?.actor.display);
  const doctor = actor('Practitioner');
  return {
    epicId: a.id, date: isoDate(at), time: time12(at), doctor, location: actor('Location'),
    title: clean(a.description) || concept(a.appointmentType) || concept(a.serviceType?.[0]) || (doctor ? `With ${doctor}` : 'Appointment'),
  };
}

// ── What could be added ───────────────────────────────────────────────────────
const LATIN = s => norm(s).split(/[^a-z]+/).filter(w => w.length > 3);
const alike = (a, b) => { const [x, y] = [LATIN(a), LATIN(b)]; return !!x.length && !!y.length && (y.includes(x[0]) || x.includes(y[0])); };
const details = list => list.filter(Boolean).join(' · ');

/**
 * Compares a MyChart record with what Aiden already has. `recipient` is null for
 * someone new. Each item has { id, label, detail, note, checked, op }, where
 * `op` says what to save. Anything that would replace what a person typed, or
 * that may be a duplicate, starts unticked.
 */
export function epicPlan({ records, recipient, medications = [], doctors = [], appointments = [], epicKey }) {
  const rid = recipient?.id;
  const sections = [];
  let already = 0;
  const section = (id, title, items) => { if (items.length) sections.push({ id, title, items }); };
  const person = epicPerson(records.patient);

  // Contact details (name, date of birth and sex are handled separately)
  const mineAddr = addressParts(recipient || {});
  const has = { ...(recipient || {}), address: formatAddress(mineAddr) };
  const offers = [
    ['phone', 'Phone', person.phone, { phone: person.phone }, s => (s || '').replace(/\D/g, '').slice(-10)],
    ['email', 'Email', person.email, { email: person.email }, norm],
    ['address', 'Address', person.city || person.zip ? formatAddress(person) : '', addressRecord(person), norm],
  ];
  const info = [];
  for (const [id, label, value, fields, key] of offers) {
    if (!value) continue;
    if (has[id] && key(has[id]) === key(value)) { already++; continue; }
    info.push({ id, label: `${label}: ${value}`, note: has[id] ? `Replaces ${has[id]}` : '', checked: !has[id], op: { type: 'fields', fields } });
  }
  if (recipient) {
    if (!recipient.birthdate && person.birthdate) info.push({ id: 'dob', label: `Date of birth: ${person.birthdate}`, checked: true, op: { type: 'fields', fields: { birthdate: person.birthdate } } });
    if (!recipient.sex && person.sex) info.push({ id: 'sex', label: `Sex: ${person.sex === 'female' ? 'Female' : 'Male'}`, checked: true, op: { type: 'fields', fields: { sex: person.sex } } });
  }
  section('info', 'Contact details', info);

  // Medications
  const myMeds = medications.filter(m => rid && m.recipientId === rid);
  const taking = myMeds.filter(m => m.active !== false);
  const theirs = (records.medications || [])
    .filter(m => !wrong(m) && m.status === 'active' && m.intent !== 'proposal' && !m.doNotPerform && !(m.category || []).some(c => codes(c).includes('inpatient')))
    .map(toMedication).filter(m => m.name);
  // The same medicine prescribed twice the same way is listed once
  const meds = unique(theirs, m => [m.name, m.dosage, m.frequency, m.notes].map(norm).join('|'));
  const named = new Set(); // one record in Aiden is never matched to two prescriptions
  const medItems = meds.flatMap(m => {
    const same = taking.find(x => x.epicId === m.epicId && !named.has(x.id)) || taking.find(x => norm(x.name) === norm(m.name) && !named.has(x.id));
    const { name, dosage, frequency, prescribingDoctor, notes, epicId } = m;
    const detail = details([dosage, frequency]);
    if (same) {
      named.add(same.id);
      // Only what MyChart states can differ: a blank there isn't a change
      const changes = Object.fromEntries(Object.entries({ dosage, frequency }).filter(([k, v]) => v && norm(v) !== norm(same[k])));
      const newSteps = !detail && notes && !norm(same.notes).includes(norm(notes));
      if (!Object.keys(changes).length && !newSteps) { already++; return []; }
      // New instructions take the place of MyChart's earlier ones, not of anything typed by hand
      const merged = same.epicNotes && same.notes?.includes(same.epicNotes)
        ? same.notes.replace(same.epicNotes, () => notes) : [...new Set([same.notes, notes].filter(Boolean))].join('; ');
      if (notes) Object.assign(changes, { notes: merged, epicNotes: notes });
      return [{ id: `med-${epicId}`, label: name, detail: detail || notes, checked: false,
        note: `Aiden has ${details([same.dosage, same.frequency]) || 'no dosage'}. Check the box to replace it.`,
        op: { type: 'update', col: 'medications', id: same.id, data: { ...changes, epicId, epicKey } } }];
    }
    const near = myMeds.find(x => alike(x.name, name));
    return [{ id: `med-${epicId}`, label: name, detail: details([detail, notes && norm(notes) !== norm(detail) ? notes : '']), checked: !near,
      note: near ? (near.active === false
        ? `${near.name} is marked as stopped in Aiden.`
        : `May be the same as ${details([near.name, near.dosage])}, which is already in Aiden.`) : '',
      // No times: MyChart doesn't say when, and a guess could become a reminder
      op: { type: 'add', col: 'medications', data: { name, dosage, frequency, times: [], prescribingDoctor, notes, epicNotes: notes, refillDate: '', active: true, source: 'epic_fhir', epicId, epicKey } } }];
  });
  section('medications', 'Medications', medItems);
  const notListed = records.medications
    ? taking.filter(m => m.epicKey === epicKey && !named.has(m.id) && !theirs.some(t => t.epicId === m.epicId)).map(m => m.name) : [];

  // Allergies and conditions: plain lists on the profile
  const listItems = (field, entries) => entries.flatMap(({ name, text }) => {
    const bare = s => norm(s).replace(/\s*\(.*\)$/, '');
    if ((recipient?.[field] || []).some(x => norm(x) === norm(text) || norm(x) === norm(name) || bare(x) === norm(name) || (field === 'conditions' && norm(conditionName(x)) === norm(text)))) { already++; return []; }
    return [{ id: `${field}-${norm(text)}`, label: text, checked: true, op: { type: 'list', field, value: text } }];
  });
  section('allergies', 'Allergies', listItems('allergies',
    unique((records.allergies || []).filter(a => !wrong(a) && current(a)).map(toAllergy).filter(Boolean), a => norm(a.name))));
  section('conditions', 'Conditions', listItems('conditions',
    unique((records.conditions || []).filter(c => !wrong(c) && current(c)).map(c => conditionName(concept(c.code))).filter(Boolean), norm).map(name => ({ name, text: name }))));

  // Insurance
  const cards = recipient?.insuranceCards || [];
  section('insurance', 'Insurance', unique((records.coverage || []).filter(c => !wrong(c) && (!c.status || c.status === 'active')).map(toCard).filter(Boolean), c => norm(`${cardTitle(c)}|${c.memberId}`)).flatMap(card => {
    const near = cards.find(c => (card.memberId && norm(c.memberId) === norm(card.memberId)) || norm(cardTitle(c)) === norm(cardTitle(card)));
    if (near) { already++; return []; }
    return [{ id: `card-${norm(cardTitle(card))}-${card.memberId}`, label: cardTitle(card), checked: true,
      detail: details([card.memberId && `Member ID ${card.memberId}`, card.groupNumber && `Group ${card.groupNumber}`]), op: { type: 'card', card } }];
  }));

  // Care team: their own doctor first, then whoever prescribes for them
  const prescribers = theirs.filter(m => m.prescribingDoctor).map(m => ({ name: m.prescribingDoctor, role: 'Doctor', specialty: '', detail: `Prescribed ${m.name}`, checked: false }));
  const own = (records.patient.generalPractitioner || []).filter(g => g.display).map(g => ({ name: clean(g.display), role: 'Doctor', specialty: 'Primary care', detail: 'Primary care', checked: true }));
  section('team', 'Care team', unique([...own, ...prescribers], d => physicianKey(d.name)).flatMap(({ detail, checked, ...d }) => {
    const known = doctors.find(x => physicianKey(x.name) === physicianKey(d.name));
    if (known && rid && memberAppliesTo(known, rid)) { already++; return []; }
    if (known && !memberRecipientIds(known).length) { already++; return []; } // shared with everyone
    return [{ id: `doc-${physicianKey(d.name)}`, label: d.name, detail, checked,
      note: known ? 'Already on your care team for someone else.' : '',
      op: known ? { type: 'share', id: known.id, ids: memberRecipientIds(known) } : { type: 'add', col: 'doctors', data: { phone: '', address: '', notes: '', ...d } } }];
  }));

  // Appointments: ones brought in earlier follow MyChart
  const fromHere = appointments.filter(a => a.epicKey === epicKey && a.date >= todayISO());
  const isOff = a => ['cancelled', 'noshow', 'entered-in-error', 'waitlist', 'proposed', 'fulfilled'].includes(a.status);
  const visits = unique((records.appointments || []).filter(a => !isOff(a)).map(toAppointment).filter(a => a && a.date >= todayISO()), a => a.epicId);
  const when = a => details([new Date(`${a.date}T12:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }), a.time]);
  const apptItems = visits.flatMap(({ epicId, ...a }) => {
    const mine = appointments.find(x => x.epicKey === epicKey && x.epicId === epicId);
    const data = { ...a, notes: '', source: 'epic_fhir', epicId, epicKey };
    if (mine) {
      if (mine.date === a.date && clock(mine.time) === clock(a.time)) { already++; return []; }
      return [{ id: `appt-${epicId}`, label: a.title, detail: when(a), note: `Was ${when(mine)}`, checked: true, op: { type: 'update', col: 'appointments', id: mine.id, data: { date: a.date, time: a.time } } }];
    }
    const near = appointments.find(x => rid && x.recipientId === rid && x.date === a.date && clock(x.time) === clock(a.time));
    return [{ id: `appt-${epicId}`, label: a.title, detail: details([when(a), a.location]), checked: !near, note: near ? `You already have "${near.title}" then.` : '', op: { type: 'add', col: 'appointments', data } }];
  });
  if (records.appointments) fromHere.filter(a => !visits.some(v => v.epicId === a.epicId)).forEach(a => apptItems.push({
    id: `gone-${a.id}`, label: `Remove ${a.title}`, detail: when(a), note: 'No longer in MyChart.', checked: true, op: { type: 'delete', col: 'appointments', id: a.id },
  }));
  section('appointments', 'Upcoming appointments', apptItems);

  return { person, sections, already, notListed, missing: records.missing };
}

// '2:30 PM', '02:30 PM' and '14:30' are the same time
function clock(t) {
  const m = /^(\d{1,2}):(\d{2})\s*([AP]M)?/i.exec(String(t || '').replace(/\u202f/g, ' '));
  if (!m) return '';
  return `${m[3] ? (m[1] % 12) + (/pm/i.test(m[3]) ? 12 : 0) : +m[1]}:${m[2]}`;
}

/** Care team fields for one person, keeping whoever they already look after. */
export const shareWith = (ids, rid) => sharingFields(false, [...ids, rid]);
