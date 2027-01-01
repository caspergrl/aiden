import { todayISO } from '../../localDate';
import { aiAllowed } from '../../consent';
import { useState, useRef, useEffect } from 'react';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { ChevronLeft, Wand2, Copy, Printer, Check, AlertCircle, FileEdit } from 'lucide-react';
import { C, serif, sans, card } from '../../theme';
import { useAuth } from '../../App';
import { serverMessage } from '../../serverMessage';
import { cardTitle } from '../../insuranceCard';

function fmtDate(ds) {
  if (!ds) return '';
  return new Date(ds + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

// ── Step 1: Fill in context ───────────────────────────────────────────────────
function ContextForm({ recipients, claims, priorAuths, onGenerate }) {
  const [recipientId, setRecipientId] = useState(recipients[0]?.id || '');
  const [prefillId,   setPrefillId]   = useState('');
  const [service,       setService]       = useState('');
  const [provider,      setProvider]      = useState('');
  const [insurancePlan, setInsurancePlan] = useState('');
  const [memberId,      setMemberId]      = useState('');
  const [groupNumber,   setGroupNumber]   = useState('');
  const [claimNumber,   setClaimNumber]   = useState('');
  const [authNumber,    setAuthNumber]    = useState('');
  const [serviceDate,   setServiceDate]   = useState('');
  const [denialDate,    setDenialDate]    = useState('');
  const [denialReason,  setDenialReason]  = useState('');
  const [additionalContext, setAdditionalContext] = useState('');

  const recipient  = recipients.find(r => r.id === recipientId);
  const cards      = recipient?.insuranceCards || [];

  function applyCard(c) {
    setInsurancePlan(c ? cardTitle(c) : '');
    setMemberId(c?.memberId || '');
    setGroupNumber(c?.groupNumber || '');
  }
  // With one card there's nothing to choose. Another person's details never carry over.
  useEffect(() => { applyCard(cards.length === 1 ? cards[0] : null); }, [recipientId, cards.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const { profile } = useAuth();

  // Combined denied items for the prefill picker
  const deniedClaims = claims.filter(c => c.status === 'denied' && (!recipientId || c.recipientId === recipientId));
  const deniedPAs    = priorAuths.filter(p => p.status === 'denied' && (!recipientId || p.recipientId === recipientId));
  const prefillOptions = [
    ...deniedClaims.map(c => ({ id: `claim_${c.id}`, label: `Claim: ${c.service || c.claimNumber || 'Unnamed'}`, item: c, type: 'claim' })),
    ...deniedPAs.map(p => ({ id: `pa_${p.id}`, label: `Prior Auth: ${p.service}`, item: p, type: 'pa' })),
  ];

  function applyPrefill(id) {
    setPrefillId(id);
    if (!id) return;
    const opt = prefillOptions.find(o => o.id === id);
    if (!opt) return;
    const { item } = opt;
    setService(item.service || '');
    setProvider(item.provider || '');
    if (item.insurancePlan) setInsurancePlan(item.insurancePlan);
    setClaimNumber(item.claimNumber || item.authNumber || '');
    setAuthNumber(item.authNumber || '');
    setServiceDate(item.serviceDate || '');
    setDenialDate(item.decisionDate || '');
  }

  function handleGenerate() {
    onGenerate({
      recipientId,
      recipientName: recipient?.name || '',
      recipientDOB:  recipient?.birthdate || '',
      conditions:    recipient?.conditions || [],
      medications:   recipient?.medications || [],
      service, provider, insurancePlan, memberId, groupNumber, claimNumber, authNumber,
      serviceDate, denialDate, denialReason, additionalContext,
      caregiverName: profile?.name || profile?.displayName || '',
    });
  }

  const canGenerate = service || denialReason;

  const LBL = { fontSize: 11, fontWeight: 700, color: C.mutedLight, letterSpacing: 0.6, textTransform: 'uppercase', fontFamily: sans, marginBottom: 5 };
  const INP = { width: '100%', border: `1px solid ${C.border}`, borderRadius: 8, padding: '8px 11px', fontSize: 13, fontFamily: sans, color: C.text, background: '#fff', outline: 'none', boxSizing: 'border-box' };
  const ROW2 = { display: 'grid', gridTemplateColumns: 'var(--form-cols)', gap: 14 };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>

      {/* Care recipient */}
      <div style={card}>
        <p style={{ fontSize: 13, fontWeight: 700, color: C.text, fontFamily: sans, marginBottom: 14 }}>Care recipient</p>
        <select value={recipientId} onChange={e => { setRecipientId(e.target.value); setPrefillId(''); }} style={INP}>
          {recipients.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
        {recipient && (
          <div style={{ marginTop: 10, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {(recipient.conditions || []).map((c, i) => (
              <span key={i} style={{ background: C.roseLight, color: C.roseDark, borderRadius: 20, padding: '2px 10px', fontSize: 11, fontWeight: 600, fontFamily: sans }}>{c}</span>
            ))}
            {(recipient.medications || []).slice(0, 4).map((m, i) => (
              <span key={i} style={{ background: C.blueLight, color: C.primaryDark, borderRadius: 20, padding: '2px 10px', fontSize: 11, fontWeight: 600, fontFamily: sans }}>{typeof m === 'string' ? m : m.name}</span>
            ))}
            {(recipient.medications || []).length > 4 && (
              <span style={{ fontSize: 11, color: C.mutedLight, fontFamily: sans, padding: '2px 0' }}>+{recipient.medications.length - 4} more</span>
            )}
          </div>
        )}
      </div>

      {/* Prefill from denied item */}
      {prefillOptions.length > 0 && (
        <div style={{ background: C.blueLight, border: `1px solid ${C.primary}30`, borderRadius: 14, padding: '14px 18px' }}>
          <p style={{ fontSize: 12, fontWeight: 700, color: C.primaryDark, fontFamily: sans, marginBottom: 8 }}>Pre-fill from a denied claim or prior auth</p>
          <select value={prefillId} onChange={e => applyPrefill(e.target.value)} style={{ ...INP, background: '#fff' }}>
            <option value="">— choose one to pre-fill —</option>
            {prefillOptions.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
        </div>
      )}

      {/* What was denied */}
      <div style={card}>
        <p style={{ fontSize: 13, fontWeight: 700, color: C.text, fontFamily: sans, marginBottom: 14 }}>What was denied</p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={ROW2}>
            <div>
              <p style={LBL}>Service / procedure *</p>
              <input value={service} onChange={e => setService(e.target.value)} placeholder="e.g. MRI lumbar spine" style={INP} />
            </div>
            <div>
              <p style={LBL}>Provider</p>
              <input value={provider} onChange={e => setProvider(e.target.value)} placeholder="Doctor / facility" style={INP} />
            </div>
          </div>
          <div style={ROW2}>
            <div>
              <p style={LBL}>Insurance plan</p>
              <input value={insurancePlan} onChange={e => setInsurancePlan(e.target.value)} placeholder="Plan name" style={INP} />
            </div>
            <div>
              <p style={LBL}>Claim / auth number</p>
              <input value={claimNumber} onChange={e => setClaimNumber(e.target.value)} placeholder="From EOB or letter" style={INP} />
            </div>
          </div>
          {cards.length > 1 && (
            <div>
              <p style={LBL}>Fill in from a saved card</p>
              <select aria-label="Fill in from a saved card" value={cards.find(c => c.memberId === memberId && cardTitle(c) === insurancePlan)?.id || ''} onChange={e => applyCard(cards.find(c => c.id === e.target.value))} style={INP}>
                <option value="">Choose a card</option>
                {cards.map(c => <option key={c.id} value={c.id}>{cardTitle(c)}</option>)}
              </select>
            </div>
          )}
          <div style={ROW2}>
            <div>
              <p style={LBL}>Member ID</p>
              <input aria-label="Member ID" value={memberId} onChange={e => setMemberId(e.target.value)} placeholder="From the insurance card" style={INP} />
            </div>
            <div>
              <p style={LBL}>Group number</p>
              <input aria-label="Group number" value={groupNumber} onChange={e => setGroupNumber(e.target.value)} placeholder="From the insurance card" style={INP} />
            </div>
          </div>
          <div style={ROW2}>
            <div>
              <p style={LBL}>Service date</p>
              <input type="date" value={serviceDate} onChange={e => setServiceDate(e.target.value)} style={INP} />
            </div>
            <div>
              <p style={LBL}>Denial date</p>
              <input type="date" value={denialDate} onChange={e => setDenialDate(e.target.value)} style={INP} />
            </div>
          </div>
          <div>
            <p style={LBL}>Stated reason for denial *</p>
            <textarea value={denialReason} onChange={e => setDenialReason(e.target.value)} rows={3}
              placeholder="Copy the denial reason from the EOB or denial letter…"
              style={{ ...INP, resize: 'vertical', lineHeight: 1.5 }} />
          </div>
        </div>
      </div>

      {/* Additional context */}
      <div style={card}>
        <p style={{ fontSize: 13, fontWeight: 700, color: C.text, fontFamily: sans, marginBottom: 6 }}>Anything else to include?</p>
        <p style={{ fontSize: 13, color: C.muted, fontFamily: sans, marginBottom: 12, lineHeight: 1.5 }}>Describe why this service is essential — recent symptoms, what happened without it, what the doctor said, urgency, etc.</p>
        <textarea value={additionalContext} onChange={e => setAdditionalContext(e.target.value)} rows={4}
          placeholder="e.g. Without this MRI, the neurosurgeon cannot determine if surgery is needed. Mom has been in increasing pain for 6 weeks and her primary care physician documented this urgency in her chart on…"
          style={{ ...INP, resize: 'vertical', lineHeight: 1.5 }} />
      </div>

      <button onClick={handleGenerate} disabled={!canGenerate}
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, background: canGenerate ? C.roseDark : C.border, border: 'none', borderRadius: 14, padding: '14px 28px', fontSize: 15, fontWeight: 700, color: '#fff', cursor: canGenerate ? 'pointer' : 'default', fontFamily: sans, transition: 'background 0.15s' }}>
        <Wand2 size={16} /> Generate appeal letter
      </button>
    </div>
  );
}

// ── Step 2: Review & edit letter ──────────────────────────────────────────────
function LetterView({ letter, onBack, onRegenerate }) {
  const [text, setText] = useState(letter);
  const [copied, setCopied] = useState(false);
  const textRef = useRef(null);

  function handleCopy() {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  function handlePrint() { window.print(); }

  return (
    <>
      <style>{`
        @media print {
          body > * { display: none !important; }
          #appeal-print-root { display: block !important; }
          #appeal-print-root * { display: revert !important; }
        }
      `}</style>

      <div className="no-print" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, flexWrap: 'wrap', gap: 10 }}>
        <button onClick={onBack} style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: `1px solid ${C.border}`, borderRadius: 10, padding: '8px 16px', fontSize: 13, fontWeight: 600, color: C.muted, cursor: 'pointer', fontFamily: sans }}>
          <ChevronLeft size={15} /> Edit details
        </button>
        <div style={{ display: 'flex', gap: 10 }}>
          <button onClick={onRegenerate} style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#fff', border: `1px solid ${C.border}`, borderRadius: 10, padding: '8px 16px', fontSize: 13, fontWeight: 600, color: C.muted, cursor: 'pointer', fontFamily: sans }}>
            <Wand2 size={13} /> Regenerate
          </button>
          <button onClick={handleCopy} style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#fff', border: `1px solid ${C.border}`, borderRadius: 10, padding: '8px 16px', fontSize: 13, fontWeight: 600, color: copied ? C.sage : C.muted, cursor: 'pointer', fontFamily: sans }}>
            {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? 'Copied!' : 'Copy'}
          </button>
          <button onClick={handlePrint} style={{ display: 'flex', alignItems: 'center', gap: 6, background: C.roseDark, border: 'none', borderRadius: 10, padding: '8px 16px', fontSize: 13, fontWeight: 700, color: '#fff', cursor: 'pointer', fontFamily: sans }}>
            <Printer size={13} /> Print / PDF
          </button>
        </div>
      </div>

      <div style={{ background: '#fff8f6', border: `1px solid ${C.border}`, borderRadius: 12, padding: '10px 14px', marginBottom: 16, display: 'flex', gap: 8, alignItems: 'flex-start' }}>
        <FileEdit size={14} color={C.muted} style={{ flexShrink: 0, marginTop: 2 }} />
        <p style={{ fontSize: 12, color: C.muted, fontFamily: sans, lineHeight: 1.5 }}>Review carefully and edit before sending. Add specific medical record dates, doctor names, or other details the AI couldn't know.</p>
      </div>

      <div id="appeal-print-root">
        <textarea
          ref={textRef}
          value={text}
          onChange={e => setText(e.target.value)}
          style={{
            width: '100%', boxSizing: 'border-box',
            border: `1px solid ${C.border}`, borderRadius: 14,
            padding: '24px 28px', fontSize: 14, fontFamily: 'Georgia, serif',
            color: C.text, background: '#fff', lineHeight: 1.8,
            minHeight: 520, resize: 'vertical', outline: 'none',
          }}
        />
      </div>
    </>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function AppealBuilder({ recipients = [], claims = [], priorAuths = [], embedded = false }) {
  const [step,    setStep]    = useState('form'); // 'form' | 'loading' | 'letter' | 'error'
  const [letter,  setLetter]  = useState('');
  const [errMsg,  setErrMsg]  = useState('');
  const [lastCtx, setLastCtx] = useState(null);

  async function handleGenerate(ctx) {
    if (!(await aiAllowed())) return;
    setLastCtx(ctx);
    setStep('loading');
    try {
      const fn = httpsCallable(getFunctions(), 'buildAppeal');
      const result = await fn({ ...ctx, today: todayISO() });
      setLetter(result.data.letter || '');
      setStep('letter');
    } catch (e) {
      console.error('buildAppeal error:', e);
      setErrMsg(serverMessage(e) || 'Something went wrong generating the letter.');
      setStep('error');
    }
  }

  async function handleRegenerate() {
    if (!lastCtx) { setStep('form'); return; }
    await handleGenerate(lastCtx);
  }

  return (
    <div className={embedded ? undefined : 'page-body'}>
      {!embedded && (
        <div style={{ marginBottom: 28 }}>
          <p style={{ fontSize: 12, fontWeight: 700, color: C.roseDark, letterSpacing: 0.8, textTransform: 'uppercase', marginBottom: 6 }}>Insurance</p>
          <h1 style={{ fontFamily: serif, fontSize: 30, color: C.text, letterSpacing: -0.5 }}>Denial appeal builder</h1>
          <p style={{ fontSize: 14, color: C.muted, marginTop: 6 }}>Generate a personalized appeal letter using your care recipient's medical context</p>
        </div>
      )}

      {step === 'form' && (
        <ContextForm
          recipients={recipients}
          claims={claims}
          priorAuths={priorAuths}
          onGenerate={handleGenerate}
        />
      )}

      {step === 'loading' && (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '80px 24px', gap: 20 }}>
          <div style={{ width: 48, height: 48, border: `3px solid ${C.roseLight}`, borderTopColor: C.roseDark, borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
          <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
          <div style={{ textAlign: 'center' }}>
            <p style={{ fontSize: 16, fontWeight: 700, color: C.text, fontFamily: sans, marginBottom: 6 }}>Writing your appeal letter…</p>
            <p style={{ fontSize: 13, color: C.muted, fontFamily: sans }}>Using your care recipient's medical history to build the strongest case.</p>
          </div>
        </div>
      )}

      {step === 'letter' && (
        <LetterView
          letter={letter}
          onBack={() => setStep('form')}
          onRegenerate={handleRegenerate}
        />
      )}

      {step === 'error' && (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '60px 24px', gap: 16 }}>
          <AlertCircle size={40} color="#b91c1c" />
          <p style={{ fontSize: 15, fontWeight: 700, color: C.text, fontFamily: sans }}>Couldn't generate the letter</p>
          <p style={{ fontSize: 13, color: C.muted, fontFamily: sans, maxWidth: 380, textAlign: 'center' }}>{errMsg}</p>
          <button onClick={() => setStep('form')} style={{ background: C.roseDark, border: 'none', borderRadius: 10, padding: '10px 24px', fontSize: 14, fontWeight: 700, color: '#fff', cursor: 'pointer', fontFamily: sans }}>
            Try again
          </button>
        </div>
      )}
    </div>
  );
}
