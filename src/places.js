import { isSharedWithAll, memberRecipientIds } from './careTeam';

// ── Places for the location fields ─────────────────────────────────────────────
// Every place is { id, title, address, value }: `value` is what gets saved.
// A copy of this file lives in each app (aiden-project / aiden-web); keep them
// in sync.

// Google ties each key to one kind of app. The website's key is refused in the
// iPhone app, which has its own and must say which app it is on every request.
const inIosApp = globalThis.Capacitor?.getPlatform?.() === 'ios';
const MAPS_KEY = inIosApp ? import.meta.env.VITE_GOOGLE_MAPS_IOS_KEY : import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
const KEY_HEADERS = {
  'X-Goog-Api-Key': MAPS_KEY,
  ...(inIosApp ? { 'X-Ios-Bundle-Identifier': 'com.aiden.caregiverapp' } : {}),
};
const API = 'https://places.googleapis.com/v1/';
const fullAddresses = new Map(); // place id → full address, so nothing is looked up twice

export const canSearchPlaces = !!MAPS_KEY;

const tidy = s => String(s || '').replace(/,?\s*USA$/, '').trim();

function join(name, address) {
  if (!name || !address) return name || address;
  return address.toLowerCase().startsWith(name.toLowerCase()) ? address : `${name}, ${address}`;
}

// Suggestions leave out the street number and zip, so each one is looked up.
async function fullAddress(id) {
  if (!fullAddresses.has(id)) {
    const res = await fetch(`${API}places/${encodeURIComponent(id)}`, {
      headers: { ...KEY_HEADERS, 'X-Goog-FieldMask': 'formattedAddress' },
    });
    if (!res.ok) return '';
    fullAddresses.set(id, tidy((await res.json()).formattedAddress));
  }
  return fullAddresses.get(id);
}

/** Search Google for a practice or address. Returns up to 5 places. */
export async function searchPlaces(input, near) {
  if (!MAPS_KEY) return [];
  const body = { input };
  if (near) {
    body.locationBias = { circle: { center: { latitude: near.lat, longitude: near.lng }, radius: 50000 } };
  }
  const res = await fetch(`${API}places:autocomplete`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...KEY_HEADERS },
    body: JSON.stringify(body),
  });
  if (!res.ok) return [];
  const found = ((await res.json()).suggestions || []).map(s => s.placePrediction).filter(p => p?.text?.text).slice(0, 5);
  return Promise.all(found.map(async p => {
    const name = p.structuredFormat?.mainText?.text || '';
    // If the lookup fails, fall back to the shorter text the search gave us
    const full = await fullAddress(p.placeId).catch(() => '');
    const address = full || tidy(p.structuredFormat?.secondaryText?.text);
    const isPractice = (p.types || []).includes('establishment');
    if (!full) return { id: p.placeId, title: name || p.text.text, address, value: tidy(p.text.text) };
    return isPractice
      ? { id: p.placeId, title: name, address, value: join(name, address) }
      : { id: p.placeId, title: address, address: '', value: address };
  }));
}

/** Addresses saved on a care recipient's care team. */
export function careTeamPlaces(doctors = [], recipientId) {
  if (!recipientId || recipientId === 'myself') return [];
  const seen = new Map();
  doctors
    .filter(d => d.address?.trim() && (isSharedWithAll(d) || memberRecipientIds(d).includes(String(recipientId))))
    .forEach(d => {
      const address = d.address.trim(), practice = (d.practiceName || '').trim();
      const value = join(practice, address);
      const same = seen.get(value.toLowerCase());
      // Two people at the same practice share one row
      if (same) { if (d.name && !same.people.includes(d.name)) same.people.push(d.name); return; }
      seen.set(value.toLowerCase(), { id: `team-${d.id}`, practice, people: d.name ? [d.name] : [], address, value });
    });
  return [...seen.values()].map(({ practice, people, ...p }) => ({
    ...p, title: [practice, people.join(', ')].filter(Boolean).join(' · ') || 'Care team',
  }));
}
