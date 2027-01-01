import { useState, useEffect } from 'react';
import {
  Link2, Plus, Trash2, Share2, ExternalLink, X,
  Search, Mail, MessageSquare, Pencil, Check, ChevronDown, HelpCircle, BookMarked, FileText,
} from 'lucide-react';
import { Dialog } from '@base-ui-components/react/dialog';
import useReadOnly from '../../useReadOnly';
import AddedBy from '../../components/AddedBy';
import { C, serif, card } from '../../theme';
import { pendo } from '../../pendo';
import ModalFooter from '../../components/ModalFooter';
import EmptyState from '../../components/EmptyState';
import LegalDocs from './LegalDocs';
import { useFieldErrors, FieldError, ERROR_RED, requiredError, urlError, firstError, emailError, phoneError } from '../../validation';

const CATEGORIES = ['Medical', 'Legal', 'Caregiver Support', 'Financial', 'Community', 'Other'];

const FAQ_ITEMS = [
  {
    q: 'What is the difference between Medicare and Medicaid?',
    a: 'Medicare is a federal health insurance program primarily for people 65+ or those with certain disabilities, regardless of income. Medicaid is a joint federal-state program providing health coverage to low-income individuals and families. Some people qualify for both ("dual eligibles"). Medicare is administered federally; Medicaid eligibility and benefits vary by state.',
  },
  {
    q: 'What do Medicare Parts A, B, C, and D cover?',
    a: 'Part A covers hospital stays, short-term skilled nursing facility care, hospice, and some home health care. Part B covers doctor visits, outpatient services, preventive care, and medical equipment. Part C (Medicare Advantage) is offered through private insurers and bundles A, B, and usually D. Part D is prescription drug coverage, available as a standalone plan or included in Medicare Advantage.',
  },
  {
    q: 'What is Medigap (supplemental) insurance?',
    a: 'Medigap plans are sold by private insurers to cover costs that original Medicare doesn\'t pay — such as copays, coinsurance, and deductibles. They only work alongside original Medicare (Parts A and B) and cannot be combined with Medicare Advantage. Plans are standardized and labeled A through N, making comparison easier.',
  },
  {
    q: 'What is long-term care insurance?',
    a: 'Long-term care (LTC) insurance covers services for people who need help with daily activities — like bathing, dressing, or eating — due to aging, illness, or disability. It typically covers home care, adult day care, assisted living, and nursing home care. Medicare does not cover most long-term care. LTC insurance is best purchased before age 65, as premiums rise significantly with age.',
  },
  {
    q: 'What is the difference between assisted living and a nursing home?',
    a: 'Assisted living facilities offer housing, meals, and help with daily tasks for people who are mostly independent but need some support. Skilled nursing facilities (nursing homes) provide 24-hour medical care for those with serious health conditions or recovering from surgery or illness. Nursing homes accept Medicare (for short-term stays) and Medicaid; assisted living is usually private pay or covered by long-term care insurance.',
  },
  {
    q: 'Does Medicare cover home care or long-term care?',
    a: 'Medicare covers short-term, medically necessary home health care (skilled nursing, physical therapy) if you are homebound and your doctor orders it. It does not cover ongoing custodial care (bathing, dressing) at home unless skilled care is also needed. For extended home care or nursing home stays, you would need Medicaid, long-term care insurance, or private funds.',
  },
  {
    q: 'What caregiver support programs are available?',
    a: 'Many states offer Medicaid HCBS (Home and Community-Based Services) waivers, which fund home care to help seniors avoid nursing home placement. PACE (Program of All-inclusive Care for the Elderly) provides comprehensive care for those who qualify for nursing-home-level care but wish to remain at home. Area Agencies on Aging (AAA) can connect you with local services. AARP and the National Alliance for Caregiving also offer resources and support groups.',
  },
];

function FaqItem({ q, a }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button
        onClick={() => setOpen(o => !o)}
        style={{ width: '100%', background: 'none', border: 'none', padding: '6px 0', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, cursor: 'pointer', textAlign: 'left' }}
      >
        <span style={{ fontSize: 14, fontWeight: 600, color: C.text, lineHeight: 1.4 }}>{q}</span>
        <ChevronDown size={16} color={C.muted} style={{ flexShrink: 0, transform: open ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s' }} />
      </button>
      {open && (
        <p style={{ fontSize: 13, color: C.muted, lineHeight: 1.7, paddingBottom: 8, margin: 0 }}>{a}</p>
      )}
    </div>
  );
}

function normalizeUrl(u) {
  if (!u) return u;
  return /^https?:\/\//i.test(u.trim()) ? u.trim() : `https://${u.trim()}`;
}

// Hostname for analytics; null instead of throwing on a malformed URL
function urlDomain(u) {
  try { return new URL(u).hostname; } catch { return null; }
}

function isEmail(s) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim()); }
function isPhone(s) { return /^[\d\s\-+().]{7,}$/.test(s.trim()); }
function fmtPhone(s) { return s.replace(/\D/g, ''); }

// ─── Add / Edit resource modal ─────────────────────────────────────────────────
function ResourceModal({ initial, onClose, onSave }) {
  const [form, setForm] = useState({
    title:       initial?.title       || '',
    url:         initial?.url         || '',
    description: initial?.description || '',
    category:    initial?.category    || '',
  });
  const { errors, check } = useFieldErrors(sub => ({
    title: requiredError(form.title, 'Title', sub),
    url:   firstError(requiredError(form.url, 'URL', sub), urlError(form.url, sub)),
  }));
  const urlErr = errors.url;

  function set(k, v) { setForm(f => ({ ...f, [k]: v })); }

  function handleSave() {
    if (!check()) return;
    onSave({ ...form, url: normalizeUrl(form.url) });
    onClose();
  }

  const inp = (placeholder, key, type = 'text', multiline = false) => {
    const shared = {
      value: form[key],
      onChange: e => set(key, e.target.value),
      placeholder,
      style: {
        width: '100%', border: `1px solid ${errors[key] ? ERROR_RED : C.border}`,
        borderRadius: 10, padding: '10px 14px', fontSize: 14, color: C.text,
        outline: 'none', background: '#fff', boxSizing: 'border-box',
        fontFamily: 'inherit', resize: multiline ? 'vertical' : 'none',
      },
    };
    return multiline ? <textarea rows={3} {...shared} /> : <input type={type} {...shared} />;
  };

  return (
    <Dialog.Root open={true} onOpenChange={(open) => { if (!open) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Backdrop style={{ position: 'fixed', inset: 0, background: 'rgba(38,32,26,0.5)', zIndex: 200 }} />
        <Dialog.Popup style={{ position: 'fixed', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20, zIndex: 201 }}>
      <div style={{ background: '#fff', borderRadius: 20, padding: '28px 28px 0', width: '100%', maxWidth: 480, maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 8px 40px rgba(0,0,0,0.18)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 22 }}>
          <h2 style={{ fontFamily: serif, fontSize: 22, color: C.text }}>{initial ? 'Edit resource' : 'Add resource link'}</h2>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 4 }}>
            <X size={18} color={C.muted} />
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <label style={{ fontSize: 12, fontWeight: 700, color: C.muted, letterSpacing: 0.5, textTransform: 'uppercase', display: 'block', marginBottom: 6 }}>Title *</label>
            {inp('e.g. Medicare Plan Finder', 'title')}
            <FieldError msg={errors.title} />
          </div>
          <div>
            <label style={{ fontSize: 12, fontWeight: 700, color: C.muted, letterSpacing: 0.5, textTransform: 'uppercase', display: 'block', marginBottom: 6 }}>URL *</label>
            {inp('https://example.com', 'url', 'url')}
            <FieldError msg={urlErr} />
          </div>
          <div>
            <label style={{ fontSize: 12, fontWeight: 700, color: C.muted, letterSpacing: 0.5, textTransform: 'uppercase', display: 'block', marginBottom: 6 }}>Description</label>
            {inp('Optional — what is this link for?', 'description', 'text', true)}
          </div>
          <div>
            <label style={{ fontSize: 12, fontWeight: 700, color: C.muted, letterSpacing: 0.5, textTransform: 'uppercase', display: 'block', marginBottom: 8 }}>Category</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {CATEGORIES.map(c => (
                <button key={c} onClick={() => set('category', form.category === c ? '' : c)}
                  style={{ padding: '5px 14px', borderRadius: 20, border: `1.5px solid ${form.category === c ? C.rose : C.border}`, background: form.category === c ? C.roseLight : '#fafafa', color: form.category === c ? C.roseDark : C.muted, fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
                  {c}
                </button>
              ))}
            </div>
          </div>
        </div>

        <ModalFooter pad={28}>
          <button onClick={onClose} style={{ flex: 1, padding: '11px 0', border: 'none', borderRadius: 12, background: C.bgWarm, color: C.muted, fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>Cancel</button>
          <button onClick={handleSave}
            style={{ flex: 2, padding: '11px 0', border: 'none', borderRadius: 12, background: `linear-gradient(135deg, ${C.rose}, ${C.roseDark})`, color: '#fff', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>
            {initial ? 'Save changes' : 'Add link'}
          </button>
        </ModalFooter>
      </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

// ─── Share modal ───────────────────────────────────────────────────────────────
function ShareModal({ resource, recipients, onClose }) {
  const [method, setMethod]         = useState('sms'); // 'sms' | 'email'
  const [selRecip, setSelRecip]     = useState([]);    // recipient ids
  const [customInput, setCustomInput] = useState('');
  const [customErr, setCustomErr]     = useState('');
  const [customList, setCustomList] = useState([]);    // { contact, method }
  const [sent, setSent]             = useState(false);

  // Recipients that have the relevant contact info for the current method
  const eligibleRecips = recipients.filter(r => method === 'sms' ? r.phone : r.email);

  function toggleRecip(id) {
    setSelRecip(p => p.includes(id) ? p.filter(x => x !== id) : [...p, id]);
  }

  function addCustom() {
    const val = customInput.trim();
    if (!val) { setCustomErr(method === 'email' ? 'Enter an email address' : 'Enter a phone number'); return; }
    const err = val.includes('@') ? emailError(val) : phoneError(val);
    if (err) { setCustomErr(err); return; }
    setCustomErr('');
    if (customList.find(c => c.contact === val)) { setCustomInput(''); return; }
    const detectedMethod = isEmail(val) ? 'email' : 'sms';
    setCustomList(p => [...p, { contact: val, method: detectedMethod }]);
    setCustomInput('');
  }

  function removeCustom(contact) { setCustomList(p => p.filter(c => c.contact !== contact)); }

  function buildMsg() {
    const body = `${resource.title}\n${resource.url}${resource.description ? `\n\n${resource.description}` : ''}`;
    return body;
  }

  function share() {
    const msg = buildMsg();
    const encoded = encodeURIComponent(msg);

    // Collect all targets
    const smsTargets  = [
      ...selRecip.filter(id => { const r = recipients.find(x => x.id === id); return r?.phone; }).map(id => recipients.find(x => x.id === id).phone),
      ...customList.filter(c => c.method === 'sms').map(c => c.contact),
    ];
    const emailTargets = [
      ...selRecip.filter(id => { const r = recipients.find(x => x.id === id); return r?.email; }).map(id => recipients.find(x => x.id === id).email),
      ...customList.filter(c => c.method === 'email').map(c => c.contact),
    ];

    // Counts only: never phone numbers or email addresses
    pendo.track('resource_link_shared', {
      share_method: method, // selected tab: 'sms' | 'email'
      care_recipient_targets: selRecip.length,
      custom_contact_targets: customList.length,
      sms_targets_count: smsTargets.length,
      email_targets_count: emailTargets.length,
      resource_category: resource.category || null,
      url_domain: urlDomain(resource.url),
    });

    if (emailTargets.length) {
      const subj = encodeURIComponent(`Resource: ${resource.title}`);
      const body = encodeURIComponent(`Hi,\n\nI wanted to share this resource with you:\n\n${resource.title}\n${resource.url}${resource.description ? `\n\n${resource.description}` : ''}\n\nSent via Aiden`);
      window.open(`mailto:${emailTargets.join(',')}?subject=${subj}&body=${body}`);
    }
    // SMS — open one at a time (browser limitation)
    smsTargets.forEach((phone, i) => {
      const num = fmtPhone(phone);
      setTimeout(() => window.open(`sms:${num}?body=${encoded}`), i * 300);
    });

    setSent(true);
    setTimeout(onClose, 1200);
  }

  const hasTargets = selRecip.length > 0 || customList.length > 0;

  return (
    <Dialog.Root open={true} onOpenChange={(open) => { if (!open) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Backdrop style={{ position: 'fixed', inset: 0, background: 'rgba(38,32,26,0.5)', zIndex: 200 }} />
        <Dialog.Popup style={{ position: 'fixed', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20, zIndex: 201 }}>
      <div style={{ background: '#fff', borderRadius: 20, padding: '28px 28px 0', width: '100%', maxWidth: 480, boxShadow: '0 8px 40px rgba(0,0,0,0.18)', maxHeight: '90vh', overflowY: 'auto' }}>
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
          <div>
            <h2 style={{ fontFamily: serif, fontSize: 20, color: C.text, marginBottom: 4 }}>Share link</h2>
            <p style={{ fontSize: 13, color: C.muted }}>{resource.title}</p>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 4, flexShrink: 0 }}>
            <X size={18} color={C.muted} />
          </button>
        </div>

        {/* Link preview */}
        <div style={{ background: C.bgWarm, borderRadius: 12, padding: '10px 14px', marginBottom: 20, display: 'flex', gap: 10, alignItems: 'center' }}>
          <Link2 size={14} color={C.roseDark} style={{ flexShrink: 0 }} />
          <span style={{ fontSize: 13, color: C.text, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{resource.url}</span>
        </div>

        {/* Method toggle */}
        <div style={{ display: 'flex', gap: 8, marginBottom: 20 }}>
          {[{ id: 'sms', Icon: MessageSquare, label: 'SMS' }, { id: 'email', Icon: Mail, label: 'Email' }].map(({ id, Icon, label }) => (
            <button key={id} onClick={() => { setMethod(id); setSelRecip([]); }}
              style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7, padding: '9px 0', borderRadius: 12, border: `2px solid ${method === id ? C.rose : C.border}`, background: method === id ? C.roseLight : '#fff', color: method === id ? C.roseDark : C.muted, fontSize: 13, fontWeight: 700, cursor: 'pointer', transition: 'all 0.15s' }}>
              <Icon size={15} /> {label}
            </button>
          ))}
        </div>

        {/* Recipient chips */}
        {eligibleRecips.length > 0 && (
          <div style={{ marginBottom: 18 }}>
            <p style={{ fontSize: 11, fontWeight: 700, color: C.muted, letterSpacing: 0.5, textTransform: 'uppercase', marginBottom: 10 }}>Care recipients</p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {eligibleRecips.map(r => {
                const active = selRecip.includes(r.id);
                return (
                  <button key={r.id} onClick={() => toggleRecip(r.id)}
                    style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '7px 14px', borderRadius: 20, border: `1.5px solid ${active ? C.rose : C.border}`, background: active ? C.roseLight : '#fafafa', color: active ? C.roseDark : C.text, fontSize: 13, fontWeight: 600, cursor: 'pointer', transition: 'all 0.15s' }}>
                    {active && <Check size={12} />}
                    <span>{r.nickname || r.name.split(' ')[0]}</span>
                    <span style={{ fontSize: 11, color: C.muted }}>{method === 'sms' ? r.phone : r.email}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Custom contact input */}
        <div style={{ marginBottom: 20 }}>
          <p style={{ fontSize: 11, fontWeight: 700, color: C.muted, letterSpacing: 0.5, textTransform: 'uppercase', marginBottom: 10 }}>Add a contact</p>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              value={customInput}
              onChange={e => { setCustomInput(e.target.value); setCustomErr(''); }}
              onKeyDown={e => { if (e.key === 'Enter') addCustom(); }}
              placeholder={method === 'sms' ? 'Phone number' : 'Email address'}
              style={{ flex: 1, border: `1px solid ${customErr ? ERROR_RED : C.border}`, borderRadius: 10, padding: '9px 14px', fontSize: 14, color: C.text, outline: 'none', background: '#fff' }}
            />
            <button onClick={addCustom}
              style={{ background: C.roseDark, color: '#fff', border: 'none', borderRadius: 10, padding: '9px 16px', fontWeight: 700, cursor: 'pointer', fontSize: 13 }}>
              Add
            </button>
          </div>
          <FieldError msg={customErr} />
          {/* Custom contacts list */}
          {customList.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7, marginTop: 10 }}>
              {customList.map(({ contact, method: m }) => (
                <span key={contact} style={{ display: 'flex', alignItems: 'center', gap: 6, background: C.bgWarm, borderRadius: 20, padding: '4px 10px', fontSize: 12, fontWeight: 600, color: C.text }}>
                  {m === 'email' ? <Mail size={11} color={C.muted} /> : <MessageSquare size={11} color={C.muted} />}
                  {contact}
                  <button onClick={() => removeCustom(contact)} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, display: 'flex', alignItems: 'center', color: C.muted }}>
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Send */}
        <ModalFooter pad={28}>
        {sent ? (
          <div style={{ flex: 1, textAlign: 'center', padding: '14px 0', fontSize: 15, fontWeight: 700, color: C.sage }}>
            ✓ Opened in your {method === 'email' ? 'email app' : 'messages app'}
          </div>
        ) : (
          <button onClick={share} disabled={!hasTargets}
            style={{ width: '100%', padding: '13px 0', border: 'none', borderRadius: 14, background: hasTargets ? `linear-gradient(135deg, ${C.rose}, ${C.roseDark})` : C.border, color: '#fff', fontSize: 15, fontWeight: 700, cursor: hasTargets ? 'pointer' : 'default', transition: 'background 0.15s' }}>
            Share link
          </button>
        )}
        </ModalFooter>
      </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

// ─── Main Resources page ───────────────────────────────────────────────────────
const CATEGORY_COLORS = {
  Medical:            { bg: '#e8f2fb', color: '#4a7aaa' },
  Legal:              { bg: '#ede8f8', color: '#7a5aaa' },
  'Caregiver Support': { bg: '#fdf0f0', color: '#c85c55' },
  Financial:          { bg: '#e8f4ec', color: '#4a8a5a' },
  Community:          { bg: '#fef5e4', color: '#a07030' },
  Other:              { bg: '#f0f0f4', color: '#7a7a8c' },
};

export default function Resources({ resources, onAdd, onUpdate, onDelete, recipients, legalDocs = [], onAddLegalDoc, onUpdateLegalDoc, onDeleteLegalDoc }) {
  const readOnly = useReadOnly();
  const [showAdd, setShowAdd]       = useState(false);
  const [editItem, setEditItem]     = useState(null);
  const [shareItem, setShareItem]   = useState(null);
  const [search, setSearch]         = useState('');
  const [filterCat, setFilterCat]   = useState('');
  const [confirmDel, setConfirmDel] = useState(null);
  const [tab, setTab]               = useState('links'); // 'links' | 'documents'

  const filtered = resources.filter(r => {
    const q = search.toLowerCase();
    const matchesSearch = !q || r.title.toLowerCase().includes(q) || r.url.toLowerCase().includes(q) || (r.description || '').toLowerCase().includes(q);
    const matchesCat    = !filterCat || r.category === filterCat;
    return matchesSearch && matchesCat;
  });

  const usedCats = [...new Set(resources.map(r => r.category).filter(Boolean))];

  // Debounced so it fires once per settled search/filter, not on every keystroke
  useEffect(() => {
    if (!search.trim() && !filterCat) return;
    const t = setTimeout(() => pendo.track('resources_searched', {
      query: search.trim().slice(0, 100),
      category_filter: filterCat || null,
      results_count: filtered.length,
      total_resources: resources.length,
    }), 1000);
    return () => clearTimeout(t);
  }, [search, filterCat]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="page-body">
      {showAdd && (
        <ResourceModal
          onClose={() => setShowAdd(false)}
          onSave={data => {
            onAdd({ ...data, createdAt: new Date().toISOString() });
            pendo.track('resource_link_added', {
              category: data.category || null, // Medical | Legal | Caregiver Support | Financial | Community | Other
              has_description: !!(data.description || '').trim(),
              url_domain: urlDomain(data.url),
              is_first_resource: resources.length === 0,
              total_resources: resources.length + 1,
            });
            setShowAdd(false);
          }}
        />
      )}
      {editItem && (
        <ResourceModal
          initial={editItem}
          onClose={() => setEditItem(null)}
          onSave={data => { onUpdate(editItem.id, data); setEditItem(null); }}
        />
      )}
      {shareItem && (
        <ShareModal resource={shareItem} recipients={recipients} onClose={() => setShareItem(null)} />
      )}

      {/* Page header */}
      <div style={{ marginBottom: 28 }}>
        <p style={{ fontSize: 12, fontWeight: 700, color: C.roseDark, letterSpacing: 0.8, textTransform: 'uppercase', marginBottom: 6 }}>Library</p>
        <h1 style={{ fontFamily: serif, fontSize: 30, color: C.text, letterSpacing: -0.5, marginBottom: 6 }}>Resources</h1>
        <p style={{ fontSize: 14, color: C.muted }}>Helpful links and important documents, all in one place</p>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 4, background: '#f7f7f7', borderRadius: 10, padding: 4, marginBottom: 24, width: 'fit-content' }}>
        {[['links', 'Links'], ['documents', 'Documents']].map(([id, label]) => (
          <button key={id} onClick={() => setTab(id)}
            style={{ padding: '8px 20px', borderRadius: 7, border: 'none', fontSize: 13, fontWeight: tab === id ? 600 : 400, color: tab === id ? C.text : C.muted, background: tab === id ? '#fff' : 'transparent', cursor: 'pointer', boxShadow: tab === id ? '0 1px 3px rgba(0,0,0,0.08)' : 'none' }}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'documents' && (
        <LegalDocs legalDocs={legalDocs} recipients={recipients} onAdd={onAddLegalDoc} onUpdate={onUpdateLegalDoc} onDelete={onDeleteLegalDoc} embedded />
      )}

      {tab === 'links' && (<>

      {/* Search + Add — hidden while the empty state is showing (it has its own button) */}
      {resources.length > 0 && <div style={{ display: 'flex', gap: 12, marginBottom: 20 }}>
        <div style={{ flex: 1, position: 'relative' }}>
          <Search size={15} color={C.mutedLight} style={{ position: 'absolute', left: 13, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search resources…"
            style={{ width: '100%', border: `1px solid ${C.border}`, borderRadius: 12, padding: '10px 14px 10px 38px', fontSize: 14, color: C.text, outline: 'none', background: '#fff', boxSizing: 'border-box' }} />
        </div>
        {!readOnly && <button onClick={() => setShowAdd(true)}
          style={{ display: 'flex', alignItems: 'center', gap: 7, background: `linear-gradient(135deg, ${C.rose}, ${C.roseDark})`, border: 'none', borderRadius: 12, padding: '10px 20px', color: '#fff', fontSize: 14, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}>
          <Plus size={15} /> Add link
        </button>}
      </div>}

      {/* Category filter */}
      {usedCats.length > 0 && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 20 }}>
          <button onClick={() => setFilterCat('')}
            style={{ padding: '4px 14px', borderRadius: 20, border: `1.5px solid ${!filterCat ? C.rose : C.border}`, background: !filterCat ? C.roseLight : '#fafafa', color: !filterCat ? C.roseDark : C.muted, fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
            All
          </button>
          {usedCats.map(c => {
            const active = filterCat === c;
            const style  = CATEGORY_COLORS[c] || CATEGORY_COLORS.Other;
            return (
              <button key={c} onClick={() => setFilterCat(active ? '' : c)}
                style={{ padding: '4px 14px', borderRadius: 20, border: `1.5px solid ${active ? style.color : C.border}`, background: active ? style.bg : '#fafafa', color: active ? style.color : C.muted, fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
                {c}
              </button>
            );
          })}
        </div>
      )}

      {/* Resource cards */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {filtered.length === 0 && (resources.length === 0 ? (
          <EmptyState
            icon={BookMarked}
            title="Build your resource library"
            body="Save the websites, articles and support services you rely on — Medicare tools, local programs, caregiver groups — so they're easy to find and share."
            actionLabel="Add your first link"
            onAction={readOnly ? null : () => setShowAdd(true)}
          />
        ) : (
          <div style={{ textAlign: 'center', padding: '48px 20px' }}>
            <p style={{ fontSize: 15, fontWeight: 700, color: C.text, marginBottom: 8 }}>No results found</p>
            <p style={{ fontSize: 13, color: C.muted }}>Try a different search or category.</p>
          </div>
        ))}

        {filtered.map(res => {
          const catStyle = res.category ? (CATEGORY_COLORS[res.category] || CATEGORY_COLORS.Other) : null;
          const isConfirming = confirmDel === res.id;
          return (
            <div key={res.id} style={card}>
              <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
                {/* Icon */}
                <div style={{ width: 44, height: 44, borderRadius: 14, background: catStyle ? catStyle.bg : C.bgWarm, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <Link2 size={18} color={catStyle ? catStyle.color : C.muted} />
                </div>

                {/* Content */}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 2 }}>
                    <p style={{ fontSize: 15, fontWeight: 700, color: C.text }}>{res.title}</p>
                    {res.category && catStyle && (
                      <span style={{ background: catStyle.bg, color: catStyle.color, borderRadius: 10, padding: '2px 9px', fontSize: 11, fontWeight: 700 }}>{res.category}</span>
                    )}
                  </div>
                  <AddedBy item={res} style={{ marginTop: 0, marginBottom: 4 }} />
                  <a href={res.url} target="_blank" rel="noopener noreferrer"
                    style={{ fontSize: 12, color: C.roseDark, textDecoration: 'none', display: 'flex', alignItems: 'center', gap: 4, marginBottom: res.description ? 6 : 0, wordBreak: 'break-all' }}
                    onMouseEnter={e => e.currentTarget.style.textDecoration = 'underline'}
                    onMouseLeave={e => e.currentTarget.style.textDecoration = 'none'}>
                    <ExternalLink size={11} style={{ flexShrink: 0 }} />
                    {res.url}
                  </a>
                  {res.description && (
                    <p style={{ fontSize: 13, color: C.muted, lineHeight: 1.6, marginTop: 4 }}>{res.description}</p>
                  )}
                </div>

                {/* Actions */}
                <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                  {isConfirming ? (
                    <>
                      <button onClick={() => { onDelete(res.id); setConfirmDel(null); }}
                        style={{ padding: '6px 12px', borderRadius: 10, background: '#fdf0f0', border: `1px solid ${C.rose}40`, color: C.rose, fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
                        Remove
                      </button>
                      <button onClick={() => setConfirmDel(null)}
                        style={{ padding: '6px 12px', borderRadius: 10, background: C.bgWarm, border: 'none', color: C.muted, fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
                        Cancel
                      </button>
                    </>
                  ) : (
                    <>
                      <ActionBtn Icon={Share2} label="Share" onClick={() => setShareItem(res)} color={C.rose} />
                      {!readOnly && <ActionBtn Icon={Pencil} label="Edit"  onClick={() => setEditItem(res)}  color={C.muted} />}
                      {!readOnly && <ActionBtn Icon={Trash2} label="Delete" onClick={() => setConfirmDel(res.id)} color={C.muted} />}
                    </>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      </>)}

      {/* FAQ section */}
      <div style={{ marginTop: 40 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
          <HelpCircle size={16} color={C.roseDark} />
          <p style={{ fontSize: 12, fontWeight: 700, color: C.roseDark, letterSpacing: 0.8, textTransform: 'uppercase' }}>Caregiver FAQ</p>
        </div>
        <h2 style={{ fontFamily: serif, fontSize: 20, color: C.text, marginBottom: 6 }}>Insurance &amp; Care Guides</h2>
        <p style={{ fontSize: 13, color: C.muted, marginBottom: 20 }}>Common questions about Medicare, Medicaid, and care options</p>
        <div style={{ ...card, display: 'flex', flexDirection: 'column', gap: 8 }}>
          {FAQ_ITEMS.map((item, i) => <FaqItem key={i} q={item.q} a={item.a} />)}
        </div>
      </div>
    </div>
  );
}

function ActionBtn({ Icon, label, onClick, color }) {
  return (
    <button onClick={onClick} title={label}
      style={{ width: 34, height: 34, borderRadius: 10, border: 'none', background: '#fafafa', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color, transition: 'all 0.15s' }}
      onMouseEnter={e => { e.currentTarget.style.background = color + '12'; }}
      onMouseLeave={e => { e.currentTarget.style.background = '#fafafa'; }}>
      <Icon size={14} />
    </button>
  );
}
