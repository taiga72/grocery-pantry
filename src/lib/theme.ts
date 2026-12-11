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
