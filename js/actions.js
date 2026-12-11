// Every mutation lives here. Views call these; each one persists and re-renders.
import {
  getState,
  update,
  updateSilently,
  replaceState,
  createDefaultState,
  loadPhotos,
  savePhotos,
  uid,
  starterSplit,
  MUSCLES,
  MEASURE_FIELDS,
} from './store.js?v=4';
import { isValidKey, todayKey } from './date.js?v=4';
import { planForDate, previousPerformance, activeSplit } from './selectors.js?v=4';

const cleanName = (value, max = 80) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const cleanNote = (value, max = 600) => String(value ?? '').trim().slice(0, max);
const clampInt = (value, min, max, fallback) => {
  const n = Number.parseInt(value, 10);
  if (Number.isNaN(n)) return fallback;
  return Math.min(max, Math.max(min, n));
};
const clampNum = (value, min, max, fallback) => {
  const n = Number.parseFloat(String(value).replace(',', '.'));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n * 100) / 100));
};
const cleanReps = (value) => cleanName(value, 24) || '10';
const cleanMuscle = (value) => (MUSCLES.includes(value) ? value : 'Full body');

const findSplit = (state, id) => state.splits.find((split) => split.id === id) || null;
const sessionExercises = (state) => state.session?.exercises || [];

function freshSets(count, weight = 0, reps = 0) {
  return Array.from({ length: Math.max(1, count) }, () => ({ weight, reps, done: false }));
}

// ---------------------------------------------------------------- settings

export function setSettings(patch) {
  if (!patch || typeof patch !== 'object') return false;
  return update((state) => {
    const next = { ...state.settings, ...patch };
    state.settings = {
      ...state.settings,
      ...('name' in patch ? { name: cleanName(patch.name, 40) || state.settings.name } : {}),
      ...('units' in patch ? { units: patch.units === 'lb' ? 'lb' : 'kg' } : {}),
      ...('theme' in patch && ['system', 'light', 'dark'].includes(patch.theme) ? { theme: patch.theme } : {}),
      ...('accent' in patch && /^#[0-9a-fA-F]{6}$/.test(patch.accent) ? { accent: patch.accent.toLowerCase() } : {}),
      ...('button' in patch && /^#[0-9a-fA-F]{6}$/.test(patch.button) ? { button: patch.button.toLowerCase() } : {}),
      ...('goal' in patch ? { goal: cleanName(patch.goal, 40) } : {}),
      ...('customGoal' in patch ? { customGoal: cleanName(patch.customGoal, 80) } : {}),
      ...('greeting' in patch ? { greeting: cleanName(patch.greeting, 40) } : {}),
      ...('weeklyGoal' in patch ? { weeklyGoal: clampInt(patch.weeklyGoal, 1, 7, state.settings.weeklyGoal) } : {}),
      ...('defaultSets' in patch ? { defaultSets: clampInt(patch.defaultSets, 1, 20, state.settings.defaultSets) } : {}),
      ...('defaultReps' in patch ? { defaultReps: cleanReps(patch.defaultReps) } : {}),
      ...('restTimer' in patch ? { restTimer: clampInt(patch.restTimer, 0, 600, 90) } : {}),
      ...('workoutReminder' in patch ? { workoutReminder: patch.workoutReminder } : {}),
      ...('workoutReminderEnabled' in patch ? { workoutReminderEnabled: Boolean(patch.workoutReminderEnabled) } : {}),
      ...('avatar' in patch ? { avatar: typeof patch.avatar === 'string' ? patch.avatar : null } : {}),
    };
    return Boolean(next);
  });
}

export function resetAllData() {
  replaceState(createDefaultState());
}

export function resetHistory() {
  return update((state) => {
    state.logs = { workouts: {}, habits: {}, bodyweight: {}, measurements: {} };
    state.session = null;
  });
}

// ---------------------------------------------------------------- splits

export function setActiveSplit(id) {
  return update((state) => {
    if (!findSplit(state, id)) return false;
    state.activeSplitId = id;
    if (state.session) state.session = null;
  });
}

export function createSplit(name) {
  return update((state) => {
    const split = starterSplit(cleanName(name, 60) || 'New split');
    // the first program gets a starter plan; later ones start empty so the
    // user builds their own week (or duplicates an existing program)
    if (state.splits.length) {
      split.week = split.week.map((day) => ({ ...day, name: 'Rest day', rest: true, notes: '', exercises: [] }));
    }
    state.splits.push(split);
    state.activeSplitId = split.id;
  });
}

export function duplicateSplit(id) {
  return update((state) => {
    const split = findSplit(state, id);
    if (!split) return false;
    const copy = JSON.parse(JSON.stringify(split));
    copy.id = uid('split');
    copy.name = `${split.name} copy`.slice(0, 60);
    copy.createdAt = todayKey();
    copy.week.forEach((day) => {
      day.id = uid('day');
      day.exercises.forEach((exercise) => {
        exercise.id = uid('ex');
      });
    });
    state.splits.push(copy);
    state.activeSplitId = copy.id;
  });
}

export function renameSplit(id, name) {
  const clean = cleanName(name, 60);
  if (!clean) return false;
  return update((state) => {
    const split = findSplit(state, id);
    if (!split) return false;
    split.name = clean;
  });
}

export function deleteSplit(id) {
  return update((state) => {
    if (state.splits.length <= 1) return false;
    state.splits = state.splits.filter((split) => split.id !== id);
    if (state.activeSplitId === id) state.activeSplitId = state.splits[0].id;
    if (state.session?.splitId === id) state.session = null;
  });
}

export function updateDay(splitId, weekday, patch) {
  return update((state) => {
    const day = findSplit(state, splitId)?.week?.[weekday];
    if (!day) return false;
    if (typeof patch.name === 'string') {
      const clean = cleanName(patch.name, 60);
      if (clean) day.name = clean;
    }
    if (typeof patch.notes === 'string') day.notes = cleanNote(patch.notes);
    if (typeof patch.rest === 'boolean') {
      day.rest = patch.rest;
      if (patch.rest) day.exercises = [];
      else if (!day.exercises.length) day.name = day.name === 'Rest day' ? 'Workout' : day.name;
    }
  });
}

export function addDayExercise(
  splitId,
  weekday,
  { name, muscle = 'Full body', sets = 3, reps = '10', rest = 90, targetWeight = 0 } = {}
) {
  const clean = cleanName(name, 80);
  if (!clean) return false;
  return update((state) => {
    const day = findSplit(state, splitId)?.week?.[weekday];
    if (!day) return false;
    if (day.rest) {
      day.rest = false;
      if (!day.name || day.name === 'Rest day') day.name = 'Workout';
    }
    day.exercises.push({
      id: uid('ex'),
      name: clean,
      muscle: cleanMuscle(muscle),
      sets: clampInt(sets, 1, 20, 3),
      reps: cleanReps(reps),
      rest: clampInt(rest, 0, 600, 90),
      targetWeight: clampNum(targetWeight, 0, 2000, 0),
      note: '',
    });
  });
}

export function updateDayExercise(splitId, weekday, exerciseId, patch) {
  return update((state) => {
    const day = findSplit(state, splitId)?.week?.[weekday];
    const exercise = day?.exercises.find((ex) => ex.id === exerciseId);
    if (!exercise) return false;
    if (typeof patch.name === 'string') {
      const clean = cleanName(patch.name, 80);
      if (!clean) return false;
      exercise.name = clean;
    }
    if ('muscle' in patch) exercise.muscle = cleanMuscle(patch.muscle);
    if ('sets' in patch) exercise.sets = clampInt(patch.sets, 1, 20, exercise.sets);
    if ('reps' in patch) exercise.reps = cleanReps(patch.reps);
    if ('rest' in patch) exercise.rest = clampInt(patch.rest, 0, 600, 90);
    if ('targetWeight' in patch) exercise.targetWeight = clampNum(patch.targetWeight, 0, 2000, 0);
    if (typeof patch.note === 'string') exercise.note = cleanNote(patch.note, 400);
  });
}

export function removeDayExercise(splitId, weekday, exerciseId) {
  return update((state) => {
    const day = findSplit(state, splitId)?.week?.[weekday];
    if (!day) return false;
    day.exercises = day.exercises.filter((ex) => ex.id !== exerciseId);
  });
}

export function moveDayExercise(splitId, weekday, fromIndex, toIndex) {
  return update((state) => {
    const day = findSplit(state, splitId)?.week?.[weekday];
    if (!day) return false;
    const list = day.exercises;
    if (fromIndex < 0 || fromIndex >= list.length || toIndex < 0 || toIndex >= list.length) return false;
    const [item] = list.splice(fromIndex, 1);
    list.splice(toIndex, 0, item);
  });
}

/** Copy one day's workout onto another weekday (duplicate workout). */
export function copyDayToWeekday(splitId, fromWeekday, toWeekday) {
  return update((state) => {
    const split = findSplit(state, splitId);
    if (!split || fromWeekday === toWeekday) return false;
    const source = split.week[fromWeekday];
    const target = split.week[toWeekday];
    if (!source || !target) return false;
    target.name = source.rest ? 'Rest day' : `${source.name}`.slice(0, 60);
    target.rest = source.rest;
    target.notes = source.notes || '';
    target.exercises = source.exercises.map((exercise) => ({ ...exercise, id: uid('ex') }));
  });
}

// ---------------------------------------------------------------- library

export function addLibraryExercise({ name, muscle = 'Full body', equipment = 'Other', alternative = '' } = {}) {
  const clean = cleanName(name, 80);
  if (!clean) return false;
  return update((state) => {
    state.library.push({
      id: uid('lib'),
      name: clean,
      muscle: cleanMuscle(muscle),
      equipment: cleanName(equipment, 24) || 'Other',
      alternative: cleanName(alternative, 80),
    });
  });
}

export function updateLibraryExercise(id, patch) {
  return update((state) => {
    const entry = state.library.find((item) => item.id === id);
    if (!entry) return false;
    if (typeof patch.name === 'string') {
      const clean = cleanName(patch.name, 80);
      if (!clean) return false;
      entry.name = clean;
    }
    if ('muscle' in patch) entry.muscle = cleanMuscle(patch.muscle);
    if ('equipment' in patch) entry.equipment = cleanName(patch.equipment, 24) || 'Other';
    if ('alternative' in patch) entry.alternative = cleanName(patch.alternative, 80);
  });
}

export function removeLibraryExercise(id) {
  return update((state) => {
    const before = state.library.length;
    state.library = state.library.filter((entry) => entry.id !== id);
    return state.library.length !== before;
  });
}

// ---------------------------------------------------------------- workout session

export function startWorkout({ key = todayKey() } = {}) {
  const state = getState();
  if (state.session) return false;
  // a workout starts today; past days stay history
  const dateKeyValue = isValidKey(key) && key <= todayKey() ? key : todayKey();
  const plan = planForDate(state, dateKeyValue);
  if (plan.rest) return false;

  return update((draft) => {
    const previous = new Map();
    const exercises = plan.exercises.map((exercise) => {
      const prev = previousPerformance(draft, exercise.name, dateKeyValue);
      previous.set(exercise.name, prev);
      const reference = prev?.best;
      // a target weight in the plan wins over last session's top set
      const target = Number(exercise.targetWeight) || 0;
      const weight = target > 0 ? target : reference?.weight || 0;
      const reps = reference?.reps || Number(String(exercise.reps).match(/\d+/)?.[0] || 0);
      return {
        id: uid('ex'),
        name: exercise.name,
        muscle: exercise.muscle,
        note: exercise.note || '',
        rest: exercise.rest || draft.settings.restTimer || 90,
        superset: Number(exercise.superset) || 0,
        sets: freshSets(exercise.sets, weight, reps),
      };
    });
    draft.session = {
      date: dateKeyValue,
      name: plan.name,
      splitId: plan.splitId,
      dayId: plan.dayId,
      startedAt: new Date().toISOString(),
      notes: plan.notes || '',
      exercises,
    };
  });
}

export function startEmptyWorkout(name = 'Workout') {
  if (getState().session) return false;
  return update((state) => {
    state.session = {
      date: todayKey(),
      name: cleanName(name, 60) || 'Workout',
      splitId: activeSplit(state)?.id || null,
      dayId: null,
      startedAt: new Date().toISOString(),
      notes: '',
      exercises: [],
    };
  });
}

export function renameSession(name) {
  const clean = cleanName(name, 60);
  if (!clean) return false;
  return update((state) => {
    if (!state.session) return false;
    state.session.name = clean;
  });
}

export function setSessionNotes(notes) {
  return update((state) => {
    if (!state.session) return false;
    state.session.notes = cleanNote(notes);
  });
}

/** Mark a set as a drop set: same movement, less weight, no rest. */
export function toggleDropSet(index, setIndex) {
  return update((state) => {
    const set = sessionExercises(state)[index]?.sets?.[setIndex];
    if (!set) return false;
    set.drop = !set.drop;
  });
}

/** Weight and reps only. No re-render, so the keyboard and caret stay put. */
export function saveSetValues(index, setIndex, patch = {}) {
  return updateSilently((state) => {
    const set = sessionExercises(state)[index]?.sets?.[setIndex];
    if (!set) return false;
    if ('weight' in patch) set.weight = clampNum(patch.weight, 0, 2000, 0);
    if ('reps' in patch) set.reps = Math.round(clampNum(patch.reps, 0, 500, 0));
  });
}

export function toggleSet(index, setIndex) {
  return update((state) => {
    const set = sessionExercises(state)[index]?.sets?.[setIndex];
    if (!set) return false;
    set.done = !set.done;
    if (!set.done) return;
    if (!set.reps) set.reps = 1;
  });
}

export function addSet(index) {
  return update((state) => {
    const exercise = sessionExercises(state)[index];
    if (!exercise) return false;
    const last = exercise.sets[exercise.sets.length - 1];
    exercise.sets.push({ weight: last?.weight || 0, reps: last?.reps || 0, done: false, drop: false });
  });
}

export function removeSet(index, setIndex) {
  return update((state) => {
    const exercise = sessionExercises(state)[index];
    if (!exercise || exercise.sets.length <= 1) return false;
    exercise.sets.splice(setIndex, 1);
  });
}

export function addSessionExercise({ name, muscle = 'Full body', sets, reps, rest } = {}) {
  const clean = cleanName(name, 80);
  if (!clean) return false;
  return update((state) => {
    if (!state.session) return false;
    const prev = previousPerformance(state, clean, todayKey());
    const count = clampInt(sets ?? state.settings.defaultSets, 1, 20, 3);
    const repTarget = Math.round(Number(String(reps ?? state.settings.defaultReps).match(/\d+/)?.[0] || 10));
    state.session.exercises.push({
      id: uid('ex'),
      name: clean,
      muscle: cleanMuscle(muscle),
      note: '',
      rest: clampInt(rest ?? state.settings.restTimer, 0, 600, 90),
      superset: 0,
      sets: Array.from({ length: count }, () => ({
        weight: prev?.best?.weight || 0,
        reps: prev?.best?.reps || repTarget,
        done: false,
      })),
    });
  });
}

export function replaceSessionExercise(index, { name, muscle } = {}) {
  const clean = cleanName(name, 80);
  if (!clean) return false;
  return update((state) => {
    const exercise = sessionExercises(state)[index];
    if (!exercise) return false;
    const prev = previousPerformance(state, clean, todayKey());
    exercise.name = clean;
    if (muscle) exercise.muscle = cleanMuscle(muscle);
    if (prev?.best) {
      exercise.sets = exercise.sets.map((set) =>
        set.done ? set : { ...set, weight: prev.best.weight || set.weight, reps: prev.best.reps || set.reps }
      );
    }
  });
}

export function skipSessionExercise(index) {
  return update((state) => {
    const exercise = sessionExercises(state)[index];
    if (!exercise) return false;
    exercise.skipped = !exercise.skipped;
    if (exercise.skipped) exercise.sets.forEach((set) => (set.done = false));
  });
}

export function removeSessionExercise(index) {
  return update((state) => {
    if (!state.session) return false;
    if (index < 0 || index >= state.session.exercises.length) return false;
    state.session.exercises.splice(index, 1);
  });
}

export function moveSessionExercise(fromIndex, toIndex) {
  return update((state) => {
    if (!state.session) return false;
    const list = state.session.exercises;
    if (fromIndex < 0 || fromIndex >= list.length || toIndex < 0 || toIndex >= list.length) return false;
    const [item] = list.splice(fromIndex, 1);
    list.splice(toIndex, 0, item);
  });
}

/** Link an exercise and the next one into a superset (same group number). */
export function linkSuperset(index) {
  return update((state) => {
    const list = sessionExercises(state);
    const first = list[index];
    const second = list[index + 1];
    if (!first || !second) return false;
    const used = list.map((exercise) => Number(exercise.superset) || 0);
    let group = 1;
    while (used.includes(group) && group < 9) group += 1;
    first.superset = group;
    second.superset = group;
  });
}

export function unlinkSuperset(index) {
  return update((state) => {
    const list = sessionExercises(state);
    const exercise = list[index];
    if (!exercise) return false;
    const group = Number(exercise.superset) || 0;
    if (!group) return false;
    exercise.superset = 0;
    // a group needs two exercises; a lone member goes back to normal training
    const rest = list.filter((entry) => (Number(entry.superset) || 0) === group);
    if (rest.length < 2) rest.forEach((entry) => (entry.superset = 0));
  });
}

export function setSessionExerciseRest(index, seconds) {
  const value = clampInt(seconds, 0, 600, 90);
  return update((state) => {
    const exercise = sessionExercises(state)[index];
    if (!exercise) return false;
    exercise.rest = value;
  });
}

export function setSessionExerciseNote(index, note) {
  return update((state) => {
    const exercise = sessionExercises(state)[index];
    if (!exercise) return false;
    exercise.note = cleanNote(note, 400);
  });
}

/** Save the session into history. Returns false when nothing was completed. */
export function finishWorkout() {
  const state = getState();
  const session = state.session;
  if (!session) return false;
  const doneSets = session.exercises.reduce(
    (sum, exercise) => sum + (exercise.sets || []).filter((set) => set.done).length,
    0
  );
  if (!doneSets) return false;
  return update((draft) => {
    const live = draft.session;
    if (!live) return false;
    const finishedAt = new Date();
    const started = new Date(live.startedAt);
    const durationSec = Number.isFinite(started.getTime())
      ? Math.max(0, Math.min(86400, Math.round((finishedAt - started) / 1000)))
      : 0;
    draft.logs.workouts[live.date] = {
      id: uid('w'),
      date: live.date,
      name: live.name,
      splitId: live.splitId,
      dayId: live.dayId,
      notes: cleanNote(live.notes),
      startedAt: live.startedAt,
      finishedAt: finishedAt.toISOString(),
      durationSec,
      exercises: live.exercises
        .filter((exercise) => (exercise.sets || []).some((set) => set.done))
        .map((exercise) => ({
          id: uid('ex'),
          name: exercise.name,
          muscle: exercise.muscle || 'Full body',
          note: cleanNote(exercise.note, 400),
          rest: exercise.rest || 90,
          sets: exercise.sets
            .filter((set) => set.done)
            .map((set) => ({
              weight: set.weight || 0,
              reps: set.reps || 0,
              done: true,
              drop: Boolean(set.drop),
            })),
        })),
    };
    draft.session = null;
  });
}

export function discardWorkout() {
  return update((state) => {
    if (!state.session) return false;
    state.session = null;
  });
}

// ---------------------------------------------------------------- history

export function saveWorkoutNotes(key, notes) {
  if (!isValidKey(key)) return false;
  return update((state) => {
    const log = state.logs.workouts[key];
    if (!log) return false;
    log.notes = cleanNote(notes);
  });
}

export function deleteWorkout(key) {
  return update((state) => {
    if (!state.logs.workouts[key]) return false;
    delete state.logs.workouts[key];
  });
}

// ---------------------------------------------------------------- habits

export function addHabit({
  name,
  icon = 'target',
  target = 1,
  unit = '',
  step = 1,
  days = [0, 1, 2, 3, 4, 5, 6],
  time = '',
} = {}) {
  const clean = cleanName(name, 60);
  if (!clean) return false;
  return update((state) => {
    state.habits.push({
      id: uid('h'),
      name: clean,
      icon,
      target: clampNum(target, 0.1, 100000, 1),
      unit: cleanName(unit, 8),
      step: clampNum(step, 0.1, 10000, 1),
      days: [...new Set(days)].filter((day) => day >= 0 && day <= 6).sort((a, b) => a - b),
      time,
      enabled: true,
      createdAt: todayKey(),
    });
  });
}

export function updateHabit(id, patch) {
  return update((state) => {
    const habit = state.habits.find((entry) => entry.id === id);
    if (!habit) return false;
    if (typeof patch.name === 'string') {
      const clean = cleanName(patch.name, 60);
      if (!clean) return false;
      habit.name = clean;
    }
    if ('icon' in patch) habit.icon = patch.icon;
    if ('target' in patch) habit.target = clampNum(patch.target, 0.1, 100000, habit.target);
    if ('unit' in patch) habit.unit = cleanName(patch.unit, 8);
    if ('step' in patch) habit.step = clampNum(patch.step, 0.1, 10000, habit.step);
    if ('time' in patch) habit.time = patch.time;
    if ('enabled' in patch) habit.enabled = Boolean(patch.enabled);
    if ('days' in patch) {
      const days = [...new Set(patch.days)].filter((day) => day >= 0 && day <= 6).sort((a, b) => a - b);
      if (days.length) habit.days = days;
    }
  });
}

export function removeHabit(id) {
  return update((state) => {
    const before = state.habits.length;
    state.habits = state.habits.filter((habit) => habit.id !== id);
    if (state.habits.length === before) return false;
    for (const [key, values] of Object.entries(state.logs.habits)) {
      if (!values || !(id in values)) continue;
      delete values[id];
      if (!Object.keys(values).length) delete state.logs.habits[key];
    }
  });
}

export function setHabitValue(key, habitId, value) {
  if (!isValidKey(key) || key > todayKey()) return false;
  const clean = clampNum(value, 0, 1000000, 0);
  return update((state) => {
    if (!state.habits.some((habit) => habit.id === habitId)) return false;
    const dayLog = { ...(state.logs.habits[key] || {}) };
    if (clean > 0) dayLog[habitId] = clean;
    else delete dayLog[habitId];
    if (Object.keys(dayLog).length) state.logs.habits[key] = dayLog;
    else delete state.logs.habits[key];
  });
}

export function adjustHabit(key, habitId, delta) {
  const state = getState();
  const habit = state.habits.find((entry) => entry.id === habitId);
  if (!habit) return false;
  const current = Number(state.logs.habits[key]?.[habitId]) || 0;
  const cap = Math.max(Number(habit.target) || 1, 1) * 3;
  const next = Math.min(cap, Math.max(0, Math.round((current + delta) * 100) / 100));
  return setHabitValue(key, habitId, next);
}

export function toggleHabit(key, habitId) {
  const state = getState();
  const habit = state.habits.find((entry) => entry.id === habitId);
  if (!habit) return false;
  const done = Number(state.logs.habits[key]?.[habitId]) || 0;
  return setHabitValue(key, habitId, done >= habit.target ? 0 : habit.target);
}

// ---------------------------------------------------------------- bodyweight

export function setBodyweight(key, kg) {
  if (!isValidKey(key) || key > todayKey()) return false;
  const clean = clampNum(kg, 20, 500, 0);
  return update((state) => {
    if (clean > 0) state.logs.bodyweight[key] = clean;
    else delete state.logs.bodyweight[key];
  });
}

export function removeBodyweight(key) {
  return update((state) => {
    if (!state.logs.bodyweight[key]) return false;
    delete state.logs.bodyweight[key];
  });
}

// ---------------------------------------------------------------- measurements

export function setMeasurements(key, patch = {}) {
  if (!isValidKey(key) || key > todayKey() || !patch || typeof patch !== 'object') return false;
  return update((state) => {
    const values = { ...(state.logs.measurements[key] || {}) };
    for (const field of MEASURE_FIELDS) {
      if (!(field in patch)) continue;
      const raw = Number(String(patch[field]).replace(',', '.'));
      if (!Number.isFinite(raw) || raw <= 0) {
        delete values[field];
        continue;
      }
      values[field] = clampNum(raw, 5, 300, raw);
    }
    if (Object.keys(values).length) state.logs.measurements[key] = values;
    else delete state.logs.measurements[key];
  });
}

export function removeMeasurements(key) {
  return update((state) => {
    if (!state.logs.measurements[key]) return false;
    delete state.logs.measurements[key];
  });
}

// ---------------------------------------------------------------- photos

export function addPhoto({ data } = {}) {
  if (typeof data !== 'string' || !data.startsWith('data:image/')) return false;
  const photos = loadPhotos();
  if (photos.length >= 40) return false;
  const next = [{ id: uid('photo'), date: todayKey(), note: '', data }, ...photos];
  if (!savePhotos(next)) return false;
  window.dispatchEvent(new Event('reps:render'));
  return true;
}

export function removePhoto(id) {
  const photos = loadPhotos();
  const next = photos.filter((photo) => photo.id !== id);
  if (next.length === photos.length) return false;
  if (!savePhotos(next)) return false;
  window.dispatchEvent(new Event('reps:render'));
  return true;
}
