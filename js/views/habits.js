// Habits: today's checklist, contribution graph, calendar, stats, manage habits.
import { getState } from '../store.js';
import {
  getProfile,
  habitDoneIds,
  habitStats,
  scheduledHabits,
  weekSeries,
  weekStats,
} from '../selectors.js';
import { addHabit, removeHabit, toggleHabit, updateHabit } from '../actions.js';
import {
  addMonths,
  endOfWeek,
  formatDate,
  startOfMonth,
  startOfWeek,
  todayKey,
  WEEKDAYS_SHORT,
} from '../date.js';
import { confirmDialog, esc, icon, openSheet, requestRender, toast } from '../ui.js';
import { calendarHTML, heatmapHTML } from '../heatmap.js';
import { openDaySheet, openProfileSwitcher, profileChip } from './shared.js';

const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
let viewMode = 'graph';
let calMonthKey = startOfMonth(todayKey());
let heatLeft = null;
let scrollBound = false;

function bindHeatScroll(view) {
  if (scrollBound) return;
  scrollBound = true;
  view.addEventListener(
    'scroll',
    (event) => {
      const el = event.target?.closest?.('[data-heat-scroll]');
      if (el) heatLeft = el.scrollLeft;
    },
    { capture: true, passive: true }
  );
}

export function frequencyLabel(days) {
  const list = Array.isArray(days) ? days : [];
  if (list.length === 7) return 'Every day';
  if (list.length === 5 && [1, 2, 3, 4, 5].every((day) => list.includes(day))) return 'Weekdays';
  return DAY_ORDER.filter((day) => list.includes(day))
    .map((day) => WEEKDAYS_SHORT[day])
    .join(', ');
}

export function renderHabits(view, profile) {
  bindHeatScroll(view);
  view.onchange = null;
  const today = todayKey();
  const habits = scheduledHabits(profile, today);
  const doneIds = habitDoneIds(profile, today);
  const doneCount = habits.filter((habit) => doneIds.includes(habit.id)).length;
  const todayPct = habits.length ? Math.round((doneCount / habits.length) * 100) : 0;
  const stats = habitStats(profile, today);
  const week = weekStats(profile, today);
  const series = weekSeries(profile, today);
  const weekStart = startOfWeek(today);

  view.innerHTML = `
    <header class="view-head">
      <div class="between">
        <p class="eyebrow">Build consistency</p>
        ${profileChip(profile)}
      </div>
      <h1 class="title" style="margin-top:10px">Habits</h1>
    </header>

    <div class="stack">
      <section class="card">
        <div class="between">
          <div>
            <h2 class="card-title">Today</h2>
            <p class="small muted" style="margin-top:2px">${doneCount} of ${habits.length} habits done</p>
          </div>
          <button class="btn small ghost" data-manage>${icon('settings', { size: 15 })}Manage</button>
        </div>
        <div class="progress" style="margin-top:12px"><span style="width:${todayPct}%"></span></div>
        ${
          habits.length
            ? `<div class="list" style="margin-top:4px">
                ${habits
                  .map(
                    (habit) => `<div class="list-item" style="padding:11px 0">
                      <button class="check square" role="checkbox" aria-checked="${doneIds.includes(habit.id)}"
                        data-habit="${habit.id}" aria-label="${esc(habit.name)}">${icon('check')}</button>
                      <div class="item-main">
                        <p class="item-name ${doneIds.includes(habit.id) ? 'done' : ''}">${esc(habit.name)}</p>
                        <p class="item-meta">${esc(frequencyLabel(habit.days))}</p>
                      </div>
                    </div>`
                  )
                  .join('')}
              </div>`
            : `<p class="hint" style="margin-top:12px">No habits scheduled today. Use Manage to add one.</p>`
        }
      </section>

      <section class="card">
        <div class="between" style="margin-bottom:12px">
          <div>
            <h2 class="card-title">Last 12 months</h2>
            <p class="tiny muted" style="margin-top:2px">Saved records only</p>
          </div>
          <div class="segmented" style="width:150px">
            <button data-mode="graph" aria-pressed="${viewMode === 'graph'}">Graph</button>
            <button data-mode="calendar" aria-pressed="${viewMode === 'calendar'}">Calendar</button>
          </div>
        </div>
        ${viewMode === 'graph' ? heatmapHTML(profile, today) : calendarHTML(profile, calMonthKey, today)}
      </section>

      <section class="card">
        <h2 class="card-title">Consistency</h2>
        <div class="stats-grid" style="margin-top:12px">
          <div class="stat">
            <div class="stat-value">${stats.currentStreak}${stats.currentStreak > 0 ? icon('flame', { size: 16, cls: 'green' }) : ''}</div>
            <div class="stat-label">Current streak</div>
          </div>
          <div class="stat">
            <div class="stat-value">${stats.longestStreak}</div>
            <div class="stat-label">Longest streak</div>
          </div>
          <div class="stat">
            <div class="stat-value">${stats.totalCompleted}</div>
            <div class="stat-label">Habits completed</div>
          </div>
          <div class="stat">
            <div class="stat-value">${stats.monthPct}%</div>
            <div class="stat-label">This month</div>
          </div>
          <div class="stat">
            <div class="stat-value">${stats.weekPct}%</div>
            <div class="stat-label">This week</div>
          </div>
          <div class="stat">
            <div class="stat-value">${stats.activeDays}</div>
            <div class="stat-label">Active days</div>
          </div>
        </div>
        <p class="tiny muted" style="margin-top:10px">A streak day means every habit scheduled that day was checked.</p>
      </section>

      <section class="card">
        <div class="between">
          <h2 class="card-title">Weekly progress</h2>
          <span class="tiny muted">${formatDate(weekStart)} – ${formatDate(endOfWeek(today))}</span>
        </div>
        <div class="stats-grid" style="margin-top:12px">
          <div class="stat">
            <div class="stat-value">${week.workoutsCompleted}<span class="muted" style="font-size:14px">/${week.workoutsScheduled}</span></div>
            <div class="stat-label">Workouts</div>
          </div>
          <div class="stat">
            <div class="stat-value">${week.habitsDone}</div>
            <div class="stat-label">Habits completed</div>
          </div>
          <div class="stat">
            <div class="stat-value">${week.habitPct}%</div>
            <div class="stat-label">Habit completion</div>
          </div>
          <div class="stat">
            <div class="stat-value">${week.creatinePct}%</div>
            <div class="stat-label">Creatine consistency</div>
          </div>
        </div>
        <div class="bars" role="img" aria-label="Habit completion for each day this week">
          ${series
            .map(
              (day) => `<div class="bar-col" title="${formatDate(day.key)}: ${day.habitPct}%">
                <span class="bar-value">${day.future ? '' : `${day.habitPct}`}</span>
                <div class="bar-track"><div class="bar-fill" style="height:${day.future ? 0 : Math.max(day.habitPct, day.habitSlots ? 4 : 0)}%"></div></div>
                <span class="bar-label">${WEEKDAYS_SHORT[day.weekday][0]}</span>
              </div>`
            )
            .join('')}
        </div>
        <div class="between" style="margin-top:16px">
          <p class="field-label">Creatine this week</p>
          <span class="tiny muted">${week.creatineTakenDays} / ${week.creatineDays} days</span>
        </div>
        <div class="row" style="gap:6px;margin-top:8px">
          ${series
            .map(
              (day) => `<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:4px" title="${formatDate(day.key)}: ${day.creatine ? 'taken' : 'not taken'}">
                <span style="width:26px;height:26px;border-radius:50%;display:grid;place-items:center;background:${day.creatine ? 'var(--green-soft)' : 'var(--surface-2)'};color:${day.creatine ? 'var(--green)' : 'var(--muted)'}">
                  ${day.creatine ? icon('check', { size: 13 }) : '·'}
                </span>
                <span class="tiny muted">${WEEKDAYS_SHORT[day.weekday][0]}</span>
              </div>`
            )
            .join('')}
        </div>
        <p class="tiny muted" style="margin-top:10px">Bars show habit completion per day. ${week.exercisesDone} exercises completed this week.</p>
      </section>
    </div>`;

  // keep the graph scrolled to today's end, and remember a manual scroll position
  if (viewMode === 'graph') {
    const scroller = view.querySelector('[data-heat-scroll]');
    if (scroller) scroller.scrollLeft = heatLeft === null ? scroller.scrollWidth : heatLeft;
  }

  view.onclick = (event) => {
    const target = event.target;

    const cell = target.closest('[data-date]');
    if (cell) {
      openDaySheet(profile.id, cell.dataset.date);
      return;
    }
    const nav = target.closest('[data-cal-nav]');
    if (nav) {
      const next = addMonths(calMonthKey, Number(nav.dataset.calNav));
      const current = startOfMonth(todayKey());
      if (next > current) {
        toast('That month has not happened yet.');
        return;
      }
      calMonthKey = next;
      requestRender();
      return;
    }
    const modeButton = target.closest('[data-mode]');
    if (modeButton) {
      viewMode = modeButton.dataset.mode;
      requestRender();
      return;
    }
    const habit = target.closest('[data-habit]');
    if (habit) {
      toggleHabit(profile.id, today, habit.dataset.habit);
      return;
    }
    if (target.closest('[data-manage]')) {
      openHabitManager(profile.id);
      return;
    }
    if (target.closest('[data-switch-profile]')) openProfileSwitcher();
  };
}

// ---------------------------------------------------------------- manage habits

export function openHabitManager(profileId) {
  let mode = { type: 'list' };
  const readProfile = () => getProfile(getState(), profileId);

  const formHTML = (habit) => {
    const days = habit ? habit.days : [0, 1, 2, 3, 4, 5, 6];
    const chips = DAY_ORDER.map(
      (day) => `<button class="chip" data-day="${day}" aria-pressed="${days.includes(day)}">${WEEKDAYS_SHORT[day]}</button>`
    ).join('');
    return `<div class="stack">
      <div class="field">
        <label for="habit-name">Habit name</label>
        <input id="habit-name" class="input" maxlength="60" value="${esc(habit?.name || '')}" placeholder="Drink enough water" />
      </div>
      <div class="field">
        <label>Repeat on</label>
        <div class="row wrap" style="gap:6px">${chips}</div>
      </div>
      <button class="btn primary block" data-save-habit>${habit ? 'Save changes' : 'Add habit'}</button>
      ${habit ? '<button class="btn danger block" data-delete-habit>Delete habit</button>' : ''}
      <button class="btn ghost block" data-back>Back</button>
    </div>`;
  };

  const listHTML = () => {
    const profile = readProfile();
    return `<div class="stack">
      <div class="list">
        ${
          profile.habits.length
            ? profile.habits
                .map(
                  (habit) => `<button class="list-item" data-edit="${habit.id}" style="width:100%;text-align:left;align-items:center">
                    <span class="item-main">
                      <span class="item-name" style="display:block">${esc(habit.name)}</span>
                      <span class="item-meta" style="display:block">${esc(frequencyLabel(habit.days))}</span>
                    </span>
                    ${icon('chevronRight', { size: 18, cls: 'muted' })}
                  </button>`
                )
                .join('')
            : '<p class="hint">No habits yet. Add the first one.</p>'
        }
      </div>
      <button class="btn primary block" data-add>${icon('plus', { size: 17 })}Add habit</button>
      <p class="hint">Checks reset every day. Your history is kept until you delete a habit.</p>
    </div>`;
  };

  openSheet({
    title: 'Your habits',
    subtitle: 'Only this profile changes.',
    body: listHTML(),
    onMount(sheet, close) {
      const paint = () => {
        sheet.querySelector('.sheet-body').innerHTML =
          mode.type === 'form' ? formHTML(mode.habit || null) : listHTML();
      };

      sheet.addEventListener('click', async (event) => {
        const target = event.target;

        if (target.closest('[data-back]')) {
          mode = { type: 'list' };
          paint();
          return;
        }
        if (target.closest('[data-add]')) {
          mode = { type: 'form', habit: null };
          paint();
          return;
        }
        const edit = target.closest('[data-edit]');
        if (edit) {
          const habit = readProfile().habits.find((item) => item.id === edit.dataset.edit);
          mode = { type: 'form', habit };
          paint();
          return;
        }
        const dayChip = target.closest('[data-day]');
        if (dayChip) {
          const pressed = dayChip.getAttribute('aria-pressed') === 'true';
          dayChip.setAttribute('aria-pressed', String(!pressed));
          return;
        }
        if (target.closest('[data-save-habit]')) {
          const name = sheet.querySelector('#habit-name').value.trim();
          const days = [...sheet.querySelectorAll('[data-day][aria-pressed="true"]')].map((chip) =>
            Number(chip.dataset.day)
          );
          if (!name) {
            toast('Give the habit a name.');
            return;
          }
          if (!days.length) {
            toast('Pick at least one day.');
            return;
          }
          if (mode.habit) {
            updateHabit(profileId, mode.habit.id, { name, days });
            toast('Habit saved.');
          } else {
            addHabit(profileId, { name, days });
            toast('Habit added.');
          }
          mode = { type: 'list' };
          paint();
          return;
        }
        if (target.closest('[data-delete-habit]') && mode.habit) {
          const habit = mode.habit;
          const ok = await confirmDialog({
            title: 'Delete this habit?',
            message: `"${habit.name}" and every past check for it will be removed from this profile. This cannot be undone.`,
            confirmLabel: 'Delete',
            danger: true,
          });
          if (!ok) return;
          removeHabit(profileId, habit.id);
          mode = { type: 'list' };
          paint();
          toast('Habit deleted.');
        }
      });

      sheet.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' && event.target.id === 'habit-name') {
          event.preventDefault();
          sheet.querySelector('[data-save-habit]')?.click();
        }
      });
    },
  });
}
