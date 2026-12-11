// Live workout. Every tap saves at once; nothing is lost if the app closes.
import { getState } from '../store.js?v=4';
import {
  e1rm,
  fmtWeight,
  fromDisplayWeight,
  previousPerformance,
  toDisplayWeight,
  unitLabel,
} from '../selectors.js?v=4';
import {
  addSessionExercise,
  addSet,
  discardWorkout,
  finishWorkout,
  linkSuperset,
  moveSessionExercise,
  removeSessionExercise,
  removeSet,
  renameSession,
  replaceSessionExercise,
  saveSetValues,
  setSessionExerciseNote,
  setSessionExerciseRest,
  setSessionNotes,
  skipSessionExercise,
  toggleDropSet,
  toggleSet,
  unlinkSuperset,
} from '../actions.js?v=4';
import { startRest, stopRest } from '../rest.js?v=4';
import { clockSeconds, relativeDay } from '../date.js?v=4';
import { confirmDialog, esc, fmtNumber, haptic, icon, openSheet, toast } from '../ui.js?v=4';
import { navigate } from '../router.js?v=4';
import { openExercisePicker, openRestPicker, openTextSheet } from './shared.js?v=4';

// Values typed but not yet committed, so a repaint never eats a keystroke.
const pending = new Map();
let ticker = null;
let drag = null;
let wakeLock = null;

// The phone stays awake while a workout is open, so it does not lock between sets.
async function keepAwake() {
  if (!('wakeLock' in navigator) || document.hidden || wakeLock) return;
  try {
    wakeLock = await navigator.wakeLock.request('screen');
    wakeLock.addEventListener('release', () => {
      wakeLock = null;
    });
  } catch {
    /* a browser may refuse; the workout still works */
  }
}

function releaseAwake() {
  if (!wakeLock) return;
  wakeLock.release().catch(() => {});
  wakeLock = null;
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && getState().session) keepAwake();
});

function computeStats(session) {
  let setsDone = 0;
  let setsTotal = 0;
  let volume = 0;
  for (const exercise of session.exercises) {
    if (exercise.skipped) continue;
    for (const set of exercise.sets || []) {
      setsTotal += 1;
      if (set.done) {
        setsDone += 1;
        volume += (set.weight || 0) * (set.reps || 0);
      }
    }
  }
  return { setsDone, setsTotal, volume: Math.round(volume), pct: setsTotal ? Math.round((setsDone / setsTotal) * 100) : 0 };
}

function durationOf(session) {
  const started = new Date(session.startedAt).getTime();
  if (!Number.isFinite(started)) return 0;
  return Math.max(0, Math.round((Date.now() - started) / 1000));
}

function prevText(state, exercise, date) {
  const prev = previousPerformance(state, exercise.name, date);
  if (!prev) return null;
  const shown = prev.sets
    .slice(0, 4)
    .map((set) => `${set.weight ? fmtWeight(state, set.weight, { suffix: false }) : 'BW'}×${set.reps || 0}`)
    .join(', ');
  const more = prev.sets.length > 4 ? ` +${prev.sets.length - 4}` : '';
  return { date: prev.date, text: shown + more };
}

function hasNewPR(state, exercise, date) {
  const previousBest = previousPerformance(state, exercise.name, date)?.best?.score || 0;
  return (exercise.sets || []).some(
    (set) => set.done && !set.drop && set.weight > 0 && e1rm(set.weight, set.reps) > previousBest
  );
}

/** How today's best set compares with the last session, by estimated 1RM. */
function compareText(state, exercise, date) {
  const prev = previousPerformance(state, exercise.name, date);
  if (!prev?.best?.score) return null;
  const done = (exercise.sets || []).filter((set) => set.done && !set.drop && set.weight > 0);
  if (!done.length) return null;
  const best = done.reduce((max, set) => Math.max(max, e1rm(set.weight, set.reps) || 0), 0);
  if (!best) return null;
  const delta = Math.round((toDisplayWeight(state, best) - toDisplayWeight(state, prev.best.score)) * 10) / 10;
  if (Math.abs(delta) < 0.1) return { tone: 'same', text: 'Matched last time' };
  return {
    tone: delta > 0 ? 'up' : 'down',
    text: `${delta > 0 ? '+' : '−'}${Math.abs(delta)} ${unitLabel(state)} vs last time`,
  };
}

const groupLetter = (group) => (Number(group) > 0 ? String.fromCharCode(64 + Number(group)) : '');

function setRowHTML(state, exerciseIndex, exercise, set, setIndex) {
  const weightKey = `${exerciseIndex}:${setIndex}:weight`;
  const repsKey = `${exerciseIndex}:${setIndex}:reps`;
  const weightValue = pending.has(weightKey)
    ? pending.get(weightKey)
    : set.weight
      ? String(toDisplayWeight(state, set.weight))
      : '';
  const repsValue = pending.has(repsKey) ? pending.get(repsKey) : set.reps ? String(set.reps) : '';
  return `<div class="set-row ${set.done ? 'is-done' : ''} ${set.drop ? 'is-drop' : ''}">
    <span class="set-index">${setIndex + 1}</span>
    <input class="set-input" data-set-field="${weightKey}" data-focus="w${weightKey}"
      value="${esc(weightValue)}" inputmode="decimal" autocomplete="off"
      aria-label="Set ${setIndex + 1} weight" placeholder="${esc(unitLabel(state))}" />
    <input class="set-input" data-set-field="${repsKey}" data-focus="r${repsKey}"
      value="${esc(repsValue)}" inputmode="numeric" autocomplete="off"
      aria-label="Set ${setIndex + 1} reps" placeholder="reps" />
    <button class="set-drop" role="checkbox" aria-checked="${Boolean(set.drop)}"
      data-set-drop="${exerciseIndex}:${setIndex}"
      aria-label="Set ${setIndex + 1} is a drop set" title="Drop set">${icon('arrowDown', {
        size: 14,
      })}</button>
    <button class="set-check" role="checkbox" aria-checked="${set.done}"
      data-set-toggle="${exerciseIndex}:${setIndex}"
      aria-label="Complete set ${setIndex + 1}">${icon('check', { size: 17 })}</button>
  </div>`;
}

function exerciseCard(state, exercise, index) {
  const pr = hasNewPR(state, exercise, state.session.date);
  const prev = prevText(state, exercise, state.session.date);
  const cmp = compareText(state, exercise, state.session.date);
  const rest = Number(exercise.rest) || state.settings.restTimer || 90;
  const superset = Number(exercise.superset) || 0;
  return `<article class="ex-card ${exercise.skipped ? 'is-skipped' : ''} ${
    superset ? 'is-superset' : ''
  }" data-ex-card="${index}">
    <div class="ex-head">
      <button class="ex-tool drag" data-drag="${index}" aria-label="Hold and drag to reorder">${icon('grip', {
        size: 18,
      })}</button>
      <div class="item-main">
        <p class="ex-name">${esc(exercise.name)} ${pr ? '<span class="pr-badge">PR</span>' : ''}</p>
        <p class="ex-meta">${esc(exercise.muscle || 'Full body')} · ${(exercise.sets || []).length} sets${
          exercise.skipped ? ' · skipped' : ''
        }${
          superset
            ? ` · <span class="superset-tag">Superset ${groupLetter(superset)}</span>`
            : ''
        }</p>
      </div>
      <div class="ex-tools">
        <button class="ex-tool" data-ex-menu="${index}" aria-label="Options for ${esc(exercise.name)}">${icon('dots', {
          size: 18,
        })}</button>
      </div>
    </div>

    ${
      prev
        ? `<div class="prev">${icon('clock', { size: 13 })}<span class="grow">Last time · ${esc(relativeDay(prev.date))} — <strong>${esc(
            prev.text
          )}</strong></span>${
            cmp ? `<span class="cmp ${cmp.tone}">${esc(cmp.text)}</span>` : ''
          }</div>`
        : `<div class="prev">${icon('clock', { size: 13 })}<span>First time logged. Set your baseline.</span></div>`
    }

    ${
      exercise.skipped
        ? `<div class="row" style="margin-top:12px">
            <p class="small muted grow">Skipped for this workout.</p>
            <button class="btn small ghost" data-unskip="${index}">Resume</button>
          </div>`
        : `<div class="set-head"><span>Set</span><span>Weight (${esc(unitLabel(state))})</span><span>Reps</span><span class="set-drop-label">Drop</span><span></span></div>
           ${(exercise.sets || []).map((set, setIndex) => setRowHTML(state, index, exercise, set, setIndex)).join('')}
           <div class="ex-actions">
             <button class="btn small ghost" data-add-set="${index}">${icon('plus', { size: 13 })}Add set</button>
             <button class="btn small ghost" data-ex-rest="${index}">${icon('timer', { size: 13 })}Rest ${rest}s</button>
           </div>`
    }

    ${
      exercise.note
        ? `<div class="ex-note">${icon('note', { size: 13 })}<span>${esc(exercise.note)}</span></div>`
        : ''
    }
  </article>`;
}

function paint(view) {
  const state = getState();
  const session = state.session;
  if (!session) {
    view.__paint = null;
    releaseAwake();
    if (ticker) {
      clearInterval(ticker);
      ticker = null;
    }
    navigate('home');
    return;
  }

  const stats = computeStats(session);
  const scrollY = window.scrollY;
  const active = document.activeElement;
  const focusKey = active && active.dataset ? active.dataset.focus : null;
  const caret = focusKey && active.selectionStart !== undefined ? [active.selectionStart, active.selectionEnd] : null;

  view.innerHTML = `
    <header class="session-head">
      <div class="session-head-row">
        <button class="btn-icon plain" data-exit aria-label="Finish or close workout">${icon('chevronDown', {
          size: 22,
        })}</button>
        <div class="grow">
          <h1 class="session-title">${esc(session.name)}</h1>
          <div class="session-meta">
            <span>${icon('timer', { size: 12 })}<span data-session-duration class="tabular">${clockSeconds(
              durationOf(session)
            )}</span></span>
            <span>${stats.setsDone}/${stats.setsTotal} sets</span>
            <span>${stats.pct}%</span>
          </div>
        </div>
        <button class="btn-icon plain" data-session-menu aria-label="Workout options">${icon('dots', {
          size: 20,
        })}</button>
      </div>
      <div class="progress thin" style="margin-top:10px"><span style="width:${stats.pct}%"></span></div>
    </header>

    <div class="stack" style="margin-top:14px">
      ${
        session.exercises.length
          ? session.exercises.map((exercise, index) => exerciseCard(state, exercise, index)).join('')
          : `<section class="card">
              <p class="card-title">Empty workout</p>
              <p class="hint" style="margin-top:4px">Add your first exercise to start logging sets.</p>
            </section>`
      }

      <button class="btn ghost block" data-add-exercise style="height:48px">
        ${icon('plus', { size: 17 })}Add exercise
      </button>

      <section class="card tight">
        <label class="field-label" for="session-notes">Workout notes</label>
        <textarea id="session-notes" class="textarea" data-session-notes placeholder="How did it feel? Anything to remember?"
          style="margin-top:6px;min-height:58px">${esc(session.notes || '')}</textarea>
      </section>

      <p class="tiny muted" style="text-align:center;padding:2px 8px 4px">
        Progress saves on every tap. ${stats.volume ? `${fmtWeight(state, stats.volume)} moved so far.` : ''}
      </p>
    </div>

    <div class="session-foot">
      <div class="session-foot-inner">
        <span class="timer-pill">${icon('dumbbell', { size: 13 })}${stats.setsDone}/${stats.setsTotal}</span>
        <button class="btn primary finish-btn" data-finish>Finish workout</button>
      </div>
    </div>`;

  view.__paint = () => paint(view);

  window.scrollTo(0, scrollY);
  if (focusKey) {
    const el = view.querySelector(`[data-focus="${focusKey.replace(/"/g, '\\"')}"]`);
    if (el) {
      el.focus({ preventScroll: true });
      try {
        // an untouched prefilled value is selected, so typing replaces it
        if (caret && pending.has(focusKey.replace(/^[wr]/, ''))) el.setSelectionRange(caret[0], caret[1]);
        else el.select();
      } catch {
        /* not all inputs support selection */
      }
    }
  }
}

// A tap on the check or drop button can come before the field fires change,
// so typed values are committed first and never lost.
function commitPendingValues(exerciseIndex, setIndex) {
  const state = getState();
  for (const field of ['weight', 'reps']) {
    const key = `${exerciseIndex}:${setIndex}:${field}`;
    if (!pending.has(key)) continue;
    const raw = String(pending.get(key)).trim().replace(',', '.');
    pending.delete(key);
    if (field === 'weight') {
      saveSetValues(exerciseIndex, setIndex, { weight: fromDisplayWeight(state, raw) });
    } else {
      saveSetValues(exerciseIndex, setIndex, { reps: Number(raw) || 0 });
    }
  }
}

function commitAllPending() {
  for (const key of [...pending.keys()]) {
    const [exerciseIndex, setIndex] = key.split(':').map(Number);
    commitPendingValues(exerciseIndex, setIndex);
  }
}

function commitField(input, state) {
  const key = input.dataset.setField;
  const [exerciseIndex, setIndex, field] = key.split(':').map((part) => Number(part) || part);
  pending.delete(key);
  const raw = input.value.trim().replace(',', '.');
  if (field === 'weight') {
    saveSetValues(Number(exerciseIndex), Number(setIndex), { weight: fromDisplayWeight(state, raw) });
  } else {
    saveSetValues(Number(exerciseIndex), Number(setIndex), { reps: Number(raw) || 0 });
  }
}

function buildSummary(state, session) {
  const stats = computeStats(session);
  const prs = [];
  let exerciseCount = 0;
  let baseline = 0;
  for (const exercise of session.exercises) {
    const done = (exercise.sets || []).filter((set) => set.done && !set.drop && set.weight > 0);
    if (!done.length) {
      if ((exercise.sets || []).some((set) => set.done)) exerciseCount += 1;
      continue;
    }
    exerciseCount += 1;
    const bestSet = done.reduce(
      (best, set) => (e1rm(set.weight, set.reps) > e1rm(best.weight, best.reps) ? set : best),
      done[0]
    );
    const previous = previousPerformance(state, exercise.name, session.date);
    if (!previous?.best?.score) {
      baseline += 1;
      continue;
    }
    if (e1rm(bestSet.weight, bestSet.reps) > previous.best.score) {
      prs.push({ name: exercise.name, weight: bestSet.weight, reps: bestSet.reps });
    }
  }
  return {
    name: session.name,
    date: session.date,
    sets: stats.setsDone,
    volume: stats.volume,
    seconds: durationOf(session),
    exercises: exerciseCount,
    baseline,
    prs,
  };
}

function openSummary(summary) {
  const unit = unitLabel(getState());
  openSheet({
    title: 'Workout complete',
    subtitle: `${summary.name} · ${relativeDay(summary.date)}`,
    body: `<div class="stack">
      <div class="summary-hero">
        <span class="summary-check">${icon('check', { size: 26, stroke: 2.4 })}</span>
        <div>
          <p class="summary-big">${summary.sets} sets</p>
          <p class="small muted">Saved to your history</p>
        </div>
      </div>
      <div class="stats-grid three">
        <div class="stat"><div class="stat-value sm">${fmtNumber(toDisplayWeight(getState(), summary.volume), 0)}<span class="muted" style="font-size:11px"> ${esc(
          unit
        )}</span></div><div class="stat-label">Volume</div></div>
        <div class="stat"><div class="stat-value sm">${summary.exercises}</div><div class="stat-label">Exercises</div></div>
        <div class="stat"><div class="stat-value sm">${Math.max(1, Math.round(summary.seconds / 60))}<span class="muted" style="font-size:11px"> min</span></div><div class="stat-label">Duration</div></div>
      </div>
      ${
        summary.prs.length
          ? `<section class="card tight" style="box-shadow:none">
              <p class="eyebrow" style="margin-bottom:6px">New personal records</p>
              ${summary.prs
                .map(
                  (pr) => `<div class="row" style="padding:5px 0;gap:8px">
                    <span class="setting-icon amber" style="width:26px;height:26px">${icon('trophy', { size: 14 })}</span>
                    <span class="grow small">${esc(pr.name)}</span>
                    <strong class="small tabular">${esc(fmtWeight(getState(), pr.weight))} × ${pr.reps}</strong>
                  </div>`
                )
                .join('')}
            </section>`
          : summary.baseline
            ? `<p class="hint">First numbers for ${summary.baseline} exercise${
                summary.baseline === 1 ? '' : 's'
              }. They are your baseline now.</p>`
            : ''
      }
    </div>`,
    actions: `<button class="btn primary block" data-sheet-close>Done</button>`,
  });
}

function finishWorkoutFlow() {
  commitAllPending();
  const state = getState();
  const session = state.session;
  if (!session) return;
  const stats = computeStats(session);
  if (!stats.setsDone) {
    toast('Log at least one set first.');
    return;
  }
  const summary = buildSummary(state, session);
  if (!finishWorkout()) {
    toast('Could not save this workout.');
    return;
  }
  stopRest();
  haptic(18);
  navigate('home');
  window.setTimeout(() => openSummary(summary), 60);
}

function openExerciseMenu(index) {
  const state = getState();
  const exercise = state.session?.exercises[index];
  if (!exercise) return;
  openSheet({
    title: exercise.name,
    subtitle: `${exercise.muscle || 'Full body'} · rest ${exercise.rest || state.settings.restTimer}s`,
    body: `<div class="list">
      <button class="list-item tappable" data-menu="replace">
        <span class="setting-icon">${icon('swap', { size: 17 })}</span>
        <span class="item-main"><span class="item-name" style="display:block">Replace exercise</span>
        <span class="item-meta" style="display:block">Keep the sets, change the movement</span></span>
      </button>
      ${
        index < (state.session?.exercises.length || 0) - 1
          ? `<button class="list-item tappable" data-menu="superset">
              <span class="setting-icon">${icon('swap', { size: 17 })}</span>
              <span class="item-main"><span class="item-name" style="display:block">${
                exercise.superset ? 'Link with next exercise again' : 'Superset with next exercise'
              }</span>
              <span class="item-meta" style="display:block">Do both back to back, then rest</span></span>
            </button>`
          : ''
      }
      ${
        exercise.superset
          ? `<button class="list-item tappable" data-menu="unsuperset">
              <span class="setting-icon amber">${icon('x', { size: 17 })}</span>
              <span class="item-main"><span class="item-name" style="display:block">Remove superset</span>
              <span class="item-meta" style="display:block">Train this exercise on its own again</span></span>
            </button>`
          : ''
      }
      <button class="list-item tappable" data-menu="note">
        <span class="setting-icon green">${icon('note', { size: 17 })}</span>
        <span class="item-main"><span class="item-name" style="display:block">${exercise.note ? 'Edit note' : 'Add note'}</span>
        <span class="item-meta" style="display:block">${exercise.note ? esc(exercise.note) : 'Cues, tempo, how it felt'}</span></span>
      </button>
      <button class="list-item tappable" data-menu="rest">
        <span class="setting-icon amber">${icon('timer', { size: 17 })}</span>
        <span class="item-main"><span class="item-name" style="display:block">Rest for this exercise</span>
        <span class="item-meta" style="display:block">Now ${exercise.rest || state.settings.restTimer}s</span></span>
      </button>
      <button class="list-item tappable" data-menu="skip">
        <span class="setting-icon">${icon(exercise.skipped ? 'refresh' : 'eyeOff', { size: 17 })}</span>
        <span class="item-main"><span class="item-name" style="display:block">${exercise.skipped ? 'Resume exercise' : 'Skip exercise'}</span>
        <span class="item-meta" style="display:block">${exercise.skipped ? 'Put it back in the workout' : 'Hide it without deleting the sets'}</span></span>
      </button>
      <button class="list-item tappable" data-menu="up">
        <span class="setting-icon">${icon('arrowUp', { size: 17 })}</span>
        <span class="item-main"><span class="item-name" style="display:block">Move up</span></span>
      </button>
      <button class="list-item tappable" data-menu="down">
        <span class="setting-icon">${icon('arrowDown', { size: 17 })}</span>
        <span class="item-main"><span class="item-name" style="display:block">Move down</span></span>
      </button>
      <button class="list-item tappable" data-menu="remove">
        <span class="setting-icon">${icon('minus', { size: 17 })}</span>
        <span class="item-main"><span class="item-name" style="display:block">Remove last set</span></span>
      </button>
      <button class="list-item tappable" data-menu="delete">
        <span class="setting-icon red">${icon('trash', { size: 17 })}</span>
        <span class="item-main"><span class="item-name" style="display:block;color:var(--red)">Remove exercise</span></span>
      </button>
    </div>`,
    onMount(sheet, close) {
      sheet.addEventListener('click', async (event) => {
        const action = event.target.closest('[data-menu]')?.dataset.menu;
        if (!action) return;
        if (action === 'replace') {
          close();
          openExercisePicker({
            title: 'Replace exercise',
            subtitle: `${exercise.name}. Similar ${exercise.muscle || ''} movements are listed first.`.trim(),
            query: exercise.muscle || '',
            onPick({ name, muscle }) {
              replaceSessionExercise(index, { name, muscle });
              toast('Exercise replaced.');
            },
          });
          return;
        }
        if (action === 'superset') {
          if (linkSuperset(index)) toast('Superset linked. Rest comes after the pair.');
          close();
          return;
        }
        if (action === 'unsuperset') {
          unlinkSuperset(index);
          close();
          return;
        }
        if (action === 'note') {
          close();
          openTextSheet({
            title: 'Exercise note',
            subtitle: exercise.name,
            label: 'Note',
            value: exercise.note || '',
            placeholder: 'Cues, tempo, how it felt',
            multiline: true,
            onSave(value) {
              setSessionExerciseNote(index, value);
              return true;
            },
          });
          return;
        }
        if (action === 'rest') {
          close();
          openRestPicker(exercise.rest || getState().settings.restTimer, (seconds) => {
            setSessionExerciseRest(index, seconds);
            toast(`Rest set to ${seconds}s.`);
          });
          return;
        }
        if (action === 'skip') {
          skipSessionExercise(index);
          close();
          return;
        }
        if (action === 'up' || action === 'down') {
          moveSessionExercise(index, action === 'up' ? index - 1 : index + 1);
          close();
          return;
        }
        if (action === 'remove') {
          const live = getState().session?.exercises[index];
          if (!live || live.sets.length <= 1) {
            toast('An exercise keeps at least one set.');
            close();
            return;
          }
          const ok = await confirmDialog({
            title: 'Remove the last set?',
            message: `Set ${live.sets.length} of ${live.name} is deleted.`,
            confirmLabel: 'Remove set',
            danger: true,
          });
          if (ok) removeSet(index, live.sets.length - 1);
          close();
          return;
        }
        if (action === 'delete') {
          const ok = await confirmDialog({
            title: 'Remove this exercise?',
            message: 'Its sets are removed from this workout. Saved history is not touched.',
            confirmLabel: 'Remove',
            danger: true,
          });
          if (ok) removeSessionExercise(index);
          close();
        }
      });
    },
  });
}

function openSessionMenu() {
  const session = getState().session;
  if (!session) return;
  const stats = computeStats(session);
  openSheet({
    title: 'Workout options',
    subtitle: `${session.name} · ${stats.setsDone} of ${stats.setsTotal} sets`,
    body: `<div class="list">
      <button class="list-item tappable" data-session-action="rename">
        <span class="setting-icon">${icon('pencil', { size: 17 })}</span>
        <span class="item-main"><span class="item-name" style="display:block">Rename workout</span></span>
      </button>
      <button class="list-item tappable" data-session-action="notes">
        <span class="setting-icon green">${icon('note', { size: 17 })}</span>
        <span class="item-main"><span class="item-name" style="display:block">Workout notes</span></span>
      </button>
      <button class="list-item tappable" data-session-action="discard">
        <span class="setting-icon red">${icon('trash', { size: 17 })}</span>
        <span class="item-main"><span class="item-name" style="display:block;color:var(--red)">Discard workout</span>
        <span class="item-meta" style="display:block">Delete everything logged now</span></span>
      </button>
    </div>`,
    onMount(sheet, close) {
      sheet.addEventListener('click', async (event) => {
        const action = event.target.closest('[data-session-action]')?.dataset.sessionAction;
        if (!action) return;
        if (action === 'rename') {
          close();
          openTextSheet({
            title: 'Rename workout',
            label: 'Name',
            value: getState().session?.name || '',
            onSave(value) {
              if (!renameSession(value)) {
                toast('Enter a name.');
                return false;
              }
              return true;
            },
          });
          return;
        }
        if (action === 'notes') {
          close();
          openTextSheet({
            title: 'Workout notes',
            label: 'Notes',
            value: getState().session?.notes || '',
            multiline: true,
            placeholder: 'Energy, pain, anything to remember',
            onSave(value) {
              setSessionNotes(value);
              return true;
            },
          });
          return;
        }
        if (action === 'discard') {
          const ok = await confirmDialog({
            title: 'Discard this workout?',
            message: 'Everything logged in this session is deleted. Saved workouts stay.',
            confirmLabel: 'Discard',
            danger: true,
          });
          if (ok) {
            discardWorkout();
            stopRest();
            close();
            navigate('home');
          }
        }
      });
    },
  });
}

function openExitSheet() {
  const session = getState().session;
  if (!session) return;
  const stats = computeStats(session);
  openSheet({
    title: 'Finish workout?',
    subtitle: 'Every set is already saved on this device.',
    body: `<div class="stats-grid" style="margin-bottom:14px">
        <div class="stat"><div class="stat-value">${stats.setsDone}</div><div class="stat-label">Sets logged</div></div>
        <div class="stat"><div class="stat-value">${Math.round(durationOf(session) / 60)}<span class="muted" style="font-size:14px">min</span></div><div class="stat-label">Duration</div></div>
      </div>
      <div class="list">
        <button class="list-item tappable" data-exit-action="notes">
          <span class="setting-icon">${icon('note', { size: 17 })}</span>
          <span class="item-main"><span class="item-name" style="display:block">Add a workout note</span></span>
        </button>
        <button class="list-item tappable" data-exit-action="discard">
          <span class="setting-icon red">${icon('trash', { size: 17 })}</span>
          <span class="item-main"><span class="item-name" style="display:block;color:var(--red)">Discard workout</span></span>
        </button>
      </div>
      <div class="sheet-actions">
        <button class="btn ghost" data-sheet-close>Keep training</button>
        <button class="btn primary" data-exit-finish>Finish</button>
      </div>`,
    onMount(sheet, close) {
      sheet.addEventListener('click', async (event) => {
        if (event.target.closest('[data-exit-finish]')) {
          close();
          finishWorkoutFlow();
          return;
        }
        const action = event.target.closest('[data-exit-action]')?.dataset.exitAction;
        if (action === 'notes') {
          close();
          openTextSheet({
            title: 'Workout notes',
            label: 'Notes',
            value: getState().session?.notes || '',
            multiline: true,
            onSave(value) {
              setSessionNotes(value);
              return true;
            },
          });
          return;
        }
        if (action === 'discard') {
          const ok = await confirmDialog({
            title: 'Discard this workout?',
            message: 'Everything logged in this session is deleted. Saved workouts stay.',
            confirmLabel: 'Discard',
            danger: true,
          });
          if (!ok) return;
          discardWorkout();
          stopRest();
          close();
          navigate('home');
        }
      });
    },
  });
}

function bind(view) {
  view.onclick = async (event) => {
    const target = event.target;

    const field = target.closest('[data-set-field]');
    if (field) {
      // after the tap places the caret, select the number so typing replaces it
      setTimeout(() => {
        try {
          field.select();
        } catch {
          /* ignore */
        }
      }, 0);
    }

    const dropButton = target.closest('[data-set-drop]');
    if (dropButton) {
      const [exerciseIndex, setIndex] = dropButton.dataset.setDrop.split(':').map(Number);
      commitPendingValues(exerciseIndex, setIndex);
      toggleDropSet(exerciseIndex, setIndex);
      haptic(8);
      return;
    }

    const toggle = target.closest('[data-set-toggle]');
    if (toggle) {
      const [exerciseIndex, setIndex] = toggle.dataset.setToggle.split(':').map(Number);
      const state = getState();
      const exercise = state.session?.exercises[exerciseIndex];
      const set = exercise?.sets?.[setIndex];
      if (!exercise || !set) return;
      const willBeDone = !set.done;
      commitPendingValues(exerciseIndex, setIndex);
      toggleSet(exerciseIndex, setIndex);
      haptic(10);
      if (willBeDone) {
        const best = previousPerformance(state, exercise.name, state.session.date)?.best?.score || 0;
        const score = set.weight > 0 && !set.drop ? e1rm(set.weight, set.reps) : 0;
        if (score > best && best >= 0 && score > 0) {
          toast(`New PR · ${exercise.name}`);
          haptic(24);
        }
        // in a superset the rest starts after the pair, not after each exercise
        const live = getState();
        const group = Number(exercise.superset) || 0;
        const partner = group
          ? (live.session?.exercises || []).find(
              (entry, position) =>
                position !== exerciseIndex &&
                Number(entry.superset) === group &&
                !entry.skipped &&
                (entry.sets || []).some((entrySet) => !entrySet.done)
            )
          : null;
        if (partner) {
          stopRest();
          toast(`Superset · ${partner.name} next`);
          haptic(8);
        } else {
          const rest = Number(exercise.rest) || state.settings.restTimer || 0;
          if (rest > 0) startRest(rest);
        }
      }
      return;
    }

    const add = target.closest('[data-add-set]');
    if (add) {
      addSet(Number(add.dataset.addSet));
      return;
    }

    const restButton = target.closest('[data-ex-rest]');
    if (restButton) {
      const index = Number(restButton.dataset.exRest);
      const exercise = getState().session?.exercises[index];
      if (!exercise) return;
      openRestPicker(exercise.rest || getState().settings.restTimer, (seconds) => {
        setSessionExerciseRest(index, seconds);
        toast(`Rest set to ${seconds}s.`);
      });
      return;
    }

    const menu = target.closest('[data-ex-menu]');
    if (menu) {
      openExerciseMenu(Number(menu.dataset.exMenu));
      return;
    }

    const unskip = target.closest('[data-unskip]');
    if (unskip) {
      skipSessionExercise(Number(unskip.dataset.unskip));
      return;
    }

    if (target.closest('[data-add-exercise]')) {
      openExercisePicker({
        title: 'Add exercise',
        subtitle: 'Search your library or type a new name.',
        onPick({ name, muscle }) {
          addSessionExercise({ name, muscle });
          toast(`${name} added.`);
        },
      });
      return;
    }

    if (target.closest('[data-exit]')) {
      openExitSheet();
      return;
    }

    if (target.closest('[data-session-menu]')) {
      openSessionMenu();
      return;
    }

    if (target.closest('[data-finish]')) {
      finishWorkoutFlow();
    }
  };

  view.oninput = (event) => {
    const input = event.target.closest('[data-set-field]');
    if (input) pending.set(input.dataset.setField, input.value);
  };

  view.onchange = (event) => {
    const input = event.target.closest('[data-set-field]');
    if (input) {
      commitField(input, getState());
      return;
    }
    const notes = event.target.closest('[data-session-notes]');
    if (notes) setSessionNotes(notes.value);
  };

  view.onpointerdown = (event) => {
    const handle = event.target.closest('[data-drag]');
    if (!handle) return;
    const card = handle.closest('[data-ex-card]');
    if (!card) return;
    drag = {
      index: Number(card.dataset.exCard),
      startY: event.clientY,
      el: card,
      target: Number(card.dataset.exCard),
      pointerId: event.pointerId,
    };
    card.classList.add('drag-active');
    card.style.transform = 'scale(1.01)';
    try {
      handle.setPointerCapture(event.pointerId);
    } catch {
      /* ignore */
    }
    if (event.cancelable) event.preventDefault();
  };

  view.onpointermove = (event) => {
    if (!drag) return;
    const delta = event.clientY - drag.startY;
    drag.el.style.transform = `translateY(${delta}px) scale(1.01)`;
    const cards = [...view.querySelectorAll('[data-ex-card]')];
    // the dragged card follows the pointer, so it must not win the hit test
    const hit = cards.find((card) => {
      if (Number(card.dataset.exCard) === drag.index) return false;
      const rect = card.getBoundingClientRect();
      return event.clientY >= rect.top && event.clientY <= rect.bottom;
    });
    if (hit) drag.target = Number(hit.dataset.exCard);
  };

  const endDrag = () => {
    if (!drag) return;
    const { index, target, el } = drag;
    el.classList.remove('drag-active');
    el.style.transform = '';
    drag = null;
    if (Number.isInteger(target) && target !== index) moveSessionExercise(index, target);
  };

  view.onpointerup = endDrag;
  view.onpointercancel = endDrag;
}

export function renderSession(view, state) {
  if (!state.session) {
    navigate('home');
    return;
  }
  bind(view);
  paint(view);
  keepAwake();

  if (ticker) clearInterval(ticker);
  ticker = window.setInterval(() => {
    const session = getState().session;
    const el = view.querySelector('[data-session-duration]');
    if (el && session) el.textContent = clockSeconds(durationOf(session));
    if (!session) {
      clearInterval(ticker);
      ticker = null;
    }
  }, 1000);
}
