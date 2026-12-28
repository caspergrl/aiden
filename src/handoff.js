/**
 * Handoff notes. One note covers a shift and has a section per resident:
 *   { handoffDate, shiftType, …, shiftNotes, residents: [{ recipientId, mood, … }] }
 * Notes written before that covered one person, with the same details at the
 * top level. `noteResidents` reads both.
 */
const SECTION_FIELDS = [
  'mood', 'pain', 'appetite', 'lastMealTime', 'behaviorNotes', 'incidents',
  'lastMedTime', 'nextMedTime', 'medNotes', 'tasksRaw', 'notes',
];

export const BLANK_SECTION = Object.fromEntries(SECTION_FIELDS.map(f => [f, '']));

export function noteResidents(note) {
  if (Array.isArray(note?.residents)) return note.residents;
  if (!note?.recipientId) return [];
  return [{
    recipientId: note.recipientId,
    ...Object.fromEntries(SECTION_FIELDS.map(f => [f, note[f] || ''])),
    meds: note.meds || [],
    upcomingAppts: note.upcomingAppts || [],
  }];
}

export const noteCovers = (note, recipientId) => noteResidents(note).some(s => s.recipientId === recipientId);

export const tasksOf = section => (section.tasksRaw || '').split('\n').map(t => t.trim()).filter(Boolean);

export const hasIncident = section => !!section.incidents?.trim();

/** True once staff have written anything about this person. */
export const hasDetails = section => SECTION_FIELDS.some(f => section?.[f]?.trim());

/** "Rosa Delgado, Bill Tran +4 more" */
export function namesLine(names, max = 3) {
  const extra = names.length - max;
  return names.slice(0, max).join(', ') + (extra > 0 ? ` +${extra} more` : '');
}

/** Shown in the activity lists on Home, Overview and Reports, so it never names a resident. */
export function noteTitle(shiftType, count) {
  return `${shiftType ? `${shiftType} handoff` : 'Handoff note'} · ${count} resident${count === 1 ? '' : 's'}`;
}

/** What gets added to the care timelines: one entry per resident and kind. */
export function timelineEntries(note) {
  return noteResidents(note).flatMap(s => [
    hasIncident(s) && { type: 'other', title: 'Incident or concern (from handoff)', details: s.incidents.trim() },
    s.medNotes?.trim() && { type: 'medication', title: 'Medication note (from handoff)', details: s.medNotes.trim() },
  ].filter(Boolean).map(e => ({ recipientId: s.recipientId, ...e, date: note.handoffDate, createdAt: note.createdAt })));
}
