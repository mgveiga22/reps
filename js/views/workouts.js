// Workouts: today's session, weekly plan editor, history.
import { getState } from '../store.js';
import {
  dayPlan,
  getProfile,
  workoutHistory,
  workoutLog,
  workoutProgress,
} from '../selectors.js';
import {
  addExercise,
  clearWorkoutChecks,
  completeWorkout,
  deleteWorkoutHistoryEntry,
  moveExercise,
  removeExercise,
  setExerciseNote,
  setExerciseWeight,
  setWorkoutNotes,
  swapWeekdays,
  toggleExerciseDone,
  updateDay,
  updateExercise,
} from '../actions.js';
import {
  addDays,
  formatDate,
  formatLong,
  relativeDay,
  startOfWeek,
  todayKey,
  WEEKDAYS,
  weekdayOf,
} from '../date.js';
import { confirmDialog, esc, icon, openSheet, toast } from '../ui.js';
import { openProfileSwitcher, profileChip } from './shared.js';

const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

export function renderWorkouts(view, profile) {
  const today = todayKey();
  const plan = dayPlan(profile, today);
  const log = plan.rest ? null : workoutLog(profile, today);
  const progress = log ? workoutProgress(log) : null;
  const weekStart = startOfWeek(today);
  const history = workoutHistory(profile).slice(0, 25);

  const todayCard = plan.rest
    ? `<section class="card">
        <div class="between">
          <div>
            <p class="eyebrow">Today</p>
            <h2 class="card-title" style="font-size:23px;margin-top:4px">Rest day</h2>
            <p class="small muted" style="margin-top:3px">No session scheduled. Your plan is below.</p>
          </div>
          <span class="pill grey">REST DAY</span>
        </div>
        <button class="btn ghost small" style="margin-top:14px" data-plan="${weekdayOf(today)}">${icon('pencil', { size: 15 })}Edit today</button>
      </section>`
    : `<section class="card">
        <div class="between" style="align-items:flex-start">
          <div class="grow">
            <p class="eyebrow">Today's session</p>
            <h2 class="card-title" style="font-size:21px;margin-top:3px">${esc(log.name)}</h2>
            <p class="small muted" style="margin-top:3px">${progress.done} of ${progress.total} · ${progress.pct}%</p>
          </div>
          <button class="btn small ghost" data-plan="${weekdayOf(today)}">${icon('pencil', { size: 15 })}Plan</button>
        </div>
        <div class="progress" style="margin-top:12px"><span style="width:${progress.pct}%"></span></div>
        <div class="list" style="margin-top:4px">
          ${log.exercises
            .map(
              (ex) => `<div class="list-item" style="padding:11px 0">
                <button class="check" role="checkbox" aria-checked="${ex.done}" data-ex="${ex.id}"
                  aria-label="${esc(ex.name)}">${icon('check')}</button>
                <div class="item-main">
                  <div class="between" style="gap:6px">
                    <p class="item-name ${ex.done ? 'done' : ''}">${esc(ex.name)}</p>
                    <button class="btn-icon" style="width:28px;height:28px" data-ex-note="${ex.id}"
                      aria-label="Note for ${esc(ex.name)}">${icon('pencil', { size: 15 })}</button>
                  </div>
                  <p class="item-meta">${ex.sets} × ${esc(ex.reps || '—')}</p>
                  ${ex.note ? `<p class="item-note">${esc(ex.note)}</p>` : ''}
                  <div class="weight-field">
                    <input inputmode="decimal" data-weight="${ex.id}" value="${esc(ex.weight)}"
                      aria-label="Weight for ${esc(ex.name)} in kg" placeholder="—" />
                    <span class="tiny muted">kg</span>
                  </div>
                </div>
              </div>`
            )
            .join('')}
        </div>
        <div class="field" style="margin-top:14px">
          <label for="workout-notes">Workout notes</label>
          <textarea id="workout-notes" class="textarea" data-workout-notes maxlength="600"
            placeholder="How did it feel? Rest times, cues...">${esc(log.notes)}</textarea>
        </div>
        <div class="row wrap" style="margin-top:12px">
          ${
            progress.complete
              ? `<span class="pill green" style="height:34px;padding:0 12px">${icon('check', { size: 15 })}Complete</span>
                 <button class="btn ghost small" data-clear-workout>Uncheck all</button>`
              : `<button class="btn primary small" data-complete-workout>${icon('check', { size: 16 })}Mark complete</button>
                 <button class="btn ghost small" data-reschedule>${icon('swap', { size: 15 })}Reschedule</button>`
          }
        </div>
      </section>`;

  const weekRows = WEEK_ORDER.map((weekday) => {
    const day = profile.schedule[weekday];
    const dateKeyValue = addDays(weekStart, (weekday + 6) % 7);
    const isToday = dateKeyValue === today;
    return `<button class="week-row" data-plan="${weekday}">
      <span class="day-badge ${isToday ? 'is-today' : ''}">
        <span class="d">${WEEKDAYS[weekday].slice(0, 3)}</span>
        <span class="n">${parseInt(dateKeyValue.slice(-2), 10)}</span>
      </span>
      <span class="item-main">
        <span class="item-name" style="display:block;font-size:15px">${esc(day?.name || 'Rest day')}</span>
        <span class="item-meta" style="display:block">${
          day?.rest
            ? 'Rest day'
            : `${day?.exercises.length || 0} exercise${day?.exercises.length === 1 ? '' : 's'}${day?.notes ? ' · has notes' : ''}`
        }</span>
      </span>
      ${icon('chevronRight', { size: 18, cls: 'muted' })}
    </button>`;
  }).join('');

  const historyRows = history.length
    ? history
        .map(
          (entry) => `<button class="list-item" data-history="${entry.date}" style="width:100%;text-align:left;align-items:center;padding:12px 0">
            <span class="item-main">
              <span class="item-name" style="display:block;font-size:14.5px">${esc(entry.name)}</span>
              <span class="item-meta" style="display:block">${esc(relativeDay(entry.date))} · ${entry.done}/${entry.total} exercises${entry.notes ? ' · notes' : ''}</span>
            </span>
            <span class="pill ${entry.complete ? 'green' : 'grey'}">${entry.complete ? 'Completed' : 'Partial'}</span>
          </button>`
        )
        .join('')
    : '<p class="hint">Nothing logged yet. Check off exercises today and the session is saved here.</p>';

  view.innerHTML = `
    <header class="view-head">
      <div class="between">
        <p class="eyebrow">Plan &amp; log</p>
        ${profileChip(profile)}
      </div>
      <h1 class="title" style="margin-top:10px">Workouts</h1>
    </header>

    <div class="stack">
      ${todayCard}

      <section class="card">
        <div class="between">
          <div>
            <h2 class="card-title">Weekly plan</h2>
            <p class="tiny muted" style="margin-top:2px">Tap a day to edit it. Changes repeat every week.</p>
          </div>
        </div>
        <div class="list" style="margin-top:6px">${weekRows}</div>
      </section>

      <section class="card">
        <div class="between">
          <h2 class="card-title">History</h2>
          <span class="pill grey">${history.length} logged</span>
        </div>
        <div class="list" style="margin-top:4px">${historyRows}</div>
      </section>
    </div>`;

  view.onclick = (event) => {
    const target = event.target;
    const planButton = target.closest('[data-plan]');
    if (planButton) {
      openDayEditor(profile.id, Number(planButton.dataset.plan));
      return;
    }
    const exercise = target.closest('[data-ex]');
    if (exercise) {
      toggleExerciseDone(profile.id, today, exercise.dataset.ex);
      const updated = workoutProgress(workoutLog(getProfile(getState(), profile.id), today));
      if (updated.complete) toast('Workout complete.');
      return;
    }
    const noteButton = target.closest('[data-ex-note]');
    if (noteButton) {
      openExerciseNote(profile.id, today, noteButton.dataset.exNote);
      return;
    }
    if (target.closest('[data-complete-workout]')) {
      completeWorkout(profile.id, today);
      toast('Workout complete.');
      return;
    }
    if (target.closest('[data-clear-workout]')) {
      clearWorkoutChecks(profile.id, today);
      toast('Checklist cleared.');
      return;
    }
    if (target.closest('[data-reschedule]')) {
      openReschedule(profile.id);
      return;
    }
    if (target.closest('[data-switch-profile]')) {
      openProfileSwitcher();
      return;
    }
    const historyButton = target.closest('[data-history]');
    if (historyButton) openHistoryDetail(profile.id, historyButton.dataset.history);
  };

  view.onchange = (event) => {
    const notes = event.target.closest('[data-workout-notes]');
    if (notes) {
      setWorkoutNotes(profile.id, today, notes.value);
      return;
    }
    const weight = event.target.closest('[data-weight]');
    if (weight) {
      setExerciseWeight(profile.id, today, weight.dataset.weight, weight.value);
    }
  };
}

// ---------------------------------------------------------------- sheets

function openExerciseNote(profileId, dateKeyValue, exerciseId) {
  const profile = getProfile(getState(), profileId);
  const log = workoutLog(profile, dateKeyValue);
  const exercise = log?.exercises.find((ex) => ex.id === exerciseId);
  if (!exercise) return;

  openSheet({
    title: exercise.name,
    subtitle: `Note for ${formatDate(dateKeyValue, { day: 'numeric', month: 'long' })}`,
    body: `<div class="field">
      <label for="ex-note-field">Exercise note</label>
      <textarea id="ex-note-field" class="textarea" maxlength="400"
        placeholder="Weight felt heavy, good form...">${esc(exercise.note)}</textarea>
    </div>
    <p class="hint" style="margin-top:8px">Only for this session. Plan notes are edited in the weekly plan.</p>`,
    actions: `<button class="btn ghost" data-sheet-close>Cancel</button>
      <button class="btn primary" id="save-ex-note">Save</button>`,
    onMount(sheet, close) {
      sheet.querySelector('#save-ex-note').addEventListener('click', () => {
        const value = sheet.querySelector('#ex-note-field').value;
        setExerciseNote(profileId, dateKeyValue, exerciseId, value);
        close();
        toast(value.trim() ? 'Note saved.' : 'Note cleared.');
      });
    },
  });
}

function openReschedule(profileId) {
  const profile = getProfile(getState(), profileId);
  const today = todayKey();
  const from = weekdayOf(today);

  const rows = WEEK_ORDER.filter((weekday) => weekday !== from)
    .map((weekday) => {
      const day = profile.schedule[weekday];
      return `<button class="list-item" data-target="${weekday}" style="width:100%;text-align:left;align-items:center">
        <span class="item-main">
          <span class="item-name" style="display:block">${WEEKDAYS[weekday]}</span>
          <span class="item-meta" style="display:block">${esc(day?.name || 'Rest day')}${day?.rest ? '' : ` · ${day.exercises.length} exercises`}</span>
        </span>
        ${icon('chevronRight', { size: 18, cls: 'muted' })}
      </button>`;
    })
    .join('');

  openSheet({
    title: 'Reschedule today',
    subtitle: `Swap ${WEEKDAYS[from]}'s session with another day of the week.`,
    body: `<div class="list">${rows}</div>
      <p class="hint" style="margin-top:10px">This changes your weekly plan, so the swap repeats next week too.</p>`,
    onMount(sheet, close) {
      sheet.addEventListener('click', async (event) => {
        const button = event.target.closest('[data-target]');
        if (!button) return;
        const target = Number(button.dataset.target);
        const targetDay = profile.schedule[target];
        const ok = await confirmDialog({
          title: 'Change your weekly plan?',
          message: `${WEEKDAYS[from]} becomes "${targetDay?.name || 'Rest day'}" and ${WEEKDAYS[target]} becomes "${profile.schedule[from].name}".`,
          confirmLabel: 'Swap days',
        });
        if (!ok) return;
        swapWeekdays(profileId, from, target);
        close();
        toast(`Moved to ${WEEKDAYS[target]}.`);
      });
    },
  });
}

export function openDayEditor(profileId, weekday) {
  let mode = { type: 'list' };
  const readProfile = () => getProfile(getState(), profileId);
  const readDay = () => readProfile().schedule[weekday];

  const stackHTML = () => {
    const day = readDay();
    if (!day) return '<p class="hint">This day is missing.</p>';

    if (mode.type === 'exercise') {
      const existing = mode.id ? day.exercises.find((ex) => ex.id === mode.id) : null;
      const ex = existing || { name: '', sets: 3, reps: '', note: '' };
      return `<div class="stack">
        <div class="field">
          <label for="ex-name">Exercise</label>
          <input id="ex-name" class="input" maxlength="80" value="${esc(ex.name)}" placeholder="Bench Press" />
        </div>
        <div class="form-grid">
          <div class="field">
            <label for="ex-sets">Sets</label>
            <input id="ex-sets" class="input" type="number" inputmode="numeric" min="1" max="20" value="${esc(ex.sets)}" />
          </div>
          <div class="field">
            <label for="ex-reps">Target reps</label>
            <input id="ex-reps" class="input" maxlength="24" value="${esc(ex.reps)}" placeholder="8-10" />
          </div>
        </div>
        <div class="field">
          <label for="ex-note">Note (optional)</label>
          <textarea id="ex-note" class="textarea" maxlength="400">${esc(ex.note || '')}</textarea>
        </div>
        ${
          existing
            ? `<div class="row">
                 <button class="btn ghost grow" data-shift="-1">${icon('arrowUp', { size: 16 })}Move up</button>
                 <button class="btn ghost grow" data-shift="1">${icon('arrowDown', { size: 16 })}Move down</button>
               </div>`
            : ''
        }
        <button class="btn primary block" data-save-ex>${existing ? 'Save changes' : 'Add exercise'}</button>
        ${existing ? '<button class="btn danger block" data-delete-ex>Delete exercise</button>' : ''}
        <button class="btn ghost block" data-back>Cancel</button>
      </div>`;
    }

    const exerciseRows = day.rest
      ? ''
      : `<div class="list">${
          day.exercises.length
            ? day.exercises
                .map(
                  (ex) => `<button class="list-item" data-edit="${ex.id}" style="width:100%;text-align:left;align-items:center;padding:11px 0">
                    <span class="item-main">
                      <span class="item-name" style="display:block">${esc(ex.name)}</span>
                      <span class="item-meta" style="display:block">${ex.sets} × ${esc(ex.reps || '—')}${ex.note ? ` · ${esc(ex.note)}` : ''}</span>
                    </span>
                    ${icon('chevronRight', { size: 17, cls: 'muted' })}
                  </button>`
                )
                .join('')
            : '<p class="hint">No exercises yet.</p>'
        }</div>`;

    return `<div class="stack">
      <div class="field">
        <label for="day-name">Workout name</label>
        <input id="day-name" class="input" data-field="name" maxlength="60" value="${esc(day.name)}" />
      </div>
      <div class="between">
        <div>
          <p class="field-label">Rest day</p>
          <p class="tiny muted">No session on this day.</p>
        </div>
        <button class="switch" role="switch" aria-checked="${day.rest}" data-rest aria-label="Rest day"></button>
      </div>
      ${exerciseRows}
      ${day.rest ? '' : `<button class="btn ghost block" data-add>${icon('plus', { size: 17 })}Add exercise</button>`}
      <div class="field">
        <label for="day-notes">Workout notes</label>
        <textarea id="day-notes" class="textarea" maxlength="600" data-field="notes"
          placeholder="Warm-up, rest times, cues...">${esc(day.notes)}</textarea>
      </div>
      <button class="btn ghost block" data-move-day>${icon('swap', { size: 16 })}Move to another day</button>
      <button class="btn primary block" data-sheet-close>Done</button>
    </div>`;
  };

  openSheet({
    title: `${WEEKDAYS[weekday]} plan`,
    subtitle: 'Repeats every week. Only this profile changes.',
    body: stackHTML(),
    onMount(sheet) {
      const paint = () => {
        if (mode.type === 'exercise' && mode.id) {
          const day = readDay();
          if (!day || !day.exercises.some((ex) => ex.id === mode.id)) mode = { type: 'list' };
        }
        sheet.querySelector('.sheet-body').innerHTML = stackHTML();
      };

      sheet.addEventListener('click', async (event) => {
        const target = event.target;

        if (target.closest('[data-back]')) {
          mode = { type: 'list' };
          paint();
          return;
        }
        if (target.closest('[data-add]')) {
          mode = { type: 'exercise', id: null };
          paint();
          return;
        }
        const edit = target.closest('[data-edit]');
        if (edit) {
          mode = { type: 'exercise', id: edit.dataset.edit };
          paint();
          return;
        }
        const rest = target.closest('[data-rest]');
        if (rest) {
          const day = readDay();
          if (!day.rest && day.exercises.length) {
            const ok = await confirmDialog({
              title: 'Make this a rest day?',
              message: `${WEEKDAYS[weekday]} has ${day.exercises.length} planned exercise${day.exercises.length === 1 ? '' : 's'} in "${day.name}". They are removed from the weekly plan. Logged sessions stay in history.`,
              confirmLabel: 'Make rest day',
              danger: true,
            });
            if (!ok) return;
          }
          updateDay(profileId, weekday, { rest: !day.rest });
          mode = { type: 'list' };
          paint();
          return;
        }
        const shift = target.closest('[data-shift]');
        if (shift && mode.id) {
          moveExercise(profileId, weekday, mode.id, Number(shift.dataset.shift));
          paint();
          return;
        }
        if (target.closest('[data-save-ex]')) {
          const name = sheet.querySelector('#ex-name').value.trim();
          const sets = sheet.querySelector('#ex-sets').value;
          const reps = sheet.querySelector('#ex-reps').value;
          const note = sheet.querySelector('#ex-note').value;
          if (!name) {
            toast('Give the exercise a name.');
            return;
          }
          if (mode.id) {
            updateExercise(profileId, weekday, mode.id, { name, sets, reps, note });
            toast('Exercise saved.');
          } else {
            addExercise(profileId, weekday, { name, sets, reps, note });
            toast('Exercise added.');
          }
          mode = { type: 'list' };
          paint();
          return;
        }
        if (target.closest('[data-delete-ex]') && mode.id) {
          const day = readDay();
          const exercise = day.exercises.find((ex) => ex.id === mode.id);
          const ok = await confirmDialog({
            title: 'Delete exercise?',
            message: `"${exercise?.name || 'This exercise'}" will be removed from ${WEEKDAYS[weekday]}'s plan and from today's unfinished checklist. History stays.`,
            confirmLabel: 'Delete',
            danger: true,
          });
          if (!ok) return;
          removeExercise(profileId, weekday, mode.id);
          mode = { type: 'list' };
          paint();
          toast('Exercise removed.');
          return;
        }
        if (target.closest('[data-move-day]')) {
          openMoveDay(profileId, weekday);
        }
      });

      sheet.addEventListener('change', (event) => {
        const field = event.target.closest('[data-field]');
        if (!field) return;
        updateDay(profileId, weekday, { [field.dataset.field]: field.value });
      });
    },
  });
}

function openMoveDay(profileId, weekday) {
  const profile = getProfile(getState(), profileId);
  const rows = WEEK_ORDER.filter((day) => day !== weekday)
    .map((day) => {
      const entry = profile.schedule[day];
      return `<button class="list-item" data-target="${day}" style="width:100%;text-align:left;align-items:center">
        <span class="item-main">
          <span class="item-name" style="display:block">${WEEKDAYS[day]}</span>
          <span class="item-meta" style="display:block">${esc(entry?.name || 'Rest day')}</span>
        </span>
        ${icon('chevronRight', { size: 18, cls: 'muted' })}
      </button>`;
    })
    .join('');

  openSheet({
    title: 'Move to another day',
    subtitle: `${WEEKDAYS[weekday]} will swap with the day you pick.`,
    body: `<div class="list">${rows}</div>`,
    onMount(sheet, close) {
      sheet.addEventListener('click', async (event) => {
        const button = event.target.closest('[data-target]');
        if (!button) return;
        const target = Number(button.dataset.target);
        const ok = await confirmDialog({
          title: 'Swap these two days?',
          message: `${WEEKDAYS[weekday]} and ${WEEKDAYS[target]} exchange their workouts. The plan repeats every week.`,
          confirmLabel: 'Swap days',
        });
        if (!ok) return;
        swapWeekdays(profileId, weekday, target);
        close();
        toast('Weekly plan updated.');
      });
    },
  });
}

function openHistoryDetail(profileId, dateKeyValue) {
  const profile = getProfile(getState(), profileId);
  const entry = workoutHistory(profile).find((item) => item.date === dateKeyValue);
  if (!entry) return;

  const body = `<div class="stack">
    <div class="between">
      <div>
        <p class="eyebrow">${esc(formatLong(entry.date))}</p>
        <h3 class="card-title" style="margin-top:2px">${esc(entry.name)}</h3>
      </div>
      <span class="pill ${entry.complete ? 'green' : 'grey'}">${entry.complete ? 'Completed' : 'Partial'}</span>
    </div>
    <div class="list">
      ${entry.exercises
        .map(
          (ex) => `<div class="list-item">
            <span class="check" aria-checked="${ex.done}" style="pointer-events:none;${ex.done ? 'background:var(--green);border-color:var(--green);color:#fff' : ''}">${icon('check')}</span>
            <div class="item-main">
              <p class="item-name ${ex.done ? 'done' : ''}">${esc(ex.name)}</p>
              <p class="item-meta">${ex.sets} × ${esc(ex.reps || '—')}${ex.weight ? ` · ${esc(ex.weight)} kg` : ''}</p>
              ${ex.note ? `<p class="item-note">${esc(ex.note)}</p>` : ''}
            </div>
          </div>`
        )
        .join('')}
    </div>
    ${
      entry.notes
        ? `<div class="card tight" style="box-shadow:none;background:var(--surface-2)">
             <p class="field-label">Workout notes</p>
             <p class="small" style="margin-top:4px;white-space:pre-wrap">${esc(entry.notes)}</p>
           </div>`
        : ''
    }
  </div>`;

  openSheet({
    title: 'Session details',
    subtitle: relativeDay(dateKeyValue),
    body,
    actions: `<button class="btn ghost" data-sheet-close>Close</button>
      <button class="btn danger" id="delete-history">Delete record</button>`,
    onMount(sheet, close) {
      sheet.querySelector('#delete-history').addEventListener('click', async () => {
        const ok = await confirmDialog({
          title: 'Delete this workout record?',
          message: `All exercises, weights and notes from ${formatDate(dateKeyValue, { day: 'numeric', month: 'long' })} will be removed. This cannot be undone.`,
          confirmLabel: 'Delete',
          danger: true,
        });
        if (!ok) return;
        deleteWorkoutHistoryEntry(profileId, dateKeyValue);
        close();
        toast('Workout record deleted.');
      });
    },
  });
}
