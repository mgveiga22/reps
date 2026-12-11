// Persistence + schema for all personal data (one user, many settings).
// One LocalStorage key holds everything. Old v1 (two profiles) is migrated once.
import { isValidKey, todayKey } from './date.js?v=4';

// Appearance defaults are duplicated here as plain values so the store never
// imports the theme module (that would create a circular dependency).
const APPEARANCE_DEFAULTS = { theme: 'system', accent: '#0a84ff', button: '#0a84ff' };

export const APP_ID = 'reps';
export const SCHEMA_VERSION = 2;
export const STORAGE_KEY = 'reps.state.v2';
export const LEGACY_KEY = 'reps.state.v1';

export const MUSCLES = [
  'Chest',
  'Back',
  'Shoulders',
  'Biceps',
  'Triceps',
  'Legs',
  'Glutes',
  'Core',
  'Cardio',
  'Full body',
];
export const EQUIPMENT = ['Barbell', 'Dumbbell', 'Machine', 'Cable', 'Bodyweight', 'Kettlebell', 'Bands', 'Other'];
export const GOALS = ['Build muscle', 'Get stronger', 'Lose fat', 'Stay consistent', 'Feel healthier'];
export const HABIT_ICONS = ['target', 'droplet', 'flame', 'moon', 'trend', 'activity', 'sparkles', 'timer', 'scale'];
export const MEASURE_FIELDS = ['chest', 'waist', 'hips', 'arm', 'thigh', 'neck'];
export const MEASURE_LABELS = {
  chest: 'Chest',
  waist: 'Waist',
  hips: 'Hips',
  arm: 'Arm',
  thigh: 'Thigh',
  neck: 'Neck',
};
const PHOTOS_KEY = 'reps.photos.v1';
const PHOTO_LIMIT = 40;
const AUTO_BACKUP_KEY = 'reps.autobackup.v1';

export const uid = (prefix = 'id') =>
  `${prefix}_${Date.now().toString(36).slice(-5)}${Math.random().toString(36).slice(2, 8)}`;

const clampNum = (value, min, max, fallback) => {
  const n = typeof value === 'string' ? Number.parseFloat(value.replace(',', '.')) : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n * 100) / 100));
};

const text = (value, max = 200) =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
const multiline = (value, max = 600) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const hexColor = (value, fallback) => (/^#[0-9a-fA-F]{6}$/.test(value || '') ? String(value).toLowerCase() : fallback);
const timeValue = (value, fallback = '') => (/^([01]\d|2[0-3]):[0-5]\d$/.test(value || '') ? value : fallback);

// ---------------------------------------------------------------- defaults

const libEntry = (name, muscle, equipment, alternative = '') => ({
  id: uid('lib'),
  name,
  muscle,
  equipment,
  alternative,
});

export function starterLibrary() {
  return [
    libEntry('Bench Press', 'Chest', 'Barbell', 'Dumbbell Bench Press'),
    libEntry('Dumbbell Bench Press', 'Chest', 'Dumbbell', 'Bench Press'),
    libEntry('Incline Dumbbell Press', 'Chest', 'Dumbbell', 'Incline Machine Press'),
    libEntry('Incline Machine Press', 'Chest', 'Machine', 'Incline Dumbbell Press'),
    libEntry('Cable Flyes', 'Chest', 'Cable', 'Pec Deck'),
    libEntry('Pec Deck', 'Chest', 'Machine', 'Cable Flyes'),
    libEntry('Push-ups', 'Chest', 'Bodyweight', 'Machine Chest Press'),
    libEntry('Machine Chest Press', 'Chest', 'Machine', 'Push-ups'),
    libEntry('Lat Pulldown', 'Back', 'Cable', 'Pull-ups'),
    libEntry('Pull-ups', 'Back', 'Bodyweight', 'Lat Pulldown'),
    libEntry('Barbell Row', 'Back', 'Barbell', 'Chest-Supported Row'),
    libEntry('Chest-Supported Row', 'Back', 'Machine', 'Barbell Row'),
    libEntry('Seated Cable Row', 'Back', 'Cable', 'Machine Row'),
    libEntry('Machine Row', 'Back', 'Machine', 'Seated Cable Row'),
    libEntry('Face Pulls', 'Shoulders', 'Cable', 'Band Pull-Aparts'),
    libEntry('Overhead Press', 'Shoulders', 'Barbell', 'Dumbbell Shoulder Press'),
    libEntry('Dumbbell Shoulder Press', 'Shoulders', 'Dumbbell', 'Overhead Press'),
    libEntry('Lateral Raises', 'Shoulders', 'Dumbbell', 'Cable Lateral Raise'),
    libEntry('Cable Lateral Raise', 'Shoulders', 'Cable', 'Lateral Raises'),
    libEntry('Barbell Curl', 'Biceps', 'Barbell', 'Cable Curl'),
    libEntry('Hammer Curls', 'Biceps', 'Dumbbell', 'Cable Curl'),
    libEntry('Cable Curl', 'Biceps', 'Cable', 'Hammer Curls'),
    libEntry('Incline Curl', 'Biceps', 'Dumbbell', 'Hammer Curls'),
    libEntry('Tricep Pushdowns', 'Triceps', 'Cable', 'Overhead Cable Extension'),
    libEntry('Overhead Cable Extension', 'Triceps', 'Cable', 'Tricep Pushdowns'),
    libEntry('Overhead Tricep Extensions', 'Triceps', 'Dumbbell', 'Overhead Cable Extension'),
    libEntry('Skull Crushers', 'Triceps', 'Barbell', 'Overhead Cable Extension'),
    libEntry('Back Squat', 'Legs', 'Barbell', 'Leg Press'),
    libEntry('Leg Press', 'Legs', 'Machine', 'Hack Squat'),
    libEntry('Hack Squat', 'Legs', 'Machine', 'Leg Press'),
    libEntry('Romanian Deadlift', 'Legs', 'Barbell', 'Dumbbell RDL'),
    libEntry('Dumbbell RDL', 'Legs', 'Dumbbell', 'Romanian Deadlift'),
    libEntry('Walking Lunges', 'Legs', 'Dumbbell', 'Bulgarian Split Squat'),
    libEntry('Bulgarian Split Squat', 'Legs', 'Dumbbell', 'Walking Lunges'),
    libEntry('Leg Curls', 'Legs', 'Machine', 'Nordic Curl'),
    libEntry('Calf Raises', 'Legs', 'Machine', 'Seated Calf Raise'),
    libEntry('Hip Thrust', 'Glutes', 'Barbell', 'Glute Bridge'),
    libEntry('Glute Kickback', 'Glutes', 'Cable', 'Glute Bridge'),
    libEntry('Plank', 'Core', 'Bodyweight', 'Hollow Hold'),
    libEntry('Hanging Leg Raise', 'Core', 'Bodyweight', 'Cable Crunch'),
    libEntry('Cable Crunch', 'Core', 'Cable', 'Hanging Leg Raise'),
    libEntry('Incline Walk', 'Cardio', 'Other', 'Rowing Machine'),
    libEntry('Rowing Machine', 'Cardio', 'Machine', 'Incline Walk'),
  ];
}

const dayExercise = (name, muscle, sets, reps, rest = 90) => ({
  id: uid('ex'),
  name,
  muscle,
  sets,
  reps,
  rest,
  note: '',
});

function restDayPlan(label = 'Rest day') {
  return { id: uid('day'), name: label, rest: true, notes: '', exercises: [] };
}

function trainingDay(label, exercises, notes = '') {
  return { id: uid('day'), name: label, rest: false, notes, exercises };
}

export function starterSplit(name = 'Push · Pull · Legs') {
  const week = Array.from({ length: 7 }, () => restDayPlan());
  week[1] = trainingDay('Push', [
    dayExercise('Bench Press', 'Chest', 3, '6-8'),
    dayExercise('Incline Dumbbell Press', 'Chest', 3, '8-10'),
    dayExercise('Cable Flyes', 'Chest', 3, '12-15'),
    dayExercise('Lateral Raises', 'Shoulders', 3, '12-15', 60),
    dayExercise('Tricep Pushdowns', 'Triceps', 3, '10-12', 60),
  ], 'Push day. Keep rest short between sets.');
  week[3] = trainingDay('Pull', [
    dayExercise('Lat Pulldown', 'Back', 3, '8-10'),
    dayExercise('Barbell Row', 'Back', 3, '8-10'),
    dayExercise('Seated Cable Row', 'Back', 3, '10-12'),
    dayExercise('Face Pulls', 'Shoulders', 3, '15', 60),
    dayExercise('Hammer Curls', 'Biceps', 3, '10-12', 60),
  ]);
  week[5] = trainingDay('Legs', [
    dayExercise('Back Squat', 'Legs', 3, '6-8', 120),
    dayExercise('Romanian Deadlift', 'Legs', 3, '8-10', 120),
    dayExercise('Leg Press', 'Legs', 3, '10-12'),
    dayExercise('Leg Curls', 'Legs', 3, '12'),
    dayExercise('Calf Raises', 'Legs', 3, '15', 60),
    dayExercise('Plank', 'Core', 3, '45s', 45),
  ]);
  return { id: uid('split'), name, createdAt: todayKey(), week };
}

function defaultHabits() {
  const created = todayKey();
  const habit = (name, icon, target, unit, step, time) => ({
    id: uid('h'),
    name,
    icon,
    target,
    unit,
    step,
    time,
    days: [0, 1, 2, 3, 4, 5, 6],
    enabled: true,
    createdAt: created,
  });
  return [
    habit('Creatine', 'target', 1, 'dose', 1, '09:00'),
    habit('Water', 'droplet', 3, 'L', 0.5, ''),
    habit('Protein', 'flame', 150, 'g', 10, ''),
    habit('Sleep', 'moon', 8, 'h', 0.5, ''),
    habit('Daily steps', 'trend', 8000, 'steps', 1000, ''),
    habit('Stretching', 'activity', 10, 'min', 5, ''),
  ];
}

export function createDefaultState() {
  const split = starterSplit();
  return {
    app: APP_ID,
    version: SCHEMA_VERSION,
    settings: {
      name: 'Athlete',
      avatar: null,
      units: 'kg',
      theme: APPEARANCE_DEFAULTS.theme,
      accent: APPEARANCE_DEFAULTS.accent,
      button: APPEARANCE_DEFAULTS.button,
      goal: GOALS[0],
      customGoal: '',
      greeting: '',
      weeklyGoal: 3,
      defaultSets: 3,
      defaultReps: '10',
      restTimer: 90,
      workoutReminder: '18:00',
      workoutReminderEnabled: false,
    },
    activeSplitId: split.id,
    splits: [split],
    library: starterLibrary(),
    habits: defaultHabits(),
    logs: { workouts: {}, habits: {}, bodyweight: {}, measurements: {} },
    session: null,
    archive: null,
  };
}

// ---------------------------------------------------------------- normalize

function normalizeSet(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const weight = clampNum(raw.weight, 0, 2000, 0);
  const reps = Math.round(clampNum(raw.reps, 0, 500, 0));
  return { weight, reps, done: Boolean(raw.done), drop: Boolean(raw.drop) };
}

function normalizeLogExercise(raw, index = 0) {
  if (!raw || typeof raw !== 'object') return null;
  const name = text(raw.name, 80);
  if (!name) return null;
  let sets = (Array.isArray(raw.sets) ? raw.sets : []).map(normalizeSet).filter(Boolean).slice(0, 30);
  if (!sets.length) {
    // accept an old-style v1 exercise: sets count + one weight + reps
    const count = Math.round(clampNum(raw.sets, 1, 20, 3));
    const weight = clampNum(raw.weight, 0, 2000, 0);
    const reps = Math.round(clampNum(String(raw.reps ?? '').match(/\d+/)?.[0], 0, 500, 0));
    sets = Array.from({ length: count }, () => ({ weight, reps, done: Boolean(raw.done) }));
  }
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id.slice(0, 60) : uid(`ex${index}`),
    name,
    muscle: MUSCLES.includes(raw.muscle) ? raw.muscle : 'Full body',
    note: multiline(raw.note, 400),
    rest: Math.round(clampNum(raw.rest, 0, 600, 90)),
    superset: Math.round(clampNum(raw.superset, 0, 9, 0)),
    sets,
  };
}

export function normalizePlanExercise(raw, index = 0) {
  if (!raw || typeof raw !== 'object') return null;
  const name = text(raw.name, 80);
  if (!name) return null;
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id.slice(0, 60) : uid(`ex${index}`),
    name,
    muscle: MUSCLES.includes(raw.muscle) ? raw.muscle : 'Full body',
    sets: Math.round(clampNum(raw.sets, 1, 20, 3)),
    reps: text(raw.reps, 24) || '10',
    rest: Math.round(clampNum(raw.rest, 0, 600, 90)),
    targetWeight: clampNum(raw.targetWeight, 0, 2000, 0),
    superset: Math.round(clampNum(raw.superset, 0, 9, 0)),
    note: multiline(raw.note, 400),
  };
}

function normalizeWeek(raw, fallback) {
  const week = Array.from({ length: 7 }, (_, i) => {
    const day = raw?.[i];
    const base = fallback?.[i] || restDayPlan();
    if (!day || typeof day !== 'object') return base;
    const rest = Boolean(day.rest);
    return {
      id: typeof day.id === 'string' && day.id ? day.id.slice(0, 60) : base.id || uid('day'),
      name: text(day.name, 60) || (rest ? 'Rest day' : 'Workout'),
      rest,
      notes: multiline(day.notes, 600),
      exercises: rest
        ? []
        : (Array.isArray(day.exercises) ? day.exercises : [])
            .map(normalizePlanExercise)
            .filter(Boolean)
            .slice(0, 30),
    };
  });
  return week;
}

function normalizeSplit(raw, index = 0) {
  if (!raw || typeof raw !== 'object') return null;
  const name = text(raw.name, 60);
  if (!name) return null;
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id.slice(0, 60) : uid(`split${index}`),
    name,
    createdAt: isValidKey(raw.createdAt) ? raw.createdAt : todayKey(),
    week: normalizeWeek(raw.week, null),
  };
}

function normalizeHabit(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const name = text(raw.name, 60);
  if (!name) return null;
  const target = clampNum(raw.target, 0.1, 100000, 1);
  const days = Array.isArray(raw.days)
    ? [...new Set(raw.days.map((d) => Math.round(clampNum(d, 0, 6, -1))))].filter((d) => d >= 0).sort((a, b) => a - b)
    : [0, 1, 2, 3, 4, 5, 6];
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id.slice(0, 60) : uid('h'),
    name,
    icon: HABIT_ICONS.includes(raw.icon) ? raw.icon : 'target',
    target,
    unit: text(raw.unit, 8),
    step: clampNum(raw.step, 0.1, 10000, target <= 10 ? 1 : Math.max(1, Math.round(target / 20))),
    time: timeValue(raw.time, ''),
    days: days.length ? days : [0, 1, 2, 3, 4, 5, 6],
    enabled: raw.enabled !== false,
    createdAt: isValidKey(raw.createdAt) ? raw.createdAt : todayKey(),
  };
}

function normalizeLogs(raw) {
  const logs = { workouts: {}, habits: {}, bodyweight: {}, measurements: {} };
  if (!raw || typeof raw !== 'object') return logs;

  if (raw.workouts && typeof raw.workouts === 'object') {
    for (const [key, entry] of Object.entries(raw.workouts)) {
      if (!isValidKey(key) || !entry || typeof entry !== 'object') continue;
      const exercises = (Array.isArray(entry.exercises) ? entry.exercises : [])
        .map(normalizeLogExercise)
        .filter(Boolean)
        .slice(0, 40);
      if (!exercises.length && !multiline(entry.notes, 10)) continue;
      logs.workouts[key] = {
        id: typeof entry.id === 'string' && entry.id ? entry.id.slice(0, 60) : uid('w'),
        date: key,
        name: text(entry.name, 60) || 'Workout',
        splitId: typeof entry.splitId === 'string' ? entry.splitId.slice(0, 60) : null,
        dayId: typeof entry.dayId === 'string' ? entry.dayId.slice(0, 60) : null,
        notes: multiline(entry.notes, 600),
        startedAt: typeof entry.startedAt === 'string' ? entry.startedAt.slice(0, 40) : null,
        finishedAt: typeof entry.finishedAt === 'string' ? entry.finishedAt.slice(0, 40) : null,
        durationSec: Math.round(clampNum(entry.durationSec, 0, 86400, 0)),
        exercises,
      };
    }
  }

  if (raw.habits && typeof raw.habits === 'object') {
    for (const [key, entry] of Object.entries(raw.habits)) {
      if (!isValidKey(key) || !entry) continue;
      const values = {};
      if (Array.isArray(entry)) {
        // legacy: list of done habit ids
        entry.forEach((id) => {
          if (typeof id === 'string') values[id] = 1;
        });
      } else if (typeof entry === 'object') {
        for (const [habitId, value] of Object.entries(entry)) {
          const n = clampNum(value, 0, 1000000, 0);
          if (n > 0) values[habitId] = n;
        }
      }
      if (Object.keys(values).length) logs.habits[key] = values;
    }
  }

  if (raw.bodyweight && typeof raw.bodyweight === 'object') {
    for (const [key, value] of Object.entries(raw.bodyweight)) {
      if (!isValidKey(key)) continue;
      const n = clampNum(value, 20, 500, 0);
      if (n > 0) logs.bodyweight[key] = n;
    }
  }

  if (raw.measurements && typeof raw.measurements === 'object') {
    for (const [key, entry] of Object.entries(raw.measurements)) {
      if (!isValidKey(key) || !entry || typeof entry !== 'object') continue;
      const clean = {};
      for (const field of MEASURE_FIELDS) {
        const raw = Number(entry[field]);
        if (!Number.isFinite(raw) || raw <= 0) continue;
        clean[field] = Math.min(300, Math.max(5, Math.round(raw * 100) / 100));
      }
      if (Object.keys(clean).length) logs.measurements[key] = clean;
    }
  }
  return logs;
}

function normalizeSettings(raw) {
  const base = createDefaultState().settings;
  if (!raw || typeof raw !== 'object') return base;
  const goal = GOALS.includes(raw.goal) ? raw.goal : base.goal;
  return {
    name: text(raw.name, 40) || base.name,
    avatar: typeof raw.avatar === 'string' && raw.avatar.startsWith('data:image/') && raw.avatar.length < 400000
      ? raw.avatar
      : null,
    units: raw.units === 'lb' ? 'lb' : 'kg',
    theme: ['system', 'light', 'dark'].includes(raw.theme) ? raw.theme : 'system',
    accent: hexColor(raw.accent, base.accent),
    button: hexColor(raw.button, base.button),
    goal,
    customGoal: text(raw.customGoal, 80),
    greeting: text(raw.greeting, 40),
    weeklyGoal: Math.round(clampNum(raw.weeklyGoal, 1, 7, base.weeklyGoal)),
    defaultSets: Math.round(clampNum(raw.defaultSets, 1, 20, base.defaultSets)),
    defaultReps: text(raw.defaultReps, 24) || base.defaultReps,
    restTimer: Math.round(clampNum(raw.restTimer, 0, 600, 90)),
    workoutReminder: timeValue(raw.workoutReminder, '18:00'),
    workoutReminderEnabled: Boolean(raw.workoutReminderEnabled),
  };
}

function normalizeSession(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const exercises = (Array.isArray(raw.exercises) ? raw.exercises : [])
    .map(normalizeLogExercise)
    .filter(Boolean)
    .slice(0, 40);
  if (!exercises.length) return null;
  return {
    date: isValidKey(raw.date) ? raw.date : todayKey(),
    name: text(raw.name, 60) || 'Workout',
    splitId: typeof raw.splitId === 'string' ? raw.splitId.slice(0, 60) : null,
    dayId: typeof raw.dayId === 'string' ? raw.dayId.slice(0, 60) : null,
    startedAt: typeof raw.startedAt === 'string' ? raw.startedAt.slice(0, 40) : new Date().toISOString(),
    notes: multiline(raw.notes, 600),
    exercises,
  };
}

function normalizePhotos(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  return raw
    .filter(
      (photo) =>
        photo &&
        typeof photo === 'object' &&
        typeof photo.id === 'string' &&
        typeof photo.data === 'string' &&
        photo.data.startsWith('data:image/')
    )
    .map((photo) => ({
      id: photo.id.slice(0, 60),
      date: isValidKey(photo.date) ? photo.date : todayKey(),
      note: text(photo.note, 120),
      data: photo.data,
    }))
    .filter((photo) => {
      if (seen.has(photo.id)) return false;
      seen.add(photo.id);
      return true;
    })
    .slice(0, PHOTO_LIMIT);
}

/** Validate + repair an arbitrary object as v2 state. Never throws. */
export function validateStateObject(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'That file does not look like a Reps backup.' };
  }
  if (raw.version === 1 || (raw.profiles && !raw.splits)) {
    const migrated = migrateFromV1(raw);
    if (!migrated) return { ok: false, error: 'That old backup has no profile data.' };
    return { ok: true, state: migrated, migrated: true };
  }
  if (!Array.isArray(raw.splits) || !Array.isArray(raw.habits)) {
    return { ok: false, error: 'That backup is missing its workouts or habits.' };
  }

  const state = createDefaultState();
  state.settings = normalizeSettings(raw.settings);
  state.splits = raw.splits.map(normalizeSplit).filter(Boolean).slice(0, 20);
  if (!state.splits.length) return { ok: false, error: 'That backup has no workout program.' };
  state.activeSplitId = state.splits.some((split) => split.id === raw.activeSplitId)
    ? raw.activeSplitId
    : state.splits[0].id;

  const library = (Array.isArray(raw.library) ? raw.library : [])
    .map((entry) => {
      if (!entry || typeof entry !== 'object') return null;
      const name = text(entry.name, 80);
      if (!name) return null;
      return {
        id: typeof entry.id === 'string' && entry.id ? entry.id.slice(0, 60) : uid('lib'),
        name,
        muscle: MUSCLES.includes(entry.muscle) ? entry.muscle : 'Full body',
        equipment: EQUIPMENT.includes(entry.equipment) ? entry.equipment : 'Other',
        alternative: text(entry.alternative, 80),
      };
    })
    .filter(Boolean)
    .slice(0, 400);
  state.library = library.length ? library : starterLibrary();

  state.habits = raw.habits.map(normalizeHabit).filter(Boolean).slice(0, 60);
  const seen = new Set();
  state.habits = state.habits.filter((habit) => {
    if (seen.has(habit.id)) return false;
    seen.add(habit.id);
    return true;
  });

  state.logs = normalizeLogs(raw.logs);
  // drop habit values for habits that no longer exist only if the habit list is non-empty
  const habitIds = new Set(state.habits.map((habit) => habit.id));
  for (const [key, values] of Object.entries(state.logs.habits)) {
    const clean = {};
    for (const [habitId, value] of Object.entries(values)) if (habitIds.has(habitId)) clean[habitId] = value;
    if (Object.keys(clean).length) state.logs.habits[key] = clean;
    else delete state.logs.habits[key];
  }

  state.session = normalizeSession(raw.session);
  state.archive = raw.archive && typeof raw.archive === 'object' ? raw.archive : null;
  return { ok: true, state, photos: normalizePhotos(raw.photos) };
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

// ---------------------------------------------------------------- v1 migration

function guessMuscle(name) {
  const hit = starterLibrary().find((entry) => entry.name.toLowerCase() === String(name).toLowerCase());
  return hit?.muscle || 'Full body';
}

/** Turn one v1 profile into v2 state. Keeps workout history, habits and creatine. */
export function migrateFromV1(raw) {
  if (!raw || typeof raw !== 'object' || !raw.profiles || typeof raw.profiles !== 'object') return null;
  const ids = Object.keys(raw.profiles).filter((id) => raw.profiles[id] && typeof raw.profiles[id] === 'object');
  if (!ids.length) return null;
  const activeId = ids.includes(raw.activeProfile) ? raw.activeProfile : ids[0];
  const profile = raw.profiles[activeId] || {};

  const state = createDefaultState();
  state.settings.name = text(profile.name, 40) || state.settings.name;
  if (isValidKey(profile.createdAt)) state.settings.createdAt = profile.createdAt;

  // weekly plan -> one split
  const split = starterSplit();
  if (Array.isArray(profile.schedule) && profile.schedule.length === 7) {
    split.week = normalizeWeek(
      profile.schedule.map((day) => ({
        id: uid('day'),
        name: day?.name,
        rest: day?.rest,
        notes: day?.notes,
        exercises: (day?.exercises || []).map((ex) => ({
          ...ex,
          muscle: guessMuscle(ex.name),
          rest: 90,
        })),
      })),
      split.week
    );
  }
  split.createdAt = isValidKey(profile.createdAt) ? profile.createdAt : todayKey();
  state.splits = [split];
  state.activeSplitId = split.id;

  // habits (+ creatine as a habit, keeping its recorded days)
  const oldHabits = Array.isArray(profile.habits) ? profile.habits.map(normalizeHabit).filter(Boolean) : [];
  const habitIdMap = new Map();
  const habits = oldHabits.map((habit) => {
    const created = { ...habit, target: 1, unit: '', step: 1, icon: 'target', time: '' };
    habitIdMap.set(habit.id, created.id);
    return created;
  });
  // reuse an existing creatine habit instead of adding a duplicate
  let creatineHabit = habits.find((habit) => /creatine/i.test(habit.name));
  if (profile.creatine && profile.creatine.enabled) {
    if (!creatineHabit) {
      creatineHabit = normalizeHabit({
        id: uid('h'),
        name: 'Creatine',
        icon: 'target',
        target: 1,
        unit: 'dose',
        step: 1,
        createdAt: profile.creatine.enabledSince,
      });
      habits.unshift(creatineHabit);
    }
    creatineHabit.time = profile.creatine.time || '09:00';
    creatineHabit.icon = 'target';
  }
  const creatineHabitId = creatineHabit?.id || null;
  state.habits = habits.length ? habits : state.habits;

  // habit logs
  if (profile.logs?.habits && typeof profile.logs.habits === 'object') {
    for (const [key, list] of Object.entries(profile.logs.habits)) {
      if (!isValidKey(key) || !Array.isArray(list)) continue;
      const values = {};
      list.forEach((oldId) => {
        const next = habitIdMap.get(oldId);
        if (next) values[next] = 1;
      });
      if (Object.keys(values).length) state.logs.habits[key] = values;
    }
  }
  // creatine logs
  if (creatineHabitId && profile.logs?.creatine && typeof profile.logs.creatine === 'object') {
    for (const [key, entry] of Object.entries(profile.logs.creatine)) {
      if (!isValidKey(key) || !entry?.taken) continue;
      state.logs.habits[key] = { ...(state.logs.habits[key] || {}), [creatineHabitId]: 1 };
    }
  }

  // workout history
  if (profile.logs?.workouts && typeof profile.logs.workouts === 'object') {
    for (const [key, entry] of Object.entries(profile.logs.workouts)) {
      if (!isValidKey(key) || !entry || typeof entry !== 'object') continue;
      const exercises = (Array.isArray(entry.exercises) ? entry.exercises : [])
        .map((ex) => ({
          ...ex,
          muscle: guessMuscle(ex.name),
          sets: (() => {
            const count = Math.round(clampNum(ex.sets, 1, 20, 3));
            const weight = clampNum(ex.weight, 0, 2000, 0);
            const reps = Math.round(clampNum(String(ex.reps ?? '').match(/\d+/)?.[0], 0, 500, 0));
            return Array.from({ length: count }, () => ({ weight, reps, done: Boolean(ex.done) }));
          })(),
        }))
        .map(normalizeLogExercise)
        .filter(Boolean);
      if (!exercises.length) continue;
      state.logs.workouts[key] = {
        id: uid('w'),
        date: key,
        name: text(entry.name, 60) || 'Workout',
        splitId: split.id,
        dayId: null,
        notes: multiline(entry.notes, 600),
        startedAt: null,
        finishedAt: null,
        durationSec: 0,
        exercises,
      };
    }
  }

  // keep the other profile in the archive so nothing is lost
  const others = ids.filter((id) => id !== activeId).map((id) => ({ id, ...raw.profiles[id] }));
  state.archive = others.length
    ? { source: 'reps v1', at: new Date().toISOString(), profiles: others }
    : null;
  state.migratedFrom = 1;
  return state;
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

  if (!raw) {
    // one-time migration of the old two-profile data
    let legacy = null;
    try {
      legacy = localStorage.getItem(LEGACY_KEY);
    } catch {
      /* ignore */
    }
    if (legacy) {
      try {
        const migrated = migrateFromV1(JSON.parse(legacy));
        if (migrated) {
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
            localStorage.setItem(`${LEGACY_KEY}.migrated`, new Date().toISOString());
          } catch {
            /* keep going with in-memory state */
          }
          return migrated;
        }
      } catch (err) {
        console.warn('Old data could not be migrated.', err);
      }
    }
    return createDefaultState();
  }

  try {
    const result = validateStateObject(JSON.parse(raw));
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
    writeAutoBackup();
    return true;
  } catch (err) {
    console.error('Could not save to LocalStorage.', err);
    window.dispatchEvent(new CustomEvent('reps:storage-error'));
    return false;
  }
}

/** Run a mutation, then save and re-render. Return false to cancel. */
export function update(mutator) {
  const result = mutator(state);
  if (result === false) return false;
  persist();
  for (const fn of listeners) fn(state);
  return true;
}

/** Run a mutation and save it, but skip the re-render (used while typing). */
export function updateSilently(mutator) {
  const result = mutator(state);
  if (result === false) return false;
  persist();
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
    settings: state.settings,
    activeSplitId: state.activeSplitId,
    splits: state.splits,
    library: state.library,
    habits: state.habits,
    logs: state.logs,
    photos: loadPhotos(),
    session: state.session,
    archive: state.archive,
  };
}

// ---------------------------------------------------------------- photos
// Progress photos are large, so they live in their own key. Every workout tap
// saves the main state; it must not rewrite a few megabytes of images.

export function loadPhotos() {
  try {
    return normalizePhotos(JSON.parse(localStorage.getItem(PHOTOS_KEY) || '[]'));
  } catch {
    return [];
  }
}

export function savePhotos(list) {
  try {
    localStorage.setItem(PHOTOS_KEY, JSON.stringify(normalizePhotos(list)));
    return true;
  } catch (err) {
    console.error('Could not save photos.', err);
    return false;
  }
}

// ---------------------------------------------------------------- auto backup
// One recovery point for each day, kept in this browser. It helps against a
// mistake in the app; a JSON export is still the only guard against data loss.

function writeAutoBackup() {
  try {
    const today = todayKey();
    const raw = localStorage.getItem(AUTO_BACKUP_KEY);
    const info = raw ? JSON.parse(raw) : null;
    if (info?.at === today) return;
    localStorage.setItem(
      AUTO_BACKUP_KEY,
      JSON.stringify({ at: today, data: JSON.stringify(state) })
    );
  } catch {
    /* storage may be full; the main save already succeeded */
  }
}

export function autoBackupInfo() {
  try {
    const raw = JSON.parse(localStorage.getItem(AUTO_BACKUP_KEY) || 'null');
    if (!raw || typeof raw !== 'object') return null;
    if (!isValidKey(raw.at) || typeof raw.data !== 'string') return null;
    const parsed = JSON.parse(raw.data);
    return {
      at: raw.at,
      workouts: Object.keys(parsed?.logs?.workouts || {}).length,
      habits: Array.isArray(parsed?.habits) ? parsed.habits.length : 0,
    };
  } catch {
    return null;
  }
}

/** Put the day's automatic backup back in place. Returns a result object. */
export function restoreAutoBackup() {
  let raw = null;
  try {
    raw = JSON.parse(localStorage.getItem(AUTO_BACKUP_KEY) || 'null');
  } catch {
    raw = null;
  }
  if (!raw?.data) return { ok: false, error: 'There is no automatic backup to restore yet.' };
  let parsed;
  try {
    parsed = JSON.parse(raw.data);
  } catch {
    return { ok: false, error: 'The automatic backup could not be read.' };
  }
  const result = validateStateObject(parsed);
  if (!result.ok) return result;
  state = result.state;
  persist();
  for (const fn of listeners) fn(state);
  return { ok: true, at: raw.at };
}

// ---------------------------------------------------------------- backup nudge

const BACKUP_KEY = 'reps.backup.v1';

/** When the last backup file was saved on this device. Not part of the app data. */
export function lastBackup() {
  try {
    const raw = JSON.parse(localStorage.getItem(BACKUP_KEY) || 'null');
    if (!raw || typeof raw !== 'object') return null;
    return {
      at: isValidKey(raw.at) ? raw.at : null,
      snoozedUntil: isValidKey(raw.snoozedUntil) ? raw.snoozedUntil : null,
    };
  } catch {
    return null;
  }
}

export function markBackup() {
  try {
    const previous = lastBackup();
    localStorage.setItem(
      BACKUP_KEY,
      JSON.stringify({ at: todayKey(), snoozedUntil: previous?.snoozedUntil || null })
    );
  } catch {
    /* storage may be full; the download still worked */
  }
}

export function snoozeBackup(days = 7) {
  try {
    const previous = lastBackup();
    const until = new Date(Date.parse(`${todayKey()}T12:00:00Z`) + days * 86400000)
      .toISOString()
      .slice(0, 10);
    localStorage.setItem(BACKUP_KEY, JSON.stringify({ at: previous?.at || null, snoozedUntil: until }));
  } catch {
    /* ignore */
  }
}

/** True when history exists and no recent backup was saved. */
export function backupDue(today = todayKey()) {
  const workouts = Object.keys(state.logs.workouts || {}).length;
  if (!workouts) return false;
  const info = lastBackup();
  if (info?.snoozedUntil && info.snoozedUntil >= today) return false;
  if (!info?.at) return workouts >= 3;
  const days = (Date.parse(today) - Date.parse(info.at)) / 86400000;
  return days >= 14;
}

