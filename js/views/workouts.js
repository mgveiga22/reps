// Workouts: programs (splits), the weekly plan, and the exercise library.
import { getState, MUSCLES, EQUIPMENT } from '../store.js?v=4';
import {
  activeSplit,
  fmtWeight,
  fromDisplayWeight,
  planForDate,
  toDisplayWeight,
  unitLabel,
  weekOverview,
} from '../selectors.js?v=4';
import {
  addDayExercise,
  addLibraryExercise,
  copyDayToWeekday,
  createSplit,
  deleteSplit,
  duplicateSplit,
  moveDayExercise,
  removeDayExercise,
  removeLibraryExercise,
  renameSplit,
  setActiveSplit,
  startEmptyWorkout,
  startWorkout,
  updateDay,
  updateDayExercise,
  updateLibraryExercise,
} from '../actions.js?v=4';
import { WEEKDAYS, WEEKDAYS_SHORT, todayKey } from '../date.js?v=4';
import { confirmDialog, esc, icon, openSheet, toast } from '../ui.js?v=4';
import { openDaySheet, openExercisePicker, openTextSheet } from './shared.js?v=4';
import { distribution } from '../chart.js?v=4';
import { navigate } from '../router.js?v=4';

const REST_OPTIONS = [0, 30, 45, 60, 90, 120, 180, 240];

const restText = (seconds) => {
  const value = Number(seconds) || 0;
  if (!value) return 'No timer';
  if (value < 60) return `${value}s`;
  if (value % 60 === 0) return `${value / 60} min`;
  return `${Math.floor(value / 60)}m ${value % 60}s`;
};

const muscleIcon = (muscle) => {
  if (muscle === 'Cardio') return 'activity';
  if (muscle === 'Core') return 'target';
  return 'dumbbell';
};

function statusPill(status) {
  if (status === 'completed') return `<span class="pill green">${icon('check', { size: 12 })}Done</span>`;
  if (status === 'missed') return `<span class="pill red">Missed</span>`;
  if (status === 'scheduled') return `<span class="pill accent">Planned</span>`;
  return `<span class="pill">Rest</span>`;
}

function muscleOptions(selected) {
  return MUSCLES.map(
    (muscle) => `<option value="${esc(muscle)}" ${muscle === selected ? 'selected' : ''}>${esc(muscle)}</option>`
  ).join('');
}

function restOptions(selected) {
  const value = Number(selected) || 0;
  const list = REST_OPTIONS.includes(value) ? REST_OPTIONS : [...REST_OPTIONS, value].sort((a, b) => a - b);
  return list
    .map((seconds) => `<option value="${seconds}" ${seconds === value ? 'selected' : ''}>${restText(seconds)}</option>`)
    .join('');
}

// ---------------------------------------------------------------- day editor

function openDayEditor(weekday) {
  const state = getState();
  const splitId = activeSplit(state)?.id;
  if (!splitId) return;
  let editingExerciseId = null;

  openSheet({
    title: WEEKDAYS[weekday],
    subtitle: 'Plan this training day. Changes never delete past workouts.',
    body: '',
    onMount(sheet) {
      const body = sheet.querySelector('.sheet-body');

      const paint = () => {
        const fresh = getState();
        const split = fresh.splits.find((entry) => entry.id === splitId) || activeSplit(fresh);
        const day = split?.week?.[weekday];
        if (!day) {
          body.innerHTML = '<p class="hint">This day is no longer available.</p>';
          return;
        }
        const exercisesHTML = day.exercises.length
          ? day.exercises
              .map((exercise, index) => {
                const editing = exercise.id === editingExerciseId;
                return `<div class="ex-card" style="margin-bottom:8px">
                  <div class="between" style="align-items:flex-start">
                    <div class="row" style="align-items:flex-start;gap:9px;min-width:0">
                      <span class="set-index" style="min-width:18px;padding-top:3px">${index + 1}</span>
                      <div style="min-width:0">
                        <p class="ex-name">${esc(exercise.name)}</p>
                        <p class="ex-meta">${esc(exercise.muscle)} · ${exercise.sets} × ${esc(
                          exercise.reps
                        )} · ${restText(exercise.rest)} rest${
                          exercise.targetWeight
                            ? ` · ${esc(fmtWeight(getState(), exercise.targetWeight))} target`
                            : ''
                        }</p>
                      </div>
                    </div>
                    <div class="ex-tools" style="margin-top:-4px">
                      <button class="ex-tool" data-move-up="${exercise.id}" aria-label="Move up"
                        ${index === 0 ? 'disabled style="opacity:.3"' : ''}>${icon('chevronUp', { size: 17 })}</button>
                      <button class="ex-tool" data-move-down="${exercise.id}" aria-label="Move down"
                        ${index === day.exercises.length - 1 ? 'disabled style="opacity:.3"' : ''}>${icon(
                          'chevronDown',
                          { size: 17 }
                        )}</button>
                      <button class="ex-tool" data-edit-ex="${exercise.id}" aria-label="Edit ${esc(
                        exercise.name
                      )}">${icon('pencil', { size: 16 })}</button>
                    </div>
                  </div>
                  ${
                    editing
                      ? `<div style="margin-top:10px">
                          <div class="field-row">
                            <div class="field">
                              <label class="field-label">Sets</label>
                              <input class="input" type="number" min="1" max="20" inputmode="numeric"
                                value="${exercise.sets}" data-ex-field="sets" data-ex-id="${exercise.id}" />
                            </div>
                            <div class="field">
                              <label class="field-label">Reps</label>
                              <input class="input" value="${esc(exercise.reps)}" data-ex-field="reps"
                                data-ex-id="${exercise.id}" placeholder="8-10" />
                            </div>
                          </div>
                          <div class="field-row" style="margin-top:8px">
                            <div class="field">
                              <label class="field-label">Target weight (${esc(unitLabel(getState()))})</label>
                              <input class="input" type="number" min="0" max="2000" step="0.5"
                                inputmode="decimal" placeholder="optional"
                                value="${
                                  exercise.targetWeight
                                    ? esc(String(toDisplayWeight(getState(), exercise.targetWeight)))
                                    : ''
                                }"
                                data-ex-field="targetWeight" data-ex-id="${exercise.id}" />
                            </div>
                          </div>
                          <p class="tiny muted" style="margin-top:4px">A new workout starts with this weight. Leave it empty to use your last session.</p>
                          <div class="field-row" style="margin-top:8px">
                            <div class="field">
                              <label class="field-label">Muscle</label>
                              <select class="select" data-ex-field="muscle" data-ex-id="${exercise.id}">
                                ${muscleOptions(exercise.muscle)}
                              </select>
                            </div>
                            <div class="field">
                              <label class="field-label">Rest</label>
                              <select class="select" data-ex-field="rest" data-ex-id="${exercise.id}">
                                ${restOptions(exercise.rest)}
                              </select>
                            </div>
                          </div>
                          <div class="between" style="margin-top:10px">
                            <button class="btn small danger" data-remove-ex="${exercise.id}">${icon('trash', {
                              size: 14,
                            })}Remove</button>
                            <button class="btn small ghost" data-ex-done>Done</button>
                          </div>
                        </div>`
                      : exercise.note
                        ? `<p class="ex-note">${icon('note', { size: 13 })}${esc(exercise.note)}</p>`
                        : ''
                  }
                </div>`;
              })
              .join('')
          : `<p class="hint" style="padding:4px 0 10px">${
              day.rest ? 'Rest day. Turn off rest or add an exercise to train.' : 'No exercises yet.'
            }</p>`;

        body.innerHTML = `<div class="stack">
          <div class="field">
            <label class="field-label" for="day-name">Workout name</label>
            <input id="day-name" class="input" maxlength="60" value="${esc(day.name)}"
              placeholder="e.g. Push" data-day-name />
          </div>
          <div class="between">
            <div>
              <p class="field-label">Rest day</p>
              <p class="tiny muted">${day.rest ? 'No workout is planned.' : 'Training day.'}</p>
            </div>
            <button class="switch" role="switch" aria-checked="${day.rest}" data-day-rest
              aria-label="Rest day"></button>
          </div>
          <div>
            <div class="between" style="margin-bottom:8px">
              <p class="field-label" style="margin:0">Exercises</p>
              <span class="pill">${day.exercises.length}</span>
            </div>
            ${exercisesHTML}
            <button class="btn ghost block" data-add-to-day>${icon('plus', { size: 16 })}Add exercise</button>
          </div>
          <div class="field">
            <label class="field-label" for="day-notes">Notes</label>
            <textarea id="day-notes" class="textarea" maxlength="600" data-day-notes
              placeholder="Warm-up, cues, anything to remember">${esc(day.notes || '')}</textarea>
          </div>
          <button class="btn ghost block" data-dup-day>${icon('copy', { size: 16 })}Duplicate this day</button>
          <p class="tiny muted">Past workouts keep their own copy of what you did, so editing this plan never changes history.</p>
        </div>`;
      };

      paint();

      sheet.addEventListener('click', async (event) => {
        const target = event.target;

        if (target.closest('[data-day-rest]')) {
          const day = getState().splits.find((entry) => entry.id === splitId)?.week?.[weekday];
          if (!day) return;
          if (!day.rest && day.exercises.length) {
            const ok = await confirmDialog({
              title: 'Make this a rest day?',
              message: 'The planned exercises for this weekday are removed. Saved workouts are not changed.',
              confirmLabel: 'Make rest day',
              danger: true,
            });
            if (!ok) return;
          }
          if (!updateDay(splitId, weekday, { rest: !day.rest })) {
            toast('Could not change that day.');
            return;
          }
          editingExerciseId = null;
          paint();
          return;
        }
        if (target.closest('[data-add-to-day]')) {
          openExercisePicker({
            title: `Add to ${WEEKDAYS[weekday]}`,
            subtitle: 'Pick from your library or create a new exercise.',
            onPick(picked) {
              const settings = getState().settings;
              addDayExercise(splitId, weekday, {
                name: picked.name,
                muscle: picked.muscle,
                sets: settings.defaultSets,
                reps: settings.defaultReps,
                rest: settings.restTimer,
              });
              toast(`${picked.name} added.`);
              // the picker closes itself after this callback, so reopen after it
              window.setTimeout(() => openDayEditor(weekday), 0);
            },
          });
          return;
        }
        if (target.closest('[data-dup-day]')) {
          openSheet({
            title: 'Copy this day to',
            subtitle: 'The target day is replaced with a copy of this workout.',
            body: `<div class="list">${[1, 2, 3, 4, 5, 6, 0]
              .filter((day) => day !== weekday)
              .map((day) => {
                const split = getState().splits.find((entry) => entry.id === splitId);
                const targetDay = split?.week?.[day];
                return `<button class="list-item tappable" data-dup-to="${day}">
                  <span class="item-main">
                    <span class="item-name" style="display:block">${WEEKDAYS[day]}</span>
                    <span class="item-meta" style="display:block">${
                      targetDay?.rest ? 'Rest day' : esc(targetDay?.name || 'Workout')
                    }</span>
                  </span>
                  <span class="chev">${icon('chevronRight', { size: 17 })}</span>
                </button>`;
              })
              .join('')}</div>`,
            onMount(inner) {
              inner.addEventListener('click', (innerEvent) => {
                const pick = innerEvent.target.closest('[data-dup-to]');
                if (!pick) return;
                const to = Number(pick.dataset.dupTo);
                if (!copyDayToWeekday(splitId, weekday, to)) {
                  toast('Could not copy that day.');
                  return;
                }
                toast(`Copied to ${WEEKDAYS[to]}.`);
                openDayEditor(to);
              });
            },
          });
          return;
        }
        const up = target.closest('[data-move-up]');
        if (up) {
          const index = getState().splits.find((entry) => entry.id === splitId)?.week?.[weekday]?.exercises.findIndex(
            (exercise) => exercise.id === up.dataset.moveUp
          );
          if (index > 0) {
            moveDayExercise(splitId, weekday, index, index - 1);
            paint();
          }
          return;
        }
        const down = target.closest('[data-move-down]');
        if (down) {
          const exercises = getState().splits.find((entry) => entry.id === splitId)?.week?.[weekday]?.exercises || [];
          const index = exercises.findIndex((exercise) => exercise.id === down.dataset.moveDown);
          if (index >= 0 && index < exercises.length - 1) {
            moveDayExercise(splitId, weekday, index, index + 1);
            paint();
          }
          return;
        }
        const edit = target.closest('[data-edit-ex]');
        if (edit) {
          editingExerciseId = editingExerciseId === edit.dataset.editEx ? null : edit.dataset.editEx;
          paint();
          return;
        }
        if (target.closest('[data-ex-done]')) {
          editingExerciseId = null;
          paint();
          return;
        }
        const remove = target.closest('[data-remove-ex]');
        if (remove) {
          const exercise = getState()
            .splits.find((entry) => entry.id === splitId)
            ?.week?.[weekday]?.exercises.find((entry) => entry.id === remove.dataset.removeEx);
          const ok = await confirmDialog({
            title: 'Remove this exercise?',
            message: `${exercise?.name || 'This exercise'} leaves this plan day. Saved workouts are not changed.`,
            confirmLabel: 'Remove',
            danger: true,
          });
          if (!ok) return;
          removeDayExercise(splitId, weekday, remove.dataset.removeEx);
          editingExerciseId = null;
          paint();
        }
      });

      sheet.addEventListener('change', (event) => {
        const target = event.target;
        if (target.matches('[data-day-name]')) {
          updateDay(splitId, weekday, { name: target.value });
          return;
        }
        if (target.matches('[data-day-notes]')) {
          updateDay(splitId, weekday, { notes: target.value });
          return;
        }
        const field = target.closest('[data-ex-field]');
        if (field) {
          const patch = {};
          if (field.dataset.exField === 'sets') patch.sets = field.value;
          if (field.dataset.exField === 'reps') patch.reps = field.value;
          if (field.dataset.exField === 'muscle') patch.muscle = field.value;
          if (field.dataset.exField === 'rest') patch.rest = Number(field.value);
          if (field.dataset.exField === 'targetWeight') {
            patch.targetWeight = fromDisplayWeight(getState(), field.value);
          }
          updateDayExercise(splitId, weekday, field.dataset.exId, patch);
          paint();
        }
      });
    },
  });
}

// ---------------------------------------------------------------- library

function openLibraryEditor(entryId = null) {
  const library = getState().library;
  const entry = entryId ? library.find((item) => item.id === entryId) : null;

  openSheet({
    title: entry ? 'Edit exercise' : 'New exercise',
    subtitle: entry
      ? 'This only changes your library. Plan days keep their own copy.'
      : 'Saved to your library so you can add it to any program.',
    body: `<div class="stack">
      <div class="field">
        <label class="field-label" for="lib-name">Name</label>
        <input id="lib-name" class="input" maxlength="80" value="${esc(entry?.name || '')}"
          placeholder="e.g. Incline Bench Press" />
      </div>
      <div class="field-row">
        <div class="field">
          <label class="field-label" for="lib-muscle">Muscle</label>
          <select id="lib-muscle" class="select">${muscleOptions(entry?.muscle || 'Full body')}</select>
        </div>
        <div class="field">
          <label class="field-label" for="lib-equipment">Equipment</label>
          <select id="lib-equipment" class="select">${EQUIPMENT.map(
            (item) => `<option value="${esc(item)}" ${item === (entry?.equipment || 'Other') ? 'selected' : ''}>${esc(
              item
            )}</option>`
          ).join('')}</select>
        </div>
      </div>
      <div class="field">
        <label class="field-label" for="lib-alt">Alternative (optional)</label>
        <input id="lib-alt" class="input" maxlength="80" value="${esc(entry?.alternative || '')}"
          placeholder="e.g. Dumbbell Press" />
        <p class="tiny muted">Shown when the machine or rack is busy.</p>
      </div>
    </div>`,
    actions: `<button class="btn ghost" data-sheet-close>Cancel</button>
      ${entry ? `<button class="btn danger" data-lib-delete>Delete</button>` : ''}
      <button class="btn primary" data-lib-save>${entry ? 'Save' : 'Add exercise'}</button>`,
    onMount(sheet, close) {
      sheet.querySelector('[data-lib-save]').addEventListener('click', () => {
        const name = sheet.querySelector('#lib-name').value.trim();
        if (!name) {
          toast('Give the exercise a name.');
          return;
        }
        const patch = {
          name,
          muscle: sheet.querySelector('#lib-muscle').value,
          equipment: sheet.querySelector('#lib-equipment').value,
          alternative: sheet.querySelector('#lib-alt').value.trim(),
        };
        const saved = entry ? updateLibraryExercise(entry.id, patch) : addLibraryExercise(patch);
        if (!saved) {
          toast('Could not save that exercise.');
          return;
        }
        close();
        toast(entry ? 'Exercise updated.' : 'Exercise added to your library.');
      });
      const deleteButton = sheet.querySelector('[data-lib-delete]');
      if (deleteButton) {
        deleteButton.addEventListener('click', async () => {
          const ok = await confirmDialog({
            title: 'Remove from library?',
            message: `${entry.name} leaves your library. Exercises already used in a plan day are not changed.`,
            confirmLabel: 'Remove',
            danger: true,
          });
          if (!ok) return;
          removeLibraryExercise(entry.id);
          close();
          toast('Removed from library.');
        });
      }
    },
  });
}

// ---------------------------------------------------------------- split menu

function openSplitMenu(splitId) {
  const split = getState().splits.find((entry) => entry.id === splitId);
  if (!split) return;
  const trainingDays = split.week.filter((day) => !day.rest).length;

  openSheet({
    title: split.name,
    subtitle: `${trainingDays} training day${trainingDays === 1 ? '' : 's'} this week`,
    body: `<div class="list">
      <button class="list-item tappable" data-menu-action="rename">
        <span class="setting-icon">${icon('pencil', { size: 16 })}</span>
        <span class="item-main"><span class="item-name" style="display:block">Rename program</span></span>
        <span class="chev">${icon('chevronRight', { size: 17 })}</span>
      </button>
      <button class="list-item tappable" data-menu-action="duplicate">
        <span class="setting-icon">${icon('copy', { size: 16 })}</span>
        <span class="item-main">
          <span class="item-name" style="display:block">Duplicate program</span>
          <span class="item-meta" style="display:block">A full copy you can edit freely</span>
        </span>
        <span class="chev">${icon('chevronRight', { size: 17 })}</span>
      </button>
      <button class="list-item tappable" data-menu-action="new">
        <span class="setting-icon green">${icon('plus', { size: 16 })}</span>
        <span class="item-main"><span class="item-name" style="display:block">New blank program</span></span>
        <span class="chev">${icon('chevronRight', { size: 17 })}</span>
      </button>
      <button class="list-item tappable" data-menu-action="delete">
        <span class="setting-icon red">${icon('trash', { size: 16 })}</span>
        <span class="item-main">
          <span class="item-name" style="display:block;color:var(--red)">Delete program</span>
          <span class="item-meta" style="display:block">Workout history is kept</span>
        </span>
        <span class="chev">${icon('chevronRight', { size: 17 })}</span>
      </button>
    </div>`,
    onMount(sheet, close) {
      sheet.addEventListener('click', async (event) => {
        const button = event.target.closest('[data-menu-action]');
        if (!button) return;
        const action = button.dataset.menuAction;
        if (action === 'rename') {
          openTextSheet({
            title: 'Rename program',
            label: 'Program name',
            value: split.name,
            confirmLabel: 'Save',
            onSave(value) {
              const ok = renameSplit(splitId, value);
              if (!ok) {
                toast('Enter a name first.');
                return false;
              }
              toast('Program renamed.');
              return true;
            },
          });
          return;
        }
        if (action === 'duplicate') {
          if (!duplicateSplit(splitId)) {
            toast('Could not duplicate that program.');
            return;
          }
          toast('Program duplicated.');
          close();
          return;
        }
        if (action === 'new') {
          createProgram();
          return;
        }
        if (action === 'delete') {
          const ok = await confirmDialog({
            title: 'Delete this program?',
            message:
              'The weekly plan of this program is deleted. Saved workouts and your habits stay. You need at least one program.',
            confirmLabel: 'Delete program',
            danger: true,
          });
          if (!ok) return;
          if (!deleteSplit(splitId)) {
            toast('Keep at least one program.');
            return;
          }
          toast('Program deleted.');
          close();
        }
      });
    },
  });
}

function createProgram() {
  openTextSheet({
    title: 'New program',
    subtitle: 'A program is a weekly plan. You can keep as many as you like.',
    label: 'Program name',
    placeholder: 'e.g. Upper / Lower',
    confirmLabel: 'Create',
    onSave(value) {
      if (!createSplit(value)) {
        toast('Enter a name first.');
        return false;
      }
      toast('Program created.');
      return true;
    },
  });
}

// ---------------------------------------------------------------- screen

export function renderWorkouts(view, state) {
  view.onchange = null;
  view.oninput = null;

  const today = todayKey();
  const split = activeSplit(state);
  const week = weekOverview(state, today);
  const todayPlan = planForDate(state, today);
  const todayLog = state.logs.workouts[today];
  const session = state.session;

  const trainingDays = split ? split.week.filter((day) => !day.rest).length : 0;
  const allExercises = split ? split.week.flatMap((day) => (day.rest ? [] : day.exercises)) : [];
  const weeklySets = allExercises.reduce((sum, exercise) => sum + (Number(exercise.sets) || 0), 0);
  const muscleSets = new Map();
  for (const exercise of allExercises) {
    const muscle = exercise.muscle || 'Full body';
    muscleSets.set(muscle, (muscleSets.get(muscle) || 0) + (Number(exercise.sets) || 0));
  }
  const muscleRows = [...muscleSets.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([label, value]) => ({ label, value, valueLabel: `${value} sets` }));

  const todaySets = todayPlan.exercises.reduce((sum, exercise) => sum + (Number(exercise.sets) || 0), 0);
  const estimate = todaySets ? Math.max(15, Math.round(todaySets * 1.8)) : 0;

  const actionBlock = session
    ? `<button class="btn primary block" data-resume>${icon('play', { size: 17 })}Resume workout</button>
       <p class="hint" style="text-align:center;margin-top:8px">${esc(session.name)} · ${(
         session.exercises || []
       ).reduce((sum, exercise) => sum + (exercise.sets || []).filter((set) => set.done).length, 0)} sets logged</p>`
    : todayLog
      ? `<div class="between">
          <span class="pill green">${icon('check', { size: 12 })}Done today · ${esc(todayLog.name)}</span>
          <button class="btn small ghost" data-view-day>View day</button>
        </div>`
      : todayPlan.rest
        ? `<div class="between">
            <div class="row">
              <span class="setting-icon">${icon('moon', { size: 17 })}</span>
              <div>
                <p class="item-name">Rest day</p>
                <p class="item-meta">Recovery is part of the plan</p>
              </div>
            </div>
            <button class="btn small ghost" data-train-anyway>Train anyway</button>
          </div>`
        : `<button class="btn primary block" data-start-workout>${icon('play', {
            size: 17,
          })}Start ${esc(todayPlan.name)}</button>
           <p class="hint" style="text-align:center;margin-top:8px">${todayPlan.exercises.length} exercises · ${
             todaySets || 0
           } sets · about ${estimate} min</p>`;

  const weekRows = week
    .map((day) => {
      const sets = day.plan.exercises.reduce((sum, exercise) => sum + (Number(exercise.sets) || 0), 0);
      const dotColor =
        day.status === 'completed'
          ? 'var(--green)'
          : day.status === 'missed'
            ? 'var(--red)'
            : day.status === 'scheduled'
              ? 'var(--accent)'
              : 'var(--surface-3)';
      return `<button class="list-item tappable" data-edit-day="${day.weekday}" style="padding:10px 0">
        <span class="dot" style="width:9px;height:9px;border-radius:50%;flex:none;background:${dotColor}"></span>
        <span class="item-main">
          <span class="item-name" style="display:block;font-size:14.5px">${WEEKDAYS[day.weekday]}${
            day.isToday ? ' · Today' : ''
          }</span>
          <span class="item-meta" style="display:block">${
            day.plan.rest ? 'Rest and recovery' : `${esc(day.plan.name)} · ${day.plan.exercises.length} exercises`
          }${sets ? ` · ${sets} sets` : ''}</span>
        </span>
        ${statusPill(day.status)}
        <span class="chev">${icon('chevronRight', { size: 16 })}</span>
      </button>`;
    })
    .join('');

  const libraryRows = state.library
    .map(
      (entry) => `<button class="list-item tappable" data-lib="${entry.id}"
        data-search="${esc(`${entry.name} ${entry.muscle} ${entry.equipment}`.toLowerCase())}">
        <span class="setting-icon">${icon(muscleIcon(entry.muscle), { size: 16 })}</span>
        <span class="item-main">
          <span class="item-name" style="display:block">${esc(entry.name)}</span>
          <span class="item-meta" style="display:block">${esc(entry.muscle)} · ${esc(entry.equipment)}${
            entry.alternative ? ` · alt. ${esc(entry.alternative)}` : ''
          }</span>
        </span>
        <span class="chev">${icon('pencil', { size: 15 })}</span>
      </button>`
    )
    .join('');

  const weekStrip = week
    .map((day) => {
      const color =
        day.status === 'completed'
          ? 'var(--green)'
          : day.status === 'missed'
            ? 'var(--red)'
            : day.plan.rest
              ? 'var(--surface-3)'
              : 'var(--accent)';
      return `<button class="week-day ${day.plan.rest ? '' : 'training'} ${day.isToday ? 'today' : ''}"
        data-edit-day="${day.weekday}"
        aria-label="${WEEKDAYS[day.weekday]}: ${day.plan.rest ? 'Rest day' : esc(day.plan.name)}">
        <span class="dow">${WEEKDAYS_SHORT[day.weekday].slice(0, 2)}</span>
        <span class="dot" style="background:${color}"></span>
        <span class="label">${day.plan.rest ? 'Rest' : esc(day.plan.name)}</span>
      </button>`;
    })
    .join('');

  view.innerHTML = `
    <header class="view-head">
      <div class="between">
        <p class="eyebrow">Train with a plan</p>
        <button class="btn small ghost" data-new-split>${icon('plus', { size: 15 })}New program</button>
      </div>
      <h1 class="title" style="margin-top:10px">Workouts</h1>
      <p class="subtitle">${trainingDays} training day${
        trainingDays === 1 ? '' : 's'
      } a week, built around your week.</p>
    </header>

    <div class="stack">
      <section class="card">
        <div class="between" style="align-items:flex-start">
          <div style="min-width:0">
            <p class="eyebrow">Active program</p>
            <h2 class="card-title" style="font-size:20px;margin-top:2px">${esc(split?.name || 'No program')}</h2>
          </div>
          ${
            split
              ? `<button class="btn-icon" data-split-menu="${split.id}" aria-label="Program options">${icon('dots', {
                  size: 18,
                })}</button>`
              : ''
          }
        </div>
        <div class="section-nav" style="margin-top:12px">
          ${state.splits
            .map(
              (entry) => `<button data-split="${entry.id}" aria-current="${
                entry.id === state.activeSplitId
              }">${esc(entry.name)}</button>`
            )
            .join('')}
          <button data-new-split>${icon('plus', { size: 13 })} New</button>
        </div>
        <div class="divider"></div>
        ${actionBlock}
      </section>

      <section class="card">
        <div class="between">
          <h2 class="card-title">This week</h2>
          <span class="tiny muted">Tap a day to edit</span>
        </div>
        <div class="week-strip" style="margin-top:12px">${weekStrip}</div>
        <div class="list" style="margin-top:8px">${weekRows}</div>
      </section>

      <section class="card">
        <div class="between">
          <h2 class="card-title">Program at a glance</h2>
          <span class="pill">${weeklySets} sets</span>
        </div>
        <div class="stats-grid three" style="margin-top:12px">
          <div class="stat">
            <div class="stat-value">${trainingDays}</div>
            <div class="stat-label">Training days</div>
          </div>
          <div class="stat">
            <div class="stat-value">${allExercises.length}</div>
            <div class="stat-label">Exercises</div>
          </div>
          <div class="stat">
            <div class="stat-value">${weeklySets}</div>
            <div class="stat-label">Sets / week</div>
          </div>
        </div>
        <p class="field-label" style="margin-top:16px">Weekly sets by muscle</p>
        <div style="margin-top:8px">
          ${muscleRows.length ? distribution(muscleRows) : '<p class="hint">Add exercises to see the balance.</p>'}
        </div>
        <p class="tiny muted" style="margin-top:10px">Aim for 10 to 20 hard sets per muscle each week.</p>
      </section>

      <section class="card">
        <div class="between">
          <div>
            <h2 class="card-title">Exercise library</h2>
            <p class="item-meta">${state.library.length} exercises you can add anywhere</p>
          </div>
          <button class="btn small ghost" data-add-library>${icon('plus', { size: 15 })}Add</button>
        </div>
        <div class="field" style="margin-top:12px">
          <input class="input" placeholder="Search exercises" data-library-search autocomplete="off" />
        </div>
        <div class="list" style="margin-top:6px">
          ${libraryRows || '<p class="hint" style="padding:12px 0">Your library is empty. Add your first exercise.</p>'}
        </div>
        <p class="tiny muted" style="margin-top:10px">Editing an exercise here does not change plan days or past workouts.</p>
      </section>
    </div>`;

  view.onclick = async (event) => {
    const target = event.target;

    const splitPick = target.closest('[data-split]');
    if (splitPick) {
      const live = getState();
      if (splitPick.dataset.split === live.activeSplitId) return;
      if (live.session) {
        const ok = await confirmDialog({
          title: 'Switch program?',
          message: 'Your workout in progress will be discarded. Finish it first to keep the sets you logged.',
          confirmLabel: 'Discard and switch',
          danger: true,
        });
        if (!ok) return;
      }
      setActiveSplit(splitPick.dataset.split);
      return;
    }
    if (target.closest('[data-new-split]')) {
      createProgram();
      return;
    }
    const menu = target.closest('[data-split-menu]');
    if (menu) {
      openSplitMenu(menu.dataset.splitMenu);
      return;
    }
    const dayPick = target.closest('[data-edit-day]');
    if (dayPick) {
      openDayEditor(Number(dayPick.dataset.editDay));
      return;
    }
    if (target.closest('[data-start-workout]')) {
      if (getState().session) {
        navigate('session');
        return;
      }
      if (!todayPlan.exercises.length) {
        startEmptyWorkout(todayPlan.name || 'Workout');
        navigate('session');
        return;
      }
      if (!startWorkout({ key: today })) {
        toast('Could not start that workout.');
        return;
      }
      navigate('session');
      return;
    }
    if (target.closest('[data-resume]')) {
      navigate('session');
      return;
    }
    if (target.closest('[data-view-day]')) {
      openDaySheet(today);
      return;
    }
    if (target.closest('[data-train-anyway]')) {
      if (startEmptyWorkout('Extra workout')) {
        navigate('session');
      } else {
        navigate('session');
      }
      return;
    }
    if (target.closest('[data-add-library]')) {
      openLibraryEditor();
      return;
    }
    const libRow = target.closest('[data-lib]');
    if (libRow) {
      openLibraryEditor(libRow.dataset.lib);
    }
  };

  view.oninput = (event) => {
    const search = event.target.closest('[data-library-search]');
    if (!search) return;
    const query = search.value.trim().toLowerCase();
    view.querySelectorAll('[data-lib]').forEach((row) => {
      const match = !query || (row.dataset.search || '').includes(query);
      row.style.display = match ? '' : 'none';
    });
  };
}
