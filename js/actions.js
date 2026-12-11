// Every mutation lives here. Views call these; each one persists and re-renders.
import { getState, update, uid, createProfile, createDefaultState, replaceState } from './store.js';
import { isValidKey, todayKey } from './date.js';
import { dayPlan } from './selectors.js';

const profileOf = (state, id) => {
  const profile = state.profiles[id];
  if (!profile) throw new Error(`Unknown profile: ${id}`);
  return profile;
};

const cleanName = (value, max = 80) => String(value ?? '').trim().slice(0, max);
const cleanNote = (value, max = 600) => String(value ?? '').trim().slice(0, max);
const clampSets = (value) => Math.min(20, Math.max(1, Number.parseInt(value, 10) || 3));

function syncLog(profile, key) {
  const plan = dayPlan(profile, key);
  const existing = profile.logs.workouts[key];
  // never delete logged work: a rest day just stops showing a checklist
  if (plan.rest) return null;
  if (existing) {
    // a past day is history and must not change
    if (key < todayKey() && existing.exercises.length && existing.exercises.every((ex) => ex.done)) {
      return existing;
    }
    existing.name = plan.name;
    existing.date = key;
    const previous = new Map(existing.exercises.map((ex) => [ex.id, ex]));
    const next = plan.exercises.map((ex) => {
      const old = previous.get(ex.id);
      return {
        id: ex.id,
        name: ex.name,
        sets: ex.sets,
        reps: ex.reps,
        note: old ? old.note : ex.note || '',
        weight: old?.weight || '',
        done: Boolean(old?.done),
      };
    });
    // keep exercises that hold real log data but are no longer in the plan
    for (const old of existing.exercises) {
      if (plan.exercises.some((ex) => ex.id === old.id)) continue;
      if (old.done || old.weight || old.note) next.push({ ...old });
    }
    existing.exercises = next;
    existing.updatedAt = new Date().toISOString();
    return existing;
  }
  const log = {
    date: key,
    name: plan.name,
    notes: plan.notes || '',
    exercises: plan.exercises.map((ex) => ({
      id: ex.id,
      name: ex.name,
      sets: ex.sets,
      reps: ex.reps,
      note: ex.note || '',
      weight: '',
      done: false,
    })),
    updatedAt: new Date().toISOString(),
  };
  profile.logs.workouts[key] = log;
  return log;
}

// ---------------------------------------------------------------- profile

export function setActiveProfile(id) {
  if (!getState().profiles[id]) return;
  update((state) => {
    state.activeProfile = id;
  });
}

export function renameProfile(id, name) {
  const clean = cleanName(name, 40);
  if (!clean) return false;
  return update((state) => {
    profileOf(state, id).name = clean;
  });
}

// ---------------------------------------------------------------- plan

export function updateDay(id, weekday, patch) {
  return update((state) => {
    const profile = profileOf(state, id);
    const day = profile.schedule[weekday];
    if (!day) return false;
    if (typeof patch.name === 'string') day.name = cleanName(patch.name, 60) || day.name;
    if (typeof patch.notes === 'string') day.notes = cleanNote(patch.notes);
    if (typeof patch.rest === 'boolean') {
      day.rest = patch.rest;
      if (patch.rest) {
        day.exercises = [];
        day.name = day.name && day.name !== 'Workout' ? day.name : 'Rest day';
      } else {
        if (!day.name || day.name === 'Rest day') day.name = 'Workout';
      }
    }
  });
}

export function addExercise(id, weekday, { name, sets = 3, reps = '10', note = '' } = {}) {
  const clean = cleanName(name);
  if (!clean) return false;
  return update((state) => {
    const profile = profileOf(state, id);
    const day = profile.schedule[weekday];
    if (!day) return false;
    if (day.rest) {
      day.rest = false;
      if (!day.name || day.name === 'Rest day') day.name = 'Workout';
    }
    day.exercises.push({
      id: uid('ex'),
      name: clean,
      sets: clampSets(sets),
      reps: cleanName(reps, 24) || '10',
      note: cleanNote(note, 400),
    });
  });
}

export function updateExercise(id, weekday, exerciseId, patch) {
  return update((state) => {
    const day = profileOf(state, id).schedule[weekday];
    const exercise = day?.exercises.find((ex) => ex.id === exerciseId);
    if (!exercise) return false;
    if (typeof patch.name === 'string') {
      const clean = cleanName(patch.name);
      if (!clean) return false;
      exercise.name = clean;
    }
    if (patch.sets !== undefined) exercise.sets = clampSets(patch.sets);
    if (typeof patch.reps === 'string') exercise.reps = cleanName(patch.reps, 24) || '10';
    if (typeof patch.note === 'string') exercise.note = cleanNote(patch.note, 400);
  });
}

export function removeExercise(id, weekday, exerciseId) {
  return update((state) => {
    const day = profileOf(state, id).schedule[weekday];
    if (!day) return false;
    day.exercises = day.exercises.filter((ex) => ex.id !== exerciseId);
  });
}

export function moveExercise(id, weekday, exerciseId, direction) {
  return update((state) => {
    const day = profileOf(state, id).schedule[weekday];
    if (!day) return false;
    const index = day.exercises.findIndex((ex) => ex.id === exerciseId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= day.exercises.length) return false;
    const [item] = day.exercises.splice(index, 1);
    day.exercises.splice(target, 0, item);
  });
}

/** Swap the workout of two weekdays (a simple reschedule of the weekly plan). */
export function swapWeekdays(id, fromWeekday, toWeekday) {
  if (fromWeekday === toWeekday) return false;
  return update((state) => {
    const profile = profileOf(state, id);
    const a = profile.schedule[fromWeekday];
    const b = profile.schedule[toWeekday];
    if (!a || !b) return false;
    profile.schedule[fromWeekday] = b;
    profile.schedule[toWeekday] = a;
  });
}

// ---------------------------------------------------------------- workout log

export function toggleExerciseDone(id, dateKeyValue, exerciseId) {
  if (!isValidKey(dateKeyValue) || dateKeyValue > todayKey()) return false;
  return update((state) => {
    const profile = profileOf(state, id);
    const log = syncLog(profile, dateKeyValue);
    const exercise = log?.exercises.find((ex) => ex.id === exerciseId);
    if (!exercise) return false;
    exercise.done = !exercise.done;
    log.updatedAt = new Date().toISOString();
  });
}

export function setExerciseWeight(id, dateKeyValue, exerciseId, value) {
  if (!isValidKey(dateKeyValue) || dateKeyValue > todayKey()) return false;
  const clean = String(value ?? '').replace(/[^\d.,]/g, '').slice(0, 10).replace(',', '.');
  return update((state) => {
    const log = syncLog(profileOf(state, id), dateKeyValue);
    const exercise = log?.exercises.find((ex) => ex.id === exerciseId);
    if (!exercise) return false;
    exercise.weight = clean;
    log.updatedAt = new Date().toISOString();
  });
}

export function setExerciseNote(id, dateKeyValue, exerciseId, note) {
  if (!isValidKey(dateKeyValue)) return false;
  return update((state) => {
    const log = syncLog(profileOf(state, id), dateKeyValue);
    const exercise = log?.exercises.find((ex) => ex.id === exerciseId);
    if (!exercise) return false;
    exercise.note = cleanNote(note, 400);
    log.updatedAt = new Date().toISOString();
  });
}

export function setWorkoutNotes(id, dateKeyValue, notes) {
  if (!isValidKey(dateKeyValue)) return false;
  return update((state) => {
    const log = syncLog(profileOf(state, id), dateKeyValue);
    if (!log) return false;
    log.notes = cleanNote(notes, 600);
    log.updatedAt = new Date().toISOString();
  });
}

export function completeWorkout(id, dateKeyValue) {
  if (!isValidKey(dateKeyValue) || dateKeyValue > todayKey()) return false;
  return update((state) => {
    const log = syncLog(profileOf(state, id), dateKeyValue);
    if (!log || !log.exercises.length) return false;
    log.exercises.forEach((exercise) => {
      exercise.done = true;
    });
    log.updatedAt = new Date().toISOString();
  });
}

export function clearWorkoutChecks(id, dateKeyValue) {
  if (!isValidKey(dateKeyValue)) return false;
  return update((state) => {
    const log = syncLog(profileOf(state, id), dateKeyValue);
    if (!log) return false;
    log.exercises.forEach((exercise) => {
      exercise.done = false;
    });
    log.updatedAt = new Date().toISOString();
  });
}

export function deleteWorkoutHistoryEntry(id, dateKeyValue) {
  return update((state) => {
    const profile = profileOf(state, id);
    if (!profile.logs.workouts[dateKeyValue]) return false;
    delete profile.logs.workouts[dateKeyValue];
  });
}

// ---------------------------------------------------------------- habits

export function addHabit(id, { name, days } = {}) {
  const clean = cleanName(name, 60);
  if (!clean) return false;
  return update((state) => {
    const profile = profileOf(state, id);
    const chosen = Array.isArray(days) && days.length ? days : [0, 1, 2, 3, 4, 5, 6];
    profile.habits.push({
      id: uid('h'),
      name: clean,
      days: [...new Set(chosen)].sort((a, b) => a - b),
      createdAt: todayKey(),
    });
  });
}

export function updateHabit(id, habitId, patch) {
  return update((state) => {
    const habit = profileOf(state, id).habits.find((h) => h.id === habitId);
    if (!habit) return false;
    if (typeof patch.name === 'string') {
      const clean = cleanName(patch.name, 60);
      if (!clean) return false;
      habit.name = clean;
    }
    if (Array.isArray(patch.days)) {
      const days = [...new Set(patch.days)].filter((d) => d >= 0 && d <= 6).sort((a, b) => a - b);
      if (!days.length) return false;
      habit.days = days;
    }
  });
}

export function removeHabit(id, habitId) {
  return update((state) => {
    const profile = profileOf(state, id);
    if (!profile.habits.some((h) => h.id === habitId)) return false;
    profile.habits = profile.habits.filter((h) => h.id !== habitId);
    for (const [key, ids] of Object.entries(profile.logs.habits)) {
      const next = ids.filter((value) => value !== habitId);
      if (next.length) profile.logs.habits[key] = next;
      else delete profile.logs.habits[key];
    }
  });
}

export function toggleHabit(id, dateKeyValue, habitId) {
  if (!isValidKey(dateKeyValue) || dateKeyValue > todayKey()) return false;
  return update((state) => {
    const profile = profileOf(state, id);
    if (!profile.habits.some((h) => h.id === habitId)) return false;
    const current = profile.logs.habits[dateKeyValue] || [];
    const next = current.includes(habitId)
      ? current.filter((value) => value !== habitId)
      : [...current, habitId];
    if (next.length) profile.logs.habits[dateKeyValue] = next;
    else delete profile.logs.habits[dateKeyValue];
  });
}

// ---------------------------------------------------------------- creatine

export function setCreatineEnabled(id, enabled) {
  return update((state) => {
    const profile = profileOf(state, id);
    profile.creatine.enabled = Boolean(enabled);
    if (enabled && !profile.creatine.enabledSince) profile.creatine.enabledSince = todayKey();
  });
}

export function setCreatineTime(id, time) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time || '')) return false;
  return update((state) => {
    profileOf(state, id).creatine.time = time;
  });
}

export function setCreatineTaken(id, dateKeyValue, taken) {
  if (!isValidKey(dateKeyValue) || dateKeyValue > todayKey()) return false;
  return update((state) => {
    const profile = profileOf(state, id);
    if (taken) {
      profile.logs.creatine[dateKeyValue] = { taken: true, at: new Date().toISOString() };
    } else {
      delete profile.logs.creatine[dateKeyValue];
    }
  });
}

// ---------------------------------------------------------------- whole data

export function resetProfileData(id) {
  return update((state) => {
    const profile = profileOf(state, id);
    const fresh = createProfile(id, profile.name);
    state.profiles[id] = fresh;
  });
}

export function resetEverything() {
  replaceState(createDefaultState());
}
