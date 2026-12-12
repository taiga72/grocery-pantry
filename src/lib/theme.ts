/** Appearance: System follows the phone's light/dark setting; Light and Dark stick. Stored per device. */
export type ThemePref = 'system' | 'light' | 'dark';

const KEY = 'kusina-theme';
const query = () => window.matchMedia('(prefers-color-scheme: dark)');

export function themePref(): ThemePref {
  const v = localStorage.getItem(KEY);
  return v === 'light' || v === 'dark' ? v : 'system';
}

export function applyTheme(pref: ThemePref = themePref()) {
  const dark = pref === 'dark' || (pref === 'system' && query().matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0E0E10' : '#F3F3F1');
}

export function setThemePref(pref: ThemePref) {
  if (pref === 'system') localStorage.removeItem(KEY);
  else localStorage.setItem(KEY, pref);
  applyTheme(pref);
}

/** Keeps System in step when the phone switches between light and dark. */
export function watchSystemTheme() {
  query().addEventListener('change', () => { if (themePref() === 'system') applyTheme('system'); });
}

/** Colour schemes (Settings › Colours). Kusina orange is the default. Swatches mirror tokens.css. */
export const SCHEMES = [
  { id: 'kusina', name: 'Kusina', colors: ['#E8643C', '#FFD37A', '#CDBDFF', '#D7F36B'] },
  { id: 'calamansi', name: 'Calamansi', colors: ['#2E9461', '#FFE08A', '#BCD9F5', '#C8F0AE'] },
  { id: 'ube', name: 'Ube', colors: ['#7A55D4', '#FFD6A8', '#DCCBFF', '#C3EED7'] },
  { id: 'dagat', name: 'Dagat', colors: ['#2A74D6', '#FFE29A', '#C7D3FF', '#B5EEE2'] },
  { id: 'rosas', name: 'Rosas', colors: ['#D6457A', '#FFDCA3', '#E6CCFF', '#D4F0C2'] },
  { id: 'kape', name: 'Kape', colors: ['#9A5A38', '#F3D9A4', '#D8CBE6', '#DCE7AE'] },
] as const;
export type SchemeId = (typeof SCHEMES)[number]['id'];

const SCHEME_KEY = 'kusina-scheme';
const MUTED_KEY = 'kusina-muted';

export function schemePref(): SchemeId {
  const v = localStorage.getItem(SCHEME_KEY);
  return SCHEMES.some((s) => s.id === v) ? (v as SchemeId) : 'kusina';
}
export function mutedPref(): boolean { return localStorage.getItem(MUTED_KEY) === '1'; }

export function applyColors(scheme: SchemeId = schemePref(), muted = mutedPref()) {
  const el = document.documentElement;
  if (scheme === 'kusina') delete el.dataset.scheme; else el.dataset.scheme = scheme;
  if (muted) el.dataset.muted = ''; else delete el.dataset.muted;
}
export function setSchemePref(scheme: SchemeId) {
  if (scheme === 'kusina') localStorage.removeItem(SCHEME_KEY); else localStorage.setItem(SCHEME_KEY, scheme);
  applyColors(scheme);
}
export function setMutedPref(muted: boolean) {
  if (muted) localStorage.setItem(MUTED_KEY, '1'); else localStorage.removeItem(MUTED_KEY);
  applyColors(undefined, muted);
}
