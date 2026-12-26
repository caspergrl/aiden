// Design tokens — inlined here for Firebase App Hosting compatibility.
// The @shared alias is not available in Firebase's build environment.
// Keep in sync with /shared/theme.js manually.

export const C = {
  rose:          '#c85c55',
  roseDark:      '#8b3733',
  roseLight:     '#faecea',
  coral:         '#c85c55',
  primary:       '#7a9dc2',
  primaryLight:  '#dde8f5',
  primaryDark:   '#4a6d8e',
  blue:          '#8aaabf',
  blueLight:     '#e4eef6',
  bg:            '#ffffff',
  bgWarm:        '#ffffff',
  card:          '#ffffff',
  border:        '#dddddd',
  bgPage:        '#f7f7f7',
  text:          '#211810',
  muted:         '#8a7d76',
  mutedLight:    '#b8ada6',
  sage:          '#7daa94',
  peach:         '#d4a87c',
  lavender:      '#a08ac0',
  lavenderLight: '#f0ecf8',
};

export const serif = "'Ledger', Georgia, serif";
export const sans  = "'Inter', system-ui, sans-serif";

export const FONTS_URL =
  'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Ledger&display=swap';

export const GRAD        = 'linear-gradient(160deg, #ffffff 0%, #ffffff 55%)';
export const CARD_SHADOW    = '0 2px 8px rgba(0,0,0,0.10), 0 1px 3px rgba(0,0,0,0.06)';
export const CARD_SHADOW_SM = '0 1px 4px rgba(0,0,0,0.08), 0 1px 2px rgba(0,0,0,0.05)';
export const CARD_SHADOW_XS = '0 1px 2px rgba(0,0,0,0.06)';

export const shadow   = CARD_SHADOW;
export const shadowSm = CARD_SHADOW_SM;
export const shadowXs = CARD_SHADOW_XS;

export const radius = { xs: 6, sm: 8, md: 12, lg: 16, xl: 20, pill: 999 };

// Cards — same as the mobile app: white, 16px padding, 20px corners and a thin
// outline instead of a shadow. Spread `card` first, then add layout styles.
// Leave 16px between cards. Pop-ups and menus keep their own shadow.
export const cardOutline = (color = '#E2E2E2', width = 1) => `0 0 0 ${width}px ${color}`;
export const card = { background: '#ffffff', borderRadius: 20, padding: 16, boxShadow: cardOutline() };
