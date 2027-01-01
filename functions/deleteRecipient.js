// Removing a care recipient, with everything recorded about them.
//
// Done on the server because some of it is out of the app's reach: every
// uploaded file, and the links that were shared. The person's own record goes
// last, so if a step fails they're still listed and removing them can be tried
// again.
//
// What stays: care team members who also look after someone else, and, in a
// business, handoff notes, to-dos and staff chats, which are the business's
// work records.

const WORK_RECORDS = ['handoffNotes', 'logistics', 'conversations'];
const KEEP = ['recipients', 'members', 'activity', 'doctors'];

module.exports = ({ fs, bucket }) => {
  async function removeAll(docs) {
    for (let i = 0; i < docs.length; i += 400) {
      const batch = fs.batch();
      docs.slice(i, i + 400).forEach(d => batch.delete(d.ref));
      await batch.commit();
    }
  }

  // See careTeam.js in the apps: recipientIds lists who a member cares for, and
  // older records only have recipientId. Neither means everyone.
  async function removeFromCareTeam(space, id) {
    const all = (await space.collection('doctors').get()).docs;
    for (const d of all) {
      const m = d.data();
      if (m.sharedWithAll) continue;
      const ids = Array.isArray(m.recipientIds) && m.recipientIds.length ? m.recipientIds.map(String) : [m.recipientId].filter(Boolean).map(String);
      if (!ids.includes(id)) continue;
      const others = ids.filter(x => x !== id);
      if (others.length) await d.ref.update({ recipientIds: others, recipientId: others[0] });
      else await d.ref.delete();
    }
  }

  async function removeFiles(prefixes, id) {
    for (const prefix of prefixes) {
      await bucket().file(`${prefix}/photos/${id}`).delete({ ignoreNotFound: true });
      const [files] = await bucket().getFiles({ prefix: `${prefix}/documents/` });
      for (const f of files.filter(f => f.metadata?.metadata?.recipientId === id)) {
        await f.delete({ ignoreNotFound: true });
      }
    }
  }

  return async function deleteRecipient({ uid, orgId, recipientId: id }) {
    const base  = orgId ? `organizations/${orgId}` : `users/${uid}`;
    const space = fs.doc(base);
    const ref   = space.collection('recipients').doc(id);
    const person = (await ref.get()).data();
    if (!person) return { deleted: false };

    for (const col of await space.listCollections()) {
      if (KEEP.includes(col.id) || (orgId && WORK_RECORDS.includes(col.id))) continue;
      const found = (await col.where('recipientId', '==', id).get()).docs;
      if (col.id === 'helpRequests') {
        // The links helpers were sent stop working too
        await removeAll(found.filter(d => d.data().token).map(d => ({ ref: fs.doc(`helpLinks/${d.data().token}`) })));
      }
      await removeAll(found);
    }
    await removeFromCareTeam(space, id);

    // Shared medication lists. Older links only carry the person's name.
    const links = (await fs.collection('shareLinks').where(...(orgId ? ['orgId', '==', orgId] : ['ownerUid', '==', uid])).get()).docs;
    await removeAll(links.filter(d => {
      const l = d.data();
      return (l.orgId || null) === (orgId || null)
        && (l.recipientId ? l.recipientId === id : l.recipientName === person.name);
    }));

    // The Documents page files uploads under the person who added them, even in a business
    await removeFiles([...new Set([base, `users/${uid}`])], id);
    await ref.delete();
    return { deleted: true };
  };
};
