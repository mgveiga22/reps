// App shell: routing, rendering, appearance, date rollover, service worker.
import { getState, subscribe } from './store.js?v=2';
import { icon } from './icons.js?v=2';
import { applyAppearance } from './theme.js?v=2';
import { currentRoute, navigate, TAB_IDS } from './router.js?v=2';
import { todayKey } from './date.js?v=2';
import { closeSheet, toast } from './ui.js?v=2';
import { initRestTimer } from './rest.js?v=2';
import { startReminders } from './reminders.js?v=2';
import { renderHome } from './views/home.js?v=2';
import { renderWorkouts } from './views/workouts.js?v=2';
import { renderProgress } from './views/progress.js?v=2';
import { renderSettings } from './views/settings.js?v=2';
import { renderSession } from './views/session.js?v=2';

const TABS = [
  { id: 'home', label: 'Home', icon: 'home', render: renderHome },
  { id: 'workouts', label: 'Workouts', icon: 'dumbbell', render: renderWorkouts },
  { id: 'progress', label: 'Progress', icon: 'chart', render: renderProgress },
  { id: 'settings', label: 'Settings', icon: 'settings', render: renderSettings },
];

const viewEl = document.getElementById('view');
const tabbar = document.getElementById('tabbar');
let lastRoute = null;
let lastDate = todayKey();

function renderTabs(active) {
  tabbar.innerHTML = TABS.map(
    (tab) => `<button data-tab="${tab.id}" class="${tab.id === active ? 'active' : ''}"
      ${tab.id === active ? 'aria-current="page"' : ''}>
      ${icon(tab.icon, { size: 24 })}
      <span>${tab.label}</span>
    </button>`
  ).join('');
}

function render(force = false) {
  const state = getState();
  const route = currentRoute();
  const isSession = route === 'session';
  document.body.classList.toggle('session-mode', isSession);
  tabbar.hidden = isSession;

  // the live workout screen updates itself so typing in a field is never lost
  if (isSession && lastRoute === 'session' && !force && typeof viewEl.__paint === 'function') {
    viewEl.__paint();
    return;
  }

  const scrollY = window.scrollY;
  if (isSession) {
    renderSession(viewEl, state);
  } else {
    viewEl.__paint = null;
    const renderer = TABS.find((entry) => entry.id === route) || TABS[0];
    renderer.render(viewEl, state);
  }
  renderTabs(route);

  if (route === lastRoute) window.scrollTo(0, scrollY);
  else window.scrollTo(0, 0);
  lastRoute = route;
  lastDate = todayKey();
}

tabbar.addEventListener('click', (event) => {
  const button = event.target.closest('[data-tab]');
  if (!button) return;
  closeSheet();
  navigate(button.dataset.tab);
});

window.addEventListener('hashchange', () => {
  closeSheet();
  lastRoute = null;
  render(true);
});

window.addEventListener('reps:render', () => render(true));
window.addEventListener('reps:storage-error', () => {
  toast('Could not save. This browser’s storage may be full.');
});

subscribe(() => {
  applyAppearance();
  render();
});

// Roll over to the new day without a reload.
window.setInterval(() => {
  if (todayKey() !== lastDate) render(true);
}, 60000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && todayKey() !== lastDate) render(true);
});

if (!location.hash) history.replaceState(null, '', '#/home');
applyAppearance();
initRestTimer();
render(true);
startReminders();

// Ask the browser to keep this site's data, so iOS and storage cleanup do not remove it.
if (navigator.storage?.persist) {
  navigator.storage.persist().catch(() => {});
}

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register(new URL('sw.js', location.href).href)
      .catch((err) => console.warn('Offline support could not start.', err));
  });
}

export { TAB_IDS };
