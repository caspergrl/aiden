// Dates as the person sees them (YYYY-MM-DD). toISOString() is in UTC, where it
// is already tomorrow during a US evening. (Same in the web and mobile apps.)
export const isoDate  = d => d.toLocaleDateString('en-CA');
export const todayISO = () => isoDate(new Date());
