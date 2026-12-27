import { collection, doc } from 'firebase/firestore';

// A login can have a personal side and a business side, and nothing may cross
// between them. They are kept apart by where records are stored: personal ones
// under users/{uid}, business ones under organizations/{orgId}. (This file is
// the same in the web and mobile apps.)
const base = (uid, orgId) => (orgId ? ['organizations', orgId] : ['users', uid]);
export const spaceCol = (db, uid, orgId, col) => collection(db, ...base(uid, orgId), col);
export const spaceDoc = (db, uid, orgId, col, id) => doc(db, ...base(uid, orgId), col, String(id));
export const spacePath = (uid, orgId) => base(uid, orgId).join('/');

// Business records say who made them, so the owner can tell whose they are. The
// security rules use createdBy to keep to-dos and chats between that person and
// the owner.
export const authorMark = (user, profile, orgId) => (orgId
  ? { createdBy: user.uid, createdByName: profile?.name || user.email || '' }
  : {});

// Everyone's chats share one folder in a business, so ids carry their owner's uid
export const chatDocId = (uid, orgId, id) => (orgId ? `${uid}_${id}` : id);

// Business records used to be stored under the person, marked with an orgId.
// Any that remain must not appear on the personal side.
export const isPersonal = record => !record?.orgId;
