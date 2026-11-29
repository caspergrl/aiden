import { useEffect, useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { C, serif } from '../theme';

// ─── To-do list completion ─────────────────────────────────────────────────────

const CONFETTI_COLORS = [C.rose, C.peach, C.primary, C.sage, C.lavender, '#e8b4ae'];

function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

/**
 * A short burst of brand-coloured confetti over the whole screen.
 * Render it with a changing `key` to fire it again; it removes itself after
 * about 3 seconds and does nothing for people who prefer reduced motion.
 */
export function Confetti({ pieces = 90, duration = 2600 }) {
  const [done, setDone] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setDone(true), duration + 600);
    return () => clearTimeout(t);
  }, [duration]);

  const bits = useMemo(() => Array.from({ length: pieces }, (_, i) => ({
    left:   Math.random() * 100,
    delay:  Math.random() * 350,
    dur:    duration * (0.7 + Math.random() * 0.5),
    drift:  (Math.random() - 0.5) * 220,
    spin:   (Math.random() > 0.5 ? 1 : -1) * (360 + Math.random() * 540),
    w:      6 + Math.random() * 6,
    h:      Math.random() > 0.4 ? 10 + Math.random() * 6 : 6 + Math.random() * 6,
    round:  Math.random() > 0.65,
    color:  CONFETTI_COLORS[i % CONFETTI_COLORS.length],
  })), [pieces, duration]);

  if (done || prefersReducedMotion()) return null;

  return (
    <div aria-hidden="true" style={{ position: 'fixed', inset: 0, pointerEvents: 'none', overflow: 'hidden', zIndex: 2000 }}>
      <style>{`
        @keyframes aidenConfettiFall {
          0%   { transform: translate3d(0, -10vh, 0) rotate(0deg); opacity: 1; }
          85%  { opacity: 1; }
          100% { transform: translate3d(var(--drift), 105vh, 0) rotate(var(--spin)); opacity: 0; }
        }
      `}</style>
      {bits.map((b, i) => (
        <span key={i} style={{
          position: 'absolute', top: 0, left: `${b.left}%`,
          width: b.w, height: b.round ? b.w : b.h,
          borderRadius: b.round ? '50%' : 2,
          background: b.color,
          '--drift': `${b.drift}px`, '--spin': `${b.spin}deg`,
          animation: `aidenConfettiFall ${b.dur}ms cubic-bezier(0.25, 0.6, 0.4, 1) ${b.delay}ms forwards`,
          transform: 'translate3d(0, -10vh, 0)',
        }} />
      ))}
    </div>
  );
}

// Illustration: a big check on a card, with the same soft circle and sparkles
// as the empty states.
function DoneArt({ size = 160 }) {
  return (
    <svg width={size} height={size * 0.75} viewBox="0 0 160 120" fill="none" xmlns="http://www.w3.org/2000/svg" style={{ display: 'block', margin: '0 auto' }} aria-hidden="true">
      <circle cx="80" cy="60" r="52" fill={C.roseLight} />
      <circle cx="80" cy="60" r="30" fill={C.sage} opacity="0.9" />
      <path d="M67 61 L76 70 L94 51" stroke="#fff" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M38 34 l3 7 l7 3 l-7 3 l-3 7 l-3 -7 l-7 -3 l7 -3 z" fill={C.peach} opacity="0.85" />
      <path d="M120 80 l2 5 l5 2 l-5 2 l-2 5 l-2 -5 l-5 -2 l5 -2 z" fill={C.primary} opacity="0.7" />
      <circle cx="116" cy="32" r="3" fill={C.rose} opacity="0.5" />
      <circle cx="44" cy="88" r="2.5" fill={C.lavender} opacity="0.6" />
      <circle cx="126" cy="54" r="2" fill={C.sage} opacity="0.6" />
    </svg>
  );
}

/** Shown in place of the list when every to-do is checked off. */
export function TodoDone({ count, onAdd, size = 'lg' }) {
  const lg = size === 'lg';
  return (
    <div style={{ textAlign: 'center', padding: lg ? '36px 24px 32px' : '20px 12px', animation: 'aidenDoneIn 0.45s ease' }}>
      <style>{`@keyframes aidenDoneIn { from { opacity: 0; transform: translateY(8px) scale(0.98); } to { opacity: 1; transform: none; } }`}</style>
      <div style={{ marginBottom: lg ? 24 : 14 }}><DoneArt size={lg ? 160 : 120} /></div>
      <h2 style={{ fontFamily: serif, fontSize: lg ? 24 : 19, color: C.text, marginBottom: 8, letterSpacing: -0.3 }}>
        You did it!
      </h2>
      <p style={{ fontSize: lg ? 15 : 13, color: C.muted, lineHeight: 1.65, maxWidth: 360, margin: '0 auto 24px' }}>
        {count > 1 ? `All ${count} items are checked off.` : 'Your list is checked off.'} That's a real weight off — take a moment for yourself.
      </p>
      {onAdd && (
        <button onClick={onAdd}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: C.roseLight, color: C.roseDark, border: 'none', borderRadius: 12, padding: '9px 18px', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
          <Plus size={14} /> Add another item
        </button>
      )}
    </div>
  );
}
