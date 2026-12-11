// Shared building blocks used by more than one screen.
import { getState, HABIT_ICONS } from '../store.js?v=4';
import {
  daySummary,
  fmtWeight,
  habitDone,
  habitMonth,
  habitStreak,
  habitValue,
  initials,
  unitLabel,
} from '../selectors.js?v=4';
import { addHabit, adjustHabit, removeHabit, setBodyweight, toggleHabit, updateHabit } from '../actions.js?v=4';
import {
  formatDate,
  formatDayMonth,
  formatDuration,
  MONTHS,
  relativeDay,
  timeLabel,
  todayKey,
  WEEKDAYS_SHORT,
} from '../date.js?v=4';
import { confirmDialog, esc, icon, openSheet, toast, weekdayPicker } from '../ui.js?v=4';
import { addMonths, startOfMonth, parseKey } from '../date.js?v=4';

export const REST_CHOICES = [30, 45, 60, 90, 120, 180];

export function avatarHTML(state, { size = 36, cls = '' } = {}) {
  const settings = state.settings;
  if (settings.avatar) {
    return `<img class="avatar ${cls}" style="width:${size}px;height:${size}px" src="${esc(
      settings.avatar
    )}" alt="${esc(settings.name)}" />`;
  }
  return `<span class="avatar avatar-fallback ${cls}" style="width:${size}px;height:${size}px;font-size:${Math.round(
    size * 0.36
  )}px">${esc(initials(settings.name))}</span>`;
}

export function habitValueLabel(habit, value) {
  const number = Math.round(Number(value) * 100) / 100;
  if (habit.target <= 1 && !habit.unit) return habitDoneForValue(habit, number) ? 'Done' : 'Not done';
  const unit = habit.unit ? ` ${habit.unit}` : '';
  return `${number} / ${Math.round(Number(habit.target) * 100) / 100}${unit}`;
}

function habitDoneForValue(habit, value) {
  return value >= (Number(habit.target) || 1) - 1e-9;
}

/** One habit row: check circle, name, progress, and -/+ for counted habits. */
export function habitRowHTML(state, habit, key, { compact = false } = {}) {
  const value = habitValue(state, key, habit.id);
  const done = habitDone(state, key, habit);
  const counted = Number(habit.target) > 1;
  const streak = habitStreak(state, habit, todayKey());
  const meta = counted
    ? `${habitValueLabel(habit, value)}${streak > 0 ? ` · ${streak} day streak` : ''}`
    : streak > 0
      ? `${streak} day streak`
      : habit.time
        ? `Reminder at ${timeLabel(habit.time)}`
        : '';
  return `<div class="list-item" data-habit-row="${habit.id}">
    <button class="check ${counted ? 'square' : ''}" role="checkbox" aria-checked="${done}"
      data-habit-toggle="${habit.id}" aria-label="${esc(habit.name)}">${icon('check')}</button>
    <div class="item-main">
      <p class="item-name ${done ? 'done' : ''}" style="${compact ? 'font-size:14.5px' : ''}">${esc(habit.name)}</p>
      ${meta ? `<p class="item-meta">${esc(meta)}</p>` : ''}
    </div>
    ${
      counted
        ? `<div class="row" style="gap:4px;flex:none">
            <button class="btn-icon plain" data-habit-dec="${habit.id}" aria-label="Less ${esc(habit.name)}">${icon(
              'minus',
              { size: 16 }
            )}</button>
            <button class="btn-icon plain" data-habit-inc="${habit.id}" aria-label="More ${esc(habit.name)}">${icon('plus', {
              size: 17,
            })}</button>
          </div>`
        : ''
    }
  </div>`;
}

/** Handle habit taps from a delegated click handler. */
export function handleHabitAction(event, key) {
  const toggle = event.target.closest('[data-habit-toggle]');
  if (toggle) {
    toggleHabit(key, toggle.dataset.habitToggle);
    return true;
  }
  const inc = event.target.closest('[data-habit-inc]');
  if (inc) {
    const habit = getState().habits.find((entry) => entry.id === inc.dataset.habitInc);
    adjustHabit(key, inc.dataset.habitInc, Number(habit?.step) || 1);
    return true;
  }
  const dec = event.target.closest('[data-habit-dec]');
  if (dec) {
    const habit = getState().habits.find((entry) => entry.id === dec.dataset.habitDec);
    adjustHabit(key, dec.dataset.habitDec, -(Number(habit?.step) || 1));
    return true;
  }
  return false;
}

/** Small popup with a short text field. */
export function openTextSheet({
  title,
  subtitle = '',
  label = '',
  value = '',
  placeholder = '',
  multiline = false,
  confirmLabel = 'Save',
  onSave,
}) {
  openSheet({
    title,
    subtitle,
    body: `<div class="field">
      ${label ? `<label class="field-label" for="text-field">${esc(label)}</label>` : ''}
      ${
        multiline
          ? `<textarea id="text-field" class="textarea" placeholder="${esc(placeholder)}">${esc(value)}</textarea>`
          : `<input id="text-field" class="input" value="${esc(value)}" placeholder="${esc(placeholder)}" />`
      }
    </div>`,
    actions: `<button class="btn ghost" data-sheet-close>Cancel</button>
      <button class="btn primary" data-save>${esc(confirmLabel)}</button>`,
    onMount(sheet, close) {
      const field = sheet.querySelector('#text-field');
      const save = () => {
        if (!onSave(field.value)) return;
        close();
      };
      sheet.querySelector('[data-save]').addEventListener('click', save);
      field.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' && !multiline) {
          event.preventDefault();
          save();
        }
      });
    },
  });
}

export function openRestPicker(value, onPick) {
  const current = Number(value) || 90;
  openSheet({
    title: 'Rest between sets',
    subtitle: 'The timer starts automatically after each set.',
    body: `<div class="list">
      ${REST_CHOICES.map(
        (seconds) => `<button class="list-item tappable" data-rest-pick="${seconds}">
          <span class="item-main"><span class="item-name">${seconds < 60 ? `${seconds} seconds` : `${seconds / 60} minute${seconds === 60 ? '' : 's'}`}</span></span>
          ${seconds === current ? `<span class="pill accent">${icon('check', { size: 12 })}Selected</span>` : ''}
          <span class="chev">${icon('chevronRight', { size: 17 })}</span>
        </button>`
      ).join('')}
      <div class="field" style="margin-top:12px">
        <label class="field-label" for="rest-custom">Custom (seconds)</label>
        <input id="rest-custom" class="input" type="number" inputmode="numeric" min="5" max="600"
          value="${current}" />
      </div>
    </div>`,
    actions: `<button class="btn ghost" data-sheet-close>Cancel</button>
      <button class="btn primary" data-rest-save>Use rest</button>`,
    onMount(sheet, close) {
      sheet.addEventListener('click', (event) => {
        const pick = event.target.closest('[data-rest-pick]');
        if (!pick) return;
        onPick(Number(pick.dataset.restPick));
        close();
      });
      sheet.querySelector('[data-rest-save]').addEventListener('click', () => {
        const seconds = Math.round(Number(sheet.querySelector('#rest-custom').value));
        if (!Number.isFinite(seconds) || seconds < 5 || seconds > 600) {
          toast('Pick a rest between 5 and 600 seconds.');
          return;
        }
        onPick(seconds);
        close();
      });
    },
  });
}

/** Exercise picker with search over the library. */
export function openExercisePicker({ title = 'Add exercise', subtitle = '', query: initialQuery = '', onPick }) {
  const bodyHTML = (query = '') => {
    const state = getState();
    const needle = query.trim().toLowerCase();
    const list = state.library
      .filter((entry) => !needle || entry.name.toLowerCase().includes(needle) || entry.muscle.toLowerCase().includes(needle))
      .slice(0, 80);
    const exact = state.library.some((entry) => entry.name.toLowerCase() === needle);
    return `<div class="field" style="margin-bottom:12px">
        <input id="pick-search" class="input" placeholder="Search exercises" value="${esc(query)}" autocomplete="off" />
      </div>
      <div class="list">
        ${
          needle && !exact
            ? `<button class="list-item tappable" data-pick-custom>
                <span class="setting-icon">${icon('plus', { size: 17 })}</span>
                <span class="item-main">
                  <span class="item-name" style="display:block">Create “${esc(query.trim())}”</span>
                  <span class="item-meta" style="display:block">New exercise in your library</span>
                </span>
              </button>`
            : ''
        }
        ${list
          .map(
            (entry) => `<button class="list-item tappable" data-pick-name="${esc(entry.name)}" data-pick-muscle="${esc(
              entry.muscle
            )}">
              <span class="item-main">
                <span class="item-name" style="display:block">${esc(entry.name)}</span>
                <span class="item-meta" style="display:block">${esc(entry.muscle)} · ${esc(entry.equipment)}${
                  entry.alternative ? ` · alt: ${esc(entry.alternative)}` : ''
                }</span>
              </span>
              <span class="chev">${icon('plus', { size: 17 })}</span>
            </button>`
          )
          .join('') || `<p class="hint" style="padding:10px 0">No match. Type a new name to create it.</p>`}
      </div>`;
  };

  openSheet({
    title,
    subtitle,
    body: bodyHTML(initialQuery),
    onMount(sheet, close) {
      sheet.querySelector('#pick-search').setSelectionRange(initialQuery.length, initialQuery.length);
      const paint = (query) => {
        sheet.querySelector('.sheet-body').innerHTML = bodyHTML(query);
        const input = sheet.querySelector('#pick-search');
        input.focus({ preventScroll: true });
        input.setSelectionRange(input.value.length, input.value.length);
      };
      sheet.addEventListener('input', (event) => {
        if (event.target.id === 'pick-search') {
          const value = event.target.value;
          const caret = event.target.selectionStart;
          paint(value);
          const input = sheet.querySelector('#pick-search');
          input.setSelectionRange(caret, caret);
        }
      });
      sheet.addEventListener('click', (event) => {
        const named = event.target.closest('[data-pick-name]');
        if (named) {
          onPick({ name: named.dataset.pickName, muscle: named.dataset.pickMuscle });
          close();
          return;
        }
        const custom = event.target.closest('[data-pick-custom]');
        if (custom) {
          const name = sheet.querySelector('#pick-search').value.trim();
          if (name) onPick({ name, muscle: 'Full body' });
          close();
        }
      });
    },
  });
}

/** Create or edit one habit. */
export function openHabitEditor(habitId = null) {
  const state = getState();
  const habit = habitId ? state.habits.find((entry) => entry.id === habitId) : null;
  const draft = habit
    ? { ...habit }
    : { name: '', icon: 'target', target: 1, unit: '', step: 1, time: '', days: [0, 1, 2, 3, 4, 5, 6] };

  openSheet({
    title: habit ? 'Edit habit' : 'New habit',
    subtitle: 'Habits can be counted (water, protein) or a simple daily check.',
    body: `<div class="stack">
      <div class="field">
        <label class="field-label" for="habit-name">Name</label>
        <input id="habit-name" class="input" maxlength="60" value="${esc(draft.name)}" placeholder="e.g. Creatine" />
      </div>
      <div class="field">
        <span class="field-label">Icon</span>
        <div class="row" style="flex-wrap:wrap;gap:6px">
          ${HABIT_ICONS.map(
            (name) => `<button class="btn-icon" data-habit-icon="${name}" aria-pressed="${draft.icon === name}"
              style="${draft.icon === name ? 'background:var(--accent-soft);color:var(--accent)' : ''}"
              aria-label="${name}">${icon(name, { size: 17 })}</button>`
          ).join('')}
        </div>
      </div>
      <div class="field-row">
        <div class="field">
          <label class="field-label" for="habit-target">Daily target</label>
          <input id="habit-target" class="input" type="number" min="0.1" step="1" inputmode="decimal"
            value="${draft.target}" />
        </div>
        <div class="field">
          <label class="field-label" for="habit-unit">Unit</label>
          <input id="habit-unit" class="input" maxlength="8" value="${esc(draft.unit)}" placeholder="L, g, steps" />
        </div>
      </div>
      <div class="field" id="habit-step-field" ${Number(draft.target) > 1 ? '' : 'hidden'}>
        <label class="field-label" for="habit-step">Step per tap</label>
        <input id="habit-step" class="input" type="number" min="0.1" step="any" inputmode="decimal"
          value="${draft.step}" />
      </div>
      <div class="field">
        <span class="field-label">Days</span>
        ${weekdayPicker(draft.days)}
      </div>
      <div class="field">
        <label class="field-label" for="habit-time">Reminder (optional)</label>
        <input id="habit-time" class="input" type="time" value="${esc(draft.time)}" style="max-width:160px" />
      </div>
    </div>`,
    actions: `<button class="btn ghost" data-sheet-close>Cancel</button>
      ${habit ? `<button class="btn danger" data-habit-delete>Delete</button>` : ''}
      <button class="btn primary" data-habit-save>${habit ? 'Save' : 'Add habit'}</button>`,
    onMount(sheet, close) {
      const days = new Set(draft.days);
      let iconName = draft.icon;
      sheet.addEventListener('click', async (event) => {
        const iconPick = event.target.closest('[data-habit-icon]');
        if (iconPick) {
          iconName = iconPick.dataset.habitIcon;
          sheet.querySelectorAll('[data-habit-icon]').forEach((button) => {
            const on = button.dataset.habitIcon === iconName;
            button.setAttribute('aria-pressed', on);
            button.style.background = on ? 'var(--accent-soft)' : '';
            button.style.color = on ? 'var(--accent)' : '';
          });
          return;
        }
        const day = event.target.closest('[data-day]');
        if (day) {
          const value = Number(day.dataset.day);
          if (days.has(value)) days.delete(value);
          else days.add(value);
          if (!days.size) days.add(value);
          day.classList.toggle('on', days.has(value));
          day.setAttribute('aria-pressed', days.has(value));
          return;
        }
        if (event.target.closest('[data-habit-delete]')) {
          const ok = await confirmDialog({
            title: 'Delete this habit?',
            message: 'Past check-ins stay out of your history once the habit is deleted.',
            confirmLabel: 'Delete',
            danger: true,
          });
          if (!ok) return;
          removeHabit(habit.id);
          close();
          toast('Habit deleted.');
          return;
        }
        if (event.target.closest('[data-habit-save]')) {
          const name = sheet.querySelector('#habit-name').value.trim();
          if (!name) {
            toast('Give the habit a name.');
            return;
          }
          const target = Number(sheet.querySelector('#habit-target').value) || 1;
          const patch = {
            name,
            icon: iconName,
            target,
            unit: sheet.querySelector('#habit-unit').value.trim(),
            step: Number(sheet.querySelector('#habit-step').value) || 1,
            time: sheet.querySelector('#habit-time').value,
            days: [...days],
          };
          const result = habit ? updateHabit(habit.id, patch) : addHabit(patch);
          if (!result) {
            toast('Could not save that habit.');
            return;
          }
          close();
          toast(habit ? 'Habit updated.' : 'Habit added.');
        }
      });
    },
  });
}

/** Habit detail: streak, this month, quick edit. */
export function openHabitSheet(habitId) {
  const habit = getState().habits.find((entry) => entry.id === habitId);
  if (!habit) return;
  let monthKey = startOfMonth(todayKey());

  openSheet({
    title: habit.name,
    subtitle: `${habit.target}${habit.unit ? ` ${habit.unit}` : ''} · ${WEEKDAYS_SHORT.filter((_, index) =>
      habit.days.includes(index)
    ).join(', ')}`,
    body: '',
    onMount(sheet, close) {
      const body = sheet.querySelector('.sheet-body');
      const paint = () => {
        const state = getState();
        const fresh = state.habits.find((entry) => entry.id === habitId) || habit;
        const month = habitMonth(state, fresh, monthKey);
        const title = `${MONTHS[month.month]} ${month.year}`;
        const streak = habitStreak(state, fresh, todayKey());
        const doneCount = month.cells.filter((cell) => cell.inMonth && cell.done).length;
        const dueCount = month.cells.filter((cell) => cell.inMonth && cell.due && !cell.future).length;
        body.innerHTML = `<div class="stack">
          <div class="stats-grid">
            <div class="stat"><div class="stat-value">${streak}</div><div class="stat-label">Day streak</div></div>
            <div class="stat"><div class="stat-value">${Math.round(Number(fresh.target) * 100) / 100}${
              fresh.unit ? `<span class="muted" style="font-size:13px"> ${esc(fresh.unit)}</span>` : ''
            }</div><div class="stat-label">Daily target</div></div>
            <div class="stat"><div class="stat-value">${doneCount}<span class="muted" style="font-size:14px">/${dueCount}</span></div><div class="stat-label">Days this month</div></div>
            <div class="stat"><div class="stat-value">${fresh.time ? esc(fresh.time) : '—'}</div><div class="stat-label">Reminder</div></div>
          </div>
          <section class="card tight">
            <div class="between" style="margin-bottom:8px">
              <button class="btn-icon plain" data-habit-month="-1" aria-label="Previous month">${icon('chevronLeft', {
                size: 18,
              })}</button>
              <strong style="font-size:14px">${esc(title)}</strong>
              <button class="btn-icon plain" data-habit-month="1" aria-label="Next month" ${
                month.first < startOfMonth(todayKey()) ? '' : 'disabled'
              }>${icon('chevronRight', { size: 18 })}</button>
            </div>
            <div class="cal-dow">${[1, 2, 3, 4, 5, 6, 0]
              .map((day) => `<span>${WEEKDAYS_SHORT[day][0]}</span>`)
              .join('')}</div>
            <div class="cal-grid">
              ${month.cells
                .map((cell) =>
                  cell.inMonth
                    ? `<div class="cal-cell ${cell.done ? 'done' : ''} ${cell.future ? 'is-future' : ''} ${
                        cell.isToday ? 'is-today' : ''
                      }" data-status="${cell.done ? 'completed' : cell.due ? 'missed' : 'rest'}"
                        aria-label="${esc(formatDate(cell.key))}: ${
                          cell.done ? 'done' : cell.due ? 'not done' : 'not scheduled'
                        }">${parseKey(cell.key).getDate()}</div>`
                    : '<div class="cal-cell blank"></div>'
                )
                .join('')}
            </div>
            <p class="tiny muted" style="margin-top:10px">Filled days are completed. Red days were scheduled but missed.</p>
          </section>
          <div class="row" style="gap:8px">
            <button class="btn ghost grow" data-habit-edit>${icon('pencil', { size: 16 })}Edit habit</button>
            <button class="btn primary grow" data-habit-today>${icon('check', { size: 16 })}Check today</button>
          </div>
        </div>`;
      };
      paint();
      body.addEventListener('click', (event) => {
        const nav = event.target.closest('[data-habit-month]');
        if (nav) {
          const next = addMonths(monthKey, Number(nav.dataset.habitMonth));
          if (next <= startOfMonth(todayKey())) monthKey = next;
          paint();
          return;
        }
        if (event.target.closest('[data-habit-edit]')) {
          close();
          openHabitEditor(habitId);
          return;
        }
        if (event.target.closest('[data-habit-today]')) {
          toggleHabit(todayKey(), habitId);
          paint();
        }
      });
    },
  });
}

/** Everything one day holds: workout, habits and bodyweight. */
export function openDaySheet(key) {
  const state = getState();
  const initial = daySummary(state, key);
  const future = initial.isFuture;

  openSheet({
    title: formatDayMonth(key),
    subtitle: relativeDay(key),
    body: '',
    onMount(sheet) {
      const body = sheet.querySelector('.sheet-body');
      const paint = () => {
        const fresh = daySummary(getState(), key);
        const log = fresh.log;
        const workout = fresh.plan.rest
          ? `<div class="between" style="margin-top:6px">
              <p class="small muted">Rest day. Recovery is part of the plan.</p>
              <span class="pill">${icon('moon', { size: 12 })}Rest</span>
            </div>`
          : log
            ? `<div class="stack-sm" style="margin-top:6px">
                <div class="between">
                  <p class="item-name">${esc(log.name)}</p>
                  <span class="pill green">${icon('check', { size: 12 })}${fresh.stats.setsDone} sets</span>
                </div>
                ${(log.exercises || [])
                  .map(
                    (exercise) => `<div style="margin-top:6px">
                      <div class="between small" style="gap:8px">
                        <span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(
                          exercise.name
                        )}</span>
                        <span class="muted tabular" style="flex:none">${esc(exercise.muscle || '')}</span>
                      </div>
                      <p class="tiny muted tabular" style="margin-top:1px">${(exercise.sets || [])
                        .map(
                          (set) =>
                            `${set.drop ? '↓' : ''}${
                              set.weight ? fmtWeight(getState(), set.weight, { suffix: false }) : 'BW'
                            }×${set.reps}`
                        )
                        .join(' · ')}</p>
                    </div>`
                  )
                  .join('')}
                ${
                  log.notes
                    ? `<p class="tiny" style="margin-top:8px;color:var(--text-2)">“${esc(log.notes)}”</p>`
                    : ''
                }
                <p class="tiny muted" style="margin-top:6px">
                  ${fresh.stats.volume ? `${fmtWeight(getState(), fresh.stats.volume)} total volume · ` : ''}
                  ${log.durationSec ? formatDuration(log.durationSec) : 'No duration saved'}
                </p>
              </div>`
            : `<div class="between" style="margin-top:6px">
                <div>
                  <p class="item-name">${esc(fresh.plan.name)}</p>
                  <p class="item-meta">${fresh.plan.exercises.length} exercises planned</p>
                </div>
                <span class="pill ${future ? 'accent' : 'red'}">${future ? 'Scheduled' : 'Missed'}</span>
              </div>
              ${(fresh.plan.exercises || [])
                .slice(0, 8)
                .map(
                  (exercise) =>
                    `<p class="tiny muted" style="margin-top:3px">${esc(exercise.name)} · ${exercise.sets} × ${esc(
                      exercise.reps
                    )}</p>`
                )
                .join('')}`;

        const habitRows = fresh.habits.length
          ? fresh.habits
              .map(
                (habit) => `<div class="list-item" style="padding:9px 0">
                  <button class="check ${Number(habit.target) > 1 ? 'square' : ''}" role="checkbox"
                    aria-checked="${habit.done}" data-day-habit="${habit.id}" ${future ? 'disabled' : ''}
                    aria-label="${esc(habit.name)}">${icon('check')}</button>
                  <div class="item-main">
                    <p class="item-name ${habit.done ? 'done' : ''}" style="font-size:14.5px">${esc(habit.name)}</p>
                    ${
                      Number(habit.target) > 1
                        ? `<p class="item-meta">${esc(habitValueLabel(habit, habit.value))}</p>`
                        : ''
                    }
                  </div>
                </div>`
              )
              .join('')
          : `<p class="hint">No habits scheduled for this day.</p>`;

        body.innerHTML = `<div class="stack">
          <section class="card tight">
            <p class="eyebrow">Workout</p>
            ${workout}
          </section>
          <section class="card tight">
            <div class="between">
              <p class="eyebrow">Habits</p>
              <span class="pill">${fresh.habits.filter((habit) => habit.done).length}/${fresh.habits.length}</span>
            </div>
            <div class="list" style="margin-top:4px">${habitRows}</div>
          </section>
          <section class="card tight">
            <div class="between">
              <div>
                <p class="eyebrow">Bodyweight</p>
                <p class="small muted" style="margin-top:2px">${
                  fresh.bodyweight ? fmtWeight(getState(), fresh.bodyweight) : 'Not logged'
                }</p>
              </div>
              ${
                future
                  ? ''
                  : `<button class="btn small ghost" data-day-weight>${fresh.bodyweight ? 'Change' : 'Log'}</button>`
              }
            </div>
          </section>
          <p class="tiny muted" style="text-align:center">${esc(formatDate(key, {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
          }))}</p>
        </div>`;
      };

      paint();
      body.addEventListener('click', (event) => {
        const habit = event.target.closest('[data-day-habit]');
        if (habit) {
          toggleHabit(key, habit.dataset.dayHabit);
          paint();
          return;
        }
        if (event.target.closest('[data-day-weight]')) {
          const current = getState().logs.bodyweight[key] || 0;
          openTextSheet({
            title: 'Bodyweight',
            label: `Weight (${unitLabel(getState())})`,
            value: current ? String(current) : '',
            placeholder: 'e.g. 78.4',
            confirmLabel: 'Save',
            onSave(value) {
              const n = Number(String(value).replace(',', '.'));
              if (!Number.isFinite(n) || n <= 0) {
                toast('Enter a weight first.');
                return false;
              }
              const kg = getState().settings.units === 'lb' ? n / 2.20462 : n;
              setBodyweight(key, kg);
              paint();
              return true;
            },
          });
        }
      });
    },
  });
}

