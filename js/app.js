// App shell: routing, rendering, theme, date rollover, service worker.
import { getState, subscribe } from './store.js';
import { getProfile } from './selectors.js';
import { icon } from './icons.js';
import { applyTheme, subscribeTheme } from './theme.js';
import { currentTab, navigate } from './router.js';
import { todayKey } from './date.js';
import { closeSheet, toast } from './ui.js';
import { startReminders } from './reminders.js';
import { renderHome } from './views/home.js';
import { renderWorkouts } from './views/workouts.js';
import { renderHabits } from './views/habits.js';
import { renderProfile } from './views/profile.js';

const TABS = [
  { id: 'home', label: 'Home', icon: 'home', render: renderHome },
  { id: 'workouts', label: 'Workouts', icon: 'dumbbell', render: renderWorkouts },
  { id: 'habits', label: 'Habits', icon: 'habits', render: renderHabits },
  { id: 'profile', label: 'Profile', icon: 'user', render: renderProfile },
];

const viewEl = document.getElementById('view');
const tabbar = document.getElementById('tabbar');
let lastTab = null;
let lastDate = todayKey();

function renderTabs(active) {
  tabbar.innerHTML = TABS.map(
    (tab) => `<button data-tab="${tab.id}" class="${tab.id === active ? 'active' : ''}"
      ${tab.id === active ? 'aria-current="page"' : ''}>
      ${icon(tab.icon, { size: 23 })}
      <span>${tab.label}</span>
    </button>`
  ).join('');
}

function render() {
  const state = getState();
  const tab = currentTab();
  const renderer = TABS.find((entry) => entry.id === tab) || TABS[0];
  const scrollY = window.scrollY;
  const heat = viewEl.querySelector('[data-heat-scroll]');
  const heatLeft = heat ? heat.scrollLeft : null;

  renderTabs(tab);
  renderer.render(viewEl, getProfile(state), state);

  if (tab === lastTab) window.scrollTo(0, scrollY);
  else window.scrollTo(0, 0);

  if (heatLeft !== null) {
    const nextHeat = viewEl.querySelector('[data-heat-scroll]');
    if (nextHeat) nextHeat.scrollLeft = heatLeft;
  }
  lastTab = tab;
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
  render();
});

window.addEventListener('reps:render', render);
window.addEventListener('reps:storage-error', () => {
  toast('Could not save. This browser’s storage may be full.');
});

subscribe(render);
subscribeTheme(render);

// Roll over to the new day without a reload.
window.setInterval(() => {
  if (todayKey() !== lastDate) render();
}, 60000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && todayKey() !== lastDate) render();
});

if (!location.hash) history.replaceState(null, '', '#/home');
applyTheme();
render();
startReminders();

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register(new URL('sw.js', location.href).href)
      .catch((err) => console.warn('Offline support could not start.', err));
  });
}
