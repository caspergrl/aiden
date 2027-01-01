import { useEffect, useId, useRef, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from './firebase';
import { serif, sans } from './theme';
import { Sheet, primary, secondary, quiet, body } from './HelpCard';
import { FieldError, ERROR_RED } from './validation';
import { acceptTerms, aiIsOn, setAiAsker, turnAi } from './consent';

// Agreeing to the terms, and to using AI. Kept identical in the web and mobile
// apps. `onOpen('terms' | 'privacy')` shows a document inside the app; without
// it the links open the website's pages.

const TEXT = '#2B2528';
const ROSE = '#904848';
const TRY_AGAIN = "That didn't save. Check your connection and try again.";

function DocLink({ to, onOpen, children }) {
  const style = { color: ROSE, fontWeight: 600, fontSize: 'inherit', fontFamily: 'inherit', textDecoration: 'underline', background: 'none', border: 'none', padding: 0, cursor: 'pointer' };
  return onOpen
    ? <button type="button" style={style} onClick={e => { e.preventDefault(); onOpen(to); }}>{children}</button>
    : <a href={`/${to}`} target="_blank" rel="noopener" style={style}>{children}</a>;
}

/** The box to tick when creating an account. */
export function TermsCheckbox({ checked, onChange, error, onOpen }) {
  const id = useId();
  return (
    <div>
      <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
        <input id={id} type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} aria-invalid={!!error} aria-describedby={`${id}-more`}
          style={{ width: 22, height: 22, margin: 0, flexShrink: 0, accentColor: ROSE, outline: error ? `2px solid ${ERROR_RED}` : undefined, borderRadius: 4, cursor: 'pointer' }} />
        <div style={{ fontSize: 14, lineHeight: '22px', color: TEXT, fontFamily: sans }}>
          <label htmlFor={id} style={{ cursor: 'pointer' }}>I agree to Aiden's terms and privacy policy.</label>{' '}
          <span id={`${id}-more`}>Read the <DocLink to="terms" onOpen={onOpen}>Terms of Service</DocLink> and <DocLink to="privacy" onOpen={onOpen}>Privacy Policy</DocLink>.</span>
        </div>
      </div>
      <FieldError msg={error} />
    </div>
  );
}

/** Shown in place of the app until the current terms are agreed to. */
export function TermsGate({ uid, onAgreed, onSignOut, onOpen }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function agree() {
    setBusy(true); setError('');
    try { await acceptTerms(uid); onAgreed(); }
    catch (e) { console.error('Terms not saved:', e?.code); setError(TRY_AGAIN); setBusy(false); }
  }
  return (
    <main style={{ minHeight: '100%', boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, background: '#fff' }}>
      <div style={{ width: '100%', maxWidth: 400 }}>
        <h1 style={{ fontFamily: serif, fontSize: 26, fontWeight: 400, lineHeight: 1.3, color: TEXT, marginBottom: 12 }}>Before you continue</h1>
        <p style={{ ...body, fontSize: 16, marginBottom: 24 }}>
          Please read Aiden's <DocLink to="terms" onOpen={onOpen}>Terms of Service</DocLink> and <DocLink to="privacy" onOpen={onOpen}>Privacy Policy</DocLink>, even if you agreed to an earlier version. They cover what we store, the companies that help us run Aiden, and what the AI features send. You need to agree to them to use Aiden.
        </p>
        {error && <p role="alert" style={{ ...body, color: ERROR_RED, marginBottom: 12 }}>{error}</p>}
        <button type="button" onClick={agree} disabled={busy} style={{ ...primary, opacity: busy ? 0.6 : 1 }}>{busy ? 'Saving…' : 'I agree'}</button>
        <button type="button" onClick={onSignOut} style={{ ...quiet, marginTop: 8 }}>Sign out</button>
      </div>
    </main>
  );
}

const WhatIsSent = () => (
  <>
    <p style={{ ...body, color: TEXT }}>Aiden's AI features use Claude, a service run by another company, <strong>Anthropic</strong>. When you use one, we send Anthropic:</p>
    <ul style={{ ...body, color: TEXT, paddingLeft: 20, margin: '8px 0 12px', listStyle: 'disc' }}>
      <li style={{ marginBottom: 8 }}>What you type or upload for it, such as questions, insurance card photos and medication lists.</li>
      <li style={{ marginBottom: 8 }}>What it needs from the profile of the person you care for. This can include their first name or nickname, age, state, health conditions, medications, insurance plan, care team, appointments, notes, and the names of files you’ve uploaded.</li>
      <li>For an insurance appeal letter only, their full name, date of birth and member ID too.</li>
    </ul>
    <p style={{ ...body, color: TEXT, marginBottom: 12 }}>We don’t send the email, phone number, street address or city saved in their profile. Anything you type or upload is sent as it is, so leave out details you don’t want to share.</p>
    <p style={{ ...body, color: TEXT }}>Nothing is sent unless you use an AI feature, and the rest of Aiden works without them. The AI can make mistakes, so check anything important with a professional.</p>
  </>
);

/** Asks before the first use of AI. Render once while someone is signed in. */
export function AiPermission({ uid, onOpen }) {
  const on = useRef(false);
  const answer = useRef(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  function finish(ok) {
    answer.current?.(ok); answer.current = null;
    setOpen(false); setBusy(false);
  }
  useEffect(() => {
    on.current = false;
    let first;
    const loaded = new Promise(resolve => { first = resolve; });
    const stop = onSnapshot(doc(db, 'users', uid), s => { on.current = aiIsOn(s.data()); first(); }, () => first());
    const ask = async () => {
      await loaded;
      if (on.current) return true;
      answer.current?.(false);
      setError(''); setOpen(true);
      return new Promise(resolve => { answer.current = resolve; });
    };
    setAiAsker(ask);
    return () => { stop(); first(); setAiAsker(null); finish(false); };
  }, [uid]);

  // This can open on top of another dialog, which would also close on Escape and
  // lose what's in it. The browser still closes this one.
  useEffect(() => {
    if (!open) return;
    const keep = e => { if (e.key === 'Escape') e.stopImmediatePropagation(); };
    window.addEventListener('keydown', keep, true);
    return () => window.removeEventListener('keydown', keep, true);
  }, [open]);

  async function agree() {
    setBusy(true); setError('');
    try { await turnAi(uid, true); on.current = true; finish(true); }
    catch (e) { console.error('AI permission not saved:', e?.code); setError(TRY_AGAIN); setBusy(false); }
  }
  if (!open) return null;
  return (
    <Sheet title="Use AI with Aiden?" onClose={() => finish(false)} stayOpen>
      <WhatIsSent />
      <p style={{ ...body, color: TEXT, marginTop: 12 }}>You can turn this off any time in your account settings. See our <DocLink to="privacy" onOpen={onOpen}>Privacy Policy</DocLink>.</p>
      {error && <p role="alert" style={{ ...body, color: ERROR_RED, marginTop: 12 }}>{error}</p>}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 20 }}>
        <button type="button" onClick={agree} disabled={busy} style={{ ...primary, opacity: busy ? 0.6 : 1 }}>{busy ? 'Saving…' : 'Agree and continue'}</button>
        <button type="button" onClick={() => finish(false)} disabled={busy} style={secondary}>Not now</button>
      </div>
    </Sheet>
  );
}

/** The on/off choice in account settings. */
export function AiSetting({ uid }) {
  const [on, setOn] = useState(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => onSnapshot(doc(db, 'users', uid), s => setOn(aiIsOn(s.data())), () => setError("This couldn't be loaded. Check your connection.")), [uid]);
  async function change(next) {
    setBusy(true); setError('');
    try { await turnAi(uid, next); setOpen(false); }
    catch (e) { console.error('AI setting not saved:', e?.code); setError(TRY_AGAIN); }
    setBusy(false);
  }
  return (
    <div>
      <h2 style={{ fontSize: 16, fontWeight: 700, color: TEXT, fontFamily: sans, marginBottom: 4 }}>AI features</h2>
      <p style={{ ...body, marginBottom: 12 }}>
        {on === null ? 'Loading…' : on
          ? "On. When you use one, the information it needs is sent to Anthropic, the company that runs the AI."
          : "Off. Ask Aiden, care guidance and card reading won't send anything until you turn this on."}
      </p>
      {error && !open && <p role="alert" style={{ ...body, color: ERROR_RED, marginBottom: 12 }}>{error}</p>}
      {on !== null && (
        <button type="button" disabled={busy} onClick={() => (on ? change(false) : setOpen(true))} style={{ ...secondary, width: 'auto', opacity: busy ? 0.6 : 1 }}>
          {on ? 'Turn off AI features' : 'Turn on AI features'}
        </button>
      )}
      {open && (
        <Sheet title="Turn on AI features?" onClose={() => setOpen(false)}>
          <WhatIsSent />
          {error && <p role="alert" style={{ ...body, color: ERROR_RED, marginTop: 12 }}>{error}</p>}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 20 }}>
            <button type="button" onClick={() => change(true)} disabled={busy} style={{ ...primary, opacity: busy ? 0.6 : 1 }}>{busy ? 'Saving…' : 'Agree and turn on'}</button>
            <button type="button" onClick={() => setOpen(false)} disabled={busy} style={secondary}>Not now</button>
          </div>
        </Sheet>
      )}
    </div>
  );
}
