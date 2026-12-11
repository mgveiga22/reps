// Theme preference: system (default), light or dark. Saved per device.
const KEY = 'reps.theme.v1';
const listeners = new Set();
const media = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

export function getTheme() {
  try {
    const value = localStorage.getItem(KEY);
    return ['light', 'dark', 'system'].includes(value) ? value : 'system';
  } catch {
    return 'system';
  }
}

export function isDark() {
  const theme = getTheme();
  if (theme === 'dark') return true;
  if (theme === 'light') return false;
  return Boolean(media?.matches);
}

export function applyTheme() {
  const dark = isDark();
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document
    .querySelectorAll('meta[name="theme-color"]')
    .forEach((meta) => meta.setAttribute('content', dark ? '#0b0f0d' : '#f2f2f7'));
}

export function setTheme(value) {
  if (!['light', 'dark', 'system'].includes(value)) return;
  try {
    localStorage.setItem(KEY, value);
  } catch {
    /* theme is a preference; failing to save it is not fatal */
  }
  applyTheme();
  listeners.forEach((fn) => fn(value));
}

export function subscribeTheme(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

media?.addEventListener?.('change', () => {
  if (getTheme() === 'system') applyTheme();
});
