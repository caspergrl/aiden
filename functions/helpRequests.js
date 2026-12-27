// Asking a helper (family or friend) for a hand. Personal accounts only.
//
// The request lives with its owner, at users/{uid}/helpRequests/{id}. A helper
// has no account: their link holds a random token, and helpLinks/{token} says
// which request it opens. No security rule covers helpLinks, so it is reachable
// only from here, and a helper only ever gets what view() returns.
//
// The first device to answer sends a random key, and its hash is kept on the
// link. After that, the link shows nothing on any other device.
const crypto = require('crypto');

const DAY = 86400000;
const TOKEN = /^[a-f0-9]{32}$/;
const KEY = /^[A-Za-z0-9_-]{32,64}$/;
const MAX_HELPERS = 5;

const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const hash = s => crypto.createHash('sha256').update(s).digest('hex');

// Midday UTC after the task's date, when that date is over in every US time zone
function dateEnds(date) {
  return Date.parse(`${date}T12:00:00Z`) + DAY;
}

module.exports = ({ fs, now = () => Date.now(), serverTimestamp, fail }) => {
  function parse(data) {
    const kind = data.kind;
    if (kind !== 'ride' && kind !== 'refill') fail('invalid-argument', 'Choose what you need help with.');
    const date = text(data.date, 10);
    const ends = /^\d{4}-\d{2}-\d{2}$/.test(date) ? dateEnds(date) : NaN;
    if (!(ends > now()) || ends > now() + 400 * DAY || new Date(ends - DAY).toISOString().slice(0, 10) !== date) {
      fail('invalid-argument', 'Choose a date from today on.');
    }
    const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(data.time) ? data.time : '';
    if (kind === 'ride' && !time) fail('invalid-argument', 'Choose a time.');
    const share = kind === 'ride' && data.shareAddress === true;
    return {
      kind, date, time,
      recipientId: text(data.recipientId, 128),
      forName: text(data.forName, 60),
      ownerName: text(data.ownerName, 60),
      note: text(data.note, 300),
      shareAddress: share,
      pickup: share ? text(data.pickup, 200) : '',
      dropoff: share ? text(data.dropoff, 200) : '',
      pharmacy: kind === 'refill' ? text(data.pharmacy, 200) : '',
    };
  }

  async function create(uid, data) {
    const request = parse(data || {});
    const profile = (await fs.doc(`users/${uid}`).get()).data() || {};
    if (profile.orgId) fail('failed-precondition', 'Helpers are for personal accounts.');

    const helpers = (await fs.collection(`users/${uid}/helpers`).get()).docs.map(d => ({ id: d.id, name: d.data().name }));
    let helper = helpers.find(h => h.id === data.helperId);
    if (!helper) {
      const name = text(data.helperName, 60);
      if (!name) fail('invalid-argument', 'Who would you like to ask?');
      helper = helpers.find(h => (h.name || '').toLowerCase() === name.toLowerCase());
      if (!helper) {
        if (helpers.length >= MAX_HELPERS) fail('failed-precondition', `You can have up to ${MAX_HELPERS} helpers.`);
        helper = { id: crypto.randomBytes(12).toString('hex'), name, isNew: true };
      }
    }

    const id = crypto.randomBytes(12).toString('hex');
    // Hex, because messaging apps can drop a dash from the end of a link
    const token = crypto.randomBytes(16).toString('hex');
    const expiresAtMs = Math.min(now() + 7 * DAY, dateEnds(request.date));
    await fs.runTransaction(async tx => {
      if (helper.isNew) tx.set(fs.doc(`users/${uid}/helpers/${helper.id}`), { name: helper.name, createdAt: serverTimestamp() });
      tx.set(fs.doc(`helpLinks/${token}`), { ownerUid: uid, requestId: id, expiresAtMs, keyHash: '' });
      tx.set(fs.doc(`users/${uid}/helpRequests/${id}`), {
        ...request, token, helperId: helper.id, helperName: helper.name,
        status: 'pending', expiresAtMs, createdAt: serverTimestamp(),
      });
    });
    return { id };
  }

  // Everything a helper may see. Addresses and the pharmacy only once accepted.
  function view(link, request, key) {
    const mine = !!link.keyHash && link.keyHash === hash(key);
    if (link.keyHash && !mine) return { state: 'answered' };
    if (request.status === 'cancelled') return { state: 'cancelled' };
    if (request.status === 'done') return { state: 'done' };
    const over = now() > dateEnds(request.date);
    if (request.status === 'accepted' ? now() > dateEnds(request.date) + 2 * DAY : over || (!mine && now() > link.expiresAtMs)) {
      return { state: 'expired' };
    }
    const shown = {
      state: request.status,
      kind: request.kind, date: request.date, time: request.time || '',
      forName: request.forName || '', ownerName: request.ownerName || '',
      helperName: request.helperName || '', note: request.note || '',
    };
    if (request.status === 'accepted') {
      Object.assign(shown, { pickup: request.pickup || '', dropoff: request.dropoff || '', pharmacy: request.pharmacy || '' });
    }
    return shown;
  }

  // Both the link and its request, or null when the link opens nothing
  async function load(get, token) {
    if (typeof token !== 'string' || !TOKEN.test(token)) return null;
    const linkRef = fs.doc(`helpLinks/${token}`);
    const linkSnap = await get(linkRef);
    if (!linkSnap.exists) return null;
    const link = linkSnap.data();
    const requestRef = fs.doc(`users/${link.ownerUid}/helpRequests/${link.requestId}`);
    const [owner, requestSnap] = [await get(fs.doc(`users/${link.ownerUid}`)), await get(requestRef)];
    if (!owner.exists || owner.data().status === 'disabled' || !requestSnap.exists) return null;
    return { linkRef, link, requestRef, request: requestSnap.data() };
  }

  const keyOf = data => (typeof data?.key === 'string' && KEY.test(data.key) ? data.key : '');

  async function open(data) {
    const found = await load(ref => ref.get(), data?.token);
    return found ? view(found.link, found.request, keyOf(data)) : { state: 'missing' };
  }

  async function answer(data) {
    const key = keyOf(data);
    const accept = data?.answer === 'accept';
    if (!key || (!accept && data?.answer !== 'decline')) fail('invalid-argument', 'Please try again.');
    return fs.runTransaction(async tx => {
      const found = await load(ref => tx.get(ref), data.token);
      if (!found) return { state: 'missing' };
      const { linkRef, link, requestRef, request } = found;
      const current = view(link, request, key);
      const status = accept ? 'accepted' : 'declined';
      // Closed, answered elsewhere, or a repeat of the same answer
      if (!['pending', 'accepted', 'declined'].includes(current.state) || current.state === status) return current;
      if (!link.keyHash) tx.update(linkRef, { keyHash: hash(key) });
      // backedOut: they had said yes, so the owner may be counting on them
      tx.update(requestRef, { status, backedOut: !accept && request.status === 'accepted', answeredAt: serverTimestamp() });
      return view({ ...link, keyHash: hash(key) }, { ...request, status }, key);
    });
  }

  return { create, open, answer };
};
