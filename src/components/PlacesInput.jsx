import { useState, useRef, useEffect } from 'react';
import { MapPin, Plus, Users } from 'lucide-react';
import { C, sans } from '../theme';
import { canSearchPlaces, searchPlaces } from '../places';

/**
 * Location field. Offers `saved` places first (a care team's addresses), then
 * Google results with full addresses, and always accepts whatever is typed.
 * `onSelect(value, place)` replaces `onChange` when a listed place is picked.
 */
export default function PlacesInput({ value, onChange, onSelect, saved = [], placeholder, style }) {
  const [results, setResults] = useState([]);
  const [open, setOpen]       = useState(false);
  const [typed, setTyped]     = useState(false); // typed since the list last opened
  const [userPos, setUserPos] = useState(null);
  const debounce     = useRef(null);
  const latest       = useRef(0);
  const containerRef = useRef(null);

  useEffect(() => {
    navigator.geolocation?.getCurrentPosition(
      pos => setUserPos({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => {}
    );
    return () => { clearTimeout(debounce.current); latest.current = -1; };
  }, []);

  useEffect(() => {
    const handler = e => {
      if (containerRef.current && !containerRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  function show() {
    if (open) return;
    setTyped(false);
    setOpen(true);
  }

  function handleChange(e) {
    const val = e.target.value;
    onChange(val);
    setTyped(true);
    setOpen(true);
    clearTimeout(debounce.current);
    const search = ++latest.current; // older searches can't overwrite newer ones
    if (!canSearchPlaces || val.trim().length < 3) { setResults([]); return; }
    debounce.current = setTimeout(async () => {
      const found = await searchPlaces(val, userPos).catch(() => []);
      if (search === latest.current) setResults(found);
    }, 350);
  }

  function pick(choose, ...args) {
    clearTimeout(debounce.current);
    latest.current++;
    choose(...args);
    setResults([]);
    setOpen(false);
  }

  const text  = (value || '').trim();
  const query = typed ? text.toLowerCase() : '';
  const team  = saved.filter(p => !query || `${p.title} ${p.address}`.toLowerCase().includes(query));
  const known = [...saved, ...results].some(p => p.value === text);
  const own   = typed && text.length >= 3 && !known;
  const heading = { fontSize: 12, fontWeight: 600, color: C.muted, fontFamily: sans, margin: 0, padding: '10px 14px 4px' };

  const row = (key, Icon, title, address, onClick) => (
    <button
      key={key} type="button"
      onMouseDown={e => e.preventDefault()} // keep the field focused until the click lands
      onClick={onClick}
      style={{ width: '100%', padding: '10px 14px', background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left', fontFamily: sans, display: 'flex', alignItems: 'flex-start', gap: 10 }}
    >
      <Icon size={14} color={C.muted} style={{ flexShrink: 0, marginTop: 3 }} />
      <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
        <span style={{ display: 'block', fontSize: 13, fontWeight: 600, color: C.text, lineHeight: 1.4 }}>{title}</span>
        {address && <span style={{ display: 'block', fontSize: 12, color: C.muted, lineHeight: 1.4 }}>{address}</span>}
      </span>
    </button>
  );

  return (
    <div ref={containerRef} style={{ position: 'relative' }}
      onBlur={e => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
      <input
        value={value}
        onChange={handleChange}
        onFocus={show}
        onClick={show}
        onKeyDown={e => { if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false); } }}
        placeholder={placeholder}
        autoComplete="off"
        style={style}
      />
      {open && (team.length > 0 || results.length > 0 || own) && (
        <div style={{
          position: 'absolute', top: 'calc(100% + 4px)', left: 0, right: 0, zIndex: 1000,
          background: '#fff', border: `1px solid ${C.border}`, borderRadius: 14, paddingBottom: 4,
          boxShadow: '0 4px 20px rgba(0,0,0,0.13)', maxHeight: 320, overflowY: 'auto',
        }}>
          {team.length > 0 && <p style={heading}>From the care team</p>}
          {team.map(p => row(p.id, Users, p.title, p.address, () => pick(onSelect || onChange, p.value, p)))}
          {results.length > 0 && <p style={heading}>Results from Google Maps</p>}
          {results.map(p => row(p.id, MapPin, p.title, p.address, () => pick(onSelect || onChange, p.value, p)))}
          {own && row('own', Plus, `Use "${text}"`, 'Add this address as you typed it', () => pick(onChange, text))}
        </div>
      )}
    </div>
  );
}
