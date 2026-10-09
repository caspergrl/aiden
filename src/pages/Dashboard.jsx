import { useState, useEffect, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  collection, doc, getDocs, getDoc, addDoc, updateDoc,
  deleteDoc, setDoc, writeBatch, serverTimestamp, deleteField, runTransaction, query, where,
} from 'firebase/firestore';
import { db } from '../firebase';
import { pendo } from '../pendo';
import DashboardLayout from './dashboard/DashboardLayout';
import Home        from './dashboard/Home';
import Care        from './dashboard/Care';
import FamilyCare        from './dashboard/FamilyCare';
import HelpCard          from '../HelpCard';
import { spaceCol, spaceDoc, authorMark, isPersonal } from '../space';
import CalendarView from './dashboard/CalendarView';
import StaffChats from './dashboard/StaffChats';
import { physicianPlan } from '../physicians';
import { uploadRecipientPhoto } from '../recipientPhoto';
import MyList      from './dashboard/MyList';
import Insurance   from './dashboard/Insurance';
import HandoffNotes   from './dashboard/HandoffNotes';
import { noteCovers } from '../handoff';
import Overview       from './dashboard/Overview';
import Reports        from './dashboard/Reports';
import MyShift        from './dashboard/MyShift';
import Resources      from './dashboard/Resources';
import Chat        from './dashboard/Chat';
import SettingsPage from './dashboard/Settings';
import { useAuth } from '../App';
import { apptMs } from '../components/RecipientCard';
import { COMMON_MEDICATIONS, CAREGIVING_RECS } from '../data';

import { SAMPLE_RECIPIENT, SAMPLE_TODO } from '../sampleData';
import { isSharedWithAll, memberAppliesTo, withoutRecipient } from '../careTeam';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { legacyMedsOf, toLegacyShape } from '../medications';

// Prevents duplicate seeding from React StrictMode's double-invocation of
// effects in development.
const _seeding = new Set();

// A fresh dashboard for every login and organization: no record, open page or
// late-arriving answer from one can carry over into another.
export default function Dashboard() {
  const { user, org } = useAuth();
  return <AccountDashboard key={`${user.uid}/${org?.id || 'personal'}`} />;
}

function AccountDashboard() {
  const { user, profile, org, orgRole } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  // Personal accounts have Home and Care in one page, shown at either address.
  // Not a redirect: a business account has no org yet while its profile loads.
  const section = location.pathname.slice(1) || 'home';
  const active = section === 'home' && !org ? 'care' : section;
  const searchParams = new URLSearchParams(location.search);
  const initialRecipientId = searchParams.get('r') || null;
  const [dataLoading, setDataLoading] = useState(true);

  // Everything lives under the org when the user is part of one, so it belongs
  // to the business (see space.js). To-dos there are only visible to the person
  // who made them and the owner; the rest is shared with the team.
  const sharedCol = col => spaceCol(db, user.uid, org?.id, col);
  const sharedDoc = (col, id) => spaceDoc(db, user.uid, org?.id, col, id);
  const author = () => authorMark(user, profile, org?.id);
  const isOrgOwner = !!org && orgRole === 'owner';
  const todoQuery = () => (org && !isOrgOwner
    ? query(sharedCol('logistics'), where('createdBy', '==', user.uid))
    : sharedCol('logistics'));

  function logActivity(action, entityType, entityName, recipientName = null, details = null) {
    if (!org?.id || !user) return;
    addDoc(collection(db, 'organizations', org.id, 'activity'), {
      uid: user.uid,
      userName: profile?.name || user.email || 'Unknown',
      action,
      entityType,
      entityName: entityName || '',
      recipientName: recipientName || null,
      details: details || null,
      createdAt: serverTimestamp(),
    }).catch(() => {});
  }

  function logRead(entityType, entityName) {
    if (!org?.id || !user) return;
    addDoc(collection(db, 'organizations', org.id, 'activity'), {
      uid: user.uid,
      userName: profile?.name || user.email || 'Unknown',
      action: 'viewed',
      entityType,
      entityName: entityName || '',
      recipientName: null,
      details: null,
      createdAt: serverTimestamp(),
    }).catch(() => {});
  }

  const [recipients,   setRecipients]   = useState([]);
  const [appointments, setAppointments] = useState([]);
  const [doctors,      setDoctors]      = useState([]);
  const [saveError,    setSaveError]    = useState(null);
  const [logistics,    setLogistics]    = useState([]);
  const [resources,    setResources]    = useState([]);
  const [changes,      setChanges]      = useState([]);
  const [claims,       setClaims]       = useState([]);
  const [priorAuths,   setPriorAuths]   = useState([]);
  const [legalDocs,    setLegalDocs]    = useState([]);
  const [refills,      setRefills]      = useState([]);
  const [handoffNotes, setHandoffNotes] = useState([]);
  const [medications,  setMedications]  = useState([]); // one doc per medication (same model as the mobile app)
  const [orgMembers,   setOrgMembers]   = useState([]);

  // ── Load from Firestore on login or org change ───────────────────────────────
  useEffect(() => {
    if (!user) return;
    loadData(user.uid);
  }, [user, org?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Load org members whenever the org changes ────────────────────────────────
  useEffect(() => {
    if (!org?.id) { setOrgMembers([]); return; }
    getDocs(collection(db, 'organizations', org.id, 'members'))
      .then(snap => setOrgMembers(snap.docs.map(d => ({ uid: d.id, ...d.data() }))))
      .catch(() => setOrgMembers([]));
  }, [org?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Business accounts with nothing of their own get one sample recipient and/or
  // one sample to-do (flagged isSample). Existing data is never touched.
  async function seedBusinessSamples(uid, { needRecipient, needTodo }) {
    if (_seeding.has(uid)) return;
    _seeding.add(uid);
    await setDoc(doc(db, 'users', uid), { seeded: true, createdAt: new Date().toISOString() }, { merge: true });
    const batch = writeBatch(db);
    let sampleRecipId = null;
    if (needRecipient) {
      const ref = doc(sharedCol('recipients'));
      sampleRecipId = ref.id;
      batch.set(ref, SAMPLE_RECIPIENT);
    }
    if (needTodo) {
      const ref = doc(sharedCol('logistics'));
      batch.set(ref, { ...SAMPLE_TODO, recipientId: sampleRecipId, ...author() });
    }
    await batch.commit();
  }

  // Atomically moves one recipient's legacy medications array into the collection.
  // Reads first so a stale device can never overwrite a medication someone has
  // since edited; the array is removed in the same commit so nothing is lost or doubled.
  async function migrateLegacyMeds(rid) {
    const recRef = sharedDoc('recipients', rid);
    return runTransaction(db, async tx => {
      const snap = await tx.get(recRef);
      if (!snap.exists()) return false;
      const legacy = legacyMedsOf({ id: rid, ...snap.data() });
      if (!Array.isArray(snap.data().medications) || !snap.data().medications.length) return false;
      const existing = await Promise.all(legacy.map(m => tx.get(sharedDoc('medications', m.id))));
      legacy.forEach((m, i) => {
        if (existing[i].exists()) return;
        const { id, ...fields } = m;
        tx.set(sharedDoc('medications', id), { ...fields, createdAt: new Date().toISOString() });
      });
      tx.update(recRef, { medications: deleteField() });
      return true;
    });
  }

  async function loadData(uid) {
    const mine = r => !!org || isPersonal(r);
    setDataLoading(true);
    try {
      const [userSnap, checkRecSnap, checkLogSnap] = await Promise.all([
        getDoc(doc(db, 'users', uid)),
        getDocs(sharedCol('recipients')),
        getDocs(todoQuery()),
      ]);
      const userData = userSnap.data() || {};
      if (!userData.seeded) {
        const needRecipient = checkRecSnap.empty;
        const needTodo      = !checkLogSnap.docs.some(d => (org ? d.data().createdBy === uid : isPersonal(d.data())));
        if (userData.orgId && (needRecipient || needTodo)) {
          await seedBusinessSamples(uid, { needRecipient, needTodo });
        } else {
          await setDoc(doc(db, 'users', uid), { seeded: true, createdAt: userData.createdAt || new Date().toISOString() }, { merge: true });
        }
      }

      const [recSnap, apptSnap, logSnap, docSnap, resSnap, chgSnap, claimSnap, paSnap, legalSnap, refillSnap, handoffSnap, medSnap] = await Promise.all([
        getDocs(sharedCol('recipients')),
        getDocs(sharedCol('appointments')),
        getDocs(todoQuery()),
        getDocs(sharedCol('doctors')),
        getDocs(sharedCol('resources')),
        getDocs(sharedCol('careChanges')),
        getDocs(sharedCol('claims')),
        getDocs(sharedCol('priorAuths')),
        getDocs(sharedCol('legalDocs')),
        getDocs(sharedCol('refills')),
        getDocs(sharedCol('handoffNotes')),
        getDocs(sharedCol('medications')),
      ]);
      let recipientList = recSnap.docs.map(d => ({ ...d.data(), id: d.id }));
      let medList       = medSnap.docs.map(d => ({ ...d.data(), id: d.id }));

      // Older web data kept medications as an array on the recipient. Move them to
      // the collection (people who can write do it; viewers see them via the
      // adapter below until someone else migrates).
      if (!org || orgRole !== 'viewer') {
        const legacyIds = recipientList.filter(r => legacyMedsOf(r).length).map(r => r.id);
        let migratedAny = false;
        for (const rid of legacyIds) {
          try { migratedAny = (await migrateLegacyMeds(rid)) || migratedAny; }
          catch (e) { console.error('Medication migration failed for a recipient (will retry next load):', e); }
        }
        if (migratedAny) {
          const [recAgain, medAgain] = await Promise.all([getDocs(sharedCol('recipients')), getDocs(sharedCol('medications'))]);
          recipientList = recAgain.docs.map(d => ({ ...d.data(), id: d.id }));
          medList       = medAgain.docs.map(d => ({ ...d.data(), id: d.id }));
        }
      }
      setMedications(medList);
      setRecipients(recipientList);
      setAppointments(apptSnap.docs.map(d => ({ ...d.data(), id: d.id })));
      setLogistics(logSnap.docs.map(d => ({ ...d.data(), id: d.id })).filter(mine));
      setDoctors(docSnap.docs.map(d => ({ ...d.data(), id: d.id })));
      setResources(resSnap.docs.map(d => ({ ...d.data(), id: d.id })).filter(mine));
      setChanges(chgSnap.docs.map(d => ({ ...d.data(), id: d.id })));
      setClaims(claimSnap.docs.map(d => ({ ...d.data(), id: d.id })).filter(mine));
      setPriorAuths(paSnap.docs.map(d => ({ ...d.data(), id: d.id })).filter(mine));
      setLegalDocs(legalSnap.docs.map(d => ({ ...d.data(), id: d.id })).filter(mine));
      setRefills(refillSnap.docs.map(d => ({ ...d.data(), id: d.id })).filter(mine));
      setHandoffNotes(handoffSnap.docs.map(d => ({ ...d.data(), id: d.id })));
    } catch (e) {
      console.error('Failed to load data:', e);
      pendo.track('data_sync_failed', { operation: 'loadData', error_code: e?.code || 'unknown', section: active });
    }
    setDataLoading(false);
  }

  // ── Generic Firestore error handler ──────────────────────────────────────────
  function fsError(op, e) {
    console.error(`Firestore ${op} failed:`, e?.code, e?.message);
    pendo.track('data_sync_failed', { operation: op, error_code: e?.code || 'unknown', section: active });
    setSaveError(`Save failed (${e?.code || 'unknown error'}). Changes were not saved. Please try again.`);
    setTimeout(() => setSaveError(null), 5000);
  }

  // Personal accounts are limited to 3 care recipients; org/business accounts are unlimited
  const PERSONAL_RECIPIENT_LIMIT = 3;
  const canAddRecipient = (org ? orgRole !== 'viewer' : recipients.length < PERSONAL_RECIPIENT_LIMIT);

  // Sample records are removed once the user adds their first real one.
  function removeSamples(col, items) {
    items.forEach(item => {
      const ref = sharedDoc(col, item.id);
      deleteDoc(ref).catch(e => console.error(`Failed to remove sample ${col}:`, e));
    });
  }

  // ── Recipients ────────────────────────────────────────────────────────────────
  // A sample resident is only auto-removed while it is untouched: once anyone
  // has attached an appointment, care change or handoff note to it, it stays.
  function sampleInUse(id) {
    return appointments.some(a => a.recipientId === id)
      || changes.some(c => c.recipientId === id)
      || handoffNotes.some(n => noteCovers(n, id))
      || medications.some(m => m.recipientId === id);
  }

  // Resolves true only when Firestore confirmed the write, so bulk callers
  // (CSV import) can report failures honestly.
  async function addRecipient(data) {
    if (!org && recipients.length >= PERSONAL_RECIPIENT_LIMIT) {
      setSaveError(`Individual accounts can have up to ${PERSONAL_RECIPIENT_LIMIT} care recipients. Upgrade to a Business account in Account Settings to add more.`);
      return false;
    }
    // Optimistic update first so UI is instant. Samples stay visible until the
    // real record is actually saved, so a failed save never deletes them.
    const tempId = `temp_${crypto.randomUUID()}`;
    setRecipients(prev => [...prev, { ...data, id: tempId }]);
    try {
      const { id: _localId, medications: _meds, ...firestoreData } = data;
      const ref = await addDoc(sharedCol('recipients'), firestoreData);
      const removable = recipients.filter(r => r.isSample && !sampleInUse(r.id));
      setRecipients(prev => prev
        .map(r => r.id === tempId ? { ...r, id: ref.id } : r)
        .filter(r => !removable.some(s => s.id === r.id)));
      removeSamples('recipients', removable);
      logActivity('added', 'recipient', data.name);
      // Profile-depth counts only: never names, conditions or medication names (PHI)
      const { conditions = [], allergies = [], medications = [] } = data;
      pendo.track('care_recipient_added', {
        recipient_id: ref.id,
        section: active, // 'care' | 'home'
        is_first_recipient: recipients.length === 0,
        total_recipients: recipients.length + 1,
        relationship: data.relationship?.slice(0, 50) || null,
        age: data.age || null, // 0 = not provided
        conditions_count: conditions.length,
        guidance_conditions_count: conditions.filter(c => CAREGIVING_RECS[c]).length,
        allergies_count: allergies.length,
        medications_count: medications.length,
        custom_medications_count: medications.filter(m => !COMMON_MEDICATIONS.includes(typeof m === 'string' ? m : m?.name)).length,
        has_email: !!data.email,
        has_phone: !!data.phone,
        has_notes: !!data.notes,
      });
      return ref.id;
    } catch (e) {
      fsError('addRecipient', e);
      setRecipients(prev => prev.filter(r => r.id !== tempId));
      return false;
    }
  }
  async function updateRecipient(id, data) {
    const prev = recipients.find(r => r.id === id);
    // `medications` on a recipient is a derived view of the medications collection;
    // it is never written back to the recipient document.
    const { id: _localId, medications: _meds, ...fields } = data;
    // Editing a sample makes it a real record, so it must stop being a sample
    // (otherwise adding the next resident would delete it).
    const payload = prev?.isSample ? { ...fields, isSample: deleteField() } : fields;
    setRecipients(ps => ps.map(r => {
      if (r.id !== id) return r;
      const next = { ...r, ...fields };
      if (r.isSample) delete next.isSample;
      return next;
    }));
    try {
      await updateDoc(sharedDoc('recipients', id), payload);
      const assignedChanged = fields.assignedTo
        && JSON.stringify(fields.assignedTo) !== JSON.stringify(prev?.assignedTo || []);
      if (assignedChanged) {
        const names = (fields.assignedTo || []).map(uid => orgMembers.find(m => m.uid === uid)?.name || uid).join(', ');
        logActivity('assigned', 'recipient', prev?.name || '', null, names ? `Assigned to: ${names}` : 'Cleared assignments');
      } else {
        logActivity('updated', 'recipient', prev?.name || fields.name || '');
      }
      return true;
    } catch (e) {
      fsError('updateRecipient', e);
      if (prev) setRecipients(ps => ps.map(r => r.id === id ? prev : r));
      return false;
    }
  }
  // The server removes them and everything recorded about them, including files
  async function deleteRecipient(id) {
    const at = recipients.findIndex(r => r.id === id);
    const r = recipients[at];
    setSaveError(null);
    setRecipients(prev => prev.filter(r => r.id !== id));
    try {
      await httpsCallable(getFunctions(), 'deleteRecipient', { timeout: 300000 })({ recipientId: id, orgId: org?.id || null });
    } catch (e) {
      console.error('deleteRecipient failed:', e?.code, e?.message);
      if (r) setRecipients(prev => [...prev.slice(0, at), r, ...prev.slice(at)]);
      setSaveError(`${r?.nickname || r?.name || 'This person'} couldn't be fully removed. Please try again.`);
      setTimeout(() => setSaveError(null), 8000);
      return;
    }
    const others = list => list.filter(x => x.recipientId !== id);
    [setAppointments, setMedications, setResources, setChanges, setClaims, setPriorAuths, setLegalDocs, setRefills].forEach(set => set(others));
    if (!org) { setLogistics(others); setHandoffNotes(others); } // a business keeps its work records
    setDoctors(prev => prev.flatMap(d => {
      if (isSharedWithAll(d) || !memberAppliesTo(d, id)) return [d];
      const left = withoutRecipient(d, id, []);
      return left ? [{ ...d, ...left }] : [];
    }));
    logActivity('deleted', 'recipient', r?.name || '');
  }

  // ── Medications ───────────────────────────────────────────────────────────────
  const canWriteCare = !org || orgRole !== 'viewer';

  async function addMedication(data) {
    if (!canWriteCare) return false;
    const tempId = `temp_${crypto.randomUUID()}`;
    const { id: _i, legacy: _l, ...fields } = data;
    const entry = { active: true, times: [], ...fields, createdAt: new Date().toISOString() };
    setMedications(prev => [...prev, { ...entry, id: tempId }]);
    try {
      const ref = await addDoc(sharedCol('medications'), entry);
      setMedications(prev => prev.map(m => m.id === tempId ? { ...m, id: ref.id } : m));
      logActivity('added', 'medication', entry.name);
      return true;
    } catch (e) {
      fsError('addMedication', e);
      setMedications(prev => prev.filter(m => m.id !== tempId));
      return false;
    }
  }
  async function updateMedication(id, changes) {
    if (!canWriteCare) return false;
    const prev = medications.find(m => m.id === id);
    const { id: _i, legacy: _l, ...fields } = changes;
    setMedications(ms => ms.map(m => m.id === id ? { ...m, ...fields } : m));
    try {
      await updateDoc(sharedDoc('medications', id), fields);
      logActivity('updated', 'medication', fields.name || prev?.name || '');
      return true;
    } catch (e) {
      fsError('updateMedication', e);
      if (prev) setMedications(ms => ms.map(m => m.id === id ? prev : m));
      return false;
    }
  }
  async function deleteMedication(id) {
    if (!canWriteCare) return false;
    const prev = medications.find(m => m.id === id);
    setMedications(ms => ms.filter(m => m.id !== id));
    try {
      await deleteDoc(sharedDoc('medications', id));
      logActivity('deleted', 'medication', prev?.name || '');
      return true;
    } catch (e) {
      fsError('deleteMedication', e);
      if (prev) setMedications(ms => [...ms, prev]);
      return false;
    }
  }

  // Collection docs, plus any still-unmigrated legacy entries (e.g. a viewer opening
  // an org nobody with write access has opened yet). Legacy ones are read-only.
  const allMedications = useMemo(() => {
    const have = new Set(medications.map(m => m.id));
    const legacy = recipients.flatMap(legacyMedsOf).filter(m => !have.has(m.id)).map(m => ({ ...m, legacy: true }));
    return [...medications, ...legacy];
  }, [medications, recipients]);

  // Everything outside the Care page still reads `recipient.medications`; give it
  // the active medications from the collection in the shape it expects.
  const recipientsView = useMemo(() => recipients.map(r => ({
    ...r,
    medications: allMedications.filter(m => m.recipientId === r.id && m.active !== false).map(toLegacyShape),
  })), [recipients, allMedications]);

  // ── Doctors ───────────────────────────────────────────────────────────────────
  async function addDoctor(data) {
    const tempId = `temp_${Date.now()}`;
    setDoctors(prev => [...prev, { ...data, id: tempId }]);
    try {
      const { id: _localId, ...firestoreData } = data;
      const ref = await addDoc(sharedCol('doctors'), firestoreData);
      setDoctors(prev => prev.map(d => d.id === tempId ? { ...d, id: ref.id } : d));
      logActivity('added', 'doctor', data.name);
      // Booleans only: no provider names, phone numbers or specialties
      pendo.track('care_team_member_added', {
        doctor_id: ref.id,
        section: active, // 'care' (profile Care team) | 'todo' (Doctors tab)
        is_linked_to_recipient: !!data.recipientId,
        has_specialty: !!data.specialty,
        has_phone: !!data.phone,
        has_address: !!data.address,
        has_notes: !!data.notes,
        care_team_size: doctors.length + 1,
      });
      return true;
    } catch (e) {
      fsError('addDoctor', e);
      setDoctors(prev => prev.filter(d => d.id !== tempId));
      return false;
    }
  }
  async function deleteDoctor(id) {
    const d = doctors.find(d => d.id === id);
    setDoctors(prev => prev.filter(d => d.id !== id));
    try {
      await deleteDoc(sharedDoc('doctors', id));
      logActivity('deleted', 'doctor', d?.name || '');
      pendo.track('care_team_member_removed', {
        doctor_id: id,
        section: active, // 'care' (one-click trash) | 'todo' (confirmed delete)
        was_linked_to_recipient: !!d?.recipientId,
        care_team_size_after: doctors.filter(d => d.id !== id).length,
      });
    } catch (e) { fsError('deleteDoctor', e); }
  }
  async function updateDoctor(id, changes) {
    const d = doctors.find(d => d.id === id);
    setDoctors(prev => prev.map(d => d.id === id ? { ...d, ...changes } : d));
    try {
      await updateDoc(sharedDoc('doctors', id), changes);
      logActivity('updated', 'doctor', d?.name || changes.name || '');
      // Field names only, never values
      const fieldsChanged = Object.keys(changes)
        .filter(k => JSON.stringify(changes[k] || null) !== JSON.stringify(d?.[k] || null));
      pendo.track('care_team_member_updated', {
        doctor_id: id,
        fields_changed: fieldsChanged,
        recipient_changed: fieldsChanged.some(k => ['recipientId', 'recipientIds', 'sharedWithAll'].includes(k)),
      });
    } catch (e) { fsError('updateDoctor', e); }
  }

  // Physicians from an uploaded resident list: [{ name, recipientId }]. Returns the
  // names that couldn't be saved.
  async function linkPhysicians(links) {
    const failed = [];
    for (const p of physicianPlan(doctors, links)) {
      try {
        if (p.id) {
          await updateDoc(sharedDoc('doctors', p.id), p.changes);
          setDoctors(prev => prev.map(d => d.id === p.id ? { ...d, ...p.changes } : d));
        } else {
          const ref = await addDoc(sharedCol('doctors'), p.data);
          setDoctors(prev => [...prev, { ...p.data, id: ref.id }]);
        }
        logActivity(p.id ? 'updated' : 'added', 'doctor', p.name);
      } catch (e) {
        console.error('linkPhysicians:', e?.code);
        failed.push(p.name);
      }
    }
    return failed;
  }

  // From the add form: the person, then the parts that need their id first.
  // Returns the new id, or false when the person wasn't saved.
  async function createRecipient(data, { physician, photo }) {
    const id = await addRecipient(data);
    if (!id) return false;
    const [physicianFailed, photoFailed] = await Promise.all([
      linkPhysicians([{ name: physician, recipientId: id }]).then(failed => failed.length > 0),
      photo ? saveNewPhoto(id, photo) : false,
    ]);
    const missing = [physicianFailed && 'physician', photoFailed && 'photo'].filter(Boolean).join(' and ');
    if (missing) {
      setSaveError(`${data.name} was added, but their ${missing} couldn't be saved. You can add it from their profile.`);
      setTimeout(() => setSaveError(null), 10000);
    }
    return id;
  }
  async function saveNewPhoto(id, file) {
    try {
      const photo = await uploadRecipientPhoto(user.uid, org?.id, id, file);
      await updateDoc(sharedDoc('recipients', id), { photo });
      setRecipients(prev => prev.map(r => r.id === id ? { ...r, photo } : r));
      return false;
    } catch (e) {
      console.error('saveNewPhoto:', e?.code);
      return true;
    }
  }

  // ── Appointments ──────────────────────────────────────────────────────────────
  async function addAppointment(data) {
    const tempId = `temp_${Date.now()}`;
    setAppointments(prev => [...prev, { ...data, id: tempId }]);
    try {
      const { id: _localId, ...firestoreData } = data;
      const ref = await addDoc(sharedCol('appointments'), firestoreData);
      setAppointments(prev => prev.map(a => a.id === tempId ? { ...a, id: ref.id } : a));
      const rName = recipients.find(r => r.id === data.recipientId)?.name || '';
      logActivity('added', 'appointment', data.title || data.type || 'Appointment', rName);
      // No title, location text or notes
      pendo.track('appointment_created', {
        appointment_id: ref.id,
        section: active, // 'calendar' | 'care'
        appointment_type: data.type || null,
        is_for_self: !data.recipientId,
        location_mode: data.location?.startsWith('http') ? 'video' : data.location ? 'in_person' : 'none',
        has_time: !!data.time,
        has_doctor: !!data.doctor,
        has_notes: !!data.notes,
        reminders_enabled: data.reminders ?? null, // only set by the Calendar modal
        days_until_appointment: Math.round((new Date(data.date + 'T00:00:00') - new Date().setHours(0, 0, 0, 0)) / 86400000),
        total_appointments: appointments.length + 1,
      });
      return true;
    } catch (e) {
      fsError('addAppointment', e);
      setAppointments(prev => prev.filter(a => a.id !== tempId));
      return false;
    }
  }
  async function updateAppointment(id, updates) {
    const appt = appointments.find(a => a.id === id);
    setAppointments(prev => prev.map(a => a.id === id ? { ...a, ...updates } : a));
    try {
      const { id: _id, ...data } = updates;
      await updateDoc(sharedDoc('appointments', id), data);
      const rName = recipients.find(r => r.id === (appt?.recipientId))?.name || '';
      logActivity('updated', 'appointment', appt?.title || appt?.type || 'Appointment', rName);
    } catch (e) { fsError('updateAppointment', e); }
  }
  async function deleteAppointment(id) {
    const appt = appointments.find(a => a.id === id);
    setAppointments(prev => prev.filter(a => a.id !== id));
    try {
      await deleteDoc(sharedDoc('appointments', id));
      const rName = recipients.find(r => r.id === appt?.recipientId)?.name || '';
      logActivity('deleted', 'appointment', appt?.title || appt?.type || 'Appointment', rName);
      pendo.track('appointment_deleted', {
        appointment_id: id,
        section: active, // 'home' | 'calendar' | 'care'
        appointment_type: appt?.type || null,
        was_upcoming: appt ? apptMs(appt) >= Date.now() : null,
        is_for_self: appt ? !appt.recipientId : null,
      });
    } catch (e) { fsError('deleteAppointment', e); }
  }

  // ── Care changes ─────────────────────────────────────────────────────────────
  async function addChange(data) {
    const tempId = `temp_${crypto.randomUUID()}`;
    setChanges(prev => [{ ...data, id: tempId }, ...prev]);
    try {
      const ref = await addDoc(sharedCol('careChanges'), data);
      setChanges(prev => prev.map(c => c.id === tempId ? { ...c, id: ref.id } : c));
      const rName = recipients.find(r => r.id === data.recipientId)?.name || '';
      logActivity('added', 'careChange', data.title || data.type || 'Care change', rName);
      return true;
    } catch (e) {
      fsError('addChange', e);
      setChanges(prev => prev.filter(c => c.id !== tempId));
      return false;
    }
  }
  async function deleteChange(id) {
    const c = changes.find(c => c.id === id);
    setChanges(prev => prev.filter(c => c.id !== id));
    try {
      await deleteDoc(sharedDoc('careChanges', id));
      const rName = recipients.find(r => r.id === c?.recipientId)?.name || '';
      logActivity('deleted', 'careChange', c?.title || c?.type || 'Care change', rName);
    } catch (e) { fsError('deleteChange', e); }
  }

  // ── Refills ───────────────────────────────────────────────────────────────────
  async function addRefill(data) {
    const tempId = `temp_${Date.now()}`;
    setRefills(prev => [{ ...data, ...author(), id: tempId }, ...prev]);
    try {
      const ref = await addDoc(sharedCol('refills'), { ...data, ...author() });
      setRefills(prev => prev.map(r => r.id === tempId ? { ...r, id: ref.id } : r));
    } catch (e) {
      fsError('addRefill', e);
      setRefills(prev => prev.filter(r => r.id !== tempId));
    }
  }
  async function updateRefill(id, data) {
    setRefills(prev => prev.map(r => r.id === id ? { ...r, ...data } : r));
    try {
      await updateDoc(sharedDoc('refills', id), data);
    } catch (e) { fsError('updateRefill', e); }
  }
  async function deleteRefill(id) {
    setRefills(prev => prev.filter(r => r.id !== id));
    try {
      await deleteDoc(sharedDoc('refills', id));
    } catch (e) { fsError('deleteRefill', e); }
  }

  // ── Legal docs ────────────────────────────────────────────────────────────────
  async function addLegalDoc(data) {
    const tempId = `temp_${Date.now()}`;
    setLegalDocs(prev => [{ ...data, ...author(), id: tempId }, ...prev]);
    try {
      const ref = await addDoc(sharedCol('legalDocs'), { ...data, ...author() });
      setLegalDocs(prev => prev.map(d => d.id === tempId ? { ...d, id: ref.id } : d));
    } catch (e) {
      fsError('addLegalDoc', e);
      setLegalDocs(prev => prev.filter(d => d.id !== tempId));
    }
  }
  async function updateLegalDoc(id, data) {
    setLegalDocs(prev => prev.map(d => d.id === id ? { ...d, ...data } : d));
    try {
      await updateDoc(sharedDoc('legalDocs', id), data);
    } catch (e) { fsError('updateLegalDoc', e); }
  }
  async function deleteLegalDoc(id) {
    setLegalDocs(prev => prev.filter(d => d.id !== id));
    try {
      await deleteDoc(sharedDoc('legalDocs', id));
    } catch (e) { fsError('deleteLegalDoc', e); }
  }

  // ── Prior auths ───────────────────────────────────────────────────────────────
  async function addPriorAuth(data) {
    const tempId = `temp_${Date.now()}`;
    setPriorAuths(prev => [{ ...data, ...author(), id: tempId }, ...prev]);
    try {
      const ref = await addDoc(sharedCol('priorAuths'), { ...data, ...author() });
      setPriorAuths(prev => prev.map(p => p.id === tempId ? { ...p, id: ref.id } : p));
    } catch (e) {
      fsError('addPriorAuth', e);
      setPriorAuths(prev => prev.filter(p => p.id !== tempId));
    }
  }
  async function updatePriorAuth(id, data) {
    setPriorAuths(prev => prev.map(p => p.id === id ? { ...p, ...data } : p));
    try {
      await updateDoc(sharedDoc('priorAuths', id), data);
    } catch (e) { fsError('updatePriorAuth', e); }
  }
  async function deletePriorAuth(id) {
    setPriorAuths(prev => prev.filter(p => p.id !== id));
    try {
      await deleteDoc(sharedDoc('priorAuths', id));
    } catch (e) { fsError('deletePriorAuth', e); }
  }

  // ── Claims ────────────────────────────────────────────────────────────────────
  async function addClaim(data) {
    const tempId = `temp_${Date.now()}`;
    setClaims(prev => [{ ...data, ...author(), id: tempId }, ...prev]);
    try {
      const ref = await addDoc(sharedCol('claims'), { ...data, ...author() });
      setClaims(prev => prev.map(c => c.id === tempId ? { ...c, id: ref.id } : c));
    } catch (e) {
      fsError('addClaim', e);
      setClaims(prev => prev.filter(c => c.id !== tempId));
    }
  }
  async function updateClaim(id, data) {
    setClaims(prev => prev.map(c => c.id === id ? { ...c, ...data } : c));
    try {
      await updateDoc(sharedDoc('claims', id), data);
    } catch (e) { fsError('updateClaim', e); }
  }
  async function deleteClaim(id) {
    setClaims(prev => prev.filter(c => c.id !== id));
    try {
      await deleteDoc(sharedDoc('claims', id));
    } catch (e) { fsError('deleteClaim', e); }
  }

  // ── Handoff notes ─────────────────────────────────────────────────────────────
  // Resolves true once saved, so the form can keep what was typed if it fails.
  async function addHandoffNote(data) {
    const tempId = `temp_${Date.now()}`;
    setHandoffNotes(prev => [{ ...data, id: tempId }, ...prev]);
    try {
      const ref = await addDoc(sharedCol('handoffNotes'), data);
      setHandoffNotes(prev => prev.map(n => n.id === tempId ? { ...n, id: ref.id } : n));
      logActivity('added', 'handoffNote', data.title || 'Handoff note');
      return true;
    } catch (e) {
      fsError('addHandoffNote', e);
      setHandoffNotes(prev => prev.filter(n => n.id !== tempId));
      return false;
    }
  }
  async function deleteHandoffNote(id) {
    const n = handoffNotes.find(n => n.id === id);
    setHandoffNotes(prev => prev.filter(n => n.id !== id));
    try {
      await deleteDoc(sharedDoc('handoffNotes', id));
      logActivity('deleted', 'handoffNote', n?.title || 'Handoff note');
    } catch (e) { fsError('deleteHandoffNote', e); }
  }
  async function acknowledgeHandoffNote(id, fields) {
    setHandoffNotes(prev => prev.map(n => n.id === id ? { ...n, ...fields } : n));
    try {
      await setDoc(sharedDoc('handoffNotes', id), fields, { merge: true });
      logActivity('acknowledged', 'handoffNote', handoffNotes.find(n => n.id === id)?.title || 'Handoff note');
    } catch (e) { fsError('acknowledgeHandoffNote', e); }
  }

  // ── Logistics ─────────────────────────────────────────────────────────────────
  async function addLogistic(data) {
    const tempId = `temp_${Date.now()}`;
    const samples = myTodos.filter(l => l.isSample);
    removeSamples('logistics', samples);
    setLogistics(prev => {
      const real       = prev.filter(l => !samples.includes(l));
      const incomplete = real.filter(l => !l.completed);
      const complete   = real.filter(l => l.completed);
      return [...incomplete, { ...data, ...author(), id: tempId }, ...complete];
    });
    try {
      const { id: _localId, ...firestoreData } = data;
      const ref = await addDoc(sharedCol('logistics'), { ...firestoreData, ...author() });
      setLogistics(prev => prev.map(l => l.id === tempId ? { ...l, id: ref.id } : l));
      return true;
    } catch (e) {
      fsError('addLogistic', e);
      setLogistics(prev => prev.filter(l => l.id !== tempId));
      return false;
    }
  }
  async function updateLogistic(id, changes) {
    setLogistics(prev => prev.map(l => l.id === id ? { ...l, ...changes } : l));
    try {
      await updateDoc(sharedDoc('logistics', id), changes);
    } catch (e) { fsError('updateLogistic', e); }
  }

  // ── Resources ──────────────────────────────────────────────────────────────────
  async function addResource(data) {
    const tempId = `temp_${Date.now()}`;
    setResources(prev => [...prev, { ...data, ...author(), id: tempId }]);
    try {
      const ref = await addDoc(sharedCol('resources'), { ...data, ...author() });
      setResources(prev => prev.map(r => r.id === tempId ? { ...r, id: ref.id } : r));
    } catch (e) {
      fsError('addResource', e);
      setResources(prev => prev.filter(r => r.id !== tempId));
    }
  }
  async function updateResource(id, data) {
    setResources(prev => prev.map(r => r.id === id ? { ...r, ...data } : r));
    try {
      await updateDoc(sharedDoc('resources', id), data);
    } catch (e) { fsError('updateResource', e); }
  }
  async function deleteResource(id) {
    setResources(prev => prev.filter(r => r.id !== id));
    try {
      await deleteDoc(sharedDoc('resources', id));
    } catch (e) { fsError('deleteResource', e); }
  }

  // Owners load the whole team's to-dos; only their own count on Home and in chat
  const myTodos = org ? logistics.filter(l => l.createdBy === user.uid) : logistics;

  if (dataLoading) {
    return (
      <DashboardLayout active={active}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh' }}>
          <div style={{ width: 36, height: 36, border: '3px solid #ebe2d8', borderTopColor: '#c85c55', borderRadius: '50%', animation: 'spin 0.7s linear infinite' }} />
          <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
        </div>
      </DashboardLayout>
    );
  }

  function renderContent() {
    switch (active) {
      case 'home':
        return <Home recipients={recipientsView} appointments={appointments} logistics={myTodos} onNavigate={(section, recipientId) => navigate('/' + section + (recipientId ? `?r=${recipientId}` : ''))} onAddRecipient={addRecipient} onCreateRecipient={createRecipient} onAddAppointment={addAppointment} onUpdateAppointment={updateAppointment} onDeleteAppointment={deleteAppointment} onUpdateRecipient={updateRecipient} onAddChange={addChange} onAddDoctor={addDoctor} onLinkPhysicians={linkPhysicians} doctors={doctors} changes={changes} orgMembers={orgMembers} orgRole={orgRole} />;
      case 'care':
        return (
          <Care
            key={org ? 'org' : `personal-${location.key}`} // choosing Care in the menu goes back to the main page
            renderPersonal={org ? null : view => (
              <FamilyCare
                {...view}
                recipients={recipientsView}
                appointments={appointments}
                logistics={logistics}
                doctors={doctors}
                onNavigate={s => navigate('/' + s)}
                onUpdateRecipient={updateRecipient}
                onAddAppointment={addAppointment}
                onAddDoctor={addDoctor}
                onAddChange={addChange}
                helpCard={<HelpCard uid={user.uid} userName={profile?.name || user.displayName || ''} recipients={recipientsView} appointments={appointments} />}
              />
            )}
            recipients={recipientsView}
            initialRecipientId={initialRecipientId}
            canAddRecipient={canAddRecipient}
            orgMembers={orgMembers}
            orgRole={orgRole}
            onAddRecipient={addRecipient}
            onCreateRecipient={createRecipient}
            onUpdateRecipient={updateRecipient}
            onDeleteRecipient={deleteRecipient}
            doctors={doctors}
            onAddDoctor={addDoctor}
            onLinkPhysicians={linkPhysicians}
            onUpdateDoctor={updateDoctor}
            onDeleteDoctor={deleteDoctor}
            appointments={appointments}
            onAddAppointment={addAppointment}
            onDeleteAppointment={deleteAppointment}
            onUpdateAppointment={updateAppointment}
            changes={changes}
            onAddChange={addChange}
            onDeleteChange={deleteChange}
            resources={resources}
            onAddResource={addResource}
            onUpdateResource={updateResource}
            onDeleteResource={deleteResource}
            claims={claims}
            onAddClaim={addClaim}
            onUpdateClaim={updateClaim}
            onDeleteClaim={deleteClaim}
            priorAuths={priorAuths}
            onAddPriorAuth={addPriorAuth}
            onUpdatePriorAuth={updatePriorAuth}
            onDeletePriorAuth={deletePriorAuth}
            refills={refills}
            onAddRefill={addRefill}
            onUpdateRefill={updateRefill}
            onDeleteRefill={deleteRefill}
            onViewRecipient={logRead}
            medications={allMedications}
            onAddMedication={addMedication}
            onUpdateMedication={updateMedication}
            onDeleteMedication={deleteMedication}
          />
        );
      case 'calendar':
        return <CalendarView appointments={appointments} recipients={recipientsView} onAddAppointment={addAppointment} onUpdateAppointment={updateAppointment} onDeleteAppointment={deleteAppointment} changes={changes} doctors={doctors} orgRole={orgRole} />;
      case 'todo':
        return (
          <MyList
            logistics={myTodos}
            teamLogistics={isOrgOwner ? logistics.filter(l => l.createdBy !== user.uid) : null}
            ownerCanSee={!!org && !isOrgOwner}
            setLogistics={setLogistics}
            onUpdateLogistic={updateLogistic}
            onAddLogistic={addLogistic}
            recipients={recipientsView}
          />
        );
      case 'insurance':
        return <Insurance recipients={recipientsView} />;
      case 'myshift':
        return <MyShift recipients={recipientsView} onAddChange={addChange} />;
      case 'handoff':
        return <HandoffNotes handoffNotes={handoffNotes} recipients={recipientsView} appointments={appointments} onAdd={addHandoffNote} onDelete={deleteHandoffNote} onAcknowledge={acknowledgeHandoffNote} onAddChange={addChange} orgRole={orgRole} />;
      case 'resources':
        return <Resources resources={resources} onAdd={addResource} onUpdate={updateResource} onDelete={deleteResource} recipients={recipientsView} legalDocs={legalDocs} onAddLegalDoc={addLegalDoc} onUpdateLegalDoc={updateLegalDoc} onDeleteLegalDoc={deleteLegalDoc} />;
      case 'chat': {
        const convId = searchParams.get('c') || null;
        return (
          <Chat
            key={convId || 'default'}
            conversationId={convId}
            onNewChat={() => navigate('/chat?c=new_' + Date.now().toString(36))}
            services={{
              recipients,
              appointments,
              addAppointment,
              updateAppointment,
              addLogistic,
              updateLogistic,
              addChange,
              addDoctor,
            }}
          />
        );
      }
      case 'staffchats':
        return <StaffChats />;
      case 'overview':
        return (
          <Overview
            recipients={recipientsView}
            appointments={appointments}
            handoffNotes={handoffNotes}
            changes={changes}
            orgMembers={orgMembers}
          />
        );
      case 'reports':
        return (
          <Reports
            changes={changes}
            handoffNotes={handoffNotes}
            recipients={recipientsView}
            orgMembers={orgMembers}
          />
        );
      case 'settings':
        return <SettingsPage />;
      default:
        return null;
    }
  }

  return (
    <DashboardLayout active={active} fullWidth={active === 'chat'}>
      {renderContent()}
      {saveError && (
        <div style={{
          position: 'fixed', bottom: 24, left: '50%', transform: 'translateX(-50%)',
          background: '#c0392b', color: '#fff', padding: '12px 24px', borderRadius: 12,
          fontSize: 14, fontWeight: 600, zIndex: 9999, boxShadow: '0 4px 16px rgba(0,0,0,0.2)',
          maxWidth: 420, textAlign: 'center',
        }}>
          {saveError}
        </div>
      )}
    </DashboardLayout>
  );
}
