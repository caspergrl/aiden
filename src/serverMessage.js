// The text a server function sent with its error. Firebase adds the HTTP status
// to the end ("Choose a time. [400]"), which people shouldn't see and which
// breaks comparing the message to a known one.
export const serverMessage = e => (e?.message || '').replace(/ \[\d{3}\]$/, '');
