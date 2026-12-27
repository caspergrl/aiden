import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { serif, sans } from '../theme';
import { fmtDay, fmtTime } from '../helpRequests';

// What a helper sees when they open their link. No account or sign-in.

const MUTED = '#71656B';
const primary = { width: '100%', minHeight: 52, background: '#904848', color: '#fff', border: 'none', borderRadius: 14, padding: '12px 16px', fontSize: 17, fontWeight: 600, fontFamily: sans, cursor: 'pointer' };
const secondary = { ...primary, background: '#F5F1EE', color: '#2B2528' };
const body = { fontSize: 16, color: MUTED, lineHeight: 1.5 };

// This device's key for the link. Whichever device answers first keeps the link.
function deviceKey(token) {
  const name = `aiden-help-${token}`;
  let key = null;
  try { key = localStorage.getItem(name); } catch { /* storage blocked */ }
  if (!key) {
    key = [...crypto.getRandomValues(new Uint8Array(24))].map(b => b.toString(16).padStart(2, '0')).join('');
    try { localStorage.setItem(name, key); } catch { /* works until the page is closed */ }
  }
  return key;
}

const ENDED = {
  missing:   ["This link isn't working", 'Ask the person who sent it for a new one.'],
  expired:   ['This link has ended', 'If they still need a hand, ask the person who sent it for a new one.'],
  cancelled: ['This is no longer needed', "Thanks for being there. There's nothing you need to do."],
  done:      ['All done', 'Thank you for helping.'],
  answered:  ['This has already been answered', 'It can only be opened on the device that answered it. If that was you, go back to that phone or browser, or ask the person who sent it for the details.'],
};

export default function HelpPage() {
  const { token } = useParams();
  const [key] = useState(() => deviceKey(token));
  const [r, setR] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [backingOut, setBackingOut] = useState(false);

  const call = useCallback(async (name, extra) => {
    setBusy(true); setError('');
    try {
      const { data } = await httpsCallable(getFunctions(), name, { timeout: 20000 })({ token, key, ...extra });
      setR(data); setBackingOut(false);
    } catch (e) {
      console.error(`${name} failed:`, e.code);
      setError("That didn't go through. Check your connection and try again.");
    }
    setBusy(false);
  }, [token, key]);
  useEffect(() => { call('openHelpRequest'); }, [call]);
  useEffect(() => {
    const tag = Object.assign(document.createElement('meta'), { name: 'robots', content: 'noindex' });
    document.head.append(tag);
    return () => tag.remove();
  }, []);

  const answer = a => call('answerHelpRequest', { answer: a });
  const alert = error && <p role="alert" style={{ ...body, color: '#904848', marginTop: 16 }}>{error}</p>;

  function content() {
    if (!r) {
      return error
        ? <>{alert}<button onClick={() => call('openHelpRequest')} disabled={busy} style={{ ...primary, marginTop: 16 }}>Try again</button></>
        : <p role="status" style={body}>Loading…</p>;
    }
    if (ENDED[r.state]) {
      const [title, words] = ENDED[r.state];
      return <><Title>{title}</Title><p style={body}>{words}</p></>;
    }

    const owner = r.ownerName || 'Someone you know';
    const what = r.kind === 'ride'
      ? (r.forName ? `Give ${r.forName} a ride` : 'Give a ride')
      : (r.forName ? `Pick up a refill for ${r.forName}` : 'Pick up a refill');
    const when = `${r.kind === 'refill' ? 'By ' : ''}${fmtDay(r.date)}${r.time ? ` at ${fmtTime(r.time)}` : ''}`;
    const task = (
      <div style={{ background: '#FAF7F4', borderRadius: 20, padding: 16, margin: '20px 0' }}>
        <p style={{ fontSize: 20, fontFamily: serif, lineHeight: 1.3 }}>{what}</p>
        <p style={{ fontSize: 16, marginTop: 6 }}>{when}</p>
        {r.note && <p style={{ ...body, marginTop: 12, overflowWrap: 'anywhere' }}>“{r.note}”</p>}
        {r.state === 'accepted' && [['Pick up from', r.pickup], ['Take to', r.dropoff], ['Pharmacy', r.pharmacy]].map(([name, place]) => place && (
          <p key={name} style={{ fontSize: 16, marginTop: 12, overflowWrap: 'anywhere' }}>
            <span style={{ display: 'block', fontSize: 14, color: MUTED }}>{name}</span>
            <a href={`https://maps.google.com/?q=${encodeURIComponent(place)}`} target="_blank" rel="noopener noreferrer" style={{ color: '#904848', fontWeight: 600 }}>{place}</a>
          </p>
        ))}
      </div>
    );

    if (r.state === 'pending') {
      return (
        <>
          <Title>{r.helperName ? `Hi ${r.helperName}. ` : ''}{owner} could use a hand.</Title>
          {task}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <button disabled={busy} onClick={() => answer('accept')} style={primary}>Yes, I can help</button>
            <button disabled={busy} onClick={() => answer('decline')} style={secondary}>Not this time</button>
          </div>
          {alert}
          <p style={{ ...body, fontSize: 14, marginTop: 16 }}>Either answer helps. {owner} will see it right away.</p>
        </>
      );
    }
    if (r.state === 'accepted') {
      return (
        <>
          <Title>Thank you. {owner} knows you're coming through.</Title>
          {task}
          {r.kind === 'ride' && !r.pickup && !r.dropoff && <p style={{ ...body, marginBottom: 16 }}>{owner} will tell you where to go.</p>}
          <p style={{ ...body, marginBottom: 16 }}>Please save these details or take a screenshot, so you have them on the day.</p>
          {backingOut ? (
            <>
              <p style={{ ...body, color: '#2B2528', marginBottom: 12 }}>That's okay. {owner} will see it in Aiden, but if it's soon, please call or text too.</p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <button disabled={busy} onClick={() => answer('decline')} style={primary}>I can't make it</button>
                <button disabled={busy} onClick={() => setBackingOut(false)} style={secondary}>I can still help</button>
              </div>
            </>
          ) : <button onClick={() => setBackingOut(true)} style={secondary}>Something came up</button>}
          {alert}
        </>
      );
    }
    return (
      <>
        <Title>Thanks for letting {owner} know.</Title>
        <p style={body}>There's nothing else you need to do. If things change, you can still say yes.</p>
        {task}
        <button disabled={busy} onClick={() => answer('accept')} style={secondary}>I can help after all</button>
        {alert}
      </>
    );
  }

  return (
    <main style={{ minHeight: '100vh', background: '#fff', color: '#2B2528', fontFamily: sans, padding: '40px 24px' }}>
      <div style={{ maxWidth: 440, margin: '0 auto' }}>
        {content()}
        <p style={{ ...body, fontSize: 14, marginTop: 40 }}>Sent with <Link to="/" style={{ color: '#904848', fontWeight: 600 }}>Aiden</Link>, which helps families share the care.</p>
      </div>
    </main>
  );
}

function Title({ children }) {
  return <h1 style={{ fontFamily: serif, fontSize: 28, fontWeight: 400, lineHeight: 1.3, marginBottom: 8 }}>{children}</h1>;
}
