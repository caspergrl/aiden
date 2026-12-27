import { useEffect, useState } from 'react';
import { collection, doc, onSnapshot, updateDoc, writeBatch } from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { db } from './firebase';

// Asking a helper for a hand. Kept identical in the web and mobile apps.
// Requests are created on the server (functions/helpRequests.js), because the
// helper's link needs a record only the server can reach.

export const MAX_HELPERS = 5;

const SITE = import.meta.env.PROD ? 'https://aidencare.co' : window.location.origin;
export const helpLink = request => `${SITE}/help/${request.token}`;

// Sent from the caregiver's own phone. No task details: it can show on a lock screen.
export const helpMessage = request =>
  `Hi ${request.helperName}, could you give me a hand with something? You can see what it is and say yes or no here: ${helpLink(request)}`;

export const todayISO = () => new Date().toLocaleDateString('en-CA');

export function fmtDay(date) {
  return new Date(`${date}T12:00:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}
export function fmtTime(time) {
  if (!time) return '';
  const [h, m] = time.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}
export function taskTitle({ kind, forName }) {
  return `${kind === 'ride' ? 'Ride' : 'Refill pickup'}${forName ? ` for ${forName}` : ''}`;
}
export function taskWhen({ kind, date, time }) {
  return `${kind === 'refill' ? 'By ' : ''}${fmtDay(date)}${time ? `, ${fmtTime(time)}` : ''}`;
}

/** 'waiting' | 'unanswered' | 'accepted' | 'declined' */
export function requestState(r) {
  if (r.status !== 'pending') return r.status;
  return Date.now() > r.expiresAtMs ? 'unanswered' : 'waiting';
}

// Open requests, soonest first. They leave the list two days after their date.
export function openRequests(requests) {
  const cutoff = new Date(Date.now() - 2 * 864e5).toLocaleDateString('en-CA');
  return requests
    .filter(r => ['pending', 'accepted', 'declined'].includes(r.status) && r.date >= cutoff)
    .sort((a, b) => `${a.date} ${a.time || '99'}`.localeCompare(`${b.date} ${b.time || '99'}`));
}

/** Live lists, so a helper's answer shows up without a refresh. */
export function useHelp(uid) {
  const [requests, setRequests] = useState(null);
  const [helpers, setHelpers] = useState([]);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!uid) return undefined;
    setFailed(false);
    const listen = (name, set) => onSnapshot(
      collection(db, 'users', uid, name),
      snap => set(snap.docs.map(d => ({ ...d.data(), id: d.id }))),
      e => { console.error(`Loading ${name} failed:`, e.code); setFailed(true); },
    );
    const stops = [listen('helpRequests', setRequests), listen('helpers', setHelpers)];
    return () => stops.forEach(stop => stop());
  }, [uid]);
  return { requests, helpers: [...helpers].sort((a, b) => a.name.localeCompare(b.name)), failed };
}

export async function createRequest(form) {
  const { data } = await httpsCallable(getFunctions(), 'createHelpRequest', { timeout: 20000 })(form);
  return data.id;
}

// 'done' or 'cancelled'. Either one closes the helper's link straight away.
export const closeRequest = (uid, id, status) => updateDoc(doc(db, 'users', uid, 'helpRequests', id), { status });

// Their links stop working at once
export async function removeHelper(uid, helperId, requests) {
  const batch = writeBatch(db);
  requests.filter(r => r.helperId === helperId && ['pending', 'accepted', 'declined'].includes(r.status))
    .forEach(r => batch.update(doc(db, 'users', uid, 'helpRequests', r.id), { status: 'cancelled' }));
  batch.delete(doc(db, 'users', uid, 'helpers', helperId));
  await batch.commit();
}
