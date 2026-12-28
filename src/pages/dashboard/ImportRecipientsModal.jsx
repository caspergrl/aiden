import { useState, useRef, useCallback } from 'react';
import Papa from 'papaparse';
import { X, Upload, ChevronRight, ChevronLeft, Check, AlertCircle, Users, RefreshCw } from 'lucide-react';
import { C, serif } from '../../theme';
import { parseSex, sexLabel } from '../../personBasics';
import { careLevelLabels, parseCareLevels } from '../../careLevels';
import { physicianName, hasPhysician } from '../../physicians';

// ── Our target fields ─────────────────────────────────────────────────────────
const FIELDS = [
  { key: 'name',          label: 'Full name',              required: true },
  { key: 'nickname',      label: 'Preferred name / nickname' },
  { key: 'dob',           label: 'Date of birth' },
  { key: 'sex',           label: 'Sex' },
  { key: 'room',          label: 'Room / unit number' },
  { key: 'careLevels',    label: 'Care level (Independent, Assisted, Memory, Skilled Nursing)' },
  { key: 'conditions',    label: 'Conditions (comma-separated)' },
  { key: 'allergies',     label: 'Allergies (comma-separated)' },
  { key: 'physician',     label: 'Primary physician (added to the care team)' },
  { key: 'notes',         label: 'Care notes' },
  { key: 'ecName',        label: 'Emergency contact name' },
  { key: 'ecPhone',       label: 'Emergency contact phone' },
  { key: 'ecRelationship',label: 'Emergency contact relationship' },
];

// Auto-detect common column names → our field keys
const ALIASES = {
  name:           ['name','full name','resident name','patient name','client name','tenant name','resident','patient'],
  nickname:       ['nickname','preferred name','preferred','goes by','known as'],
  dob:            ['dob','date of birth','birth date','birthday','born'],
  sex:            ['sex','gender','sex/gender','gender/sex','birth sex','sex at birth','m/f'],
  room:           ['room','room number','unit','room/unit','room no','bed','room #'],
  careLevels:     ['care level','care levels','level of care','levels of care','care type','type of care','level','service level','care setting','living type'],
  conditions:     ['conditions','diagnosis','diagnoses','medical conditions','health conditions','dx'],
  allergies:      ['allergies','allergy','allergies/intolerances'],
  physician:      ['primary physician','primary care physician','primary care provider','primary care doctor','primary doctor','pcp','pcp name','physician','physician name','attending physician','attending','doctor','doctor name'],
  notes:          ['notes','care notes','comments','memo','special notes','additional notes'],
  ecName:         ['emergency contact','ec name','emergency contact name','contact name','emergency name'],
  ecPhone:        ['emergency phone','ec phone','emergency contact phone','contact phone','emergency number'],
  ecRelationship: ['relationship','ec relationship','emergency contact relationship','contact relationship'],
};

// A blank spreadsheet with our column names, so every column is recognised
const TEMPLATE_CSV = 'Full name,Nickname,Date of birth,Sex,Room number,Care level,Conditions,Allergies,Primary physician,Care notes,Emergency contact name,Emergency contact phone,Emergency contact relationship\r\n';

function autoDetect(headers) {
  const mapping = {};
  headers.forEach(h => {
    const norm = h.trim().toLowerCase();
    for (const [key, aliases] of Object.entries(ALIASES)) {
      if (aliases.includes(norm) && !mapping[key]) {
        mapping[key] = h;
      }
    }
  });
  return mapping;
}

function normalizeName(name) {
  return (name || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

// Returns { value: 'YYYY-MM-DD' } | { value: null } (blank) | { invalid: true }.
// Slash dates are read as US month/day/year unless the first number can only be a day.
// Two-digit years are rejected: for residents "38" could mean 1938 or 2038.
function parseDob(raw) {
  const s = (raw || '').trim();
  if (!s) return { value: null };
  let y, m, d, mt;
  if ((mt = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) {
    y = +mt[1]; m = +mt[2]; d = +mt[3];
  } else if ((mt = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/))) {
    const a = +mt[1], b = +mt[2]; y = +mt[3];
    if (a > 12 && b <= 12) { d = a; m = b; } else { m = a; d = b; }
  } else if (/\d{4}/.test(s) && !isNaN(Date.parse(s))) {
    const t = new Date(s); y = t.getFullYear(); m = t.getMonth() + 1; d = t.getDate();
  } else {
    return { invalid: true };
  }
  const dt = new Date(y, m - 1, d);
  const real = dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
  if (!real || y < 1900 || dt > new Date()) return { invalid: true };
  return { value: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` };
}

const splitList = raw => raw.split(/,|;/).map(s => s.trim()).filter(Boolean);

// Only fields that were mapped AND had a value are present on the result, so an
// unmapped or blank column can never overwrite what is already on file.
function parseRow(row, mapping) {
  const get = key => {
    const col = mapping[key];
    return col ? (row[col] || '').trim() : '';
  };

  const name = get('name');
  if (!name) return null;

  const r = { name, warnings: [] };
  if (get('nickname')) r.nickname = get('nickname');
  if (get('room'))     r.room     = get('room');
  if (get('notes'))    r.notes    = get('notes');
  if (get('careLevels')) {
    const { levels, unknown } = parseCareLevels(get('careLevels'));
    if (levels.length) r.careLevels = levels;
    if (unknown.length) r.warnings.push(`Care level "${unknown.join(', ')}" not recognised — imported without it`);
  }
  if (get('conditions')) r.conditions = splitList(get('conditions'));
  if (get('allergies'))  r.allergies  = splitList(get('allergies'));

  if (physicianName(get('physician'))) r.physician = physicianName(get('physician'));

  const dob = parseDob(get('dob'));
  if (dob.value) r.birthdate = dob.value;
  if (dob.invalid) r.warnings.push(`Date of birth "${get('dob')}" not recognised — imported without it`);

  const sex = parseSex(get('sex'));
  if (sex) r.sex = sex;
  else if (get('sex')) r.warnings.push(`Sex "${get('sex')}" not recognised — imported without it`);

  if (get('ecName')) {
    r.emergencyContacts = [{
      name:         get('ecName'),
      phone:        get('ecPhone')        || '',
      relationship: get('ecRelationship') || '',
    }];
  }
  return r;
}

// Residents the app has never seen need every field the UI reads to exist.
function toNewRecord(r) {
  const { warnings: _w, physician: _p, ...fields } = r; // physicians are saved to the care team
  return {
    relationship: 'Resident',
    nickname: r.name.split(' ')[0],
    photo: null, email: '', phone: '',
    conditions: [], allergies: [], insurancePlans: [],
    importantNumbers: [],
    ...fields,
  };
}

const sameText = (a, b) => (a || '').trim().toLowerCase() === (b || '').trim().toLowerCase();

function unionList(existing = [], incoming = []) {
  const out = [...existing];
  incoming.forEach(v => { if (!out.some(e => sameText(e, v))) out.push(v); });
  return out;
}

// What an update would change. Never removes anything and never overwrites an
// existing date of birth; lists are merged, notes are appended.
function buildUpdate(r, existing, doctors) {
  const u = {};
  if (r.physician && !hasPhysician(doctors, r.physician, existing.id)) u.physician = r.physician;
  if (r.nickname && !sameText(r.nickname, existing.nickname)) u.nickname = r.nickname;
  if (r.birthdate && !existing.birthdate) u.birthdate = r.birthdate;
  if (r.sex && !existing.sex) u.sex = r.sex;
  if (r.room && r.room !== existing.room) u.room = r.room;

  if (r.careLevels?.some(l => !(existing.careLevels || []).includes(l))) {
    u.careLevels = unionList(existing.careLevels, r.careLevels);
  }
  if (r.conditions) {
    const merged = unionList(existing.conditions, r.conditions);
    if (merged.length !== (existing.conditions || []).length) u.conditions = merged;
  }
  if (r.allergies) {
    const merged = unionList(existing.allergies, r.allergies);
    if (merged.length !== (existing.allergies || []).length) u.allergies = merged;
  }
  if (r.notes && !(existing.notes || '').toLowerCase().includes(r.notes.toLowerCase())) {
    u.notes = existing.notes ? `${existing.notes}\n\n${r.notes}` : r.notes;
  }
  if (r.emergencyContacts) {
    const have = existing.emergencyContacts || [];
    const fresh = r.emergencyContacts.filter(c => !have.some(h => sameText(h.name, c.name) && (h.phone || '') === (c.phone || '')));
    if (fresh.length) u.emergencyContacts = [...have, ...fresh];
  }
  return u;
}

const UPDATE_LABELS = {
  nickname: 'preferred name', birthdate: 'date of birth', sex: 'sex', room: 'room', careLevels: 'care level', conditions: 'conditions',
  allergies: 'allergies', physician: 'primary physician', notes: 'notes', emergencyContacts: 'emergency contact',
};

// One shared plan used by the preview and the import, so they can never disagree.
//   new      - nobody on file with this name (or only people with a different DOB)
//   match    - same name AND same date of birth
//   possible - same name, but a date of birth is missing on one side, so we can't be sure
//   infile   - repeated earlier in this same file
function buildPlan(rows, mapping, existingRecipients, doctors = []) {
  const byName = new Map();
  existingRecipients.forEach(e => {
    const k = normalizeName(e.name);
    byName.set(k, [...(byName.get(k) || []), e]);
  });
  const seen = new Set();
  const items = [];
  let noName = 0;
  rows.forEach(row => {
    const r = parseRow(row, mapping);
    if (!r) { noName++; return; }
    const key = `${normalizeName(r.name)}|${r.birthdate || ''}`;
    let status = 'new', existing = null;
    if (seen.has(key)) {
      status = 'infile';
    } else {
      seen.add(key);
      const cands = byName.get(normalizeName(r.name)) || [];
      const exact = r.birthdate && cands.find(c => c.birthdate === r.birthdate);
      const unsure = cands.find(c => !c.birthdate || !r.birthdate);
      if (exact)       { status = 'match';    existing = exact; }
      else if (unsure) { status = 'possible'; existing = unsure; }
    }
    // Every profile needs these, so say who will have to be finished by hand
    const missing = status === 'new' ? [!r.birthdate && 'date of birth', !r.sex && 'sex'].filter(Boolean) : [];
    const changes = existing ? buildUpdate(r, existing, doctors) : null;
    items.push({ id: items.length, r, status, existing, changes, missing });
  });
  return { items, noName };
}

// ── Shared styles ─────────────────────────────────────────────────────────────
const overlay = {
  position: 'fixed', inset: 0, background: 'rgba(40,30,20,0.45)',
  backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center',
  justifyContent: 'center', zIndex: 1000, padding: 24,
};
const sheet = {
  background: '#fff', borderRadius: 24, width: '100%', maxWidth: 640,
  maxHeight: '90vh', display: 'flex', flexDirection: 'column',
  boxShadow: '0 20px 60px rgba(80,60,40,0.18)',
};
const hdr = {
  padding: '28px 32px 20px', borderBottom: `1px solid ${C.border}`,
  display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexShrink: 0,
};
const body = { padding: '24px 32px', overflowY: 'auto', flex: 1 };
const ftr  = {
  padding: '16px 32px', borderTop: `1px solid ${C.border}`,
  display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0,
};
const btn  = (primary) => ({
  display: 'flex', alignItems: 'center', gap: 6,
  background: primary ? C.roseDark : C.bgWarm,
  color: primary ? '#fff' : C.muted,
  border: 'none', borderRadius: 10, padding: '9px 18px',
  fontSize: 13, fontWeight: 700, cursor: 'pointer',
});
const sel = {
  width: '100%', padding: '7px 10px', borderRadius: 8,
  border: `1px solid ${C.border}`, fontSize: 13, color: C.text,
  background: '#fff', cursor: 'pointer',
};

// ── Step 1: Upload ────────────────────────────────────────────────────────────
function StepUpload({ onParsed }) {
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState('');
  const ref = useRef();

  function parse(file) {
    if (!file) return;
    if (!file.name.match(/\.(csv|txt)$/i)) {
      setError('Please upload a .csv file. In Excel or Google Sheets, save or download your list as CSV first.'); return;
    }
    setError('');
    Papa.parse(file, {
      header: true, skipEmptyLines: true,
      complete: ({ data, meta }) => {
        if (!data.length) { setError('The file appears to be empty.'); return; }
        onParsed({ rows: data, headers: meta.fields || [] });
      },
      error: (e) => setError(`Could not read file: ${e.message}`),
    });
  }

  const onDrop = useCallback(e => {
    e.preventDefault(); setDragging(false);
    parse(e.dataTransfer.files[0]);
  }, []);

  return (
    <div>
      <div
        onDragOver={e => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        onClick={() => ref.current?.click()}
        style={{
          border: `2px dashed ${dragging ? C.roseDark : C.border}`,
          borderRadius: 16, padding: '48px 32px',
          display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12,
          cursor: 'pointer', transition: 'all 0.15s',
          background: dragging ? C.roseLight : C.bgWarm,
        }}
      >
        <div style={{ width: 48, height: 48, borderRadius: 14, background: C.roseLight, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Upload size={22} color={C.roseDark} />
        </div>
        <div style={{ textAlign: 'center' }}>
          <p style={{ fontSize: 15, fontWeight: 700, color: C.text }}>Drop your CSV here, or click to browse</p>
          <p style={{ fontSize: 13, color: C.muted, marginTop: 4 }}>Exported from Excel, Google Sheets, or your existing system</p>
        </div>
        <input ref={ref} type="file" accept=".csv,.txt" style={{ display: 'none' }} onChange={e => parse(e.target.files[0])} />
      </div>

      <p style={{ fontSize: 13, color: C.muted, marginTop: 14, textAlign: 'center' }}>
        Starting from scratch?{' '}
        <a href={`data:text/csv;charset=utf-8,${encodeURIComponent(TEMPLATE_CSV)}`} download="aiden-residents-template.csv" style={{ color: C.roseDark, fontWeight: 700 }}>
          Download a blank template
        </a>
      </p>

      {error && (
        <div role="alert" style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 12, color: '#b91c1c', fontSize: 13 }}>
          <AlertCircle size={14} /> {error}
        </div>
      )}

      <div style={{ marginTop: 24, background: C.bgWarm, borderRadius: 12, padding: '14px 18px' }}>
        <p style={{ fontSize: 12, fontWeight: 700, color: C.muted, marginBottom: 8 }}>EXPECTED COLUMNS (any order, any name that matches)</p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {FIELDS.map(f => (
            <span key={f.key} style={{ background: '#fff', border: `1px solid ${C.border}`, borderRadius: 6, padding: '3px 8px', fontSize: 11, fontWeight: 600, color: f.required ? C.roseDark : C.muted }}>
              {f.label}{f.required ? ' *' : ''}
            </span>
          ))}
        </div>
        <p style={{ fontSize: 11, color: C.mutedLight, marginTop: 10 }}>* Required. You can map your column names on the next step.</p>
      </div>
    </div>
  );
}

// ── Step 2: Map columns ───────────────────────────────────────────────────────
function StepMap({ headers, initialMapping, onChange }) {
  const [mapping, setMapping] = useState(initialMapping);

  function set(fieldKey, colHeader) {
    const next = { ...mapping, [fieldKey]: colHeader || undefined };
    if (!colHeader) delete next[fieldKey];
    setMapping(next);
    onChange(next);
  }

  return (
    <div>
      <p style={{ fontSize: 13, color: C.muted, marginBottom: 20 }}>
        Match your spreadsheet columns to Aiden's resident fields. Columns we detected are pre-filled.
      </p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {FIELDS.map(f => (
          <div key={f.key} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, alignItems: 'center' }}>
            <div>
              <p style={{ fontSize: 13, fontWeight: 700, color: C.text }}>{f.label}{f.required ? ' *' : ''}</p>
            </div>
            <select value={mapping[f.key] || ''} onChange={e => set(f.key, e.target.value)} style={sel}>
              <option value="">— skip —</option>
              {headers.map(h => <option key={h} value={h}>{h}</option>)}
            </select>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Resident row card ─────────────────────────────────────────────────────────
function ResidentRow({ item, action, onToggleAction }) {
  const { r, status, existing, changes, missing } = item;
  const isDup = status === 'match' || status === 'possible';
  const changeKeys = changes ? Object.keys(changes) : [];
  const upToDate = isDup && changeKeys.length === 0;
  const isSkipped = isDup && action !== 'update';
  const avatarBg  = isDup ? '#fef3c7' : C.roseLight;
  const avatarCol = isDup ? '#92400e' : C.roseDark;

  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 12,
      padding: '10px 14px', borderRadius: 10,
      background: isSkipped ? '#fafafa' : isDup ? '#fffbeb' : C.bgWarm,
      border: `1px solid ${isDup ? '#fde68a' : 'transparent'}`,
      opacity: isSkipped ? 0.7 : 1,
    }}>
      <div style={{ width: 32, height: 32, borderRadius: '50%', background: avatarBg, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        <span style={{ fontSize: 11, fontWeight: 800, color: avatarCol }}>
          {r.name.split(' ').map(n => n[0]).join('').slice(0,2).toUpperCase()}
        </span>
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{ fontSize: 13, fontWeight: 700, color: C.text }}>{r.name}</p>
        <p style={{ fontSize: 11, color: C.muted }}>
          {[r.room && `Room ${r.room}`, sexLabel(r.sex), careLevelLabels(r.careLevels).join(' + '), r.birthdate, r.conditions?.slice(0,2).join(', '), r.physician && `Physician: ${r.physician}`].filter(Boolean).join(' · ')}
        </p>
        {status === 'match' && (
          <p style={{ fontSize: 11, color: '#92400e', marginTop: 1 }}>Already in Aiden · same name and date of birth</p>
        )}
        {status === 'possible' && (
          <p style={{ fontSize: 11, color: '#b45309', marginTop: 1, fontWeight: 600 }}>
            Same name is already in Aiden{existing?.birthdate ? ` (born ${existing.birthdate})` : ''} — {existing?.birthdate ? 'this file has no date of birth' : 'no date of birth on file'} to confirm it's the same person
          </p>
        )}
        {isDup && !upToDate && (
          <p style={{ fontSize: 11, color: C.muted, marginTop: 1 }}>Update would add: {changeKeys.map(k => UPDATE_LABELS[k] || k).join(', ')}</p>
        )}
        {upToDate && <p style={{ fontSize: 11, color: C.mutedLight, marginTop: 1 }}>Nothing new to add</p>}
        {missing.length > 0 && <p style={{ fontSize: 12, color: '#92400e', marginTop: 1, fontWeight: 600 }}>Missing {missing.join(' and ')}</p>}
        {r.warnings.map((w, i) => (
          <p key={i} style={{ fontSize: 11, color: '#b45309', marginTop: 1, display: 'flex', gap: 4, alignItems: 'center' }}><AlertCircle size={11} /> {w}</p>
        ))}
      </div>
      {r.emergencyContacts?.[0] && !isDup && (
        <span style={{ fontSize: 11, color: C.mutedLight, flexShrink: 0 }}>EC: {r.emergencyContacts[0].name}</span>
      )}
      {isDup && !upToDate && (
        <button
          onClick={() => onToggleAction(item.id)}
          style={{
            flexShrink: 0, display: 'flex', alignItems: 'center', gap: 5,
            padding: '5px 10px', borderRadius: 8, border: 'none', cursor: 'pointer',
            fontSize: 11, fontWeight: 700,
            background: action === 'update' ? '#dcfce7' : '#f3f4f6',
            color: action === 'update' ? '#15803d' : C.muted,
          }}
        >
          {action === 'update'
            ? <><Check size={11} /> Update</>
            : <><RefreshCw size={11} /> Skip</>
          }
        </button>
      )}
    </div>
  );
}

// ── Step 3: Preview & import ──────────────────────────────────────────────────
function StepPreview({ plan, importing, result, duplicateActions, onToggleDuplicateAction, onSetAll }) {
  const { items, noName } = plan;
  const newItems  = items.filter(i => i.status === 'new');
  const dupItems  = items.filter(i => i.status === 'match' || i.status === 'possible');
  const incomplete = newItems.filter(i => i.missing.length > 0);
  const inFile    = items.filter(i => i.status === 'infile');
  const updatable = dupItems.filter(i => Object.keys(i.changes).length > 0);
  const toUpdate  = updatable.filter(i => duplicateActions[i.id] === 'update');
  const toSkip    = dupItems.length - toUpdate.length;

  if (result) {
    const problems = result.failed.length > 0 || result.physiciansFailed.length > 0;
    return (
      <div style={{ textAlign: 'center', padding: '32px 0' }}>
        <div style={{ width: 56, height: 56, borderRadius: '50%', background: problems ? '#fef3c7' : '#dcfce7', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
          {problems ? <AlertCircle size={26} color="#b45309" /> : <Check size={26} color="#16a34a" />}
        </div>
        <p style={{ fontSize: 20, fontWeight: 800, color: C.text, fontFamily: serif }}>
          {problems ? 'Import finished with problems' : 'Import complete'}
        </p>
        <p style={{ fontSize: 14, color: C.muted, marginTop: 8, lineHeight: 1.6 }}>
          {result.added > 0 && <>{result.added} new resident{result.added !== 1 ? 's' : ''} added.<br /></>}
          {result.updated > 0 && <>{result.updated} existing resident{result.updated !== 1 ? 's' : ''} updated.<br /></>}
          {result.skipped > 0 && <span style={{ color: C.mutedLight }}>{result.skipped} skipped.<br /></span>}
        </p>
        {result.failed.length > 0 && (
          <div style={{ marginTop: 14, textAlign: 'left', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 12, padding: '12px 16px' }}>
            <p style={{ fontSize: 13, fontWeight: 700, color: '#b91c1c', marginBottom: 6 }}>
              {result.failed.length} could not be saved — nothing was changed for:
            </p>
            <p style={{ fontSize: 12, color: '#7f1d1d', lineHeight: 1.6 }}>{result.failed.join(', ')}</p>
            <p style={{ fontSize: 12, color: '#7f1d1d', marginTop: 6 }}>Check that you have permission to add residents, then import the file again — residents already added will be recognised and skipped.</p>
          </div>
        )}
        {result.physiciansFailed.length > 0 && (
          <div style={{ marginTop: 14, textAlign: 'left', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 12, padding: '12px 16px' }}>
            <p style={{ fontSize: 13, fontWeight: 700, color: '#92400e', marginBottom: 6 }}>Residents were saved, but these physicians were not added to their care teams:</p>
            <p style={{ fontSize: 12, color: '#92400e', lineHeight: 1.6 }}>{result.physiciansFailed.join(', ')}</p>
            <p style={{ fontSize: 12, color: '#92400e', marginTop: 6 }}>To try again, import the same file and choose Update for those residents.</p>
          </div>
        )}
      </div>
    );
  }

  const totalAction = newItems.length + toUpdate.length;

  return (
    <div>
      {/* Stat tiles */}
      <div style={{ display: 'flex', gap: 10, marginBottom: 20, flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 100, background: C.bgWarm, borderRadius: 12, padding: '12px 16px', textAlign: 'center' }}>
          <p style={{ fontSize: 22, fontWeight: 800, color: C.text }}>{newItems.length}</p>
          <p style={{ fontSize: 11, color: C.muted, fontWeight: 600 }}>new residents</p>
        </div>
        {dupItems.length > 0 && (
          <div style={{ flex: 1, minWidth: 100, background: '#fffbeb', borderRadius: 12, padding: '12px 16px', textAlign: 'center' }}>
            <p style={{ fontSize: 22, fontWeight: 800, color: '#92400e' }}>{dupItems.length}</p>
            <p style={{ fontSize: 11, color: '#a16207', fontWeight: 600 }}>already in Aiden</p>
          </div>
        )}
        {inFile.length > 0 && (
          <div style={{ flex: 1, minWidth: 100, background: '#fffbeb', borderRadius: 12, padding: '12px 16px', textAlign: 'center' }}>
            <p style={{ fontSize: 22, fontWeight: 800, color: '#92400e' }}>{inFile.length}</p>
            <p style={{ fontSize: 11, color: '#a16207', fontWeight: 600 }}>repeated in file</p>
          </div>
        )}
        {noName > 0 && (
          <div style={{ flex: 1, minWidth: 100, background: '#fef2f2', borderRadius: 12, padding: '12px 16px', textAlign: 'center' }}>
            <p style={{ fontSize: 22, fontWeight: 800, color: '#b91c1c' }}>{noName}</p>
            <p style={{ fontSize: 11, color: '#b91c1c', fontWeight: 600 }}>no name (skipped)</p>
          </div>
        )}
      </div>

      {items.length === 0 ? (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', color: '#b91c1c', fontSize: 13 }}>
          <AlertCircle size={14} /> No valid rows found. Make sure "Full name" is mapped to a column with data.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>

          {inFile.length > 0 && (
            <div style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 10, padding: '10px 14px', fontSize: 12, color: '#92400e', lineHeight: 1.5 }}>
              {inFile.length} row{inFile.length !== 1 ? 's' : ''} repeat{inFile.length === 1 ? 's' : ''} a name and date of birth that appears earlier in this file ({inFile.slice(0, 3).map(i => i.r.name).join(', ')}{inFile.length > 3 ? '…' : ''}) and will be skipped. If these are different people, add a date of birth column and import again.
            </div>
          )}

          {incomplete.length > 0 && (
            <div style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 10, padding: '10px 14px', fontSize: 13, color: '#92400e', lineHeight: 1.5 }}>
              {incomplete.length} new resident{incomplete.length !== 1 ? 's are' : ' is'} missing a date of birth or sex, which every profile needs. You can go back and match those columns, fix the file, or import now and add the details in each profile.
            </div>
          )}

          {/* New residents */}
          {newItems.length > 0 && (
            <div>
              <p style={{ fontSize: 11, fontWeight: 700, color: C.muted, letterSpacing: 0.6, textTransform: 'uppercase', marginBottom: 8 }}>
                New — will be added ({newItems.length})
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 260, overflowY: 'auto' }}>
                {newItems.slice(0, 50).map(i => <ResidentRow key={i.id} item={i} />)}
                {newItems.length > 50 && (
                  <p style={{ fontSize: 12, color: C.muted, textAlign: 'center', paddingTop: 4 }}>… and {newItems.length - 50} more</p>
                )}
              </div>
            </div>
          )}

          {/* Already in Aiden */}
          {dupItems.length > 0 && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <p style={{ fontSize: 11, fontWeight: 700, color: '#92400e', letterSpacing: 0.6, textTransform: 'uppercase' }}>
                  Already in Aiden ({dupItems.length})
                </p>
                {updatable.length > 0 && (
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button onClick={() => onSetAll(updatable.filter(i => i.status === 'match').map(i => i.id), 'update')}
                      style={{ fontSize: 11, fontWeight: 700, color: '#15803d', background: '#dcfce7', border: 'none', borderRadius: 7, padding: '4px 10px', cursor: 'pointer' }}>
                      Update confirmed matches
                    </button>
                    <button onClick={() => onSetAll(updatable.map(i => i.id), 'skip')}
                      style={{ fontSize: 11, fontWeight: 700, color: C.muted, background: '#f3f4f6', border: 'none', borderRadius: 7, padding: '4px 10px', cursor: 'pointer' }}>
                      Skip all
                    </button>
                  </div>
                )}
              </div>
              <p style={{ fontSize: 12, color: '#a16207', marginBottom: 10 }}>
                Updating only adds what's missing — it never removes or overwrites anything already on file. Everything here is skipped unless you choose Update.
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 260, overflowY: 'auto' }}>
                {dupItems.map(i => (
                  <ResidentRow
                    key={i.id} item={i}
                    action={duplicateActions[i.id] || 'skip'}
                    onToggleAction={onToggleDuplicateAction}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {importing && (
        <div style={{ marginTop: 16, fontSize: 13, color: C.muted, display: 'flex', alignItems: 'center', gap: 8 }}>
          <div style={{ width: 14, height: 14, border: `2px solid ${C.border}`, borderTopColor: C.roseDark, borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
          Importing…
        </div>
      )}

      {/* Summary of what will happen */}
      {!importing && totalAction > 0 && (
        <div style={{ marginTop: 16, background: C.bgWarm, borderRadius: 10, padding: '10px 14px', fontSize: 12, color: C.muted }}>
          Will add <strong style={{ color: C.text }}>{newItems.length}</strong> new
          {toUpdate.length > 0 && <> and update <strong style={{ color: C.text }}>{toUpdate.length}</strong> existing</>}
          {toSkip > 0 && <>, skip <strong>{toSkip}</strong> already in Aiden</>}.
        </div>
      )}
    </div>
  );
}

// ── Main modal ────────────────────────────────────────────────────────────────
const STEPS = ['Upload', 'Map columns', 'Preview & import'];

export default function ImportRecipientsModal({ onClose, onImport, onUpdate, existingRecipients = [], doctors = [], onLinkPhysicians }) {
  const [step, setStep]       = useState(0);
  const [rows, setRows]       = useState([]);
  const [headers, setHeaders] = useState([]);
  const [mapping, setMapping] = useState({});
  const [importing, setImporting] = useState(false);
  const [result, setResult]   = useState(null);
  // { planItemId: 'update' }  — anything not listed is skipped
  const [duplicateActions, setDuplicateActions] = useState({});

  function onParsed({ rows, headers }) {
    setRows(rows);
    setHeaders(headers);
    setMapping(autoDetect(headers));
    setDuplicateActions({});
    setStep(1);
  }

  function changeMapping(m) {
    setMapping(m);
    setDuplicateActions({}); // plan item ids change with the mapping
  }

  const plan = buildPlan(rows, mapping, existingRecipients, doctors);
  const newItems  = plan.items.filter(i => i.status === 'new');
  const dupItems  = plan.items.filter(i => i.status === 'match' || i.status === 'possible');
  const toUpdate  = dupItems.filter(i => duplicateActions[i.id] === 'update' && Object.keys(i.changes).length > 0);
  const totalAction = newItems.length + toUpdate.length;

  function toggleDuplicateAction(id) {
    setDuplicateActions(prev => ({ ...prev, [id]: prev[id] === 'update' ? 'skip' : 'update' }));
  }
  function setAll(ids, action) {
    setDuplicateActions(prev => {
      const next = { ...prev };
      ids.forEach(id => { next[id] = action; });
      return next;
    });
  }

  const canNext = () => {
    if (step === 1) return !!mapping.name;
    if (step === 2) return plan.items.length > 0 && totalAction > 0 && !importing && !result;
    return false;
  };

  // A write only counts as done if the app confirms it; anything else is reported.
  async function attempt(fn) {
    try { const saved = await fn(); return saved === undefined ? true : saved; } catch { return false; }
  }

  async function doImport() {
    setImporting(true);
    let added = 0, updated = 0;
    const failed = [];
    const links = []; // physicians to put on each saved resident's care team

    for (const item of newItems) {
      const id = await attempt(() => onImport(toNewRecord(item.r)));
      if (!id) { failed.push(item.r.name); continue; }
      added++;
      if (item.r.physician) links.push({ name: item.r.physician, recipientId: id });
    }
    for (const item of toUpdate) {
      if (!onUpdate) { failed.push(item.r.name); continue; }
      const { physician, ...changes } = item.changes;
      if (Object.keys(changes).length && !(await attempt(() => onUpdate(item.existing.id, changes)))) { failed.push(item.r.name); continue; }
      updated++;
      if (physician) links.push({ name: physician, recipientId: item.existing.id });
    }

    const skipped = plan.items.length - newItems.length - toUpdate.length;
    const physiciansFailed = links.length ? await onLinkPhysicians(links) : [];
    setResult({ added, updated, skipped, failed, physiciansFailed });
    setImporting(false);
  }

  const previewLabel = result
    ? 'Done!'
    : `Preview — ${newItems.length} new${toUpdate.length > 0 ? `, ${toUpdate.length} update` : ''}`;

  return (
    <div style={overlay} onClick={e => { if (e.target === e.currentTarget && !importing) onClose(); }}>
      <div style={sheet}>
        {/* Header */}
        <div style={hdr}>
          <div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6 }}>
              {STEPS.map((s, i) => (
                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <div style={{
                    width: 22, height: 22, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
                    background: i < step ? '#16a34a' : i === step ? C.roseDark : C.border,
                    fontSize: 11, fontWeight: 800, color: '#fff', flexShrink: 0,
                  }}>
                    {i < step ? <Check size={12} /> : i + 1}
                  </div>
                  <span style={{ fontSize: 12, fontWeight: i === step ? 700 : 500, color: i === step ? C.text : C.muted }}>{s}</span>
                  {i < STEPS.length - 1 && <ChevronRight size={12} color={C.border} />}
                </div>
              ))}
            </div>
            <h2 style={{ fontFamily: serif, fontSize: 22, color: C.text, letterSpacing: -0.3 }}>
              {step === 0 ? 'Upload residents' : step === 1 ? 'Map your columns' : previewLabel}
            </h2>
          </div>
          {!importing && (
            <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: C.mutedLight, padding: 4 }}>
              <X size={20} />
            </button>
          )}
        </div>

        {/* Body */}
        <div style={body}>
          {step === 0 && <StepUpload onParsed={onParsed} />}
          {step === 1 && <StepMap headers={headers} initialMapping={mapping} onChange={changeMapping} />}
          {step === 2 && (
            <StepPreview
              plan={plan}
              importing={importing} result={result}
              duplicateActions={duplicateActions}
              onToggleDuplicateAction={toggleDuplicateAction}
              onSetAll={setAll}
            />
          )}
        </div>

        {/* Footer */}
        <div style={ftr}>
          {result ? (
            <button onClick={onClose} style={btn(true)}><Check size={14} /> Done</button>
          ) : (
            <>
              <button onClick={() => step > 0 ? setStep(s => s - 1) : onClose()} style={btn(false)} disabled={importing}>
                {step === 0 ? 'Cancel' : <><ChevronLeft size={14} /> Back</>}
              </button>
              {step < 2 ? (
                <button onClick={() => setStep(s => s + 1)} style={{ ...btn(true), opacity: canNext() ? 1 : 0.4, cursor: canNext() ? 'pointer' : 'default' }} disabled={!canNext()}>
                  Next <ChevronRight size={14} />
                </button>
              ) : (
                <button onClick={doImport} style={{ ...btn(true), opacity: (canNext() && !importing) ? 1 : 0.4, cursor: (canNext() && !importing) ? 'pointer' : 'default' }} disabled={!canNext() || importing}>
                  <Users size={14} />
                  {toUpdate.length > 0
                    ? `Import ${newItems.length} + update ${toUpdate.length}`
                    : `Import ${newItems.length} resident${newItems.length !== 1 ? 's' : ''}`
                  }
                </button>
              )}
            </>
          )}
        </div>
      </div>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}
