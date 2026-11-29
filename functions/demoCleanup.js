// ─── Old demo data detection ──────────────────────────────────────────────────
// Earlier versions of Aiden copied sample data into every new account. These
// are the exact values both generations used; a record only counts as demo
// data when its identifying fields match exactly.

// Gen A (web Apr–May 2026, early mobile) and Gen B (web Oct 21–Nov 29 2026)
const DEMO_RECIPIENTS = [
  { name: 'Margaret Chen',     nickname: 'Mom' },
  { name: 'Thomas Chen',       nickname: 'Tommy' },
  { name: 'Margaret Thompson', nickname: 'Mom' },
  { name: 'Robert Thompson',   nickname: 'Dad' },
];

const DEMO_DOCTORS = [
  { name: 'Dr. Sarah Kim',      phone: '(555) 200-1000' },
  { name: 'Dr. Robert Lee',     phone: '(555) 200-2000' },
  { name: 'Dr. Angela Torres',  phone: '(555) 200-3000' },
  { name: 'Dr. James Park',     phone: '(555) 200-4000' },
  { name: 'Dr. Susan Park',     phone: '(555) 440-1200' },
  { name: 'Dr. Kevin Chen',     phone: '(555) 318-7700' },
  { name: 'Dr. James Whitmore', phone: '(555) 502-9100' },
  { name: 'Dr. Anita Bhatt',    phone: '(555) 502-9220' },
];

const DEMO_APPOINTMENTS = [
  { title: 'Cardiology Follow-up',         doctor: 'Dr. Robert Lee' },
  { title: 'Day Program – Music Therapy',  doctor: '' },
  { title: 'Annual Physical',              doctor: 'Dr. Sarah Kim' },
  { title: 'Neurologist Check-in',         doctor: 'Dr. James Park' },
  { title: 'Memory Care Assessment',       doctor: 'Dr. Angela Torres' },
  { title: 'Endocrinology Follow-up',      doctor: 'Dr. Kevin Chen' },
  { title: 'Cardiology Check-up',          doctor: 'Dr. James Whitmore' },
  { title: 'Annual Physical',              doctor: 'Dr. Susan Park' },
  { title: 'Pulmonology Review',           doctor: 'Dr. Anita Bhatt' },
];

// Same eight to-dos in both generations (title → original note)
const DEMO_TODOS = {
  "Will (ensure it's notarized)":         'Notarized March 2025',
  'Advanced Directive / Living Will':     'On file at City Medical Center',
  'HIPAA Authorization Forms':            '',
  'Healthcare Proxy Designation':         '',
  'Durable Power of Attorney':            '',
  'Access to Financial Accounts':         'Need to be added to bank accounts',
  'Social Security Beneficiary Update':   '',
  'Long-term Care Insurance Review':      '',
};
// A to-do only counts as demo when the account has most of the demo set —
// so someone who typed "HIPAA Authorization Forms" themselves keeps it.
const MIN_DEMO_TODO_TITLES = 5;

const s = v => (v == null ? '' : String(v)).trim();

function isDemoRecipient(r) {
  return DEMO_RECIPIENTS.some(d => s(r.name) === d.name && s(r.nickname) === d.nickname);
}
function isDemoDoctor(d) {
  return DEMO_DOCTORS.some(x => s(d.name) === x.name && s(d.phone) === x.phone);
}
function isDemoAppointment(a) {
  return DEMO_APPOINTMENTS.some(x => s(a.title) === x.title && s(a.doctor) === x.doctor);
}
function looksLikeDemoTodo(l) {
  return Object.prototype.hasOwnProperty.call(DEMO_TODOS, s(l.title)) && s(l.note) === DEMO_TODOS[s(l.title)];
}

/**
 * Given one account's data ({ recipients, doctors, appointments, logistics,
 * careChanges, medications } — arrays of { id, ...fields }), returns the ids
 * of demo records to delete, plus a count of the person's own records that
 * point at a demo recipient (kept).
 */
function findDemoData(data) {
  const recipients   = (data.recipients   || []).filter(isDemoRecipient);
  const doctors      = (data.doctors      || []).filter(isDemoDoctor);
  const appointments = (data.appointments || []).filter(isDemoAppointment);
  const todoCandidates = (data.logistics || []).filter(looksLikeDemoTodo);
  const distinctTitles = new Set(todoCandidates.map(l => s(l.title)));
  const logistics = distinctTitles.size >= MIN_DEMO_TODO_TITLES ? todoCandidates : [];

  const demoRecipientIds = new Set(recipients.flatMap(r => [String(r.id), r._localId != null ? String(r._localId) : null]).filter(Boolean));
  const deleting = new Set([...doctors, ...appointments, ...logistics].map(x => x.id));
  const linkedKept = ['doctors', 'appointments', 'logistics', 'careChanges', 'medications']
    .flatMap(col => (data[col] || []).filter(x => !deleting.has(x.id) && x.recipientId != null && demoRecipientIds.has(String(x.recipientId))));

  return {
    recipients:   recipients.map(r => r.id),
    doctors:      doctors.map(d => d.id),
    appointments: appointments.map(a => a.id),
    logistics:    logistics.map(l => l.id),
    linkedKept:   linkedKept.length,
  };
}

module.exports = { findDemoData, DEMO_RECIPIENTS, DEMO_DOCTORS, DEMO_APPOINTMENTS, DEMO_TODOS };
