import { requiredError, firstError } from './validation';

// Sex and date of birth, required for everyone in Aiden's care. Sex is stored
// as `sex`. A copy lives in each app (aiden-project / aiden-web); keep them in sync.
export const SEX_OPTIONS = [['female', 'Female'], ['male', 'Male'], ['intersex', 'Intersex'], ['undisclosed', 'Prefer not to say']];

/** Label to show on a card or profile. Blank when missing or not disclosed. */
export function sexLabel(sex) {
  return sex === 'undisclosed' ? '' : SEX_OPTIONS.find(([id]) => id === sex)?.[1] || '';
}

/** Reads a spreadsheet value like "F" or "Male". Returns '' when it isn't recognised. */
export function parseSex(text) {
  const s = (text || '').trim().toLowerCase().replace(/\.$/, '');
  if (/^(f|female|woman)$/.test(s)) return 'female';
  if (/^(m|male|man)$/.test(s)) return 'male';
  if (/^(i|intersex)$/.test(s)) return 'intersex';
  if (/^(prefer not to say|undisclosed|not disclosed|declined)$/.test(s)) return 'undisclosed';
  return '';
}

export function sexError(sex, submitted = true) {
  return requiredError(sex, 'Sex', submitted);
}

export function dobError(date, submitted = true) {
  if (!submitted) return '';
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return firstError(requiredError(date, 'Date of birth'), date < '1900-01-01' || date > today ? 'Enter a valid date of birth' : '');
}
