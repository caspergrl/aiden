import { phoneError } from './validation';

// Stored on a care recipient as emergencyContacts: [{ name, phone, relationship }]
export const BLANK_CONTACT = { name: '', relationship: '', phone: '' };

export function cleanContacts(contacts) {
  return contacts
    .map(c => ({ ...c, name: (c.name || '').trim(), relationship: (c.relationship || '').trim(), phone: (c.phone || '').trim() }))
    .filter(c => c.name || c.relationship || c.phone);
}

/** Errors keyed contact0name, contact0phone… An empty contact is fine. */
export function contactErrors(contacts, submitted) {
  const errors = {};
  contacts.forEach((c, i) => {
    const started = cleanContacts([c]).length > 0;
    errors[`contact${i}name`]  = submitted && started && !(c.name || '').trim() ? "Enter the contact's name" : '';
    errors[`contact${i}phone`] = phoneError(c.phone, submitted);
  });
  return errors;
}
