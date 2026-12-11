import { useState, useRef, useCallback } from 'react';
import Papa from 'papaparse';
import { X, Upload, ChevronRight, ChevronLeft, Check, AlertCircle, FileText, Users } from 'lucide-react';
import { C, serif } from '../../theme';

// ── Our target fields ─────────────────────────────────────────────────────────
const FIELDS = [
  { key: 'name',          label: 'Full name',              required: true },
  { key: 'nickname',      label: 'Preferred name / nickname' },
  { key: 'dob',           label: 'Date of birth' },
  { key: 'room',          label: 'Room / unit number' },
  { key: 'conditions',    label: 'Conditions (comma-separated)' },
  { key: 'allergies',     label: 'Allergies (comma-separated)' },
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
  room:           ['room','room number','unit','room/unit','room no','bed','room #'],
  conditions:     ['conditions','diagnosis','diagnoses','medical conditions','health conditions','dx'],
  allergies:      ['allergies','allergy','allergies/intolerances'],
  notes:          ['notes','care notes','comments','memo','special notes','additional notes'],
  ecName:         ['emergency contact','ec name','emergency contact name','contact name','emergency name'],
  ecPhone:        ['emergency phone','ec phone','emergency contact phone','contact phone','emergency number'],
  ecRelationship: ['relationship','ec relationship','emergency contact relationship','contact relationship'],
};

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

function parseRow(row, mapping) {
  const get = key => {
    const col = mapping[key];
    return col ? (row[col] || '').trim() : '';
  };

  const name = get('name');
  if (!name) return null;

  const condRaw = get('conditions');
  const algRaw  = get('allergies');

  return {
    name,
    nickname:   get('nickname') || null,
    dob:        get('dob')      || null,
    room:       get('room')     || null,
    conditions: condRaw ? condRaw.split(/,|;/).map(s => s.trim()).filter(Boolean) : [],
    allergies:  algRaw  ? algRaw.split(/,|;/).map(s => s.trim()).filter(Boolean)  : [],
    notes:      get('notes')    || null,
    emergencyContacts: get('ecName') ? [{
      name:         get('ecName'),
      phone:        get('ecPhone')        || '',
      relationship: get('ecRelationship') || '',
    }] : [],
  };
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
      setError('Please upload a .csv file.'); return;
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

      {error && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 12, color: '#b91c1c', fontSize: 13 }}>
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

// ── Step 3: Preview & import ──────────────────────────────────────────────────
function StepPreview({ rows, mapping, importing, result }) {
  const parsed = rows.map(r => parseRow(r, mapping)).filter(Boolean);
  const skipped = rows.length - parsed.length;

  if (result) {
    return (
      <div style={{ textAlign: 'center', padding: '32px 0' }}>
        <div style={{ width: 56, height: 56, borderRadius: '50%', background: '#dcfce7', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
          <Check size={26} color="#16a34a" />
        </div>
        <p style={{ fontSize: 20, fontWeight: 800, color: C.text, fontFamily: serif }}>Import complete</p>
        <p style={{ fontSize: 14, color: C.muted, marginTop: 8 }}>
          {result.imported} resident{result.imported !== 1 ? 's' : ''} added
          {result.skipped > 0 ? `, ${result.skipped} skipped (no name)` : ''}.
        </p>
      </div>
    );
  }

  return (
    <div>
      <div style={{ display: 'flex', gap: 16, marginBottom: 20 }}>
        <div style={{ flex: 1, background: C.bgWarm, borderRadius: 12, padding: '12px 16px', textAlign: 'center' }}>
          <p style={{ fontSize: 22, fontWeight: 800, color: C.text }}>{parsed.length}</p>
          <p style={{ fontSize: 12, color: C.muted, fontWeight: 600 }}>will be imported</p>
        </div>
        {skipped > 0 && (
          <div style={{ flex: 1, background: '#fef9ec', borderRadius: 12, padding: '12px 16px', textAlign: 'center' }}>
            <p style={{ fontSize: 22, fontWeight: 800, color: '#92400e' }}>{skipped}</p>
            <p style={{ fontSize: 12, color: '#a16207', fontWeight: 600 }}>skipped (no name)</p>
          </div>
        )}
      </div>

      {parsed.length === 0 ? (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', color: '#b91c1c', fontSize: 13 }}>
          <AlertCircle size={14} /> No valid rows found. Make sure "Full name" is mapped to a column with data.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 320, overflowY: 'auto' }}>
          {parsed.slice(0, 50).map((r, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px', background: C.bgWarm, borderRadius: 10 }}>
              <div style={{ width: 32, height: 32, borderRadius: '50%', background: C.roseLight, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <span style={{ fontSize: 11, fontWeight: 800, color: C.roseDark }}>
                  {r.name.split(' ').map(n => n[0]).join('').slice(0,2).toUpperCase()}
                </span>
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{ fontSize: 13, fontWeight: 700, color: C.text }}>{r.name}</p>
                <p style={{ fontSize: 11, color: C.muted }}>
                  {[r.room && `Room ${r.room}`, r.dob, r.conditions?.slice(0,2).join(', ')].filter(Boolean).join(' · ')}
                </p>
              </div>
              {r.emergencyContacts?.[0] && (
                <span style={{ fontSize: 11, color: C.mutedLight, flexShrink: 0 }}>EC: {r.emergencyContacts[0].name}</span>
              )}
            </div>
          ))}
          {parsed.length > 50 && (
            <p style={{ fontSize: 12, color: C.muted, textAlign: 'center', paddingTop: 4 }}>… and {parsed.length - 50} more</p>
          )}
        </div>
      )}

      {importing && (
        <div style={{ marginTop: 16, fontSize: 13, color: C.muted, display: 'flex', alignItems: 'center', gap: 8 }}>
          <div style={{ width: 14, height: 14, border: `2px solid ${C.border}`, borderTopColor: C.roseDark, borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
          Importing…
        </div>
      )}
    </div>
  );
}

// ── Main modal ────────────────────────────────────────────────────────────────
const STEPS = ['Upload', 'Map columns', 'Preview & import'];

export default function ImportRecipientsModal({ onClose, onImport }) {
  const [step, setStep]       = useState(0);
  const [rows, setRows]       = useState([]);
  const [headers, setHeaders] = useState([]);
  const [mapping, setMapping] = useState({});
  const [importing, setImporting] = useState(false);
  const [result, setResult]   = useState(null);

  function onParsed({ rows, headers }) {
    setRows(rows);
    setHeaders(headers);
    setMapping(autoDetect(headers));
    setStep(1);
  }

  const canNext = () => {
    if (step === 1) return !!mapping.name;
    if (step === 2) {
      const count = rows.map(r => parseRow(r, mapping)).filter(Boolean).length;
      return count > 0 && !importing && !result;
    }
    return false;
  };

  async function doImport() {
    const parsed = rows.map(r => parseRow(r, mapping)).filter(Boolean);
    setImporting(true);
    let imported = 0;
    for (const r of parsed) {
      try { await onImport(r); imported++; } catch {}
    }
    setResult({ imported, skipped: rows.length - imported });
    setImporting(false);
  }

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
              {step === 0 ? 'Import residents' : step === 1 ? 'Map your columns' : result ? 'Done!' : `Preview — ${rows.map(r => parseRow(r, mapping)).filter(Boolean).length} residents`}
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
          {step === 1 && <StepMap headers={headers} initialMapping={mapping} onChange={setMapping} />}
          {step === 2 && <StepPreview rows={rows} mapping={mapping} importing={importing} result={result} />}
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
                  <Users size={14} /> Import residents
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
