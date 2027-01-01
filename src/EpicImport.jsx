import { useEffect, useMemo, useRef, useState } from 'react';
import { arrayUnion, collection, deleteField, doc, FieldPath, getDoc, getDocs, query, where, writeBatch } from 'firebase/firestore';
import { ChevronRight, Download, Loader2 } from 'lucide-react';
import { db } from './firebase';
import { Sheet, primary, secondary, quiet, label, body, field } from './HelpCard';
import { useFieldErrors, FieldError, requiredError } from './validation';
import { SEX_OPTIONS, dobError, sexError } from './personBasics';
import { clearTokens, loadTokens } from './secureTokens';
import { addressRecord } from './address';
import { withCard } from './insuranceCard';
import { EPIC_FHIR_R4, startEpicOAuth } from './epic';
import { SHOW_EPIC } from './epicProfile';
import { SIGN_IN_AGAIN, epicPlan, fetchEpicRecords, looksLikeSamePerson, shareWith } from './epicRecords';

// Bringing someone's MyChart record into their profile: sign in, say whose it
// is, choose what to add, save. Personal accounts only, so one family's records
// never reach a business. (Same in the web and mobile apps.)

const TEXT = '#2B2528';
const MUTED = '#71656B';
const ROSE = '#904848';
const box = { background: '#F7F5F2', borderRadius: 14, padding: '12px 14px' };
const short = r => r?.nickname || r?.name?.split(' ')[0] || 'them';
const longDate = d => new Date(`${d}T12:00`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
const statusRef = uid => doc(db, 'users', uid, 'connections', 'status');

async function loadAccounts(uid) {
  const all = (await getDoc(statusRef(uid))).data()?.epicAccounts || {};
  return Object.entries(all).filter(([, a]) => a?.patientId).map(([key, a]) => ({ key, ...a })).sort((a, b) => (a.connectedAt || 0) - (b.connectedAt || 0));
}

/** Connected MyChart records, and whether to offer the feature at all. */
export function useEpicAccounts(uid, enabled, refresh) {
  const [accounts, setAccounts] = useState([]);
  useEffect(() => {
    let live = true;
    if (!uid || !enabled) { setAccounts([]); return undefined; }
    loadAccounts(uid).then(a => live && setAccounts(a), e => console.error('Epic accounts:', e?.code));
    return () => { live = false; };
  }, [uid, enabled, refresh]);
  return { accounts, offered: enabled && (SHOW_EPIC || accounts.length > 0) };
}

/** Removes the connection and its appointments. What was added to profiles stays. */
export async function disconnectEpic(uid, key) {
  await clearTokens(uid, key);
  const snap = await getDocs(query(collection(db, 'users', uid, 'appointments'), where('epicKey', '==', key)));
  const batch = writeBatch(db);
  snap.docs.forEach(d => batch.delete(d.ref));
  batch.update(statusRef(uid), new FieldPath('epicAccounts', key), deleteField());
  await batch.commit();
}

/** The connected records in Settings: whose each one is, import, disconnect. */
export function EpicAccounts({ uid, accounts, recipients, onImport, onConnect, onDisconnected }) {
  const [asking, setAsking] = useState(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  async function disconnect(a) {
    setBusy(true); setProblem('');
    try { await disconnectEpic(uid, a.key); setAsking(null); onDisconnected(); }
    catch (e) { console.error('Epic disconnect:', e?.code); setProblem("That wasn't disconnected. Please try again."); }
    setBusy(false);
  }
  const small = { width: 'auto', flex: 1, fontSize: 15, minHeight: 44, padding: '8px 12px' };
  return (
    <>
      <p style={{ ...body, marginBottom: 16 }}>Bring in medications, allergies, conditions, insurance, doctors and appointments from MyChart. You choose what to keep, and nothing is changed in MyChart.</p>
      {accounts.map(a => {
        const person = recipients.find(r => r.id === a.recipientId);
        return (
          <div key={a.key} style={{ ...box, padding: 16, marginBottom: 16 }}>
            <p style={{ fontSize: 16, fontWeight: 600, color: TEXT }}>{a.patientName || 'MyChart record'}</p>
            <p style={{ ...body, fontSize: 14, marginBottom: 12 }}>
              {person ? `Linked to ${person.name}` : 'Not linked to anyone in Aiden yet'}
              {person && a.lastSync && ` · Last imported ${new Date(a.lastSync).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`}
            </p>
            {asking === a.key ? (
              <>
                <p style={{ ...body, color: TEXT, marginBottom: 12 }}>Appointments from this MyChart will be removed from Aiden. Everything else you imported stays.</p>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" disabled={busy} onClick={() => disconnect(a)} style={{ ...primary, ...small }}>{busy ? 'Disconnecting…' : 'Disconnect'}</button>
                  <button type="button" disabled={busy} onClick={() => setAsking(null)} style={{ ...quiet, ...small }}>Cancel</button>
                </div>
              </>
            ) : (
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" onClick={() => onImport(a.key)} style={{ ...primary, ...small }}>{person ? 'Import' : 'Link and import'}</button>
                <button type="button" onClick={() => setAsking(a.key)} style={{ ...quiet, ...small }}>Disconnect</button>
              </div>
            )}
          </div>
        );
      })}
      <p role="alert" style={{ ...body, color: '#B3261E' }}>{problem}</p>
      <button type="button" onClick={onConnect} style={secondary}>{accounts.length ? 'Connect another MyChart' : 'Connect MyChart'}</button>
    </>
  );
}

export function EpicButton({ onClick, children, style }) {
  return (
    <button type="button" onClick={onClick} style={{ ...secondary, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, fontSize: 15, ...style }}>
      <Download size={17} aria-hidden="true" /> {children}
    </button>
  );
}

/**
 * `start`: { forWho: a recipient's id | 'new' | '', key?, error? }, the last two
 * from finishEpicSignIn. `start.connect` skips the accounts already connected.
 * `onSaved(recipientId)` reloads the app's data.
 */
export default function EpicImport({ uid, start, recipients: everyone, medications, doctors, appointments, canAdd, onClose, onSaved }) {
  const recipients = everyone.filter(r => !r.isSample);
  const [accounts, setAccounts] = useState(null);
  const [key, setKey] = useState(start.key || '');
  const [who, setWho] = useState(null); // a recipient's id, or 'new', once it's settled
  const [records, setRecords] = useState(null);
  const [problem, setProblem] = useState(start.error ? "MyChart wasn't connected. You can try again." : '');
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [done, setDone] = useState(null);
  const asked = recipients.find(r => r.id === start.forWho);
  const account = accounts?.find(a => a.key === key);

  useEffect(() => {
    let live = true;
    loadAccounts(uid).then(list => {
      if (!live) return;
      setAccounts(list);
      // Someone already linked goes straight to their own record
      if (!start.key && !start.error && asked) setKey(list.find(a => a.recipientId === asked.id)?.key || '');
    }, () => live && setProblem("Your connections couldn't be loaded. Please close this and try again."));
    return () => { live = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Read the record as soon as one is chosen
  const patientId = account?.patientId;
  useEffect(() => {
    if (!key || !patientId) return undefined;
    let live = true;
    setRecords(null); setNeedsSignIn(false); setProblem('');
    (async () => {
      try {
        const saved = await loadTokens(uid, key);
        if (!saved?.accessToken || Date.now() > (saved.expiresAt || 0) - 30_000) throw new Error(SIGN_IN_AGAIN);
        const r = await fetchEpicRecords(EPIC_FHIR_R4, saved.accessToken, patientId);
        if (!live) return;
        setRecords(r);
        const linked = recipients.find(x => x.id === account.recipientId);
        // Carry on only when there's nothing to ask: the link and the request agree
        if (linked && (!start.forWho || start.forWho === linked.id)) setWho(linked.id);
        else if (asked && !linked) setWho(asked.id);
      } catch (e) {
        if (!live) return;
        if (e.message === SIGN_IN_AGAIN) setNeedsSignIn(true);
        else { console.error('Epic import:', e.message); setProblem("MyChart couldn't be read just now. Please try again in a few minutes."); }
      }
    })();
    return () => { live = false; };
  }, [key, patientId]); // eslint-disable-line react-hooks/exhaustive-deps

  async function signIn() {
    setProblem('');
    try { await startEpicOAuth(uid, who || start.forWho || account?.recipientId || ''); }
    catch (e) { console.error('Epic:', e?.message); setProblem("MyChart's sign-in page couldn't be opened. Please try again."); }
  }

  const title = done ? 'Saved' : who && records ? 'Choose what to add' : 'Import from MyChart';
  let view;
  if (done) view = <Done result={done} onClose={onClose} />;
  else if (!accounts) view = problem ? null : <Waiting>One moment…</Waiting>;
  else if (!account) {
    const free = accounts.filter(a => !recipients.some(r => r.id === a.recipientId));
    view = <SignIn who={asked ? short(asked) : ''} accounts={start.connect ? [] : start.forWho ? free : accounts} onPick={setKey} onSignIn={signIn} />;
  } else if (needsSignIn) view = <SignIn who={account.patientName || (asked ? short(asked) : '')} again accounts={[]} onSignIn={signIn} />;
  else if (!records) view = problem ? <button type="button" style={primary} onClick={onClose}>Close</button> : <Waiting>Reading {account.patientName ? `${account.patientName}'s` : 'the'} MyChart record…</Waiting>;
  else if (!who) view = <WhoseRecord account={account} records={records} recipients={recipients} canAdd={canAdd} onPick={setWho} />;
  else view = (
    <Review key={who} uid={uid} account={account} records={records} recipient={recipients.find(r => r.id === who) || null}
      medications={medications} doctors={doctors} appointments={appointments}
      onBack={() => setWho(null)} onDone={r => { setDone(r); onSaved(r.id); }} />
  );

  return (
    <Sheet title={title} onClose={onClose} stayOpen={!!records && !done}>
      <p role="alert" style={{ ...body, color: '#B3261E', margin: problem ? '0 0 16px' : 0 }}>{problem}</p>
      {view}
    </Sheet>
  );
}

function Waiting({ children }) {
  return (
    <p role="status" style={{ ...body, display: 'flex', alignItems: 'center', gap: 10, padding: '24px 0' }}>
      <Loader2 size={20} aria-hidden="true" style={{ animation: 'spin 0.8s linear infinite', flexShrink: 0 }} />
      <style>{'@keyframes spin { to { transform: rotate(360deg); } }'}</style>{children}
    </p>
  );
}

function SignIn({ who, accounts, again, onPick, onSignIn }) {
  return (
    <>
      <p style={{ ...body, marginBottom: 16 }}>
        {again
          ? `Sign in to MyChart again to get the latest${who ? ` for ${who}` : ''}. Aiden doesn't stay signed in.`
          : `Sign in to MyChart and Aiden can bring in ${who ? `${who}'s` : 'their'} medications, allergies, conditions, insurance and doctors, so you don't have to type them. You choose what to keep, and nothing is changed in MyChart.`}
      </p>
      {accounts.length > 0 && (
        <div style={{ marginBottom: 16 }}>
          <p style={label}>Already connected</p>
          {accounts.map(a => <Choice key={a.key} onClick={() => onPick(a.key)}>{a.patientName || 'MyChart record'}</Choice>)}
        </div>
      )}
      <button type="button" onClick={onSignIn} style={primary}>{accounts.length ? 'Sign in to a different MyChart' : 'Sign in to MyChart'}</button>
    </>
  );
}

function Choice({ onClick, children, note }) {
  return (
    <button type="button" onClick={onClick} style={{ ...box, width: '100%', minHeight: 52, marginBottom: 8, border: 'none', display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', cursor: 'pointer', font: 'inherit', color: TEXT }}>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 16, fontWeight: 600 }}>{children}</span>
        {note && <span style={{ display: 'block', fontSize: 14, color: MUTED }}>{note}</span>}
      </span>
      <ChevronRight size={18} color={MUTED} aria-hidden="true" />
    </button>
  );
}

function WhoseRecord({ account, records, recipients, canAdd, onPick }) {
  const { person } = useMemo(() => epicPlan({ records, recipient: null, epicKey: account.key }), [records, account.key]);
  const matches = r => looksLikeSamePerson(person, r);
  const sorted = [...recipients].sort((a, b) => matches(b) - matches(a));
  return (
    <>
      <p style={{ ...body, marginBottom: 16 }}>
        This MyChart record is for <strong style={{ color: TEXT }}>{person.name || 'someone without a listed name'}</strong>{person.birthdate && `, born ${longDate(person.birthdate)}`}. Who are they in Aiden?
      </p>
      {sorted.map(r => <Choice key={r.id} onClick={() => onPick(r.id)} note={r.id === account.recipientId ? 'Linked to this record now' : matches(r) ? 'Looks like a match' : ''}>{r.name}</Choice>)}
      {canAdd ? <Choice onClick={() => onPick('new')}>Add {person.name || 'them'} as a new person</Choice>
        : <p style={body}>You already have the most people a personal account can have.</p>}
    </>
  );
}

function Review({ uid, account, records, recipient, medications, doctors, appointments, onBack, onDone }) {
  const plan = useMemo(() => epicPlan({ records, recipient, medications, doctors, appointments, epicKey: account.key }),
    [records, recipient, medications, doctors, appointments, account.key]);
  const { person, sections } = plan;
  const [ticked, setTicked] = useState(() => new Set(sections.flatMap(s => s.items.filter(i => i.checked).map(i => i.id))));
  const [basics, setBasics] = useState({ nickname: '', relationship: '', birthdate: person.birthdate, sex: person.sex });
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const saving = useRef(false);
  const mismatch = recipient && !looksLikeSamePerson(person, recipient);
  const { errors, check } = useFieldErrors(sub => ({
    birthdate: recipient ? '' : dobError(basics.birthdate, sub),
    sex: recipient ? '' : sexError(basics.sex, sub),
    sure: mismatch && !sure ? requiredError('', 'Confirming this is the same person', sub) : '',
  }));
  const set = patch => setBasics(b => ({ ...b, ...patch }));
  const toggle = ids => setTicked(t => {
    const next = new Set(t);
    const on = ids.some(id => !t.has(id));
    ids.forEach(id => (on ? next.add(id) : next.delete(id)));
    return next;
  });

  async function save() {
    if (saving.current || !check()) return;
    saving.current = true; setBusy(true); setProblem('');
    try {
      const chosen = sections.map(s => ({ ...s, items: s.items.filter(i => ticked.has(i.id)) })).filter(s => s.items.length);
      const id = await saveImport({ uid, account, recipient, person, basics, items: chosen.flatMap(s => s.items) });
      onDone({ id, name: recipient ? short(recipient) : basics.nickname.trim() || person.nickname || 'them', isNew: !recipient, sections: chosen });
    } catch (e) {
      console.error('Epic import not saved:', e?.code || e?.message);
      setProblem("Nothing was saved. Please try again.");
      saving.current = false; setBusy(false);
    }
  }

  const name = recipient ? short(recipient) : person.nickname || 'them';
  return (
    <>
      <p style={{ ...body, marginBottom: 16 }}>
        {recipient ? <>From {person.name}'s MyChart, for <strong style={{ color: TEXT }}>{recipient.name}</strong>.</> : <>Adding <strong style={{ color: TEXT }}>{person.name}</strong> from MyChart.</>} Only what's checked is saved.
      </p>

      {mismatch && (
        <div role="alert" style={{ ...box, background: '#F6D886', marginBottom: 16 }}>
          <p style={{ fontSize: 15, fontWeight: 600, color: TEXT, lineHeight: 1.5 }}>Is this the same person?</p>
          <p style={{ fontSize: 15, color: TEXT, lineHeight: 1.5, margin: '4px 0 8px' }}>
            MyChart says {person.name}{person.birthdate && `, born ${longDate(person.birthdate)}`}. Aiden says {recipient.name}{recipient.birthdate && `, born ${longDate(recipient.birthdate)}`}.
          </p>
          <Tick checked={sure} onChange={() => setSure(s => !s)}>Yes, this record is {recipient.name}'s</Tick>
          <FieldError msg={errors.sure && 'Confirm this first, or go back and choose someone else'} style={{ fontSize: 14, color: '#8F1D14' }} />
        </div>
      )}

      {!recipient && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12, marginBottom: 20 }}>
          <label><span style={label}>What you call them</span><input value={basics.nickname} onChange={e => set({ nickname: e.target.value })} placeholder={person.nickname || 'Mom'} style={field()} /></label>
          <label><span style={label}>Relationship</span><input value={basics.relationship} onChange={e => set({ relationship: e.target.value })} placeholder="Parent, Sibling…" style={field()} /></label>
          {!person.birthdate && <label><span style={label}>Date of birth *</span><input type="date" value={basics.birthdate} onChange={e => set({ birthdate: e.target.value })} style={field(errors.birthdate)} /><FieldError msg={errors.birthdate} /></label>}
          {!person.sex && (
            <label><span style={label}>Sex *</span>
              <select value={basics.sex} onChange={e => set({ sex: e.target.value })} style={field(errors.sex)}>
                <option value="">Select</option>{SEX_OPTIONS.map(([id, l]) => <option key={id} value={id}>{l}</option>)}
              </select><FieldError msg={errors.sex} />
            </label>
          )}
        </div>
      )}

      {sections.map(s => (
        <section key={s.id} aria-labelledby={`epic-${s.id}`} style={{ marginBottom: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <h3 id={`epic-${s.id}`} style={{ fontSize: 17, fontWeight: 600, color: TEXT }}>{s.title}</h3>
            {s.items.length > 1 && <button type="button" onClick={() => toggle(s.items.map(i => i.id))} aria-label={`${s.items.every(i => ticked.has(i.id)) ? 'Clear' : 'Select'} all: ${s.title}`} style={{ ...quiet, width: 'auto', minHeight: 44, padding: '0 4px', fontSize: 15 }}>{s.items.every(i => ticked.has(i.id)) ? 'Clear all' : 'Select all'}</button>}
          </div>
          {s.items.map(i => (
            <Tick key={i.id} checked={ticked.has(i.id)} onChange={() => toggle([i.id])} detail={i.detail} note={i.note}>{i.label}</Tick>
          ))}
        </section>
      ))}
      {!sections.length && <p style={{ ...body, ...box, marginBottom: 16 }}>{plan.already ? `There's nothing new. Everything MyChart shared is already on ${name}'s profile.` : 'MyChart had nothing to add.'}</p>}

      <div style={{ ...body, fontSize: 14, display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 20 }}>
        {plan.notListed.length > 0 && <p style={{ color: TEXT }}><strong>Not on MyChart's current list:</strong> {plan.notListed.join(', ')}. They're still in Aiden. Check with the doctor or pharmacist before stopping anything.</p>}
        {plan.missing.length > 0 && <p>MyChart didn't share {plan.missing.join(', ')}, so those may still need adding by hand.</p>}
        {sections.length > 0 && plan.already > 0 && <p>{plan.already} {plan.already === 1 ? 'item is' : 'items are'} already in Aiden and not shown.</p>}
        {sections.some(s => s.id === 'medications') && <p>Please check medications against the bottles or with a pharmacist. MyChart can be out of date.</p>}
      </div>

      <p role="alert" style={{ ...body, color: '#B3261E', marginBottom: problem ? 12 : 0 }}>{problem}</p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <button type="button" onClick={save} disabled={busy} style={{ ...primary, opacity: busy ? 0.7 : 1 }}>
          {busy ? 'Saving…' : !recipient ? `Add ${name}` : ticked.size ? `Save ${ticked.size} ${ticked.size === 1 ? 'item' : 'items'}` : `Link to ${name} without adding anything`}
        </button>
        <button type="button" onClick={onBack} disabled={busy} style={quiet}>{recipient ? `This isn't ${name}` : 'Choose someone else'}</button>
      </div>
    </>
  );
}

function Tick({ checked, onChange, children, detail, note }) {
  return (
    <label style={{ display: 'flex', gap: 12, alignItems: 'flex-start', minHeight: 44, padding: '10px 0', cursor: 'pointer' }}>
      <input type="checkbox" checked={checked} onChange={onChange} style={{ width: 22, height: 22, margin: 0, flexShrink: 0, accentColor: ROSE }} />
      <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
        <span style={{ display: 'block', fontSize: 16, color: TEXT, lineHeight: 1.4 }}>{children}</span>
        {detail && <span style={{ display: 'block', fontSize: 14, color: MUTED, lineHeight: 1.5 }}>{detail}</span>}
        {note && <span style={{ display: 'block', fontSize: 14, fontWeight: 600, color: TEXT, lineHeight: 1.5 }}>{note}</span>}
      </span>
    </label>
  );
}

function Done({ result, onClose }) {
  const meds = result.sections.some(s => s.id === 'medications' && s.items.some(i => i.op.type === 'add'));
  return (
    <>
      <p role="status" style={{ ...body, marginBottom: 12, color: TEXT }}>{result.isNew ? `${result.name} is in Aiden, and MyChart is linked to their profile.` : `MyChart is linked to ${result.name}'s profile.`}</p>
      {result.sections.length > 0 && (
        <ul style={{ ...box, listStyle: 'none', margin: '0 0 16px', color: TEXT, fontSize: 15, lineHeight: 1.8 }}>
          {result.sections.map(s => <li key={s.id}>{s.title}: {s.items.length}</li>)}
        </ul>
      )}
      {meds && <p style={{ ...body, marginBottom: 16 }}>MyChart doesn't say what time each medication is taken. Open a medication to add times.</p>}
      <p style={{ ...body, marginBottom: 20 }}>Ask Aiden will use what's now on {result.name}'s profile. To refresh it later, import from MyChart again.</p>
      <button type="button" onClick={onClose} style={primary}>Done</button>
    </>
  );
}

// Everything is saved together or not at all
async function saveImport({ uid, account, recipient, person, basics, items }) {
  const col = name => collection(db, 'users', uid, name);
  const batch = writeBatch(db);
  const ref = recipient ? doc(col('recipients'), recipient.id) : doc(col('recipients'));
  const fields = {};
  const lists = {};
  let cards = { insuranceCards: recipient?.insuranceCards || [], insurancePlans: recipient?.insurancePlans || [] };
  for (const { op } of items) {
    if (op.type === 'fields') Object.assign(fields, op.fields);
    else if (op.type === 'list') (lists[op.field] ||= []).push(op.value);
    else if (op.type === 'card') cards = withCard(cards, { ...op.card, id: crypto.randomUUID(), source: 'epic_fhir', updatedAt: new Date().toISOString() });
    else if (op.type === 'share') batch.update(doc(col('doctors'), op.id), shareWith(op.ids, ref.id));
    else if (op.type === 'update') batch.update(doc(col(op.col), op.id), op.col === 'appointments' ? { ...op.data, recipientId: ref.id } : op.data);
    else if (op.type === 'delete') batch.delete(doc(col(op.col), op.id));
    else if (op.col === 'doctors') batch.set(doc(col('doctors')), { ...op.data, ...shareWith([], ref.id) });
    else batch.set(doc(col(op.col)), { ...op.data, recipientId: ref.id, createdAt: new Date().toISOString() });
  }
  if (items.some(i => i.op.type === 'card')) Object.assign(fields, cards);
  if (recipient) {
    const changes = { ...fields, ...Object.fromEntries(Object.entries(lists).map(([k, v]) => [k, arrayUnion(...v)])) };
    if (Object.keys(changes).length) batch.update(ref, changes);
  } else {
    batch.set(ref, {
      name: person.name, nickname: basics.nickname.trim() || person.nickname, birthdate: basics.birthdate, sex: basics.sex,
      relationship: basics.relationship.trim() || 'Family', email: '', phone: '', ...addressRecord({}),
      photo: null, notes: '', importantNumbers: [], ...cards, conditions: lists.conditions || [], allergies: lists.allergies || [], ...fields,
    });
  }
  // Appointments brought in before belong to this person too. Without that, Ask
  // Aiden and the profile never see them.
  const removed = new Set(items.filter(i => i.op.type === 'delete' || i.op.type === 'update').map(i => i.op.id));
  const earlier = await getDocs(query(col('appointments'), where('epicKey', '==', account.key)));
  earlier.docs.filter(d => !removed.has(d.id) && d.data().recipientId !== ref.id).forEach(d => batch.update(d.ref, { recipientId: ref.id }));
  batch.update(statusRef(uid), new FieldPath('epicAccounts', account.key), { ...withoutKey(account), recipientId: ref.id, lastSync: Date.now() });
  await batch.commit();
  return ref.id;
}
const withoutKey = ({ key: _key, ...rest }) => rest;
