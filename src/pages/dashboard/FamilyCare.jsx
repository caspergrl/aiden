import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, ChevronRight, LayoutGrid, LayoutList, Pill, Plus, Search, X } from 'lucide-react';
import EmptyState from '../../components/EmptyState';
import RecipientCard, { apptMs, calcAge, fmtDate, initials, rColor } from '../../components/RecipientCard';
import TodoAlert from '../../components/TodoAlert';
import QuickAdd from './QuickAdd';
import { SEARCH_MIN } from '../../components/RecipientSearch';
import { SAMPLE_BADGE_STYLE } from '../../sampleData';
import { C, serif, card } from '../../theme';

function getGreeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

const addBtn = { display: 'flex', alignItems: 'center', gap: 6, border: 'none', borderRadius: 12, padding: '9px 18px', fontSize: 13, fontWeight: 700, cursor: 'pointer', textDecoration: 'none' };

// The main page for personal accounts: Home and Care in one. Business accounts
// keep them separate (Home.jsx, and the list in Care.jsx).
export default function FamilyCare({
  recipients, appointments, logistics, doctors, notices, canAddRecipient,
  viewMode, onViewMode, searchQuery, onSearch, onOpenRecipient, onAddRecipient, onNavigate,
  onUpdateRecipient, onAddAppointment, onAddDoctor, onAddChange, helpCard,
}) {
  const [action, setAction] = useState(null);
  const pending = logistics.filter(l => !l.completed).length;
  const go = (section, recipientId) => (section === 'care' && recipientId ? onOpenRecipient(recipientId) : onNavigate(section));

  const showSearch = recipients.length >= SEARCH_MIN;
  const q = showSearch ? searchQuery.trim().toLowerCase() : '';
  const visible = recipients.filter(r => !q
    || [r.name, r.nickname, r.relationship, r.city, r.state, ...(r.conditions || [])].some(v => v?.toLowerCase().includes(q)));

  return (
    <div className="page-body">
      <QuickAdd action={action} recipients={recipients} doctors={doctors} onClose={() => setAction(null)}
        onUpdateRecipient={onUpdateRecipient} onAddAppointment={onAddAppointment} onAddDoctor={onAddDoctor} onAddChange={onAddChange} />

      <p style={{ fontSize: 13, color: C.muted, marginBottom: 6 }}>
        {new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}
      </p>
      <h1 style={{ fontFamily: serif, fontSize: 36, fontWeight: 600, color: C.text, marginBottom: 32, letterSpacing: -0.5 }}>{getGreeting()}</h1>

      <TodoAlert count={pending} onClick={() => onNavigate('todo')} />
      {notices}

      {recipients.length === 0 ? (
        <div style={card}>
          <EmptyState
            art="people"
            title="Who are you caring for?"
            body="Add the people in your care — a parent, sibling, partner, or anyone you support. Their next appointments, to-dos and medications will show here."
            note="Individual accounts: up to 3 care recipients free."
            actionLabel="Add your first care recipient"
            onAction={onAddRecipient}
            style={{ padding: '16px 8px 24px' }}
          />
        </div>
      ) : (
        <>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, justifyContent: 'space-between', alignItems: 'center', margin: '8px 0 16px' }}>
            <h2 style={{ fontSize: 17, fontWeight: 700, color: C.text }}>People I'm caring for</h2>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
              <div style={{ display: 'flex', background: C.bgWarm, borderRadius: 10, padding: 3, gap: 2 }}>
                {[['list', LayoutList, 'List view'], ['grid', LayoutGrid, 'Grid view']].map(([mode, Icon, label]) => (
                  <button key={mode} onClick={() => onViewMode(mode)} title={label} aria-label={label} aria-pressed={viewMode === mode}
                    style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 32, height: 32, borderRadius: 7, border: 'none', cursor: 'pointer', background: viewMode === mode ? '#fff' : 'transparent', boxShadow: viewMode === mode ? '0 1px 4px rgba(0,0,0,0.10)' : 'none', color: viewMode === mode ? C.text : C.muted }}>
                    <Icon size={15} />
                  </button>
                ))}
              </div>
              {canAddRecipient ? (
                <button onClick={onAddRecipient} style={{ ...addBtn, background: C.roseLight, color: C.roseDark }}><Plus size={14} /> Add care recipient</button>
              ) : (
                <Link to="/account" title="3-recipient limit reached" style={{ ...addBtn, background: C.bgWarm, color: C.muted }}><Plus size={14} /> Add care recipient</Link>
              )}
            </div>
          </div>

          {showSearch && (
            <div className="care-search" style={{ position: 'relative', marginBottom: 20 }}>
              <Search size={15} color={C.muted} style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
              <input value={searchQuery} onChange={e => onSearch(e.target.value)} placeholder="Search by name, condition, relationship…" aria-label="Search care recipients"
                style={{ width: '100%', boxSizing: 'border-box', background: '#fff', border: `1px solid ${C.border}`, borderRadius: 14, padding: '11px 14px 11px 38px', fontSize: 14, color: C.text, outline: 'none' }} />
              {searchQuery && (
                <button onClick={() => onSearch('')} aria-label="Clear search" style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', padding: 2, display: 'flex', color: C.muted }}>
                  <X size={14} />
                </button>
              )}
            </div>
          )}

          {visible.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '48px 0', color: C.muted }}>
              <p style={{ fontSize: 15, fontWeight: 700, color: C.text, marginBottom: 6 }}>No results for "{searchQuery}"</p>
              <p style={{ fontSize: 13 }}>Try a name, condition, or relationship.</p>
            </div>
          ) : viewMode === 'grid' ? (
            <div className={recipients.length > 1 ? 'care-grid' : ''} style={{ display: 'grid', gap: 16 }}>
              {visible.map(r => (
                <RecipientCard key={r.id} r={r} recipients={recipients} appointments={appointments} logistics={logistics}
                  onNavigate={go} onAdd={type => (type === 'guidance' ? onNavigate('chat') : setAction({ type, recipient: r }))} />
              ))}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {visible.map(r => <PersonRow key={r.id} r={r} recipients={recipients} appointments={appointments} onOpen={() => onOpenRecipient(r.id)} />)}
            </div>
          )}
          {helpCard}
        </>
      )}
    </div>
  );
}

function PersonRow({ r, recipients, appointments, onOpen }) {
  const col = rColor(r.id, recipients);
  const age = calcAge(r.birthdate) ?? r.age;
  const conditions = r.conditions || [];
  const meds = (r.medications || []).length;
  const next = appointments.filter(a => a.recipientId === r.id && apptMs(a) >= Date.now()).sort((a, b) => apptMs(a) - apptMs(b))[0];
  const line = { display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: C.text };
  return (
    <button onClick={onOpen} className="card-link" style={{ ...card, width: '100%', border: 'none', textAlign: 'left', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 16 }}>
      {r.photo
        ? <img src={r.photo} alt="" style={{ width: 52, height: 52, borderRadius: 14, objectFit: 'cover', flexShrink: 0 }} />
        : <div aria-hidden="true" style={{ width: 52, height: 52, borderRadius: 14, background: col, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 17, fontWeight: 800, flexShrink: 0 }}>{initials(r.name)}</div>}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 10px', marginBottom: 4 }}>
          <span style={{ fontSize: 17, fontWeight: 800, color: C.text }}>{r.name}</span>
          {r.relationship && <span style={{ fontSize: 12, color: C.muted, background: C.bgWarm, borderRadius: 10, padding: '2px 8px', fontWeight: 600 }}>{r.relationship}</span>}
          {r.isSample && <span style={SAMPLE_BADGE_STYLE}>Sample</span>}
        </div>
        <p style={{ fontSize: 13, color: C.muted }}>
          {[age ? `Age ${age}` : '', conditions.length ? `${conditions[0]}${conditions.length > 1 ? ` +${conditions.length - 1}` : ''}` : ''].filter(Boolean).join(' · ')}
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 16px', marginTop: 8 }}>
          <span style={line}><CalendarDays size={14} color={C.primary} /> {next ? `${next.title}, ${fmtDate(next.date)}` : 'No upcoming appointments'}</span>
          {meds > 0 && <span style={line}><Pill size={14} color={C.peach} /> {meds} medication{meds === 1 ? '' : 's'}</span>}
        </div>
      </div>
      <ChevronRight size={18} color={C.muted} style={{ flexShrink: 0 }} />
    </button>
  );
}
