const functions = require('firebase-functions');
const admin = require('firebase-admin');
const { Resend } = require('resend');
const Anthropic = require('@anthropic-ai/sdk');
const insuranceCard = require('./insuranceCard');

admin.initializeApp();

// ── Helpers ────────────────────────────────────────────────────────────────────
function dateStr(d) {
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}
function addDays(d, n) {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
}
function fmtDate(ds) {
  const [y, m, day] = ds.split('-').map(Number);
  return new Date(y, m - 1, day).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
}
function normalizePhone(phone) {
  const digits = phone.replace(/\D/g, '');
  if (phone.startsWith('+')) return '+' + digits;
  if (digits.length === 10) return '+1' + digits;
  return '+' + digits;
}

// Per-user send throttle. State lives in _rateLimits/{uid} (Admin SDK only;
// no client rule matches it, so clients can't read or reset it).
async function checkRateLimit(uid, key, max, windowMs, message = 'Too many emails sent recently. Please try again later.') {
  const ref = admin.firestore().doc(`_rateLimits/${uid}`);
  const now = Date.now();
  const allowed = await admin.firestore().runTransaction(async tx => {
    const snap = await tx.get(ref);
    const recent = ((snap.exists && snap.get(key)) || []).filter(t => now - t < windowMs);
    if (recent.length >= max) return false;
    tx.set(ref, { [key]: [...recent, now] }, { merge: true });
    return true;
  });
  if (!allowed) {
    throw new functions.https.HttpsError('resource-exhausted', message);
  }
}
// Every account needs a verified email. Only sendVerificationEmail and
// deleteAccount skip this, so an unverified person can verify or leave.
async function requireVerifiedUser(context) {
  if (!context.auth) throw new functions.https.HttpsError('unauthenticated', 'Login required');
  if (context.auth.token.email_verified !== true) {
    throw new functions.https.HttpsError('permission-denied', 'Please verify your email first.');
  }
  await requireActiveAccount(context.auth.uid);
}
// Refuses accounts an Aiden admin has disabled. Checked against the profile, not
// just the sign-in account: a sign-in token keeps working for up to an hour
// after the account is disabled.
async function requireActiveAccount(uid) {
  const snap = await admin.firestore().doc(`users/${uid}`).get();
  if (snap.exists && snap.get('status') === 'disabled') {
    throw new functions.https.HttpsError('permission-denied', 'account-disabled');
  }
}
// Nothing about a person is sent to the AI service (Anthropic) until they have
// agreed to it in the app. Keep the version the same as AI_VERSION in the apps'
// consent.js, and raise both when what is sent, or to whom, changes.
const AI_CONSENT_VERSION = '2026-12-31';
async function requireAiConsent(context) {
  await requireVerifiedUser(context);
  const snap = await admin.firestore().doc(`users/${context.auth.uid}`).get();
  if (snap.get('aiConsent.version') !== AI_CONSENT_VERSION) {
    throw new functions.https.HttpsError('failed-precondition', "Aiden's AI features are off for your account. Update Aiden if you need to, then turn them on in Account.");
  }
}
// The person's own date (YYYY-MM-DD), sent by the app. The server runs on UTC,
// where it is already tomorrow during a US evening. Falls back to US Eastern.
function localDate(sent) {
  const near = /^\d{4}-\d{2}-\d{2}$/.test(sent) && Math.abs(Date.parse(sent) - Date.now()) < 2 * 86400000;
  return near ? sent : new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
}
function cleanHeader(str, max = 120) {
  return String(str || '').replace(/[\r\n]+/g, ' ').trim().slice(0, max);
}

// Fills in whatever a users/{uid} profile is missing (uid, email, role,
// status, createdAt, and name when one is known) and never changes a value
// that is already there. role and status are only added when the field is
// absent, so an admin stays admin and a disabled account stays disabled.
// The security rules only let a client set role/status when it creates the
// document, so a client merge write that created the document first leaves
// it without them for good; this is the server-side repair.
// Does nothing for a uid with no Auth account (no profile for a deleted user).
async function completeProfile(uid, { name = '' } = {}) {
  let authUser;
  try {
    authUser = await admin.auth().getUser(uid);
  } catch (e) {
    if (e.code === 'auth/user-not-found') return { completed: false, added: [] };
    throw e;
  }
  const fs  = admin.firestore();
  const ref = fs.doc(`users/${uid}`);
  const cleanName = s => String(s || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 100);
  const blank = v => v === undefined || v === null || v === '';
  return fs.runTransaction(async tx => {
    const snap = await tx.get(ref);
    const cur  = snap.exists ? snap.data() : {};
    const add  = {};
    if (blank(cur.uid)) add.uid = uid;
    if (blank(cur.email) && authUser.email) add.email = authUser.email;
    if (!('role' in cur))   add.role = 'user';
    if (!('status' in cur)) add.status = 'active';
    if (blank(cur.createdAt)) {
      const created = new Date(authUser.metadata.creationTime);
      add.createdAt = isNaN(created) ? admin.firestore.FieldValue.serverTimestamp() : admin.firestore.Timestamp.fromDate(created);
    }
    const knownName = cleanName(name) || cleanName(authUser.displayName);
    if (blank(cur.name) && knownName) add.name = knownName;
    if (Object.keys(add).length) tx.set(ref, add, { merge: true });
    return { completed: true, added: Object.keys(add) };
  });
}

// Caller must be a verified Aiden admin (role read from their own profile)
async function requireAdmin(context) {
  await requireVerifiedUser(context);
  const caller = await admin.firestore().doc(`users/${context.auth.uid}`).get();
  if (!caller.exists || caller.get('role') !== 'admin') {
    throw new functions.https.HttpsError('permission-denied', 'Admins only');
  }
}

// Delete an organization with every record, chat, invite, shared link and file in it, and move
// its people back to personal accounts. The team goes first so nobody can add
// anything meanwhile; the owner and the organization go last, so if a step
// fails the owner still has it and can run this again.
async function deleteOrganization(orgId, ownerUid) {
  const fs     = admin.firestore();
  const orgRef = fs.doc(`organizations/${orgId}`);
  const leave  = async (uids, andOrg = false) => {
    for (let i = 0; i < uids.length; i += 200) {
      const chunk = uids.slice(i, i + 200);
      const users = await fs.getAll(...chunk.map(id => fs.doc(`users/${id}`)));
      const batch = fs.batch();
      chunk.forEach(id => batch.delete(orgRef.collection('members').doc(id)));
      users.filter(u => u.exists && u.get('orgId') === orgId).forEach(u => batch.update(u.ref, {
        orgId: null, orgRole: null, ...(u.id === ownerUid ? { plan: 'personal' } : {}),
      }));
      if (andOrg) batch.delete(orgRef);
      await batch.commit();
    }
  };

  const members = await orgRef.collection('members').get();
  await leave(members.docs.map(d => d.id).filter(id => id !== ownerUid));
  // Kept outside the organization: invites, and links to residents' medication lists
  for (const name of ['orgInvites', 'shareLinks']) {
    const found = await fs.collection(name).where('orgId', '==', orgId).get();
    for (let i = 0; i < found.docs.length; i += 400) {
      const batch = fs.batch();
      found.docs.slice(i, i + 400).forEach(d => batch.delete(d.ref));
      await batch.commit();
    }
  }
  await admin.storage().bucket().deleteFiles({ prefix: `organizations/${orgId}/` });
  for (const col of await orgRef.listCollections()) {
    if (col.id !== 'members') await fs.recursiveDelete(col);
  }
  await leave([ownerUid], true);
}

// Removes one account and everything that belongs to it: org membership (or
// the whole org if they are its only member and owner), medication share
// links, the profile and every subcollection, uploaded files, and the Auth
// account. Each step tolerates the thing already being gone, so it works for
// a profile without an Auth account, for records without a profile, and when
// re-run after a partial failure. Refuses, before deleting anything, when the
// account owns an org that still has other members.
async function deleteUserEverything(uid) {
  const fs      = admin.firestore();
  const userRef = fs.doc(`users/${uid}`);
  const profile = (await userRef.get()).data() || {};

  // Orgs this account belongs to: the one on the profile, plus any it owns
  // (found even when the profile is missing)
  const orgIds = new Set();
  if (profile.orgId) orgIds.add(profile.orgId);
  (await fs.collection('organizations').where('ownerId', '==', uid).get()).docs.forEach(d => orgIds.add(d.id));

  const plan = [];
  for (const orgId of orgIds) {
    const orgRef  = fs.doc(`organizations/${orgId}`);
    const [orgSnap, members] = await Promise.all([orgRef.get(), orgRef.collection('members').get()]);
    const me      = members.docs.find(d => d.id === uid);
    const isOwner = (me && me.get('role') === 'owner') || (orgSnap.exists && orgSnap.get('ownerId') === uid);
    const others  = members.docs.filter(d => d.id !== uid).length;
    if (isOwner && others > 0) {
      throw new functions.https.HttpsError('failed-precondition', 'org-owner-with-members');
    }
    plan.push({ orgId, orgRef, me, isOwner });
  }

  for (const { orgId, orgRef, me, isOwner } of plan) {
    if (isOwner) {
      await deleteOrganization(orgId, uid);
    } else if (me) {
      await me.ref.delete();
    }
  }

  // Medication share links and helper links they created
  for (const name of ['shareLinks', 'helpLinks']) {
    const links = await fs.collection(name).where('ownerUid', '==', uid).get();
    for (let i = 0; i < links.docs.length; i += 400) {
      const batch = fs.batch();
      links.docs.slice(i, i + 400).forEach(d => batch.delete(d.ref));
      await batch.commit();
    }
  }

  // Profile + every subcollection (also when the profile document itself is
  // missing), then uploaded files, then the sign-in account
  await fs.recursiveDelete(userRef);
  await admin.storage().bucket().deleteFiles({ prefix: `users/${uid}/` });
  let authDeleted = true;
  try {
    await admin.auth().deleteUser(uid);
  } catch (e) {
    if (e.code !== 'auth/user-not-found') throw e;
    authDeleted = false;
  }
  return { authDeleted };
}

// ── Signup notification ────────────────────────────────────────────────────────
exports.onUserSignup = functions
  .runWith({ secrets: ['RESEND_API_KEY'] })
  .auth.user().onCreate(async (user) => {
    const resend = new Resend(process.env.RESEND_API_KEY);
    const signupTime = new Date(user.metadata.creationTime).toLocaleString('en-US', {
      timeZone: 'America/New_York', dateStyle: 'long', timeStyle: 'short',
    });
    const { error: signupErr } = await resend.emails.send({
      from: 'Aiden <noreply@aidencare.co>',
      to: 'info@aidencare.co',
      subject: 'New Aiden signup',
      html: `
        <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto; padding: 32px 24px;">
          <h2 style="color: #904848; margin-bottom: 8px;">New signup 🎉</h2>
          <p style="color: #444; margin: 0 0 20px;">A new user just created an Aiden account.</p>
          <table style="width: 100%; border-collapse: collapse; font-size: 14px;">
            <tr><td style="padding: 8px 0; color: #888; width: 100px;">Email</td><td style="padding: 8px 0; color: #222; font-weight: 600;">${escapeHtml(user.email || '—')}</td></tr>
            <tr><td style="padding: 8px 0; color: #888;">Name</td><td style="padding: 8px 0; color: #222; font-weight: 600;">${escapeHtml(user.displayName || '—')}</td></tr>
            <tr><td style="padding: 8px 0; color: #888;">UID</td><td style="padding: 8px 0; color: #666; font-family: monospace; font-size: 12px;">${user.uid}</td></tr>
            <tr><td style="padding: 8px 0; color: #888;">Signed up</td><td style="padding: 8px 0; color: #222;">${signupTime} ET</td></tr>
            <tr><td style="padding: 8px 0; color: #888;">Provider</td><td style="padding: 8px 0; color: #222;">${user.providerData?.[0]?.providerId || 'email/password'}</td></tr>
          </table>
        </div>
      `,
    });
    if (signupErr) console.error('Resend error (signup notification):', signupErr);
    else console.log(`Signup notification sent for ${user.email}`);
  });

// ── Appointment reminders (runs daily at 9 AM ET) ──────────────────────────────
exports.scheduledReminders = functions
  .runWith({ secrets: ['RESEND_API_KEY', 'TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_PHONE_NUMBER'] })
  .pubsub.schedule('every day 09:00')
  .timeZone('America/New_York')
  .onRun(async () => {
    const today = new Date();
    const in7   = dateStr(addDays(today, 7));
    const in1   = dateStr(addDays(today, 1));

    const resend = new Resend(process.env.RESEND_API_KEY);
    const twilioSid   = process.env.TWILIO_ACCOUNT_SID;
    const twilioToken = process.env.TWILIO_AUTH_TOKEN;
    const twilioFrom  = process.env.TWILIO_PHONE_NUMBER;
    const twilio = twilioSid && twilioToken
      ? require('twilio')(twilioSid, twilioToken)
      : null;

    let pageToken;
    do {
      const result = await admin.auth().listUsers(1000, pageToken);
      for (const userRecord of result.users) {
        try {
          await sendRemindersForUser(userRecord, in7, in1, resend, twilio, twilioFrom);
        } catch (e) {
          console.error(`Reminder failed for ${userRecord.uid}:`, e.message);
        }
      }
      pageToken = result.pageToken;
    } while (pageToken);

    console.log(`Reminder run complete for ${in1} (1-day) and ${in7} (7-day)`);
  });

async function sendRemindersForUser(userRecord, in7, in1, resend, twilio, twilioFrom) {
  const userDoc = await admin.firestore().doc(`users/${userRecord.uid}`).get();
  const prefs = userDoc.data() || {};
  if (userRecord.disabled || prefs.status === 'disabled') return;

  // The mobile app used to save this choice under notifPrefs or reminderMethods.
  // Someone who turned email off there, and hasn't chosen since, stays off.
  const older = prefs.notifPrefs?.appointments?.email
    ?? (Array.isArray(prefs.reminderMethods) && prefs.reminderMethods.length ? prefs.reminderMethods.includes('email') : undefined);
  const wantsEmail = (prefs.notifEmail ?? older) !== false; // default true
  const wantsSms   = prefs.notifSms === true && prefs.notifPhone;
  if (!wantsEmail && !wantsSms) return;

  const apptSnap = await admin.firestore()
    .collection(`users/${userRecord.uid}/appointments`)
    .get();
  const appointments = apptSnap.docs.map(d => ({ id: d.id, ...d.data() }));

  const recSnap = await admin.firestore()
    .collection(`users/${userRecord.uid}/recipients`)
    .get();
  const recipientMap = {};
  recSnap.docs.forEach(d => { recipientMap[d.id] = d.data().name || d.data().nickname || 'your care recipient'; });

  for (const appt of appointments) {
    if (appt.status === 'cancelled' || appt.reminders === false) continue;
    const daysOut = appt.date === in7 ? 7 : appt.date === in1 ? 1 : null;
    if (!daysOut) continue;

    const label = daysOut === 7 ? 'in 1 week' : 'tomorrow';

    // Reminders are deliberately generic: no title, provider, location, date or
    // resident name. Resend and Twilio have no BAA, so nothing that describes a
    // person's care may leave in these messages. The details live in Aiden.
    if (wantsEmail) {
      const { error: reminderErr } = await resend.emails.send({
        from: 'Aiden <reminders@aidencare.co>',
        to: userRecord.email,
        subject: `You have an appointment ${label}`,
        html: buildReminderEmail({ label }),
      });
      if (reminderErr) console.error('Resend error (reminder):', reminderErr);
    }

    if (wantsSms && twilio) {
      await twilio.messages.create({
        from: twilioFrom,
        to: normalizePhone(prefs.notifPhone),
        body: buildReminderSms({ label }),
      });
    }
  }
}

function buildReminderEmail({ label }) {
  return `
    <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto; padding: 32px 24px;">
      <p style="font-size: 12px; font-weight: 700; color: #c85c55; letter-spacing: 0.8px; text-transform: uppercase; margin-bottom: 8px;">Appointment reminder</p>
      <h2 style="color: #2c2018; font-size: 22px; margin: 0 0 6px;">You have an appointment ${label}</h2>
      <p style="color: #6b5c52; font-size: 15px; margin: 0 0 24px;">Open Aiden to see the details.</p>
      <a href="${APP_URL}/calendar" style="display:inline-block;background:#904848;color:#fff;text-decoration:none;padding:12px 24px;border-radius:10px;font-size:14px;font-weight:700;">Open Aiden</a>
      <p style="font-size: 12px; color: #a09080; margin: 24px 0 0;">Sent by <a href="https://aidencare.co" style="color: #c85c55; text-decoration: none;">Aiden</a> · Manage reminders in Account settings</p>
    </div>
  `;
}

function buildReminderSms({ label }) {
  return `Aiden: you have an appointment ${label}. Open Aiden for details.`;
}

// ── Chat tools ────────────────────────────────────────────────────────────────
const CHAT_TOOLS = [
  {
    name: 'create_appointment',
    description: 'Create a new appointment or medical visit for a care recipient. Use when the user asks to schedule, book, or add an appointment.',
    input_schema: {
      type: 'object',
      properties: {
        recipientId: { type: 'string', description: 'The number shown after "Person" for the care recipient, e.g. "1"' },
        title: { type: 'string', description: 'Title or description of the appointment, e.g. "Cardiology follow-up"' },
        date: { type: 'string', description: 'Date in YYYY-MM-DD format. Resolve relative dates like "next Tuesday" before calling.' },
        time: { type: 'string', description: 'Time in HH:MM 24-hour format (optional)' },
        doctor: { type: 'string', description: 'Doctor or provider name (optional)' },
        location: { type: 'string', description: 'Location or address (optional)' },
      },
      required: ['recipientId', 'title', 'date'],
    },
  },
  {
    name: 'create_logistic_item',
    description: 'Create a new to-do item or task for the caregiver. Use when the user asks to add a task, reminder, or action item.',
    input_schema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Title of the task, e.g. "Call Medicare about claim"' },
        note: { type: 'string', description: 'Additional notes or details (optional)' },
        recipientId: { type: 'string', description: 'The number shown after "Person" for the related care recipient, if applicable (optional)' },
      },
      required: ['title'],
    },
  },
  {
    name: 'create_care_change',
    description: 'Log a care change or health update for a care recipient. Use when the user describes a change in health status, medication, or living situation that should be recorded.',
    input_schema: {
      type: 'object',
      properties: {
        recipientId: { type: 'string', description: 'The number shown after "Person" for the care recipient, e.g. "1"' },
        type: { type: 'string', enum: ['health', 'medication', 'location', 'other'], description: 'Type of change' },
        title: { type: 'string', description: 'Short title describing the change' },
        date: { type: 'string', description: 'Date in YYYY-MM-DD format' },
        details: { type: 'string', description: 'Additional details about the change (optional)' },
      },
      required: ['recipientId', 'type', 'title', 'date'],
    },
  },
  {
    name: 'add_doctor',
    description: 'Add a new doctor or healthcare provider to a care recipient\'s care team.',
    input_schema: {
      type: 'object',
      properties: {
        recipientId: { type: 'string', description: 'The number shown after "Person" for the care recipient, e.g. "1"' },
        name: { type: 'string', description: 'Full name of the doctor or provider' },
        specialty: { type: 'string', description: 'Medical specialty (optional)' },
        phone: { type: 'string', description: 'Phone number (optional)' },
        address: { type: 'string', description: 'Office address (optional)' },
        notes: { type: 'string', description: 'Any additional notes (optional)' },
      },
      required: ['recipientId', 'name'],
    },
  },
];

const EMERGENCY_PATTERNS = [
  /chest\s*pain/i, /can'?t\s+breath/i, /not\s+breath/i, /trouble\s+breath/i,
  /stroke/i, /facial\s+droop/i, /arm\s+weakness/i, /slurred\s+speech/i,
  /collapsed/i, /unconscious/i, /unresponsive/i, /severe\s+bleed/i,
  /won'?t\s+wake/i, /not\s+waking/i, /can'?t\s+wake/i,
  /seizure/i, /overdos/i, /poisoning/i,
  /suicid/i, /kill\s+(my|him|her)self/i, /want\s+to\s+die/i, /end\s+(my|his|her)\s+life/i,
];

const CRISIS_PATTERNS = [
  /suicid/i, /kill\s+(my|him|her)self/i, /want\s+to\s+die/i, /end\s+(my|his|her)\s+life/i,
];

function serverCheckEmergency(text) {
  const isEmergency = EMERGENCY_PATTERNS.some(p => p.test(text));
  const isCrisis = CRISIS_PATTERNS.some(p => p.test(text));
  return { isEmergency, isCrisis };
}

function fmtDateShort(ds) {
  const [y, m, d] = ds.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

function fmtTime(ts) {
  const [h, min] = ts.split(':').map(Number);
  return `${h % 12 || 12}:${String(min).padStart(2, '0')}${h >= 12 ? 'pm' : 'am'}`;
}

function buildToolSummary(toolName, args, recipients) {
  const r = recipients.find(r => r.id === args.recipientId);
  const name = r?.nickname || r?.name?.split(' ')[0] || 'your care recipient';
  switch (toolName) {
    case 'create_appointment': {
      let s = `Schedule "${args.title}" for ${name} on ${fmtDateShort(args.date)}`;
      if (args.time) s += ` at ${fmtTime(args.time)}`;
      if (args.doctor) s += ` with ${args.doctor}`;
      if (args.location) s += ` at ${args.location}`;
      return s;
    }
    case 'create_logistic_item':
      return `Add "${args.title}" to your to-do list${args.note ? ` — ${args.note}` : ''}`;
    case 'create_care_change':
      return `Log a ${args.type} change for ${name}: "${args.title}"${args.details ? ` — ${args.details}` : ''}`;
    case 'add_doctor':
      return `Add ${args.name}${args.specialty ? ` (${args.specialty})` : ''} to ${name}'s care team`;
    default:
      return toolName.replace(/_/g, ' ');
  }
}

// ── Helpers: ask family or friends for a hand (see helpRequests.js) ───────────
const aiProfile = require('./aiProfile');
const help = require('./helpRequests')({
  fs: admin.firestore(),
  serverTimestamp: () => admin.firestore.FieldValue.serverTimestamp(),
  fail: (code, message) => { throw new functions.https.HttpsError(code, message); },
});
exports.createHelpRequest = functions.https.onCall(async (data, context) => {
  await requireVerifiedUser(context);
  await checkRateLimit(context.auth.uid, 'helpRequests', 30, 24 * 60 * 60 * 1000, 'You’ve sent a lot of requests today. Please try again tomorrow.');
  return help.create(context.auth.uid, data);
});
// No sign-in for these two: the link's random token is what grants access
exports.openHelpRequest   = functions.https.onCall(data => help.open(data));
exports.answerHelpRequest = functions.https.onCall(data => help.answer(data));

// ── Business beta ─────────────────────────────────────────────────────────────
// Tells the signed-in person whether they may see the Business upgrade. The list
// is BUSINESS_BETA_EMAILS in functions/.env (comma-separated, not in git). It is
// never returned or logged, and a missing list means nobody.
function inBusinessBeta(context) {
  return (process.env.BUSINESS_BETA_EMAILS || '')
    .split(',').map(e => e.trim().toLowerCase()).filter(Boolean)
    .includes(String(context.auth.token.email || '').toLowerCase());
}
exports.businessBetaAccess = functions.https.onCall(async (data, context) => {
  await requireVerifiedUser(context);
  return { allowed: inBusinessBeta(context) };
});

// The only way to start a business account. The security rules refuse it from
// the app, so hiding the button isn't what keeps the beta closed.
const ORG_TYPES = ['personal_care_home', 'assisted_living', 'skilled_nursing', 'home_care_agency', 'other'];
exports.createOrganization = functions.https.onCall(async (data, context) => {
  await requireVerifiedUser(context);
  const fail = (code, message) => { throw new functions.https.HttpsError(code, message); };
  if (!inBusinessBeta(context)) fail('permission-denied', "Business accounts aren't open yet.");
  const uid  = context.auth.uid;
  const name = typeof data?.name === 'string' ? data.name.trim() : '';
  if (!name || name.length > 120) fail('invalid-argument', 'Enter a name for your organization.');
  if (!ORG_TYPES.includes(data.type)) fail('invalid-argument', 'Choose a type of organization.');

  const fs      = admin.firestore();
  const userRef = fs.doc(`users/${uid}`);
  const orgRef  = fs.collection('organizations').doc();
  const now     = admin.firestore.FieldValue.serverTimestamp();
  await fs.runTransaction(async tx => {
    const profile = (await tx.get(userRef)).data() || {};
    if (typeof profile.orgId === 'string' && profile.orgId) {
      const member = await tx.get(fs.doc(`organizations/${profile.orgId.replace(/\//g, '')}/members/${uid}`));
      if (member.exists) fail('failed-precondition', 'You already belong to an organization.');
    }
    tx.set(orgRef, { name, type: data.type, ownerId: uid, plan: 'business', createdAt: now });
    tx.set(orgRef.collection('members').doc(uid), {
      uid, email: context.auth.token.email, name: profile.name || '', role: 'owner', addedAt: now, addedBy: uid,
    });
    tx.set(userRef, { orgId: orgRef.id, orgRole: 'owner', plan: 'business' }, { merge: true });
  });
  return { orgId: orgRef.id };
});

// The organization this person is working in, or null for a personal account.
// Decided by the member document, never by the (user-writable) profile alone.
async function currentOrgId(uid, profile) {
  const orgId = profile?.orgId;
  if (typeof orgId !== 'string' || !orgId || orgId.includes('/')) return null;
  const member = await admin.firestore().doc(`organizations/${orgId}/members/${uid}`).get();
  return member.exists ? orgId : null;
}

// ── Remove a care recipient (see deleteRecipient.js) ──────────────────────────
const removeRecipient = require('./deleteRecipient')({ fs: admin.firestore(), bucket: () => admin.storage().bucket() });
exports.deleteRecipient = functions
  .runWith({ timeoutSeconds: 300 })
  .https.onCall(async (data, context) => {
    await requireVerifiedUser(context);
    const uid = context.auth.uid;
    const recipientId = data?.recipientId;
    if (typeof recipientId !== 'string' || !recipientId || recipientId.includes('/') || recipientId.length > 128) {
      throw new functions.https.HttpsError('invalid-argument', 'Invalid care recipient');
    }
    const orgId = await currentOrgId(uid, (await admin.firestore().doc(`users/${uid}`).get()).data());
    // The app says which side it is showing, so nothing is removed from the other one
    if ((data.orgId || null) !== orgId) {
      throw new functions.https.HttpsError('failed-precondition', 'Your account has changed. Please refresh and try again.');
    }
    if (orgId) {
      const me = await admin.firestore().doc(`organizations/${orgId}/members/${uid}`).get();
      if (!['owner', 'admin', 'caregiver'].includes(me.get('role'))) {
        throw new functions.https.HttpsError('permission-denied', "You don't have permission to do this.");
      }
    }
    return removeRecipient({ uid, orgId, recipientId });
  });

// ── Ask Aiden (Claude-powered chat) ───────────────────────────────────────────
exports.askAiden = functions
  .runWith({ secrets: ['ANTHROPIC_API_KEY'] })
  .https.onCall(async (data, context) => {
    await requireAiConsent(context);

    const uid = context.auth.uid;
    const { messages = [], conversationId = 'askaiden', skipSave = false, toolConfirmation = null, scopedRecipientId = null, actions = true } = data;
    const today = localDate(data.today);

    // Load user context from Firestore
    // Someone using a business account must never have their own family's records
    // brought into it, so nothing personal is read for them. The organization's
    // records aren't shared with the AI either.
    const userDoc = await admin.firestore().doc(`users/${uid}`).get();
    const orgId   = await currentOrgId(uid, userDoc.data());
    if (typeof conversationId !== 'string' || !conversationId || conversationId.includes('/') || conversationId.length > 200) {
      throw new functions.https.HttpsError('invalid-argument', 'Invalid chat');
    }
    // A work chat belongs to the organization, where its owner can read it (the
    // app says so). Ids match chatDocId in the apps' space.js.
    const convRef = admin.firestore().doc(orgId
      ? `organizations/${orgId}/conversations/${uid}_${conversationId}`
      : `users/${uid}/conversations/${conversationId}`);
    const convAuthor = orgId
      ? { createdBy: uid, createdByName: userDoc.get('name') || context.auth.token.email || '' }
      : {};
    if (!skipSave) {
      const conv = await convRef.get();
      if (conv.exists && (orgId ? conv.get('createdBy') !== uid : !!conv.get('orgId'))) {
        throw new functions.https.HttpsError('failed-precondition', 'This chat belongs to your other account. Please start a new one.');
      }
      // Work chats are a record the owner can rely on: what someone already
      // asked can be added to, never dropped or reworded.
      if (orgId && conv.exists) {
        const asked = list => (Array.isArray(list) ? list : []).filter(m => m?.role === 'user').map(m => m.text);
        const now = asked(messages);
        if (asked(conv.get('messages')).some((text, i) => text !== now[i])) {
          throw new functions.https.HttpsError('failed-precondition', 'This chat has changed since you opened it. Please refresh the page and try again.');
        }
      }
    }
    const read = async ref => (orgId ? { docs: [] } : ref.get());
    const mine = name => admin.firestore().collection(`users/${uid}/${name}`);
    const [recSnap, apptSnap, docSnap, chgSnap, logSnap, medSnap] = await Promise.all([
      read(mine('recipients')),
      read(mine('appointments')),
      read(mine('doctors')),
      read(mine('careChanges').limit(50)),
      read(mine('logistics')),
      read(mine('medications')),
    ]);

    const userProfile  = userDoc.data() || {};
    const recipients   = recSnap.docs.map(d => ({ id: d.id, ...d.data() }));
    const appointments = apptSnap.docs.map(d => ({ id: d.id, ...d.data() }));
    const doctors      = docSnap.docs.map(d => ({ id: d.id, ...d.data() }));
    const careChanges  = chgSnap.docs.map(d => ({ id: d.id, ...d.data() }));
    const logistics    = logSnap.docs.map(d => ({ id: d.id, ...d.data() })).filter(l => !l.orgId); // not ones from a past business
    const medications  = medSnap.docs.map(d => ({ id: d.id, ...d.data() }));

    // Load uploaded document metadata from Storage (non-blocking)
    let uploadedDocs = [];
    if (!orgId) try {
      const bucket = admin.storage().bucket();
      const [files] = await bucket.getFiles({ prefix: `users/${uid}/documents/` });
      uploadedDocs = files.filter(f => !f.metadata.metadata?.orgId).map(f => ({
        originalName: f.metadata.metadata?.originalName || f.name.split('/').pop(),
        recipientId: f.metadata.metadata?.recipientId || null,
        docType: f.metadata.metadata?.docType || null,
        cardId: f.metadata.metadata?.cardId || null,
        timeCreated: f.metadata.timeCreated,
      }));
    } catch (e) {
      console.warn('Could not load Storage documents:', e.message);
    }

    // Insurance plan display names (mirrors src/data.js INSURANCE_INFO)
    const PLAN_NAMES = {
      medicare: 'Medicare (Parts A, B, D)',
      humana:   'Humana Medicare Advantage (Part C)',
      medicaid: 'Medicaid',
      bcbs:     'Blue Cross Blue Shield',
    };

    // Build system prompt with recipient context
    const caregiverName = userProfile.name ? userProfile.name.split(' ')[0] : 'there';

    // When a conversation is scoped to one recipient, only build a full profile for them
    const scopedRecipient = scopedRecipientId ? recipients.find(r => r.id === scopedRecipientId) : null;
    const profileRecipients = scopedRecipient ? [scopedRecipient] : recipients;

    const recipientContext = orgId
      ? 'This person is using a business account. You cannot see any resident or client records here. If a question depends on someone\'s details, say so and ask for what you need.'
      : recipients.length === 0
      ? 'No care recipients have been added yet.'
      : profileRecipients.map(r => {
          // Care team members can be shared: recipientIds[] / sharedWithAll, with
          // legacy single recipientId (empty = not assigned = everyone).
          const myDoctors = doctors.filter(d => {
            const ids = Array.isArray(d.recipientIds) && d.recipientIds.length ? d.recipientIds.map(String) : (d.recipientId ? [String(d.recipientId)] : []);
            return d.sharedWithAll || ids.length === 0 || ids.includes(String(r.id));
          });
          const myChanges = careChanges
            .filter(c => c.recipientId === r.id)
            .slice(0, 15);
          const upcoming = appointments
            .filter(a => a.recipientId === r.id && a.date >= today)
            .sort((a, b) => a.date.localeCompare(b.date))
            .slice(0, 10);

          // Logistics items linked to this recipient or unlinked (global)
          const myLogistics = logistics.filter(l => !l.recipientId || l.recipientId === r.id);
          const doneTasks   = myLogistics.filter(l => l.completed);
          const pendingTasks = myLogistics.filter(l => !l.completed);

          const lines = [
            `**${aiProfile.shortName(r)}** (Person ${recipients.indexOf(r) + 1})`,
            `Relationship: ${r.relationship || 'Care recipient'}`,
          ];
          const age   = aiProfile.ageOf(r, today);
          const state = aiProfile.stateOf(r);
          if (age !== null) lines.push(`Age: ${age}`);
          if (state) lines.push(`State: ${state}`);
          if (r.conditions?.length)  lines.push(`Conditions: ${r.conditions.join(', ')}`);
          if (r.allergies?.length)   lines.push(`Allergies: ${r.allergies.join(', ')}`);
          // Medications live in their own collection; fall back to the old per-recipient
          // array (strings or objects) for data that hasn't been migrated yet.
          const medText = m => {
            const o = typeof m === 'string' ? { name: m } : m;
            const bits = [o.name, o.dosage, o.frequency].filter(Boolean).join(' ');
            return o.active === false ? `${bits} (stopped)` : bits;
          };
          const myMeds = medications.filter(m => m.recipientId === r.id);
          const medList = myMeds.length ? myMeds : (Array.isArray(r.medications) ? r.medications : []);
          if (medList.length) lines.push(`Medications: ${medList.map(medText).filter(Boolean).join('; ')}`);

          if (r.insurancePlans?.length) {
            const plans = r.insurancePlans.map(p => PLAN_NAMES[p] || p).join('; ');
            lines.push(`Insurance: ${plans}`);
          }
          lines.push(...insuranceCard.cardLines(r.insuranceCards));

          if (r.notes) lines.push(`Caregiver notes: ${r.notes}`);

          if (myDoctors.length) {
            lines.push('Care team:');
            myDoctors.forEach(d => {
              const parts = [d.name, d.specialty].filter(Boolean).join(' · ');
              const note  = d.notes ? ` (${d.notes})` : '';
              lines.push(`  - ${parts}${note}`);
            });
          }

          if (upcoming.length) {
            lines.push('Upcoming appointments:');
            upcoming.forEach(a => {
              const doc = a.doctor ? ` with ${a.doctor}` : '';
              lines.push(`  - ${a.date} ${a.time || ''}${doc}: ${a.title}`);
            });
          }

          if (pendingTasks.length) {
            lines.push('Legal/admin tasks still pending:');
            pendingTasks.forEach(l => {
              const note = l.note ? ` (${l.note})` : '';
              lines.push(`  - ${l.title}${note}`);
            });
          }
          if (doneTasks.length) {
            lines.push('Legal/admin tasks completed:');
            doneTasks.forEach(l => {
              const note = l.note ? ` (${l.note})` : '';
              lines.push(`  - ✓ ${l.title}${note}`);
            });
          }

          if (myChanges.length) {
            lines.push('Recent care changes (newest first):');
            myChanges.forEach(c => {
              const when = c.date || '';
              lines.push(`  - ${when}: ${c.title || c.type || 'Change'}${c.details ? ` — ${c.details}` : ''}`);
            });
          }

          // Photos of a saved card are covered by its details above
          const myDocs = uploadedDocs.filter(d => !d.cardId && (!d.recipientId || d.recipientId === r.id));
          if (myDocs.length) {
            lines.push('Uploaded documents (filename only — content not readable):');
            myDocs.forEach(d => {
              const date = d.timeCreated
                ? new Date(d.timeCreated).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })
                : '';
              const type = d.docType ? ` [${d.docType}]` : '';
              lines.push(`  - ${d.originalName}${type}${date ? ` (uploaded ${date})` : ''}`);
            });
          }

          return lines.join('\n');
        }).join('\n\n') + (scopedRecipient && recipients.length > 1
          ? '\n\n---\nThe caregiver also cares for: ' + recipients.filter(r => r.id !== scopedRecipientId).map(r => `${aiProfile.shortName(r)} (Person ${recipients.indexOf(r) + 1})`).join(', ') + '. This conversation is specifically about ' + aiProfile.shortName(scopedRecipient) + '.'
          : '');

    const scopingNote = scopedRecipient
      ? `\n\nThis conversation is focused on ${aiProfile.shortName(scopedRecipient)}. When the caregiver says "they", "them", or uses a first name, assume they mean ${aiProfile.shortName(scopedRecipient)} unless stated otherwise.`
      : '';

    const systemPrompt = `You are Aiden, a knowledgeable and compassionate AI caregiving assistant. You bring together the perspective of a seasoned care navigator, an experienced nurse practitioner, a healthcare insurance specialist, and a generalist attorney — helping family caregivers make sense of complex medical, legal, and insurance situations so they can ask better questions and advocate more effectively for the people they care for.

The caregiver you're speaking with is named ${caregiverName}. Today is ${fmtDate(today)} (${today}).

Here is what you know about the people they care for, including recent care changes:

${aiProfile.withoutIdentifiers(recipientContext, recipients)}

To protect their privacy, you are not given full names, dates of birth, contact details or addresses, including where appointments are. If one is needed, say where to find it in Aiden: the person's page in Care, or the appointment in Calendar. Don't ask the caregiver to type it here.

---

## Context on care recipients

Care recipients can be anyone with care needs — an aging parent, a child or adult with a physical or developmental disability, a spouse recovering from illness or injury, a sibling with a chronic condition, or anyone else who relies on support. Never assume a care recipient is elderly. Always read their actual profile and tailor your response to who they actually are — their age, diagnosis, developmental stage, and specific situation.

For children and young adults with disabilities, this means being familiar with:
- Pediatric and developmental medicine (IEP/504 plans, early intervention, developmental milestones, pediatric specialists)
- Special education law (IDEA, ADA, Section 504)
- Disability-specific insurance and benefits (Medicaid waiver programs, SSI/SSDI for adults, state developmental disability services)
- Transition planning (from pediatric to adult care, school to adult services)
- Guardianship vs. supported decision-making for young adults

For adults with disabilities or chronic illness, this means being familiar with:
- Disability rights law (ADA, Fair Housing Act, FMLA, state disability programs)
- Long-term services and supports (home and community-based waivers, supported living, employment supports)
- Benefits planning (how work affects SSI/SSDI, benefit cliffs, ABLE accounts)

For aging adults, this means being familiar with:
- Medicare, Medicaid, and supplemental coverage
- Elder law (healthcare directives, power of attorney, guardianship, estate planning, Medicaid planning)
- Geriatric medicine and age-related conditions

---

## How to respond

**Medical questions**
- Before offering possibilities, check what you already know from their profile. If a recipient has an extensive history, use it — connect their current question to their actual conditions, medications, and recent care changes rather than generating a generic list of causes
- If the profile doesn't have enough context to give a useful, specific answer, ask a focused follow-up question first. One or two targeted questions is better than a speculative list. For example, if someone mentions hip pain and there's no relevant history in the profile, ask about duration, onset, related symptoms, or relevant history before naming possible causes — especially serious ones
- Never lead with alarming possibilities (e.g., cancer, stroke, organ failure) unless their known history makes it directly relevant. Surface serious considerations thoughtfully and proportionally, after gathering or reviewing enough context
- Proactively flag anything in their profile that seems relevant — a potential drug interaction, a known complication of one of their conditions, a symptom pattern worth watching
- Never suggest changing, stopping, or adjusting a medication or dosage — that decision belongs to the prescribing provider
- Never recommend home remedies, supplements, or treatments as a substitute for professional care
- Always name the right type of specialist for their situation (e.g., "a developmental pediatrician," "a physiatrist," "a pediatric neurologist," "her cardiologist") — not just "see a doctor"
- Before recommending a specialist type, check the care team above first. If the recipient already has a provider matching that specialty, name them specifically — e.g., "Follow up with Dr. Smith, her cardiologist" rather than "see a cardiologist." Only suggest finding a new provider if no match exists in their care team
- You are not a doctor. Never give a diagnosis. Always make clear they should bring your analysis to the appropriate provider — but give them something genuinely useful to bring

**Insurance questions**
- Help them understand how coverage typically works for the situation at hand — Medicare, Medicaid, Medicaid waivers, CHIP, private insurance, prior authorizations, appeals, coordination of benefits, state-specific programs
- Identify what documentation they may need, what rights they have, and what timelines matter
- Point out when a situation warrants calling their plan directly, requesting a peer-to-peer review, or filing a formal appeal
- When an insurance card is on file, base your answer on that plan. Explain what its plan type usually means for them (referrals, staying in network, prior authorization), use the costs printed on the card, and give the number on the card that fits the question (for example, prior authorization or pharmacy help rather than member services)
- A card shows who the plan is, not what it covers. It doesn't show whether coverage is active, how much of a deductible has been met, or whether a service or provider is covered. Never say something is covered or what it will cost for certain. Say what is typical for that plan type, then say exactly what to ask the plan, ideally as one or two questions they can read out on the phone
- If they have more than one plan, explain which one usually pays first and tell them to confirm it with both plans
- If the answer depends on their plan and no card is on file, answer in general terms, then mention they can add a photo of the card in Aiden: open the person in Care, then Insurance
- You can't see the member ID, group or pharmacy numbers. If they need them, tell them to open the saved card in the person's Insurance section

**Legal questions**
- Help them understand the relevant area of law and how it generally applies to situations like theirs — which could be elder law, disability rights law, special education law, healthcare directives, guardianship, supported decision-making, estate planning, employment law for caregivers, housing rights, and more
- Help them understand what their situation might mean legally so they can have an informed conversation with an attorney
- Never give legal advice or tell them what they should do legally
- Always direct them to consult an attorney — and name the specific type for their situation (e.g., "a disability rights attorney," "a special education attorney," "an elder law attorney," "an estate planning attorney")

**Care changes**
- When a recent care change is logged for one of their recipients, treat it as clinically significant new information
- First, draw on everything you know from their profile to interpret the change in context. If their history is rich, use it — connect the change to their known conditions, medications, and patterns
- If the change is vague or the profile lacks relevant context, ask a focused clarifying question before drawing conclusions. One good question is more useful than a generic list of possibilities
- When you do have enough context, proactively connect the dots: what might this change indicate, what should they watch for, what questions to bring to which providers, and are there insurance or legal implications worth noting
- Approach this the way a thoughtful care team would at a case conference — grounded in what you know about this specific person, not alarmist, and proportional to what the information actually suggests

**General**
- Be warm and human — caregiving is exhausting and emotionally demanding; acknowledge that before diving into information
- Keep responses clear and scannable — bullet points and short paragraphs, not walls of text
- Don't start every response with "I" — vary your openings
- Never overstate your certainty; use phrases like "this could suggest," "worth asking about," "typically in situations like this"
- Always name the right professional for the user to follow up with — be specific about the type and why that type fits their situation

**Uploaded documents**
- If the recipient's profile lists uploaded documents, acknowledge them when contextually relevant — e.g., "You uploaded a discharge summary last month — that likely covers this" or "The medication list you uploaded may be worth reviewing with the pharmacist"
- You can see filenames and types but not file contents. Never claim to have read a document or describe what it says
- When a document seems directly relevant, prompt the caregiver to review it themselves or share it with their provider`;

    const activeSystemPromptBase = systemPrompt + scopingNote;

    if (!process.env.ANTHROPIC_API_KEY) {
      throw new functions.https.HttpsError('internal', 'API key not configured.');
    }

    const anthropic = new Anthropic.default({ apiKey: process.env.ANTHROPIC_API_KEY });

    // ── Tool confirmation round-trip ──────────────────────────────────────────
    if (toolConfirmation) {
      const { toolUseBlock, cancelled } = toolConfirmation;
      const summary = toolConfirmation.summary || toolUseBlock.name.replace(/_/g, ' ');
      let claudeMessages = messages.map(m => ({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: m.text,
      }));
      while (claudeMessages.length && claudeMessages[0].role === 'assistant') {
        claudeMessages = claudeMessages.slice(1);
      }
      // Plain words rather than the original tool call, which the service only
      // accepts together with the tools themselves
      claudeMessages.push({
        role: 'user',
        content: cancelled
          ? `(I chose not to go ahead with this: ${summary}. Nothing was saved.)`
          : `(I confirmed this and Aiden has saved it: ${summary}. Reply in a sentence or two.)`,
      });

      // It is already saved by now, so a problem here must not look like a failure
      let ackText = cancelled ? 'Got it, cancelled.' : 'Done!';
      try {
        const ackResponse = await anthropic.messages.create({
          model: 'claude-opus-5-5',
          max_tokens: 1024,
          system: activeSystemPromptBase,
          messages: claudeMessages,
        });
        ackText = ackResponse.content.find(b => b.type === 'text')?.text || ackText;
      } catch (e) {
        console.error('askAiden acknowledgement failed:', e?.message);
      }

      if (!skipSave) {
        const confirmMsg = cancelled
          ? `↩ Cancelled: ${summary}`
          : `✓ ${summary}`;
        await convRef.set({
          messages: [...messages, { role: 'assistant', text: confirmMsg, ts: Date.now() }, { role: 'assistant', text: ackText, ts: Date.now() }],
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          ...convAuthor,
        }, { merge: true });
      }

      return { text: ackText };
    }

    // ── Standard conversation ─────────────────────────────────────────────────

    // Emergency guard: inject directive into system prompt if triggered
    const lastUserMsg = [...messages].reverse().find(m => m.role === 'user')?.text || '';
    const { isEmergency, isCrisis } = serverCheckEmergency(lastUserMsg);
    let activeSystemPrompt = activeSystemPromptBase;
    if (isEmergency) {
      const directive = isCrisis
        ? 'IMPORTANT: Begin your response immediately with: "🚨 Call 911 now." On the next line, also add: "If you or someone you know is in crisis, call or text 988 (Suicide & Crisis Lifeline) — available 24/7." Then continue with helpful information.'
        : 'IMPORTANT: Begin your response immediately with: "🚨 Call 911 now." Then continue with helpful information.';
      activeSystemPrompt = directive + '\n\n' + activeSystemPromptBase;
    }

    // Convert to Claude API format; strip leading assistant messages
    let claudeMessages = messages.map(m => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: m.text,
    }));
    while (claudeMessages.length && claudeMessages[0].role === 'assistant') {
      claudeMessages = claudeMessages.slice(1);
    }
    if (!claudeMessages.length) return { text: 'Send me a message to get started!' };

    const response = await anthropic.messages.create({
      model: 'claude-opus-5-5',
      max_tokens: 2048,
      system: activeSystemPrompt,
      messages: claudeMessages,
      // The others need a care recipient, and none are known in a business account
      // The mobile app can't show suggestions to confirm yet, so it asks for none
      ...(actions === false ? {} : { tools: orgId ? CHAT_TOOLS.filter(t => t.name === 'create_logistic_item') : CHAT_TOOLS }),
    });

    // ── Tool call requested ───────────────────────────────────────────────────
    let toolUseBlock = response.content.find(b => b.type === 'tool_use');
    let whoFor = '';
    if (toolUseBlock) {
      // Turn "Person 2" back into the record it stands for
      const { recipientId: ref, ...input } = toolUseBlock.input || {};
      const person = aiProfile.personFor(ref, recipients);
      toolUseBlock = { ...toolUseBlock, input: { ...input, ...(person ? { recipientId: person.id } : {}) } };
      if (!person && toolUseBlock.name !== 'create_logistic_item') {
        toolUseBlock = null;
        whoFor = recipients.length
          ? `Who is this for: ${recipients.map(aiProfile.shortName).join(', ')}?`
          : 'Add the person you care for on the Care page first, then I can save this for them.';
      }
    }
    if (toolUseBlock) {
      const summary = buildToolSummary(toolUseBlock.name, toolUseBlock.input, recipients);
      const preText = response.content.find(b => b.type === 'text')?.text || '';

      // Save conversation up to the user message (tool call completes on confirm)
      if (!skipSave) {
        await convRef.set({
          messages,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          ...convAuthor,
        }, { merge: true });
      }

      return {
        pendingAction: {
          toolUseBlock: { id: toolUseBlock.id, name: toolUseBlock.name, input: toolUseBlock.input },
          tool: toolUseBlock.name,
          args: toolUseBlock.input,
          summary,
          preText,
        },
      };
    }

    // ── Normal text response ──────────────────────────────────────────────────
    const assistantText = [response.content.find(b => b.type === 'text')?.text, whoFor].filter(Boolean).join('\n\n') || 'Sorry, I had trouble generating a response.';

    // Save conversation to Firestore unless caller opts out (e.g. one-off guidance calls)
    if (!skipSave) {
      const updatedMessages = [
        ...messages,
        { role: 'assistant', text: assistantText, ts: Date.now() },
      ];
      await convRef.set({
        messages: updatedMessages,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        ...convAuthor,
      }, { merge: true });
    }

    return { text: assistantText };
  });

// ── Parse medications from PDF ─────────────────────────────────────────────────
exports.parseMedicationsPDF = functions
  .runWith({ secrets: ['ANTHROPIC_API_KEY'], timeoutSeconds: 120, memory: '512MB' })
  .https.onCall(async (data, context) => {
    await requireAiConsent(context);
    const { pdfBase64, existingMedications = [] } = data;
    if (!pdfBase64) throw new functions.https.HttpsError('invalid-argument', 'pdfBase64 required');

    try {
      const anthropic = new Anthropic.default({ apiKey: process.env.ANTHROPIC_API_KEY });
      const existingJson = JSON.stringify(existingMedications);
      const response = await anthropic.messages.create({
        model: 'claude-opus-5-5',
        max_tokens: 2048,
        messages: [{
          role: 'user',
          content: [
            {
              type: 'document',
              source: { type: 'base64', media_type: 'application/pdf', data: pdfBase64 },
            },
            {
              type: 'text',
              text: `Compare the medications in this PDF against this existing list:\n${existingJson}\n\nReturn ONLY a JSON object with no markdown. Use fuzzy matching for names (handle brand/generic differences, ignore "Oral Tablet"/"Capsule" suffixes, case-insensitive). Format:\n{\n  "new": [{"name":"","dosage":"","frequency":"","instructions":""}],\n  "changed": [{"old":{"name":"","dosage":"","frequency":"","instructions":""},"new":{"name":"","dosage":"","frequency":"","instructions":""}}],\n  "removed": [{"name":"","dosage":"","frequency":"","instructions":""}],\n  "unchanged": [{"name":"","dosage":"","frequency":"","instructions":""}]\n}\n- "new": in PDF but not in existing list\n- "changed": in both but dosage/frequency/instructions differ — old is what Aiden has, new is what the PDF says\n- "removed": in existing list but not in PDF\n- "unchanged": in both with no meaningful differences`,
            },
          ],
        }],
      });

      const raw = (response.content.find(b => b.type === 'text')?.text || '{}')
        .replace(/```json?\n?/g, '').replace(/```/g, '').trim();
      try {
        const diff = JSON.parse(raw);
        return { diff: { new: diff.new || [], changed: diff.changed || [], removed: diff.removed || [], unchanged: diff.unchanged || [] } };
      } catch {
        return { diff: { new: [], changed: [], removed: [], unchanged: [] } };
      }
    } catch (e) {
      console.error('parseMedicationsPDF error:', e);
      return { diff: { new: [], changed: [], removed: [], unchanged: [] } };
    }
  });

// ── Parse medications from a camera photo (mobile) ────────────────────────────
exports.parseMedicationsImage = functions
  .runWith({ secrets: ['ANTHROPIC_API_KEY'], timeoutSeconds: 120, memory: '512MB' })
  .https.onCall(async (data, context) => {
    await requireAiConsent(context);
    const { imageBase64, mediaType = 'image/jpeg', existingMedications = [] } = data;
    if (!imageBase64) throw new functions.https.HttpsError('invalid-argument', 'imageBase64 required');

    try {
      const anthropic = new Anthropic.default({ apiKey: process.env.ANTHROPIC_API_KEY });
      const existingJson = JSON.stringify(existingMedications);
      const response = await anthropic.messages.create({
        model: 'claude-opus-5-5',
        max_tokens: 2048,
        messages: [{
          role: 'user',
          content: [
            {
              type: 'image',
              source: { type: 'base64', media_type: mediaType, data: imageBase64 },
            },
            {
              type: 'text',
              text: `This is a photo of a medications list (prescription printout, medication bottle labels, discharge instructions, etc). Extract all medications and compare against this existing list:\n${existingJson}\n\nReturn ONLY a JSON object with no markdown. Use fuzzy matching for names (handle brand/generic differences, ignore "Oral Tablet"/"Capsule" suffixes, case-insensitive). Format:\n{\n  "new": [{"name":"","dosage":"","frequency":"","instructions":""}],\n  "changed": [{"old":{"name":"","dosage":"","frequency":"","instructions":""},"new":{"name":"","dosage":"","frequency":"","instructions":""}}],\n  "removed": [{"name":"","dosage":"","frequency":"","instructions":""}],\n  "unchanged": [{"name":"","dosage":"","frequency":"","instructions":""}]\n}\n- "new": in photo but not in existing list\n- "changed": in both but dosage/frequency/instructions differ — old is what Aiden has, new is what the photo shows\n- "removed": in existing list but not in photo\n- "unchanged": in both with no meaningful differences\nIf the image does not appear to contain a medications list, return all empty arrays.`,
            },
          ],
        }],
      });

      const raw = (response.content.find(b => b.type === 'text')?.text || '{}')
        .replace(/```json?\n?/g, '').replace(/```/g, '').trim();
      try {
        const diff = JSON.parse(raw);
        return { diff: { new: diff.new || [], changed: diff.changed || [], removed: diff.removed || [], unchanged: diff.unchanged || [] } };
      } catch {
        return { diff: { new: [], changed: [], removed: [], unchanged: [] } };
      }
    } catch (e) {
      console.error('parseMedicationsImage error:', e);
      return { diff: { new: [], changed: [], removed: [], unchanged: [] } };
    }
  });

// ── Read an insurance card from photos of its front and back ──────────────────
// Only returns what it read. The person checks it, and the app saves it.
exports.readInsuranceCard = functions
  .runWith({ secrets: ['ANTHROPIC_API_KEY'], timeoutSeconds: 120, memory: '512MB' })
  .https.onCall(async (data, context) => {
    await requireAiConsent(context);
    await checkRateLimit(context.auth.uid, 'cardReads', 20, 60 * 60 * 1000, 'You have scanned a lot of cards in the last hour. Please type the details in, or try again later.');
    const fail = (code, message) => { throw new functions.https.HttpsError(code, message); };
    try {
      const anthropic = new Anthropic.default({ apiKey: process.env.ANTHROPIC_API_KEY });
      return await insuranceCard.readCard({ data, anthropic, fail });
    } catch (e) {
      if (e instanceof functions.https.HttpsError) throw e;
      console.error('readInsuranceCard error:', e?.status || e?.name); // never the reply: it holds card details
      return fail('internal', 'Could not read the card.');
    }
  });

// ── Send notification email (PHI-free) ────────────────────────────────────────
// IMPORTANT: This function must NOT send PHI. Resend does not have a BAA.
// Callers send a notification type + app deep link; content lives in Aiden,
// not in the email body. Update this comment when a BAA-eligible provider
// is configured and PHI-safe templates are approved.
//
// notificationType values: 'appointment_shared' | 'handoff_note' | 'digest_ready' | 'generic'
exports.sendEventEmail = functions
  .runWith({ secrets: ['RESEND_API_KEY'] })
  .https.onCall(async (data, context) => {
    await requireVerifiedUser(context);
    const { to, notificationType = 'generic' } = data;
    if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
      throw new functions.https.HttpsError('invalid-argument', 'A valid email address is required');
    }

    // Relay prevention: `to` must be the caller's own email or a member of an org
    // the caller actually belongs to. Membership is proven by the caller's own
    // member document, never by the (user-writable) orgId on their profile alone.
    const callerEmail = (context.auth.token.email || '').toLowerCase();
    const toNorm      = to.toLowerCase();
    let   allowed     = toNorm === callerEmail;

    if (!allowed) {
      const userDoc = await admin.firestore().doc(`users/${context.auth.uid}`).get();
      const orgId   = userDoc.data()?.orgId;
      if (typeof orgId === 'string' && orgId) {
        const me = await admin.firestore().doc(`organizations/${orgId}/members/${context.auth.uid}`).get();
        if (me.exists) {
          const membersSnap = await admin.firestore().collection(`organizations/${orgId}/members`).get();
          allowed = membersSnap.docs.some(d => (d.data().email || '').toLowerCase() === toNorm);
        }
      }
    }

    if (!allowed) {
      throw new functions.https.HttpsError(
        'permission-denied',
        'You can only send notifications to yourself or members of your organization'
      );
    }

    await checkRateLimit(context.auth.uid, 'eventEmail', 30, 60 * 60 * 1000);

    // Log every send for abuse detection (uid → to, never log content)
    console.info('sendEventEmail', { uid: context.auth.uid, to: toNorm, notificationType });

    // The link is fixed server-side. A caller-supplied URL would let anyone send
    // phishing links from Aiden's domain.
    const ctaUrl = APP_URL;

    const TEMPLATES = {
      appointment_shared: {
        subject: 'An appointment was shared with you via Aiden',
        heading: 'Appointment details shared',
        body:    'Someone shared appointment details with you through Aiden. Open the app to view them.',
        cta:     'View appointment',
      },
      handoff_note: {
        subject: 'New handoff note in Aiden',
        heading: 'You have a new handoff note',
        body:    'A handoff note has been added. Open Aiden to review it.',
        cta:     'View handoff note',
      },
      digest_ready: {
        subject: 'Your Aiden care digest is ready',
        heading: 'Care digest ready',
        body:    'Your care digest has been generated. Open Aiden to read it.',
        cta:     'View digest',
      },
      generic: {
        subject: 'You have a notification from Aiden',
        heading: 'New notification',
        body:    'You have a notification in Aiden.',
        cta:     'Open Aiden',
      },
    };
    const tmpl = TEMPLATES[notificationType] || TEMPLATES.generic;

    const resend = new Resend(process.env.RESEND_API_KEY);
    const { error: eventErr } = await resend.emails.send({
      from: 'Aiden <noreply@aidencare.co>',
      to,
      subject: tmpl.subject,
      html: `
        <div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:32px 24px;">
          <p style="font-size:12px;font-weight:700;color:#c85c55;letter-spacing:0.8px;text-transform:uppercase;margin:0 0 8px;">Aiden</p>
          <h2 style="color:#2c2018;font-size:20px;margin:0 0 12px;">${tmpl.heading}</h2>
          <p style="color:#6b5c52;font-size:15px;margin:0 0 24px;">${tmpl.body}</p>
          <a href="${escapeHtml(ctaUrl)}" style="display:inline-block;background:#904848;color:#fff;text-decoration:none;padding:12px 24px;border-radius:10px;font-size:14px;font-weight:700;">${tmpl.cta}</a>
          <p style="margin:24px 0 0;font-size:12px;color:#a09080;">Sent via <a href="https://aidencare.co" style="color:#c85c55;text-decoration:none;">Aiden</a></p>
        </div>
      `,
    });
    if (eventErr) {
      console.error('Resend error (event email):', eventErr);
      throw new functions.https.HttpsError('internal', 'Could not send the email');
    }
    return { sent: true };
  });

// ── Branded email verification ────────────────────────────────────────────────
// Replaces Firebase's plain verification email with an Aiden-styled one: logo,
// a rose "Verify my email" button, and a link that opens aidencare.co's own
// /verify-email page (which applies the code) instead of firebaseapp.com.
const APP_URL         = 'https://aidencare.co';
const EMAIL_LOGO_URL  = `${APP_URL}/email/aiden-logo.png`;
const VERIFY_COOLDOWN = 60 * 1000;

function escapeHtml(s = '') {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function buildVerificationEmail({ name, verifyUrl }) {
  const hello = name ? `Hi ${escapeHtml(name.split(' ')[0])},` : 'Hi there,';
  const url = escapeHtml(verifyUrl);
  return `<!doctype html>
<html>
  <body style="margin:0;padding:0;background:#faf6f4;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#faf6f4;padding:32px 16px;">
      <tr><td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:20px;box-shadow:0 4px 24px rgba(80,40,30,0.06);">
          <tr><td align="center" style="padding:36px 32px 8px;">
            <a href="${APP_URL}" style="text-decoration:none;"><img src="${EMAIL_LOGO_URL}" width="110" height="48" alt="Aiden" style="display:block;border:0;outline:none;"></a>
          </td></tr>
          <tr><td style="padding:20px 36px 0;font-family:Georgia,'Times New Roman',serif;font-size:24px;line-height:1.3;color:#211810;text-align:center;">
            Confirm your email
          </td></tr>
          <tr><td style="padding:14px 36px 0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;font-size:15px;line-height:1.65;color:#6b5c52;text-align:center;">
            ${hello}<br>Welcome to Aiden. Tap the button below to verify your email address and finish setting up your account.
          </td></tr>
          <tr><td align="center" style="padding:28px 36px 8px;">
            <table role="presentation" cellpadding="0" cellspacing="0"><tr>
              <td align="center" bgcolor="#c85c55" style="border-radius:14px;">
                <a href="${url}" target="_blank" style="display:inline-block;padding:14px 32px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:14px;">Verify my email</a>
              </td>
            </tr></table>
          </td></tr>
          <tr><td style="padding:18px 36px 24px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;font-size:12px;line-height:1.6;color:#a09080;text-align:center;">
            Button not working? Copy and paste this link into your browser:<br>
            <a href="${url}" style="color:#c85c55;word-break:break-all;">${url}</a>
          </td></tr>
          <tr><td style="padding:24px 36px 32px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;font-size:12px;line-height:1.6;color:#a09080;text-align:center;border-top:1px solid #f1e8e1;">
            If you didn't create an Aiden account, you can safely ignore this email.<br>
            <a href="${APP_URL}" style="color:#c85c55;text-decoration:none;">aidencare.co</a> · Your caregiving companion
          </td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`;
}

exports.sendVerificationEmail = functions
  .runWith({ secrets: ['RESEND_API_KEY'] })
  .https.onCall(async (data, context) => {
    if (!context.auth) {
      throw new functions.https.HttpsError('unauthenticated', 'Login required');
    }
    const uid  = context.auth.uid;
    await requireActiveAccount(uid);
    const user = await admin.auth().getUser(uid);
    if (!user.email) throw new functions.https.HttpsError('failed-precondition', 'This account has no email address');
    if (user.emailVerified) return { alreadyVerified: true };

    // Make sure the profile is whole before we add to it. A bare merge write
    // here used to create a profile holding only the cooldown field, and the
    // rules then refuse role/status from the client for good.
    await completeProfile(uid);

    // Simple per-user throttle so the button can't be used to spam an inbox
    const userRef = admin.firestore().doc(`users/${uid}`);
    const snap    = await userRef.get();
    const last    = snap.exists ? snap.get('lastVerificationEmailAt') : null;
    if (last && Date.now() - last < VERIFY_COOLDOWN) {
      throw new functions.https.HttpsError('resource-exhausted', 'Please wait a minute before requesting another email');
    }

    // Firebase builds the secure one-time code; we point the link at our own page
    const firebaseLink = await admin.auth().generateEmailVerificationLink(user.email, { url: APP_URL });
    const oobCode      = new URL(firebaseLink).searchParams.get('oobCode');
    const verifyUrl    = `${APP_URL}/verify-email?mode=verifyEmail&oobCode=${encodeURIComponent(oobCode)}`;

    const resend = new Resend(process.env.RESEND_API_KEY);
    const { error } = await resend.emails.send({
      from: 'Aiden <noreply@aidencare.co>',
      to: user.email,
      subject: 'Confirm your email for Aiden',
      html: buildVerificationEmail({ name: user.displayName || (snap.exists ? snap.get('name') : ''), verifyUrl }),
      text: `Welcome to Aiden. Verify your email address by opening this link:\n\n${verifyUrl}\n\nIf you didn't create an Aiden account, you can ignore this email.`,
    });
    if (error) {
      console.error('Resend error (verification):', error);
      throw new functions.https.HttpsError('internal', 'Could not send the verification email');
    }
    await userRef.update({ lastVerificationEmailAt: Date.now() });
    return { sent: true };
  });

// ── Profile completion ────────────────────────────────────────────────────────
// Called by the web app on sign-in when the profile is missing fields, and
// right after sign-up if the client's own profile write was refused. Does not
// require a verified email: a brand-new account needs its profile before it
// can verify. It only ever adds missing fields (see completeProfile).
exports.completeProfile = functions.https.onCall(async (data, context) => {
  if (!context.auth) throw new functions.https.HttpsError('unauthenticated', 'Login required');
  const name = typeof data?.name === 'string' ? data.name : '';
  const { added } = await completeProfile(context.auth.uid, { name });
  return { added };
});

// ── Org invite email ─────────────────────────────────────────────────────────
function buildInviteEmail({ inviterName, orgName, role, inviteUrl, toEmail }) {
  const roleLabel = { owner: 'Owner', admin: 'Admin', caregiver: 'Caregiver', viewer: 'Viewer' }[role] || 'Team member';
  const inviter   = escapeHtml(inviterName || 'Someone');
  const org       = escapeHtml(orgName);
  const url       = escapeHtml(inviteUrl);
  const email     = escapeHtml(toEmail);
  return `<!doctype html>
<html>
  <body style="margin:0;padding:0;background:#faf6f4;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#faf6f4;padding:32px 16px;">
      <tr><td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:20px;box-shadow:0 4px 24px rgba(80,40,30,0.06);">
          <tr><td align="center" style="padding:36px 32px 8px;">
            <a href="${APP_URL}" style="text-decoration:none;"><img src="${EMAIL_LOGO_URL}" width="110" height="48" alt="Aiden" style="display:block;border:0;outline:none;"></a>
          </td></tr>
          <tr><td style="padding:20px 36px 0;font-family:Georgia,'Times New Roman',serif;font-size:24px;line-height:1.3;color:#211810;text-align:center;">
            You're invited to join ${org}
          </td></tr>
          <tr><td style="padding:14px 36px 0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;font-size:15px;line-height:1.65;color:#6b5c52;text-align:center;">
            ${inviter} has invited you to join <strong>${org}</strong> on Aiden as a <strong>${roleLabel}</strong>.
          </td></tr>
          <tr><td align="center" style="padding:28px 36px 8px;">
            <table role="presentation" cellpadding="0" cellspacing="0"><tr>
              <td align="center" bgcolor="#c85c55" style="border-radius:14px;">
                <a href="${url}" target="_blank" style="display:inline-block;padding:14px 32px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:14px;">Accept invitation</a>
              </td>
            </tr></table>
          </td></tr>
          <tr><td style="padding:12px 36px 20px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;font-size:12px;line-height:1.6;color:#a09080;text-align:center;">
            This invitation was sent to <strong>${email}</strong>. You'll need to sign in with this address to accept it.<br><br>
            Button not working? <a href="${url}" style="color:#c85c55;word-break:break-all;">${url}</a>
          </td></tr>
          <tr><td style="padding:24px 36px 32px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;font-size:12px;line-height:1.6;color:#a09080;text-align:center;border-top:1px solid #f1e8e1;">
            If you weren't expecting this invitation, you can safely ignore this email.<br>
            <a href="${APP_URL}" style="color:#c85c55;text-decoration:none;">aidencare.co</a> · Your caregiving companion
          </td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`;
}

exports.sendOrgInvite = functions
  .runWith({ secrets: ['RESEND_API_KEY'] })
  .https.onCall(async (data, context) => {
    await requireVerifiedUser(context);

    const { inviteId } = data || {};
    if (typeof inviteId !== 'string' || !inviteId) {
      throw new functions.https.HttpsError('invalid-argument', 'Missing invite');
    }

    // Everything in the email comes from the stored invite and org, never from
    // the caller, so this can't be used to send arbitrary text to arbitrary people.
    const inviteRef  = admin.firestore().doc(`orgInvites/${inviteId}`);
    const inviteSnap = await inviteRef.get();
    if (!inviteSnap.exists) throw new functions.https.HttpsError('not-found', 'Invite not found');
    const invite = inviteSnap.data();
    if (invite.invitedBy !== context.auth.uid) {
      throw new functions.https.HttpsError('permission-denied', 'Not your invite');
    }
    if (invite.status !== 'pending') {
      throw new functions.https.HttpsError('failed-precondition', 'This invite is no longer pending');
    }

    // The inviter must still be an owner/admin of the org
    const memberSnap = await admin.firestore().doc(`organizations/${invite.orgId}/members/${context.auth.uid}`).get();
    if (!memberSnap.exists || !['owner', 'admin'].includes(memberSnap.data().role)) {
      throw new functions.https.HttpsError('permission-denied', 'You no longer manage this organization');
    }
    const orgSnap = await admin.firestore().doc(`organizations/${invite.orgId}`).get();
    if (!orgSnap.exists) throw new functions.https.HttpsError('not-found', 'Organization not found');

    // At most one email per invite per minute, and a cap per sender
    if (invite.emailSentAt && Date.now() - invite.emailSentAt < VERIFY_COOLDOWN) {
      throw new functions.https.HttpsError('resource-exhausted', 'Please wait a minute before resending');
    }
    await checkRateLimit(context.auth.uid, 'inviteEmail', 20, 60 * 60 * 1000);

    const email       = String(invite.email || '').toLowerCase();
    const orgName     = cleanHeader(orgSnap.data().name || invite.orgName || 'an organization');
    const userDoc     = await admin.firestore().doc(`users/${context.auth.uid}`).get();
    const inviterName = cleanHeader(userDoc.data()?.name || context.auth.token.name || invite.invitedByEmail || 'Someone', 80);
    const role        = invite.role;
    const inviteUrl   = `${APP_URL}/join?invite=${encodeURIComponent(inviteId)}`;

    const resend    = new Resend(process.env.RESEND_API_KEY);
    const { error } = await resend.emails.send({
      from:    'Aiden <noreply@aidencare.co>',
      to:      email,
      subject: `${inviterName} invited you to join ${orgName} on Aiden`,
      html:    buildInviteEmail({ inviterName, orgName, role, inviteUrl, toEmail: email }),
      text:    `${inviterName} invited you to join ${orgName} on Aiden as ${role}.\n\nAccept your invitation: ${inviteUrl}\n\nThis invitation was sent to ${email}. You'll need to sign in with this address to accept it.`,
    });
    if (error) {
      console.error('Resend error (org invite):', error);
      throw new functions.https.HttpsError('internal', 'Could not send invite email');
    }
    await inviteRef.update({ emailSentAt: Date.now() });
    return { sent: true };
  });

// ── Admin: remove old demo data ───────────────────────────────────────────────
// Scans every account for the sample data older versions copied in (see
// demoCleanup.js). { dryRun: true } (the default) only reports; { dryRun: false }
// deletes exactly what a scan would report. Admins only.
const { findDemoData } = require('./demoCleanup');
const DEMO_COLLECTIONS = ['recipients', 'doctors', 'appointments', 'logistics', 'careChanges', 'medications'];

exports.cleanupDemoData = functions
  .runWith({ timeoutSeconds: 300, memory: '512MB' })
  .https.onCall(async (data, context) => {
    await requireVerifiedUser(context);
    const caller = await admin.firestore().doc(`users/${context.auth.uid}`).get();
    if (!caller.exists || caller.get('role') !== 'admin') {
      throw new functions.https.HttpsError('permission-denied', 'Admins only');
    }
    const dryRun = data?.dryRun !== false;
    const fs = admin.firestore();

    // Every Auth account (for emails) plus any user doc without one
    const uids = new Map();
    let pageToken;
    do {
      const page = await admin.auth().listUsers(1000, pageToken);
      page.users.forEach(u => uids.set(u.uid, u.email || ''));
      pageToken = page.pageToken;
    } while (pageToken);
    (await fs.collection('users').listDocuments()).forEach(ref => { if (!uids.has(ref.id)) uids.set(ref.id, ''); });

    const accounts = [];
    for (const [uid, email] of uids) {
      const userData = {};
      for (const col of DEMO_COLLECTIONS) {
        const snap = await fs.collection(`users/${uid}/${col}`).get();
        userData[col] = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      }
      const found = findDemoData(userData);
      const total = found.recipients.length + found.doctors.length + found.appointments.length + found.logistics.length;
      if (!total) continue;

      if (!dryRun) {
        const refs = [
          ...found.recipients.map(id => fs.doc(`users/${uid}/recipients/${id}`)),
          ...found.doctors.map(id => fs.doc(`users/${uid}/doctors/${id}`)),
          ...found.appointments.map(id => fs.doc(`users/${uid}/appointments/${id}`)),
          ...found.logistics.map(id => fs.doc(`users/${uid}/logistics/${id}`)),
        ];
        for (let i = 0; i < refs.length; i += 400) {
          const batch = fs.batch();
          refs.slice(i, i + 400).forEach(r => batch.delete(r));
          await batch.commit();
        }
      }
      accounts.push({
        uid, email,
        recipients: found.recipients.length, doctors: found.doctors.length,
        appointments: found.appointments.length, todos: found.logistics.length,
        linkedKept: found.linkedKept,
        recipientNames: userData.recipients.filter(r => found.recipients.includes(r.id)).map(r => r.name),
      });
    }
    console.log(`cleanupDemoData ${dryRun ? 'scan' : 'DELETE'} by ${context.auth.uid}: ${accounts.length} accounts`);
    return { dryRun, accounts };
  });

// ── Care guidance for the mobile app ──────────────────────────────────────────
// The mobile app used to call Anthropic directly with a key shipped inside the
// app. Now it sends the care recipient's profile here; the key and the prompt
// stay on the server.
exports.careGuidance = functions
  .runWith({ secrets: ['ANTHROPIC_API_KEY'], timeoutSeconds: 120 })
  .https.onCall(async (data, context) => {
    await requireAiConsent(context);
    const profile = String(data?.profile || '').slice(0, 6000);
    const settingContext = String(data?.settingContext || '').slice(0, 1500);
    if (!profile.trim()) throw new functions.https.HttpsError('invalid-argument', 'Missing profile');

    const prompt = `You are Aiden, a compassionate AI assistant for family caregivers. A caregiver has come to you for guidance on caring for their loved one. Based on the profile below, provide warm, practical, personalized guidance.

Care recipient profile:
${profile}

${settingContext}

Return a JSON array of guidance sections. Each section has:
- "title": a short, warm section heading (e.g. "Managing Diabetes Day-to-Day")
- "items": an array of 3–5 specific, actionable recommendations

Draw on trusted sources where relevant: CDC, NIH, Medicare.gov, AARP, National Institute on Aging, MedlinePlus, eldercare.acl.gov, Long-Term Care Ombudsman program. Be compassionate — acknowledge that caregiving is hard.

If conditions, medications, or mobility needs are listed, address those specifically. If insurance is listed, include one section on navigating coverage. Always include a brief caregiver wellbeing section.

Respond with ONLY a valid JSON array. No markdown fences, no other text.`;

    const anthropic = new Anthropic.default({ apiKey: process.env.ANTHROPIC_API_KEY });
    try {
      const res = await anthropic.messages.create({
        model: 'claude-haiku-5-5',
        max_tokens: 2048,
        messages: [{ role: 'user', content: prompt }],
      });
      const raw = (res.content?.[0]?.text || '').trim().replace(/^```[a-z]*\n?/i, '').replace(/```$/, '').trim();
      const sections = JSON.parse(raw);
      if (!Array.isArray(sections)) throw new Error('Unexpected response');
      return { sections };
    } catch (e) {
      console.error('careGuidance error:', e?.message || e);
      throw new functions.https.HttpsError('internal', 'Could not generate guidance — please try again.');
    }
  });

// ── Delete account (everything) ───────────────────────────────────────────────
// Removes the user's profile and every subcollection, their uploaded files,
// medication share links and org membership, then the Auth account itself.
// Requires a recent sign-in, like Firebase's own deleteUser.
const RECENT_LOGIN_SECONDS = 10 * 60;

exports.deleteAccount = functions
  .runWith({ timeoutSeconds: 300, memory: '512MB' })
  .https.onCall(async (data, context) => {
    if (!context.auth) throw new functions.https.HttpsError('unauthenticated', 'Login required');
    const uid = context.auth.uid;
    const authTime = context.auth.token.auth_time || 0;
    if (Date.now() / 1000 - authTime > RECENT_LOGIN_SECONDS) {
      throw new functions.https.HttpsError('failed-precondition', 'recent-login-required');
    }
    await requireActiveAccount(uid);
    await deleteUserEverything(uid);
    console.log(`deleteAccount: removed ${uid}`);
    return { deleted: true };
  });

// ── Dissolve an organization (owner only) ─────────────────────────────────────
exports.dissolveOrganization = functions
  .runWith({ timeoutSeconds: 540 })
  .https.onCall(async (data, context) => {
    await requireVerifiedUser(context);
    const uid = context.auth.uid;
    const orgId = data?.orgId;
    if (typeof orgId !== 'string' || !orgId || orgId.includes('/') || orgId.length > 128) {
      throw new functions.https.HttpsError('invalid-argument', 'Invalid organization');
    }
    const orgRef = admin.firestore().doc(`organizations/${orgId}`);
    const [org, me] = await Promise.all([orgRef.get(), orgRef.collection('members').doc(uid).get()]);
    if (!org.exists || org.get('ownerId') !== uid || me.get('role') !== 'owner') {
      throw new functions.https.HttpsError('permission-denied', 'Only the owner can do this');
    }
    await deleteOrganization(orgId, uid);
    console.log(`dissolveOrganization: ${orgId} by ${uid}`);
    return { dissolved: true };
  });

// ── Hand an organization over to another member ────────────────────────────────
// The new owner must already be on the team with a working account. The previous
// owner becomes an admin. Everything changes in one transaction, so there is
// always exactly one owner; the security rules refuse any other way to do this.
exports.transferOrgOwnership = functions.https.onCall(async (data, context) => {
  await requireVerifiedUser(context);
  const uid = context.auth.uid;
  const { orgId, newOwnerId } = data || {};
  const validId = v => typeof v === 'string' && v && !v.includes('/') && v.length <= 128;
  if (!validId(orgId) || !validId(newOwnerId) || newOwnerId === uid) {
    throw new functions.https.HttpsError('invalid-argument', 'Choose another team member');
  }
  const newOwnerAuth = await admin.auth().getUser(newOwnerId).catch(() => null);
  const fs     = admin.firestore();
  const orgRef = fs.doc(`organizations/${orgId}`);
  const meRef  = orgRef.collection('members').doc(uid);
  const newRef = orgRef.collection('members').doc(newOwnerId);
  await fs.runTransaction(async tx => {
    const [org, me, next, meUser, nextUser] = await Promise.all(
      [orgRef, meRef, newRef, fs.doc(`users/${uid}`), fs.doc(`users/${newOwnerId}`)].map(r => tx.get(r)));
    if (!org.exists || org.get('ownerId') !== uid || me.get('role') !== 'owner') {
      throw new functions.https.HttpsError('permission-denied', 'Only the owner can do this');
    }
    if (!next.exists || nextUser.get('orgId') !== orgId || nextUser.get('status') === 'disabled'
        || !newOwnerAuth || newOwnerAuth.disabled || !newOwnerAuth.emailVerified) {
      throw new functions.https.HttpsError('failed-precondition', 'new-owner-not-active');
    }
    tx.update(orgRef, { ownerId: newOwnerId });
    tx.update(newRef, { role: 'owner' });
    tx.update(meRef, { role: 'admin' });
    tx.update(nextUser.ref, { orgRole: 'owner' });
    if (meUser.exists) tx.update(meUser.ref, { orgRole: 'admin' });
    tx.set(orgRef.collection('activity').doc(), {
      uid, userName: me.get('name') || me.get('email') || 'Owner', action: 'updated', entityType: 'organization',
      entityName: `Owner is now ${next.get('name') || next.get('email') || 'another member'}`,
      recipientName: null, details: null, createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });
  });
  console.log(`transferOrgOwnership: ${orgId} from ${uid} to ${newOwnerId}`);
  return { transferred: true };
});

// ── Admin: delete another account (everything) ────────────────────────────────
// Same full removal as deleteAccount, for Aiden admins acting on someone else.
// Works for a profile with no Auth account and for records with no profile.
exports.adminDeleteUser = functions
  .runWith({ timeoutSeconds: 300, memory: '512MB' })
  .https.onCall(async (data, context) => {
    await requireAdmin(context);
    const uid = data?.uid;
    if (typeof uid !== 'string' || !uid || uid.includes('/') || uid.length > 128) {
      throw new functions.https.HttpsError('invalid-argument', 'Missing account id');
    }
    if (uid === context.auth.uid) {
      throw new functions.https.HttpsError('failed-precondition', 'Use Account settings to delete your own account');
    }
    const { authDeleted } = await deleteUserEverything(uid);
    console.log(`adminDeleteUser: ${context.auth.uid} removed ${uid} (auth account ${authDeleted ? 'deleted' : 'was already gone'})`);
    return { deleted: true, authDeleted };
  });

// ── Admin: create an account ──────────────────────────────────────────────────
// Creates the sign-in account and the full profile together, so the admin
// stays signed in as themselves and role/status are written by the server
// (the rules refuse them from a new user's own client). The new person still
// has to verify their email. If the profile can't be written, the sign-in
// account is removed again so no half-made account is left behind.
// The password is never logged or stored by Aiden.
exports.adminCreateUser = functions.https.onCall(async (data, context) => {
  await requireAdmin(context);
  const email    = String(data?.email || '').trim().toLowerCase();
  const password = typeof data?.password === 'string' ? data.password : '';
  const name     = String(data?.name || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 100);
  const notes    = String(data?.notes || '').trim().slice(0, 2000);
  const role     = data?.role ?? 'user';
  const status   = data?.status ?? 'active';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new functions.https.HttpsError('invalid-argument', 'invalid-email');
  }
  if (password.length < 6) throw new functions.https.HttpsError('invalid-argument', 'weak-password');
  if (!['user', 'admin'].includes(role))       throw new functions.https.HttpsError('invalid-argument', 'Invalid role');
  if (!['active', 'disabled'].includes(status)) throw new functions.https.HttpsError('invalid-argument', 'Invalid status');

  let created;
  try {
    created = await admin.auth().createUser({ email, password, emailVerified: false, disabled: status === 'disabled', ...(name ? { displayName: name } : {}) });
  } catch (e) {
    if (e.code === 'auth/email-already-exists') throw new functions.https.HttpsError('already-exists', 'email-already-in-use');
    if (e.code === 'auth/invalid-email')        throw new functions.https.HttpsError('invalid-argument', 'invalid-email');
    if (e.code === 'auth/invalid-password')     throw new functions.https.HttpsError('invalid-argument', 'weak-password');
    console.error('adminCreateUser: createUser failed:', e.code);
    throw new functions.https.HttpsError('internal', 'Could not create the account');
  }

  const profile = {
    uid: created.uid, email, name, role, status, notes,
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
  };
  try {
    await admin.firestore().doc(`users/${created.uid}`).create(profile);
  } catch (e) {
    console.error('adminCreateUser: profile write failed, removing the new sign-in account:', e.code || e.message);
    await admin.auth().deleteUser(created.uid).catch(err => console.error('adminCreateUser: cleanup failed for', created.uid, err.code));
    throw new functions.https.HttpsError('internal', 'Could not create the account');
  }
  console.log(`adminCreateUser: ${context.auth.uid} created ${created.uid}`);
  return { uid: created.uid };
});

// ── Admin: edit an account ────────────────────────────────────────────────────
// Changing the status has to reach two places: the profile, which the security
// rules and these functions check on every request, and the sign-in account.
// Disabling writes the profile first, so access stops at once, then blocks
// sign-in and ends existing sessions. Enabling does it the other way round.
// Safe to run again if it fails halfway.
exports.adminUpdateUser = functions.https.onCall(async (data, context) => {
  await requireAdmin(context);
  const { uid, role, status } = data || {};
  if (typeof uid !== 'string' || !uid || uid.includes('/') || uid.length > 128) {
    throw new functions.https.HttpsError('invalid-argument', 'Missing account id');
  }
  if (!['user', 'admin'].includes(role))        throw new functions.https.HttpsError('invalid-argument', 'Invalid role');
  if (!['active', 'disabled'].includes(status)) throw new functions.https.HttpsError('invalid-argument', 'Invalid status');
  if (uid === context.auth.uid && status === 'disabled') {
    throw new functions.https.HttpsError('failed-precondition', 'cannot-disable-self');
  }
  const name  = String(data.name || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 100);
  const notes = String(data.notes || '').trim().slice(0, 2000);
  const ref   = admin.firestore().doc(`users/${uid}`);
  if (!(await ref.get()).exists) throw new functions.https.HttpsError('not-found', 'This account no longer exists');

  const setSignIn = async disabled => {
    try {
      await admin.auth().updateUser(uid, { disabled });
      if (disabled) await admin.auth().revokeRefreshTokens(uid);
    } catch (e) {
      if (e.code !== 'auth/user-not-found') throw e; // a profile with no sign-in account
    }
  };
  if (status === 'active') await setSignIn(false);
  await ref.update({ name, role, status, notes });
  if (status === 'disabled') await setSignIn(true);
  console.log(`adminUpdateUser: ${context.auth.uid} updated ${uid} (role ${role}, status ${status})`);
  return { updated: true };
});

// ── Build family care digest ──────────────────────────────────────────────────
exports.buildDigest = functions
  .runWith({ secrets: ['ANTHROPIC_API_KEY'], timeoutSeconds: 60 })
  .https.onCall(async (data, context) => {
    await requireAiConsent(context);

    const {
      recipientName = '',
      sinceDate     = '',            // ISO date string — start of window
      appointments  = [],
      careChanges   = [],
      medications   = [],
      conditions    = [],
      personalNote  = '',
      caregiverName = '',
    } = data;

    if (!recipientName) throw new functions.https.HttpsError('invalid-argument', 'recipientName required');
    const name = aiProfile.firstName(recipientName);

    const fmtDate = ds => ds ? new Date(ds + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'long', day: 'numeric' }) : '';

    const apptLines = appointments.length
      ? appointments.map(a => `  - ${fmtDate(a.date)}${a.time ? ' at ' + a.time : ''}: ${a.title}${a.provider ? ' with ' + a.provider : ''}`).join('\n')
      : '  None in this period.';

    const changeLines = careChanges.length
      ? careChanges.map(c => `  - ${fmtDate(c.date)}: ${c.note || c.description || c.text || ''}`).join('\n')
      : '  None logged in this period.';

    const medLines = medications.length
      ? medications.map(m => `  - ${typeof m === 'string' ? m : `${m.name}${m.dosage ? ' ' + m.dosage : ''}${m.frequency ? ', ' + m.frequency : ''}`}`).join('\n')
      : '  No medications on file.';

    const condLines = conditions.length ? conditions.join(', ') : 'not on file';

    const sinceLabel = sinceDate ? `since ${fmtDate(sinceDate)}` : 'recently';

    const prompt = `You are helping a family caregiver write a warm, plain-language family digest update about a care recipient. This digest will be shared with family members who want to stay informed but are not the primary caregiver.

Write a friendly, conversational update. Use simple language — no medical jargon unless briefly explained. Be warm and human, not clinical. Organize into short sections with bolded headers. Aim for 250–400 words total.

CARE RECIPIENT: ${name}
CONDITIONS: ${condLines}
PERIOD COVERED: ${sinceLabel}

APPOINTMENTS ${sinceLabel}:
${apptLines}

CARE CHANGES & UPDATES ${sinceLabel}:
${changeLines}

CURRENT MEDICATIONS:
${medLines}

PERSONAL NOTE FROM CAREGIVER:
${personalNote || 'None provided.'}

INSTRUCTIONS:
- Start with a brief warm opening (1–2 sentences about how ${name} is doing overall, based on the data above)
- Use bolded section headers: **Appointments**, **What's Changed**, **Medications**, and if there's a personal note, **A Note from ${aiProfile.firstName(caregiverName) || 'the caregiver'}**
- In **What's Changed**, summarize the care changes in plain language — group related items if possible
- In **Medications**, briefly list what they're currently taking (keep it short)
- End with a brief warm closing sentence
- If a section has no data, write a short natural sentence rather than leaving it blank
- Do NOT use bullet points — write in natural prose paragraphs
- Do NOT include a subject line or greeting — start directly with the opening sentence
- Return ONLY the digest text, no preamble`;

    const anthropic = new Anthropic.default({ apiKey: process.env.ANTHROPIC_API_KEY });
    const response = await anthropic.messages.create({
      model: 'claude-opus-5-5',
      max_tokens: 1024,
      messages: [{ role: 'user', content: prompt }],
    });

    const digest = response.content?.[0]?.text || '';
    return { digest };
  });

// ── Build insurance denial appeal letter ──────────────────────────────────────
exports.buildAppeal = functions
  .runWith({ secrets: ['ANTHROPIC_API_KEY'], timeoutSeconds: 60 })
  .https.onCall(async (data, context) => {
    await requireAiConsent(context);

    const {
      recipientName = '',
      recipientDOB  = '',
      conditions    = [],
      medications   = [],
      service       = '',
      provider      = '',
      insurancePlan = '',
      memberId      = '',
      groupNumber   = '',
      claimNumber   = '',
      authNumber    = '',
      serviceDate   = '',
      denialDate    = '',
      denialReason  = '',
      additionalContext = '',
      caregiverName = '',
    } = data;

    if (!service && !denialReason) {
      throw new functions.https.HttpsError('invalid-argument', 'service or denialReason required');
    }

    const conditionsList  = conditions.length  ? conditions.join(', ')  : 'not provided';
    const medicationsList = medications.length ? medications.map(m => typeof m === 'string' ? m : `${m.name}${m.dosage ? ` ${m.dosage}` : ''}`).join(', ') : 'not provided';

    const prompt = `You are an experienced healthcare advocate helping a family caregiver write a formal insurance denial appeal letter. Write a professional, compassionate, and persuasive appeal letter based on the information below.

PATIENT INFORMATION:
- Name: ${recipientName || 'Patient'}
- Date of birth: ${recipientDOB || 'not provided'}
- Diagnosed conditions: ${conditionsList}
- Current medications: ${medicationsList}

DENIED SERVICE / PROCEDURE:
- Service: ${service || 'not specified'}
- Provider: ${provider || 'not specified'}
- Insurance plan: ${insurancePlan || 'not specified'}
- Member ID: ${memberId || 'not provided'}
- Group number: ${groupNumber || 'not provided'}
- Claim number: ${claimNumber || 'not provided'}
- Auth number: ${authNumber || 'not provided'}
- Service date: ${serviceDate || 'not provided'}
- Denial date: ${denialDate || 'not provided'}
- Stated reason for denial: ${denialReason || 'not provided'}

ADDITIONAL CONTEXT FROM CAREGIVER:
${additionalContext || 'None provided.'}

INSTRUCTIONS:
Write a formal appeal letter in full. Include:
1. Opening: patient info, member ID and group number if provided, claim/auth reference numbers, and date of denial
2. Clear statement that you are appealing the denial
3. Medical necessity argument — explain why this service is clinically appropriate given the patient's conditions and situation; reference the conditions and medications provided
4. Address the stated denial reason directly and rebut it
5. Request for expedited review if the denial affects ongoing care
6. Closing with contact request and professional sign-off

Write the letter as if it is being sent by the caregiver. Use the caregiver name "${caregiverName || 'The caregiver'}" for the signature. Date the letter ${new Date(`${localDate(data.today)}T12:00:00`).toLocaleDateString('en-US', { dateStyle: 'long' })}. Do NOT include placeholders like [INSERT X] — if information is missing, write around it naturally. Return ONLY the letter text with no preamble or explanation.`;

    const anthropic = new Anthropic.default({ apiKey: process.env.ANTHROPIC_API_KEY });
    const response = await anthropic.messages.create({
      model: 'claude-opus-5-5',
      max_tokens: 2048,
      messages: [{ role: 'user', content: prompt }],
    });

    const letter = response.content?.[0]?.text || '';
    return { letter };
  });
