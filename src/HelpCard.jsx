import { useEffect, useId, useRef, useState } from 'react';
import { Car, Check, ChevronLeft, ChevronRight, Clock, Copy, HeartHandshake, Mail, MessageSquare, Pill, Trash2, X } from 'lucide-react';
import { serif, sans } from './theme';
import { useFieldErrors, FieldError, ERROR_RED, requiredError } from './validation';
import {
  MAX_HELPERS, closeRequest, createRequest, fmtDay, helpMessage, openRequests, removeHelper,
  requestState, taskTitle, taskWhen, todayISO, useHelp,
} from './helpRequests';
import { serverMessage } from './serverMessage';

// "Need a hand?" on the Care page. Personal accounts only: businesses have
// teams. Kept identical in the web and mobile apps.

const MUTED = '#71656B';
const ROSE = '#904848';
const STATES = {
  waiting:    { label: 'Waiting to hear', Icon: Clock, bg: '#ECECF5', color: '#474C72' },
  accepted:   { label: 'Said yes',        Icon: Check, bg: '#E6EFE4', color: '#3E5A3A' },
  declined:   { label: "Can't make it",   Icon: X,     bg: '#FAECEA', color: ROSE },
  unanswered: { label: 'No answer yet',   Icon: Clock, bg: '#FAECEA', color: ROSE },
};
const KINDS = [['ride', Car, 'A ride'], ['refill', Pill, 'Refill pickup']];

export const primary = { width: '100%', minHeight: 48, background: ROSE, color: '#fff', border: 'none', borderRadius: 14, padding: '12px 16px', fontSize: 16, fontWeight: 600, fontFamily: sans, cursor: 'pointer' };
export const secondary = { ...primary, background: '#F5F1EE', color: '#2B2528' };
export const quiet = { ...primary, background: 'none', color: ROSE };
export const label = { display: 'block', fontSize: 14, fontWeight: 600, color: '#2B2528', fontFamily: sans, marginBottom: 6 };
export const body = { fontSize: 15, color: MUTED, fontFamily: sans, lineHeight: 1.5 };
export const field = bad => ({ width: '100%', boxSizing: 'border-box', minHeight: 48, background: '#F7F5F2', border: `1px solid ${bad ? ERROR_RED : '#E2E2E2'}`, borderRadius: 12, padding: '11px 14px', fontSize: 16, fontFamily: sans, color: '#2B2528' });
const chip = on => ({ flex: '1 1 130px', minHeight: 48, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 12, padding: '10px 14px', cursor: 'pointer', fontSize: 15, fontWeight: 600, fontFamily: sans, color: on ? ROSE : '#2B2528', background: on ? '#FAECEA' : '#F7F5F2', border: `1px solid ${on ? ROSE : 'transparent'}` });

const firstNameOf = r => r.nickname || r.name?.split(' ')[0] || '';
const addressOf = r => [r?.street, r?.city, [r?.state, r?.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ');
function to24h(t) { // '10:30 AM' → '10:30'
  const m = /^(\d{1,2}):(\d{2})\s*([AP])M$/i.exec((t || '').trim());
  return m ? `${String((Number(m[1]) % 12) + (m[3].toUpperCase() === 'P' ? 12 : 0)).padStart(2, '0')}:${m[2]}` : '';
}

export default function HelpCard({ uid, userName = '', recipients, appointments }) {
  const { requests, helpers, failed } = useHelp(uid);
  const [view, setView] = useState(null); // { name: 'ask' | 'request' | 'helpers', id?, from? }
  const open = openRequests(requests || []);
  const current = view?.id && requests?.find(r => r.id === view.id);
  // Closed here or on another device: the live list says so before the save finishes
  const closed = !!current && ['done', 'cancelled'].includes(current.status);
  useEffect(() => { if (closed && view?.name === 'request') setView(null); }, [closed, view?.name]);

  return (
    <section aria-label="Help from family and friends" style={{ background: '#fff', borderRadius: 20, padding: 16, boxShadow: '0 0 0 1px #E2E2E2', margin: '16px 0' }}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
        <HeartHandshake size={24} color={ROSE} aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 style={{ fontFamily: serif, fontSize: 20, fontWeight: 400, color: '#2B2528', lineHeight: 1.3 }}>Need a hand?</h2>
          <p style={{ ...body, marginTop: 2 }}>Ask a relative or friend for a ride or a refill pickup. They don't need an account.</p>
        </div>
      </div>

      {failed && <p role="alert" style={{ ...body, color: ROSE, marginTop: 12 }}>Your requests couldn't be loaded. Check your connection and try again.</p>}

      {open.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 16 }}>
          {open.map(r => (
            <button key={r.id} onClick={() => setView({ name: 'request', id: r.id })}
              style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, background: 'none', border: 'none', padding: '4px 0', textAlign: 'left', cursor: 'pointer', fontFamily: sans }}>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 16, fontWeight: 600, color: '#2B2528' }}>{taskTitle(r)}</span>
                <span style={{ display: 'block', fontSize: 14, color: MUTED, margin: '2px 0 6px' }}>{r.helperName} · {taskWhen(r)}</span>
                <StateTag state={requestState(r)} />
              </span>
              <ChevronRight size={18} color={MUTED} aria-hidden="true" style={{ flexShrink: 0 }} />
            </button>
          ))}
        </div>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 16 }}>
        <button onClick={() => setView({ name: 'ask' })} style={{ ...primary, width: 'auto', flex: '1 1 160px', maxWidth: 320 }}>Ask for help</button>
        {helpers.length > 0 && <button onClick={() => setView({ name: 'helpers' })} style={{ ...quiet, width: 'auto' }}>My helpers</button>}
      </div>

      {view?.name === 'ask' && (
        <Ask uid={uid} userName={userName} recipients={recipients} appointments={appointments} helpers={helpers} from={view.from}
          onClose={() => setView(null)} onSent={id => setView({ name: 'request', id, sending: true })} />
      )}
      {view?.name === 'request' && !closed && (current
        ? <Request key={current.id} uid={uid} request={current} sending={view.sending} onClose={() => setView(null)} onAskAgain={() => setView({ name: 'ask', from: current })} />
        : <Sheet title="One moment" onClose={() => setView(null)}><p role="status" style={body}>Loading…</p></Sheet>)}
      {view?.name === 'helpers' && <Helpers uid={uid} helpers={helpers} requests={requests || []} onClose={() => setView(null)} />}
    </section>
  );
}

// The last full day a link works (the server allows until the next morning)
const lastDay = r => new Date(r.expiresAtMs - 432e5).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });

function StateTag({ state }) {
  const { label: words, Icon, bg, color } = STATES[state];
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: bg, color, borderRadius: 8, padding: '3px 10px', fontSize: 14, fontWeight: 600, fontFamily: sans }}>
      <Icon size={14} aria-hidden="true" /> {words}
    </span>
  );
}

// A native modal dialog: it sits above everything (the tab bar included), keeps
// focus inside, and closes with Escape.
// `stayOpen`: a tap outside doesn't close it, so typing isn't lost by accident
export function Sheet({ title, onClose, onBack, stayOpen = false, children }) {
  const ref = useRef(null);
  const id = useId();
  useEffect(() => { const d = ref.current; d.showModal(); d.querySelector('h2').focus(); return () => d.close(); }, []);
  const icon = { display: 'flex', alignItems: 'center', justifyContent: 'center', width: 44, height: 44, background: 'none', border: 'none', cursor: 'pointer', color: MUTED, flexShrink: 0 };
  return (
    <dialog ref={ref} className="help-sheet" aria-labelledby={id}
      // Backing out of a file picker inside the sheet also sends "cancel"
      onCancel={e => { if (e.target !== ref.current) return; e.preventDefault(); onClose(); }} onMouseDown={e => { if (!stayOpen && e.target === ref.current) onClose(); }}>
      <style>{`
        .help-sheet { border: none; padding: 0; background: #fff; color: #2B2528; width: 100%; max-width: 480px; max-height: 88vh; max-height: 88dvh; overflow-y: auto; overscroll-behavior: contain; border-radius: 20px; margin: auto; }
        .help-sheet::backdrop { background: rgba(0,0,0,0.42); }
        @media (max-width: 640px) { .help-sheet { max-width: 100%; margin: auto 0 0; border-radius: 20px 20px 0 0; } }
      `}</style>
      <div style={{ padding: '12px 20px calc(24px + env(safe-area-inset-bottom, 0px))' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, margin: '0 -12px 12px 0' }}>
          {onBack && <button type="button" onClick={onBack} aria-label="Back" style={{ ...icon, marginLeft: -12 }}><ChevronLeft size={22} /></button>}
          <h2 id={id} tabIndex={-1} style={{ outline: 'none', flex: 1, fontFamily: serif, fontSize: 22, fontWeight: 400, lineHeight: 1.3 }}>{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" style={icon}><X size={20} /></button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

function Ask({ uid, userName, recipients, appointments, helpers, from, onClose, onSent }) {
  const knownName = userName.trim().split(/\s+/)[0] || '';
  // When asking someone else, the person who couldn't help isn't offered again
  const choices = helpers.filter(h => h.id !== from?.helperId);
  const full = helpers.length >= MAX_HELPERS;
  const [f, setF] = useState(() => ({
    kind: from?.kind || 'ride',
    recipientId: from?.recipientId || (recipients.length === 1 ? recipients[0].id : ''),
    helperId: choices[0]?.id || '', helperName: '', ownerName: knownName || from?.ownerName || '',
    date: from && from.date >= todayISO() ? from.date : '', time: from?.time || '', note: from?.note || '',
    shareAddress: from?.shareAddress || false, pickup: from?.pickup || '', dropoff: from?.dropoff || '', pharmacy: from?.pharmacy || '',
  }));
  const [apptId, setApptId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const id = useId();
  const set = patch => setF(p => ({ ...p, ...patch }));
  const ride = f.kind === 'ride';
  const person = recipients.find(r => r.id === f.recipientId);
  const { errors, check } = useFieldErrors(sub => ({
    recipientId: sub && !f.recipientId ? "Choose who it's for" : '',
    helperName: f.helperId ? '' : requiredError(f.helperName, 'Their name', sub),
    ownerName: requiredError(f.ownerName, 'Your name', sub),
    date: requiredError(f.date, 'A date', sub) || (sub && f.date < todayISO() ? 'Choose today or a later date' : ''),
    time: ride ? requiredError(f.time, 'A time', sub) : '',
  }));
  const upcoming = appointments
    .filter(a => a.date >= todayISO() && a.status !== 'cancelled' && recipients.some(r => r.id === a.recipientId))
    .sort((a, b) => a.date.localeCompare(b.date)).slice(0, 20);

  function pickAppointment(value) {
    setApptId(value);
    const a = upcoming.find(x => x.id === value);
    if (a) set({ recipientId: a.recipientId, date: a.date, time: to24h(a.time), dropoff: a.location || '', pickup: addressOf(recipients.find(r => r.id === a.recipientId)) });
  }

  async function submit(e) {
    e.preventDefault();
    if (busy || !check()) return;
    setBusy(true); setError('');
    try {
      const newId = await createRequest({ ...f, forName: firstNameOf(person) });
      // The new request replaces the one nobody took
      if (from) closeRequest(uid, from.id, 'cancelled').catch(err => console.error('Closing the old request failed:', err.code));
      onSent(newId);
    } catch (err) {
      console.error('Creating the request failed:', err.code);
      const explained = ['functions/invalid-argument', 'functions/failed-precondition', 'functions/resource-exhausted'].includes(err.code);
      setError(explained ? serverMessage(err) : "That didn't go through. Check your connection and try again.");
      setBusy(false);
    }
  }

  return (
    <Sheet title={from ? 'Ask someone else' : 'Ask for help'} onClose={onClose}>
      <form onSubmit={submit} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div role="group" aria-label="What do you need?">
          <span style={label}>What do you need?</span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {KINDS.map(([k, Icon, words]) => (
              <button key={k} type="button" aria-pressed={f.kind === k} onClick={() => set({ kind: k })} style={chip(f.kind === k)}><Icon size={18} aria-hidden="true" /> {words}</button>
            ))}
          </div>
        </div>

        {ride && upcoming.length > 0 && !from && (
          <div>
            <label htmlFor={`${id}a`} style={label}>Is it for an appointment?</label>
            <select id={`${id}a`} value={apptId} onChange={e => pickAppointment(e.target.value)} style={field()}>
              <option value="">No, something else</option>
              {upcoming.map(a => <option key={a.id} value={a.id}>{a.title}, {fmtDay(a.date)}</option>)}
            </select>
          </div>
        )}

        {recipients.length > 1 && (
          <div role="group" aria-label="Who is it for?">
            <span style={label}>Who is it for?</span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {recipients.map(r => (
                <button key={r.id} type="button" aria-pressed={f.recipientId === r.id} style={chip(f.recipientId === r.id)}
                  onClick={() => set({ recipientId: r.id, ...(f.shareAddress ? { pickup: addressOf(r) } : {}) })}>{firstNameOf(r)}</button>
              ))}
            </div>
            <FieldError msg={errors.recipientId} />
          </div>
        )}

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px 12px' }}>
          <div style={{ flex: '1 1 150px', minWidth: 0 }}>
            <label htmlFor={`${id}d`} style={label}>{ride ? 'Date' : 'Needed by'}</label>
            <input id={`${id}d`} type="date" min={todayISO()} value={f.date} onChange={e => set({ date: e.target.value })} style={field(errors.date)} />
            <FieldError msg={errors.date} />
          </div>
          <div style={{ flex: '1 1 150px', minWidth: 0 }}>
            <label htmlFor={`${id}t`} style={label}>{ride ? 'Time' : 'Time (optional)'}</label>
            <input id={`${id}t`} type="time" value={f.time} onChange={e => set({ time: e.target.value })} style={field(errors.time)} />
            <FieldError msg={errors.time} />
          </div>
        </div>

        {ride ? (
          <div>
            <label style={{ display: 'flex', gap: 12, alignItems: 'flex-start', cursor: 'pointer', minHeight: 44 }}>
              <input type="checkbox" checked={f.shareAddress} style={{ width: 22, height: 22, flexShrink: 0, accentColor: ROSE }}
                onChange={e => set({ shareAddress: e.target.checked, ...(e.target.checked && !f.pickup ? { pickup: addressOf(person) } : {}) })} />
              <span>
                <span style={{ ...label, marginBottom: 2 }}>Share the addresses</span>
                <span style={{ ...body, fontSize: 14, display: 'block' }}>They'll see them only after they say yes.</span>
              </span>
            </label>
            {f.shareAddress && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 12 }}>
                <div><label htmlFor={`${id}p`} style={label}>Pick up from</label><input id={`${id}p`} value={f.pickup} maxLength={200} onChange={e => set({ pickup: e.target.value })} style={field()} /></div>
                <div><label htmlFor={`${id}o`} style={label}>Take to</label><input id={`${id}o`} value={f.dropoff} maxLength={200} onChange={e => set({ dropoff: e.target.value })} style={field()} /></div>
              </div>
            )}
          </div>
        ) : (
          <div>
            <label htmlFor={`${id}ph`} style={label}>Pharmacy (optional)</label>
            <input id={`${id}ph`} value={f.pharmacy} maxLength={200} onChange={e => set({ pharmacy: e.target.value })} placeholder="Name and street" style={field()} />
            <p style={{ ...body, fontSize: 14, marginTop: 6 }}>They'll see it only after they say yes.</p>
          </div>
        )}

        <div>
          {choices.length > 0 && (
            <>
              <label htmlFor={`${id}h`} style={label}>Who would you like to ask?</label>
              <select id={`${id}h`} value={f.helperId} onChange={e => set({ helperId: e.target.value })} style={field()}>
                {choices.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}
                {!full && <option value="">Someone new</option>}
              </select>
            </>
          )}
          {!f.helperId && (
            <div style={{ marginTop: choices.length ? 12 : 0 }}>
              <label htmlFor={`${id}n`} style={label}>{choices.length ? 'Their name' : 'Who would you like to ask?'}</label>
              <input id={`${id}n`} value={f.helperName} maxLength={60} autoComplete="off" onChange={e => set({ helperName: e.target.value })} placeholder="e.g. Sam" style={field(errors.helperName)} />
              <FieldError msg={errors.helperName} />
            </div>
          )}
        </div>

        {!knownName && (
          <div>
            <label htmlFor={`${id}y`} style={label}>Your first name</label>
            <input id={`${id}y`} value={f.ownerName} maxLength={60} autoComplete="given-name" onChange={e => set({ ownerName: e.target.value })} style={field(errors.ownerName)} />
            <FieldError msg={errors.ownerName} />
          </div>
        )}

        <div>
          <label htmlFor={`${id}m`} style={label}>Add a note (optional)</label>
          <textarea id={`${id}m`} rows={2} value={f.note} maxLength={300} onChange={e => set({ note: e.target.value })} style={{ ...field(), resize: 'vertical' }} />
          <p style={{ ...body, fontSize: 14, marginTop: 6 }}>They'll see this before they answer, so leave out medical details.</p>
        </div>

        {error && <p role="alert" style={{ ...body, color: ROSE }}>{error}</p>}
        <button type="submit" disabled={busy} style={{ ...primary, opacity: busy ? 0.7 : 1 }}>{busy ? 'One moment…' : 'Next: send it'}</button>
      </form>
    </Sheet>
  );
}

function Request({ uid, request: r, sending, onClose, onAskAgain }) {
  const state = requestState(r);
  const [share, setShare] = useState(!!sending);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function close(status) {
    setBusy(true); setError('');
    try { await closeRequest(uid, r.id, status); }
    catch (e) { console.error('Updating the request failed:', e.code); setError("That didn't save. Check your connection and try again."); setBusy(false); }
  }

  if (share && state === 'waiting') {
    return (
      <Sheet title={`Send it to ${r.helperName}`} onClose={onClose} onBack={sending ? undefined : () => setShare(false)}>
        <SendOptions request={r} />
        <p style={{ ...body, fontSize: 14, marginTop: 16 }}>
          This link is only for {r.helperName}. It works until {lastDay(r)}, and their answer will show on your Care page.
        </p>
        <button onClick={onClose} style={{ ...primary, marginTop: 16 }}>Done</button>
      </Sheet>
    );
  }

  const says = {
    waiting: `${r.helperName} hasn't answered yet.`,
    accepted: `${r.helperName} said yes.`,
    declined: r.backedOut ? `${r.helperName} can't make it after all.` : `${r.helperName} can't make it this time.`,
    unanswered: `${r.helperName} didn't answer, and the link has ended.`,
  }[state];
  const stuck = state === 'declined' || state === 'unanswered';

  return (
    <Sheet title={taskTitle(r)} onClose={onClose}>
      <p style={{ ...body, color: '#2B2528', marginBottom: 12 }}>{taskWhen(r)}</p>
      <StateTag state={state} />
      <p role="status" style={{ ...body, margin: '12px 0' }}>{says}</p>
      {r.kind === 'ride' && !r.shareAddress && !stuck && <p style={{ ...body, marginBottom: 12 }}>You didn't share the addresses, so let them know where to go.</p>}
      {error && <p role="alert" style={{ ...body, color: ROSE, marginBottom: 12 }}>{error}</p>}

      {confirming ? (
        <>
          <p style={{ ...body, color: '#2B2528', marginBottom: 12 }}>Aiden can't message {r.helperName} for you, so please let them know it's cancelled.</p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <button disabled={busy} onClick={() => close('cancelled')} style={primary}>Cancel this request</button>
            <button disabled={busy} onClick={() => setConfirming(false)} style={secondary}>Keep it</button>
          </div>
        </>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {state === 'waiting' && <button onClick={() => setShare(true)} style={primary}>Send the link again</button>}
          {state === 'accepted' && <button disabled={busy} onClick={() => close('done')} style={primary}>Mark as done</button>}
          {stuck && <button onClick={onAskAgain} style={primary}>Ask someone else</button>}
          {stuck
            ? <button disabled={busy} onClick={() => close('cancelled')} style={secondary}>I'll take care of it</button>
            : <button onClick={() => setConfirming(true)} style={quiet}>Cancel request</button>}
        </div>
      )}
    </Sheet>
  );
}

function SendOptions({ request }) {
  const [copied, setCopied] = useState('');
  const message = helpMessage(request);
  const row = { display: 'flex', alignItems: 'center', gap: 12, minHeight: 48, padding: '12px 16px', background: '#F7F5F2', border: 'none', borderRadius: 14, textDecoration: 'none', color: '#2B2528', fontFamily: sans, fontSize: 16, fontWeight: 600, cursor: 'pointer', width: '100%', boxSizing: 'border-box', textAlign: 'left' };
  async function copy() {
    try { await navigator.clipboard.writeText(message); setCopied('yes'); setTimeout(() => setCopied(''), 2500); }
    catch { setCopied('no'); }
  }
  return (
    <>
      <p style={{ ...body, marginBottom: 12 }}>Send this from your own phone or email. It doesn't say what the task is.</p>
      <p style={{ ...body, color: '#2B2528', background: '#F7F5F2', borderRadius: 14, padding: 16, marginBottom: 16, overflowWrap: 'anywhere' }}>{message}</p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <a href={`sms:?&body=${encodeURIComponent(message)}`} style={row}><MessageSquare size={20} color={ROSE} aria-hidden="true" /> Text message</a>
        <a href={`mailto:?subject=${encodeURIComponent('Could you give me a hand?')}&body=${encodeURIComponent(message)}`} style={row}><Mail size={20} color={ROSE} aria-hidden="true" /> Email</a>
        <button type="button" onClick={copy} style={row}>
          {copied === 'yes' ? <Check size={20} color={ROSE} aria-hidden="true" /> : <Copy size={20} color={ROSE} aria-hidden="true" />}
          <span role="status">{copied === 'yes' ? 'Copied' : copied === 'no' ? "Couldn't copy. Press and hold the message above." : 'Copy message'}</span>
        </button>
      </div>
    </>
  );
}

function Helpers({ uid, helpers, requests, onClose }) {
  const [removing, setRemoving] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function remove() {
    setBusy(true); setError('');
    try { await removeHelper(uid, removing.id, requests); }
    catch (e) { console.error('Removing the helper failed:', e.code); setError("That didn't save. Check your connection and try again."); }
    setBusy(false);
  }
  if (removing && helpers.some(h => h.id === removing.id)) {
    return (
      <Sheet title={`Remove ${removing.name}?`} onClose={onClose}>
        <p style={{ ...body, marginBottom: 16 }}>Any open requests you've sent them will be cancelled and their links will stop working. Aiden won't message them.</p>
        {error && <p role="alert" style={{ ...body, color: ROSE, marginBottom: 12 }}>{error}</p>}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <button disabled={busy} onClick={remove} style={primary}>Remove {removing.name}</button>
          <button disabled={busy} onClick={() => { setRemoving(null); setError(''); }} style={secondary}>Keep them</button>
        </div>
      </Sheet>
    );
  }
  return (
    <Sheet title="My helpers" onClose={onClose}>
      <p style={{ ...body, marginBottom: 12 }}>Helpers see only the requests you send them. You can have up to {MAX_HELPERS}, and new ones are added when you ask for help.</p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {helpers.map(h => (
          <div key={h.id} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ flex: 1, minWidth: 0, fontSize: 16, fontWeight: 600, fontFamily: sans, overflowWrap: 'anywhere' }}>{h.name}</span>
            <button onClick={() => { setRemoving(h); setBusy(false); setError(''); }} aria-label={`Remove ${h.name}`} style={{ width: 44, height: 44, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'none', border: 'none', cursor: 'pointer', color: MUTED }}><Trash2 size={18} /></button>
          </div>
        ))}
        {helpers.length === 0 && <p style={body}>You haven't added any helpers.</p>}
      </div>
    </Sheet>
  );
}
