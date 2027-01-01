import { useState, useRef } from 'react';
import {
  CheckSquare, Square, Plus,
  GripVertical, ChevronDown, ChevronRight,
  RotateCcw, Pencil, ClipboardList,
} from 'lucide-react';
import EmptyState from '../../components/EmptyState';
import AddedBy from '../../components/AddedBy';
import { Confetti, TodoDone } from '../../components/Celebration';
import { SAMPLE_BADGE_STYLE } from '../../sampleData';
import { FieldError, ERROR_RED, requiredError } from '../../validation';
import { C, serif, card, cardOutline } from '../../theme';
import { pendo } from '../../pendo';

// ─── Helpers ────────────────────────────────────────────────────────────────────
const AVATAR_COLORS = [C.rose, C.primary, C.sage, C.lavender, C.peach];
function rColor(id) {
  if (!id) return C.primary;
  const n = typeof id === 'number' ? id : String(id).split('').reduce((a, c) => a + c.charCodeAt(0), 0);
  return AVATAR_COLORS[Math.abs(n) % AVATAR_COLORS.length];
}

function RecipAvatar({ r, size = 24 }) {
  const col = rColor(r.id);
  const initials = r.name.split(' ').map(n => n[0]).join('').slice(0, 2);
  return (
    <div title={r.nickname || r.name} style={{
      width: size, height: size, borderRadius: '50%',
      background: col + '22', border: `1.5px solid ${col}55`,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      fontSize: Math.round(size * 0.38), fontWeight: 700, color: col, flexShrink: 0,
    }}>
      {initials}
    </div>
  );
}

function FilterBar({ recipients, filterId, setFilterId }) {
  const options = [
    { id: null,  label: 'All',  r: null },
    { id: 'me',  label: 'Me',   r: null },
    ...recipients.map(r => ({ id: r.id, label: r.nickname || r.name.split(' ')[0], r })),
  ];
  return (
    <div style={{ display: 'flex', gap: 6, marginBottom: 16, flexWrap: 'wrap' }}>
      {options.map(opt => {
        const active = filterId === opt.id;
        const col = opt.r ? rColor(opt.r.id) : C.roseDark;
        return (
          <button key={String(opt.id)} onClick={() => setFilterId(opt.id)} style={{
            display: 'flex', alignItems: 'center', gap: 6, padding: '5px 12px',
            borderRadius: 20, border: `1.5px solid ${active ? col : C.border}`,
            background: active ? col + '15' : 'transparent',
            color: active ? col : C.muted, fontSize: 12, fontWeight: active ? 700 : 500,
            cursor: 'pointer', transition: 'all 0.15s', whiteSpace: 'nowrap',
          }}>
            {opt.r && <RecipAvatar r={opt.r} size={16} />}
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

function RecipSelect({ recipients, value, onChange, label = 'For (optional)' }) {
  return (
    <select value={value ?? ''} onChange={e => onChange(e.target.value || null)}
      style={{ border: `1px solid ${C.border}`, borderRadius: 8, padding: '6px 10px', fontSize: 12, color: value ? C.text : C.muted, background: '#fff', cursor: 'pointer', outline: 'none' }}>
      <option value="">{label}</option>
      <option value="me">Me</option>
      {recipients.map(r => <option key={r.id} value={r.id}>{r.nickname || r.name.split(' ')[0]}</option>)}
    </select>
  );
}

// ─── Component ──────────────────────────────────────────────────────────────────
export default function MyList({ logistics: myItems, teamLogistics = null, ownerCanSee = false, setLogistics, onUpdateLogistic, onAddLogistic, recipients = [] }) {
  const [showTeam, setShowTeam] = useState(false); // owners only
  const logistics = showTeam ? teamLogistics : myItems;
  const [adding, setAdding]   = useState(false);
  const [confettiKey, setConfettiKey] = useState(0);
  const [newItem, setNewItem] = useState('');
  const [newItemRecipId, setNewItemRecipId] = useState(null);
  const [doneOpen, setDoneOpen]   = useState(false);
  const [restoreId, setRestoreId] = useState(null);

  // ── Inline edit state ─────────────────────────────────────────────────────────
  const [editingId, setEditingId] = useState(null);
  const [editBuf, setEditBuf]     = useState({ title: '', note: '', recipientId: null });

  const [editTried, setEditTried] = useState(false);
  const editTitleErr = requiredError(editBuf.title, 'Title', editTried);
  const [addTried, setAddTried] = useState(false);
  const newItemErr = requiredError(newItem, 'Item', addTried);

  function startEdit(item) {
    setEditTried(false);
    setEditingId(item.id);
    setEditBuf({ title: item.title || '', note: item.note || '', recipientId: item.recipientId ?? null });
  }
  function cancelEdit() { setEditingId(null); }
  function saveEdit(id) {
    setEditTried(true);
    if (!editBuf.title.trim()) return;
    setEditTried(false);
    onUpdateLogistic(id, { title: editBuf.title.trim(), note: editBuf.note.trim(), recipientId: editBuf.recipientId ?? null });
    setEditingId(null);
  }

  // ── Recipient filter ──────────────────────────────────────────────────────────
  const [filterRecipId, setFilterRecipId] = useState(null);

  // ── Drag state ────────────────────────────────────────────────────────────────
  const dragId              = useRef(null);
  const [dragOverId, setDragOverId] = useState(null);

  // Filtered data
  const filteredLogistics = filterRecipId
    ? logistics.filter(l => l.recipientId === filterRecipId)
    : logistics;

  const incomplete = filteredLogistics.filter(l => !l.completed);
  const complete   = filteredLogistics.filter(l => l.completed);
  const allComplete = logistics.filter(l => l.completed);
  const pct = logistics.length === 0 ? 0 : Math.round((allComplete.length / logistics.length) * 100);

  // ── Checklist helpers ─────────────────────────────────────────────────────────
  function handleToggle(item) {
    if (!item.completed) {
      // Checking off the last open item on the whole list → celebrate
      const othersOpen = logistics.some(l => !l.completed && l.id !== item.id);
      if (!othersOpen) setConfettiKey(Date.now());
      onUpdateLogistic(item.id, { completed: true });
      const doneAfter = allComplete.length + 1;
      pendo.track('todo_item_completed', {
        item_id: item.id,
        has_recipient: !!item.recipientId,
        has_note: !!item.note,
        completed_count_after: doneAfter,
        total_items: logistics.length,
        completion_pct_after: Math.round((doneAfter / logistics.length) * 100),
        checklist_now_complete: doneAfter === logistics.length,
      });
    } else {
      setRestoreId(item.id);
    }
  }
  function confirmRestore(id) {
    onUpdateLogistic(id, { completed: false });
    setRestoreId(null);
  }
  function addItem() {
    setAddTried(true);
    if (!newItem.trim()) return;
    setAddTried(false);
    onAddLogistic({ title: newItem.trim(), completed: false, note: '', partnerLink: null, recipientId: newItemRecipId ?? null });
    // Never send the title (free text)
    pendo.track('todo_item_added', {
      has_recipient: newItemRecipId != null,
      total_items_after: logistics.length + 1,
      open_items_after: logistics.filter(l => !l.completed).length + 1,
      filter_active: filterRecipId != null,
    });
    setNewItem('');
    setNewItemRecipId(null);
    setAdding(false);
  }

  // ── Drag helpers ──────────────────────────────────────────────────────────────
  function onDragStart(e, id) {
    dragId.current = id;
    e.dataTransfer.effectAllowed = 'move';
    setTimeout(() => e.target.closest('[data-drag-item]')?.setAttribute('data-dragging', 'true'), 0);
  }
  function onDragOver(e, id) {
    e.preventDefault();
    if (id !== dragId.current) setDragOverId(id);
  }
  function onDrop(e, targetId) {
    e.preventDefault();
    if (!dragId.current || dragId.current === targetId) { setDragOverId(null); return; }
    const open      = logistics.filter(l => !l.completed);
    const fromIndex = open.findIndex(l => l.id === dragId.current);
    const toIndex   = open.findIndex(l => l.id === targetId);
    // Only when an item actually moves (the reorder below is a no-op otherwise)
    if (fromIndex !== -1 && toIndex !== -1) {
      pendo.track('todo_items_reordered', {
        from_index: fromIndex,
        to_index: toIndex,
        open_items_count: open.length,
        filter_active: filterRecipId != null,
      });
    }
    setLogistics(prev => {
      const inc  = prev.filter(l => !l.completed);
      const comp = prev.filter(l => l.completed);
      const from = inc.findIndex(l => l.id === dragId.current);
      const to   = inc.findIndex(l => l.id === targetId);
      if (from === -1 || to === -1) return prev;
      const reordered = [...inc];
      const [moved] = reordered.splice(from, 1);
      reordered.splice(to, 0, moved);
      return [...reordered, ...comp];
    });
    setDragOverId(null);
    dragId.current = null;
  }
  function onDragEnd(e) {
    e.target.closest('[data-drag-item]')?.removeAttribute('data-dragging');
    setDragOverId(null);
    dragId.current = null;
  }

  // ─────────────────────────────────────────────────────────────────────────────
  return (
    <div className="page-body">
      {confettiKey > 0 && <Confetti key={confettiKey} />}
      <div style={{ marginBottom: 28 }}>
        <h1 style={{ fontFamily: serif, fontSize: 32, fontWeight: 600, color: C.text, letterSpacing: -0.5 }}>To Dos</h1>
        {ownerCanSee && <p style={{ fontSize: 13, color: C.muted, marginTop: 6 }}>Your organization's owner can also see this list.</p>}
        {teamLogistics && (
          <div style={{ display: 'flex', gap: 6, marginTop: 12 }}>
            {[[false, 'My to-dos'], [true, `Team to-dos (${teamLogistics.length})`]].map(([team, label]) => (
              <button key={label} aria-pressed={showTeam === team} onClick={() => { setShowTeam(team); setAdding(false); cancelEdit(); }}
                style={{ fontSize: 13, fontWeight: 600, minHeight: 36, padding: '4px 14px', borderRadius: 20, border: 'none', cursor: 'pointer', background: showTeam === team ? C.text : C.bgWarm, color: showTeam === team ? '#fff' : C.muted }}>{label}</button>
            ))}
          </div>
        )}
      </div>

      {/* ── Checklist ─────────────────────────────────────────────────────────── */}
      {(
        <>
          {/* Progress */}
          <div style={{ ...card, marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <p style={{ fontSize: 15, fontWeight: 800, color: C.text, marginBottom: 8 }}>{allComplete.length} of {logistics.length} completed</p>
              <div style={{ width: 240, height: 8, background: C.bgWarm, borderRadius: 4, overflow: 'hidden' }}>
                <div style={{ width: `${pct}%`, height: '100%', background: pct >= 75 ? C.sage : pct >= 40 ? C.peach : C.rose, borderRadius: 4, transition: 'width 0.4s' }} />
              </div>
            </div>
            <span style={{ fontSize: 28, fontWeight: 900, color: pct >= 75 ? C.sage : pct >= 40 ? C.peach : C.rose }}>{pct}%</span>
          </div>

          {/* Filter bar */}
          <FilterBar recipients={recipients} filterId={filterRecipId} setFilterId={setFilterRecipId} />

          {/* Incomplete / draggable items */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16, marginBottom: 16 }}>
            {incomplete.length === 0 && (filterRecipId ? (
              <p style={{ fontSize: 14, color: C.mutedLight, textAlign: 'center', padding: '20px 0' }}>
                {filteredLogistics.length === 0 ? 'No items for this person.' : 'Everything for this person is done.'}
              </p>
            ) : showTeam ? (
              <p style={{ fontSize: 14, color: C.muted, textAlign: 'center', padding: '20px 0' }}>{logistics.length ? 'Your team has finished everything.' : 'Your team has no to-dos yet.'}</p>
            ) : !adding && (logistics.length === 0 ? (
              <EmptyState
                icon={ClipboardList}
                title="Start your to-do list"
                body="Keep track of the paperwork, calls and errands that come with caregiving — HIPAA forms, power of attorney, insurance reviews and more."
                actionLabel="Add your first item"
                onAction={() => setAdding(true)}
              />
            ) : (
              <TodoDone count={logistics.length} onAdd={() => setAdding(true)} />
            )))}
            {incomplete.map(item => {
              const isEditing = editingId === item.id;
              const isMe = item.recipientId === 'me';
              const recip = item.recipientId && !isMe ? recipients.find(r => r.id === item.recipientId) : null;
              return (
                <div key={item.id} data-drag-item draggable={!isEditing}
                  onDragStart={e => !isEditing && onDragStart(e, item.id)} onDragOver={e => onDragOver(e, item.id)}
                  onDrop={e => onDrop(e, item.id)} onDragEnd={onDragEnd}
                  style={{ ...card, boxShadow: isEditing ? cardOutline(C.roseDark, 2) : dragOverId === item.id ? `0 -3px 0 0 ${C.roseDark}, ${cardOutline()}` : cardOutline(), display: 'flex', gap: 10, alignItems: 'flex-start', cursor: 'default', transition: 'border-color 0.12s' }}>
                  {!isEditing && (
                    <div style={{ flexShrink: 0, marginTop: 2, cursor: 'grab', color: C.border, padding: '0 2px' }}>
                      <GripVertical size={16} />
                    </div>
                  )}
                  {!isEditing && (
                    <button onClick={() => handleToggle(item)} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, flexShrink: 0, marginTop: 1 }}>
                      <Square size={20} color={C.border} />
                    </button>
                  )}
                  {isEditing ? (
                    <div style={{ flex: 1 }}>
                      <input
                        autoFocus
                        value={editBuf.title}
                        onChange={e => setEditBuf(b => ({ ...b, title: e.target.value }))}
                        onKeyDown={e => { if (e.key === 'Enter') saveEdit(item.id); if (e.key === 'Escape') cancelEdit(); }}
                        style={{ width: '100%', border: 'none', borderBottom: `1px solid ${editTitleErr ? ERROR_RED : C.border}`, outline: 'none', fontSize: 14, fontWeight: 600, color: C.text, background: 'none', marginBottom: editTitleErr ? 0 : 8, paddingBottom: 4 }}
                      />
                      {editTitleErr && <FieldError msg={editTitleErr} style={{ marginBottom: 8 }} />}
                      <input
                        value={editBuf.note}
                        onChange={e => setEditBuf(b => ({ ...b, note: e.target.value }))}
                        placeholder="Add a note…"
                        onKeyDown={e => { if (e.key === 'Escape') cancelEdit(); }}
                        style={{ width: '100%', border: 'none', borderBottom: `1px solid ${C.border}`, outline: 'none', fontSize: 12, color: C.muted, background: 'none', marginBottom: 10, paddingBottom: 4 }}
                      />
                      {recipients.length > 0 && (
                        <RecipSelect recipients={recipients} value={editBuf.recipientId} onChange={v => setEditBuf(b => ({ ...b, recipientId: v }))} label="For (optional)" />
                      )}
                      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                        <button onClick={() => saveEdit(item.id)} style={{ background: C.roseDark, color: '#fff', border: 'none', borderRadius: 10, padding: '7px 18px', fontWeight: 700, cursor: 'pointer', fontSize: 13 }}>Save</button>
                        <button onClick={cancelEdit} style={{ background: C.bgWarm, color: C.muted, border: 'none', borderRadius: 10, padding: '7px 18px', fontWeight: 700, cursor: 'pointer', fontSize: 13 }}>Cancel</button>
                      </div>
                    </div>
                  ) : (
                    <div style={{ flex: 1 }}>
                      <p style={{ fontSize: 14, fontWeight: 600, color: C.text, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>{item.title}{item.isSample && <span style={SAMPLE_BADGE_STYLE}>Sample</span>}</p>
                      {item.note && <p style={{ fontSize: 12, color: C.muted, marginTop: 3 }}>{item.note}</p>}
                      {showTeam && <AddedBy item={item} />}
                    </div>
                  )}
                  {!isEditing && (
                    <>
                      {isMe && <span style={{ fontSize: 11, fontWeight: 700, color: C.roseDark, background: C.roseLight, borderRadius: 10, padding: '2px 8px', flexShrink: 0 }}>Me</span>}
                      {recip && <RecipAvatar r={recip} size={26} />}
                      <button onClick={() => startEdit(item)} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '2px 4px', flexShrink: 0, color: C.muted, opacity: 0.6 }} title="Edit">
                        <Pencil size={14} />
                      </button>
                    </>
                  )}
                </div>
              );
            })}

            {/* Add item */}
            {adding ? (
              <div style={{ ...card, boxShadow: cardOutline(C.roseDark, 2) }}>
                <input value={newItem} onChange={e => setNewItem(e.target.value)} placeholder="New checklist item…" autoFocus
                  onKeyDown={e => { if (e.key === 'Enter') addItem(); if (e.key === 'Escape') { setAdding(false); setNewItem(''); setNewItemRecipId(null); setAddTried(false); } }}
                  style={{ width: '100%', border: 'none', borderBottom: newItemErr ? `1px solid ${ERROR_RED}` : 'none', outline: 'none', fontSize: 14, color: C.text, background: 'none', marginBottom: newItemErr ? 0 : 10 }} />
                {newItemErr && <FieldError msg={newItemErr} style={{ marginBottom: 10 }} />}
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  {recipients.length > 0 && (
                    <RecipSelect recipients={recipients} value={newItemRecipId} onChange={setNewItemRecipId} />
                  )}
                  <div style={{ display: 'flex', gap: 8, marginLeft: 'auto' }}>
                    <button onClick={addItem} style={{ background: C.roseDark, color: '#fff', border: 'none', borderRadius: 10, padding: '8px 18px', fontWeight: 700, cursor: 'pointer', fontSize: 13 }}>Add</button>
                    <button onClick={() => { setAdding(false); setNewItem(''); setNewItemRecipId(null); setAddTried(false); }} style={{ background: C.bgWarm, color: C.muted, border: 'none', borderRadius: 10, padding: '8px 18px', fontWeight: 700, cursor: 'pointer', fontSize: 13 }}>Cancel</button>
                  </div>
                </div>
              </div>
            ) : !showTeam && (filterRecipId || incomplete.length > 0) && (
              <button onClick={() => setAdding(true)} style={{ width: '100%', border: `1px solid ${C.rose}30`, borderRadius: 12, padding: '10px 18px', background: C.roseLight, color: C.roseDark, fontSize: 13, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                <Plus size={14} /> Add item to checklist
              </button>
            )}
          </div>

          {/* Done section */}
          {complete.length > 0 && (
            <div style={{ marginTop: 16 }}>
              <button onClick={() => setDoneOpen(o => !o)}
                style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'none', border: 'none', cursor: 'pointer', padding: '8px 4px', width: '100%', textAlign: 'left' }}>
                {doneOpen ? <ChevronDown size={16} color={C.muted} /> : <ChevronRight size={16} color={C.muted} />}
                <span style={{ fontSize: 13, fontWeight: 700, color: C.muted }}>Done</span>
                <span style={{ fontSize: 12, fontWeight: 600, color: '#fff', background: C.sage, borderRadius: 20, padding: '1px 8px' }}>{complete.length}</span>
              </button>
              {doneOpen && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16, marginTop: 8 }}>
                  {complete.map(item => {
                    const isRestoring = restoreId === item.id;
                    const isMe = item.recipientId === 'me';
                    const recip = item.recipientId && !isMe ? recipients.find(r => r.id === item.recipientId) : null;
                    return (
                      <div key={item.id} style={{ ...card, opacity: 0.85 }}>
                        {isRestoring ? (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                            <RotateCcw size={16} color={C.roseDark} style={{ flexShrink: 0 }} />
                            <span style={{ fontSize: 13, fontWeight: 600, color: C.text, flex: 1 }}>Restore <strong>{item.title}</strong> to your checklist?</span>
                            <div style={{ display: 'flex', gap: 8 }}>
                              <button onClick={() => confirmRestore(item.id)} style={{ background: C.roseDark, color: '#fff', border: 'none', borderRadius: 8, padding: '6px 14px', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>Restore</button>
                              <button onClick={() => setRestoreId(null)} style={{ background: C.bgWarm, color: C.muted, border: 'none', borderRadius: 8, padding: '6px 14px', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>Keep done</button>
                            </div>
                          </div>
                        ) : (
                          <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                            <button onClick={() => handleToggle(item)} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, flexShrink: 0, marginTop: 1 }}>
                              <CheckSquare size={20} color={C.sage} />
                            </button>
                            <div style={{ flex: 1 }}>
                              <p style={{ fontSize: 14, fontWeight: 500, color: C.mutedLight, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}><span style={{ textDecoration: 'line-through' }}>{item.title}</span>{item.isSample && <span style={SAMPLE_BADGE_STYLE}>Sample</span>}</p>
                              {item.note && <p style={{ fontSize: 12, color: C.mutedLight, marginTop: 2 }}>{item.note}</p>}
                              {showTeam && <AddedBy item={item} />}
                            </div>
                            {isMe && <span style={{ fontSize: 11, fontWeight: 700, color: C.roseDark, background: C.roseLight, borderRadius: 10, padding: '2px 8px', flexShrink: 0 }}>Me</span>}
                            {recip && <RecipAvatar r={recip} size={22} />}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </>
      )}


      <style>{`
        [data-drag-item] { user-select: none; }
        [data-drag-item][data-dragging='true'] { opacity: 0.4; }
      `}</style>
    </div>
  );
}
