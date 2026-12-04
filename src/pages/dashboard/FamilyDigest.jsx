import { useState } from 'react';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { Newspaper, Wand2, Copy, Printer, Check, AlertCircle, ChevronLeft, Mail, X, Send } from 'lucide-react';
import { C, serif, sans } from '../../theme';
import { useAuth } from '../../App';
import EmptyState from '../../components/EmptyState';

function fmtShortDate(ds) {
  if (!ds) return '';
  return new Date(ds + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

// Date windows
const WINDOWS = [
  { id: '7',  label: 'Last 7 days' },
  { id: '14', label: 'Last 2 weeks' },
  { id: '30', label: 'Last 30 days' },
  { id: '90', label: 'Last 3 months' },
];

function sinceDate(days) {
  const d = new Date();
  d.setDate(d.getDate() - parseInt(days, 10));
  return d.toISOString().slice(0, 10);
}

function withinWindow(dateStr, windowDays) {
  if (!dateStr) return false;
  return dateStr >= sinceDate(windowDays);
}

// ── Email send modal ──────────────────────────────────────────────────────────
function SendEmailModal({ digestText, recipientName, onClose }) {
  const [to,      setTo]      = useState('');
  const [sending, setSending] = useState(false);
  const [sent,    setSent]    = useState(false);
  const [err,     setErr]     = useState('');
  const { profile } = useAuth();

  async function handleSend() {
    if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
      setErr('Please enter a valid email address.');
      return;
    }
    setSending(true);
    setErr('');
    try {
      const fn = httpsCallable(getFunctions(), 'sendEventEmail');
      await fn({
        to,
        subject: `Care update for ${recipientName}`,
        bodyText: digestText,
      });
      setSent(true);
    } catch (e) {
      setErr(e.message || 'Could not send the email. Please try again.');
    }
    setSending(false);
  }

  const INP = { width: '100%', border: `1px solid ${C.border}`, borderRadius: 8, padding: '8px 11px', fontSize: 13, fontFamily: sans, color: C.text, background: '#fff', outline: 'none', boxSizing: 'border-box' };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)', zIndex: 1100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}
      onClick={e => e.target === e.currentTarget && onClose()}>
      <div style={{ background: '#fff', borderRadius: 20, width: '100%', maxWidth: 420, padding: 28, boxShadow: '0 20px 60px rgba(0,0,0,0.18)' }}>
        {sent ? (
          <div style={{ textAlign: 'center', padding: '12px 0' }}>
            <div style={{ width: 52, height: 52, background: '#ecfdf5', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
              <Check size={24} color={C.sage} />
            </div>
            <p style={{ fontSize: 16, fontWeight: 700, color: C.text, fontFamily: sans, marginBottom: 6 }}>Digest sent!</p>
            <p style={{ fontSize: 13, color: C.muted, fontFamily: sans, marginBottom: 20 }}>Sent to {to}</p>
            <button onClick={onClose} style={{ background: C.roseDark, border: 'none', borderRadius: 10, padding: '10px 24px', fontSize: 14, fontWeight: 700, color: '#fff', cursor: 'pointer', fontFamily: sans }}>Done</button>
          </div>
        ) : (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
              <h3 style={{ fontFamily: serif, fontSize: 18, color: C.text }}>Send digest by email</h3>
              <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 4 }}><X size={16} color={C.muted} /></button>
            </div>
            <p style={{ fontSize: 13, color: C.muted, fontFamily: sans, marginBottom: 16 }}>
              Send the care update for <strong>{recipientName}</strong> to a family member or friend.
            </p>
            <p style={{ fontSize: 11, fontWeight: 700, color: C.mutedLight, letterSpacing: 0.6, textTransform: 'uppercase', fontFamily: sans, marginBottom: 5 }}>Recipient email</p>
            <input value={to} onChange={e => setTo(e.target.value)} type="email" placeholder="family@example.com" style={INP} onKeyDown={e => e.key === 'Enter' && handleSend()} />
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

// ── Step 1: Configure ─────────────────────────────────────────────────────────
function ConfigForm({ recipients, appointments, changes, onGenerate }) {
  const [recipientId,  setRecipientId]  = useState(recipients[0]?.id || '');
  const [windowDays,   setWindowDays]   = useState('14');
  const [personalNote, setPersonalNote] = useState('');
  const { profile } = useAuth();

  const recipient = recipients.find(r => r.id === recipientId);
  const since = sinceDate(windowDays);

  const filteredAppts = appointments
    .filter(a => a.recipientId === recipientId && withinWindow(a.date, windowDays))
    .sort((a, b) => (a.date || '').localeCompare(b.date || ''));

  const filteredChanges = changes
    .filter(c => c.recipientId === recipientId && withinWindow(c.date, windowDays))
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  function handleGenerate() {
    if (!recipient) return;
    onGenerate({
      recipientId,
      recipientName:  recipient.name,
      sinceDate:      since,
      appointments:   filteredAppts,
      careChanges:    filteredChanges,
      medications:    recipient.medications || [],
      conditions:     recipient.conditions  || [],
      personalNote,
      caregiverName:  profile?.name || profile?.displayName || '',
    });
  }

  const SEL = { border: `1px solid ${C.border}`, borderRadius: 10, padding: '8px 12px', fontSize: 13, fontFamily: sans, color: C.text, background: '#fff', outline: 'none', cursor: 'pointer' };
  const INP = { width: '100%', border: `1px solid ${C.border}`, borderRadius: 8, padding: '8px 11px', fontSize: 13, fontFamily: sans, color: C.text, background: '#fff', outline: 'none', boxSizing: 'border-box' };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20, maxWidth: 640 }}>
      {/* Recipient + window */}
      <div style={{ background: '#fff', border: `1px solid ${C.border}`, borderRadius: 16, padding: 20 }}>
        <p style={{ fontSize: 13, fontWeight: 700, color: C.text, fontFamily: sans, marginBottom: 14 }}>Who is this digest about?</p>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
          <div>
            <p style={{ fontSize: 11, fontWeight: 700, color: C.mutedLight, letterSpacing: 0.6, textTransform: 'uppercase', fontFamily: sans, marginBottom: 5 }}>Care recipient</p>
            <select value={recipientId} onChange={e => setRecipientId(e.target.value)} style={{ ...SEL, width: '100%' }}>
              {recipients.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </div>
          <div>
            <p style={{ fontSize: 11, fontWeight: 700, color: C.mutedLight, letterSpacing: 0.6, textTransform: 'uppercase', fontFamily: sans, marginBottom: 5 }}>Time period</p>
            <select value={windowDays} onChange={e => setWindowDays(e.target.value)} style={{ ...SEL, width: '100%' }}>
              {WINDOWS.map(w => <option key={w.id} value={w.id}>{w.label}</option>)}
            </select>
          </div>
        </div>

        {/* Preview of what will be included */}
        {recipient && (
          <div style={{ marginTop: 16, display: 'flex', gap: 16, flexWrap: 'wrap' }}>
            <Chip count={filteredAppts.length} label="appointment" />
            <Chip count={filteredChanges.length} label="care update" />
            <Chip count={(recipient.medications || []).length} label="medication" />
          </div>
        )}
      </div>

      {/* Personal note */}
      <div style={{ background: '#fff', border: `1px solid ${C.border}`, borderRadius: 16, padding: 20 }}>
        <p style={{ fontSize: 13, fontWeight: 700, color: C.text, fontFamily: sans, marginBottom: 6 }}>Add a personal note <span style={{ fontSize: 12, fontWeight: 400, color: C.mutedLight }}>(optional)</span></p>
        <p style={{ fontSize: 13, color: C.muted, fontFamily: sans, marginBottom: 12, lineHeight: 1.5 }}>Anything you want family members to know that isn't in the data — how they're feeling, something that happened, what would be helpful.</p>
        <textarea value={personalNote} onChange={e => setPersonalNote(e.target.value)} rows={4}
          placeholder="e.g. Dad has been in good spirits this week. The new physical therapist seems to be a great fit. Would love it if someone could call him on Sunday…"
          style={{ ...INP, resize: 'vertical', lineHeight: 1.6 }} />
      </div>

      <button onClick={handleGenerate} disabled={!recipient}
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, background: recipient ? C.roseDark : C.border, border: 'none', borderRadius: 14, padding: '14px 28px', fontSize: 15, fontWeight: 700, color: '#fff', cursor: recipient ? 'pointer' : 'default', fontFamily: sans }}>
        <Wand2 size={16} /> Generate digest
      </button>
    </div>
  );
}

function Chip({ count, label }) {
  const plural = count !== 1 ? 's' : '';
  const hasData = count > 0;
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, background: hasData ? C.roseLight : '#f5f5f4', color: hasData ? C.roseDark : C.mutedLight, borderRadius: 20, padding: '3px 10px', fontSize: 12, fontWeight: 600, fontFamily: sans }}>
      {count} {label}{plural}
    </span>
  );
}

// ── Step 2: Digest view ───────────────────────────────────────────────────────
function DigestView({ digest, recipientName, onBack, onRegenerate }) {
  const [text,      setText]      = useState(digest);
  const [copied,    setCopied]    = useState(false);
  const [showEmail, setShowEmail] = useState(false);

  function handleCopy() {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  return (
    <>
      <style>{`
        @media print {
          body > * { display: none !important; }
          #digest-print-root { display: block !important; }
          #digest-print-root * { display: revert !important; }
        }
      `}</style>

      <div className="no-print" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, flexWrap: 'wrap', gap: 10, maxWidth: 760 }}>
        <button onClick={onBack} style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: `1px solid ${C.border}`, borderRadius: 10, padding: '8px 16px', fontSize: 13, fontWeight: 600, color: C.muted, cursor: 'pointer', fontFamily: sans }}>
          <ChevronLeft size={15} /> Edit options
        </button>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button onClick={onRegenerate} style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#fff', border: `1px solid ${C.border}`, borderRadius: 10, padding: '8px 14px', fontSize: 13, fontWeight: 600, color: C.muted, cursor: 'pointer', fontFamily: sans }}>
            <Wand2 size={13} /> Regenerate
          </button>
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

      <div id="digest-print-root" style={{ maxWidth: 760 }}>
        {/* Digest header */}
        <div style={{ marginBottom: 16, padding: '16px 20px', background: C.roseLight, borderRadius: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <p style={{ fontSize: 11, fontWeight: 700, color: C.roseDark, letterSpacing: 0.8, textTransform: 'uppercase', fontFamily: sans }}>Family care update</p>
            <p style={{ fontSize: 15, fontWeight: 700, color: C.text, fontFamily: serif, marginTop: 2 }}>{recipientName}</p>
          </div>
          <p style={{ fontSize: 12, color: C.muted, fontFamily: sans }}>{new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}</p>
        </div>

        <textarea
          value={text}
          onChange={e => setText(e.target.value)}
          style={{
            width: '100%', boxSizing: 'border-box',
            border: `1px solid ${C.border}`, borderRadius: 14,
            padding: '24px 28px', fontSize: 14, fontFamily: 'Georgia, serif',
            color: C.text, background: '#fff', lineHeight: 1.9,
            minHeight: 420, resize: 'vertical', outline: 'none',
          }}
        />
        <p style={{ fontSize: 11, color: C.border, fontFamily: sans, textAlign: 'right', marginTop: 8 }}>Generated by Aiden · {new Date().toLocaleDateString()}</p>
      </div>

      {showEmail && (
        <SendEmailModal
          digestText={text}
          recipientName={recipientName}
          onClose={() => setShowEmail(false)}
        />
      )}
    </>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function FamilyDigest({ recipients = [], appointments = [], changes = [] }) {
  const [step,    setStep]    = useState('form');
  const [digest,  setDigest]  = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [errMsg,  setErrMsg]  = useState('');
  const [lastCtx, setLastCtx] = useState(null);

  async function handleGenerate(ctx) {
    setLastCtx(ctx);
    setRecipientName(ctx.recipientName);
    setStep('loading');
    try {
      const fn = httpsCallable(getFunctions(), 'buildDigest');
      const result = await fn(ctx);
      setDigest(result.data.digest || '');
      setStep('digest');
    } catch (e) {
      console.error('buildDigest error:', e);
      setErrMsg(e.message || 'Something went wrong generating the digest.');
      setStep('error');
    }
  }

  async function handleRegenerate() {
    if (!lastCtx) { setStep('form'); return; }
    await handleGenerate(lastCtx);
  }

  if (recipients.length === 0) {
    return (
      <div className="page-body">
        <div style={{ marginBottom: 28 }}>
          <p style={{ fontSize: 12, fontWeight: 700, color: C.roseDark, letterSpacing: 0.8, textTransform: 'uppercase', marginBottom: 6 }}>Sharing</p>
          <h1 style={{ fontFamily: serif, fontSize: 30, color: C.text, letterSpacing: -0.5 }}>Family digest</h1>
        </div>
        <EmptyState
          icon={Newspaper}
          title="No care recipients yet"
          body="Add a care recipient first, then generate a digest to share with family and friends."
        />
      </div>
    );
  }

  return (
    <div className="page-body">
      <div style={{ marginBottom: 28 }}>
        <p style={{ fontSize: 12, fontWeight: 700, color: C.roseDark, letterSpacing: 0.8, textTransform: 'uppercase', marginBottom: 6 }}>Sharing</p>
        <h1 style={{ fontFamily: serif, fontSize: 30, color: C.text, letterSpacing: -0.5 }}>Family digest</h1>
        <p style={{ fontSize: 14, color: C.muted, marginTop: 6 }}>Generate a plain-language care update to share with family and friends</p>
      </div>

      {step === 'form' && (
        <ConfigForm
          recipients={recipients}
          appointments={appointments}
          changes={changes}
          onGenerate={handleGenerate}
        />
      )}

      {step === 'loading' && (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '80px 24px', gap: 20 }}>
          <div style={{ width: 48, height: 48, border: `3px solid ${C.roseLight}`, borderTopColor: C.roseDark, borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
          <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
          <div style={{ textAlign: 'center' }}>
            <p style={{ fontSize: 16, fontWeight: 700, color: C.text, fontFamily: sans, marginBottom: 6 }}>Writing the family digest…</p>
            <p style={{ fontSize: 13, color: C.muted, fontFamily: sans }}>Pulling together appointments, care updates, and medications into a clear summary.</p>
          </div>
        </div>
      )}

      {step === 'digest' && (
        <DigestView
          digest={digest}
          recipientName={recipientName}
          onBack={() => setStep('form')}
          onRegenerate={handleRegenerate}
        />
      )}

      {step === 'error' && (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '60px 24px', gap: 16 }}>
          <AlertCircle size={40} color="#b91c1c" />
          <p style={{ fontSize: 15, fontWeight: 700, color: C.text, fontFamily: sans }}>Couldn't generate the digest</p>
          <p style={{ fontSize: 13, color: C.muted, fontFamily: sans, maxWidth: 380, textAlign: 'center' }}>{errMsg}</p>
          <button onClick={() => setStep('form')} style={{ background: C.roseDark, border: 'none', borderRadius: 10, padding: '10px 24px', fontSize: 14, fontWeight: 700, color: '#fff', cursor: 'pointer', fontFamily: sans }}>Try again</button>
        </div>
      )}
    </div>
  );
}
