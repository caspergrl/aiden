// ── US states (+ DC) for address dropdowns ─────────────────────────────────────
export const US_STATES = [
  ['AL', 'Alabama'], ['AK', 'Alaska'], ['AZ', 'Arizona'], ['AR', 'Arkansas'], ['CA', 'California'],
  ['CO', 'Colorado'], ['CT', 'Connecticut'], ['DE', 'Delaware'], ['DC', 'District of Columbia'], ['FL', 'Florida'],
  ['GA', 'Georgia'], ['HI', 'Hawaii'], ['ID', 'Idaho'], ['IL', 'Illinois'], ['IN', 'Indiana'],
  ['IA', 'Iowa'], ['KS', 'Kansas'], ['KY', 'Kentucky'], ['LA', 'Louisiana'], ['ME', 'Maine'],
  ['MD', 'Maryland'], ['MA', 'Massachusetts'], ['MI', 'Michigan'], ['MN', 'Minnesota'], ['MS', 'Mississippi'],
  ['MO', 'Missouri'], ['MT', 'Montana'], ['NE', 'Nebraska'], ['NV', 'Nevada'], ['NH', 'New Hampshire'],
  ['NJ', 'New Jersey'], ['NM', 'New Mexico'], ['NY', 'New York'], ['NC', 'North Carolina'], ['ND', 'North Dakota'],
  ['OH', 'Ohio'], ['OK', 'Oklahoma'], ['OR', 'Oregon'], ['PA', 'Pennsylvania'], ['RI', 'Rhode Island'],
  ['SC', 'South Carolina'], ['SD', 'South Dakota'], ['TN', 'Tennessee'], ['TX', 'Texas'], ['UT', 'Utah'],
  ['VT', 'Vermont'], ['VA', 'Virginia'], ['WA', 'Washington'], ['WV', 'West Virginia'], ['WI', 'Wisconsin'],
  ['WY', 'Wyoming'],
].map(([code, name]) => ({ code, name }));

// Split a legacy "City, ST" / "City, State Name" string into { city, state }.
export function parseCityState(location = '') {
  const s = String(location).trim();
  if (!s) return { city: '', state: '' };
  const i = s.lastIndexOf(',');
  const tail = (i >= 0 ? s.slice(i + 1) : '').trim().toLowerCase();
  const match = tail && US_STATES.find(st => st.code.toLowerCase() === tail || st.name.toLowerCase() === tail);
  return match ? { city: s.slice(0, i).trim(), state: match.code } : { city: s, state: '' };
}

export function formatCityState(city = '', state = '') {
  return [city.trim(), state].filter(Boolean).join(', ');
}

// ── Recipient address ──────────────────────────────────────────────────────────
// Saved as separate parts (street, city, state, zip), plus `address` (one line)
// and `location` ("City, ST") for screens that show them. A copy of this file
// lives in each app (aiden-project / aiden-web); keep them in sync.

export function formatAddress({ street = '', city = '', state = '', zip = '' } = {}) {
  const stateZip = [state, zip].map(s => (s || '').trim()).filter(Boolean).join(' ');
  return [(street || '').trim(), (city || '').trim(), stateZip].filter(Boolean).join(', ');
}

// Split a one-line US address. Anything it can't place stays in `street`.
export function parseAddress(address = '') {
  const s = String(address || '').trim();
  const parts = s.replace(/,?\s*(USA|United States)\.?$/i, '').split(',').map(p => p.trim()).filter(Boolean);
  let zip = '';
  let tail = parts.pop() || '';
  const z = tail.match(/^(.*?)\s*(\d{5}(?:-\d{4})?)$/);
  if (z) { zip = z[2]; tail = z[1].trim() || parts.pop() || ''; }
  const match = US_STATES.find(st => [st.code, st.name].some(n => n.toLowerCase() === tail.toLowerCase()));
  if (!match) return { street: s, city: '', state: '', zip: '' };
  // "123 Main St, UT" has no city; "Salt Lake City, UT" has no street
  const city = parts.length && !/^\d/.test(parts[parts.length - 1]) ? parts.pop() : '';
  return { street: parts.join(', '), city, state: match.code, zip };
}

// Address parts for a form, including recipients saved before the parts existed.
export function addressParts(r = {}) {
  const legacy = r.city || r.state ? {} : parseCityState(r.location);
  const parts = {
    street: r.street || '', city: r.city || legacy.city || '',
    state: r.state || legacy.state || '', zip: r.zip || '',
  };
  const line = String(r.address || '').trim();
  if (!line || line === formatAddress(parts)) return parts;
  // The one-line address was entered or changed on its own, so it wins
  const p = parseAddress(line);
  if (!p.state) return { ...parts, street: p.street };
  const sameTown = p.state === parts.state && (!p.city || p.city.toLowerCase() === parts.city.toLowerCase());
  return { ...p, city: p.city || (sameTown ? parts.city : ''), zip: p.zip || (sameTown ? parts.zip : '') };
}

// Everything to save for an address form.
export function addressRecord(form) {
  const street = (form.street || '').trim(), city = (form.city || '').trim();
  const state = form.state || '', zip = (form.zip || '').trim();
  return { street, city, state, zip, address: formatAddress({ street, city, state, zip }), location: formatCityState(city, state) };
}
