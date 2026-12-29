// Insurance cards of care recipients. A saved card is an entry in the
// recipient's `insuranceCards` list, and its photos are stored with their
// documents. (This file is the same in the web and mobile apps.)
import { ref, uploadBytes, getDownloadURL, deleteObject } from 'firebase/storage';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { storage } from './firebase';
import { spacePath } from './space';

export const SIDES = ['front', 'back'];
export const CARD_FIELDS = ['insurer', 'planName', 'planType', 'memberName', 'memberId', 'groupNumber', 'rxBin', 'rxPcn', 'rxGroup', 'effectiveDate', 'costs', 'notes'];
export const emptyCard = () => ({ ...Object.fromEntries(CARD_FIELDS.map(k => [k, ''])), phones: [] });

const has = (text, words) => (text || '').toLowerCase().includes((words || '').toLowerCase());
export const cardTitle = c => [c.insurer, !has(c.insurer, c.planName) && c.planName].filter(Boolean).join(' ') || 'Insurance card';

// ── Keeping the recipient's list of plans in step with their cards ────────────
// Returns one of Aiden's own plans when the card clearly is that plan. Otherwise
// it's listed by the name on the card, so nobody sees details of another plan.
export function planFor(card) {
  const insurer  = (card.insurer || '').trim();
  const all      = [insurer, card.planName, card.planType].join(' ');
  const advantage = /advantage|part c\b/i.test(all);
  if (/^(original )?medicare$/i.test(insurer) && !advantage) return 'medicare';
  if (/^(\w+ )?medicaid$|^medi-?cal$/i.test(insurer)) return 'medicaid';
  if (/humana/i.test(insurer) && advantage) return 'humana';
  if (/blue ?cross|blue ?shield|bcbs/i.test(insurer) && !advantage && !/medicare|medicaid/i.test(all)) return 'bcbs';
  return cardTitle(card);
}

const withoutPlan = (plans, cards, old) => (old?.addedPlan && !cards.some(c => c.plan === old.plan) ? plans.filter(p => p !== old.plan) : plans);

/** Plans to list on their own: a saved card already shows its plan. */
export const plansWithoutCard = r => (r.insurancePlans || []).filter(p => !(r.insuranceCards || []).some(c => c.plan === p));

/** The changes to save on the recipient when a card is added or edited. */
export function withCard(recipient, card) {
  const cards = recipient.insuranceCards || [];
  const old   = cards.find(c => c.id === card.id);
  const others = cards.filter(c => c.id !== card.id);
  const wanted = planFor(card);
  const samePlan = old?.plan === wanted;
  const plans  = samePlan ? (recipient.insurancePlans || []) : withoutPlan(recipient.insurancePlans || [], others, old);
  const listed = plans.find(p => p.toLowerCase() === wanted.toLowerCase());
  const saved  = { ...card, plan: listed || wanted, addedPlan: samePlan ? !!old.addedPlan : !listed };
  return {
    insuranceCards: old ? cards.map(c => (c.id === card.id ? saved : c)) : [...cards, saved],
    insurancePlans: listed || samePlan ? plans : [...plans, wanted],
  };
}

/** The changes to save when a card is removed. A plan someone added by hand stays. */
export function withoutCard(recipient, id) {
  const cards = (recipient.insuranceCards || []).filter(c => c.id !== id);
  const old   = (recipient.insuranceCards || []).find(c => c.id === id);
  return { insuranceCards: cards, insurancePlans: withoutPlan(recipient.insurancePlans || [], cards, old) };
}

/** For care guidance. Like Ask Aiden, it isn't given the member or group number. */
export const cardsForGuidance = cards => (cards || []).map(c => `Insurance card on file: ${[
  cardTitle(c), c.planType, c.costs && `costs on the card: ${c.costs}`, c.notes,
].filter(Boolean).join('; ')}`);

// ── Photos ───────────────────────────────────────────────────────────────────
/** Shrinks a photo to a JPEG that is still sharp enough to read. */
export async function preparePhoto(file) {
  if (file.size > 25 * 1024 * 1024) throw new Error('That photo is too large. Choose one under 25 MB.');
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = reject; img.src = url; });
    const scale  = Math.min(1, 1800 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width  = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; // see-through PNGs would turn black
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.88));
    if (!blob) throw new Error();
    return blob;
  } catch {
    throw new Error("That photo couldn't be opened. Try a JPG or PNG, or take a new photo.");
  } finally {
    URL.revokeObjectURL(url);
  }
}

const toBase64 = blob => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload  = () => resolve(reader.result.split(',')[1]);
  reader.onerror = reject;
  reader.readAsDataURL(blob);
});

/** Reads photos of a card ({ front, back } blobs). Returns { isCard, card }; saves nothing. */
export async function readCard(photos) {
  const sent = {};
  for (const side of SIDES) if (photos[side]) sent[side] = { mediaType: 'image/jpeg', base64: await toBase64(photos[side]) };
  const { data } = await httpsCallable(getFunctions(), 'readInsuranceCard', { timeout: 120000 })(sent);
  return data;
}

/** Stores one side and returns its path. `author` is authorMark(), which business files need. */
export async function uploadCardPhoto({ uid, orgId, author, recipientId, cardId, side, blob }) {
  const path = `${spacePath(uid, orgId)}/documents/${Date.now()}_insurance-card-${side}.jpg`;
  await uploadBytes(ref(storage, path), blob, {
    contentType: 'image/jpeg',
    customMetadata: { originalName: `Insurance card (${side}).jpg`, recipientId: String(recipientId), docType: 'Insurance Card', cardId, ...author },
  });
  return path;
}

export const cardPhotoUrl = path => getDownloadURL(ref(storage, path));

/** Removes stored photos. One that is already gone is fine. */
export const deleteCardPhotos = paths => Promise.all(paths.filter(Boolean).map(p =>
  deleteObject(ref(storage, p)).catch(e => { if (e?.code !== 'storage/object-not-found') console.error('Card photo not removed:', e?.code); })));

export const photoPaths = cards => (cards || []).flatMap(c => [c.frontPath, c.backPath]).filter(Boolean);
