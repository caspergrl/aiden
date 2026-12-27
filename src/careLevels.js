// Levels of care a business gives a resident, stored as careLevels: ['assisted', 'memory'].
// Someone can have more than one.
export const CARE_LEVELS = [
  { id: 'independent', label: 'Independent',     match: /\bindependent\b|\bilf?\b/ },
  { id: 'assisted',    label: 'Assisted',        match: /\bassisted\b|\balf?\b/ },
  { id: 'memory',      label: 'Memory',          match: /\bmemory\b|\bdementia (care|unit)\b|\bmcu?\b/ },
  { id: 'skilled',     label: 'Skilled Nursing', match: /\bskilled\b|\bnursing (home|care|facility)\b|\bsnf?\b/ },
];

/** Labels for a resident's levels, always in the order above. */
export function careLevelLabels(ids = []) {
  return CARE_LEVELS.filter(l => ids.includes(l.id)).map(l => l.label);
}

/** True when the resident has any of the chosen levels, or none are chosen. */
export function hasCareLevel(r, chosen) {
  return !chosen.length || chosen.some(id => (r.careLevels || []).includes(id));
}

/** Reads a spreadsheet cell like "AL / Memory Care". `unknown` lists parts we couldn't read. */
export function parseCareLevels(text) {
  const found = new Set();
  const unknown = [];
  (text || '').split(/[,;/|&+\n]|\band\b/i).map(s => s.trim()).filter(Boolean).forEach(part => {
    const hits = CARE_LEVELS.filter(l => l.match.test(part.toLowerCase()));
    if (hits.length) hits.forEach(l => found.add(l.id)); else unknown.push(part);
  });
  return { levels: CARE_LEVELS.map(l => l.id).filter(id => found.has(id)), unknown };
}
