import { useState, useEffect, useCallback } from 'react';
import { doc, getDoc, setDoc, collection, getDocs, serverTimestamp } from 'firebase/firestore';
import { db } from '../../firebase';
import { useAuth } from '../../App';
import { C, serif, sans } from '../../theme';
import {
  Pill, XCircle, Coffee, AlertTriangle, Activity, Stethoscope,
  PenLine, CheckSquare, Square, Plus, X, ChevronDown, UserCircle2,
  Sunrise,
} from 'lucide-react';

// ── Constants ─────────────────────────────────────────────────────────────────
const SHIFT_OPTIONS = ['Morning', 'Afternoon', 'Evening', 'Overnight'];

function currentShift() {
  const h = new Date().getHours();
  if (h >= 6  && h < 14) return 'Morning';
  if (h >= 14 && h < 18) return 'Afternoon';
  if (h >= 18 && h < 22) return 'Evening';
  return 'Overnight';
}

const QUICK_LOG_TEMPLATES = [
  { id: 'med_given',    label: 'Medication given',    Icon: Pill,          type: 'medication', color: '#7daa94' },
  { id: 'med_refused',  label: 'Refused medication',  Icon: XCircle,       type: 'medication', color: '#c97a7a' },
  { id: 'meal_refused', label: 'Refused meal',         Icon: Coffee,        type: 'other',      color: '#b8ada6' },
  { id: 'fall',         label: 'Fall incident',        Icon: AlertTriangle, type: 'other',      color: '#d4994a' },
  { id: 'behavior',     label: 'Behavior concern',     Icon: Activity,      type: 'health',     color: '#7a9dc2' },
  { id: 'vitals',       label: 'Vitals recorded',      Icon: Stethoscope,   type: 'health',     color: '#7a9dc2' },
  { id: 'custom',       label: 'Custom note',          Icon: PenLine,       type: 'other',      color: C.muted   },
];

const DEFAULT_TASKS = [
  { id: 'morning_meds',  label: 'Morning medications administered' },
  { id: 'breakfast',     label: 'Breakfast served / assisted' },
  { id: 'hygiene',       label: 'Hygiene & grooming assisted' },
  { id: 'vitals',        label: 'Vitals checked & recorded' },
  { id: 'lunch',         label: 'Lunch served / assisted' },
  { id: 'afternoon_meds',label: 'Afternoon medications administered' },
  { id: 'activity_time', label: 'Activity / engagement time' },
  { id: 'dinner',        label: 'Dinner served / assisted' },
  { id: 'evening_meds',  label: 'Evening medications administered' },
  { id: 'handoff_docs',  label: 'End-of-shift handoff documented' },
];

function todayISO() { return new Date().toISOString().slice(0, 10); }

// ── Quick-log modal ───────────────────────────────────────────────────────────
function QuickLogModal({ template, recipients, onClose, onSubmit }) {
  const [recipientId, setRecipientId] = useState(recipients[0]?.id || '');
  const [title,       setTitle]       = useState(template.id === 'custom' ? '' : template.label);
  const [details,     setDetails]     = useState('');
  const [date,        setDate]        = useState(todayISO());
  const [saving,      setSaving]      = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!recipientId || !title.trim()) return;
    setSaving(true);
    await onSubmit({ recipientId, type: template.type, title: title.trim(), details: details.trim(), date, createdAt: new Date().toISOString() });
    onClose();
  }

  const INP = { border: `1px solid ${C.border}`, borderRadius: 10, padding: '9px 12px', fontSize: 14, fontFamily: sans, color: C.text, background: '#fff', outline: 'none', width: '100%', boxSizing: 'border-box' };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)', zIndex: 1000, display: 'flex', alignItems: 'flex-end', justifyContent: 'center', padding: '0 0 0' }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div style={{ background: '#fff', borderRadius: '24px 24px 0 0', width: '100%', maxWidth: 520, padding: '28px 24px 32px', boxShadow: '0 -4px 32px rgba(0,0,0,0.12)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ background: template.color + '22', borderRadius: 10, padding: 8, display: 'flex' }}>
              <template.Icon size={18} color={template.color} />
            </div>
            <span style={{ fontFamily: serif, fontSize: 18, fontWeight: 600, color: C.text }}>{template.label}</span>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: C.muted }}><X size={18} /></button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <label style={{ fontSize: 11, fontWeight: 700, color: C.mutedLight, letterSpacing: 0.5, textTransform: 'uppercase', display: 'block', marginBottom: 6 }}>Resident</label>
            <select value={recipientId} onChange={e => setRecipientId(e.target.value)} required style={INP}>
              <option value="">Select resident…</option>
              {recipients.filter(r => !r.isSample).map(r => <option key={r.id} value={r.id}>{r.nickname || r.name}</option>)}
            </select>
          </div>

          {template.id === 'custom' && (
            <div>
              <label style={{ fontSize: 11, fontWeight: 700, color: C.mutedLight, letterSpacing: 0.5, textTransform: 'uppercase', display: 'block', marginBottom: 6 }}>Title</label>
              <input value={title} onChange={e => setTitle(e.target.value)} placeholder="Note title…" required style={INP} />
            </div>
          )}

          <div>
            <label style={{ fontSize: 11, fontWeight: 700, color: C.mutedLight, letterSpacing: 0.5, textTransform: 'uppercase', display: 'block', marginBottom: 6 }}>Details <span style={{ fontWeight: 400, textTransform: 'none' }}>(optional)</span></label>
            <textarea value={details} onChange={e => setDetails(e.target.value)} placeholder="Any additional notes…" rows={3}
              style={{ ...INP, resize: 'vertical', lineHeight: 1.6 }} />
          </div>

          <div>
            <label style={{ fontSize: 11, fontWeight: 700, color: C.mutedLight, letterSpacing: 0.5, textTransform: 'uppercase', display: 'block', marginBottom: 6 }}>Date</label>
            <input type="date" value={date} onChange={e => setDate(e.target.value)} max={todayISO()} style={INP} />
          </div>

          <button type="submit" disabled={saving || !recipientId}
            style={{ background: C.primary, color: '#fff', border: 'none', borderRadius: 12, padding: '13px', fontSize: 15, fontWeight: 700, cursor: saving ? 'default' : 'pointer', opacity: saving ? 0.7 : 1, fontFamily: sans, marginTop: 4 }}>
            {saving ? 'Saving…' : 'Log this'}
          </button>
        </form>
      </div>
    </div>
  );
}

// ── Resident picker modal ─────────────────────────────────────────────────────
function ResidentPicker({ recipients, pinned, onToggle, onClose }) {
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div style={{ background: '#fff', borderRadius: 20, width: '100%', maxWidth: 420, padding: '24px', boxShadow: '0 8px 40px rgba(0,0,0,0.12)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
          <span style={{ fontFamily: serif, fontSize: 18, fontWeight: 600, color: C.text }}>Add to my shift</span>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: C.muted }}><X size={18} /></button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {recipients.filter(r => !r.isSample).map(r => {
            const isOn = pinned.includes(r.id);
            return (
              <button key={r.id} onClick={() => onToggle(r.id)}
                style={{ display: 'flex', alignItems: 'center', gap: 12, background: isOn ? C.primary + '12' : '#faf8f6', border: `1px solid ${isOn ? C.primary + '44' : C.border}`, borderRadius: 12, padding: '12px 14px', cursor: 'pointer', textAlign: 'left' }}>
                <div style={{ width: 36, height: 36, borderRadius: '50%', background: C.primary + '22', display: 'flex', alignItems: 'center', justifyContent: 'center', flex: '0 0 36px', overflow: 'hidden' }}>
                  {r.photo
                    ? <img src={r.photo} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    : <UserCircle2 size={20} color={C.primary} />
                  }
                </div>
                <div style={{ flex: 1 }}>
                  <p style={{ fontSize: 14, fontWeight: 600, color: C.text, margin: 0 }}>{r.nickname || r.name}</p>
                  {r.conditions?.length > 0 && <p style={{ fontSize: 11, color: C.muted, margin: '2px 0 0' }}>{r.conditions.slice(0, 2).join(', ')}</p>}
                </div>
                {isOn && <div style={{ width: 20, height: 20, borderRadius: '50%', background: C.primary, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <svg width="10" height="8" viewBox="0 0 10 8"><path d="M1 4L3.5 6.5L9 1" stroke="#fff" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round"/></svg>
                </div>}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function MyShift({ recipients = [], onAddChange }) {
  const { user, profile, org } = useAuth();
  const [shift,       setShift]       = useState(currentShift());
  const [pinned,      setPinned]      = useState([]);       // recipientIds for this shift
  const [completions, setCompletions] = useState({});       // taskId → { completedAt, name }
  const [logTemplate, setLogTemplate] = useState(null);     // QuickLogModal open
  const [showPicker,  setShowPicker]  = useState(false);
  const [loading,     setLoading]     = useState(true);

  const myName = profile?.name || user?.email || 'You';
  const today  = todayISO();
  const compKey = `${user?.uid}_${today}`;

  // Load pinned residents + today's completions
  useEffect(() => {
    if (!user?.uid) return;
    async function load() {
      setLoading(true);
      try {
        // User prefs: pinned shift residents
        const userSnap = await getDoc(doc(db, 'users', user.uid));
        if (userSnap.exists()) {
          setPinned(userSnap.data().shiftResidents || []);
        }
        // Today's checklist completions
        if (org?.id) {
          const compSnap = await getDoc(doc(db, 'organizations', org.id, 'shiftCompletions', compKey));
          if (compSnap.exists()) setCompletions(compSnap.data().tasks || {});
        }
      } catch {}
      setLoading(false);
    }
    load();
  }, [user?.uid, org?.id]);

  async function savePinned(next) {
    setPinned(next);
    try { await setDoc(doc(db, 'users', user.uid), { shiftResidents: next }, { merge: true }); } catch {}
  }

  function togglePin(id) {
    savePinned(pinned.includes(id) ? pinned.filter(p => p !== id) : [...pinned, id]);
  }

  async function toggleTask(taskId) {
    if (!org?.id) return;
    const next = { ...completions };
    if (next[taskId]) {
      delete next[taskId];
    } else {
      next[taskId] = { completedAt: new Date().toISOString(), completedByName: myName };
    }
    setCompletions(next);
    try {
      await setDoc(
        doc(db, 'organizations', org.id, 'shiftCompletions', compKey),
        { uid: user.uid, date: today, tasks: next },
        { merge: false }
      );
    } catch {}
  }

  async function handleQuickLog(data) {
    await onAddChange?.(data);
  }

  const pinnedRecipients  = recipients.filter(r => pinned.includes(r.id));
  const shiftRecipients   = pinnedRecipients.length > 0 ? pinnedRecipients : recipients.filter(r => !r.isSample);
  const completedCount    = Object.keys(completions).length;
  const pct               = Math.round((completedCount / DEFAULT_TASKS.length) * 100);

  // ── Styles ──
  const SECTION_TITLE = { fontSize: 11, fontWeight: 800, color: C.mutedLight, letterSpacing: 0.7, textTransform: 'uppercase', marginBottom: 12 };
  const CARD = { background: '#fff', border: `1px solid ${C.border}`, borderRadius: 16, padding: '16px 18px' };

  if (loading) return (
    <div className="page-body">
      <p style={{ color: C.muted, fontSize: 14 }}>Loading your shift…</p>
    </div>
  );

  return (
    <div className="page-body" style={{ maxWidth: 760 }}>
      {/* Header */}
      <div style={{ marginBottom: 24 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
          <Sunrise size={16} color={C.primary} />
          <p style={{ fontSize: 12, fontWeight: 700, color: C.primary, letterSpacing: 0.8, textTransform: 'uppercase' }}>Caregiver</p>
        </div>
        <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <h1 style={{ fontFamily: serif, fontSize: 32, fontWeight: 600, color: C.text, letterSpacing: -0.5, margin: 0 }}>My Shift</h1>
            <p style={{ fontSize: 14, color: C.muted, marginTop: 4 }}>
              {new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
            </p>
          </div>
          {/* Shift selector */}
          <div style={{ display: 'flex', gap: 6 }}>
            {SHIFT_OPTIONS.map(s => (
              <button key={s} onClick={() => setShift(s)}
                style={{ background: shift === s ? C.primary : '#fff', color: shift === s ? '#fff' : C.muted, border: `1px solid ${shift === s ? C.primary : C.border}`, borderRadius: 10, padding: '7px 14px', fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: sans }}>
                {s}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* My Residents */}
      <section style={{ marginBottom: 28 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <p style={SECTION_TITLE}>My residents today</p>
          <button onClick={() => setShowPicker(true)}
            style={{ display: 'flex', alignItems: 'center', gap: 5, background: 'none', border: `1px solid ${C.border}`, borderRadius: 8, padding: '5px 10px', fontSize: 12, fontWeight: 600, color: C.muted, cursor: 'pointer', fontFamily: sans }}>
            <Plus size={12} /> Edit
          </button>
        </div>

        {pinnedRecipients.length === 0 ? (
          <div style={{ background: '#faf8f6', border: `1px dashed ${C.border}`, borderRadius: 16, padding: '20px', textAlign: 'center' }}>
            <p style={{ fontSize: 14, color: C.muted, margin: '0 0 10px' }}>Pin residents to your shift for quick access</p>
            <button onClick={() => setShowPicker(true)}
              style={{ background: C.primary, color: '#fff', border: 'none', borderRadius: 10, padding: '9px 18px', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: sans }}>
              Add residents
            </button>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 12 }}>
            {pinnedRecipients.map(r => (
              <div key={r.id} style={CARD}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
                  <div style={{ width: 40, height: 40, borderRadius: '50%', background: C.primary + '22', display: 'flex', alignItems: 'center', justifyContent: 'center', flex: '0 0 40px', overflow: 'hidden' }}>
                    {r.photo
                      ? <img src={r.photo} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      : <UserCircle2 size={22} color={C.primary} />
                    }
                  </div>
                  <div>
                    <p style={{ fontSize: 14, fontWeight: 700, color: C.text, margin: 0 }}>{r.nickname || r.name}</p>
                    {r.conditions?.length > 0 && <p style={{ fontSize: 11, color: C.muted, margin: '1px 0 0' }}>{r.conditions.slice(0, 2).join(', ')}</p>}
                  </div>
                </div>
                {r.medications?.length > 0 && (
                  <p style={{ fontSize: 11, color: C.muted, margin: '0 0 10px', paddingLeft: 4 }}>
                    <span style={{ fontWeight: 700 }}>Meds:</span> {r.medications.slice(0, 2).join(', ')}{r.medications.length > 2 ? ` +${r.medications.length - 2}` : ''}
                  </p>
                )}
                <button onClick={() => setLogTemplate({ ...QUICK_LOG_TEMPLATES[0], id: 'custom', label: 'Quick note', preselect: r.id })}
                  style={{ width: '100%', background: '#faf8f6', border: `1px solid ${C.border}`, borderRadius: 10, padding: '8px', fontSize: 12, fontWeight: 700, color: C.text, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5, fontFamily: sans }}>
                  <PenLine size={12} /> Quick log
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Quick-log shortcuts */}
      <section style={{ marginBottom: 28 }}>
        <p style={SECTION_TITLE}>Quick log</p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 10 }}>
          {QUICK_LOG_TEMPLATES.map(t => (
            <button key={t.id} onClick={() => setLogTemplate(t)}
              style={{ background: '#fff', border: `1px solid ${C.border}`, borderRadius: 14, padding: '14px 12px', cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 8, textAlign: 'left', transition: 'box-shadow 0.15s' }}
              onMouseEnter={e => e.currentTarget.style.boxShadow = '0 2px 10px rgba(0,0,0,0.08)'}
              onMouseLeave={e => e.currentTarget.style.boxShadow = 'none'}>
              <div style={{ background: t.color + '22', borderRadius: 10, padding: 7, display: 'flex' }}>
                <t.Icon size={16} color={t.color} />
              </div>
              <span style={{ fontSize: 12, fontWeight: 700, color: C.text, lineHeight: 1.3 }}>{t.label}</span>
            </button>
          ))}
        </div>
      </section>

      {/* Shift checklist */}
      <section>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <p style={SECTION_TITLE}>Shift checklist</p>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div style={{ height: 6, width: 80, background: '#e8e3de', borderRadius: 3, overflow: 'hidden' }}>
              <div style={{ height: '100%', width: `${pct}%`, background: pct === 100 ? '#3a8a5c' : C.primary, borderRadius: 3, transition: 'width 0.3s' }} />
            </div>
            <span style={{ fontSize: 12, fontWeight: 700, color: pct === 100 ? '#3a8a5c' : C.muted }}>
              {completedCount}/{DEFAULT_TASKS.length}
            </span>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {DEFAULT_TASKS.map(task => {
            const done = !!completions[task.id];
            return (
              <button key={task.id} onClick={() => toggleTask(task.id)}
                style={{ display: 'flex', alignItems: 'center', gap: 12, background: done ? '#ecfdf5' : '#fff', border: `1px solid ${done ? '#86efac50' : C.border}`, borderRadius: 12, padding: '12px 16px', cursor: 'pointer', textAlign: 'left', transition: 'all 0.15s' }}>
                {done
                  ? <CheckSquare size={18} color="#3a8a5c" style={{ flex: '0 0 18px' }} />
                  : <Square      size={18} color={C.mutedLight} style={{ flex: '0 0 18px' }} />
                }
                <span style={{ fontSize: 14, color: done ? '#065f46' : C.text, fontWeight: done ? 600 : 400, textDecoration: done ? 'none' : 'none', flex: 1 }}>
                  {task.label}
                </span>
                {done && completions[task.id]?.completedByName && (
                  <span style={{ fontSize: 11, color: '#3a8a5c', whiteSpace: 'nowrap' }}>
                    {completions[task.id].completedByName.split(' ')[0]}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {pct === 100 && (
          <div style={{ background: '#ecfdf5', border: '1px solid #86efac', borderRadius: 14, padding: '14px 18px', marginTop: 14, textAlign: 'center' }}>
            <p style={{ fontSize: 14, fontWeight: 700, color: '#065f46', margin: 0 }}>All tasks complete — great shift!</p>
          </div>
        )}
      </section>

      {/* Modals */}
      {logTemplate && (
        <QuickLogModal
          template={logTemplate}
          recipients={shiftRecipients}
          onClose={() => setLogTemplate(null)}
          onSubmit={handleQuickLog}
        />
      )}
      {showPicker && (
        <ResidentPicker
          recipients={recipients}
          pinned={pinned}
          onToggle={togglePin}
          onClose={() => setShowPicker(false)}
        />
      )}
    </div>
  );
}
