import { useState } from 'react';

// ─── Form validation helpers ───────────────────────────────────────────────────
// Each check returns an error message, or '' when the value is fine.
// Format checks (phone, email, url) pass on empty values — pair them with
// `requiredError` when the field is mandatory.
//
// The `submitted` flag: messages about something the user has typed wrong
// (a letter in a phone number) show immediately; messages that only make sense
// once they're done (required, incomplete number, malformed email) wait until
// they try to save.

export const ERROR_RED = '#c0392b';

export function requiredError(value, label = 'This field', submitted = true) {
  if (!submitted) return '';
  return String(value ?? '').trim() ? '' : `${label} is required`;
}

export function phoneError(value, submitted = true) {
  const s = String(value ?? '').trim();
  if (!s) return '';
  if (/[^0-9+()\-.\s]/.test(s)) return 'Phone numbers can only contain numbers, spaces and + ( ) - .';
  const digits = s.replace(/\D/g, '').length;
  if (submitted && (digits < 7 || digits > 15)) return 'Enter a complete phone number';
  return '';
}

export function emailError(value, submitted = true) {
  const s = String(value ?? '').trim();
  if (!s || !submitted) return '';
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? '' : 'Enter a valid email address';
}

export function zipError(value, submitted = true) {
  const s = String(value ?? '').trim();
  if (!s) return '';
  if (/[^0-9-]/.test(s)) return 'Zip codes can only contain numbers';
  return !submitted || /^\d{5}(-\d{4})?$/.test(s) ? '' : 'Enter a 5-digit zip code';
}

export function urlError(value, submitted = true) {
  const s = String(value ?? '').trim();
  if (!s || !submitted) return '';
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
    return u.hostname.includes('.') ? '' : 'Enter a valid web address';
  } catch {
    return 'Enter a valid web address';
  }
}

// First non-empty message from a list of checks.
export function firstError(...msgs) {
  return msgs.find(Boolean) || '';
}

/**
 * Per-field errors for a form.
 *
 * `validate(submitted)` returns { field: message }. Pass `submitted` through
 * to the checks above so each one decides whether to show yet.
 * Call `check()` in the submit handler — it reveals required errors and
 * returns true when the form is valid.
 */
export function useFieldErrors(validate) {
  const [submitted, setSubmitted] = useState(false);
  const errors = validate(submitted);
  function check() {
    setSubmitted(true);
    return !Object.values(validate(true)).some(Boolean);
  }
  return { errors, check, submitted, reset: () => setSubmitted(false) };
}

// Red message shown directly under the field it belongs to.
export function FieldError({ msg, style }) {
  if (!msg) return null;
  return (
    <p role="alert" style={{ fontSize: 12, fontWeight: 500, color: ERROR_RED, margin: '5px 0 0', lineHeight: 1.4, ...style }}>
      {msg}
    </p>
  );
}

// Merge into an input's style to give it a red border when it has an error.
export function errBorder(msg) {
  return msg ? { borderColor: ERROR_RED } : null;
}
