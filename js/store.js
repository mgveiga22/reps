// Persistence + schema for all personal data.
// One LocalStorage key holds everything; the theme is a separate preference.

import { isValidKey, todayKey } from './date.js';

export const APP_ID = 'reps';
export const SCHEMA_VERSION = 1;
export const PROFILE_IDS = ['manuel', 'girlfriend'];
export const STORAGE_KEY = 'reps.state.v1';

export const uid = (prefix = 'id') =>
  `${prefix}_${Date.now().toString(36).slice(-5)}${Math.random().toString(36).slice(2, 8)}`;

const clampInt = (value, min, max, fallback) => {
  const n = Number.parseInt(value, 10);
  if (Number.isNaN(n)) return fallback;
  return Math.min(max, Math.max(min, n));
};

const text = (value, max = 200) =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';

const noteText = (value, max = 600) =>
  typeof value === 'string' ? value.trim().slice(0, max) : '';

// ---------------------------------------------------------------- defaults

function makeExercise(name, sets, reps, note = '') {
  return { id: uid('ex'), name, sets, reps, note };
}

function restDay() {
  return { name: 'Rest day', rest: true, notes: '', exercises: [] };
}

function workoutDay(name, notes, exercises) {
  return { name, rest: false, notes, exercises };
}

function defaultSchedule(kind) {
  const week = Array.from({ length: 7 }, () => restDay());
  if (kind === 'manuel') {
    week[1] = workoutDay('Chest & Triceps', 'Push day. Keep rest short between sets.', [
      makeExercise('Bench Press', 3, '8-10'),
      makeExercise('Incline Dumbbell Press', 3, '10-12'),
      makeExercise('Cable Flyes', 3, '12'),
      makeExercise('Tricep Pushdowns', 3, '12'),
      makeExercise('Overhead Tricep Extensions', 3, '12'),
    ]);
    week[3] = workoutDay('Back & Biceps', '', [
      makeExercise('Lat Pulldown', 3, '8-10'),
      makeExercise('Barbell Row', 3, '8-10'),
      makeExercise('Seated Cable Row', 3, '10-12'),
      makeExercise('Face Pulls', 3, '15'),
      makeExercise('Hammer Curls', 3, '12'),
    ]);
    week[5] = workoutDay('Legs & Core', '', [
      makeExercise('Leg Press', 3, '10-12'),
      makeExercise('Romanian Deadlift', 3, '8-10'),
      makeExercise('Walking Lunges', 3, '12'),
      makeExercise('Plank', 3, '45s'),
    ]);
  } else {
    week[1] = workoutDay('Lower Body', '', [
      makeExercise('Hip Thrust', 3, '10-12'),
      makeExercise('Goblet Squat', 3, '10-12'),
      makeExercise('Romanian Deadlift', 3, '10'),
      makeExercise('Bulgarian Split Squat', 3, '10'),
      makeExercise('Calf Raises', 3, '15'),
    ]);
    week[3] = workoutDay('Upper Body & Core', '', [
      makeExercise('Lat Pulldown', 3, '10-12'),
      makeExercise('Dumbbell Shoulder Press', 3, '10'),
      makeExercise('Seated Row', 3, '12'),
      makeExercise('Push-ups', 3, '8-12'),
      makeExercise('Plank', 3, '40s'),
    ]);
    week[5] = workoutDay('Full Body', '', [
      makeExercise('Leg Press', 3, '12'),
      makeExercise('Chest Press', 3, '10-12'),
      makeExercise('Cable Row', 3, '12'),
      makeExercise('Glute Kickback', 3, '15'),
    ]);
  }
  return week;
}

const DEFAULT_HABIT_NAMES = [
  'Go to the gym',
  'Take creatine',
  'Drink enough water',
  'Reach daily protein target',
  'Sleep 8 hours',
  'Stretch / mobility',
];

function defaultHabits() {
  const created = todayKey();
  return DEFAULT_HABIT_NAMES.map((name) => ({
    id: uid('h'),
    name,
    days: [0, 1, 2, 3, 4, 5, 6],
    createdAt: created,
  }));
}

export function createProfile(id, name) {
  const today = todayKey();
  return {
    id,
    name,
    createdAt: today,
    schedule: defaultSchedule(id),
    habits: defaultHabits(),
    creatine: { enabled: true, time: '09:00', enabledSince: today },
    logs: { workouts: {}, habits: {}, creatine: {} },
  };
}

export function createDefaultState() {
  return {
    app: APP_ID,
    version: SCHEMA_VERSION,
    activeProfile: 'manuel',
    profiles: {
      manuel: createProfile('manuel', 'Manuel'),
      girlfriend: createProfile('girlfriend', 'Girlfriend'),
    },
  };
}

// ---------------------------------------------------------------- normalize

function normalizeHabit(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const name = text(raw.name, 60);
  if (!name) return null;
  const days = Array.isArray(raw.days)
    ? [...new Set(raw.days.map((d) => clampInt(d, 0, 6, -1)))].filter((d) => d >= 0).sort((a, b) => a - b)
    : [0, 1, 2, 3, 4, 5, 6];
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id.slice(0, 60) : uid('h'),
    name,
    days: days.length ? days : [0, 1, 2, 3, 4, 5, 6],
    createdAt: isValidKey(raw.createdAt) ? raw.createdAt : todayKey(),
  };
}

function normalizeExercise(raw, index = 0) {
  if (!raw || typeof raw !== 'object') return null;
  const name = text(raw.name, 80);
  if (!name) return null;
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id.slice(0, 60) : uid(`ex${index}`),
    name,
    sets: clampInt(raw.sets, 1, 20, 3),
    reps: typeof raw.reps === 'string' ? raw.reps.trim().slice(0, 24) : String(raw.reps ?? '').slice(0, 24),
    note: noteText(raw.note, 400),
    weight: typeof raw.weight === 'string' ? raw.weight.trim().slice(0, 20) : '',
    done: Boolean(raw.done),
  };
}

function normalizeDay(raw, fallback) {
  if (!raw || typeof raw !== 'object') return fallback;
  const rest = Boolean(raw.rest);
  const exercises = rest
    ? []
    : (Array.isArray(raw.exercises) ? raw.exercises : []).map(normalizeExercise).filter(Boolean).slice(0, 30);
  return {
    name: text(raw.name, 60) || fallback.name,
    rest,
    notes: noteText(raw.notes, 600),
    exercises,
  };
}

function normalizeLogs(raw, habitIds) {
  const logs = { workouts: {}, habits: {}, creatine: {} };
  if (!raw || typeof raw !== 'object') return logs;

  if (raw.workouts && typeof raw.workouts === 'object') {
    for (const [key, entry] of Object.entries(raw.workouts)) {
      if (!isValidKey(key) || !entry || typeof entry !== 'object') continue;
      logs.workouts[key] = {
        date: key,
        name: text(entry.name, 60) || 'Workout',
        notes: noteText(entry.notes, 600),
        exercises: (Array.isArray(entry.exercises) ? entry.exercises : [])
          .map(normalizeExercise)
          .filter(Boolean)
          .slice(0, 40),
        updatedAt: typeof entry.updatedAt === 'string' ? entry.updatedAt.slice(0, 40) : null,
      };
    }
  }

  if (raw.habits && typeof raw.habits === 'object') {
    const allowed = new Set(habitIds);
    for (const [key, ids] of Object.entries(raw.habits)) {
      if (!isValidKey(key) || !Array.isArray(ids)) continue;
      const clean = [...new Set(ids.filter((id) => typeof id === 'string' && allowed.has(id)))];
      if (clean.length) logs.habits[key] = clean;
    }
  }

  if (raw.creatine && typeof raw.creatine === 'object') {
    for (const [key, entry] of Object.entries(raw.creatine)) {
      if (!isValidKey(key) || !entry || typeof entry !== 'object') continue;
      logs.creatine[key] = {
        taken: Boolean(entry.taken),
        at: typeof entry.at === 'string' ? entry.at.slice(0, 40) : null,
      };
    }
  }
  return logs;
}

function normalizeProfile(raw, id, fallback) {
  const profile = createProfile(id, fallback.name);
  profile.createdAt = isValidKey(raw.createdAt) ? raw.createdAt : fallback.createdAt;

  const name = text(raw.name, 40);
  if (name) profile.name = name;

  if (Array.isArray(raw.schedule) && raw.schedule.length === 7) {
    profile.schedule = raw.schedule.map((day, i) => normalizeDay(day, fallback.schedule[i]));
  }

  if (Array.isArray(raw.habits)) {
    profile.habits = raw.habits.map(normalizeHabit).filter(Boolean).slice(0, 60);
    // every habit id must be unique so log lookups stay correct
    const seen = new Set();
    profile.habits = profile.habits.filter((h) => {
      if (seen.has(h.id)) return false;
      seen.add(h.id);
      return true;
    });
  }

  const c = raw.creatine;
  if (c && typeof c === 'object') {
    profile.creatine = {
      enabled: Boolean(c.enabled),
      time: /^([01]\d|2[0-3]):[0-5]\d$/.test(c.time || '') ? c.time : '09:00',
      enabledSince: isValidKey(c.enabledSince) ? c.enabledSince : todayKey(),
    };
  }

  profile.logs = normalizeLogs(raw.logs, profile.habits.map((h) => h.id));
  return profile;
}

/** Validate an arbitrary object as app state. Never throws. */
export function validateStateObject(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'That file does not look like a Reps backup.' };
  }
  const source = raw.profiles;
  if (!source || typeof source !== 'object' || Array.isArray(source)) {
    return { ok: false, error: 'That backup has no profile data.' };
  }
  const found = PROFILE_IDS.filter((id) => source[id] && typeof source[id] === 'object');
  if (!found.length) {
    return { ok: false, error: 'That backup has no "manuel" or "girlfriend" profile.' };
  }
  const state = createDefaultState();
  for (const id of found) {
    state.profiles[id] = normalizeProfile(source[id], id, state.profiles[id]);
  }
  if (typeof raw.activeProfile === 'string' && found.includes(raw.activeProfile)) {
    state.activeProfile = raw.activeProfile;
  }
  return { ok: true, state, profilesFound: found };
}

export function parseBackup(textContent) {
  let raw;
  try {
    raw = JSON.parse(textContent);
  } catch {
    return { ok: false, error: 'That file is not valid JSON.' };
  }
  return validateStateObject(raw);
}

// ---------------------------------------------------------------- storage

let state = loadState();
const listeners = new Set();

function loadState() {
  let raw = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch (err) {
    console.warn('LocalStorage is not available.', err);
    return createDefaultState();
  }
  if (!raw) return createDefaultState();
  try {
    const parsed = JSON.parse(raw);
    const result = validateStateObject(parsed);
    if (result.ok) return result.state;
    throw new Error(result.error);
  } catch (err) {
    // keep a copy so nothing is silently destroyed
    try {
      localStorage.setItem(`${STORAGE_KEY}.unreadable`, raw);
    } catch {
      /* ignore */
    }
    console.error('Saved data could not be read.', err);
    return createDefaultState();
  }
}

export function getState() {
  return state;
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch (err) {
    console.error('Could not save to LocalStorage.', err);
    window.dispatchEvent(new CustomEvent('reps:storage-error'));
    return false;
  }
}

/** Run a mutation, then save and re-render. */
export function update(mutator) {
  const result = mutator(state);
  if (result === false) return false;
  persist();
  for (const fn of listeners) fn(state);
  return true;
}

export function replaceState(nextState) {
  state = nextState;
  persist();
  for (const fn of listeners) fn(state);
}

export function buildBackup() {
  return {
    app: APP_ID,
    version: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    activeProfile: state.activeProfile,
    profiles: state.profiles,
  };
}
