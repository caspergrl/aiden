// A login can have a personal side and a business side, and nothing may cross
// between them. Care records are kept apart by where they are stored. Records
// stored under the person (to-dos, claims, chats, uploads…) are kept apart by
// this mark: business ones carry the organization's id, personal ones none.
export const spaceMark = orgId => (orgId ? { orgId } : {});
export const inSpace = orgId => record => (record?.orgId || null) === (orgId || null);
