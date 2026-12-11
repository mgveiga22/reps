// Read-only derived data. Everything here is computed from saved records.
import {
  addDays,
  daysBetween,
  isValidKey,
  monthGrid,
  parseKey,
  startOfMonth,
  startOfWeek,
  todayKey,
  weekdayOf,
  MONTHS_SHORT,
} from './date.js?v=4';

const LB = 2.20462;

// ---------------------------------------------------------------- settings

export function unitLabel(state) {
  return state.settings?.units === 'lb' ? 'lb' : 'kg';
}

/** Stored weight is always kg. This converts it for display. */
export function toDisplayWeight(state, kg) {
  const value = Number(kg) || 0;
  if (state.settings?.units === 'lb') return Math.round(value * LB * 2) / 2;
  return Math.round(value * 10) / 10;
}

export function fromDisplayWeight(state, value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  if (state.settings?.units === 'lb') return Math.round((n / LB) * 100) / 100;
  return Math.round(n * 100) / 100;
}

export function fmtWeight(state, kg, { suffix = true } = {}) {
  const display = toDisplayWeight(state, kg);
  const rounded = Math.round(display * 10) / 10;
  const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  if (!suffix) return text;
  return `${text} ${unitLabel(state)}`;
}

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

// ---------------------------------------------------------------- plan

export function splitById(state, id) {
  return state.splits.find((split) => split.id === id) || state.splits[0] || null;
}

export function activeSplit(state) {
  return splitById(state, state.activeSplitId);
}

/** First day the plan or any workout existed. Days before it were not missed. */
function trackingStart(state) {
  const candidates = [activeSplit(state)?.createdAt, ...Object.keys(state.logs.workouts || {})]
    .filter(isValidKey)
    .sort();
  return candidates[0] || todayKey();
}

export function planForDate(state, key) {
  const split = activeSplit(state);
  const weekday = weekdayOf(key);
  const day = split?.week?.[weekday];
  if (!day) {
    return {
      date: key,
      weekday,
      rest: true,
      name: 'Rest day',
      notes: '',
      exercises: [],
      dayId: null,
      splitId: split?.id || null,
      splitName: split?.name || 'Workout',
    };
  }
  return {
    date: key,
    weekday,
    rest: Boolean(day.rest),
    name: day.name,
    notes: day.notes || '',
    exercises: (day.rest ? [] : day.exercises || []).map((ex) => ({ ...ex })),
    dayId: day.id,
    splitId: split.id,
    splitName: split.name,
  };
}

export function weekOverview(state, key = todayKey()) {
  const start = startOfWeek(key);
  const began = trackingStart(state);
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(start, i);
    const plan = planForDate(state, date);
    const log = state.logs.workouts[date] || null;
    return {
      key: date,
      weekday: weekdayOf(date),
      plan,
      log,
      isToday: date === todayKey(),
      status: log
        ? 'completed'
        : date > todayKey()
          ? plan.rest
            ? 'rest'
            : 'scheduled'
          : plan.rest || date < began
            ? 'rest'
            : 'missed',
    };
  });
}

export function nextRestDay(state, today = todayKey()) {
  for (let i = 1; i <= 14; i++) {
    const key = addDays(today, i);
    if (planForDate(state, key).rest) return { key, offset: i, name: 'Rest day' };
  }
  return null;
}

export function nextWorkoutDay(state, today = todayKey()) {
  for (let i = 0; i <= 7; i++) {
    const key = addDays(today, i);
    const plan = planForDate(state, key);
    if (!plan.rest) return { key, offset: i, plan };
  }
  return null;
}

// ---------------------------------------------------------------- workout math

export function e1rm(weight, reps) {
  const w = Number(weight) || 0;
  const r = Number(reps) || 0;
  if (w <= 0 || r <= 0) return 0;
  return Math.round(w * (1 + r / 30) * 10) / 10;
}

export function setVolume(set) {
  return (Number(set.weight) || 0) * (Number(set.reps) || 0);
}

export function exerciseStats(exercises = []) {
  let setsDone = 0;
  let setsTotal = 0;
  let volume = 0;
  let reps = 0;
  for (const exercise of exercises) {
    for (const set of exercise.sets || []) {
      setsTotal += 1;
      if (set.done) {
        setsDone += 1;
        volume += setVolume(set);
        reps += Number(set.reps) || 0;
      }
    }
  }
  return { setsDone, setsTotal, volume: Math.round(volume), reps };
}

export function sessionStats(session) {
  if (!session) return { setsDone: 0, setsTotal: 0, pct: 0, volume: 0, exerciseCount: 0, exercisesDone: 0 };
  const base = exerciseStats(session.exercises);
  const exercisesDone = session.exercises.filter((ex) => (ex.sets || []).some((set) => set.done)).length;
  return {
    ...base,
    pct: base.setsTotal ? Math.round((base.setsDone / base.setsTotal) * 100) : 0,
    exerciseCount: session.exercises.length,
    exercisesDone,
  };
}

export function workoutHistory(state) {
  return Object.entries(state.logs.workouts)
    .filter(([key]) => isValidKey(key))
    .map(([key, log]) => {
      const stats = exerciseStats(log.exercises);
      return {
        key,
        date: key,
        name: log.name || 'Workout',
        notes: log.notes || '',
        exercises: (log.exercises || []).map((ex) => ({ ...ex, sets: (ex.sets || []).map((set) => ({ ...set })) })),
        durationSec: log.durationSec || 0,
        startedAt: log.startedAt,
        ...stats,
        exerciseCount: log.exercises?.length || 0,
      };
    })
    .sort((a, b) => (a.key < b.key ? 1 : -1));
}

/** Most recent saved performance of one exercise before a date. */
export function previousPerformance(state, name, beforeKey = todayKey()) {
  const target = String(name || '').toLowerCase();
  if (!target) return null;
  // include the same day: a second session today should see the first one
  const entries = Object.entries(state.logs.workouts)
    .filter(([key]) => isValidKey(key) && key <= beforeKey)
    .sort((a, b) => (a[0] < b[0] ? 1 : -1));
  for (const [key, log] of entries) {
    const match = (log.exercises || []).find((ex) => String(ex.name).toLowerCase() === target);
    if (!match) continue;
    const sets = (match.sets || []).filter((set) => set.done || set.weight > 0);
    if (!sets.length) continue;
    let best = null;
    for (const set of sets) {
      // a drop set is a back-off set, so it never counts as a top set
      if (set.drop) continue;
      const score = e1rm(set.weight, set.reps) || (set.weight || 0);
      if (!best || score > best.score) best = { ...set, score };
    }
    return {
      date: key,
      sets: sets.map((set) => ({ weight: set.weight, reps: set.reps, done: set.done })),
      best,
      volume: sets.reduce((sum, set) => sum + setVolume(set), 0),
    };
  }
  return null;
}

/** Best set (by estimated 1RM) per exercise across all saved workouts. */
export function personalRecords(state) {
  const map = new Map();
  for (const [key, log] of Object.entries(state.logs.workouts)) {
    if (!isValidKey(key)) continue;
    for (const exercise of log.exercises || []) {
      for (const set of exercise.sets || []) {
        if (!set.done || set.drop) continue;
        const score = e1rm(set.weight, set.reps);
        if (!score) continue;
        const name = exercise.name;
        const current = map.get(name);
        if (!current || score > current.e1rm) {
          map.set(name, {
            name,
            muscle: exercise.muscle || 'Full body',
            weight: set.weight,
            reps: set.reps,
            e1rm: score,
            date: key,
          });
        }
      }
    }
  }
  return [...map.values()].sort((a, b) => b.e1rm - a.e1rm);
}

export function exerciseNames(state) {
  const names = new Set();
  state.library.forEach((entry) => names.add(entry.name));
  Object.values(state.logs.workouts).forEach((log) => {
    (log.exercises || []).forEach((ex) => names.add(ex.name));
  });
  return [...names].sort((a, b) => a.localeCompare(b));
}

// ---------------------------------------------------------------- stats

export function workoutStreak(state, today = todayKey()) {
  let cursor = today;
  let streak = 0;
  if (!state.logs.workouts[today] && !planForDate(state, today).rest) cursor = addDays(today, -1);
  let guard = 0;
  while (guard++ < 1200) {
    const plan = planForDate(state, cursor);
    if (!plan.rest) {
      if (state.logs.workouts[cursor]) streak += 1;
      else break;
    }
    cursor = addDays(cursor, -1);
  }
  return streak;
}

export function monthStats(state, today = todayKey()) {
  const start = startOfMonth(today);
  const began = trackingStart(state);
  let scheduled = 0;
  let completed = 0;
  for (let key = start; key <= today; key = addDays(key, 1)) {
    const plan = planForDate(state, key);
    if (!plan.rest && key >= began) scheduled += 1;
    if (state.logs.workouts[key]) completed += 1;
  }
  return { scheduled, completed };
}

export function totals(state) {
  const history = workoutHistory(state);
  const volume = history.reduce((sum, entry) => sum + entry.volume, 0);
  const minutes = Math.round(history.reduce((sum, entry) => sum + (entry.durationSec || 0), 0) / 60);
  return {
    workouts: history.length,
    volume,
    minutes,
    sets: history.reduce((sum, entry) => sum + entry.setsDone, 0),
  };
}

export const RANGES = [
  { id: 'week', label: 'Week', days: 7 },
  { id: 'month', label: 'Month', days: 30 },
  { id: '3m', label: '3M', days: 90 },
  { id: 'year', label: 'Year', days: 365 },
  { id: 'all', label: 'All', days: 0 },
];

export function rangeStart(state, range, today = todayKey()) {
  const found = RANGES.find((entry) => entry.id === range);
  if (!found || !found.days) {
    const keys = Object.keys(state.logs.workouts).filter(isValidKey).sort();
    return keys[0] || today;
  }
  return addDays(today, -(found.days - 1));
}

function shortLabel(key) {
  return `${parseKey(key).getDate()} ${MONTHS_SHORT[parseKey(key).getMonth()]}`;
}

export function logEntriesBetween(state, from, to = todayKey()) {
  return Object.entries(state.logs.workouts)
    .filter(([key]) => isValidKey(key) && key >= from && key <= to)
    .sort((a, b) => (a[0] < b[0] ? -1 : 1));
}

export function strengthSeries(state, name, from, to = todayKey()) {
  if (!name) return [];
  const target = name.toLowerCase();
  return logEntriesBetween(state, from, to)
    .map(([key, log]) => {
      const exercise = (log.exercises || []).find((ex) => String(ex.name).toLowerCase() === target);
      if (!exercise) return null;
      let best = 0;
      for (const set of exercise.sets || []) {
        if (!set.done) continue;
        best = Math.max(best, e1rm(set.weight, set.reps) || (set.weight || 0));
      }
      if (!best) return null;
      return {
        key,
        label: shortLabel(key),
        value: toDisplayWeight(state, best),
        title: `${shortLabel(key)}: ${fmtWeight(state, best)} est. 1RM`,
      };
    })
    .filter(Boolean);
}

/** Bars of training volume per week (or per day for the week range). */
export function volumeSeries(state, from, range, to = todayKey()) {
  const byDay = range === 'week';
  const buckets = new Map();
  for (const [key, log] of logEntriesBetween(state, from, to)) {
    const bucket = byDay ? key : startOfWeek(key);
    const volume = exerciseStats(log.exercises).volume;
    buckets.set(bucket, (buckets.get(bucket) || 0) + volume);
  }
  const keys = [...buckets.keys()].sort();
  return keys.map((key) => ({
    key,
    label: byDay ? String(parseKey(key).getDate()) : shortLabel(key),
    value: Math.round(toDisplayWeight(state, buckets.get(key))),
    title: `${byDay ? shortLabel(key) : `Week of ${shortLabel(key)}`}: ${Math.round(
      toDisplayWeight(state, buckets.get(key))
    )} ${unitLabel(state)} volume`,
  }));
}

export function bodyweightSeries(state, from, to = todayKey()) {
  return Object.entries(state.logs.bodyweight)
    .filter(([key]) => isValidKey(key) && key >= from && key <= to)
    .sort((a, b) => (a[0] < b[0] ? -1 : 1))
    .map(([key, kg]) => ({
      key,
      label: shortLabel(key),
      value: toDisplayWeight(state, kg),
      title: `${shortLabel(key)}: ${fmtWeight(state, kg)}`,
    }));
}

export function muscleBreakdown(state, from, to = todayKey()) {
  const counts = new Map();
  for (const [, log] of logEntriesBetween(state, from, to)) {
    for (const exercise of log.exercises || []) {
      const done = (exercise.sets || []).filter((set) => set.done).length;
      if (!done) continue;
      const muscle = exercise.muscle || 'Full body';
      counts.set(muscle, (counts.get(muscle) || 0) + done);
    }
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([label, value]) => ({ label, value, valueLabel: `${value} sets` }));
}

export function calendarMonth(state, monthKey, today = todayKey()) {
  const grid = monthGrid(monthKey);
  const began = trackingStart(state);
  const cells = grid.cells.map((key) => {
    const inMonth = parseKey(key).getMonth() === grid.month;
    const plan = planForDate(state, key);
    const log = state.logs.workouts[key] || null;
    let status = 'rest';
    if (log) status = 'completed';
    else if (key > today) status = plan.rest ? 'rest' : 'scheduled';
    else status = plan.rest || key < began ? 'rest' : 'missed';
    return {
      key,
      inMonth,
      isToday: key === today,
      status,
      rest: plan.rest,
      name: plan.name,
      workout: log ? log.name : '',
      volume: log ? exerciseStats(log.exercises).volume : 0,
    };
  });
  return {
    month: grid.month,
    year: grid.year,
    first: grid.first,
    cells,
    title: `${MONTHS_SHORT[grid.month]} ${grid.year}`,
  };
}

// ---------------------------------------------------------------- habits

export function enabledHabits(state) {
  return (state.habits || []).filter((habit) => habit.enabled !== false);
}

export function habitsForDate(state, key) {
  const weekday = weekdayOf(key);
  return enabledHabits(state).filter(
    (habit) => habit.days.includes(weekday) && (!habit.createdAt || habit.createdAt <= key)
  );
}

export function habitValue(state, key, habitId) {
  return Number(state.logs.habits[key]?.[habitId]) || 0;
}

export function habitDone(state, key, habit) {
  return habitValue(state, key, habit.id) >= (Number(habit.target) || 1) - 1e-9;
}

export function habitDayProgress(state, key) {
  const habits = habitsForDate(state, key);
  const done = habits.filter((habit) => habitDone(state, key, habit)).length;
  const values = habits.reduce((sum, habit) => sum + (habitValue(state, key, habit.id) || 0), 0);
  return {
    total: habits.length,
    done,
    pct: habits.length ? Math.round((done / habits.length) * 100) : 0,
    values,
  };
}

function habitSlots(state, from, to) {
  let slots = 0;
  let done = 0;
  let activeDays = 0;
  if (from > to) return { slots, done, activeDays, pct: 0 };
  for (let key = from; key <= to; key = addDays(key, 1)) {
    const habits = habitsForDate(state, key);
    if (!habits.length) continue;
    const count = habits.filter((habit) => habitDone(state, key, habit)).length;
    slots += habits.length;
    done += count;
    if (count > 0) activeDays += 1;
  }
  return { slots, done, activeDays, pct: slots ? Math.round((done / slots) * 100) : 0 };
}

export function habitStats(state, today = todayKey()) {
  const created = (state.habits || []).map((habit) => habit.createdAt).filter(isValidKey).sort();
  let start = created[0] || today;
  if (daysBetween(start, today) > 730) start = addDays(today, -730);

  let run = 0;
  let longest = 0;
  let total = 0;
  let activeDays = 0;
  if (start <= today) {
    for (let key = start; key <= today; key = addDays(key, 1)) {
      const habits = habitsForDate(state, key);
      if (!habits.length) continue;
      const done = habits.filter((habit) => habitDone(state, key, habit)).length;
      total += done;
      if (done > 0) activeDays += 1;
      if (done === habits.length) {
        run += 1;
        longest = Math.max(longest, run);
      } else {
        run = 0;
      }
    }
  }

  let streak = 0;
  let cursor = today;
  let guard = 0;
  while (guard++ < 800 && cursor >= start) {
    const habits = habitsForDate(state, cursor);
    if (!habits.length) {
      cursor = addDays(cursor, -1);
      continue;
    }
    const done = habits.filter((habit) => habitDone(state, cursor, habit)).length;
    if (done === habits.length) {
      streak += 1;
      cursor = addDays(cursor, -1);
      continue;
    }
    if (cursor === today) {
      cursor = addDays(cursor, -1);
      continue;
    }
    break;
  }

  const todayStats = habitDayProgress(state, today);
  return {
    currentStreak: streak,
    longestStreak: longest,
    totalCompleted: total,
    activeDays,
    todayDone: todayStats.done,
    todayTotal: todayStats.total,
    todayPct: todayStats.pct,
    weekPct: habitSlots(state, startOfWeek(today), today).pct,
    monthPct: habitSlots(state, startOfMonth(today), today).pct,
  };
}

export function habitStreak(state, habit, today = todayKey()) {
  let cursor = today;
  let streak = 0;
  if (!habitDone(state, today, habit)) cursor = addDays(today, -1);
  let guard = 0;
  while (guard++ < 800 && cursor >= (habit.createdAt || today)) {
    if (habit.days.includes(weekdayOf(cursor))) {
      if (!habitDone(state, cursor, habit)) break;
      streak += 1;
    }
    cursor = addDays(cursor, -1);
  }
  return streak;
}

/** Last N days for one habit: due, done and today. */
export function habitRecent(state, habit, days = 14, today = todayKey()) {
  const cells = [];
  for (let i = days - 1; i >= 0; i--) {
    const key = addDays(today, -i);
    const due = habit.days.includes(weekdayOf(key)) && key >= (habit.createdAt || key);
    cells.push({ key, due, done: due && habitDone(state, key, habit), isToday: key === today });
  }
  return cells;
}

export function habitMonth(state, habit, monthKey, today = todayKey()) {
  const grid = monthGrid(monthKey);
  return {
    ...grid,
    cells: grid.cells.map((key) => ({
      key,
      inMonth: parseKey(key).getMonth() === grid.month,
      due: habit.days.includes(weekdayOf(key)) && key >= (habit.createdAt || key),
      done: habitDone(state, key, habit),
      isToday: key === today,
      future: key > today,
    })),
  };
}

// ---------------------------------------------------------------- weekly report

/** Best estimated 1RM for one exercise in the workouts before a date. */
function bestBefore(state, name, beforeKey) {
  const target = String(name || '').toLowerCase();
  let best = 0;
  for (const [key, log] of Object.entries(state.logs.workouts)) {
    if (!isValidKey(key) || key >= beforeKey) continue;
    for (const exercise of log.exercises || []) {
      if (String(exercise.name).toLowerCase() !== target) continue;
      for (const set of exercise.sets || []) {
        if (!set.done || set.drop || !set.weight) continue;
        best = Math.max(best, e1rm(set.weight, set.reps) || 0);
      }
    }
  }
  return best;
}

/** Everything the weekly summary needs, honest about missing data. */
export function weeklyReport(state, today = todayKey()) {
  const start = startOfWeek(today);

  let completed = 0;
  let planned = 0;
  let volume = 0;
  let seconds = 0;
  let exercisesDone = 0;
  const bestThisWeek = new Map();

  const began = trackingStart(state);
  for (let key = start; key <= today; key = addDays(key, 1)) {
    if (!planForDate(state, key).rest && key >= began) planned += 1;
    const log = state.logs.workouts[key];
    if (!log) continue;
    completed += 1;
    const stats = exerciseStats(log.exercises);
    volume += stats.volume;
    seconds += Number(log.durationSec) || 0;
    for (const exercise of log.exercises || []) {
      const done = (exercise.sets || []).filter((set) => set.done && !set.drop);
      if (!done.length) continue;
      exercisesDone += 1;
      const best = done.reduce(
        (max, set) => Math.max(max, e1rm(set.weight, set.reps) || (Number(set.weight) || 0)),
        0
      );
      if (!best) continue;
      bestThisWeek.set(exercise.name, Math.max(bestThisWeek.get(exercise.name) || 0, best));
    }
  }

  const improvements = [];
  let prs = 0;
  for (const [name, best] of bestThisWeek) {
    const before = bestBefore(state, name, start);
    if (!before || best <= before) continue;
    prs += 1;
    improvements.push({
      name,
      before: toDisplayWeight(state, before),
      after: toDisplayWeight(state, best),
      delta: Math.round((toDisplayWeight(state, best) - toDisplayWeight(state, before)) * 10) / 10,
      pct: (best / before - 1) * 100,
    });
  }
  improvements.sort((a, b) => b.pct - a.pct);

  let habitSlots = 0;
  let habitDoneCount = 0;
  for (let key = start; key <= today; key = addDays(key, 1)) {
    const habits = habitsForDate(state, key);
    habitSlots += habits.length;
    habitDoneCount += habits.filter((habit) => habitDone(state, key, habit)).length;
  }

  const goal = Math.max(1, Number(state.settings?.weeklyGoal) || 3);

  return {
    start,
    completed,
    planned,
    goal,
    goalPct: Math.min(100, Math.round((completed / goal) * 100)),
    volume,
    minutes: Math.round(seconds / 60),
    exercises: exercisesDone,
    habitPct: habitSlots ? Math.round((habitDoneCount / habitSlots) * 100) : 0,
    prs,
    improvements: improvements.slice(0, 3),
  };
}

// ---------------------------------------------------------------- measurements

function measurementEntries(state) {
  return Object.entries(state.logs.measurements || {})
    .filter(([key]) => isValidKey(key))
    .map(([key, values]) => ({
      key,
      values: { ...values },
      filled: Object.values(values).filter((value) => Number(value) > 0).length,
    }))
    .filter((entry) => entry.filled > 0)
    .sort((a, b) => (a.key < b.key ? 1 : -1));
}

/** Latest measurement per field, with the value before it for the delta. */
export function measurementSummary(state) {
  const entries = measurementEntries(state);
  const latest = entries[0] || null;
  const fields = [];
  if (latest) {
    for (const [field, value] of Object.entries(latest.values)) {
      const previous = entries.slice(1).find((entry) => Number(entry.values[field]) > 0);
      fields.push({
        field,
        value: Number(value),
        previous: previous ? Number(previous.values[field]) : null,
        delta: previous ? Math.round((value - Number(previous.values[field])) * 10) / 10 : null,
      });
    }
  }
  return { latest, entries, fields };
}

// ---------------------------------------------------------------- day summary

export function daySummary(state, key) {
  const plan = planForDate(state, key);
  const log = state.logs.workouts[key] || null;
  const habits = habitsForDate(state, key).map((habit) => ({
    ...habit,
    value: habitValue(state, key, habit.id),
    done: habitDone(state, key, habit),
  }));
  return {
    date: key,
    weekday: weekdayOf(key),
    plan,
    log,
    stats: log ? exerciseStats(log.exercises) : null,
    habits,
    bodyweight: state.logs.bodyweight[key] || null,
    isFuture: key > todayKey(),
  };
}
