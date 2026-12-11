// Read-only derived data. Everything here is computed from saved records.
import {
  addDays,
  startOfWeek,
  startOfMonth,
  monthGrid,
  parseKey,
  todayKey,
  weekdayOf,
  daysBetween,
  isValidKey,
  MONTHS_SHORT,
  minutesOf,
  nowMinutes,
} from './date.js';

export function getProfile(state, id = state.activeProfile) {
  return state.profiles[id] || state.profiles.manuel;
}

export function otherProfileId(id) {
  return id === 'manuel' ? 'girlfriend' : 'manuel';
}

// ---------------------------------------------------------------- workouts

export function dayPlan(profile, key) {
  const weekday = weekdayOf(key);
  const day = profile.schedule[weekday];
  if (!day) {
    return { date: key, weekday, name: 'Rest day', rest: true, notes: '', exercises: [] };
  }
  return {
    date: key,
    weekday,
    name: day.name,
    rest: !!day.rest,
    notes: day.notes || '',
    exercises: day.rest ? [] : day.exercises.map((ex) => ({ ...ex })),
  };
}

/**
 * The workout record shown for a date.
 * Past dates with a saved log are frozen snapshots (history never changes
 * when the weekly plan is edited later). Today/future days follow the plan.
 */
export function workoutLog(profile, key, today = todayKey()) {
  const plan = dayPlan(profile, key);
  const saved = profile.logs.workouts[key];

  // past days are frozen snapshots: history must not change when the plan does
  if (saved && key < today) {
    return {
      date: key,
      name: saved.name || plan.name,
      notes: saved.notes || '',
      exercises: saved.exercises.map((ex) => ({ ...ex })),
      frozen: true,
      hasSavedData: true,
    };
  }
  if (plan.rest) return null;

  const savedExercises = saved?.exercises || [];
  const byId = new Map(savedExercises.map((ex) => [ex.id, ex]));
  const exercises = plan.exercises.map((ex) => {
    const old = byId.get(ex.id);
    return {
      ...ex,
      note: old ? old.note || '' : ex.note || '',
      weight: old?.weight || '',
      done: Boolean(old?.done),
    };
  });
  // keep exercises that were logged but later removed from the plan,
  // so editing the plan never silently deletes real training data
  for (const old of savedExercises) {
    if (plan.exercises.some((ex) => ex.id === old.id)) continue;
    if (old.done || old.weight || old.note) exercises.push({ ...old });
  }
  return {
    date: key,
    name: plan.name,
    notes: saved?.notes || plan.notes || '',
    exercises,
    frozen: false,
    hasSavedData: Boolean(saved),
  };
}

export function workoutProgress(log) {
  const total = log?.exercises?.length || 0;
  const done = log?.exercises?.filter((ex) => ex.done).length || 0;
  return {
    total,
    done,
    pct: total ? Math.round((done / total) * 100) : 0,
    complete: total > 0 && done === total,
    started: done > 0,
  };
}

export function isWorkoutComplete(profile, key, today = todayKey()) {
  const log = workoutLog(profile, key, today);
  return Boolean(log && workoutProgress(log).complete);
}

/** Scheduled workout days in a row that were completed. Rest days are skipped. */
export function workoutStreak(profile, today = todayKey()) {
  let cursor = today;
  let streak = 0;
  const oldest = profile.createdAt || addDays(today, -365);

  // today's unfinished workout does not break a streak yet
  if (!dayPlan(profile, cursor).rest && !isWorkoutComplete(profile, cursor, today)) {
    cursor = addDays(cursor, -1);
  }
  let guard = 0;
  while (guard++ < 1500) {
    if (cursor < oldest) break;
    const plan = dayPlan(profile, cursor);
    if (!plan.rest) {
      if (isWorkoutComplete(profile, cursor, today)) streak++;
      else break;
    }
    cursor = addDays(cursor, -1);
  }
  return streak;
}

export function workoutHistory(profile, today = todayKey()) {
  return Object.entries(profile.logs.workouts)
    .filter(([key]) => isValidKey(key))
    .map(([key, saved]) => {
      const exercises = (saved.exercises || []).map((ex) => ({ ...ex }));
      const done = exercises.filter((ex) => ex.done).length;
      const hasData =
        done > 0 ||
        exercises.some((ex) => ex.weight) ||
        Boolean(saved.notes?.trim()) ||
        exercises.some((ex) => ex.note?.trim());
      return {
        date: key,
        name: saved.name || 'Workout',
        notes: saved.notes || '',
        exercises,
        done,
        total: exercises.length,
        complete: exercises.length > 0 && done === exercises.length,
        hasData,
      };
    })
    .filter((entry) => entry.hasData)
    .sort((a, b) => (a.date < b.date ? 1 : -1));
}

// ---------------------------------------------------------------- habits

export function scheduledHabits(profile, key) {
  const weekday = weekdayOf(key);
  return profile.habits.filter(
    (habit) => habit.days.includes(weekday) && (!habit.createdAt || habit.createdAt <= key)
  );
}

export function habitDoneIds(profile, key) {
  return profile.logs.habits[key] || [];
}

export function isHabitDone(profile, key, habitId) {
  return habitDoneIds(profile, key).includes(habitId);
}

/** 0 none, 1 some, 2 most, 3 all scheduled habits done. */
export function dayHabitLevel(profile, key) {
  const scheduled = scheduledHabits(profile, key);
  if (!scheduled.length) return 0;
  const done = habitDoneIds(profile, key).filter((id) =>
    scheduled.some((habit) => habit.id === id)
  ).length;
  if (done === 0) return 0;
  if (done === scheduled.length) return 3;
  return done / scheduled.length < 0.5 ? 1 : 2;
}

function slotStats(profile, from, to) {
  let slots = 0;
  let done = 0;
  let activeDays = 0;
  if (from > to) return { slots, done, activeDays, pct: 0 };
  for (let key = from; key <= to; key = addDays(key, 1)) {
    const scheduled = scheduledHabits(profile, key);
    if (!scheduled.length) continue;
    const ids = habitDoneIds(profile, key);
    const count = scheduled.filter((habit) => ids.includes(habit.id)).length;
    slots += scheduled.length;
    done += count;
    if (count > 0) activeDays++;
  }
  return { slots, done, activeDays, pct: slots ? Math.round((done / slots) * 100) : 0 };
}

export function habitStats(profile, today = todayKey()) {
  const created = profile.habits.map((h) => h.createdAt).filter(isValidKey).sort();
  let start = created[0] || today;
  if (daysBetween(start, today) > 1825) start = addDays(today, -1825);

  let run = 0;
  let longest = 0;
  let total = 0;
  let activeDays = 0;
  if (start <= today) {
    for (let key = start; key <= today; key = addDays(key, 1)) {
      const scheduled = scheduledHabits(profile, key);
      if (!scheduled.length) continue;
      const ids = habitDoneIds(profile, key);
      const done = scheduled.filter((habit) => ids.includes(habit.id)).length;
      total += done;
      if (done > 0) activeDays++;
      if (done === scheduled.length) {
        run += 1;
        longest = Math.max(longest, run);
      } else {
        run = 0;
      }
    }
  }

  // current streak walks backwards; an unfinished today does not break it
  let streak = 0;
  let cursor = today;
  let guard = 0;
  while (guard++ < 1500 && cursor >= start) {
    const scheduled = scheduledHabits(profile, cursor);
    if (!scheduled.length) {
      cursor = addDays(cursor, -1);
      continue;
    }
    const ids = habitDoneIds(profile, cursor);
    const done = scheduled.filter((habit) => ids.includes(habit.id)).length;
    if (done === scheduled.length) {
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

  const month = slotStats(profile, startOfMonth(today), today);
  const week = slotStats(profile, startOfWeek(today), today);

  return {
    currentStreak: streak,
    longestStreak: longest,
    totalCompleted: total,
    monthPct: month.pct,
    weekPct: week.pct,
    activeDays,
    todayDone: habitDoneIds(profile, today).length,
  };
}

// ---------------------------------------------------------------- creatine

export function creatineTaken(profile, key = todayKey()) {
  return Boolean(profile.logs.creatine[key]?.taken);
}

export function creatineStats(profile, today = todayKey(), windowDays = 30) {
  const settings = profile.creatine;
  const enabled = Boolean(settings?.enabled);
  const since = isValidKey(settings?.enabledSince) ? settings.enabledSince : today;
  let from = addDays(today, -(windowDays - 1));
  if (since > from) from = since;
  if (from > today) from = today;

  let days = 0;
  let taken = 0;
  for (let key = from; key <= today; key = addDays(key, 1)) {
    days += 1;
    if (creatineTaken(profile, key)) taken += 1;
  }

  let streak = 0;
  let cursor = creatineTaken(profile, today) ? today : addDays(today, -1);
  let guard = 0;
  while (guard++ < 400 && cursor >= since) {
    if (creatineTaken(profile, cursor)) {
      streak += 1;
      cursor = addDays(cursor, -1);
    } else break;
  }

  const dueTime = minutesOf(settings?.time);
  return {
    enabled,
    time: settings?.time || '09:00',
    takenToday: creatineTaken(profile, today),
    pct: days ? Math.round((taken / days) * 100) : 0,
    taken,
    days,
    streak,
    due: enabled && !creatineTaken(profile, today) && dueTime !== null && nowMinutes() >= dueTime,
  };
}

// ---------------------------------------------------------------- graph

export function heatmapData(profile, today = todayKey(), months = 12) {
  const startLimit = addDays(today, -(months * 30 + 4));
  const firstCol = addDays(startLimit, -weekdayOf(startLimit));
  const columns = [];

  for (let colStart = firstCol; colStart <= today; colStart = addDays(colStart, 7)) {
    const cells = [];
    for (let i = 0; i < 7; i++) {
      const key = addDays(colStart, i);
      const future = key > today;
      const before = key < startLimit;
      cells.push({
        key,
        level: future || before ? 0 : dayHabitLevel(profile, key),
        disabled: future || before,
        isToday: key === today,
      });
    }
    columns.push(cells);
  }

  const labels = [];
  let lastMonth = -1;
  columns.forEach((cells, index) => {
    const month = parseKey(cells[0].key).getMonth();
    if (month !== lastMonth) {
      labels.push({ index, text: MONTHS_SHORT[month] });
      lastMonth = month;
    }
  });

  return { columns, labels };
}

export function calendarData(profile, key) {
  const grid = monthGrid(key);
  const cells = grid.cells.map((dateKeyValue) => {
    const inMonth = parseKey(dateKeyValue).getMonth() === grid.month;
    return {
      key: dateKeyValue,
      inMonth,
      level: inMonth ? dayHabitLevel(profile, dateKeyValue) : 0,
      isToday: dateKeyValue === todayKey(),
      isFuture: dateKeyValue > todayKey(),
      hasWorkout: !dayPlan(profile, dateKeyValue).rest,
    };
  });
  return { ...grid, cells };
}

// ---------------------------------------------------------------- week

export function weekStats(profile, today = todayKey()) {
  const weekStart = startOfWeek(today);
  let workoutsScheduled = 0;
  let workoutsCompleted = 0;
  let exercisesDone = 0;
  let habitSlots = 0;
  let habitsDone = 0;
  let creatineDays = 0;
  let creatineTakenDays = 0;

  for (let i = 0; i < 7; i++) {
    const key = addDays(weekStart, i);
    const plan = dayPlan(profile, key);
    if (!plan.rest) workoutsScheduled += 1;

    if (key <= today) {
      if (!plan.rest) {
        const log = workoutLog(profile, key, today);
        const progress = workoutProgress(log);
        if (progress.complete) workoutsCompleted += 1;
        exercisesDone += progress.done;
      }
      const scheduled = scheduledHabits(profile, key);
      const ids = habitDoneIds(profile, key);
      habitSlots += scheduled.length;
      habitsDone += scheduled.filter((habit) => ids.includes(habit.id)).length;

      const since = profile.creatine.enabledSince;
      if (profile.creatine.enabled && since && key >= since) {
        creatineDays += 1;
        if (creatineTaken(profile, key)) creatineTakenDays += 1;
      }
    }
  }

  return {
    weekStart,
    workoutsScheduled,
    workoutsCompleted,
    exercisesDone,
    habitsDone,
    habitPct: habitSlots ? Math.round((habitsDone / habitSlots) * 100) : 0,
    creatineDays,
    creatineTakenDays,
    creatinePct: creatineDays ? Math.round((creatineTakenDays / creatineDays) * 100) : 0,
  };
}

export function weekSeries(profile, today = todayKey()) {
  const weekStart = startOfWeek(today);
  return Array.from({ length: 7 }, (_, i) => {
    const key = addDays(weekStart, i);
    const scheduled = scheduledHabits(profile, key);
    const ids = habitDoneIds(profile, key);
    const done = scheduled.filter((habit) => ids.includes(habit.id)).length;
    const plan = dayPlan(profile, key);
    const log = plan.rest ? null : workoutLog(profile, key, today);
    return {
      key,
      weekday: weekdayOf(key),
      habitsDone: done,
      habitSlots: scheduled.length,
      habitPct: scheduled.length ? Math.round((done / scheduled.length) * 100) : 0,
      level: key <= today ? dayHabitLevel(profile, key) : 0,
      creatine: creatineTaken(profile, key),
      rest: plan.rest,
      workoutComplete: Boolean(log && workoutProgress(log).complete),
      future: key > today,
    };
  });
}

/** Everything shown in the day detail sheet. */
export function daySummary(profile, key) {
  const plan = dayPlan(profile, key);
  const log = plan.rest ? null : workoutLog(profile, key);
  const scheduled = scheduledHabits(profile, key);
  const ids = habitDoneIds(profile, key);
  return {
    date: key,
    weekday: weekdayOf(key),
    plan,
    log,
    progress: log ? workoutProgress(log) : null,
    habits: scheduled.map((habit) => ({ ...habit, done: ids.includes(habit.id) })),
    creatine: {
      enabled: Boolean(profile.creatine.enabled),
      taken: creatineTaken(profile, key),
    },
    isFuture: key > todayKey(),
  };
}
