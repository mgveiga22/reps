// Rest timer between sets. It lives in the app shell so it keeps counting
// while you scroll or move between screens.
import { clockSeconds } from './date.js?v=2';
import { haptic, toast } from './ui.js?v=2';

let endsAt = 0;
let duration = 0;
let ticker = null;
let bar = null;

export function restState() {
  const remaining = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
  return { running: remaining > 0, remaining, duration };
}

export function startRest(seconds) {
  const value = Math.max(0, Math.round(Number(seconds) || 0));
  if (!value) return stopRest();
  duration = value;
  endsAt = Date.now() + value * 1000;
  render();
}

export function extendRest(seconds = 15) {
  if (!restState().running) return;
  endsAt += Math.max(1, Math.round(Number(seconds) || 15)) * 1000;
  duration += Math.round(Number(seconds) || 15);
  render();
}

export function stopRest({ silent = true } = {}) {
  const wasRunning = restState().running;
  endsAt = 0;
  duration = 0;
  render();
  if (wasRunning && !silent) toast('Rest skipped.');
}

function render() {
  if (!bar) return;
  const state = restState();
  bar.hidden = !state.running;
  if (!state.running) return;
  const pct = state.duration ? Math.max(0, Math.min(100, (state.remaining / state.duration) * 100)) : 0;
  bar.innerHTML = `
    <div class="rest-timer">
      <div class="rest-track"><span style="width:${pct}%"></span></div>
      <div class="rest-row">
        <span class="rest-label">Rest</span>
        <strong class="rest-clock tabular">${clockSeconds(state.remaining)}</strong>
        <div class="rest-actions">
          <button class="btn small ghost" data-rest-add>+15s</button>
          <button class="btn small ghost" data-rest-skip>Skip</button>
        </div>
      </div>
    </div>`;
}

export function initRestTimer() {
  bar = document.createElement('div');
  bar.id = 'restbar';
  bar.className = 'restbar';
  bar.hidden = true;
  document.body.appendChild(bar);

  bar.addEventListener('click', (event) => {
    if (event.target.closest('[data-rest-add]')) {
      extendRest(15);
      return;
    }
    if (event.target.closest('[data-rest-skip]')) stopRest({ silent: false });
  });

  window.setInterval(() => {
    if (!restState().running) return;
    const before = restState().remaining;
    render();
    if (before === 1) {
      haptic(30);
      toast('Rest done. Next set.');
      stopRest();
    }
  }, 250);
}
