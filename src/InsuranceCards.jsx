import { aiAllowed } from './consent';
import { useEffect, useId, useRef, useState } from 'react';
import { Camera, ChevronRight, CreditCard, Loader2, Phone, Plus, Trash2, Upload } from 'lucide-react';
import { Sheet, primary, secondary, quiet, label, body, field } from './HelpCard';
import { useFieldErrors, FieldError, ERROR_RED, requiredError } from './validation';
import {
  SIDES, cardPhotoUrl, cardTitle, deleteCardPhotos, emptyCard, preparePhoto, readCard, uploadCardPhoto, withCard, withoutCard,
} from './insuranceCard';

// Photos of a care recipient's insurance cards, and what Aiden read from them.
// Kept identical in the web and mobile apps.

const MUTED = '#71656B';
const TEXT = '#2B2528';
const ROSE = '#904848';
const SIDE_NAME = { front: 'Front', back: 'Back' };
const link = { minHeight: 44, display: 'inline-flex', alignItems: 'center', gap: 6, background: 'none', border: 'none', padding: '0 4px', color: ROSE, fontSize: 15, fontWeight: 600, fontFamily: 'inherit', cursor: 'pointer' };
const heading = { fontSize: 17, fontWeight: 600, color: TEXT, margin: '24px 0 12px' };
const onPhone = () => window.matchMedia?.('(pointer: coarse)').matches;

/** `onSave(changes)` saves changes on the recipient and resolves to true if it worked. */
export default function InsuranceCards({ uid, orgId = null, author = {}, recipient, canEdit = true, onSave }) {
  const [open, setOpen] = useState(null); // { name: 'view' | 'edit', id? }
  const cards = recipient.insuranceCards || [];
  const card  = cards.find(c => c.id === open?.id);
  const who   = recipient.nickname || recipient.name?.split(' ')[0] || 'their';
  const close = () => setOpen(null);
  if (!cards.length && !canEdit) return null;

  return (
    <section aria-label="Insurance cards" style={{ marginTop: 12 }}>
      {cards.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {cards.map(c => (
            <button key={c.id} type="button" onClick={() => setOpen({ name: 'view', id: c.id })}
              style={{ width: '100%', minHeight: 56, display: 'flex', alignItems: 'center', gap: 12, background: '#F7F5F2', border: 'none', borderRadius: 14, padding: '10px 14px', textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit' }}>
              <CreditCard size={20} color={ROSE} aria-hidden="true" style={{ flexShrink: 0 }} />
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 15, fontWeight: 600, color: TEXT, overflowWrap: 'anywhere' }}>{cardTitle(c)}</span>
                <span style={{ display: 'block', fontSize: 13, color: MUTED }}>{c.planType || 'Insurance card'}</span>
              </span>
              <ChevronRight size={18} color={MUTED} aria-hidden="true" style={{ flexShrink: 0 }} />
            </button>
          ))}
        </div>
      )}
      {canEdit && (
        <button type="button" onClick={() => setOpen({ name: 'edit' })} style={{ ...link, marginTop: 4 }}>
          {cards.length ? <Plus size={16} aria-hidden="true" /> : <Camera size={16} aria-hidden="true" />}
          {cards.length ? 'Add another card' : 'Add insurance card'}
        </button>
      )}

      {open?.name === 'view' && card && (
        <ViewCard card={card} who={who} canEdit={canEdit} onClose={close} onEdit={() => setOpen({ name: 'edit', id: card.id })}
          onRemove={async () => {
            const ok = await onSave(withoutCard(recipient, card.id));
            if (ok) { deleteCardPhotos([card.frontPath, card.backPath]); close(); }
            return ok;
          }} />
      )}
      {open?.name === 'edit' && (
        <EditCard card={card} who={who} onClose={close}
          onSave={async (values, photos) => {
            const id  = card?.id || crypto.randomUUID();
            const next = { ...card, ...values, id, updatedAt: new Date().toISOString() };
            const added = [];
            const replaced = [];
            try {
              for (const side of SIDES) {
                if (!photos[side]) continue;
                const path = await uploadCardPhoto({ uid, orgId, author, recipientId: recipient.id, cardId: id, side, blob: photos[side] });
                added.push(path);
                if (next[`${side}Path`]) replaced.push(next[`${side}Path`]);
                next[`${side}Path`] = path;
              }
              if (!(await onSave(withCard(recipient, next)))) throw new Error('not saved');
            } catch (e) {
              deleteCardPhotos(added);
              throw e;
            }
            deleteCardPhotos(replaced);
            setOpen({ name: 'view', id });
          }} />
      )}
    </section>
  );
}

// ── Looking at a card ─────────────────────────────────────────────────────────
function SavedPhoto({ path, side }) {
  const [url, setUrl] = useState(null); // null while loading, '' if it can't be shown
  useEffect(() => {
    let live = true;
    cardPhotoUrl(path).then(u => live && setUrl(u), () => live && setUrl(''));
    return () => { live = false; };
  }, [path]);
  if (url === '') return <p style={{ ...body, background: '#F7F5F2', borderRadius: 14, padding: 14 }}>The photo of the {side} can't be shown. It may have been deleted from Documents.</p>;
  return url
    ? <img src={url} alt={`${SIDE_NAME[side]} of the insurance card`} onError={() => setUrl('')} style={{ display: 'block', width: '100%', borderRadius: 14 }} />
    : <div role="status" style={{ ...body, background: '#F7F5F2', borderRadius: 14, padding: 14 }}>Loading the {side}…</div>;
}

function ViewCard({ card, who, canEdit, onClose, onEdit, onRemove }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const facts = [
    ['Plan type', card.planType], ['Member', card.memberName], ['Member ID', card.memberId], ['Group number', card.groupNumber],
    ['Rx BIN', card.rxBin], ['Rx PCN', card.rxPcn], ['Rx group', card.rxGroup], ['Effective date', card.effectiveDate],
    ['Costs on the card', card.costs], ['Other details', card.notes],
  ].filter(([, v]) => v);
  async function remove() {
    setBusy(true); setError('');
    if (!(await onRemove())) { setBusy(false); setError("The card couldn't be removed. Check your connection and try again."); }
  }
  return (
    <Sheet title={cardTitle(card)} onClose={onClose}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {SIDES.map(side => card[`${side}Path`] && <SavedPhoto key={side} side={side} path={card[`${side}Path`]} />)}
      </div>
      <dl style={{ margin: '16px 0 0', display: 'flex', flexDirection: 'column', gap: 12 }}>
        {facts.map(([name, value]) => (
          <div key={name}>
            <dt style={{ fontSize: 13, color: MUTED }}>{name}</dt>
            <dd style={{ margin: 0, fontSize: 16, color: TEXT, overflowWrap: 'anywhere', lineHeight: 1.5 }}>{value}</dd>
          </div>
        ))}
      </dl>
      {card.phones?.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 16 }}>
          {card.phones.map((p, i) => (
            <a key={i} href={`tel:${p.number.replace(/[^\d+]/g, '')}`} style={{ minHeight: 48, display: 'flex', alignItems: 'center', gap: 12, background: '#F7F5F2', borderRadius: 14, padding: '8px 14px', textDecoration: 'none', color: TEXT }}>
              <Phone size={18} color={ROSE} aria-hidden="true" style={{ flexShrink: 0 }} />
              <span style={{ fontSize: 15 }}><span style={{ display: 'block', fontSize: 13, color: MUTED }}>{p.label || 'Phone'}</span>{p.number}</span>
            </a>
          ))}
        </div>
      )}
      <p style={{ ...body, fontSize: 14, marginTop: 16 }}>A card shows which plan {who} has. It doesn't confirm that coverage is active or that something is covered, so check with the plan first.</p>
      {error && <p role="alert" style={{ ...body, color: ERROR_RED, marginTop: 12 }}>{error}</p>}
      {canEdit && (confirming ? (
        <div style={{ marginTop: 20, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <p style={{ ...body, color: TEXT }}>Remove this card? Its photos and details will be deleted.</p>
          <button type="button" onClick={remove} disabled={busy} style={primary}>{busy ? 'Removing…' : 'Remove card'}</button>
          <button type="button" onClick={() => setConfirming(false)} disabled={busy} style={secondary}>Keep it</button>
        </div>
      ) : (
        <div style={{ marginTop: 20, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <button type="button" onClick={onEdit} style={secondary}>Edit or replace photos</button>
          <button type="button" onClick={() => setConfirming(true)} style={quiet}>Remove card</button>
        </div>
      ))}
    </Sheet>
  );
}

// ── Adding or editing a card ──────────────────────────────────────────────────
function PhotoSlot({ side, blob, savedPath, onPick, disabled }) {
  const cameraRef = useRef(null);
  const fileRef = useRef(null);
  const [preview, setPreview] = useState('');
  const phone = onPhone();
  useEffect(() => {
    if (!blob) { setPreview(''); return undefined; }
    const url = URL.createObjectURL(blob);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  const picked = e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onPick(f); };
  const again = blob || savedPath;
  const button = { ...secondary, flex: '1 1 130px', width: 'auto', minHeight: 44, fontSize: 15, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, background: '#fff' };
  return (
    <div role="group" aria-label={`${SIDE_NAME[side]} of the card`} style={{ background: '#F7F5F2', borderRadius: 16, padding: 14 }}>
      <p style={{ fontSize: 15, fontWeight: 600, color: TEXT, marginBottom: 10 }}>{SIDE_NAME[side]} of the card</p>
      {preview
        ? <img src={preview} alt={`Your photo of the ${side}`} style={{ display: 'block', width: '100%', maxHeight: 260, objectFit: 'contain', borderRadius: 12, marginBottom: 10 }} />
        : savedPath && <div style={{ marginBottom: 10 }}><SavedPhoto side={side} path={savedPath} /></div>}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {phone && <button type="button" disabled={disabled} onClick={() => cameraRef.current.click()} aria-label={`${again ? 'Retake' : 'Take'} photo of the ${side}`} style={button}><Camera size={17} aria-hidden="true" />{again ? 'Retake' : 'Take photo'}</button>}
        <button type="button" disabled={disabled} onClick={() => fileRef.current.click()} aria-label={`${again ? 'Replace' : 'Upload'} photo of the ${side}`} style={button}><Upload size={17} aria-hidden="true" />{again ? 'Replace' : 'Upload photo'}</button>
      </div>
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={picked} />
      <input ref={fileRef} type="file" accept="image/*" hidden data-side={side} onChange={picked} />
    </div>
  );
}

function EditCard({ card, who, onClose, onSave }) {
  const [step, setStep] = useState('photos'); // 'photos' | 'details'
  const [photos, setPhotos] = useState({});
  const [f, setF] = useState(() => ({ ...emptyCard(), ...card }));
  const [busy, setBusy] = useState(''); // '' | 'reading' | 'saving'
  const [error, setError] = useState('');
  const [wasRead, setWasRead] = useState(false);
  const id = useId();
  const { errors, check } = useFieldErrors(sub => ({ insurer: requiredError(f.insurer, 'Insurance company', sub) }));
  const set = patch => setF(p => ({ ...p, ...patch }));
  const picked = photos.front || photos.back;

  async function pick(side, file) {
    setError('');
    try {
      const blob = await preparePhoto(file);
      setPhotos(p => ({ ...p, [side]: blob }));
    } catch (e) { setError(e.message); }
  }

  async function read() {
    if (!(await aiAllowed())) return;
    setBusy('reading'); setError('');
    try {
      const { isCard, card: found } = await readCard(photos);
      if (!isCard) { setError("That doesn't look like an insurance card. Try another photo, or type in the details."); return; }
      // Something it couldn't read never wipes out what was already there
      set(Object.fromEntries(Object.entries(found).filter(([, v]) => v?.length)));
      setWasRead(true);
      setStep('details');
    } catch (e) {
      setError(e?.code === 'functions/resource-exhausted'
        ? "You've scanned a lot of cards in the last hour. You can type in the details instead."
        : "The card couldn't be read. Check your connection and try again, or type in the details.");
    } finally { setBusy(''); }
  }

  async function save() {
    if (!check()) { setError('Add the insurance company to save this card.'); return; }
    setBusy('saving'); setError('');
    const values = Object.fromEntries(Object.keys(emptyCard()).map(k => [k, k === 'phones'
      ? f.phones.map(p => ({ label: p.label.trim(), number: p.number.trim() })).filter(p => p.number)
      : f[k].trim()]));
    try { await onSave(values, photos); }
    catch { setError("The card wasn't saved. Check your connection and try again."); setBusy(''); }
  }

  // Called as a function, not a component, so inputs keep focus while typing
  const input = (key, name, props = {}) => (
    <div style={{ marginBottom: 14, flex: '1 1 160px', minWidth: 0 }}>
      <label htmlFor={`${id}-${key}`} style={label}>{name}</label>
      {props.rows
        ? <textarea id={`${id}-${key}`} value={f[key]} onChange={e => set({ [key]: e.target.value })} style={{ ...field(false), resize: 'vertical', lineHeight: 1.5 }} {...props} />
        : <input id={`${id}-${key}`} value={f[key]} onChange={e => set({ [key]: e.target.value })} autoComplete="off" aria-invalid={!!errors[key]} style={field(errors[key])} {...props} />}
      <FieldError msg={errors[key]} />
    </div>
  );
  const row = { display: 'flex', flexWrap: 'wrap', columnGap: 12 };
  const code = { autoCapitalize: 'characters', autoCorrect: 'off', spellCheck: false };
  const alert = error && <p role="alert" style={{ ...body, color: ERROR_RED, marginTop: 14 }}>{error}</p>;

  if (step === 'photos') {
    return (
      <Sheet title={card ? 'Edit insurance card' : 'Add insurance card'} onClose={busy ? () => {} : onClose} stayOpen>
        <p style={{ ...body, marginBottom: 16 }}>Add the front and back of {who === 'their' ? 'the' : `${who}'s`} card. Lay it flat in good light, with all four corners showing.</p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {SIDES.map(side => <PhotoSlot key={side} side={side} blob={photos[side]} savedPath={card?.[`${side}Path`]} disabled={!!busy} onPick={file => pick(side, file)} />)}
        </div>
        {alert}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 16 }}>
          {picked && (
            <button type="button" onClick={read} disabled={!!busy} style={{ ...primary, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
              {busy && <Loader2 size={18} aria-hidden="true" style={{ animation: 'spin 1s linear infinite' }} />}
              {busy ? 'Reading the card…' : 'Read the card'}
            </button>
          )}
          <button type="button" onClick={() => { setError(''); setStep('details'); }} disabled={!!busy} style={picked ? quiet : secondary}>
            {card ? 'Go to the details' : 'Type in the details instead'}
          </button>
        </div>
        <style>{'@keyframes spin { to { transform: rotate(360deg); } }'}</style>
        <p style={{ ...body, fontSize: 13, marginTop: 12 }}>To read the card, Aiden sends the photos to Anthropic, its AI provider. The photos are saved in Documents when you save the card.</p>
      </Sheet>
    );
  }

  return (
    <Sheet title="Card details" onClose={busy ? () => {} : onClose} onBack={busy ? undefined : () => { setError(''); setStep('photos'); }} stayOpen>
      <p style={{ ...body, marginBottom: 16 }}>{wasRead ? "Check these against the card before you save. Anything Aiden couldn't read clearly is blank." : 'Fill in what you can. Only the insurance company is required.'}</p>
      {input('insurer', 'Insurance company *', { placeholder: 'e.g. Aetna or Medicare' })}
      {input('planName', 'Plan name')}
      {input('planType', 'Plan type', { placeholder: 'e.g. PPO or HMO' })}
      {input('memberName', 'Member name')}
      <div style={row}>{input('memberId', 'Member ID', code)}{input('groupNumber', 'Group number', code)}</div>
      {input('effectiveDate', 'Effective date')}

      <h3 style={heading}>Pharmacy</h3>
      <div style={row}>{input('rxBin', 'Rx BIN', code)}{input('rxPcn', 'Rx PCN', code)}</div>
      {input('rxGroup', 'Rx group', code)}

      <h3 style={heading}>Phone numbers</h3>
      {f.phones.map((p, i) => {
        const change = patch => set({ phones: f.phones.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
        return (
          <div key={i} style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
            <input aria-label={`What phone number ${i + 1} is for`} value={p.label} onChange={e => change({ label: e.target.value })} placeholder="Member services" style={{ ...field(false), flex: 1, minWidth: 0 }} />
            <input aria-label={`Phone number ${i + 1}`} type="tel" value={p.number} onChange={e => change({ number: e.target.value })} placeholder="Number" style={{ ...field(false), flex: 1, minWidth: 0 }} />
            <button type="button" aria-label={`Remove phone number ${i + 1}`} onClick={() => set({ phones: f.phones.filter((_, j) => j !== i) })} style={{ ...link, width: 44, justifyContent: 'center', flexShrink: 0, padding: 0 }}><Trash2 size={18} color={MUTED} /></button>
          </div>
        );
      })}
      {f.phones.length < 6 && <button type="button" onClick={() => set({ phones: [...f.phones, { label: '', number: '' }] })} style={link}><Plus size={16} aria-hidden="true" />Add a number</button>}

      <h3 style={heading}>Costs and other details</h3>
      {input('costs', 'Costs printed on the card', { rows: 3, placeholder: 'e.g. Primary care $20; Specialist $50; ER $150' })}
      {input('notes', 'Other details', { rows: 3, placeholder: 'e.g. Referral required for specialists' })}
      {alert}
      <button type="button" onClick={save} disabled={!!busy} style={{ ...primary, marginTop: 16 }}>{busy === 'saving' ? 'Saving…' : 'Save card'}</button>
    </Sheet>
  );
}
