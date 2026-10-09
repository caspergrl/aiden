import { todayISO } from '../../localDate';
import { aiAllowed } from '../../consent';
import { useState, useRef, useEffect, useId } from 'react';
import { Link } from 'react-router-dom';
import ImportRecipientsModal from './ImportRecipientsModal';
import { RecipientSearch, NoSearchResults, matchesRecipient, SEARCH_MIN } from '../../components/RecipientSearch';
import ChoiceChips from '../../components/ChoiceChips';
import { CareLevelFilter, CareLevelTags } from '../../components/CareLevels';
import { CARE_LEVELS, hasCareLevel } from '../../careLevels';
import NoResidents from '../../components/NoResidents';
import AddedBy from '../../components/AddedBy';
import PrintCopy from '../../components/PrintCopy';
import { Dialog } from '@base-ui-components/react/dialog';
import { Popover } from '@base-ui-components/react/popover';
import { Tabs } from '@base-ui-components/react/tabs';
import {
  ChevronLeft, ChevronRight, Plus, Trash2, Check, Phone, X,
  Search, Pencil, AlertTriangle, CalendarDays, Shield, Users,
  Upload, Download, FileText, Image as ImageIcon, BookMarked,
  ExternalLink, Link2, AlertCircle, Car, ScrollText, Heart, Stethoscope, Activity, StickyNote, Sparkles,
  LayoutList, LayoutGrid, Info,
} from 'lucide-react';
import EmptyState from '../../components/EmptyState';
import InsuranceCards from '../../InsuranceCards';
import { plansWithoutCard } from '../../insuranceCard';
import SectionSelect from '../../SectionSelect';
import PlacesInput from '../../components/PlacesInput';
import { careTeamPlaces } from '../../places';
import { CARE_TEAM_ROLES, isSharedWithAll, memberRecipientIds, memberAppliesTo, sharingFields, withoutRecipient, sharingLabel } from '../../careTeam';
import { C, serif, sans, radius, card, cardOutline } from '../../theme';
import { INSURANCE_INFO, CAREGIVING_RECS, COMMON_MEDICATIONS } from '../../data';
import { US_STATES, addressParts, addressRecord } from '../../address';
import TransportSection, { MOBILITY_OPTIONS, EMPTY_TRANSPORT, detectMobility } from '../../components/TransportSection';
import FamilyDigest from './FamilyDigest';
import Claims from './Claims';
import PriorAuth from './PriorAuth';
import AppealBuilder from './AppealBuilder';
import RefillTracker from './RefillTracker';
import { useAuth } from '../../App';
import { authorMark, spacePath } from '../../space';
import { db } from '../../firebase';
import { pendo } from '../../pendo';
import { doc, getDoc, updateDoc, collection, addDoc, deleteDoc, setDoc, Timestamp } from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import {
  ref as storageRef, listAll, getMetadata,
  getDownloadURL, uploadBytes, deleteObject,
} from 'firebase/storage';
import { SAMPLE_BADGE_STYLE } from '../../sampleData';
import { PHOTO_TYPES, photoError, uploadRecipientPhoto } from '../../recipientPhoto';
import { SEX_OPTIONS, sexLabel, sexError, dobError } from '../../personBasics';
import { residentFacts, FamilyContactLine } from '../../components/ResidentFacts';
import { BLANK_CONTACT, cleanContacts, contactErrors } from '../../emergencyContacts';
import { physicianKey } from '../../physicians';
import { MED_FREQUENCIES, normMedName, daysUntil, to24h, from24h, toLegacyShape } from '../../medications';
import { storage } from '../../firebase';
import ModalFooter from '../../components/ModalFooter';
import { useFieldErrors, FieldError, errBorder, requiredError, phoneError, emailError, zipError, urlError, firstError } from '../../validation';

function calcAge(birthdate) {
  if (!birthdate) return null;
  const today = new Date();
  const bd = new Date(birthdate + 'T00:00:00');
  let age = today.getFullYear() - bd.getFullYear();
  const m = today.getMonth() - bd.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < bd.getDate())) age--;
  return age;
}

const DOC_TYPES = ['Will', 'Power of Attorney', 'Advanced Directive', 'Insurance Card', 'Medical Record', 'Other'];
const RESOURCE_CATEGORIES = ['Medical', 'Legal', 'Caregiver Support', 'Financial', 'Community', 'Other'];
const CAT_COLORS = { Medical: '#4a7aaa', Legal: '#7a5aaa', 'Caregiver Support': C.rose, Financial: '#4a8a5a', Community: '#a07030', Other: '#7a7a8c' };


function fileTypeMeta(name = '', contentType = '') {
  const ext = name.split('.').pop().toLowerCase();
  if (ext === 'pdf' || contentType === 'application/pdf') return { label: 'PDF', color: '#e05050', isImg: false };
  if (['jpg', 'jpeg'].includes(ext) || contentType.startsWith('image/jpeg')) return { label: 'JPG', color: C.primary, isImg: true };
  if (ext === 'png' || contentType === 'image/png') return { label: 'PNG', color: C.lavender, isImg: true };
  return { label: 'File', color: C.mutedLight, isImg: false };
}
function fmtDocSize(bytes) {
  if (!bytes) return '';
  const b = parseInt(bytes);
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(0)} KB`;
  return `${(b / (1024 * 1024)).toFixed(1)} MB`;
}
function fmtDocDate(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}
function normalizeUrl(u) {
  if (!u) return u;
  return /^https?:\/\//i.test(u.trim()) ? u.trim() : `https://${u.trim()}`;
}

function ResourceLinkModal({ initial, onClose, onSave }) {
  const [form, setForm] = useState({ title: initial?.title || '', url: initial?.url || '', description: initial?.description || '', category: initial?.category || '' });
  const { errors, check } = useFieldErrors(sub => ({
    title: requiredError(form.title, 'Title', sub),
    url:   firstError(requiredError(form.url, 'URL', sub), urlError(form.url, sub)),
  }));
  function handleSave() {
    if (!check()) return;
    onSave({ ...form, url: normalizeUrl(form.url) });
    onClose();
  }
  return (
    <Dialog.Root open={true} onOpenChange={(open) => { if (!open) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Backdrop style={{ position: 'fixed', inset: 0, background: 'rgba(38,32,26,0.4)', zIndex: 299 }} />
        <Dialog.Popup style={{ position: 'fixed', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, zIndex: 300 }}>
      <div style={{ background: '#fff', borderRadius: 22, padding: '28px 28px 0', width: '100%', maxWidth: 480, maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 8px 40px rgba(140,60,40,0.15)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <h2 style={{ fontFamily: serif, fontSize: 20, color: C.text, margin: 0 }}>{initial ? 'Edit link' : 'Add resource link'}</h2>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 4 }}><X size={18} color={C.muted} /></button>
        </div>
        {[{ key: 'title', label: 'Title *', placeholder: 'e.g. Medicare Plan Finder' }, { key: 'url', label: 'URL *', placeholder: 'https://example.com' }, { key: 'description', label: 'Description', placeholder: 'Optional — what is this for?' }].map(({ key, label, placeholder }) => (
          <div key={key} style={{ marginBottom: 14 }}>
            <p style={{ fontSize: 12, fontWeight: 500, color: C.muted, marginBottom: 6 }}>{label}</p>
            <input value={form[key]} onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))} placeholder={placeholder}
              style={{ width: '100%', border: `1px solid ${C.border}`, borderRadius: 8, padding: '10px 12px', fontSize: 14, color: C.text, outline: 'none', boxSizing: 'border-box', background: '#f7f7f7', ...errBorder(errors[key]) }} />
            <FieldError msg={errors[key]} />
          </div>
        ))}
        <div>
          <p style={{ fontSize: 12, fontWeight: 500, color: C.muted, marginBottom: 8 }}>Category</p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {RESOURCE_CATEGORIES.map(c => {
              const active = form.category === c;
              const cc = CAT_COLORS[c];
              return <button key={c} onClick={() => setForm(f => ({ ...f, category: active ? '' : c }))} style={{ padding: '6px 12px', borderRadius: 20, border: `1.5px solid ${active ? cc : C.border}`, background: active ? cc + '18' : '#fff', color: active ? cc : C.muted, fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>{c}</button>;
            })}
          </div>
        </div>
        <ModalFooter pad={28}>
          <button onClick={onClose} style={{ flex: 1, background: C.bgWarm || '#f7f5f2', color: C.muted, border: 'none', borderRadius: 12, padding: '11px 0', fontWeight: 600, fontSize: 14, cursor: 'pointer' }}>Cancel</button>
          <button onClick={handleSave} style={{ flex: 2, background: C.roseDark, color: '#fff', border: 'none', borderRadius: 12, padding: '11px 0', fontWeight: 700, fontSize: 14, cursor: 'pointer' }}>
            {initial ? 'Save changes' : 'Add link'}
          </button>
        </ModalFooter>
      </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

const COLORS = [C.rose, C.primary, C.sage, C.lavender, C.peach];
function rColor(id, recipients) {
  const idx = recipients ? recipients.findIndex(r => r.id === id) : 0;
  return COLORS[idx % COLORS.length];
}
function apptMs(a) {
  const [y, mo, d] = (a.date || '').split('-').map(Number);
  if (!y) return Infinity;
  const t = a.time || '12:00 AM';
  const match = t.match(/(\d+):(\d+)\s*(AM|PM)/i);
  if (!match) return new Date(y, mo - 1, d, 23, 59).getTime();
  let h = parseInt(match[1]);
  const min = parseInt(match[2]);
  const ampm = match[3].toUpperCase();
  if (ampm === 'PM' && h !== 12) h += 12;
  if (ampm === 'AM' && h === 12) h = 0;
  return new Date(y, mo - 1, d, h, min).getTime();
}
function initials(name) { return name.split(' ').map(n => n[0]).join('').slice(0, 2); }
function RecipientAvatar({ r, col, size = 60, fontSize = 20 }) {
  const br = Math.round(size * 0.22);
  if (r?.photo) {
    return (
      <div style={{ width: size, height: size, borderRadius: br, overflow: 'hidden', flexShrink: 0 }}>
        <img src={r.photo} alt={r.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      </div>
    );
  }
  return (
    <div style={{ width: size, height: size, borderRadius: br, background: col, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize, fontWeight: 800, flexShrink: 0 }}>
      {initials(r?.name || '?')}
    </div>
  );
}
function fmt24(t) {
  if (!t) return '';
  const [h, m] = t.split(':');
  const hour = parseInt(h);
  return `${hour === 0 ? 12 : hour > 12 ? hour - 12 : hour}:${m} ${hour >= 12 ? 'PM' : 'AM'}`;
}

// ─── Common conditions ──────────────────────────────────────────────────────────
const COMMON_CONDITIONS = [
  "Alzheimer's Disease","Anemia","Anxiety Disorder","Arthritis","Asthma",
  "Atrial Fibrillation","Autism Spectrum Disorder","Cancer",
  "Chronic Kidney Disease","Chronic Pain","COPD","Congestive Heart Failure",
  "Coronary Artery Disease","Dementia","Depression","Diabetes (Type 1)",
  "Diabetes (Type 2)","Epilepsy","GERD / Acid Reflux","Glaucoma",
  "Heart Disease","High Cholesterol","Hypertension","Hypothyroidism",
  "Irritable Bowel Syndrome","Liver Disease","Lupus","Macular Degeneration",
  "Memory Loss","Multiple Sclerosis","Neuropathy","Obesity","Osteoarthritis",
  "Osteoporosis","Parkinson's Disease","Peripheral Artery Disease",
  "Post-Stroke Recovery","Rheumatoid Arthritis","Sleep Apnea","Stroke",
  "Thyroid Disease","Vascular Dementia",
];

// ─── Shared UI ──────────────────────────────────────────────────────────────────
function SectionLabel({ children }) {
  return <p style={{ fontSize: 12, fontWeight: 500, color: C.muted, marginBottom: 10 }}>{children}</p>;
}
function Card({ children, style }) {
  return <div style={{ ...card, marginBottom: 16, ...style }}>{children}</div>;
}
function ModalWrap({ onClose, children, maxWidth = 480, dismissable = true }) {
  return (
    <Dialog.Root open={true} onOpenChange={(open) => { if (!open && dismissable) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Backdrop style={{ position: 'fixed', inset: 0, background: 'rgba(38,32,26,0.55)', zIndex: 300 }} />
        <Dialog.Popup style={{ position: 'fixed', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20, zIndex: 301 }}>
          <div style={{ background: '#fff', borderRadius: 20, padding: '32px 32px 0', width: '100%', maxWidth, maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 24px 80px rgba(40,30,20,0.2)' }}>
            {children}
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
function ModalHeader({ title, onClose, dismissable = true }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
      <h2 style={{ fontFamily: serif, fontSize: 22, color: C.text }}>{title}</h2>
      {dismissable && <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: C.muted }}><X size={20} /></button>}
    </div>
  );
}
function ModalActions({ onConfirm, confirmLabel, onClose, danger, confirmDisabled }) {
  return (
    <ModalFooter>
      <button onClick={onConfirm} disabled={confirmDisabled} style={{ flex: 1, background: danger ? C.coral : C.roseDark, color: '#fff', border: 'none', borderRadius: 10, padding: 13, fontSize: 14, fontWeight: 700, cursor: confirmDisabled ? 'not-allowed' : 'pointer', opacity: confirmDisabled ? 0.45 : 1 }}>{confirmLabel}</button>
      <button onClick={onClose} style={{ flex: 1, background: C.bgWarm, color: C.muted, border: 'none', borderRadius: 10, padding: 13, fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>Cancel</button>
    </ModalFooter>
  );
}
const inp = { width: '100%', background: '#f7f7f7', border: `1px solid ${C.border}`, borderRadius: 8, padding: '10px 14px', fontSize: 14, color: C.text, outline: 'none', boxSizing: 'border-box' };
const lbl = (text) => <p style={{ fontSize: 12, fontWeight: 500, color: C.muted, marginBottom: 6 }}>{text}</p>;

// ─── Conditions picker ──────────────────────────────────────────────────────────
function ConditionsPicker({ selected, onChange }) {
  const [query, setQuery] = useState('');
  const [open, setOpen]   = useState(false);
  const ref               = useRef(null);

  useEffect(() => {
    function h(e) { if (ref.current && !ref.current.contains(e.target)) setOpen(false); }
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);

  const trimmed = query.trim();
  const filtered = COMMON_CONDITIONS.filter(c => c.toLowerCase().includes(trimmed.toLowerCase()) && !selected.includes(c));
  const canAdd = trimmed.length > 1 && !COMMON_CONDITIONS.some(c => c.toLowerCase() === trimmed.toLowerCase()) && !selected.includes(trimmed);

  function toggle(c) { onChange(selected.includes(c) ? selected.filter(x => x !== c) : [...selected, c]); }
  function addCustom() { onChange([...selected, trimmed]); setQuery(''); }

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      {selected.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
          {selected.map(c => (
            <span key={c} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, background: C.roseLight, border: `1px solid ${C.rose}40`, borderRadius: 20, padding: '4px 10px 4px 12px', fontSize: 12, fontWeight: 600, color: C.roseDark }}>
              {c}
              <button onClick={() => toggle(c)} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, display: 'flex', alignItems: 'center', color: C.roseDark, opacity: 0.6 }}><X size={12} /></button>
            </span>
          ))}
        </div>
      )}
      <div style={{ position: 'relative' }}>
        <Search size={14} color={C.mutedLight} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
        <input value={query} onChange={e => { setQuery(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); if (canAdd) addCustom(); else if (filtered[0]) { toggle(filtered[0]); setQuery(''); } } if (e.key === 'Escape') setOpen(false); }}
          placeholder="Search conditions…" style={{ ...inp, paddingLeft: 34 }} />
      </div>
      {open && (filtered.length > 0 || canAdd) && (
        <div style={{ position: 'absolute', top: 'calc(100% + 4px)', left: 0, right: 0, background: '#fff', border: `1px solid ${C.border}`, borderRadius: 12, boxShadow: '0 8px 32px rgba(40,30,20,0.12)', zIndex: 400, maxHeight: 220, overflowY: 'auto' }}>
          {filtered.map(c => (
            <button key={c} onMouseDown={e => { e.preventDefault(); toggle(c); setQuery(''); }}
              style={{ width: '100%', background: 'none', border: 'none', padding: '10px 14px', textAlign: 'left', fontSize: 14, color: C.text, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}
              onMouseEnter={e => e.currentTarget.style.background = C.bgWarm} onMouseLeave={e => e.currentTarget.style.background = 'none'}>
              {c}{selected.includes(c) && <Check size={14} color={C.sage} />}
            </button>
          ))}
          {canAdd && (
            <button onMouseDown={e => { e.preventDefault(); addCustom(); }}
              style={{ width: '100%', background: 'none', border: 'none', padding: '10px 14px', textAlign: 'left', fontSize: 14, color: C.roseDark, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}
              onMouseEnter={e => e.currentTarget.style.background = C.roseLight} onMouseLeave={e => e.currentTarget.style.background = 'none'}>
              <Plus size={14} /> Add "{trimmed}"
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Allergies picker ───────────────────────────────────────────────────────────
function AllergiesPicker({ selected, onChange }) {
  const [input, setInput] = useState('');
  function add() {
    const v = input.trim();
    if (!v || selected.includes(v)) { setInput(''); return; }
    onChange([...selected, v]);
    setInput('');
  }
  return (
    <div>
      {selected.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
          {selected.map(a => (
            <span key={a} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, background: '#fff3e0', border: '1px solid #f0a04040', borderRadius: 20, padding: '4px 10px 4px 12px', fontSize: 12, fontWeight: 600, color: '#b05a00' }}>
              {a}
              <button onClick={() => onChange(selected.filter(x => x !== a))} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, display: 'flex', alignItems: 'center', color: '#b05a00', opacity: 0.6 }}><X size={12} /></button>
            </span>
          ))}
        </div>
      )}
      {/* Input and button share one outline so the button clearly belongs to the field */}
      <div style={{ display: 'flex', alignItems: 'stretch', border: `1px solid ${C.border}`, borderRadius: 8, background: '#f7f7f7', overflow: 'hidden' }}>
        <input value={input} onChange={e => setInput(e.target.value)} aria-label="Allergy to add"
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }}
          placeholder="e.g. Penicillin" style={{ ...inp, flex: 1, border: 'none', borderRadius: 0, background: 'transparent' }} />
        <button type="button" onClick={add} disabled={!input.trim()}
          style={{ display: 'flex', alignItems: 'center', gap: 5, border: 'none', borderLeft: `1px solid ${C.border}`, padding: '0 14px', fontSize: 13, fontWeight: 700, whiteSpace: 'nowrap',
            background: input.trim() ? C.roseDark : '#efeae6', color: input.trim() ? '#fff' : C.mutedLight, cursor: input.trim() ? 'pointer' : 'default', transition: 'background 0.15s' }}>
          <Plus size={13} /> Add allergy
        </button>
      </div>
      <p style={{ fontSize: 11, color: C.mutedLight, marginTop: 5 }}>Press Enter or tap Add allergy after each one.</p>
    </div>
  );
}

// ─── Medication name lookahead input ────────────────────────────────────────────
function MedNameInput({ value, onChange, customMeds, onAddCustomMed }) {
  const [open, setOpen]           = useState(false);
  const [rxResults, setRxResults] = useState([]);   // RxNorm fallback results
  const [rxLoading, setRxLoading] = useState(false);
  const rxTimer                   = useRef(null);
  const ref                       = useRef(null);

  useEffect(() => {
    function h(e) { if (ref.current && !ref.current.contains(e.target)) setOpen(false); }
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);

  const trimmed  = value.trim();
  const allMeds  = [...COMMON_MEDICATIONS, ...customMeds.filter(m => !COMMON_MEDICATIONS.includes(m))];
  // Show full list on empty focus; filter when typing
  const localHits = trimmed.length === 0
    ? allMeds.slice(0, 12)
    : allMeds.filter(m => m.toLowerCase().includes(trimmed.toLowerCase())).slice(0, 10);
  const isCustom = trimmed.length > 1
    && !COMMON_MEDICATIONS.some(m => m.toLowerCase() === trimmed.toLowerCase())
    && !customMeds.some(m => m.toLowerCase() === trimmed.toLowerCase());

  // Fetch RxNorm when local list has fewer than 3 hits and query is long enough
  useEffect(() => {
    clearTimeout(rxTimer.current);
    if (trimmed.length < 3 || localHits.length >= 3) { setRxResults([]); return; }
    rxTimer.current = setTimeout(async () => {
      setRxLoading(true);
      try {
        const res  = await fetch(`https://rxnav.nlm.nih.gov/REST/drugs.json?name=${encodeURIComponent(trimmed)}`);
        const json = await res.json();
        const names = (json.drugGroup?.conceptGroup || [])
          .flatMap(g => g.conceptProperties || [])
          .map(p => p.name)
          .filter(n => n && !allMeds.some(m => m.toLowerCase() === n.toLowerCase()))
          .slice(0, 6);
        setRxResults(names);
      } catch { setRxResults([]); }
      setRxLoading(false);
    }, 350);
    return () => clearTimeout(rxTimer.current);
  }, [trimmed]);

  function pick(name) { onChange(name); setRxResults([]); setOpen(false); }
  function addCustom() { onAddCustomMed(trimmed); onChange(trimmed); setRxResults([]); setOpen(false); }

  const showDropdown = open && (localHits.length > 0 || rxResults.length > 0 || rxLoading || isCustom);

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <div style={{ position: 'relative' }}>
        <Search size={14} color={C.mutedLight} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
        <input
          value={value}
          onChange={e => { onChange(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onKeyDown={e => {
            if (e.key === 'Enter') { e.preventDefault(); if (localHits[0] && !isCustom) pick(localHits[0]); else if (isCustom) addCustom(); }
            if (e.key === 'Escape') setOpen(false);
          }}
          placeholder="Search medications…"
          style={{ ...inp, fontSize: 13, padding: '8px 12px 8px 32px' }}
          autoFocus
        />
      </div>
      {showDropdown && (
        <div style={{ position: 'absolute', top: 'calc(100% + 4px)', left: 0, right: 0, background: '#fff', border: `1px solid ${C.border}`, borderRadius: 12, boxShadow: '0 8px 32px rgba(40,30,20,0.12)', zIndex: 500, maxHeight: 260, overflowY: 'auto' }}>
          {trimmed.length === 0 && (
            <p style={{ fontSize: 12, fontWeight: 500, color: C.muted, padding: '8px 14px 4px' }}>Common medications</p>
          )}
          {localHits.map(m => (
            <button key={m} onMouseDown={e => { e.preventDefault(); pick(m); }}
              style={{ width: '100%', background: 'none', border: 'none', padding: '9px 14px', textAlign: 'left', fontSize: 13, color: C.text, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}
              onMouseEnter={e => e.currentTarget.style.background = C.bgWarm}
              onMouseLeave={e => e.currentTarget.style.background = 'none'}>
              {m}
              {customMeds.includes(m) && <span style={{ fontSize: 10, color: C.mutedLight, fontWeight: 600 }}>SAVED</span>}
            </button>
          ))}
          {/* RxNorm results */}
          {rxLoading && (
            <p style={{ fontSize: 12, color: C.mutedLight, padding: '8px 14px', fontStyle: 'italic' }}>Searching drug database…</p>
          )}
          {rxResults.length > 0 && (
            <>
              <p style={{ fontSize: 12, fontWeight: 500, color: C.muted, padding: '8px 14px 4px' }}>From RxNorm database</p>
              {rxResults.map(m => (
                <button key={m} onMouseDown={e => { e.preventDefault(); pick(m); }}
                  style={{ width: '100%', background: 'none', border: 'none', padding: '9px 14px', textAlign: 'left', fontSize: 13, color: C.text, cursor: 'pointer' }}
                  onMouseEnter={e => e.currentTarget.style.background = C.bgWarm}
                  onMouseLeave={e => e.currentTarget.style.background = 'none'}>
                  {m}
                </button>
              ))}
            </>
          )}
          {isCustom && (
            <button onMouseDown={e => { e.preventDefault(); addCustom(); }}
              style={{ width: '100%', background: 'none', border: 'none', padding: '9px 14px', textAlign: 'left', fontSize: 13, color: C.roseDark, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}
              onMouseEnter={e => e.currentTarget.style.background = C.roseLight}
              onMouseLeave={e => e.currentTarget.style.background = 'none'}>
              <Plus size={13} /> Add "{trimmed}" as custom medication
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Medication editor ──────────────────────────────────────────────────────────
// Same fields as the mobile app: name, dosage, frequency, times, prescriber,
// refill date, notes and whether it is currently being taken.
function useCustomMeds() {
  const { user } = useAuth();
  const [customMeds, setCustomMeds] = useState([]);
  useEffect(() => {
    if (!user) return;
    getDoc(doc(db, 'users', user.uid)).then(snap => {
      if (snap.exists()) setCustomMeds(snap.data().customMedications || []);
    }).catch(() => {});
  }, [user]);
  async function addCustomMed(name) {
    if (!user || customMeds.includes(name)) return;
    const updated = [...customMeds, name];
    setCustomMeds(updated);
    try { await updateDoc(doc(db, 'users', user.uid), { customMedications: updated }); }
    catch (e) { console.error('Failed to save custom medication:', e); }
  }
  return { customMeds, addCustomMed };
}

function MedicationModal({ initial, onSave, onDelete, onClose }) {
  const { customMeds, addCustomMed } = useCustomMeds();
  const [form, setForm] = useState({
    name: '', dosage: '', frequency: 'Once daily', times: ['8:00 AM'],
    prescribingDoctor: '', refillDate: '', notes: '', active: true,
    ...(initial || {}),
  });
  const [saving, setSaving] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const times = form.times || [];
  const { errors, check } = useFieldErrors(sub => ({ name: requiredError(form.name, 'Medication name', sub) }));
  const freqOptions = MED_FREQUENCIES.includes(form.frequency) || !form.frequency ? MED_FREQUENCIES : [form.frequency, ...MED_FREQUENCIES];

  async function save() {
    if (!check()) return;
    setSaving(true);
    const { id: _id, legacy: _l, recipientId: _r, ...fields } = form;
    await onSave({
      ...fields,
      name: form.name.trim(), dosage: form.dosage.trim(), prescribingDoctor: form.prescribingDoctor.trim(), notes: form.notes.trim(),
      times: times.filter(Boolean),
    });
    setSaving(false);
  }

  return (
    <ModalWrap onClose={onClose} maxWidth={500} dismissable={false}>
      <ModalHeader title={initial ? 'Edit medication' : 'Add medication'} onClose={onClose} dismissable={false} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div>{lbl('Medication name *')}
          <MedNameInput value={form.name} onChange={v => set('name', v)} customMeds={customMeds} onAddCustomMed={addCustomMed} />
          <FieldError msg={errors.name} />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div>{lbl('Dosage')}<input value={form.dosage} onChange={e => set('dosage', e.target.value)} placeholder="e.g. 500mg" style={inp} /></div>
          <div>{lbl('Frequency')}
            <select value={form.frequency || ''} onChange={e => set('frequency', e.target.value)} style={{ ...inp, cursor: 'pointer' }}>
              {!form.frequency && <option value="">Not specified</option>}
              {freqOptions.map(f => <option key={f} value={f}>{f}</option>)}
            </select>
          </div>
        </div>
        <div>{lbl('Time(s) of day')}
          {times.length === 0 && <p style={{ fontSize: 12, color: C.mutedLight, marginBottom: 6 }}>No time set</p>}
          {times.map((t, i) => (
            <div key={i} style={{ display: 'flex', gap: 8, marginBottom: 8, alignItems: 'center' }}>
              <input type="time" value={to24h(t)} onChange={e => set('times', times.map((x, j) => j === i ? from24h(e.target.value) : x))} style={{ ...inp, flex: 1 }} />
              <button type="button" onClick={() => set('times', times.filter((_, j) => j !== i))} aria-label="Remove time" style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 4, color: C.coral }}><X size={14} /></button>
            </div>
          ))}
          {times.length < 4 && (
            <button type="button" onClick={() => set('times', [...times, '8:00 AM'])}
              style={{ display: 'flex', alignItems: 'center', gap: 4, background: 'none', border: `1px dashed ${C.border}`, borderRadius: 10, padding: '6px 12px', color: C.mutedLight, fontSize: 12, cursor: 'pointer' }}>
              <Plus size={12} /> Add a time
            </button>
          )}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div>{lbl('Prescribing doctor')}<input value={form.prescribingDoctor} onChange={e => set('prescribingDoctor', e.target.value)} placeholder="e.g. Dr. Kim" style={inp} /></div>
          <div>{lbl('Refill date')}<input type="date" value={form.refillDate} onChange={e => set('refillDate', e.target.value)} style={inp} /></div>
        </div>
        <div>{lbl('Notes')}<textarea value={form.notes} onChange={e => set('notes', e.target.value)} rows={2} placeholder="e.g. Take with food" style={{ ...inp, resize: 'vertical', lineHeight: 1.6 }} /></div>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: C.text, cursor: 'pointer' }}>
          <input type="checkbox" checked={form.active !== false} onChange={e => set('active', e.target.checked)} style={{ accentColor: C.roseDark }} />
          Currently taking this medication
        </label>
        {initial && onDelete && (
          <div style={{ paddingBottom: 6 }}>
            {!confirmDel
              ? <button type="button" onClick={() => setConfirmDel(true)} style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 'none', fontSize: 13, fontWeight: 600, color: C.coral, cursor: 'pointer', padding: 0 }}><Trash2 size={14} /> Remove this medication</button>
              : <button type="button" onClick={onDelete} style={{ background: C.coral, color: '#fff', border: 'none', borderRadius: 8, padding: '8px 14px', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>Yes, remove it permanently</button>}
          </div>
        )}
      </div>
      <ModalActions onConfirm={save} confirmLabel={saving ? 'Saving…' : initial ? 'Save changes' : 'Add medication'} confirmDisabled={saving} onClose={onClose} />
    </ModalWrap>
  );
}

// ─── "Why does Aiden need this information?" ────────────────────────────────────
function WhyWeAsk() {
  return (
    <Popover.Root>
      <Popover.Trigger type="button" aria-label="Why does Aiden need this information?" style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 6, display: 'flex', color: C.muted }}>
        <Info size={16} />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="start" sideOffset={4} collisionPadding={16} style={{ zIndex: 310 }}>
          <Popover.Popup style={{ background: '#fff', borderRadius: 14, padding: 16, width: 280, maxWidth: 'calc(100vw - 32px)', boxSizing: 'border-box', boxShadow: '0 8px 32px rgba(40,30,20,0.2)', outline: 'none' }}>
            <Popover.Title style={{ fontSize: 14, fontWeight: 700, color: C.text, margin: '0 0 6px' }}>Why does Aiden need this information?</Popover.Title>
            <Popover.Description style={{ fontSize: 13, color: C.muted, lineHeight: 1.5, margin: 0 }}>Aiden never sells this information. It&apos;s used to help identify relevant local help, transportation and other services. If you use Ask Aiden or care guidance, only the state is shared with the AI service, so the answers fit where the person you care for lives.</Popover.Description>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

// ─── Pieces of the recipient forms ──────────────────────────────────────────────
function PhotoPicker({ photo, uploading, error, onPick }) {
  const inputRef = useRef(null);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, marginBottom: 20 }}>
      <input ref={inputRef} type="file" accept={PHOTO_TYPES.join(',')} aria-label="Photo" style={{ display: 'none' }}
        onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onPick(f); }} />
      <button type="button" onClick={() => inputRef.current?.click()} disabled={uploading} aria-label={photo ? 'Change photo' : 'Add photo'}
        style={{ position: 'relative', width: 80, height: 80, borderRadius: 18, overflow: 'hidden', background: C.bgWarm, border: `2px dashed ${C.border}`, cursor: uploading ? 'default' : 'pointer', padding: 0, flexShrink: 0 }}>
        {photo
          ? <img src={photo} alt="Profile" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          : <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
              <ImageIcon size={22} color={C.muted} />
              <span style={{ fontSize: 11, color: C.muted, fontWeight: 600 }}>Add photo</span>
            </div>
        }
        {uploading && (
          <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <span style={{ fontSize: 11, color: '#fff', fontWeight: 700 }}>Uploading…</span>
          </div>
        )}
      </button>
      <p style={{ fontSize: 12, color: C.muted, textAlign: 'center', lineHeight: 1.5 }}>JPG, PNG, WebP or GIF · Max 20 MB</p>
      <FieldError msg={error} style={{ textAlign: 'center' }} />
    </div>
  );
}

function EmergencyContactFields({ contacts, onChange, errors }) {
  const { org } = useAuth();
  const rows = contacts.length ? contacts : [BLANK_CONTACT];
  const set = (i, f, v) => onChange(rows.map((c, x) => x === i ? { ...c, [f]: v } : c));
  return (
    <section aria-labelledby="emergency-title" style={{ borderRadius: 14, padding: 16, boxShadow: cardOutline(), display: 'flex', flexDirection: 'column', gap: 16 }}>
      <h3 id="emergency-title" style={{ fontSize: 14, fontWeight: 700, color: C.text, margin: 0 }}>Emergency contact{rows.length > 1 ? 's' : ''}</h3>
      {org && <p style={{ fontSize: 13, color: C.muted, margin: '-8px 0 0' }}>The first contact shows on the resident's card as their family contact.</p>}
      {rows.map((c, i) => {
        const n = rows.length > 1 ? ` ${i + 1}` : '';
        const nameError = errors[`contact${i}name`], phoneErr = errors[`contact${i}phone`];
        return (
          <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>{lbl(`Name${n}`)}<input aria-label={`Emergency contact name${n}`} value={c.name || ''} onChange={e => set(i, 'name', e.target.value)} placeholder="Susan Chen" style={{ ...inp, ...errBorder(nameError) }} /><FieldError msg={nameError} /></div>
            <div style={{ ...pair, gridTemplateColumns: 'var(--form-cols)' }}>
              <div>{lbl('Relationship')}<input aria-label={`Emergency contact relationship${n}`} value={c.relationship || ''} onChange={e => set(i, 'relationship', e.target.value)} placeholder="Daughter" style={inp} /></div>
              <div>{lbl('Phone')}<input type="tel" aria-label={`Emergency contact phone${n}`} value={c.phone || ''} onChange={e => set(i, 'phone', e.target.value)} placeholder="(555) 123-4567" style={{ ...inp, ...errBorder(phoneErr) }} /><FieldError msg={phoneErr} /></div>
            </div>
            {rows.length > 1 && (
              <button type="button" onClick={() => onChange(rows.filter((_, x) => x !== i))} style={{ ...textButton, color: C.muted }}><Trash2 size={13} /> Remove contact{n}</button>
            )}
          </div>
        );
      })}
      <button type="button" onClick={() => onChange([...rows, { ...BLANK_CONTACT }])} style={textButton}><Plus size={13} /> Add another contact</button>
    </section>
  );
}
const textButton = { alignSelf: 'flex-start', display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 'none', padding: '4px 0', fontSize: 13, fontWeight: 600, color: C.roseDark, cursor: 'pointer' };

function InsurancePicker({ selected, onChange }) {
  const [custom, setCustom] = useState('');
  const other = selected.filter(p => !INSURANCE_INFO[p]);
  function add() {
    const name = custom.trim();
    if (name && !selected.includes(name)) onChange([...selected, name]);
    setCustom('');
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <ChoiceChips label="Insurance" selected={selected} onChange={onChange}
        options={[...Object.entries(INSURANCE_INFO).map(([k, info]) => [k, info.shortName]), ...other.map(p => [p, p])]} />
      <div style={{ display: 'flex', gap: 8 }}>
        <input aria-label="Other insurance plan" value={custom} onChange={e => setCustom(e.target.value)} onBlur={add}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} placeholder="Other plan name…" style={inp} />
        <button type="button" onClick={add} style={{ background: C.bgWarm, color: C.text, border: 'none', borderRadius: 8, padding: '0 16px', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>Add</button>
      </div>
    </div>
  );
}

// ─── Shared recipient form ──────────────────────────────────────────────────────
// Fields sit side by side where there's room and stack on phones
const pair = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: 12, alignItems: 'start' };
// `adding` holds what the add form also asks for: { doctors, orgMembers }. Once
// someone is added, those are edited in their own places on the profile.
function RecipientForm({ values, onChange, errors = {}, adding = null }) {
  const { org } = useAuth();
  const physicianList = useId();
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'var(--form-cols)', gap: 12 }}>
        <div>{lbl('Full name *')}<input value={values.name} onChange={e => onChange('name', e.target.value)} placeholder="Margaret Chen" style={{ ...inp, ...errBorder(errors.name) }} /><FieldError msg={errors.name} /></div>
        <div>{lbl('Nickname')}<input value={values.nickname} onChange={e => onChange('nickname', e.target.value)} placeholder="Mom" style={inp} /></div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'var(--form-cols)', gap: 12, alignItems: 'start' }}>
        <div>{lbl('Date of birth *')}<input type="date" aria-label="Date of birth" aria-required="true" value={values.birthdate} onChange={e => onChange('birthdate', e.target.value)} max={todayISO()} style={{ ...inp, ...errBorder(errors.birthdate) }} /><FieldError msg={errors.birthdate} /></div>
        <div>{lbl('Sex *')}
          <select aria-label="Sex" aria-required="true" value={values.sex} onChange={e => onChange('sex', e.target.value)} style={{ ...inp, color: values.sex ? C.text : C.mutedLight, cursor: 'pointer', ...errBorder(errors.sex) }}>
            <option value="">Select</option>
            {SEX_OPTIONS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
          <FieldError msg={errors.sex} />
        </div>
        <div>{lbl('Relationship')}<input value={values.relationship} onChange={e => onChange('relationship', e.target.value)} placeholder={org ? 'Resident' : 'Parent, Sibling…'} style={inp} /></div>
        {org && <div>{lbl('Room number')}<input aria-label="Room number" value={values.room} onChange={e => onChange('room', e.target.value)} placeholder="104" style={inp} /></div>}
        {adding && (
          <div style={org ? { gridColumn: '1 / -1' } : undefined}>{lbl('Primary physician')}
            <input aria-label="Primary physician" list={physicianList} value={values.physician} onChange={e => onChange('physician', e.target.value)} placeholder="Dr. Sarah Kim" style={inp} />
            <datalist id={physicianList}>{adding.doctors.map(d => <option key={d.id} value={d.name} />)}</datalist>
          </div>
        )}
      </div>
      {org && (
        <div>{lbl('Care level (choose all that apply)')}
          <ChoiceChips label="Care level" selected={values.careLevels} onChange={v => onChange('careLevels', v)} options={CARE_LEVELS.map(l => [l.id, l.label])} />
        </div>
      )}
      <section aria-labelledby="recipient-info-title" style={{ borderRadius: 14, padding: 16, boxShadow: cardOutline(), display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          <h3 id="recipient-info-title" style={{ fontSize: 14, fontWeight: 700, color: C.text, margin: 0 }}>Recipient information</h3>
          <WhyWeAsk />
        </div>
        <div style={{ ...pair, gridTemplateColumns: 'var(--form-cols)' }}>
          <div>{lbl('Email')}<input type="email" aria-label="Email" value={values.email} onChange={e => onChange('email', e.target.value)} placeholder="email@example.com" style={{ ...inp, ...errBorder(errors.email) }} /><FieldError msg={errors.email} /></div>
          <div>{lbl('Phone')}<input type="tel" aria-label="Phone" value={values.phone} onChange={e => onChange('phone', e.target.value)} placeholder="(555) 123-4567" style={{ ...inp, ...errBorder(errors.phone) }} /><FieldError msg={errors.phone} /></div>
        </div>
        <div>{lbl('Street address')}<input aria-label="Street address" value={values.street} onChange={e => onChange('street', e.target.value)} placeholder="123 Main St, Apt 4" style={inp} /></div>
        <div className="form-city" style={pair}>
          <div>{lbl('City')}<input aria-label="City" value={values.city} onChange={e => onChange('city', e.target.value)} placeholder="Salt Lake City" style={inp} /></div>
          <div>{lbl('State')}
            <select aria-label="State" value={values.state} onChange={e => onChange('state', e.target.value)} style={{ ...inp, color: values.state ? C.text : C.mutedLight, cursor: 'pointer' }}>
              <option value="">Select</option>
              {US_STATES.map(st => <option key={st.code} value={st.code}>{st.name}</option>)}
            </select>
          </div>
          <div>{lbl('Zip code')}<input aria-label="Zip code" inputMode="numeric" maxLength={10} value={values.zip} onChange={e => onChange('zip', e.target.value)} placeholder="84101" style={{ ...inp, ...errBorder(errors.zip) }} /><FieldError msg={errors.zip} /></div>
        </div>
      </section>
      <EmergencyContactFields contacts={values.emergencyContacts} onChange={v => onChange('emergencyContacts', v)} errors={errors} />
      <div>{lbl('Conditions')}<ConditionsPicker selected={values.conditions} onChange={v => onChange('conditions', v)} /></div>
      <div>{lbl('Allergies')}<AllergiesPicker selected={values.allergies || []} onChange={v => onChange('allergies', v)} /></div>
      {adding && <div>{lbl('Insurance')}<InsurancePicker selected={values.insurancePlans} onChange={v => onChange('insurancePlans', v)} /></div>}
      {adding?.orgMembers.length > 0 && (
        <div>{lbl('Assigned caregivers')}
          <ChoiceChips label="Assigned caregivers" selected={values.assignedTo} onChange={v => onChange('assignedTo', v)}
            options={adding.orgMembers.map(m => [m.uid, m.name || m.email])} />
        </div>
      )}
      <div>{lbl('Notes')}<textarea value={values.notes} onChange={e => onChange('notes', e.target.value)} placeholder="Anything important to remember…" rows={3} style={{ ...inp, resize: 'vertical', lineHeight: 1.6 }} /></div>
    </div>
  );
}

// ─── Add Recipient Modal ────────────────────────────────────────────────────────
// onAdd(record, { physician, photo }) resolves to the new id, or false if it wasn't saved
export function AddRecipientModal({ onClose, onAdd, doctors = [], orgMembers = [], orgRole = null }) {
  const { org } = useAuth();
  const [form, setForm] = useState({ name: '', nickname: '', birthdate: '', sex: '', relationship: '', room: '', careLevels: [], physician: '', email: '', phone: '', street: '', city: '', state: '', zip: '', emergencyContacts: [{ ...BLANK_CONTACT }], conditions: [], allergies: [], insurancePlans: [], assignedTo: [], notes: '' });
  const [photo, setPhoto] = useState(null); // { file, preview }
  const [photoProblem, setPhotoProblem] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveProblem, setSaveProblem] = useState('');
  const canAssign = org && ['owner', 'admin'].includes(orgRole);
  function set(f, v) { setForm(p => ({ ...p, [f]: v })); }
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.preview); }, [photo]);
  const { errors, check } = useFieldErrors(sub => ({
    name:  requiredError(form.name, 'Full name', sub),
    birthdate: dobError(form.birthdate, sub),
    sex:   sexError(form.sex, sub),
    email: emailError(form.email, sub),
    phone: phoneError(form.phone, sub),
    zip:   zipError(form.zip, sub),
    ...contactErrors(form.emergencyContacts, sub),
  }));
  function pickPhoto(file) {
    const problem = photoError(file);
    setPhotoProblem(problem);
    if (!problem) setPhoto({ file, preview: URL.createObjectURL(file) });
  }
  async function handleAdd() {
    if (saving || !check()) return;
    const contacts = cleanContacts(form.emergencyContacts);
    const room = form.room.trim();
    setSaving(true);
    setSaveProblem('');
    const saved = await onAdd({
      name: form.name.trim(), nickname: form.nickname.trim() || form.name.trim().split(' ')[0], birthdate: form.birthdate, sex: form.sex,
      relationship: form.relationship.trim() || (org ? 'Resident' : 'Family'), email: form.email.trim(), phone: form.phone.trim(), ...addressRecord(form),
      photo: null, conditions: form.conditions, allergies: form.allergies, insurancePlans: form.insurancePlans, notes: form.notes.trim(), importantNumbers: [],
      ...(room && { room }), ...(form.careLevels.length && { careLevels: form.careLevels }), ...(contacts.length && { emergencyContacts: contacts }), ...(form.assignedTo.length && { assignedTo: form.assignedTo }),
    }, { physician: form.physician, photo: photo?.file || null });
    if (saved) { onClose(); return; }
    setSaving(false);
    setSaveProblem("This wasn't saved. Your details are still here, so please try again.");
  }
  return (
    <ModalWrap onClose={onClose} maxWidth={550} dismissable={false}>
      <ModalHeader title={org ? 'Add resident' : 'Add care recipient'} onClose={onClose} dismissable={false} />
      <PhotoPicker photo={photo?.preview} error={photoProblem} onPick={pickPhoto} />
      <RecipientForm values={form} onChange={set} errors={errors} adding={{ doctors, orgMembers: canAssign ? orgMembers : [] }} />
      <FieldError msg={saveProblem} style={{ marginTop: 16 }} />
      <ModalActions onConfirm={handleAdd} confirmDisabled={saving} confirmLabel={saving ? 'Saving…' : org ? 'Add resident' : 'Add recipient'} onClose={onClose} />
    </ModalWrap>
  );
}

// ─── Edit Recipient Modal ───────────────────────────────────────────────────────
function EditRecipientModal({ recipient, onClose, onSave, onDelete }) {
  const { user, org } = useAuth();
  const [form, setForm] = useState({
    name: recipient.name, nickname: recipient.nickname, birthdate: recipient.birthdate || '', sex: recipient.sex || '',
    relationship: recipient.relationship, email: recipient.email || '', phone: recipient.phone || '',
    ...addressParts(recipient),
    room: recipient.room || '',
    careLevels: recipient.careLevels || [],
    emergencyContacts: recipient.emergencyContacts?.length ? recipient.emergencyContacts : [{ ...BLANK_CONTACT }],
    conditions: [...recipient.conditions],
    allergies: [...(recipient.allergies || [])],
    notes: recipient.notes,
    photo: recipient.photo || null,
  });
  const [photoUploading, setPhotoUploading] = useState(false);
  const [error, setError] = useState(''); // photo upload errors
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  function set(f, v) { setForm(p => ({ ...p, [f]: v })); }
  const { errors, check } = useFieldErrors(sub => ({
    name:  requiredError(form.name, 'Full name', sub),
    birthdate: dobError(form.birthdate, sub),
    sex:   sexError(form.sex, sub),
    email: emailError(form.email, sub),
    phone: phoneError(form.phone, sub),
    zip:   zipError(form.zip, sub),
    ...contactErrors(form.emergencyContacts, sub),
  }));

  async function handlePhoto(file) {
    if (!user) return;
    const problem = photoError(file);
    if (problem) { setError(problem); return; }
    setError('');
    setPhotoUploading(true);
    try {
      const url = await uploadRecipientPhoto(user.uid, org?.id, recipient.id, file);
      set('photo', url);
    } catch { setError('Photo upload failed — please try again.'); }
    finally { setPhotoUploading(false); }
  }

  function handleSave() {
    if (!check()) return;
    const address = addressRecord(form);
    const updated = { ...recipient, name: form.name.trim(), nickname: form.nickname.trim() || form.name.split(' ')[0], birthdate: form.birthdate, sex: form.sex, relationship: form.relationship.trim() || (org ? 'Resident' : 'Family'), email: form.email.trim(), phone: form.phone.trim(), ...address, conditions: form.conditions, allergies: form.allergies, notes: form.notes.trim(), photo: form.photo, room: form.room.trim(), ...(org && { careLevels: form.careLevels }), emergencyContacts: cleanContacts(form.emergencyContacts) };
    // Field names only, never values ('' and missing both mean "not set")
    const fieldsChanged = ['name', 'nickname', 'birthdate', 'sex', 'relationship', 'email', 'phone', ...Object.keys(address), 'conditions', 'allergies', 'notes', 'photo', 'room', 'careLevels', 'emergencyContacts']
      .filter(k => JSON.stringify(updated[k] || null) !== JSON.stringify(recipient[k] || null));
    pendo.track('care_recipient_updated', {
      recipient_id: recipient.id,
      fields_changed: fieldsChanged,
      conditions_count: form.conditions.length,
      guidance_conditions_count: form.conditions.filter(c => CAREGIVING_RECS[c]).length,
      allergies_count: form.allergies.length,
    });
    onSave(updated);
    onClose();
  }
  return (
    <ModalWrap onClose={onClose} maxWidth={550} dismissable={false}>
      <ModalHeader title={`Edit ${recipient.nickname || recipient.name.split(' ')[0]}'s profile`} onClose={onClose} dismissable={false} />
      <PhotoPicker photo={form.photo} uploading={photoUploading} error={error} onPick={handlePhoto} />
      <RecipientForm values={form} onChange={set} errors={errors} />
      {onDelete && (
        <div style={{ marginTop: 20, paddingBottom: 16, borderBottom: `1px solid ${C.border}` }}>
          <button onClick={() => setShowDeleteConfirm(true)} style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 'none', fontSize: 13, fontWeight: 600, color: C.coral, cursor: 'pointer', padding: 0 }}>
            <Trash2 size={14} /> Remove {recipient.nickname || recipient.name.split(' ')[0]} from Aiden
          </button>
        </div>
      )}
      <ModalActions onConfirm={handleSave} confirmLabel="Save changes" onClose={onClose} />
      {showDeleteConfirm && (
        <DeleteConfirmModal
          recipient={recipient}
          onClose={() => setShowDeleteConfirm(false)}
          onDelete={id => { onDelete(id); onClose(); }}
        />
      )}
    </ModalWrap>
  );
}

// ─── Delete Confirm Modal ───────────────────────────────────────────────────────
function DeleteConfirmModal({ recipient, onClose, onDelete }) {
  const { org } = useAuth();
  const [typed, setTyped] = useState('');
  const firstName = recipient.name.split(' ')[0];
  const confirmed = typed.trim().toLowerCase() === recipient.name.trim().toLowerCase();
  return (
    <ModalWrap onClose={onClose} maxWidth={440}>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 10, marginBottom: 24 }}>
        <div style={{ width: 56, height: 56, borderRadius: '50%', background: '#fdf0f0', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <AlertTriangle size={26} color={C.coral} />
        </div>
        <h2 style={{ fontFamily: serif, fontSize: 22, color: C.text }}>Remove {firstName}?</h2>
        <p style={{ fontSize: 14, color: C.muted, lineHeight: 1.65, maxWidth: 360 }}>
          This will permanently delete <strong>{recipient.name}</strong> and <strong>all</strong> of their information: appointments, medications, insurance, documents, and history. Care team members who also look after someone else stay. {org && 'So do handoff notes, to-dos, and staff chats, which are your work records. '}<strong>This cannot be undone.</strong>
        </p>
      </div>
      <div style={{ marginBottom: 20 }}>
        <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: C.text, marginBottom: 6 }}>
          Type <strong>{recipient.name}</strong> to confirm
        </label>
        <input
          value={typed}
          onChange={e => setTyped(e.target.value)}
          placeholder={recipient.name}
          autoFocus
          style={{ width: '100%', boxSizing: 'border-box', border: `1.5px solid ${confirmed ? '#5a9a6a' : C.border}`, borderRadius: 10, padding: '10px 12px', fontSize: 14, outline: 'none', background: confirmed ? '#f0f7f2' : '#fff', color: C.text, transition: 'border-color 0.15s, background 0.15s' }}
        />
      </div>
      <ModalActions
        onConfirm={() => { if (confirmed) { onDelete(recipient.id); onClose(); } }}
        confirmLabel="Permanently remove"
        onClose={onClose}
        danger
        confirmDisabled={!confirmed}
      />
    </ModalWrap>
  );
}

// ─── Add Care Team Member Modal ─────────────────────────────────────────────────
// ─── Import Medications Modal ───────────────────────────────────────────────────
function MedicationsDiffModal({ diff, meds, onClose, onApply }) {
  const [accepted,         setAccepted]         = useState(() => new Set(diff.new.map((_, i) => i)));
  const [acceptedChanges,  setAcceptedChanges]  = useState(() => new Set(diff.changed.map((_, i) => i)));
  const [acceptedRemovals, setAcceptedRemovals] = useState(() => new Set());
  const [showUnchanged,    setShowUnchanged]    = useState(false);
  const [editingItem,      setEditingItem]      = useState(null); // { section, index }
  const [editValues,       setEditValues]       = useState({});

  const toggleSet = (setter, i) => setter(prev => { const s = new Set(prev); s.has(i) ? s.delete(i) : s.add(i); return s; });

  function startEdit(section, index, initial) {
    setEditingItem({ section, index });
    setEditValues({ name: initial.name || '', dosage: initial.dosage || '', frequency: initial.frequency || '', instructions: initial.instructions || '' });
  }
  function finishEdit() {
    if (!editingItem) return;
    if (editingItem.section === 'new') {
      diff.new[editingItem.index] = { ...diff.new[editingItem.index], ...editValues };
    } else {
      diff.changed[editingItem.index] = { ...diff.changed[editingItem.index], new: { ...diff.changed[editingItem.index].new, ...editValues } };
    }
    setEditingItem(null);
  }

  const totalChanges = accepted.size + acceptedChanges.size + acceptedRemovals.size;
  const noDiff = !diff.new.length && !diff.changed.length && !diff.removed.length;

  // Match on the full normalised name so "Insulin glargine" can never be applied to
  // "Insulin lispro"; anything we can't match exactly is added as a new medication.
  const findMed = name => meds.find(m => normMedName(m.name) === normMedName(name));
  const fieldsOf = m => {
    const f = {};
    if (m.name?.trim())         f.name = m.name.trim();
    if (m.dosage?.trim())       f.dosage = m.dosage.trim();
    if (m.frequency?.trim())    f.frequency = m.frequency.trim();
    if (m.instructions?.trim()) f.notes = m.instructions.trim();
    return f;
  };

  function handleApply() {
    const ops = { add: [], update: [], deactivate: [] };
    diff.new.forEach((m, i) => { if (accepted.has(i) && !findMed(m.name)) ops.add.push({ ...fieldsOf(m), active: true }); });
    diff.changed.forEach((item, i) => {
      if (!acceptedChanges.has(i)) return;
      const ex = findMed(item.old.name) || findMed(item.new.name);
      if (ex) ops.update.push({ id: ex.id, changes: fieldsOf(item.new) });
      else ops.add.push({ ...fieldsOf(item.new), active: true });
    });
    diff.removed.forEach((m, i) => {
      if (!acceptedRemovals.has(i)) return;
      const ex = findMed(m.name);
      if (ex) ops.deactivate.push(ex.id);
    });
    onApply(ops);
  }

  const secLabel = (txt, color, count) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, marginTop: 16 }}>
      <span style={{ fontSize: 12, fontWeight: 500, color }}>{txt}</span>
      <span style={{ fontSize: 11, fontWeight: 700, background: color + '20', color, borderRadius: 10, padding: '1px 7px' }}>{count}</span>
    </div>
  );

  const editRow = () => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '8px 0' }}>
      {['name','dosage','frequency','instructions'].map(f => (
        <input key={f} value={editValues[f] || ''} onChange={e => setEditValues(p => ({ ...p, [f]: e.target.value }))}
          placeholder={f.charAt(0).toUpperCase() + f.slice(1)}
          style={{ border: `1px solid ${C.border}`, borderRadius: 8, padding: '6px 10px', fontSize: 12, outline: 'none', color: C.text }} />
      ))}
      <button onClick={finishEdit} style={{ alignSelf: 'flex-start', background: C.primary, color: '#fff', border: 'none', borderRadius: 7, padding: '4px 12px', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>Done</button>
    </div>
  );

  return (
    <ModalWrap onClose={onClose} maxWidth={520}>
      <ModalHeader title="Review medication changes" onClose={onClose} />
      {noDiff ? (
        <p style={{ fontSize: 14, color: C.muted, textAlign: 'center', padding: '20px 0' }}>Everything matches — no changes needed.</p>
      ) : (
        <div style={{ maxHeight: 420, overflowY: 'auto', paddingRight: 4 }}>

          {diff.new.length > 0 && (<>
            {secLabel('New medications', '#4caf50', diff.new.length)}
            {diff.new.map((m, i) => (
              <div key={i} style={{ borderLeft: `3px solid #4caf50`, paddingLeft: 10, marginBottom: 6, background: accepted.has(i) ? '#f4faf4' : '#fff', borderRadius: '0 8px 8px 0', padding: '8px 10px 8px 12px' }}>
                {editingItem?.section === 'new' && editingItem.index === i ? editRow() : (
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                    <input type="checkbox" checked={accepted.has(i)} onChange={() => toggleSet(setAccepted, i)} style={{ marginTop: 3, flexShrink: 0 }} />
                    <div style={{ flex: 1 }}>
                      <span style={{ fontSize: 13, fontWeight: 700, color: C.text }}>{m.name}</span>
                      {(m.dosage || m.frequency) && <span style={{ fontSize: 12, color: C.muted, marginLeft: 8 }}>{[m.dosage, m.frequency].filter(Boolean).join(' · ')}</span>}
                      {m.instructions && <p style={{ fontSize: 12, color: C.muted, fontStyle: 'italic', marginTop: 2 }}>{m.instructions}</p>}
                    </div>
                    <button onClick={() => startEdit('new', i, m)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: C.mutedLight, fontSize: 11, fontWeight: 600, flexShrink: 0 }}>Edit</button>
                  </div>
                )}
              </div>
            ))}
          </>)}

          {diff.changed.length > 0 && (<>
            {secLabel('Updated', '#e0883a', diff.changed.length)}
            {diff.changed.map((item, i) => {
              const changedFields = ['dosage','frequency','instructions','name'].filter(f => (item.old[f]||'') !== (item.new[f]||''));
              return (
                <div key={i} style={{ borderLeft: `3px solid #e0883a`, paddingLeft: 10, marginBottom: 6, background: acceptedChanges.has(i) ? '#fffbf4' : '#fff', borderRadius: '0 8px 8px 0', padding: '8px 10px 8px 12px' }}>
                  {editingItem?.section === 'changed' && editingItem.index === i ? editRow() : (
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                      <input type="checkbox" checked={acceptedChanges.has(i)} onChange={() => toggleSet(setAcceptedChanges, i)} style={{ marginTop: 3, flexShrink: 0 }} />
                      <div style={{ flex: 1 }}>
                        <span style={{ fontSize: 13, fontWeight: 700, color: C.text }}>{item.new.name || item.old.name}</span>
                        {changedFields.map(f => (
                          <p key={f} style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>
                            <span style={{ color: '#e0883a', fontWeight: 600 }}>{f}: </span>
                            <span style={{ textDecoration: 'line-through', color: C.mutedLight }}>{item.old[f] || '—'}</span>
                            <span style={{ margin: '0 4px' }}>→</span>
                            <span style={{ color: C.text, fontWeight: 600 }}>{item.new[f] || '—'}</span>
                          </p>
                        ))}
                      </div>
                      <button onClick={() => startEdit('changed', i, item.new)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: C.mutedLight, fontSize: 11, fontWeight: 600, flexShrink: 0 }}>Edit</button>
                    </div>
                  )}
                </div>
              );
            })}
          </>)}

          {diff.removed.length > 0 && (<>
            {secLabel('No longer in list', C.mutedLight, diff.removed.length)}
            <p style={{ fontSize: 11, color: C.mutedLight, marginBottom: 8 }}>Check to mark as no longer taking (kept in the list as stopped)</p>
            {diff.removed.map((m, i) => (
              <div key={i} style={{ borderLeft: `3px solid ${C.border}`, paddingLeft: 10, marginBottom: 6, background: acceptedRemovals.has(i) ? '#fdf0f0' : '#fff', borderRadius: '0 8px 8px 0', padding: '8px 10px 8px 12px' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer' }}>
                  <input type="checkbox" checked={acceptedRemovals.has(i)} onChange={() => toggleSet(setAcceptedRemovals, i)} />
                  <span style={{ fontSize: 13, color: acceptedRemovals.has(i) ? C.coral : C.muted, fontWeight: 600 }}>{m.name}</span>
                  {(m.dosage || m.frequency) && <span style={{ fontSize: 12, color: C.mutedLight }}>{[m.dosage, m.frequency].filter(Boolean).join(' · ')}</span>}
                </label>
              </div>
            ))}
          </>)}

          {diff.unchanged.length > 0 && (
            <button onClick={() => setShowUnchanged(v => !v)}
              style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 'none', cursor: 'pointer', color: C.mutedLight, fontSize: 12, fontWeight: 600, marginTop: 12, padding: 0 }}>
              <span>{showUnchanged ? '▾' : '▸'}</span>
              {diff.unchanged.length} medication{diff.unchanged.length !== 1 ? 's' : ''} already match — no changes needed
            </button>
          )}
          {showUnchanged && diff.unchanged.map((m, i) => (
            <div key={i} style={{ padding: '6px 12px', borderRadius: 8, marginTop: 4, opacity: 0.5 }}>
              <span style={{ fontSize: 13, color: C.muted, fontWeight: 600 }}>{m.name}</span>
              {(m.dosage || m.frequency) && <span style={{ fontSize: 12, color: C.mutedLight, marginLeft: 8 }}>{[m.dosage, m.frequency].filter(Boolean).join(' · ')}</span>}
            </div>
          ))}
        </div>
      )}
      <ModalFooter>
        {!noDiff && (
          <button onClick={handleApply} disabled={totalChanges === 0}
            style={{ flex: 1, background: totalChanges > 0 ? C.roseDark : C.border, color: '#fff', border: 'none', borderRadius: 10, padding: 13, fontSize: 14, fontWeight: 700, cursor: totalChanges > 0 ? 'pointer' : 'default' }}>
            {totalChanges > 0 ? `Apply ${totalChanges} change${totalChanges !== 1 ? 's' : ''}` : 'No changes selected'}
          </button>
        )}
        <button onClick={onClose} style={{ flex: 1, background: C.bgWarm, color: C.muted, border: 'none', borderRadius: 10, padding: 13, fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>
          {noDiff ? 'Close' : 'Cancel'}
        </button>
      </ModalFooter>
    </ModalWrap>
  );
}

export function CareTeamMemberModal({ recipient, recipients = [], initial, onClose, onSave }) {
  const first = r => r.nickname || r.name.split(' ')[0];
  const initialIds = initial ? memberRecipientIds(initial) : [String(recipient.id)];
  const initialMode = initial && isSharedWithAll(initial) ? 'all'
    : (initialIds.length === 1 && initialIds[0] === String(recipient.id)) ? 'just' : 'some';
  const [form, setForm] = useState({
    name: initial?.name || '', role: initial?.role || 'Doctor', specialty: initial?.specialty || '',
    practiceName: initial?.practiceName || '', phone: initial?.phone || '', address: initial?.address || '', notes: initial?.notes || '',
  });
  const [mode, setMode]         = useState(initialMode); // 'just' | 'some' | 'all'
  const [selected, setSelected] = useState(initialIds.length ? initialIds : [String(recipient.id)]);
  function set(f, v) { setForm(p => ({ ...p, [f]: v })); }
  function toggle(id) { setSelected(p => p.includes(id) ? p.filter(x => x !== id) : [...p, id]); }
  const { errors, check } = useFieldErrors(sub => ({
    name:    requiredError(form.name, 'Name', sub),
    phone:   phoneError(form.phone, sub),
    sharing: sub && mode === 'some' && selected.length === 0 ? 'Choose at least one person' : '',
  }));
  function handleSave() {
    if (!check()) return;
    const ids = mode === 'just' ? [String(recipient.id)] : selected;
    onSave({
      name: form.name.trim(), role: form.role, specialty: form.specialty.trim(), practiceName: form.practiceName.trim(),
      phone: form.phone.trim(), address: form.address.trim(), notes: form.notes.trim(),
      ...sharingFields(mode === 'all', ids),
    });
    onClose();
  }
  const radio = (value, label, hint) => (
    <label key={value} style={{ display: 'flex', alignItems: 'flex-start', gap: 10, padding: '10px 12px', borderRadius: 10, cursor: 'pointer', border: `1.5px solid ${mode === value ? C.rose : C.border}`, background: mode === value ? C.roseLight : '#fff' }}>
      <input type="radio" name="sharing" checked={mode === value} onChange={() => setMode(value)} style={{ marginTop: 3, accentColor: C.roseDark }} />
      <span>
        <span style={{ display: 'block', fontSize: 13, fontWeight: 700, color: C.text }}>{label}</span>
        {hint && <span style={{ display: 'block', fontSize: 12, color: C.muted, marginTop: 2 }}>{hint}</span>}
      </span>
    </label>
  );
  return (
    <ModalWrap onClose={onClose} maxWidth={520}>
      <ModalHeader title={initial ? 'Edit care team member' : 'Add care team member'} onClose={onClose} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'var(--form-cols)', gap: 12 }}>
          <div>{lbl('Name *')}<input value={form.name} onChange={e => set('name', e.target.value)} placeholder="Dr. Sarah Kim" style={{ ...inp, ...errBorder(errors.name) }} /><FieldError msg={errors.name} /></div>
          <div>{lbl('Role')}
            <select value={form.role} onChange={e => set('role', e.target.value)} style={{ ...inp, cursor: 'pointer' }}>
              {CARE_TEAM_ROLES.map(r => <option key={r} value={r}>{r}</option>)}
            </select>
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'var(--form-cols)', gap: 12 }}>
          <div>{lbl('Specialty')}<input value={form.specialty} onChange={e => set('specialty', e.target.value)} placeholder="Primary Care" style={inp} /></div>
          <div>{lbl('Practice / agency')}<input value={form.practiceName} onChange={e => set('practiceName', e.target.value)} placeholder="Riverside Medical Group" style={inp} /></div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'var(--form-cols)', gap: 12 }}>
          <div>{lbl('Phone')}<input type="tel" value={form.phone} onChange={e => set('phone', e.target.value)} placeholder="(555) 200-1000" style={{ ...inp, ...errBorder(errors.phone) }} /><FieldError msg={errors.phone} /></div>
          <div>{lbl('Address / Location')}<input value={form.address} onChange={e => set('address', e.target.value)} placeholder="123 Main St, Suite 1" style={inp} /></div>
        </div>
        <div>{lbl('Notes')}<textarea value={form.notes} onChange={e => set('notes', e.target.value)} placeholder="Office hours, how to reach them…" rows={2} style={{ ...inp, resize: 'vertical', lineHeight: 1.6 }} /></div>

        <div>
          {lbl('Who do they care for?')}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {radio('just', `Just ${first(recipient)}`)}
            {recipients.length > 1 && radio('some', 'Specific people', 'Pick who this person helps care for')}
            {mode === 'some' && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, padding: '2px 4px 4px 34px' }}>
                {recipients.map(rr => {
                  const id = String(rr.id); const on = selected.includes(id);
                  return (
                    <button key={id} type="button" onClick={() => toggle(id)}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 20, border: `1.5px solid ${on ? C.roseDark : C.border}`, background: on ? C.roseLight : '#fff', color: on ? C.roseDark : C.muted, fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
                      {on && <Check size={12} />}{first(rr)}
                    </button>
                  );
                })}
              </div>
            )}
            {mode === 'some' && <FieldError msg={errors.sharing} style={{ marginLeft: 34, marginTop: -4 }} />}
            {radio('all', 'Everyone I care for', 'Includes anyone you add later')}
          </div>
        </div>
      </div>
      <ModalActions onConfirm={handleSave} confirmLabel={initial ? 'Save changes' : 'Add to care team'} onClose={onClose} />
    </ModalWrap>
  );
}

// ─── Manage Insurance Modal ─────────────────────────────────────────────────────
function ManageInsuranceModal({ recipient, onClose, onSave }) {
  const predefined = Object.keys(INSURANCE_INFO);
  const [checkedIds, setCheckedIds] = useState(
    (recipient.insurancePlans || []).filter(p => predefined.includes(p))
  );
  const [customPlans, setCustomPlans] = useState(
    (recipient.insurancePlans || []).filter(p => !predefined.includes(p))
  );
  const [customInput, setCustomInput] = useState('');

  function togglePredefined(key) {
    setCheckedIds(prev => prev.includes(key) ? prev.filter(x => x !== key) : [...prev, key]);
  }
  function addCustom() {
    const name = customInput.trim();
    if (name && !customPlans.includes(name)) setCustomPlans(prev => [...prev, name]);
    setCustomInput('');
  }
  function removeCustom(name) { setCustomPlans(prev => prev.filter(x => x !== name)); }
  function handleSave() {
    const prevPlans = recipient.insurancePlans || [];
    const nextPlans = [...checkedIds, ...customPlans];
    pendo.track('insurance_plans_updated', {
      recipient_id: recipient.id,
      predefined_plans: checkedIds, // keys of INSURANCE_INFO
      custom_plans_count: customPlans.length, // never send custom plan names (free text)
      total_plans_count: nextPlans.length,
      plans_added_count: nextPlans.filter(p => !prevPlans.includes(p)).length,
      plans_removed_count: prevPlans.filter(p => !nextPlans.includes(p)).length,
    });
    onSave({ ...recipient, insurancePlans: nextPlans });
    onClose();
  }

  return (
    <ModalWrap onClose={onClose} maxWidth={460}>
      <ModalHeader title="Insurance plans" onClose={onClose} />
      <p style={{ fontSize: 13, color: C.muted, marginBottom: 20, marginTop: -16 }}>Select plans or add a custom plan for {recipient.nickname}.</p>

      {/* Predefined plans */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 20 }}>
        {Object.entries(INSURANCE_INFO).map(([key, info]) => {
          const active = checkedIds.includes(key);
          return (
            <button key={key} onClick={() => togglePredefined(key)}
              style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '14px 16px', background: active ? info.bg : '#fafafa', border: `2px solid ${active ? info.color : C.border}`, borderRadius: 14, cursor: 'pointer', textAlign: 'left', transition: 'all 0.15s', width: '100%' }}>
              <Shield size={22} color={info.color} style={{ flexShrink: 0 }} />
              <div style={{ flex: 1 }}>
                <p style={{ fontSize: 14, fontWeight: 700, color: C.text }}>{info.name}</p>
                <p style={{ fontSize: 12, color: C.muted }}>{info.parts[0].name}</p>
              </div>
              <div style={{ width: 22, height: 22, borderRadius: '50%', background: active ? info.color : 'transparent', border: `2px solid ${active ? info.color : C.border}`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, transition: 'all 0.15s' }}>
                {active && <Check size={12} color="#fff" />}
              </div>
            </button>
          );
        })}
      </div>

      {/* Custom plans */}
      <div style={{ paddingTop: 18 }}>
        <p style={{ fontSize: 13, fontWeight: 500, color: C.muted, marginBottom: 12 }}>Custom plans</p>
        {customPlans.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
            {customPlans.map(name => (
              <span key={name} style={{ display: 'flex', alignItems: 'center', gap: 6, background: C.bgWarm, borderRadius: 20, padding: '5px 12px', fontSize: 13, fontWeight: 600, color: C.text }}>
                {name}
                <button onClick={() => removeCustom(name)} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, display: 'flex', alignItems: 'center', color: C.muted }}>
                  <X size={13} />
                </button>
              </span>
            ))}
          </div>
        )}
        <div style={{ display: 'flex', gap: 8 }}>
          <input
            value={customInput}
            onChange={e => setCustomInput(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') addCustom(); }}
            placeholder="Type any plan name…"
            style={{ flex: 1, border: `1px solid ${C.border}`, borderRadius: 10, padding: '9px 14px', fontSize: 14, color: C.text, outline: 'none', background: '#fff' }}
          />
          <button onClick={addCustom} disabled={!customInput.trim()}
            style={{ background: customInput.trim() ? C.roseDark : C.border, color: '#fff', border: 'none', borderRadius: 10, padding: '9px 16px', fontWeight: 700, cursor: customInput.trim() ? 'pointer' : 'default', fontSize: 13, transition: 'background 0.15s' }}>
            Add
          </button>
        </div>
      </div>

      <ModalActions onConfirm={handleSave} confirmLabel="Save" onClose={onClose} />
    </ModalWrap>
  );
}

// ─── Add Appointment Modal ──────────────────────────────────────────────────────
function AddAppointmentModal({ recipient, doctors, onClose, onAdd }) {
  const recipientId = recipient?.id;
  const [form, setForm] = useState({ title: '', date: '', time: '', doctor: '', location: '' });
  const [transport, setTransport] = useState(EMPTY_TRANSPORT);
  function set(f, v) { setForm(p => ({ ...p, [f]: v })); }
  const { errors, check } = useFieldErrors(sub => ({
    title: requiredError(form.title, 'Title', sub),
    date:  requiredError(form.date, 'Date', sub),
  }));
  function handleAdd() {
    if (!check()) return;
    onAdd({ id: Date.now(), recipientId, title: form.title.trim(), date: form.date, time: fmt24(form.time), doctor: form.doctor.trim(), location: form.location.trim(), transport });
    onClose();
  }
  const listId = `doc-list-${recipientId}`;
  return (
    <ModalWrap onClose={onClose}>
      <ModalHeader title="Add appointment" onClose={onClose} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div>{lbl('Title *')}<input value={form.title} onChange={e => set('title', e.target.value)} placeholder="Cardiology Follow-up" style={{ ...inp, ...errBorder(errors.title) }} /><FieldError msg={errors.title} /></div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div>{lbl('Date *')}<input type="date" value={form.date} onChange={e => set('date', e.target.value)} style={{ ...inp, ...errBorder(errors.date) }} /><FieldError msg={errors.date} /></div>
          <div>{lbl('Time')}<input type="time" value={form.time} onChange={e => set('time', e.target.value)} style={inp} /></div>
        </div>
        <div>
          {lbl('Doctor / Provider')}
          <input value={form.doctor} onChange={e => set('doctor', e.target.value)} placeholder="Dr. Sarah Kim" list={listId} style={inp} />
          <datalist id={listId}>{doctors.map(d => <option key={d.id} value={d.name} />)}</datalist>
        </div>
        <div>{lbl('Location')}<PlacesInput value={form.location} onChange={v => set('location', v)} saved={careTeamPlaces(doctors, recipient?.id)} placeholder="Search or type an address" style={inp} /></div>
        <TransportSection transport={transport} onChange={setTransport} conditions={recipient?.conditions} />
      </div>
      <ModalActions onConfirm={handleAdd} confirmLabel="Add appointment" onClose={onClose} />
    </ModalWrap>
  );
}

// ─── Edit Appointment Modal ─────────────────────────────────────────────────────
function EditAppointmentModal({ appointment, doctors, recipient, onClose, onSave }) {
  const [form, setForm] = useState({
    title:    appointment.title    || '',
    date:     appointment.date     || '',
    time:     appointment.time     || '',
    doctor:   appointment.doctor   || '',
    location: appointment.location || '',
  });
  const [transport, setTransport] = useState(appointment.transport || EMPTY_TRANSPORT);
  function set(f, v) { setForm(p => ({ ...p, [f]: v })); }
  const { errors, check } = useFieldErrors(sub => ({
    title: requiredError(form.title, 'Title', sub),
    date:  requiredError(form.date, 'Date', sub),
  }));
  function handleSave() {
    if (!check()) return;
    onSave({ ...form, title: form.title.trim(), time: fmt24(form.time), doctor: form.doctor.trim(), location: form.location.trim(), transport });
    onClose();
  }
  const listId = `doc-list-edit-${appointment.id}`;
  return (
    <ModalWrap onClose={onClose}>
      <ModalHeader title="Edit appointment" onClose={onClose} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div>{lbl('Title *')}<input value={form.title} onChange={e => set('title', e.target.value)} placeholder="Cardiology Follow-up" style={{ ...inp, ...errBorder(errors.title) }} /><FieldError msg={errors.title} /></div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div>{lbl('Date *')}<input type="date" value={form.date} onChange={e => set('date', e.target.value)} style={{ ...inp, ...errBorder(errors.date) }} /><FieldError msg={errors.date} /></div>
          <div>{lbl('Time')}<input type="time" value={form.time} onChange={e => set('time', e.target.value)} style={inp} /></div>
        </div>
        <div>
          {lbl('Doctor / Provider')}
          <input value={form.doctor} onChange={e => set('doctor', e.target.value)} placeholder="Dr. Sarah Kim" list={listId} style={inp} />
          <datalist id={listId}>{doctors.map(d => <option key={d.id} value={d.name} />)}</datalist>
        </div>
        <div>{lbl('Location')}<PlacesInput value={form.location} onChange={v => set('location', v)} saved={careTeamPlaces(doctors, recipient?.id)} placeholder="Search or type an address" style={inp} /></div>
        <TransportSection
          transport={transport}
          onChange={setTransport}
          conditions={recipient?.conditions}
          apptDetails={{ title: form.title, date: form.date, time: fmt24(form.time), location: form.location, doctor: form.doctor, recipientName: recipient?.name }}
        />
      </div>
      <ModalActions onConfirm={handleSave} confirmLabel="Save changes" onClose={onClose} />
    </ModalWrap>
  );
}

// ─── Add Important Number Modal ─────────────────────────────────────────────────

// ─── Small delete button ────────────────────────────────────────────────────────
function DelBtn({ onClick }) {
  return (
    <button onClick={onClick}
      style={{ flexShrink: 0, width: 30, height: 30, borderRadius: '50%', background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: C.muted, transition: 'all 0.15s' }}
      onMouseEnter={e => { e.currentTarget.style.background = '#fdf0f0'; e.currentTarget.style.color = C.coral; }}
      onMouseLeave={e => { e.currentTarget.style.background = 'none'; e.currentTarget.style.color = C.muted; }}>
      <Trash2 size={13} />
    </button>
  );
}

// ─── Care changes ───────────────────────────────────────────────────────────────
const TYPE_META = {
  health:     { label: 'Health',     color: '#7a9dc2' },
  location:   { label: 'Location',   color: '#a08ac0' },
  medication: { label: 'Medication', color: '#7daa94' },
  other:      { label: 'Other',      color: '#b8ada6' },
};

function fmtLongDate(d) {
  return new Date(d + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
}

function CareTimelineModal({ changes, recipient, onClose }) {
  const sorted = [...changes].sort((a, b) => a.date.localeCompare(b.date));
  const name   = recipient.nickname || recipient.name;
  const printedOn = new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });

  const heading = (
    <div>
      <p style={{ fontSize: 12, fontWeight: 500, color: C.muted, marginBottom: 4 }}>Care timeline</p>
      <h2 style={{ fontFamily: serif, fontSize: 22, color: C.text, marginBottom: 2 }}>{name}</h2>
      <p style={{ fontSize: 13, color: C.muted }}>{sorted.length} entr{sorted.length === 1 ? 'y' : 'ies'} · Prepared {printedOn}</p>
    </div>
  );
  const entries = (
    <>
      <p style={{ fontSize: 11, color: C.mutedLight, marginBottom: 24, lineHeight: 1.5 }}>
        For informational purposes only · Share with your healthcare team
      </p>
      {sorted.map((c, i) => {
        const meta = TYPE_META[c.type] || TYPE_META.other;
        return (
          <div key={c.id} style={{ display: 'flex', gap: 0, breakInside: 'avoid' }}>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: 44, flexShrink: 0 }}>
              <div style={{ width: 36, height: 36, borderRadius: '50%', background: meta.color + '22', border: `2px solid ${meta.color}40`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><span style={{ fontSize: 12, fontWeight: 800, color: meta.color }}>{meta.label[0]}</span></div>
              {i < sorted.length - 1 && <div style={{ width: 2, background: C.border, flex: 1, minHeight: 20, margin: '4px 0' }} />}
            </div>
            <div style={{ flex: 1, paddingLeft: 16, paddingBottom: i < sorted.length - 1 ? 28 : 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: meta.color, background: meta.color + '18', borderRadius: 20, padding: '2px 10px' }}>{meta.label}</span>
                <span style={{ fontSize: 12, color: C.mutedLight }}>{fmtLongDate(c.date)}</span>
              </div>
              <p style={{ fontSize: 14, fontWeight: 600, color: C.text, marginBottom: c.details ? 5 : 0 }}>{c.title || 'Untitled'}</p>
              {c.details && <p style={{ fontSize: 13, color: C.muted, lineHeight: 1.65 }}>{c.details}</p>}
            </div>
          </div>
        );
      })}
    </>
  );

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 1200 }}>
      <PrintCopy>{heading}<div style={{ marginTop: 20 }}>{entries}</div></PrintCopy>
      <div onClick={onClose} style={{ position: 'absolute', inset: 0, background: 'rgba(44,32,24,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px 16px' }}>
        <div onClick={e => e.stopPropagation()} style={{ background: '#fff', borderRadius: 20, width: '100%', maxWidth: 680, maxHeight: 'min(85vh, 820px)', display: 'flex', flexDirection: 'column', boxShadow: '0 24px 64px rgba(44,32,24,0.18)', overflow: 'hidden' }}>

          {/* Header */}
          <div style={{ padding: '24px 32px 20px', flexShrink: 0 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16 }}>
              {heading}
              <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: C.mutedLight, padding: 4, flexShrink: 0 }}>
                <X size={20} />
              </button>
            </div>
          </div>

          {/* Scrollable timeline */}
          <div style={{ flex: 1, overflowY: 'auto', padding: '28px 32px' }}>
            {entries}
          </div>

          {/* Actions */}
          <div style={{ padding: '16px 32px 24px', display: 'flex', gap: 10, justifyContent: 'flex-end', flexShrink: 0 }}>
            <button onClick={onClose} style={{ background: C.bgWarm, border: 'none', borderRadius: 12, padding: '10px 20px', fontSize: 14, color: C.muted, cursor: 'pointer', fontWeight: 500 }}>
              Close
            </button>
            <button onClick={() => window.print()} style={{ display: 'flex', alignItems: 'center', gap: 7, background: C.bgWarm, border: 'none', borderRadius: 12, padding: '10px 20px', fontSize: 14, color: C.text, cursor: 'pointer', fontWeight: 600 }}>
              Print
            </button>
            <button onClick={() => window.print()} style={{ display: 'flex', alignItems: 'center', gap: 7, background: C.roseDark, border: 'none', borderRadius: 12, padding: '10px 20px', fontSize: 14, color: '#fff', cursor: 'pointer', fontWeight: 700 }}>
              <Download size={14} /> Save as PDF
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

const CHANGE_TYPES = [
  { id: 'health',     label: 'Health',     color: '#7a9dc2', hint: 'Lab results, condition change, doctor report' },
  { id: 'location',   label: 'Location',   color: '#a08ac0', hint: 'Hospital, facility, home transition' },
  { id: 'medication', label: 'Medication', color: '#7daa94', hint: 'New meds, dosage change, side effects' },
  { id: 'other',      label: 'Other',      color: '#b8ada6', hint: 'Any other notable change' },
];


export function AddChangeModal({ recipient, recipientId, onClose, onAdd }) {
  const today = todayISO();

  function renderMarkdown(text) {
    if (!text) return null;
    return text.split('\n').map((line, i) => {
      // Strip leading/trailing whitespace
      const trimmed = line.trim();

      // ## Heading → bold section header
      if (trimmed.startsWith('## ')) {
        const content = trimmed.slice(3);
        return (
          <p key={i} style={{ fontSize: 13, fontWeight: 700, color: C.text, marginTop: 18, marginBottom: 4, fontFamily: sans }}>
            {content}
          </p>
        );
      }

      // Empty line → spacer
      if (!trimmed) return <div key={i} style={{ height: 6 }} />;

      // Inline bold (**text**) parser
      function parseBold(str) {
        const parts = str.split(/\*\*(.+?)\*\*/);
        return parts.map((part, j) =>
          j % 2 === 1 ? <strong key={j}>{part}</strong> : part
        );
      }

      // Bullet line (starts with - or *)
      if (trimmed.match(/^[-*] /)) {
        return (
          <div key={i} style={{ display: 'flex', gap: 8, marginBottom: 3 }}>
            <span style={{ color: C.muted, flexShrink: 0, marginTop: 2 }}>·</span>
            <p style={{ fontSize: 13, color: C.text, lineHeight: 1.75, margin: 0 }}>{parseBold(trimmed.slice(2))}</p>
          </div>
        );
      }

      // Regular paragraph
      return (
        <p key={i} style={{ fontSize: 13, color: C.text, lineHeight: 1.75, margin: '0 0 4px' }}>
          {parseBold(trimmed)}
        </p>
      );
    });
  }

  const [type, setType]               = useState('health');
  const [title, setTitle]             = useState('');
  const [details, setDetails]         = useState('');
  const [date, setDate]               = useState(today);
  const [step, setStep]               = useState('form'); // 'form' | 'saved' | 'guidance'
  const [savedChange, setSavedChange] = useState(null);
  const [guidanceText, setGuidanceText] = useState(null);
  const [loadingGuidance, setLoadingGuidance] = useState(false);
  const [guidanceError, setGuidanceError] = useState(null);

  const ct = CHANGE_TYPES.find(c => c.id === type);
  const { errors: changeErrors, check: checkChange } = useFieldErrors(sub => ({
    title: requiredError(title, 'Summary', sub),
  }));
  const placeholder = ct?.id === 'health' ? 'e.g. A1C improved to 6.8' : ct?.id === 'location' ? 'e.g. Moved to Sunrise Assisted Living' : ct?.id === 'medication' ? 'e.g. Started Lisinopril 10mg' : 'e.g. Notable update…';

  function handleSave() {
    if (!checkChange()) return;
    const change = { recipientId, type, title: title.trim(), details: details.trim(), date, createdAt: new Date().toISOString() };
    onAdd(change);
    // Never send title or details (free-text health information)
    pendo.track('care_change_logged', {
      recipient_id: recipientId,
      change_type: type, // 'health' | 'location' | 'medication' | 'other'
      has_details: !!details.trim(),
      is_backdated: !!date && date < today,
      days_since_change: Math.round((new Date(today) - new Date(date)) / 86400000),
    });
    setSavedChange(change);
    setStep('saved');
  }

  async function handleGetGuidance() {
    if (!(await aiAllowed())) return;
    setStep('guidance');
    setLoadingGuidance(true);
    setGuidanceError(null);
    try {
      const changeType = CHANGE_TYPES.find(c => c.id === savedChange.type)?.label || savedChange.type;
      const name = recipient?.nickname || recipient?.name?.split(' ')[0] || 'my care recipient';
      const context = [
        `I just logged a ${changeType.toLowerCase()} change for ${name}:`,
        `"${savedChange.title}"`,
        savedChange.details ? `Details: ${savedChange.details}` : null,
        `Date: ${savedChange.date}`,
        '',
        `Please give me specific, practical guidance about this change — what it may mean, what I should watch for, and what questions to ask the right providers.`,
      ].filter(Boolean).join('\n');
      const fn = httpsCallable(getFunctions(), 'askAiden');
      const guidanceId = `_guidance_${savedChange.recipientId}_${savedChange.type}_${savedChange.date}`;
      const result = await fn({ messages: [{ role: 'user', text: context }], conversationId: guidanceId, skipSave: true, today: todayISO() });
      setGuidanceText(result.data.text);
      // Never send the guidance text: it repeats the change's health details
      pendo.track('aiden_guidance_viewed', {
        recipient_id: savedChange.recipientId,
        change_type: savedChange.type,
        paragraphs_count: (result.data.text || '').split('\n').filter(l => l.trim()).length,
      });
    } catch (e) {
      console.error('askAiden guidance error:', e);
      setGuidanceError('Something went wrong getting guidance. Please try again.');
    } finally {
      setLoadingGuidance(false);
    }
  }

  if (step === 'saved') {
    const sc = CHANGE_TYPES.find(c => c.id === savedChange.type) || CHANGE_TYPES[3];
    const fmtD = d => new Date(d + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    return (
      <ModalWrap onClose={onClose}>
        <ModalHeader title="Change logged" onClose={onClose} />
        <div style={{ background: sc.color + '10', border: `1px solid ${sc.color}30`, borderRadius: 14, padding: '14px 18px', marginBottom: 20 }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6 }}>
            <span style={{ fontSize: 12, fontWeight: 800, color: sc.color }}>{sc.label[0]}</span>
            <span style={{ background: sc.color + '18', color: sc.color, borderRadius: 10, padding: '2px 8px', fontSize: 11, fontWeight: 700 }}>{sc.label}</span>
            <span style={{ fontSize: 12, color: C.mutedLight }}>{fmtD(savedChange.date)}</span>
          </div>
          <p style={{ fontSize: 14, fontWeight: 700, color: C.text }}>{savedChange.title}</p>
          {savedChange.details && <p style={{ fontSize: 13, color: C.muted, marginTop: 4 }}>{savedChange.details}</p>}
        </div>
        <div style={{ background: 'linear-gradient(135deg, #e8eff8, #f0eaf8)', borderRadius: 16, padding: '20px 22px', marginBottom: 14 }}>
          <p style={{ fontSize: 15, fontWeight: 700, color: C.text, marginBottom: 6 }}>Want guidance navigating this?</p>
          <p style={{ fontSize: 13, color: C.muted, lineHeight: 1.65, marginBottom: 16 }}>Aiden can share what to know and what questions to ask based on this specific change.</p>
          <button onClick={handleGetGuidance} style={{ width: '100%', background: C.roseDark, color: '#fff', border: 'none', borderRadius: 12, padding: '12px 0', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>
            Get guidance from Aiden
          </button>
        </div>
        <ModalFooter>
          <button onClick={onClose} style={{ width: '100%', background: 'none', border: 'none', color: C.mutedLight, fontSize: 14, cursor: 'pointer', padding: '8px 0' }}>Done</button>
        </ModalFooter>
      </ModalWrap>
    );
  }

  if (step === 'guidance') {
    return (
      <ModalWrap onClose={onClose} maxWidth={540}>
        <style>{`@keyframes aidenFade { from { opacity:0; transform:translateY(8px) } to { opacity:1; transform:translateY(0) } }`}</style>
        <ModalHeader title="Aiden's guidance" onClose={onClose} />
        {loadingGuidance ? (
          <div style={{ display: 'flex', gap: 12, alignItems: 'flex-end', padding: '16px 0 24px' }}>
            <div style={{ width: 36, height: 36, background: 'linear-gradient(135deg, #dde8f6, #f0dde6)', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><Heart size={16} color={C.roseDark} /></div>
            <div style={{ background: '#f5f5f5', borderRadius: '16px 16px 16px 4px', padding: '14px 18px', display: 'flex', gap: 6 }}>
              {[0,1,2].map(j => <div key={j} style={{ width: 7, height: 7, borderRadius: '50%', background: C.mutedLight, animation: 'pulse 1.2s infinite', animationDelay: `${j*0.2}s` }} />)}
            </div>
          </div>
        ) : guidanceError ? (
          <div style={{ padding: '16px 0 24px' }}>
            <p style={{ fontSize: 14, color: C.muted, marginBottom: 16 }}>{guidanceError}</p>
            <button onClick={handleGetGuidance} style={{ background: C.roseLight, color: C.roseDark, border: 'none', borderRadius: 12, padding: '10px 20px', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>Try again</button>
          </div>
        ) : guidanceText && (
          <div style={{ animation: 'aidenFade 0.35s ease' }}>
            <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 20, paddingBottom: 16 }}>
              <div style={{ width: 40, height: 40, background: 'linear-gradient(135deg, #dde8f6, #f0dde6)', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><Heart size={16} color={C.roseDark} /></div>
              <p style={{ fontFamily: serif, fontSize: 15, color: C.text, lineHeight: 1.4 }}>Guidance for {recipient?.nickname || recipient?.name?.split(' ')[0] || 'your care recipient'}</p>
            </div>
            <div>{renderMarkdown(guidanceText)}</div>
          </div>
        )}
        <ModalFooter>
          <button onClick={onClose} style={{ width: '100%', background: C.bgWarm, border: 'none', borderRadius: 12, padding: '12px 0', fontSize: 14, fontWeight: 600, color: C.muted, cursor: 'pointer' }}>Done</button>
        </ModalFooter>
      </ModalWrap>
    );
  }

  return (
    <ModalWrap onClose={onClose}>
      <ModalHeader title="Log a change" onClose={onClose} />
      <div style={{ marginBottom: 18 }}>
        <SectionLabel>Type of change</SectionLabel>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {CHANGE_TYPES.map(t => (
            <button key={t.id} onClick={() => setType(t.id)} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '7px 14px', borderRadius: 20, border: `2px solid ${type === t.id ? t.color : C.border}`, background: type === t.id ? t.color + '18' : 'white', color: type === t.id ? t.color : C.muted, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
              {t.label}
            </button>
          ))}
        </div>
        {ct && <p style={{ fontSize: 12, color: C.mutedLight, marginTop: 8 }}>{ct.hint}</p>}
      </div>
      <div style={{ marginBottom: 14 }}>
        <SectionLabel>Summary</SectionLabel>
        <input value={title} onChange={e => setTitle(e.target.value)} placeholder={placeholder} style={{ ...inp, ...errBorder(changeErrors.title) }} />
        <FieldError msg={changeErrors.title} />
      </div>
      <div style={{ marginBottom: 14 }}>
        <SectionLabel>Date</SectionLabel>
        <input type="date" value={date} onChange={e => setDate(e.target.value)} style={{ ...inp, fontSize: 13 }} />
      </div>
      <div style={{ marginBottom: 8 }}>
        <SectionLabel>Details (optional)</SectionLabel>
        <textarea value={details} onChange={e => setDetails(e.target.value)} placeholder="Any additional context…" rows={3} style={{ ...inp, resize: 'vertical', lineHeight: 1.6 }} />
      </div>
      <ModalActions onConfirm={handleSave} confirmLabel="Save change" onClose={onClose} />
    </ModalWrap>
  );
}

const SHARE_LINK_DAYS = 30;

// ─── Insurance Card Modal ───────────────────────────────────────────────────────
function InsuranceCardModal({ recipient, onClose }) {
  const firstName = recipient.nickname || recipient.name.split(' ')[0];
  const plans = recipient.insurancePlans || [];
  const summary = (
    <div>
      <div style={{ background: '#f7f9fc', borderRadius: 14, padding: '18px 20px', marginBottom: 20 }}>
        <p style={{ fontSize: 11, fontWeight: 700, color: C.muted, letterSpacing: 0.8, textTransform: 'uppercase', marginBottom: 4 }}>Care recipient</p>
        <p style={{ fontSize: 20, fontWeight: 700, color: C.text, fontFamily: serif, marginBottom: 2 }}>{recipient.name}</p>
        {recipient.birthdate && <p style={{ fontSize: 13, color: C.muted }}>DOB: {new Date(recipient.birthdate + 'T00:00:00').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}</p>}
      </div>
      {plans.length === 0
        ? <p style={{ fontSize: 14, color: C.mutedLight, textAlign: 'center', padding: '20px 0' }}>No insurance plans added yet.</p>
        : plans.map((key, i) => {
          const info = INSURANCE_INFO[key];
          return (
            <div key={key} style={{ border: `1.5px solid ${info ? info.color + '40' : C.border}`, borderRadius: 14, padding: '16px 20px', marginBottom: 12, background: info ? info.bg || '#f9f9f9' : '#f9f9f9' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
                <Shield size={18} color={info ? info.color : C.muted} />
                <div>
                  <p style={{ fontSize: 15, fontWeight: 700, color: C.text }}>{info ? info.name : key}</p>
                  {info && <p style={{ fontSize: 12, color: info.color, fontWeight: 600 }}>{info.parts[0].name}</p>}
                </div>
              </div>
              {info && info.parts[0].phone && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'rgba(255,255,255,0.7)', borderRadius: 8, padding: '8px 12px' }}>
                  <Phone size={13} color={C.muted} />
                  <span style={{ fontSize: 13, color: C.text, fontWeight: 600 }}>{info.parts[0].phone}</span>
                  <span style={{ fontSize: 11, color: C.mutedLight }}>Member services</span>
                </div>
              )}
            </div>
          );
        })
      }
      <p style={{ fontSize: 11, color: C.mutedLight, textAlign: 'center', marginTop: 8 }}>Generated by Aiden · {new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}</p>
    </div>
  );
  return (
    <ModalWrap onClose={onClose} maxWidth={500}>
      <ModalHeader title="Insurance summary" onClose={onClose} />
      {summary}
      <PrintCopy>{summary}</PrintCopy>
      <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
        <button onClick={() => window.print()} style={{ flex: 1, background: C.roseDark, color: '#fff', border: 'none', borderRadius: 10, padding: 12, fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>Print / Save as PDF</button>
        <button onClick={onClose} style={{ flex: 1, background: C.bgWarm, color: C.muted, border: 'none', borderRadius: 10, padding: 12, fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>Done</button>
      </div>
    </ModalWrap>
  );
}

const PROFILE_SECTIONS = [['overview','Overview'],['team','Care Team'],['guidance','Guidance'],['changes','Changes'],['insurance','Insurance'],['notes','Notes'],['docs','Documents'],['digest','Digest']];

// ─── Recipient detail view ──────────────────────────────────────────────────────
function RecipientDetail({ r, onBack, onEdit, onSaveFields, onDelete, doctors, onAddDoctor, onUpdateDoctor, onDeleteDoctor, appointments, onAddAppointment, onDeleteAppointment, onUpdateAppointment, recipients, changes = [], onAddChange, onDeleteChange, resources = [], onAddResource, onUpdateResource, onDeleteResource, claims = [], onAddClaim, onUpdateClaim, onDeleteClaim, priorAuths = [], onAddPriorAuth, onUpdatePriorAuth, onDeletePriorAuth, refills = [], onAddRefill, onUpdateRefill, onDeleteRefill, orgMembers = [], orgRole = null, medications = [], onAddMedication, onUpdateMedication, onDeleteMedication }) {
  const { user, profile, org } = useAuth();
  const [tab, setTab]               = useState('overview');
  const [insuranceTab, setInsuranceTab] = useState('refills');
  const [showEdit, setShowEdit]     = useState(false);
  const [showDelete, setShowDelete] = useState(false);
  const [showDoctor, setShowDoctor] = useState(false); // false | 'new' | member being edited
  const [removingMember, setRemovingMember] = useState(null);
  const [showInsurance, setShowInsurance] = useState(false);
  const [showAppt, setShowAppt]     = useState(false);
  const [showAllAppts, setShowAllAppts] = useState(false);
  const [showAddChange, setShowAddChange]   = useState(false);
  const [showTimeline, setShowTimeline]     = useState(false);
  const [editingAppt, setEditingAppt] = useState(null);
  const [showInsuranceCard, setShowInsuranceCard] = useState(false);
  const [showAssign, setShowAssign] = useState(false);

  const canEdit = orgRole !== 'viewer';
  const insuranceCards = (
    <InsuranceCards uid={user.uid} orgId={org?.id} author={authorMark(user, profile, org?.id)} recipient={r} canEdit={canEdit} onSave={fields => onSaveFields(r.id, fields)} />
  );
  const [medModal, setMedModal] = useState(null); // null | 'new' | medication
  const myMeds      = medications.filter(m => m.recipientId === r.id);
  const activeMeds  = myMeds.filter(m => m.active !== false);
  const stoppedMeds = myMeds.filter(m => m.active === false);

  // Docs state
  const [rdocs, setRdocs]               = useState([]);
  const [rdocsLoading, setRdocsLoading] = useState(false);
  const [ruploading, setRuploading]     = useState(false);
  const [rdeletingDoc, setRdeletingDoc] = useState(null);
  const [rdocError, setRdocError]       = useState('');
  const rdocFileRef                     = useRef(null);
  const [showDocTypePick, setShowDocTypePick] = useState(false);
  const [pendingDocType, setPendingDocType]   = useState('');

  // Medications PDF import + share state
  const pdfInputRef                             = useRef(null);
  const [pdfImporting, setPdfImporting]         = useState(false);
  const [importDiff, setImportDiff]             = useState(null); // null | diff object
  const [pdfError, setPdfError]                 = useState('');
  const [shareMsg, setShareMsg]                 = useState('');

  // Resources state
  const [resourceSheet, setResourceSheet] = useState(null); // null | 'new' | resource-object
  const myResources = resources.filter(res => String(res.recipientId) === String(r.id));

  useEffect(() => {
    if (tab === 'docs') loadRdocs();
  }, [tab]);

  async function loadRdocs() {
    if (!user?.uid) return;
    setRdocsLoading(true); setRdocError('');
    try {
      const folder = storageRef(storage, `${spacePath(user.uid, org?.id)}/documents`);
      const result = await listAll(folder);
      const items = await Promise.all(result.items.map(async itemRef => {
        const [meta, url] = await Promise.all([getMetadata(itemRef), getDownloadURL(itemRef)]);
        return {
          fullPath: itemRef.fullPath, ref: itemRef,
          name: meta.customMetadata?.originalName ?? itemRef.name,
          size: meta.size, uploadedAt: meta.timeCreated, contentType: meta.contentType,
          recipientId: meta.customMetadata?.recipientId || null,
          docType: meta.customMetadata?.docType || '',
          createdBy: meta.customMetadata?.createdBy, createdByName: meta.customMetadata?.createdByName,
          leftover: !org && !!meta.customMetadata?.orgId, // a business file, saved here by an older version
          url,
        };
      }));
      items.sort((a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt));
      setRdocs(items.filter(d => !d.leftover && String(d.recipientId) === String(r.id)));
    } catch(e) { console.error('loadRdocs:', e); setRdocError('Could not load documents.'); }
    setRdocsLoading(false);
  }

  async function handleRdocUpload(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !user?.uid) return;
    setRuploading(true); setRdocError('');
    try {
      const path = `${spacePath(user.uid, org?.id)}/documents/${Date.now()}_${file.name}`;
      const fRef = storageRef(storage, path);
      await uploadBytes(fRef, file, { customMetadata: { originalName: file.name, recipientId: String(r.id), docType: pendingDocType, ...authorMark(user, profile, org?.id) } });
      setPendingDocType('');
      await loadRdocs();
    } catch { setRdocError('Upload failed — please try again.'); }
    setRuploading(false);
  }

  async function handleRdocDelete(d) {
    try {
      await deleteObject(d.ref);
      setRdocs(prev => prev.filter(x => x.fullPath !== d.fullPath));
      setRdeletingDoc(null);
    } catch { setRdocError('Could not delete document.'); }
  }

  function handleRdocDownload(d) {
    const a = document.createElement('a');
    a.href = d.url; a.download = d.name; a.target = '_blank'; a.rel = 'noopener noreferrer';
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
  }

  async function handlePdfImport(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !(await aiAllowed())) return;
    setPdfError(''); setPdfImporting(true);
    try {
      const base64 = await new Promise((res, rej) => {
        const reader = new FileReader();
        reader.onload = () => res(reader.result.split(',')[1]);
        reader.onerror = rej;
        reader.readAsDataURL(file);
      });
      const fn = httpsCallable(getFunctions(), 'parseMedicationsPDF');
      const result = await fn({ pdfBase64: base64, existingMedications: activeMeds.map(toLegacyShape) });
      const diff = result.data?.diff;
      if (!diff || (!diff.new?.length && !diff.changed?.length && !diff.removed?.length && !diff.unchanged?.length)) {
        setPdfError('No medications found in this PDF.');
      } else {
        setImportDiff(diff);
      }
    } catch { setPdfError('Could not parse PDF — please try again.'); }
    finally { setPdfImporting(false); }
  }

  async function handleShareMeds() {
    try {
      const token = crypto.randomUUID();
      // Links expire after 30 days (enforced by security rules) and are owned
      // by the sharer so they're removed if the account is deleted
      await setDoc(doc(db, 'shareLinks', token), {
        recipientId: r.id, // the link is removed with them
        recipientName: r.name,
        recipientNickname: r.nickname || r.name.split(' ')[0],
        medications: activeMeds.map(toLegacyShape),
        createdAt: new Date().toISOString(),
        ownerUid: user.uid,
        ...(org ? { orgId: org.id } : {}), // removed if the business is dissolved
        expiresAt: Timestamp.fromMillis(Date.now() + SHARE_LINK_DAYS * 24 * 60 * 60 * 1000),
      });
      await navigator.clipboard.writeText(`${window.location.origin}/meds/${token}`);
      setShareMsg(`Link copied — works for ${SHARE_LINK_DAYS} days`);
      setTimeout(() => setShareMsg(''), 3500);
    } catch { setShareMsg('Failed to generate link.'); setTimeout(() => setShareMsg(''), 2500); }
  }

  const col       = rColor(r.id, recipients);
  const myDoctors = doctors.filter(d => memberAppliesTo(d, r.id));
  const now = Date.now();
  const myAppts = appointments
    .filter(a => a.recipientId === r.id)
    .sort((a, b) => apptMs(a) - apptMs(b));
  const upcomingAppts = myAppts.filter(a => apptMs(a) >= now);
  const previousAppts = myAppts.filter(a => apptMs(a) < now).reverse();
  const visibleUpcoming = showAllAppts ? upcomingAppts : upcomingAppts.slice(0, 4);
  const visiblePrevious = showAllAppts ? previousAppts : previousAppts.slice(0, 2);

  function handleConfirmDelete(id) {
    // These counts also size the records deleted along with the recipient
    pendo.track('care_recipient_deleted', {
      recipient_id: r.id,
      relationship: r.relationship?.slice(0, 50) || null,
      care_team_count: myDoctors.length,
      appointments_count: myAppts.length,
      upcoming_appointments_count: upcomingAppts.length,
      changes_logged_count: changes.filter(c => c.recipientId === r.id).length,
      remaining_recipients: recipients.length - 1,
    });
    onDelete(id);
    onBack();
  }

  return (
    <Tabs.Root value={tab} onValueChange={setTab} style={{ maxWidth: 800 }}>
      <input ref={pdfInputRef} type="file" accept=".pdf" style={{ display: 'none' }} onChange={handlePdfImport} />
      {importDiff && (
        <MedicationsDiffModal
          diff={importDiff}
          meds={activeMeds}
          onClose={() => setImportDiff(null)}
          onApply={async ({ add, update, deactivate }) => {
            setImportDiff(null);
            for (const f of add)        await onAddMedication?.({ ...f, recipientId: r.id });
            for (const u of update)     await onUpdateMedication?.(u.id, u.changes);
            for (const id of deactivate) await onUpdateMedication?.(id, { active: false });
          }}
        />
      )}
      {medModal && (
        <MedicationModal
          initial={medModal === 'new' ? null : medModal}
          onClose={() => setMedModal(null)}
          onSave={async form => {
            const ok = medModal === 'new'
              ? await onAddMedication?.({ ...form, recipientId: r.id })
              : await onUpdateMedication?.(medModal.id, form);
            if (ok !== false) setMedModal(null);
          }}
          onDelete={medModal === 'new' ? null : async () => { await onDeleteMedication?.(medModal.id); setMedModal(null); }}
        />
      )}
      {showEdit && <EditRecipientModal recipient={r} onClose={() => setShowEdit(false)} onSave={u => { onEdit(u); setShowEdit(false); }} onDelete={handleConfirmDelete} />}
      {showDoctor   && (
        <CareTeamMemberModal recipient={r} recipients={recipients} initial={showDoctor === 'new' ? null : showDoctor}
          onClose={() => setShowDoctor(false)}
          onSave={data => { if (showDoctor === 'new') onAddDoctor(data); else onUpdateDoctor?.(showDoctor.id, data); setShowDoctor(false); }} />
      )}
      {showInsurance && <ManageInsuranceModal recipient={r} onClose={() => setShowInsurance(false)} onSave={onEdit} />}
      {showInsuranceCard && <InsuranceCardModal recipient={r} onClose={() => setShowInsuranceCard(false)} />}
      {showAppt    && <AddAppointmentModal recipient={r} doctors={myDoctors} onClose={() => setShowAppt(false)} onAdd={a => { onAddAppointment(a); setShowAppt(false); }} />}
      {editingAppt && <EditAppointmentModal appointment={editingAppt} doctors={myDoctors} recipient={r} onClose={() => setEditingAppt(null)} onSave={u => { onUpdateAppointment(editingAppt.id, u); setEditingAppt(null); }} />}
      {showAddChange  && <AddChangeModal recipient={r} recipientId={r.id} onClose={() => setShowAddChange(false)} onAdd={d => onAddChange(d)} />}
      {showTimeline   && <CareTimelineModal changes={changes.filter(c => c.recipientId === r.id)} recipient={r} onClose={() => setShowTimeline(false)} />}

      {/* ── Header ─────────────────────────────────────────────────────── */}
      {/* One box holds the header, the tabs and whichever tab is open */}
      <div style={{ background: `linear-gradient(180deg, ${col}22 0px, ${col}10 260px, ${col}08 100%)`, borderRadius: 20, padding: 16, border: `1px solid ${col}30` }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
          <button onClick={onBack} style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'rgba(255,255,255,0.7)', border: 'none', borderRadius: 10, padding: '6px 14px', fontSize: 13, fontWeight: 600, color: C.muted, cursor: 'pointer' }}>
            <ChevronLeft size={15} /> Back
          </button>
          {canEdit && (
            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={() => setShowEdit(true)} title={`Edit ${r.nickname || r.name.split(' ')[0]}'s profile: name, photo, contact details, conditions, allergies, medications and notes`} style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'rgba(255,255,255,0.85)', border: `1px solid ${col}30`, borderRadius: 10, padding: '6px 14px', fontSize: 13, fontWeight: 600, color: col, cursor: 'pointer' }}>
                <Pencil size={13} /> Edit profile
              </button>
              <button onClick={() => setShowAddChange(true)} style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'rgba(255,255,255,0.85)', border: `1px solid ${col}30`, borderRadius: 10, padding: '6px 14px', fontSize: 13, fontWeight: 600, color: col, cursor: 'pointer' }}>
                <Plus size={13} /> Log a change
              </button>
            </div>
          )}
        </div>

        <div style={{ display: 'flex', gap: 20, alignItems: 'center' }}>
          <RecipientAvatar r={r} col={col} size={72} fontSize={24} />
          <div>
            <p style={{ fontSize: 12, fontWeight: 500, color: col, marginBottom: 4 }}>{r.relationship}</p>
            <h2 style={{ fontFamily: serif, fontSize: 26, color: C.text, marginBottom: 4, display: 'flex', alignItems: 'center', gap: 10 }}>{r.name}{r.isSample && <span style={{ ...SAMPLE_BADGE_STYLE, fontFamily: 'inherit' }}>Sample data</span>}</h2>
            <p style={{ fontSize: 13, color: C.muted }}>{[(calcAge(r.birthdate) ?? r.age) && `Age ${calcAge(r.birthdate) ?? r.age}`, sexLabel(r.sex), r.email || r.phone].filter(Boolean).join(' · ')}</p>
            {(r.room || r.emergencyContacts?.length > 0) && (
              <p style={{ fontSize: 12, color: C.muted, marginTop: 4 }}>
                {r.room && `Room ${r.room}`}
                {r.room && r.emergencyContacts?.length > 0 && ' · '}
                {r.emergencyContacts?.length > 0 && `Emergency contact: ${r.emergencyContacts.map(c => [c.name, c.relationship && `(${c.relationship})`, c.phone].filter(Boolean).join(' ')).join('; ')}`}
              </p>
            )}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
              {orgRole && <CareLevelTags levels={r.careLevels} />}
              {(r.insurancePlans || []).map(p => {
                const info = INSURANCE_INFO[p];
                return info
                  ? <span key={p} style={{ background: info.color + '18', color: info.color, borderRadius: 12, padding: '3px 10px', fontSize: 11, fontWeight: 700 }}>{info.shortName}</span>
                  : <span key={p} style={{ background: '#e0e0e020', color: C.muted, borderRadius: 12, padding: '3px 10px', fontSize: 11, fontWeight: 700 }}>{p}</span>;
              })}
            </div>
            {/* Assigned caregivers row — only shown for org accounts */}
            {orgMembers.length > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                <Users size={13} color={C.muted} />
                {(r.assignedTo || []).length === 0 ? (
                  <span style={{ fontSize: 12, color: C.mutedLight }}>No caregivers assigned</span>
                ) : (
                  (r.assignedTo || []).map(uid => {
                    const m = orgMembers.find(m => m.uid === uid);
                    if (!m) return null;
                    const initials = (m.name || m.email || '?').split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase();
                    return (
                      <span key={uid} title={m.name || m.email} style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 26, height: 26, borderRadius: '50%', background: col + '30', color: col, fontSize: 10, fontWeight: 800, border: `1.5px solid ${col}60` }}>{initials}</span>
                    );
                  })
                )}
                {['owner', 'admin'].includes(orgRole) && (
                  <button onClick={() => setShowAssign(true)} style={{ fontSize: 11, fontWeight: 600, color: col, background: 'none', border: `1px solid ${col}40`, borderRadius: 8, padding: '2px 8px', cursor: 'pointer' }}>
                    {(r.assignedTo || []).length === 0 ? 'Assign' : 'Edit'}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {showAssign && (
          <AssignmentPickerModal
            recipient={r}
            orgMembers={orgMembers}
            onClose={() => setShowAssign(false)}
            onSave={uids => { onEdit({ ...r, assignedTo: uids }); setShowAssign(false); }}
          />
        )}

        {/* Phones get a dropdown instead of the row of tabs (index.css) */}
        <div className="profile-section-select" style={{ marginTop: 20 }}>
          <SectionSelect sections={PROFILE_SECTIONS} value={tab} onChange={setTab} />
        </div>
        <Tabs.List className="profile-tabs" style={{ marginTop: 20, borderTop: `1px solid ${col}20`, paddingTop: 14, gap: 4, flexWrap: 'wrap' }}>
          {PROFILE_SECTIONS.map(([id, label]) => (
            <Tabs.Tab key={id} value={id} style={{ padding: '7px 16px', borderRadius: 8, border: 'none', fontSize: 13, fontWeight: tab === id ? 700 : 500, color: tab === id ? '#fff' : C.muted, background: tab === id ? col : 'transparent', cursor: 'pointer' }}>{label}</Tabs.Tab>
          ))}
        </Tabs.List>

        {/* Tab content lives inside the same box as the header and tabs */}
        <div style={{ marginTop: 22 }}>

      {/* ── Overview ─────────────────────────────────────────────────────── */}
      <Tabs.Panel value="overview">
          {/* Conditions + Allergies */}
          <div className="care-pair" style={{ display: 'grid', gap: 16, marginBottom: 16 }}>
            <Card style={{ margin: 0 }}>
              <SectionLabel>Conditions</SectionLabel>
              {r.conditions.length === 0
                ? <p style={{ fontSize: 13, color: C.mutedLight }}>None recorded</p>
                : r.conditions.map((c, i) => (
                  <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 0' }}>
                    <div style={{ width: 7, height: 7, borderRadius: '50%', background: col, flexShrink: 0 }} />
                    <span style={{ fontSize: 14, color: C.text }}>{c}</span>
                  </div>
                ))}
            </Card>
            <Card style={{ margin: 0 }}>
              <SectionLabel>Allergies</SectionLabel>
              {(r.allergies || []).length === 0
                ? <p style={{ fontSize: 13, color: C.mutedLight }}>None recorded</p>
                : (r.allergies || []).map((a, i) => (
                  <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 0' }}>
                    <div style={{ width: 7, height: 7, borderRadius: '50%', background: '#e0883a', flexShrink: 0 }} />
                    <span style={{ fontSize: 14, color: C.text }}>{a}</span>
                  </div>
                ))}
            </Card>
          </div>

          {/* Medications */}
          <Card>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <SectionLabel style={{ marginBottom: 0 }}>Medications</SectionLabel>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                {pdfError && <span style={{ fontSize: 11, color: C.coral }}>{pdfError}</span>}
                {shareMsg && <span style={{ fontSize: 11, color: C.primary }}>{shareMsg}</span>}
                {canEdit && (
                  <button onClick={() => setMedModal('new')}
                    style={{ display: 'flex', alignItems: 'center', gap: 4, background: C.roseLight, border: 'none', borderRadius: 8, padding: '4px 10px', fontSize: 11, fontWeight: 700, color: C.roseDark, cursor: 'pointer' }}>
                    <Plus size={11} />Add
                  </button>
                )}
                {canEdit && (
                  <button onClick={() => { setPdfError(''); pdfInputRef.current?.click(); }} disabled={pdfImporting}
                    style={{ display: 'flex', alignItems: 'center', gap: 4, background: C.bgWarm, border: 'none', borderRadius: 8, padding: '4px 10px', fontSize: 11, fontWeight: 600, color: C.muted, cursor: pdfImporting ? 'default' : 'pointer' }}>
                    <Upload size={11} />{pdfImporting ? 'Parsing…' : 'Import medications list'}
                  </button>
                )}
                <button onClick={handleShareMeds}
                  style={{ display: 'flex', alignItems: 'center', gap: 4, background: C.bgWarm, border: 'none', borderRadius: 8, padding: '4px 10px', fontSize: 11, fontWeight: 600, color: C.muted, cursor: 'pointer' }}>
                  <Link2 size={11} />Share list
                </button>
              </div>
            </div>
            {myMeds.length === 0
              ? <p style={{ fontSize: 13, color: C.mutedLight }}>None recorded</p>
              : [...activeMeds, ...stoppedMeds].map(m => {
                const stopped = m.active === false;
                const days = daysUntil(m.refillDate);
                return (
                  <div key={m.id} style={{ display: 'flex', alignItems: 'flex-start', gap: 12, padding: '10px 0', opacity: stopped ? 0.55 : 1 }}>
                    <div style={{ width: 7, height: 7, borderRadius: '50%', background: C.peach, flexShrink: 0, marginTop: 6 }} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ fontSize: 14, fontWeight: 700, color: C.text }}>{m.name}</span>
                      {stopped && <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: 0.6, textTransform: 'uppercase', color: C.muted, background: C.bgWarm, borderRadius: 8, padding: '2px 7px', marginLeft: 8 }}>Stopped</span>}
                      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 3 }}>
                        {m.dosage && <span style={{ fontSize: 12, color: C.muted }}>{m.dosage}</span>}
                        {m.frequency && <span style={{ fontSize: 12, color: C.muted }}>{m.frequency}</span>}
                        {m.times?.length > 0 && <span style={{ fontSize: 12, color: C.muted }}>{m.times.join(', ')}</span>}
                        {m.prescribingDoctor && <span style={{ fontSize: 12, color: C.muted }}>{m.prescribingDoctor}</span>}
                        {m.notes && <span style={{ fontSize: 12, color: C.muted, fontStyle: 'italic' }}>{m.notes}</span>}
                      </div>
                      {!stopped && days !== null && days <= 14 && (
                        <p style={{ fontSize: 11, fontWeight: 700, marginTop: 4, color: days <= 7 ? C.coral : C.muted }}>
                          Refill {days === 0 ? 'today' : days < 0 ? 'overdue' : `in ${days} day${days !== 1 ? 's' : ''}`}
                        </p>
                      )}
                    </div>
                    {canEdit && !m.legacy && (
                      <button onClick={() => setMedModal(m)} aria-label={`Edit ${m.name}`}
                        style={{ background: 'none', border: `1px solid ${C.border}`, borderRadius: 8, padding: '4px 8px', cursor: 'pointer', flexShrink: 0 }}>
                        <Pencil size={12} color={C.muted} />
                      </button>
                    )}
                  </div>
                );
              })}
          </Card>

          {/* Insurance */}
          <Card>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Shield size={15} color={col} />
                <SectionLabel>Insurance plans</SectionLabel>
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                {(r.insurancePlans || []).length > 0 && (
                  <button onClick={() => setShowInsuranceCard(true)} style={{ display: 'flex', alignItems: 'center', gap: 4, background: 'none', border: 'none', color: C.muted, fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
                    Print summary
                  </button>
                )}
                {canEdit && (
                  <button onClick={() => setShowInsurance(true)} style={{ display: 'flex', alignItems: 'center', gap: 4, background: 'none', border: 'none', color: col, fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
                    <Pencil size={12} /> Manage
                  </button>
                )}
              </div>
            </div>
            {(r.insurancePlans || []).length === 0 && !r.insuranceCards?.length
              ? <EmptyState size="sm" icon={Shield} title="No insurance yet" body={`Add a photo of ${r.nickname || r.name.split(' ')[0]}'s card below, or choose a plan yourself.`} actionLabel={canEdit ? 'Choose a plan' : null} onAction={canEdit ? () => setShowInsurance(true) : null} />
              : plansWithoutCard(r).map(key => {
                const info = INSURANCE_INFO[key];
                return info ? (
                  <div key={key} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0' }}>
                    <Shield size={18} color={info.color} />
                    <div style={{ flex: 1 }}>
                      <p style={{ fontSize: 14, fontWeight: 700, color: C.text }}>{info.name}</p>
                      <p style={{ fontSize: 12, color: info.color, fontWeight: 600 }}>{info.parts[0].name}</p>
                    </div>
                    <span style={{ background: info.color + '18', color: info.color, borderRadius: 10, padding: '3px 10px', fontSize: 11, fontWeight: 700 }}>{info.shortName}</span>
                  </div>
                ) : (
                  <div key={key} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0' }}>
                    <Shield size={18} color={C.muted} />
                    <div style={{ flex: 1 }}>
                      <p style={{ fontSize: 14, fontWeight: 700, color: C.text }}>{key}</p>
                      <p style={{ fontSize: 12, color: C.muted, fontWeight: 600 }}>Custom plan</p>
                    </div>
                    <span style={{ background: '#e0e0e020', color: C.muted, borderRadius: 10, padding: '3px 10px', fontSize: 11, fontWeight: 700 }}>Custom</span>
                  </div>
                );
              })}
            {insuranceCards}
          </Card>

          {/* Appointments */}
          <Card>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <CalendarDays size={15} color={col} />
                <SectionLabel>Upcoming appointments</SectionLabel>
              </div>
              {canEdit && (
                <button onClick={() => setShowAppt(true)} style={{ display: 'flex', alignItems: 'center', gap: 4, background: 'none', border: 'none', color: col, fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
                  <Plus size={12} /> Add appointment
                </button>
              )}
            </div>
            {upcomingAppts.length === 0 && previousAppts.length === 0
              ? <EmptyState size="sm" icon={CalendarDays} title="No appointments yet" body="Add upcoming visits so reminders and transport are taken care of." actionLabel={canEdit ? 'Add appointment' : null} onAction={canEdit ? () => setShowAppt(true) : null} />
              : null}
            {visibleUpcoming.map((a, i) => (
              <div key={a.id} style={{ display: 'flex', alignItems: 'flex-start', gap: 10, padding: '10px 0' }}>
                <div style={{ flex: 1 }}>
                  <p style={{ fontSize: 14, fontWeight: 700, color: C.text }}>{a.title}</p>
                  <p style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>{a.date}{a.time ? ` · ${a.time}` : ''}</p>
                  {a.doctor && <p style={{ fontSize: 12, color: col, fontWeight: 600, marginTop: 2 }}>{a.doctor}</p>}
                  {a.location && <p style={{ fontSize: 12, color: C.mutedLight }}>{a.location}</p>}
                  {a.transport?.needed && (
                    <p style={{ fontSize: 11, color: C.muted, marginTop: 3, display: 'flex', alignItems: 'center', gap: 4 }}>
                      <Car size={11} color={C.muted} />
                      {MOBILITY_OPTIONS.find(m => m.value === a.transport.mobilityNeeds)?.label || 'Transport arranged'}
                      {a.transport.notes ? ` · ${a.transport.notes}` : ''}
                    </p>
                  )}
                </div>
                {canEdit && (
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexShrink: 0 }}>
                    <button onClick={() => setEditingAppt(a)}
                      style={{ width: 30, height: 30, borderRadius: '50%', background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: C.muted, transition: 'all 0.15s' }}
                      onMouseEnter={e => { e.currentTarget.style.background = '#f0f4ff'; e.currentTarget.style.color = C.primary; }}
                      onMouseLeave={e => { e.currentTarget.style.background = 'none'; e.currentTarget.style.color = C.muted; }}>
                      <Pencil size={13} />
                    </button>
                    <DelBtn onClick={() => onDeleteAppointment(a.id)} />
                  </div>
                )}
              </div>
            ))}
            {previousAppts.length > 0 && (
              <>
                <p style={{ fontSize: 12, fontWeight: 500, color: C.muted, marginTop: upcomingAppts.length > 0 ? 16 : 0, marginBottom: 4 }}>Previous</p>
                {visiblePrevious.map((a, i) => (
                  <div key={a.id} style={{ display: 'flex', alignItems: 'flex-start', gap: 10, padding: '10px 0' }}>
                    <div style={{ flex: 1 }}>
                      <p style={{ fontSize: 14, fontWeight: 700, color: C.muted }}>{a.title}</p>
                      <p style={{ fontSize: 12, color: C.mutedLight, marginTop: 2 }}>{a.date}{a.time ? ` · ${a.time}` : ''}</p>
                      {a.doctor && <p style={{ fontSize: 12, color: C.mutedLight, fontWeight: 600, marginTop: 2 }}>{a.doctor}</p>}
                    </div>
                    {canEdit && (
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexShrink: 0 }}>
                      <button onClick={() => setEditingAppt(a)}
                        style={{ width: 30, height: 30, borderRadius: '50%', background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: C.muted, transition: 'all 0.15s' }}
                        onMouseEnter={e => { e.currentTarget.style.background = '#f0f4ff'; e.currentTarget.style.color = C.primary; }}
                        onMouseLeave={e => { e.currentTarget.style.background = 'none'; e.currentTarget.style.color = C.muted; }}>
                        <Pencil size={13} />
                      </button>
                      <DelBtn onClick={() => onDeleteAppointment(a.id)} />
                      </div>
                    )}
                  </div>
                ))}
              </>
            )}
            {myAppts.length > 4 && (
              <button onClick={() => setShowAllAppts(v => !v)} style={{ marginTop: 10, background: 'none', border: 'none', color: col, fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
                {showAllAppts ? 'Show less ↑' : `Show all ${myAppts.length} appointments ↓`}
              </button>
            )}
          </Card>
      </Tabs.Panel>

      {/* ── Guidance ─────────────────────────────────────────────────────── */}
      <Tabs.Panel value="team">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, gap: 12, flexWrap: 'wrap' }}>
          <div>
            <p style={{ fontSize: 14, fontWeight: 800, color: C.text }}>{r.nickname || r.name.split(' ')[0]}'s care team</p>
            <p style={{ fontSize: 13, color: C.muted, marginTop: 4 }}>Doctors, nurses, therapists and anyone else who helps with care.</p>
          </div>
          {myDoctors.length > 0 && canEdit && (
            <button onClick={() => setShowDoctor('new')} style={{ display: 'flex', alignItems: 'center', gap: 6, background: col, color: '#fff', border: 'none', borderRadius: 10, padding: '8px 16px', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
              <Plus size={14} /> Add member
            </button>
          )}
        </div>
        {myDoctors.length === 0 ? (
          <Card>
            <EmptyState icon={Stethoscope} title="Build the care team"
              body={`Add ${r.nickname || r.name.split(' ')[0]}'s doctors, nurses and specialists so their details are close at hand. Someone who helps more than one person can be shared.`}
              actionLabel={canEdit ? 'Add member' : null} onAction={canEdit ? () => setShowDoctor('new') : null} />
          </Card>
        ) : myDoctors.map(d => {
          const shared = sharingLabel(d, recipients, r.id);
          const multi = isSharedWithAll(d) ? recipients.length > 1 : memberRecipientIds(d).length > 1;
          const sub = [d.role && d.role !== 'Doctor' ? d.role : null, d.specialty].filter(Boolean).join(' · ');
          return (
            <Card key={d.id}>
              {removingMember === d.id ? (() => {
                const linkedAppts = appointments.filter(a => a.recipientId === r.id && a.doctorId === d.id && new Date(a.date) >= new Date());
                return (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <Trash2 size={15} color={C.coral} style={{ flexShrink: 0 }} />
                  <span style={{ fontSize: 13, fontWeight: 600, color: C.text, flex: 1, minWidth: 180 }}>
                    {multi ? <>Remove <strong>{d.name}</strong> from {r.nickname || r.name.split(' ')[0]}'s team, or delete them for everyone?</> : <>Remove <strong>{d.name}</strong> from the care team?</>}
                  </span>
                  </div>
                  {linkedAppts.length > 0 && (
                    <div style={{ background: '#fffbeb', border: '1px solid #f0d06040', borderRadius: 8, padding: '8px 12px', fontSize: 12, color: '#7a5a00', display: 'flex', alignItems: 'center', gap: 6 }}>
                      <AlertTriangle size={13} color="#b08020" style={{ flexShrink: 0 }} />
                      {linkedAppts.length === 1 ? '1 upcoming appointment' : `${linkedAppts.length} upcoming appointments`} with {d.name} will still be on the schedule.
                    </div>
                  )}
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {multi && (
                      <button onClick={() => { const f = withoutRecipient(d, r.id, recipients); if (f) onUpdateDoctor?.(d.id, f); else onDeleteDoctor(d.id); setRemovingMember(null); }}
                        style={{ background: C.roseLight, color: C.roseDark, border: 'none', borderRadius: 8, padding: '6px 12px', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
                        Remove from {r.nickname || r.name.split(' ')[0]}
                      </button>
                    )}
                    <button onClick={() => { onDeleteDoctor(d.id); setRemovingMember(null); }}
                      style={{ background: C.coral, color: '#fff', border: 'none', borderRadius: 8, padding: '6px 12px', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
                      {multi ? 'Delete for everyone' : 'Remove'}
                    </button>
                    <button onClick={() => setRemovingMember(null)} style={{ background: C.bgWarm, color: C.muted, border: 'none', borderRadius: 8, padding: '6px 12px', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>Cancel</button>
                  </div>
                </div>
                );
              })() : (
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14 }}>
                  <div style={{ width: 42, height: 42, borderRadius: '50%', background: col + '18', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <Stethoscope size={18} color={col} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ fontSize: 15, fontWeight: 700, color: C.text }}>{d.name}</p>
                    {sub && <p style={{ fontSize: 12, color: col, fontWeight: 600, marginTop: 2 }}>{sub}</p>}
                    {d.practiceName && <p style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>{d.practiceName}</p>}
                    {(d.phone || d.address) && <p style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>{d.phone}{d.phone && d.address ? ' · ' : ''}{d.address}</p>}
                    {d.notes && <p style={{ fontSize: 12, color: C.mutedLight, marginTop: 4 }}>{d.notes}</p>}
                    {shared && (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, marginTop: 8, background: C.bgWarm, border: `1px solid ${C.border}`, color: C.muted, borderRadius: 20, padding: '2px 10px', fontSize: 11, fontWeight: 600 }}>
                        <Users size={11} /> {shared}
                      </span>
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexShrink: 0 }}>
                    {d.phone && (
                      <a href={`tel:${d.phone}`} title="Call" style={{ width: 34, height: 34, background: col + '18', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' }}>
                        <Phone size={14} color={col} />
                      </a>
                    )}
                    {canEdit && (
                      <>
                        <button onClick={() => setShowDoctor(d)} title="Edit" style={{ width: 34, height: 34, background: 'none', border: 'none', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: C.muted }}>
                          <Pencil size={14} />
                        </button>
                        <DelBtn onClick={() => setRemovingMember(d.id)} />
                      </>
                    )}
                  </div>
                </div>
              )}
            </Card>
          );
        })}
      </Tabs.Panel>

      <Tabs.Panel value="guidance">
          <div style={{ background: 'linear-gradient(135deg, #e8eff8, #f0eaf8)', borderRadius: 20, padding: 16, marginBottom: 16 }}>
            <p style={{ fontSize: 14, fontWeight: 800, color: C.text }}>Personalised guidance for {r.name}</p>
            <p style={{ fontSize: 13, color: C.muted, marginTop: 4 }}>Based on {r.nickname}'s conditions and profile</p>
          </div>
          {r.conditions.filter(c => CAREGIVING_RECS[c]).length === 0
            ? <Card><EmptyState size="sm" icon={Sparkles} title="Guidance appears here" body={`Add ${r.nickname || r.name.split(' ')[0]}'s conditions and Aiden will suggest practical caregiving tips.`} actionLabel={canEdit ? 'Add conditions' : null} actionIcon={canEdit ? Pencil : null} onAction={canEdit ? () => setShowEdit(true) : null} /></Card>
            : r.conditions.map(cond => CAREGIVING_RECS[cond] ? (
              <Card key={cond}>
                <p style={{ fontSize: 15, fontWeight: 800, color: C.text, marginBottom: 12 }}>{cond}</p>
                {CAREGIVING_RECS[cond].map((rec, i) => (
                  <div key={i} style={{ display: 'flex', gap: 10, padding: '7px 0', alignItems: 'flex-start' }}>
                    <Check size={14} color={C.sage} style={{ marginTop: 2, flexShrink: 0 }} />
                    <p style={{ fontSize: 13, color: '#4a4038', lineHeight: 1.7 }}>{rec}</p>
                  </div>
                ))}
              </Card>
            ) : null)}
      </Tabs.Panel>

      {/* ── Changes ──────────────────────────────────────────────────────── */}
      <Tabs.Panel value="changes">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, gap: 10, flexWrap: 'wrap' }}>
            <p style={{ fontSize: 13, color: C.muted }}>Track health, location, medication, and other updates for {r.nickname || r.name}.</p>
            <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
              {changes.filter(c => c.recipientId === r.id).length > 0 && (
                <button
                  onClick={() => setShowTimeline(true)}
                  style={{ display: 'flex', alignItems: 'center', gap: 6, background: C.bgWarm, border: 'none', borderRadius: 12, padding: '8px 16px', fontSize: 13, fontWeight: 600, color: C.muted, cursor: 'pointer' }}>
                  <ScrollText size={13} /> Timeline
                </button>
              )}
              {canEdit && <button onClick={() => setShowAddChange(true)} style={{ display: 'flex', alignItems: 'center', gap: 6, background: col + '18', border: `1px solid ${col}30`, borderRadius: 12, padding: '8px 16px', fontSize: 13, fontWeight: 700, color: col, cursor: 'pointer' }}>
                <Plus size={13} /> Log change
              </button>}
            </div>
          </div>
          {changes.filter(c => c.recipientId === r.id).length === 0
            ? (
              <Card>
                <EmptyState size="sm" icon={Activity} title="No changes logged yet" body="Record health updates, moves and medication changes to build a timeline you can share with doctors." actionLabel={canEdit ? 'Log a change' : null} onAction={canEdit ? () => setShowAddChange(true) : null} />
              </Card>
            )
            : changes
                .filter(c => c.recipientId === r.id)
                .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
                .map(c => {
                  const ct = CHANGE_TYPES.find(t => t.id === c.type) || CHANGE_TYPES[3];
                  const fmtDate = d => { const dt = new Date(d + 'T00:00:00'); return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); };
                  return (
                    <Card key={c.id}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
                        <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start', flex: 1, minWidth: 0 }}>
                          <div style={{ width: 36, height: 36, borderRadius: '50%', background: ct.color + '18', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><span style={{ fontSize: 12, fontWeight: 800, color: ct.color }}>{ct.label[0]}</span></div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 4 }}>
                              <span style={{ background: ct.color + '18', color: ct.color, borderRadius: 12, padding: '2px 9px', fontSize: 11, fontWeight: 700 }}>{ct.label}</span>
                              <span style={{ fontSize: 12, color: C.mutedLight }}>{fmtDate(c.date)}</span>
                            </div>
                            <p style={{ fontSize: 14, fontWeight: 700, color: C.text, marginBottom: c.details ? 6 : 0 }}>{c.title}</p>
                            {c.details && <p style={{ fontSize: 13, color: C.muted, lineHeight: 1.6 }}>{c.details}</p>}
                          </div>
                        </div>
                        {canEdit && <DelBtn onClick={() => onDeleteChange(c.id)} />}
                      </div>
                    </Card>
                  );
                })
          }
      </Tabs.Panel>

      {/* ── Notes ────────────────────────────────────────────────────────── */}
      <Tabs.Panel value="notes">
          <Card>
            <SectionLabel>Care notes</SectionLabel>
            {r.notes
              ? <p style={{ fontSize: 14, color: '#4a4038', lineHeight: 1.8 }}>{r.notes}</p>
              : <EmptyState size="sm" icon={StickyNote} title="No notes yet" body="Jot down routines, preferences and anything others should know." actionLabel={canEdit ? 'Add notes' : null} actionIcon={canEdit ? Pencil : null} onAction={canEdit ? () => setShowEdit(true) : null} />}
          </Card>
      </Tabs.Panel>

      {/* ── Documents ──────────────────────────────────────────────────── */}
      <Tabs.Panel value="docs">
        <div>
          <input ref={rdocFileRef} type="file" accept=".png,.jpg,.jpeg,.pdf,.doc,.docx" style={{ display: 'none' }} onChange={handleRdocUpload} />

          {/* Doc type picker modal */}
          {showDocTypePick && (
            <Dialog.Root open={true} onOpenChange={(open) => { if (!open) setShowDocTypePick(false); }}>
              <Dialog.Portal>
                <Dialog.Backdrop style={{ position: 'fixed', inset: 0, background: 'rgba(38,32,26,0.4)', zIndex: 400 }} />
                <Dialog.Popup style={{ position: 'fixed', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, zIndex: 401 }}>
              <div style={{ background: '#fff', borderRadius: 22, padding: '28px 28px 24px', width: '100%', maxWidth: 380, boxShadow: '0 8px 40px rgba(140,60,40,0.15)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
                  <h2 style={{ fontFamily: serif, fontSize: 18, color: C.text, margin: 0 }}>What type of document?</h2>
                  <button onClick={() => setShowDocTypePick(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 4 }}><X size={18} color={C.muted} /></button>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {DOC_TYPES.map(t => (
                    <button key={t} onClick={() => { setPendingDocType(t); setShowDocTypePick(false); rdocFileRef.current?.click(); }}
                      style={{ width: '100%', textAlign: 'left', background: '#faf9f7', border: 'none', borderRadius: 10, padding: '12px 16px', fontSize: 14, fontWeight: 500, color: C.text, cursor: 'pointer' }}>
                      {t}
                    </button>
                  ))}
                </div>
              </div>
                </Dialog.Popup>
              </Dialog.Portal>
            </Dialog.Root>
          )}

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
            <p style={{ fontSize: 13, color: C.muted }}>Wills, directives & legal records for {r.nickname || r.name.split(' ')[0]}.</p>
            {canEdit && (
              <button onClick={() => setShowDocTypePick(true)} disabled={ruploading}
                style={{ display: 'flex', alignItems: 'center', gap: 6, background: ruploading ? C.border : col, color: '#fff', border: 'none', borderRadius: 10, padding: '8px 16px', fontSize: 13, fontWeight: 700, cursor: ruploading ? 'default' : 'pointer' }}>
                <Upload size={14} /> {ruploading ? 'Uploading…' : 'Upload'}
              </button>
            )}
          </div>

          {rdocError && (
            <div style={{ background: '#fdf5f5', borderRadius: 12, padding: '10px 14px', marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
              <AlertCircle size={14} color={C.coral || '#e05050'} style={{ flexShrink: 0 }} />
              <p style={{ fontSize: 13, color: C.coral || '#e05050' }}>{rdocError}</p>
            </div>
          )}

          {rdocsLoading && <div style={{ textAlign: 'center', padding: '40px 0', color: C.mutedLight }}>Loading…</div>}

          {!rdocsLoading && rdocs.length === 0 && !rdocError && (
            <EmptyState icon={FileText} title="No documents yet"
              body={`Upload ${r.nickname || r.name.split(' ')[0]}'s will, directives, insurance cards or medical records — PDF, image or Word doc.`}
              actionLabel={canEdit ? 'Upload a document' : null} actionIcon={canEdit ? Upload : null} onAction={canEdit ? () => setShowDocTypePick(true) : null} />
          )}

          {!rdocsLoading && rdocs.map(d => {
            const meta = fileTypeMeta(d.name, d.contentType);
            const isDel = rdeletingDoc === d.fullPath;
            return (
              <div key={d.fullPath} style={{ ...card, marginBottom: 16 }}>
                {isDel ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <Trash2 size={14} color={C.coral || '#e05050'} style={{ flexShrink: 0 }} />
                    <span style={{ fontSize: 13, fontWeight: 600, color: C.text, flex: 1 }}>Delete <strong>{d.name}</strong>?</span>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button onClick={() => handleRdocDelete(d)} style={{ background: '#c0392b', color: '#fff', border: 'none', borderRadius: 8, padding: '5px 12px', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>Delete</button>
                      <button onClick={() => setRdeletingDoc(null)} style={{ background: 'none', border: 'none', fontSize: 12, color: C.muted, cursor: 'pointer' }}>Cancel</button>
                    </div>
                  </div>
                ) : (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                    <div style={{ width: 40, height: 40, background: meta.color + '18', borderRadius: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      {meta.isImg ? <ImageIcon size={18} color={meta.color} /> : <FileText size={18} color={meta.color} />}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      {d.docType && (
                        <span style={{ display: 'inline-block', background: col + '14', color: col, borderRadius: 6, padding: '2px 7px', fontSize: 11, fontWeight: 700, marginBottom: 3, letterSpacing: 0.3 }}>{d.docType}</span>
                      )}
                      <p style={{ fontSize: 14, fontWeight: 600, color: C.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.name}</p>
                      <p style={{ fontSize: 12, color: C.mutedLight }}>{meta.label}{d.size ? ` · ${fmtDocSize(d.size)}` : ''}{d.uploadedAt ? ` · ${fmtDocDate(d.uploadedAt)}` : ''}</p>
                      <AddedBy item={d} />
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                      <button onClick={() => handleRdocDownload(d)} style={{ width: 34, height: 34, background: col + '18', border: 'none', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
                        <Download size={15} color={col} />
                      </button>
                      {canEdit && (
                        <button onClick={() => setRdeletingDoc(d.fullPath)} style={{ width: 34, height: 34, background: C.bgWarm || '#f5f0eb', border: 'none', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
                          <Trash2 size={15} color={C.mutedLight} />
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          {!rdocsLoading && rdocs.length > 0 && canEdit && (
            <button onClick={() => setShowDocTypePick(true)} disabled={ruploading}
              style={{ width: '100%', border: `1.5px dashed ${col}`, borderRadius: 14, padding: 14, background: 'none', color: col, fontSize: 13, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 4 }}>
              <Plus size={15} /> Upload another
            </button>
          )}
        </div>
      </Tabs.Panel>

      {/* ── Insurance ──────────────────────────────────────────────────────── */}
      <Tabs.Panel value="insurance">
        <div style={{ paddingTop: 16 }}>
          <Card><SectionLabel>Insurance cards</SectionLabel>{insuranceCards}</Card>
          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 20 }}>
            {[['refills','Refills'],['claims','Claims'],['priorauth','Prior Auth'],['appeal','Appeal']].map(([id, label]) => (
              <button key={id} onClick={() => setInsuranceTab(id)} style={{ padding: '6px 14px', borderRadius: 8, border: `1px solid ${insuranceTab === id ? col : col+'30'}`, fontSize: 12, fontWeight: insuranceTab === id ? 700 : 500, color: insuranceTab === id ? col : C.muted, background: insuranceTab === id ? col+'15' : 'transparent', cursor: 'pointer' }}>{label}</button>
            ))}
          </div>
          {insuranceTab === 'refills' && <RefillTracker refills={refills.filter(rx => rx.recipientId === r.id)} recipients={[r]} onAdd={onAddRefill} onUpdate={onUpdateRefill} onDelete={onDeleteRefill} embedded />}
          {insuranceTab === 'claims' && <Claims claims={claims.filter(c => c.recipientId === r.id)} recipients={[r]} onAdd={onAddClaim} onUpdate={onUpdateClaim} onDelete={onDeleteClaim} embedded />}
          {insuranceTab === 'priorauth' && <PriorAuth priorAuths={priorAuths.filter(p => p.recipientId === r.id)} recipients={[r]} onAdd={onAddPriorAuth} onUpdate={onUpdatePriorAuth} onDelete={onDeletePriorAuth} embedded />}
          {insuranceTab === 'appeal' && <AppealBuilder recipients={[r]} claims={claims.filter(c => c.recipientId === r.id)} priorAuths={priorAuths.filter(p => p.recipientId === r.id)} embedded />}
        </div>
      </Tabs.Panel>

      {/* ── Digest ─────────────────────────────────────────────────────────── */}
      <Tabs.Panel value="digest">
        <FamilyDigest recipients={[r]} appointments={appointments} changes={changes} />
      </Tabs.Panel>

        </div>
      </div>
    </Tabs.Root>
  );
}

// ─── Recipients list view ───────────────────────────────────────────────────────
function AssignmentPickerModal({ recipient, orgMembers, onClose, onSave }) {
  const [selected, setSelected] = useState(new Set(recipient.assignedTo || []));

  function toggle(uid) {
    setSelected(prev => {
      const next = new Set(prev);
      next.has(uid) ? next.delete(uid) : next.add(uid);
      return next;
    });
  }

  const ROLE_ORDER = { owner: 0, admin: 1, caregiver: 2, viewer: 3 };
  const sorted = [...orgMembers].sort((a, b) => (ROLE_ORDER[a.role] ?? 9) - (ROLE_ORDER[b.role] ?? 9));

  return (
    <ModalWrap onClose={onClose} maxWidth={420}>
      <ModalHeader title={`Assign caregivers — ${recipient.name}`} onClose={onClose} />
      <div style={{ padding: '0 24px 8px' }}>
        <p style={{ fontSize: 13, color: C.muted, marginBottom: 16 }}>
          Selected caregivers will see this recipient highlighted under "My recipients."
        </p>
        {sorted.map(m => {
          const on = selected.has(m.uid);
          const initials = (m.name || m.email || '?').split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase();
          return (
            <button key={m.uid} onClick={() => toggle(m.uid)}
              style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', borderRadius: 12, border: `1.5px solid ${on ? C.text : C.border}`, background: on ? C.text + '08' : '#fff', cursor: 'pointer', marginBottom: 8, textAlign: 'left' }}>
              <div style={{ width: 36, height: 36, borderRadius: '50%', background: on ? C.text + '20' : C.bgWarm, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 800, color: on ? C.text : C.muted, flexShrink: 0 }}>{initials}</div>
              <div style={{ flex: 1 }}>
                <p style={{ fontSize: 14, fontWeight: 700, color: C.text, margin: 0 }}>{m.name || m.email}</p>
                <p style={{ fontSize: 12, color: C.muted, margin: 0, textTransform: 'capitalize' }}>{m.role}</p>
              </div>
              {on && <Check size={16} color={C.text} />}
            </button>
          );
        })}
      </div>
      <ModalActions
        onConfirm={() => onSave([...selected])}
        confirmLabel="Save assignments"
        onClose={onClose}
      />
    </ModalWrap>
  );
}

export default function Care({
  recipients,
  canAddRecipient = true,
  onAddRecipient, onCreateRecipient, onUpdateRecipient, onDeleteRecipient,
  doctors, onAddDoctor, onUpdateDoctor, onDeleteDoctor, onLinkPhysicians,
  appointments, onAddAppointment, onDeleteAppointment, onUpdateAppointment,
  changes = [], onAddChange, onDeleteChange,
  resources = [], onAddResource, onUpdateResource, onDeleteResource,
  claims = [], onAddClaim, onUpdateClaim, onDeleteClaim,
  priorAuths = [], onAddPriorAuth, onUpdatePriorAuth, onDeletePriorAuth,
  refills = [], onAddRefill, onUpdateRefill, onDeleteRefill,
  initialRecipientId = null,
  orgMembers = [],
  orgRole = null,
  onViewRecipient = null,
  medications = [], onAddMedication, onUpdateMedication, onDeleteMedication,
  renderPersonal = null, // personal accounts: draws the merged Home and Care page instead of the list below
}) {
  const [selected, setSelected] = useState(
    () => initialRecipientId ? (recipients.find(r => r.id === initialRecipientId) ?? null) : null
  );
  useEffect(() => {
    if (selected) onViewRecipient?.('recipient', selected.name);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.id]);
  const [showModal, setShowModal] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [sharedDoctorPrompt, setSharedDoctorPrompt] = useState(null); // { newRecipient, suggestedDoctors }
  const [myRecipientsOnly, setMyRecipientsOnly] = useState(
    () => orgRole !== null && !['owner', 'admin'].includes(orgRole)
  );
  const [viewMode, setViewMode] = useState(
    () => localStorage.getItem('careViewMode') || (renderPersonal ? 'grid' : 'list')
  );
  function toggleViewMode(mode) {
    setViewMode(mode);
    localStorage.setItem('careViewMode', mode);
  }
  const [searchQuery, setSearchQuery] = useState('');
  const { org, user } = useAuth();
  // A new facility may only have the sample person: still offer the upload first
  const noResidents = !!org && recipients.every(r => r.isSample);
  const showSearch = !noResidents && recipients.length >= SEARCH_MIN;
  const showLevels = !!org && !noResidents;
  const query = showSearch ? searchQuery : ''; // never filter by a search that is hidden
  const [careLevels, setCareLevels] = useState([]);
  const listRecipients = recipients.filter(r => !myRecipientsOnly || (r.assignedTo || []).includes(user?.uid));
  const shownRecipients = listRecipients
    .filter(r => !showLevels || hasCareLevel(r, careLevels))
    .filter(r => matchesRecipient(r, query, org ? doctors : []));

  const currentSelected = selected ? recipients.find(r => r.id === selected.id) ?? null : null;

  async function handleAddRecipient(newR, extras) {
    const id = await onCreateRecipient(newR, extras);
    if (!id) return false;
    // Offer the rest of the care team; a physician named in the form is already added
    const named = physicianKey(extras.physician);
    const existing = doctors.filter(d => !memberAppliesTo(d, id) && !(named && physicianKey(d.name) === named));
    if (recipients.length > 0 && existing.length > 0) {
      setSharedDoctorPrompt({ newRecipient: { ...newR, id }, suggestedDoctors: existing });
    }
    return id;
  }

  function handleEdit(updated) {
    onUpdateRecipient(updated.id, updated);
    setSelected(updated);
  }
  // Saves only these fields, and says whether it worked
  async function handleSaveFields(id, fields) {
    const ok = await onUpdateRecipient(id, fields);
    if (ok) setSelected(s => (s?.id === id ? { ...s, ...fields } : s));
    return ok;
  }
  function handleDelete(id) {
    onDeleteRecipient(id);
    setSelected(null);
  }

  if (currentSelected) {
    return (
      <div className="care-profile">
        <RecipientDetail
          r={currentSelected}
          onBack={() => setSelected(null)}
          onEdit={handleEdit}
          onSaveFields={handleSaveFields}
          onDelete={handleDelete}
          doctors={doctors}
          onAddDoctor={onAddDoctor}
          onUpdateDoctor={onUpdateDoctor}
          onDeleteDoctor={onDeleteDoctor}
          appointments={appointments}
          onAddAppointment={onAddAppointment}
          onDeleteAppointment={onDeleteAppointment}
          onUpdateAppointment={onUpdateAppointment}
          recipients={recipients}
          changes={changes}
          onAddChange={onAddChange}
          onDeleteChange={onDeleteChange}
          resources={resources}
          onAddResource={onAddResource}
          onUpdateResource={onUpdateResource}
          onDeleteResource={onDeleteResource}
          claims={claims}
          onAddClaim={onAddClaim}
          onUpdateClaim={onUpdateClaim}
          onDeleteClaim={onDeleteClaim}
          priorAuths={priorAuths}
          onAddPriorAuth={onAddPriorAuth}
          onUpdatePriorAuth={onUpdatePriorAuth}
          onDeletePriorAuth={onDeletePriorAuth}
          refills={refills}
          onAddRefill={onAddRefill}
          onUpdateRefill={onUpdateRefill}
          onDeleteRefill={onDeleteRefill}
          orgMembers={orgMembers}
          orgRole={orgRole}
          medications={medications}
          onAddMedication={onAddMedication}
          onUpdateMedication={onUpdateMedication}
          onDeleteMedication={onDeleteMedication}
        />
      </div>
    );
  }

  const notices = (
    <>
        {sharedDoctorPrompt && (() => {
          const { newRecipient, suggestedDoctors } = sharedDoctorPrompt;
          const firstName = newRecipient.nickname || newRecipient.name.split(' ')[0];
          return (
            <div style={{ background: '#edf4f8', border: '1px solid #b0d0e840', borderRadius: 14, padding: '14px 18px', marginBottom: 20 }}>
              <p style={{ fontSize: 14, fontWeight: 700, color: '#2a5070', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Stethoscope size={15} color="#2a5070" /> Add existing care team to {firstName}?
              </p>
              <p style={{ fontSize: 13, color: '#4a7090', marginBottom: 12, lineHeight: 1.5 }}>
                You already have {suggestedDoctors.length === 1 ? '1 doctor' : `${suggestedDoctors.length} doctors`} on file. Want to add {suggestedDoctors.length === 1 ? 'them' : 'any of them'} to {firstName}'s care team too?
              </p>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
                {suggestedDoctors.slice(0, 5).map(d => (
                  <span key={d.id} style={{ background: 'rgba(255,255,255,0.8)', border: '1px solid #b0d0e860', borderRadius: 8, padding: '4px 10px', fontSize: 12, fontWeight: 600, color: '#2a5070' }}>{d.name}</span>
                ))}
                {suggestedDoctors.length > 5 && <span style={{ fontSize: 12, color: '#4a7090', alignSelf: 'center' }}>+{suggestedDoctors.length - 5} more</span>}
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button onClick={() => { setSelected(recipients.find(r => r.id === newRecipient.id) ?? null); setSharedDoctorPrompt(null); }}
                  style={{ background: '#2a5070', color: '#fff', border: 'none', borderRadius: 8, padding: '7px 14px', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
                  Open {firstName}'s profile to add them
                </button>
                <button onClick={() => setSharedDoctorPrompt(null)}
                  style={{ background: 'none', border: 'none', fontSize: 13, color: '#4a7090', cursor: 'pointer', padding: '7px 10px' }}>
                  Skip
                </button>
              </div>
            </div>
          );
        })()}

        {!org && !canAddRecipient && (
          <div style={{ background: '#fffbeb', border: '1px solid #f0d060', borderRadius: 14, padding: '12px 16px', marginBottom: 20, display: 'flex', alignItems: 'center', gap: 10 }}>
            <AlertTriangle size={16} color="#7a5a00" />
            <div>
              <p style={{ fontSize: 13, fontWeight: 700, color: '#7a5a00', margin: 0 }}>3-recipient limit reached</p>
              <p style={{ fontSize: 12, color: '#9a7a20', margin: 0 }}>Individual accounts support up to 3 care recipients. <Link to="/account" style={{ color: '#7a5a00', fontWeight: 700 }}>Upgrade to Business</Link> to add more.</p>
            </div>
          </div>
        )}
    </>
  );

  if (renderPersonal) {
    return (
      <>
        {showModal && <AddRecipientModal onClose={() => setShowModal(false)} onAdd={handleAddRecipient} doctors={doctors} orgMembers={orgMembers} orgRole={orgRole} />}
        {renderPersonal({
          notices, viewMode, searchQuery, canAddRecipient,
          onViewMode: toggleViewMode,
          onSearch: setSearchQuery,
          onOpenRecipient: id => setSelected(recipients.find(r => r.id === id) ?? null),
          onAddRecipient: () => setShowModal(true),
        })}
      </>
    );
  }

  return (
    <div className="page-body">
      {showModal && <AddRecipientModal onClose={() => setShowModal(false)} onAdd={handleAddRecipient} doctors={doctors} orgMembers={orgMembers} orgRole={orgRole} />}
      {showImport && (
        <ImportRecipientsModal
          onClose={() => setShowImport(false)}
          onImport={r => onAddRecipient(r)}
          onUpdate={(id, data) => onUpdateRecipient(id, data)}
          existingRecipients={recipients.filter(r => !r.isSample)}
          doctors={doctors}
          onLinkPhysicians={onLinkPhysicians}
        />
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 28 }}>
        <div>
          <h1 style={{ fontFamily: serif, fontSize: 32, fontWeight: 600, color: C.text, letterSpacing: -0.5 }}>Care Recipients</h1>
          {orgMembers.length > 0 && recipients.length > 0 && (
            <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
              <button onClick={() => setMyRecipientsOnly(false)} style={{ fontSize: 12, fontWeight: 600, padding: '4px 12px', borderRadius: 20, border: 'none', cursor: 'pointer', background: !myRecipientsOnly ? C.text : C.bgWarm, color: !myRecipientsOnly ? '#fff' : C.muted }}>All</button>
              <button onClick={() => setMyRecipientsOnly(true)} style={{ fontSize: 12, fontWeight: 600, padding: '4px 12px', borderRadius: 20, border: 'none', cursor: 'pointer', background: myRecipientsOnly ? C.text : C.bgWarm, color: myRecipientsOnly ? '#fff' : C.muted }}>My recipients</button>
            </div>
          )}
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          {/* List / Grid toggle */}
          <div style={{ display: recipients.length ? 'flex' : 'none', background: C.bgWarm, borderRadius: 10, padding: 3, gap: 2 }}>
            {[['list', LayoutList], ['grid', LayoutGrid]].map(([mode, Icon]) => (
              <button key={mode} onClick={() => toggleViewMode(mode)}
                title={mode === 'list' ? 'List view' : 'Grid view'}
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 32, height: 32, borderRadius: 7, border: 'none', cursor: 'pointer', background: viewMode === mode ? '#fff' : 'transparent', boxShadow: viewMode === mode ? '0 1px 4px rgba(0,0,0,0.1)' : 'none', color: viewMode === mode ? C.text : C.mutedLight, transition: 'all 0.15s' }}>
                <Icon size={15} />
              </button>
            ))}
          </div>
          {org && canAddRecipient && !noResidents && (
            <button onClick={() => setShowImport(true)} style={{ display: 'flex', alignItems: 'center', gap: 6, background: C.roseDark, border: `1px solid ${C.roseDark}`, borderRadius: 12, padding: '9px 18px', fontSize: 13, fontWeight: 700, color: '#fff', cursor: 'pointer' }}>
              <Upload size={14} /> Upload residents
            </button>
          )}
          {org && (noResidents || !canAddRecipient) ? null : canAddRecipient ? (
            <button onClick={() => setShowModal(true)} style={{ display: 'flex', alignItems: 'center', gap: 6, background: C.roseLight, border: `1px solid ${C.rose}30`, borderRadius: 12, padding: '9px 18px', fontSize: 13, fontWeight: 700, color: C.roseDark, cursor: 'pointer' }}>
              <Plus size={14} /> {org ? 'Add resident' : 'Add care recipient'}
            </button>
          ) : (
            <Link to="/account" style={{ display: 'flex', alignItems: 'center', gap: 6, background: C.bgWarm, border: 'none', borderRadius: 12, padding: '9px 18px', fontSize: 13, fontWeight: 700, color: C.muted, textDecoration: 'none' }} title="3-recipient limit reached — upgrade to Business">
              <Plus size={14} /> Add care recipient
            </Link>
          )}
        </div>
      </div>
      {notices}

      {noResidents && (
        <NoResidents
          onUpload={canAddRecipient ? () => setShowImport(true) : null}
          onAdd={() => setShowModal(true)}
        />
      )}

      {recipients.length === 0 ? (!org && (
        <EmptyState
          art="people"
          title="Who are you caring for?"
          body="Add the people in your care — a parent, sibling, partner, or anyone you support. Aiden will help you track their appointments, medications, doctors, and more."
          note="Individual accounts: up to 3 care recipients free."
          actionLabel="Add your first care recipient"
          onAction={() => setShowModal(true)}
          features={['Track appointments', 'Manage medications', 'Organize doctors', 'Store insurance info']}
        />
      )) : (
        <>
          {showSearch && <RecipientSearch value={searchQuery} onChange={setSearchQuery} business={!!org} />}
          {showLevels && <CareLevelFilter residents={listRecipients} selected={careLevels} onChange={setCareLevels} />}
          {(query.trim() || careLevels.length > 0) && shownRecipients.length === 0 && <NoSearchResults query={query} business={!!org} careLevels={careLevels} />}
          {viewMode === 'list' ? (
            /* ── List view ── */
            shownRecipients.map(r => {
                const col = rColor(r.id, recipients);
                const assignedMembers = orgMembers.length > 0
                  ? (r.assignedTo || []).map(uid => orgMembers.find(m => m.uid === uid)).filter(Boolean)
                  : [];
                return (
                  <button key={r.id} onClick={() => setSelected(r)}
                    className="card-link" style={{ ...card, width: '100%', border: 'none', textAlign: 'left', cursor: 'pointer', marginBottom: 16, display: 'flex', alignItems: 'center', gap: 16 }}>
                    <RecipientAvatar r={r} col={col} size={52} fontSize={17} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 10px', marginBottom: 4 }}>
                        <span style={{ fontSize: 17, fontWeight: 800, color: C.text }}>{r.name}</span>
                        <span style={{ fontSize: 11, color: C.muted, background: C.bgWarm, borderRadius: 10, padding: '2px 8px', fontWeight: 600 }}>{r.relationship}</span>
                        {org && <CareLevelTags levels={r.careLevels} />}
                        {r.isSample && <span style={SAMPLE_BADGE_STYLE}>Sample</span>}
                      </div>
                      {org && <p style={{ fontSize: 13, fontWeight: 600, color: C.text, marginBottom: 4 }}>{residentFacts(r)}</p>}
                      <p style={{ fontSize: 13, color: C.muted, marginBottom: org ? 4 : 10 }}>
                        {(calcAge(r.birthdate) ?? r.age) ? `Age ${calcAge(r.birthdate) ?? r.age}` : ''}{(calcAge(r.birthdate) ?? r.age) && r.conditions.length > 0 ? ' · ' : ''}{r.conditions.length > 0 ? `${r.conditions[0]}${r.conditions.length > 1 ? ` +${r.conditions.length - 1} more` : ''}` : ''}
                      </p>
                      {org && <FamilyContactLine r={r} style={{ marginBottom: 10 }} />}
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                        {(r.insurancePlans || []).map(p => (
                          <span key={p} style={{ background: (INSURANCE_INFO[p]?.color || '#71656B') + '18', color: INSURANCE_INFO[p]?.color || '#71656B', borderRadius: 12, padding: '3px 10px', fontSize: 11, fontWeight: 700 }}>{INSURANCE_INFO[p]?.shortName || p}</span>
                        ))}
                        {assignedMembers.length > 0 && (
                          <span style={{ display: 'flex', alignItems: 'center', gap: 4, marginLeft: 4 }}>
                            <Users size={11} color={C.mutedLight} />
                            {assignedMembers.slice(0, 3).map(m => {
                              const ini = (m.name || m.email || '?').split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase();
                              return <span key={m.uid} title={m.name || m.email} style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 20, height: 20, borderRadius: '50%', background: col + '25', color: col, fontSize: 9, fontWeight: 800, border: `1px solid ${col}50` }}>{ini}</span>;
                            })}
                            {assignedMembers.length > 3 && <span style={{ fontSize: 11, color: C.mutedLight }}>+{assignedMembers.length - 3}</span>}
                          </span>
                        )}
                      </div>
                    </div>
                    <ChevronRight size={18} color={C.border} style={{ flexShrink: 0 }} />
                  </button>
                );
              })
          ) : (
            /* ── Grid view — 3 per row, fewer on small screens (see .care-grid) ── */
            <div className="care-grid" style={{ display: 'grid', gap: 16 }}>
              {shownRecipients.map(r => {
                  const col = rColor(r.id, recipients);
                  const assignedMembers = orgMembers.length > 0
                    ? (r.assignedTo || []).map(uid => orgMembers.find(m => m.uid === uid)).filter(Boolean)
                    : [];
                  const age = calcAge(r.birthdate) ?? r.age;
                  return (
                    <button key={r.id} onClick={() => setSelected(r)}
                      className="card-link" style={{ ...card, border: 'none', textAlign: 'center', cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 0 }}>
                      <RecipientAvatar r={r} col={col} size={64} fontSize={22} />
                      <div style={{ marginTop: 14, width: '100%' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, marginBottom: 4, flexWrap: 'wrap' }}>
                          <span style={{ fontSize: 15, fontWeight: 800, color: C.text }}>{r.name}</span>
                          {r.isSample && <span style={SAMPLE_BADGE_STYLE}>Sample</span>}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                          <span style={{ fontSize: 11, color: C.muted, background: C.bgWarm, borderRadius: 10, padding: '2px 8px', fontWeight: 600 }}>{r.relationship}</span>
                          {age != null && <span style={{ fontSize: 11, color: C.muted }}>Age {age}</span>}
                          {org && <CareLevelTags levels={r.careLevels} />}
                        </div>
                        {org && <p style={{ fontSize: 13, fontWeight: 600, color: C.text, marginBottom: 6 }}>{residentFacts(r)}</p>}
                        {r.conditions.length > 0 && (
                          <p style={{ fontSize: 12, color: C.muted, marginBottom: 10, lineHeight: 1.4 }}>
                            {r.conditions[0]}{r.conditions.length > 1 ? ` +${r.conditions.length - 1}` : ''}
                          </p>
                        )}
                        {org && <FamilyContactLine r={r} icon={false} style={{ justifyContent: 'center', marginBottom: 10 }} />}
                        {(r.insurancePlans || []).length > 0 && (
                          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', justifyContent: 'center', marginBottom: assignedMembers.length > 0 ? 8 : 0 }}>
                            {(r.insurancePlans || []).slice(0, 3).map(p => (
                              <span key={p} style={{ background: (INSURANCE_INFO[p]?.color || '#71656B') + '18', color: INSURANCE_INFO[p]?.color || '#71656B', borderRadius: 10, padding: '2px 8px', fontSize: 10, fontWeight: 700 }}>{INSURANCE_INFO[p]?.shortName || p}</span>
                            ))}
                          </div>
                        )}
                        {assignedMembers.length > 0 && (
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 3 }}>
                            <Users size={10} color={C.mutedLight} />
                            {assignedMembers.slice(0, 4).map(m => {
                              const ini = (m.name || m.email || '?').split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase();
                              return <span key={m.uid} title={m.name || m.email} style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 18, height: 18, borderRadius: '50%', background: col + '25', color: col, fontSize: 8, fontWeight: 800, border: `1px solid ${col}50` }}>{ini}</span>;
                            })}
                            {assignedMembers.length > 4 && <span style={{ fontSize: 10, color: C.mutedLight }}>+{assignedMembers.length - 4}</span>}
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
            </div>
          )}

          {org ? null : canAddRecipient ? (
            <button onClick={() => setShowModal(true)} style={{ width: '100%', border: `2px dashed ${C.border}`, borderRadius: 20, padding: 20, background: 'none', color: C.mutedLight, fontSize: 14, fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: viewMode === 'grid' ? 14 : 0 }}>
              <Plus size={16} /> Add a care recipient
            </button>
          ) : (
            <Link to="/account" style={{ width: '100%', border: `2px dashed ${C.border}`, borderRadius: 20, padding: 20, background: '#fffbeb', color: '#9a7a20', fontSize: 14, fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, textDecoration: 'none', marginTop: viewMode === 'grid' ? 14 : 0 }}>
              Limit reached · <span style={{ fontWeight: 700, color: '#7a5a00' }}>Upgrade to Business</span> to add more
            </Link>
          )}
        </>
      )}
    </div>
  );
}
