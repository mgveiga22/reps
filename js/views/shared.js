// Small shared view pieces: profile chip, profile switcher, day detail sheet.
import { getState, PROFILE_IDS } from '../store.js';
import { getProfile, daySummary } from '../selectors.js';
import { setActiveProfile, toggleHabit, setCreatineTaken } from '../actions.js';
import { formatDayMonth, relativeDay, WEEKDAYS } from '../date.js';
import { esc, icon, openSheet, toast } from '../ui.js';

export const LEVEL_TEXT = ['No habits done', 'Some habits done', 'Most habits done', 'All habits done'];

export function initials(name) {
  return (
    String(name || '?')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((word) => word[0])
      .join('')
      .toUpperCase() || '?'
  );
}

export function profileChip(profile) {
  return `<button class="chip" data-switch-profile aria-label="Switch profile">
    <span style="width:20px;height:20px;font-size:9.5px;display:grid;place-items:center;border-radius:50%;background:var(--green-soft);color:var(--green);font-weight:700">${esc(initials(profile.name))}</span>
    <span>${esc(profile.name)}</span>
    ${icon('chevronDown', { size: 13 })}
  </button>`;
}

export function openProfileSwitcher() {
  const state = getState();
  const rows = PROFILE_IDS.map((id) => {
    const profile = state.profiles[id];
    const active = id === state.activeProfile;
    return `<button class="list-item" data-pick="${id}" style="width:100%;text-align:left;align-items:center">
      <span class="profile-dot ${active ? '' : 'alt'}">${esc(initials(profile.name))}</span>
      <span class="item-main">
        <span class="item-name" style="display:block">${esc(profile.name)}</span>
        <span class="item-meta" style="display:block">${active ? 'Current profile' : 'Tap to switch'}</span>
      </span>
      ${active ? `<span class="pill green">${icon('check', { size: 13 })}Active</span>` : icon('chevronRight', { size: 18, cls: 'muted' })}
    </button>`;
  }).join('');

  openSheet({
    title: 'Switch profile',
    subtitle: 'Each profile keeps its own plan, habits and history.',
    body: `<div class="list">${rows}</div>`,
    onMount(sheet, close) {
      sheet.addEventListener('click', (event) => {
        const pick = event.target.closest('[data-pick]');
        if (!pick) return;
        setActiveProfile(pick.dataset.pick);
        close();
        toast(`Now tracking ${getState().profiles[pick.dataset.pick].name}.`);
      });
    },
  });
}

export const MOTIVATION = [
  'Small steps, every day.',
  'Consistency beats intensity.',
  'Show up. That is the whole trick.',
  'One session at a time.',
  'You are building something quiet and strong.',
  'Rest is part of the plan.',
];

export function motivation(key) {
  const day = Number(key.slice(-2));
  return MOTIVATION[day % MOTIVATION.length];
}

/** Detail sheet for one day: workout, habits and creatine in one place. */
export function openDaySheet(profileId, dateKeyValue) {
  const bodyHTML = () => {
    const profile = getProfile(getState(), profileId);
    const summary = daySummary(profile, dateKeyValue);
    const future = summary.isFuture;
    const habitRows = summary.habits.length
      ? summary.habits
          .map(
            (habit) => `<div class="list-item" style="padding:9px 0">
              <button class="check" role="checkbox" aria-checked="${habit.done}" data-day-habit="${habit.id}"
                ${future ? 'disabled' : ''} aria-label="${esc(habit.name)}">${icon('check')}</button>
              <div class="item-main"><p class="item-name ${habit.done ? 'done' : ''}" style="font-size:14.5px">${esc(habit.name)}</p></div>
            </div>`
          )
          .join('')
      : `<p class="hint">No habits scheduled for this day.</p>`;

    const workoutBlock = summary.plan.rest
      ? `<div class="between" style="margin-top:6px"><p class="small muted">Recovery day</p><span class="pill grey">REST</span></div>`
      : `<div class="stack-sm" style="margin-top:6px">
          <div class="between">
            <p class="item-name">${esc(summary.log.name)}</p>
            <span class="pill ${summary.progress.complete ? 'green' : ''}">${summary.progress.done}/${summary.progress.total}${summary.progress.complete ? ' · done' : ''}</span>
          </div>
          ${summary.log.exercises
            .map(
              (ex) => `<div class="between small" style="gap:8px">
                <span class="${ex.done ? 'muted' : ''}" style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${ex.done ? '✓ ' : ''}${esc(ex.name)}</span>
                <span class="muted tabular" style="flex:none">${ex.sets} × ${esc(ex.reps || '—')}${ex.weight ? ` · ${esc(ex.weight)} kg` : ''}</span>
              </div>`
            )
            .join('')}
        </div>`;

    return `<div class="stack">
      <section class="card tight">
        <p class="eyebrow">Workout</p>
        ${workoutBlock}
      </section>
      <section class="card tight">
        <div class="between">
          <p class="eyebrow">Habits</p>
          <span class="pill">${summary.habits.filter((h) => h.done).length}/${summary.habits.length}</span>
        </div>
        <div class="list" style="margin-top:4px">${habitRows}</div>
      </section>
      <section class="card tight">
        <div class="between">
          <div>
            <p class="eyebrow">Creatine</p>
            <p class="small muted" style="margin-top:2px">${summary.creatine.taken ? 'Taken' : 'Not taken'}${summary.creatine.enabled ? '' : ' · reminders off'}</p>
          </div>
          ${
            summary.creatine.enabled && !future
              ? `<button class="btn small ${summary.creatine.taken ? 'ghost' : 'primary'}" data-day-creatine>${summary.creatine.taken ? 'Undo' : 'Mark taken'}</button>`
              : ''
          }
        </div>
      </section>
      <p class="tiny muted" style="text-align:center">${WEEKDAYS[summary.weekday]} · ${esc(relativeDay(dateKeyValue))}</p>
    </div>`;
  };

  openSheet({
    title: formatDayMonth(dateKeyValue),
    subtitle: relativeDay(dateKeyValue),
    body: bodyHTML(),
    onMount(sheet) {
      const paint = () => {
        const body = sheet.querySelector('.sheet-body');
        if (body) body.innerHTML = bodyHTML();
      };
      sheet.addEventListener('click', (event) => {
        const habitButton = event.target.closest('[data-day-habit]');
        if (habitButton) {
          toggleHabit(profileId, dateKeyValue, habitButton.dataset.dayHabit);
          paint();
          return;
        }
        if (event.target.closest('[data-day-creatine]')) {
          const profile = getProfile(getState(), profileId);
          const taken = daySummary(profile, dateKeyValue).creatine.taken;
          setCreatineTaken(profileId, dateKeyValue, !taken);
          paint();
        }
      });
    },
  });
}
