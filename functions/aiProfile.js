// What the AI service is told about who someone is: a first name or nickname,
// an age and a US state. Never a full name, date of birth, email, phone number,
// street address or city. The privacy policy and the AI permission screen say
// this, so change them too if this changes.

const STATES = 'AL Alabama|AK Alaska|AZ Arizona|AR Arkansas|CA California|CO Colorado|CT Connecticut|DE Delaware|DC District of Columbia|FL Florida|GA Georgia|HI Hawaii|ID Idaho|IL Illinois|IN Indiana|IA Iowa|KS Kansas|KY Kentucky|LA Louisiana|ME Maine|MD Maryland|MA Massachusetts|MI Michigan|MN Minnesota|MS Mississippi|MO Missouri|MT Montana|NE Nebraska|NV Nevada|NH New Hampshire|NJ New Jersey|NM New Mexico|NY New York|NC North Carolina|ND North Dakota|OH Ohio|OK Oklahoma|OR Oregon|PA Pennsylvania|RI Rhode Island|SC South Carolina|SD South Dakota|TN Tennessee|TX Texas|UT Utah|VT Vermont|VA Virginia|WA Washington|WV West Virginia|WI Wisconsin|WY Wyoming'
  .split('|').map(s => ({ code: s.slice(0, 2), name: s.slice(3) }));

const words = v => String(v || '').trim().split(/\s+/).filter(Boolean);
const firstName = name => words(name)[0] || '';

/** What to call someone. A nickname that is their full name is shortened too. */
function shortName(r) {
  const nickname = String(r.nickname || '').trim();
  const same = nickname && nickname.toLowerCase() === words(r.name).join(' ').toLowerCase();
  return (same ? '' : nickname) || firstName(r.name) || 'Care recipient';
}

function ageOf(r, today) {
  const born = /^(\d{4})-(\d{2}-\d{2})/.exec(r.birthdate || '');
  if (!born) return Number(r.age) > 0 ? Number(r.age) : null;
  const age = Number(today.slice(0, 4)) - Number(born[1]) - (today.slice(5) < born[2] ? 1 : 0);
  return age >= 0 ? age : null;
}

/** The state's name, from the state field or the end of an older one-line address. */
function stateOf(r) {
  for (const value of [r.state, r.location, r.address]) {
    const last = String(value || '').replace(/,?\s*(USA|United States)\.?\s*$/i, '').split(',').pop()
      .replace(/\s*\d{5}(-\d{4})?\s*$/, '').trim().toLowerCase();
    const found = last && STATES.find(s => s.code.toLowerCase() === last || s.name.toLowerCase() === last);
    if (found) return found.name;
  }
  return '';
}

/** The care recipient the AI means by "2" or "Person 2", counting from 1. */
function personFor(ref, recipients) {
  const n = /^\s*(?:person\s*)?(\d+)\s*$/i.exec(String(ref ?? ''));
  return (n && recipients[Number(n[1]) - 1]) || null;
}

const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Takes the same details out of things people typed, such as notes, titles and
 * file names: full names become the short name, and a recipient's own saved
 * email, phone number, date of birth and street address are removed. It can't
 * catch everything someone might write.
 */
function withoutIdentifiers(text, recipients) {
  let out = text;
  for (const r of recipients) {
    const name = words(r.name);
    if (name.length > 1) {
      const gap = '[\\s_.-]+';
      const first = escape(name[0]), last = escape(name[name.length - 1]);
      const forms = [name.map(escape).join(gap), `${first}${gap}${last}`, `${last},?${gap}${first}`];
      out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}])(?:${forms.join('|')})(?![\\p{L}\\p{N}])`, 'giu'), () => shortName(r));
    }
    const born = /^(\d{4})-(\d{2})-(\d{2})/.exec(r.birthdate || '');
    const digits = String(r.phone || '').replace(/\D/g, '').slice(-10);
    const street = String(r.street || '').trim() || String(r.address || '').split(',')[0].trim();
    const remove = [
      r.email && escape(String(r.email).trim()),
      digits.length === 10 && `(?<!\\d)(?:\\+?1[\\s.-]*)?\\(?${digits.slice(0, 3)}\\)?[\\s.-]*${digits.slice(3, 6)}[\\s.-]*${digits.slice(6)}(?!\\d)`,
      /^\d+\s+\S/.test(street) && words(street).map(escape).join('\\s+'),
      born && `(?<!\\d)(?:${born[1]}[-_/.]${born[2]}[-_/.]${born[3]}|0?${Number(born[2])}[-_/.]0?${Number(born[3])}[-_/.](?:${born[1]}|${born[1].slice(2)}))(?!\\d)`,
    ].filter(Boolean);
    if (remove.length) out = out.replace(new RegExp(remove.join('|'), 'gi'), '[removed]');
  }
  return out;
}

module.exports = { firstName, shortName, ageOf, stateOf, personFor, withoutIdentifiers };
