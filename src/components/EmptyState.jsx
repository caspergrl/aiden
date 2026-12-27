import { Plus } from 'lucide-react';
import { C, serif } from '../theme';

// ─── Empty states ──────────────────────────────────────────────────────────────
// One look for "there's nothing here yet": a soft illustration, a serif
// heading, a short explanation and (usually) a primary action. Use it whenever
// a list or section has no data at all. When a filter or search is what
// emptied the list, show a plain one-line message instead.

const SPARKLES = (
  <>
    <circle cx="48" cy="32" r="3" fill={C.rose} opacity="0.4" />
    <circle cx="112" cy="30" r="2" fill={C.sage} opacity="0.5" />
    <circle cx="120" cy="50" r="2.5" fill={C.peach} opacity="0.5" />
    <circle cx="40" cy="55" r="2" fill={C.lavender} opacity="0.5" />
  </>
);

// The original "two people and a heart" illustration
function PeopleArt() {
  return (
    <>
      <circle cx="52" cy="48" r="13" fill={C.peach} />
      <rect x="40" y="63" width="24" height="22" rx="10" fill={C.peach} opacity="0.85" />
      <circle cx="108" cy="48" r="13" fill={C.primary} opacity="0.75" />
      <rect x="96" y="63" width="24" height="22" rx="10" fill={C.primary} opacity="0.55" />
      <path d="M80 72 C80 72 62 60 62 50 C62 44 67 40 72 42 C76 43 80 48 80 48 C80 48 84 43 88 42 C93 40 98 44 98 50 C98 60 80 72 80 72Z" fill={C.rose} opacity="0.9" />
    </>
  );
}

/**
 * Illustration: soft rose circle with sparkles. Pass `art="people"` for the
 * care-recipient drawing, or `icon` (a lucide component) to show that icon on
 * a small card with a peach/blue accent.
 */
export function EmptyArt({ art, icon: Icon, size = 160 }) {
  const h = size * 0.75;
  return (
    <div style={{ position: 'relative', width: size, height: h, margin: '0 auto' }}>
      <svg width={size} height={h} viewBox="0 0 160 120" fill="none" xmlns="http://www.w3.org/2000/svg" style={{ display: 'block' }} aria-hidden="true">
        <circle cx="80" cy="60" r="52" fill={C.roseLight} />
        {art === 'people' ? <PeopleArt /> : (
          <>
            <rect x="52" y="34" width="56" height="52" rx="14" fill="#fff" />
            <circle cx="104" cy="38" r="9" fill={C.peach} opacity="0.85" />
            <circle cx="56" cy="84" r="7" fill={C.primary} opacity="0.6" />
          </>
        )}
        {SPARKLES}
      </svg>
      {art !== 'people' && Icon && (
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Icon size={size * 0.17} color={C.rose} strokeWidth={1.8} />
        </div>
      )}
    </div>
  );
}

export default function EmptyState({
  art, icon, title, body, note, actionLabel, onAction, actionIcon: ActionIcon = Plus,
  secondaryLabel, onSecondary, features, size = 'lg', style,
}) {
  const lg = size === 'lg';
  return (
    <div style={{ textAlign: 'center', padding: lg ? '48px 24px 40px' : '20px 12px 16px', ...style }}>
      <div style={{ marginBottom: lg ? 28 : 14 }}>
        <EmptyArt art={art} icon={icon} size={lg ? 160 : 112} />
      </div>
      <h2 style={{ fontFamily: serif, fontSize: lg ? 24 : 18, color: C.text, marginBottom: lg ? 10 : 6, letterSpacing: -0.3 }}>
        {title}
      </h2>
      {body && (
        <p style={{ fontSize: lg ? 15 : 13, color: C.muted, lineHeight: 1.65, maxWidth: lg ? 380 : 320, margin: `0 auto ${note ? 12 : (lg ? 32 : 16)}px` }}>
          {body}
        </p>
      )}
      {note && (
        <p style={{ fontSize: lg ? 13 : 12, color: C.mutedLight, marginBottom: lg ? 32 : 16 }}>{note}</p>
      )}
      {actionLabel && onAction && (
        <button
          onClick={onAction}
          style={lg
            ? { display: 'inline-flex', alignItems: 'center', gap: 8, background: C.rose, color: '#fff', border: 'none', borderRadius: 14, padding: '13px 28px', fontSize: 15, fontWeight: 700, cursor: 'pointer', boxShadow: '0 4px 16px rgba(200,92,85,0.3)' }
            : { display: 'inline-flex', alignItems: 'center', gap: 6, background: C.rose, color: '#fff', border: 'none', borderRadius: 12, padding: '9px 18px', fontSize: 13, fontWeight: 700, cursor: 'pointer', boxShadow: '0 3px 10px rgba(200,92,85,0.25)' }}
        >
          {ActionIcon && <ActionIcon size={lg ? 16 : 14} />} {actionLabel}
        </button>
      )}
      {secondaryLabel && onSecondary && (
        <div style={{ marginTop: 8 }}>
          <button onClick={onSecondary}
            style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, gap: 6, background: 'none', color: C.roseDark, border: 'none', borderRadius: 12, padding: '0 18px', fontSize: lg ? 14 : 13, fontWeight: 700, cursor: 'pointer' }}>
            <Plus size={14} /> {secondaryLabel}
          </button>
        </div>
      )}
      {features?.length > 0 && (
        <div style={{ display: 'flex', justifyContent: 'center', gap: lg ? 32 : 18, marginTop: lg ? 36 : 20, flexWrap: 'wrap' }}>
          {features.map(label => (
            <span key={label} style={{ fontSize: lg ? 13 : 12, color: C.muted, fontWeight: 500 }}>{label}</span>
          ))}
        </div>
      )}
    </div>
  );
}
