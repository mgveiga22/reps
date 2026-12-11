// Appearance: theme choice, accent colour and button colour.
// The values live in the saved state so they travel with a backup.
import { getState } from './store.js?v=3';

export const PALETTES = [
  { id: 'blue', name: 'Blue', accent: '#0a84ff', button: '#0a84ff' },
  { id: 'indigo', name: 'Indigo', accent: '#5e5ce6', button: '#5e5ce6' },
  { id: 'green', name: 'Green', accent: '#30b45c', button: '#30b45c' },
  { id: 'orange', name: 'Orange', accent: '#f28c1a', button: '#f28c1a' },
  { id: 'pink', name: 'Rose', accent: '#e84a72', button: '#e84a72' },
  { id: 'teal', name: 'Teal', accent: '#12a3a3', button: '#12a3a3' },
];

export const DEFAULT_APPEARANCE = {
  theme: 'system',
  accent: PALETTES[0].accent,
  button: PALETTES[0].button,
};

const media = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

export function resolveTheme(choice) {
  if (choice === 'dark') return 'dark';
  if (choice === 'light') return 'light';
  return media?.matches ? 'dark' : 'light';
}

function parseHex(hex) {
  const value = String(hex || '').replace('#', '');
  const full = value.length === 3 ? value.split('').map((c) => c + c).join('') : value;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return null;
  return {
    r: parseInt(full.slice(0, 2), 16),
    g: parseInt(full.slice(2, 4), 16),
    b: parseInt(full.slice(4, 6), 16),
  };
}

export function rgba(hex, alpha = 1) {
  const rgb = parseHex(hex);
  if (!rgb) return `rgba(10,132,255,${alpha})`;
  return `rgba(${rgb.r},${rgb.g},${rgb.b},${alpha})`;
}

/** Black or white text, whichever reads better on the given colour. */
export function contrastText(hex) {
  const rgb = parseHex(hex);
  if (!rgb) return '#ffffff';
  const luminance = (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;
  return luminance > 0.66 ? '#111214' : '#ffffff';
}

let systemBound = false;

export function applyAppearance() {
  const appearance = { ...DEFAULT_APPEARANCE, ...(getState().settings || {}) };
  const root = document.documentElement;
  const mode = resolveTheme(appearance.theme);

  root.dataset.theme = mode;
  root.style.setProperty('--accent', appearance.accent);
  root.style.setProperty('--accent-soft', rgba(appearance.accent, mode === 'dark' ? 0.18 : 0.12));
  root.style.setProperty('--accent-line', rgba(appearance.accent, mode === 'dark' ? 0.34 : 0.24));
  root.style.setProperty('--button', appearance.button);
  root.style.setProperty('--button-soft', rgba(appearance.button, mode === 'dark' ? 0.18 : 0.12));
  root.style.setProperty('--button-text', contrastText(appearance.button));

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', mode === 'dark' ? '#08090b' : '#f5f5f7');

  if (!systemBound && media) {
    systemBound = true;
    media.addEventListener?.('change', () => {
      if ((getState().settings?.theme || 'system') === 'system') applyAppearance();
    });
  }
}
