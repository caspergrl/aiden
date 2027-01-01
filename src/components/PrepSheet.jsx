import { useState } from 'react';
import { ChevronLeft, Printer, Plus, Trash2, Check } from 'lucide-react';
import { C, serif, sans } from '../theme';
import { memberAppliesTo } from '../careTeam';
import PrintCopy from './PrintCopy';

function fmtDate(ds) {
  if (!ds) return '';
  return new Date(ds + 'T12:00:00').toLocaleDateString('en-US', {
    weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
  });
}
function fmtShortDate(ds) {
  if (!ds) return '';
  return new Date(ds + 'T12:00:00').toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric',
  });
}
function calcAge(birthdate) {
  if (!birthdate) return null;
  const today = new Date();
  const bd = new Date(birthdate + 'T00:00:00');
  let age = today.getFullYear() - bd.getFullYear();
  const m = today.getMonth() - bd.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < bd.getDate())) age--;
  return age;
}

const SH = { fontSize: 10, fontWeight: 700, color: C.mutedLight, letterSpacing: 1, textTransform: 'uppercase', fontFamily: sans, marginBottom: 8 };
const DIVIDER = { borderTop: `1px solid ${C.border}`, margin: '18px 0' };

export default function PrepSheet({ appt, recipient, changes = [], doctors = [], onBack }) {
  const recentChanges = [...changes]
    .filter(c => c.recipientId === recipient?.id)
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
    .slice(0, 6);

  const myDoctors = doctors.filter(d => memberAppliesTo(d, recipient?.id));

  const [questions, setQuestions] = useState(['', '', '']);

  function addQuestion() { setQuestions(q => [...q, '']); }
  function removeQuestion(i) { setQuestions(q => q.filter((_, idx) => idx !== i)); }
  function setQ(i, val) { setQuestions(q => q.map((v, idx) => idx === i ? val : v)); }

  function handlePrint() { window.print(); }

  if (!recipient) return null;

  const meds = (recipient.medications || []).map(m =>
    typeof m === 'string' ? { name: m, dosage: '', frequency: '', instructions: '' } : m
  );

  const sheet = printing => (
      <div style={printing ? undefined : { padding: '24px', overflowY: 'auto', maxHeight: 'calc(90vh - 120px)' }}>

        {/* Title */}
        <p style={{ fontSize: 11, fontWeight: 700, color: C.roseDark, letterSpacing: 1, textTransform: 'uppercase', fontFamily: sans, marginBottom: 4 }}>Appointment Prep Sheet</p>
        <h2 style={{ fontFamily: serif, fontSize: 22, fontWeight: 700, color: C.text, marginBottom: 4 }}>{appt.title}</h2>
        <p style={{ fontSize: 14, color: C.muted, fontFamily: sans, marginBottom: 6 }}>
          {fmtDate(appt.date)}{appt.time ? ` · ${appt.time}` : ''}
        </p>
        {appt.location && (
          <p style={{ fontSize: 13, color: C.muted, fontFamily: sans, marginBottom: 2 }}>{appt.location}</p>
        )}
        {appt.type && (
          <p style={{ fontSize: 12, color: C.mutedLight, fontFamily: sans }}>{appt.type}</p>
        )}

        <div style={DIVIDER} />

        {/* Recipient snapshot */}
        <p style={SH}>About {recipient.nickname || recipient.name.split(' ')[0]}</p>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px 24px', marginBottom: 14 }}>
          <SnapshotRow label="Full name" value={recipient.name} />
          {calcAge(recipient.birthdate) && <SnapshotRow label="Age" value={`${calcAge(recipient.birthdate)} years old`} />}
          {recipient.birthdate && <SnapshotRow label="Date of birth" value={fmtShortDate(recipient.birthdate)} />}
        </div>
        {(recipient.conditions || []).length > 0 && (
          <div style={{ marginBottom: 10 }}>
            <p style={{ fontSize: 12, color: C.mutedLight, fontFamily: sans, marginBottom: 4 }}>Conditions / diagnoses</p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {recipient.conditions.map((c, i) => (
                <span key={i} style={{ background: '#fdf0ef', color: C.roseDark, borderRadius: 20, padding: '3px 10px', fontSize: 12, fontWeight: 600, fontFamily: sans }}>{c}</span>
              ))}
            </div>
          </div>
        )}
        {(recipient.allergies || []).length > 0 && (
          <div style={{ marginBottom: 4 }}>
            <p style={{ fontSize: 12, color: C.mutedLight, fontFamily: sans, marginBottom: 4 }}>Allergies</p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {recipient.allergies.map((a, i) => (
                <span key={i} style={{ background: '#fff3e0', color: '#b45309', borderRadius: 20, padding: '3px 10px', fontSize: 12, fontWeight: 600, fontFamily: sans }}>{a}</span>
              ))}
            </div>
          </div>
        )}

        {meds.length > 0 && (
          <>
            <div style={DIVIDER} />
            <p style={SH}>Current medications ({meds.length})</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {meds.map((m, i) => (
                <div key={i} style={{ display: 'flex', gap: 12, padding: '10px 12px', background: '#faf8f6', borderRadius: 10, alignItems: 'flex-start' }}>
                  <div style={{ flex: 1 }}>
                    <p style={{ fontSize: 13, fontWeight: 700, color: C.text, fontFamily: sans }}>{m.name}</p>
                    {(m.dosage || m.frequency) && (
                      <p style={{ fontSize: 12, color: C.muted, fontFamily: sans, marginTop: 2 }}>
                        {[m.dosage, m.frequency].filter(Boolean).join(' · ')}
                      </p>
                    )}
                    {m.instructions && (
                      <p style={{ fontSize: 12, color: C.mutedLight, fontFamily: sans, marginTop: 2, fontStyle: 'italic' }}>{m.instructions}</p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {recentChanges.length > 0 && (
          <>
            <div style={DIVIDER} />
            <p style={SH}>Recent changes & updates</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {recentChanges.map((c, i) => (
                <div key={i} style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                  <div style={{ width: 6, height: 6, borderRadius: '50%', background: C.roseDark, marginTop: 6, flexShrink: 0 }} />
                  <div style={{ flex: 1 }}>
                    <p style={{ fontSize: 13, color: C.text, fontFamily: sans, lineHeight: 1.5 }}>{[c.title, c.details].filter(Boolean).join(': ') || c.note || c.description || c.text}</p>
                    {c.date && <p style={{ fontSize: 11, color: C.mutedLight, fontFamily: sans, marginTop: 2 }}>{fmtShortDate(c.date)}</p>}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {myDoctors.length > 0 && (
          <>
            <div style={DIVIDER} />
            <p style={SH}>Care team</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {myDoctors.map((d, i) => (
                <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', padding: '8px 12px', background: '#faf8f6', borderRadius: 10 }}>
                  <div>
                    <p style={{ fontSize: 13, fontWeight: 700, color: C.text, fontFamily: sans }}>{d.name}</p>
                    {d.role && <p style={{ fontSize: 12, color: C.muted, fontFamily: sans }}>{d.role}</p>}
                  </div>
                  {d.phone && <p style={{ fontSize: 12, color: C.muted, fontFamily: sans }}>{d.phone}</p>}
                </div>
              ))}
            </div>
          </>
        )}

        <div style={DIVIDER} />

        {/* Questions to ask — editable */}
        <p style={SH}>Questions to ask</p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {questions.map((q, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div style={{ width: 16, height: 16, borderRadius: 4, border: `1.5px solid ${C.border}`, flexShrink: 0 }} />
              {printing ? (
                <p style={{ flex: 1, minHeight: 28, borderBottom: `1px solid ${C.border}`, padding: '6px 2px', fontSize: 13, fontFamily: sans, color: C.text, overflowWrap: 'anywhere' }}>{q}</p>
              ) : (
              <input
                value={q}
                onChange={e => setQ(i, e.target.value)}
                placeholder={`Question ${i + 1}…`}
                style={{ flex: 1, border: 'none', borderBottom: `1px solid ${C.border}`, padding: '6px 2px', fontSize: 13, fontFamily: sans, color: C.text, background: 'transparent', outline: 'none' }}
              />
              )}
              {!printing && questions.length > 1 && (
                <button onClick={() => removeQuestion(i)} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 2 }}>
                  <Trash2 size={13} color={C.border} />
                </button>
              )}
            </div>
          ))}
          {!printing && <button onClick={addQuestion} style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 'none', cursor: 'pointer', fontSize: 13, color: C.muted, fontFamily: sans, padding: '4px 0', marginTop: 2 }}>
            <Plus size={13} /> Add question
          </button>}
        </div>

        <div style={DIVIDER} />

        {/* Notes during visit */}
        <p style={SH}>Notes from visit</p>
        <div style={{ border: `1px solid ${C.border}`, borderRadius: 10, padding: '12px 14px', minHeight: printing ? 160 : 80, background: '#faf8f6' }}>
          <p style={{ fontSize: 12, color: C.mutedLight, fontFamily: sans, fontStyle: 'italic' }}>{printing ? '' : 'Space to write during your appointment…'}</p>
        </div>

        {/* Footer */}
        <p style={{ fontSize: 11, color: C.muted, fontFamily: sans, textAlign: 'center', marginTop: 24 }}>Generated by Aiden · {new Date().toLocaleDateString()}</p>
      </div>
  );

  return (
    <>
      {/* Screen header */}
      <div className="no-print" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px 24px', borderBottom: `1px solid ${C.border}` }}>
        <button onClick={onBack} style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 'none', cursor: 'pointer', fontSize: 14, fontWeight: 600, color: C.muted, fontFamily: sans, padding: 0 }}>
          <ChevronLeft size={16} /> Back
        </button>
        <button onClick={handlePrint} style={{ display: 'flex', alignItems: 'center', gap: 7, background: C.roseDark, border: 'none', borderRadius: 10, padding: '9px 18px', fontSize: 13, fontWeight: 700, color: '#fff', fontFamily: sans, cursor: 'pointer' }}>
          <Printer size={14} /> Print / Save PDF
        </button>
      </div>

      {sheet(false)}
      <PrintCopy>{sheet(true)}</PrintCopy>
    </>
  );
}

function SnapshotRow({ label, value }) {
  if (!value) return null;
  return (
    <div>
      <p style={{ fontSize: 11, color: C.mutedLight, fontFamily: sans }}>{label}</p>
      <p style={{ fontSize: 13, fontWeight: 600, color: C.text, fontFamily: sans }}>{value}</p>
    </div>
  );
}
