// Home — today at a glance: the workout, the habits, the week.
import { backupDue, getState, snoozeBackup } from '../store.js?v=4';
import {
  exerciseStats,
  habitDayProgress,
  habitStats,
  habitsForDate,
  habitValue,
  logEntriesBetween,
  monthStats,
  nextRestDay,
  nextWorkoutDay,
  planForDate,
  sessionStats,
  toDisplayWeight,
  unitLabel,
  weekOverview,
  workoutStreak,
} from '../selectors.js?v=4';
import { discardWorkout, startEmptyWorkout, startWorkout } from '../actions.js?v=4';
import {
  addDays,
  formatDate,
  formatDuration,
  formatLong,
  greeting,
  minutesOf,
  nowMinutes,
  relativeDay,
  startOfWeek,
  todayKey,
  WEEKDAYS_MIN,
} from '../date.js?v=4';
import { confirmDialog, esc, fmtNumber, icon, ring, toast } from '../ui.js?v=4';
import { navigate } from '../router.js?v=4';
import {
  avatarHTML,
  habitRowHTML,
  handleHabitAction,
  openDaySheet,
  openHabitEditor,
  openHabitSheet,
} from './shared.js?v=4';

function estimateMinutes(plan) {
  const sets = plan.exercises.reduce((sum, exercise) => sum + (Number(exercise.sets) || 0), 0);
  return Math.max(10, Math.round(sets * 2.6));
}

function heroCard(state, plan, log, session) {
  const today = todayKey();

  if (session) {
    const stats = sessionStats(session);
    return `<section class="hero">
      <div class="between">
        <p class="eyebrow">In progress</p>
        <span class="pill accent">${icon('timer', { size: 12 })}${stats.pct}%</span>
      </div>
      <h2 class="hero-title" style="margin-top:8px">${esc(session.name)}</h2>
      <p class="small muted" style="margin-top:3px">${stats.setsDone} of ${stats.setsTotal} sets done · ${esc(
        formatDuration((Date.now() - new Date(session.startedAt).getTime()) / 1000)
      )} so far</p>
      <div class="progress" style="margin-top:14px"><span style="width:${stats.pct}%"></span></div>
      <div class="row" style="margin-top:14px">
        <button class="btn primary grow" data-resume>${icon('play', { size: 15 })}Resume workout</button>
        <button class="btn ghost" data-discard-session>Discard</button>
      </div>
    </section>`;
  }

  if (log) {
    const stats = exerciseStats(log.exercises);
    return `<section class="hero">
      <div class="between">
        <p class="eyebrow">Completed today</p>
        <span class="pill green">${icon('check', { size: 12 })}Done</span>
      </div>
      <h2 class="hero-title" style="margin-top:8px">${esc(log.name)}</h2>
      <div class="row" style="gap:16px;margin-top:12px">
        <div><div class="stat-value sm">${stats.setsDone}</div><div class="stat-label">sets</div></div>
        <div><div class="stat-value sm">${fmtNumber(
          Math.round(toDisplayWeight(state, stats.volume))
        )}</div><div class="stat-label">volume ${esc(unitLabel(state))}</div></div>
        <div><div class="stat-value sm">${log.durationSec ? esc(formatDuration(log.durationSec)) : '—'}</div><div class="stat-label">duration</div></div>
      </div>
      <button class="btn ghost block" style="margin-top:16px" data-open-today>${icon('note', { size: 16 })}View workout</button>
    </section>`;
  }

  if (plan.rest) {
    const upNext = nextWorkoutDay(state, today);
    return `<section class="hero">
      <div class="between">
        <p class="eyebrow">Today</p>
        <span class="pill">${icon('moon', { size: 12 })}Rest day</span>
      </div>
      <div class="row" style="margin-top:14px;gap:14px">
        <span style="width:52px;height:52px;border-radius:50%;display:grid;place-items:center;background:var(--accent-soft);color:var(--accent);flex:none">
          ${icon('moon', { size: 24 })}
        </span>
        <div class="grow">
          <h2 class="hero-title">Rest day</h2>
          <p class="small muted" style="margin-top:2px">Recovery is part of the plan. Sleep, water, easy movement.</p>
        </div>
      </div>
      ${
        upNext
          ? `<div class="between" style="margin-top:16px;padding-top:14px;border-top:1px solid var(--hairline)">
              <div>
                <p class="field-label">Next workout</p>
                <p class="item-name" style="margin-top:2px">${esc(upNext.plan.name)}</p>
              </div>
              <span class="pill">${esc(formatDate(upNext.key, { weekday: 'long' }))}</span>
            </div>`
          : ''
      }
      <div class="row" style="margin-top:14px">
        <button class="btn ghost grow" data-go-workouts>View plan</button>
        <button class="btn primary grow" data-train-anyway>${icon('play', { size: 14 })}Train anyway</button>
      </div>
    </section>`;
  }

  const sets = plan.exercises.reduce((sum, exercise) => sum + (Number(exercise.sets) || 0), 0);
  const preview = plan.exercises.slice(0, 4);
  return `<section class="hero">
    <div class="between">
      <p class="eyebrow">Today's workout</p>
      <span class="pill accent">${esc(plan.splitName)}</span>
    </div>
    <h2 class="hero-title" style="margin-top:8px">${esc(plan.name)}</h2>
    <p class="small muted" style="margin-top:3px">${plan.exercises.length} exercises · ${sets} sets · about ${estimateMinutes(
      plan
    )} min</p>
    <div class="list" style="margin-top:10px">
      ${preview
        .map(
          (exercise) => `<div class="list-item" style="padding:8px 0">
            <span style="width:6px;height:6px;border-radius:50%;background:var(--accent);flex:none"></span>
            <div class="item-main">
              <p class="item-name" style="font-size:14.5px">${esc(exercise.name)}</p>
            </div>
            <span class="tiny muted tabular">${exercise.sets} × ${esc(exercise.reps)}</span>
          </div>`
        )
        .join('')}
      ${
        plan.exercises.length > preview.length
          ? `<p class="tiny muted" style="padding-top:8px">+ ${plan.exercises.length - preview.length} more</p>`
          : ''
      }
    </div>
    <button class="btn primary block" style="margin-top:14px;height:48px;font-size:16px" data-start>
      ${icon('play', { size: 16 })}Start workout
    </button>
  </section>`;
}

export function renderHome(view, state) {
  view.onchange = null;
  view.oninput = null;
  view.onpointerdown = null;

  const today = todayKey();
  const plan = planForDate(state, today);
  const log = state.logs.workouts[today] || null;
  const session = state.session;
  const habits = habitsForDate(state, today);
  const progress = habitDayProgress(state, today);
  const stats = habitStats(state, today);
  const streak = workoutStreak(state, today);
  const month = monthStats(state, today);
  const rest = nextRestDay(state, today);
  const week = weekOverview(state, today);

  const weekStart = startOfWeek(today);
  const weekVolume = logEntriesBetween(state, weekStart, today).reduce(
    (sum, [, entry]) => sum + exerciseStats(entry.exercises).volume,
    0
  );

  const weekDone = week.filter((day) => day.status === 'completed').length;
  const weeklyGoal = Math.max(1, Number(state.settings.weeklyGoal) || 3);
  const goalLeft = Math.max(0, weeklyGoal - weekDone);
  const trainingLeft = week.filter((day) => day.key > today && !day.plan.rest).length;
  const recent = logEntriesBetween(state, addDays(today, -60), today)
    .slice(-3)
    .reverse();
  const hello = state.settings.greeting || greeting();

  const dueHabit = habits.find(
    (habit) => habit.time && habitValue(state, today, habit.id) < habit.target && nowMinutes() >= (minutesOf(habit.time) ?? 9999)
  );

  const habitRows = habits.length
    ? habits.map((habit) => habitRowHTML(state, habit, today)).join('')
    : `<p class="hint" style="padding:6px 0 12px">No habits for today. Add one to start a small daily win.</p>`;

  view.innerHTML = `
    <header class="view-head">
      <div class="between">
        <p class="eyebrow">${esc(formatLong(today))}</p>
        <button class="chip" data-go-settings aria-label="Open settings">
          ${avatarHTML(state, { size: 20, cls: 'sm' })}
          <span>${esc(state.settings.name)}</span>
          ${icon('chevronRight', { size: 13 })}
        </button>
      </div>
      <h1 class="title" style="margin-top:12px">${esc(hello)},<br />${esc(state.settings.name)}</h1>
      <p class="subtitle">${esc(state.settings.customGoal || state.settings.goal)}${
        streak > 0 ? ` · ${streak} workout streak` : ''
      }</p>
    </header>

    <div class="stack">
      ${
        state.settings.name === 'Athlete'
          ? `<div class="banner">${icon('sparkles', { size: 16 })}<span class="grow">Make Reps yours. Add your name, goal and colours.</span><button class="btn small ghost" data-go-settings>Set up</button></div>`
          : ''
      }
      ${
        backupDue()
          ? `<div class="banner amber">${icon('database', { size: 15 })}<span class="grow">Your history lives only on this device. Save a backup file.</span><button class="btn small ghost" data-backup>Back up</button><button class="btn-icon plain" data-backup-later aria-label="Remind me next week">${icon('x', {
              size: 15,
            })}</button></div>`
          : ''
      }
      ${heroCard(state, plan, log, session)}

      <section class="card">
        <div class="row" style="gap:14px">
          ${ring(Math.min(100, Math.round((weekDone / weeklyGoal) * 100)), {
            size: 58,
            stroke: 6,
            label: `${weekDone}/${weeklyGoal}`,
          })}
          <div class="grow">
            <div class="between">
              <h2 class="card-title">Weekly goal</h2>
              <span class="pill ${goalLeft === 0 ? 'green' : 'accent'}">${
                goalLeft === 0 ? `${icon('check', { size: 12 })}Reached` : `${goalLeft} to go`
              }</span>
            </div>
            <p class="item-meta" style="margin-top:2px">${weekDone} of ${weeklyGoal} workouts done this week${
              trainingLeft ? ` · ${trainingLeft} training day${trainingLeft === 1 ? '' : 's'} left` : ''
            }</p>
            <div class="progress thin" style="margin-top:8px"><span style="width:${Math.min(
              100,
              Math.round((weekDone / weeklyGoal) * 100)
            )}%"></span></div>
          </div>
        </div>
      </section>

      <section class="card">
        <div class="stats-grid three">
          <div class="stat">
            <div class="stat-value">${streak}${streak > 0 ? icon('flame', { size: 15, cls: 'muted' }) : ''}</div>
            <div class="stat-label">Workout streak</div>
          </div>
          <div class="stat">
            <div class="stat-value">${month.completed}${
              month.scheduled ? `<span class="muted" style="font-size:14px">/${month.scheduled}</span>` : ''
            }</div>
            <div class="stat-label">This month</div>
          </div>
          <div class="stat">
            <div class="stat-value">${fmtNumber(Math.round(toDisplayWeight(state, weekVolume)))}</div>
            <div class="stat-label">Volume ${esc(unitLabel(state))}</div>
          </div>
        </div>
        <div class="divider"></div>
        <div class="between">
          <div class="row" style="gap:8px">
            <span class="setting-icon" style="width:28px;height:28px">${icon('moon', { size: 15 })}</span>
            <span class="small">Next rest day</span>
          </div>
          <span class="small muted">${
            rest ? esc(formatDate(rest.key, { weekday: 'long' })) : 'None soon'
          }</span>
        </div>
      </section>

      ${
        dueHabit
          ? `<div class="banner amber">${icon('bell', { size: 15 })}<span class="grow">${esc(
              dueHabit.name
            )} is due now.</span><button class="btn small ghost" data-open-habit="${dueHabit.id}">Open</button></div>`
          : ''
      }

      <section class="card">
        <div class="between">
          <div>
            <h2 class="card-title">Daily habits</h2>
            <p class="item-meta">${progress.done} of ${progress.total} today${
              stats.todayTotal ? ` · ${stats.weekPct}% this week` : ''
            }${stats.currentStreak > 0 ? ` · ${stats.currentStreak} day streak` : ''}</p>
          </div>
          <div class="row" style="gap:4px">
            <button class="btn-icon plain" data-manage-habits aria-label="Manage habits">${icon('settings', {
              size: 18,
            })}</button>
            <button class="btn-icon" data-add-habit aria-label="Add habit">${icon('plus', { size: 18 })}</button>
          </div>
        </div>
        <div class="progress thin" style="margin:9px 0 2px"><span style="width:${progress.pct}%"></span></div>
        <div class="list">${habitRows}</div>
        ${
          habits.length
            ? `<button class="btn ghost block small" style="margin-top:10px" data-add-habit>${icon('plus', {
                size: 14,
              })}New habit</button>`
            : ''
        }
      </section>

      <section class="card">
        <div class="between">
          <h2 class="card-title">This week</h2>
          <button class="btn small ghost" data-go-workouts>Plan${icon('chevronRight', { size: 13 })}</button>
        </div>
        <div class="week-strip" style="margin-top:12px">
          ${week
            .map((day) => {
              const done = day.status === 'completed';
              const training = !day.plan.rest;
              return `<button class="week-day ${training ? 'training' : ''} ${day.isToday ? 'today' : ''}"
                data-open-day="${day.key}" aria-label="${esc(formatDate(day.key))}">
                <span class="dow">${WEEKDAYS_MIN[day.weekday]}</span>
                <span class="dot" style="${done ? 'background:var(--green)' : ''}"></span>
                <span class="label">${esc(done ? day.log.name : day.plan.rest ? 'Rest' : day.plan.name)}</span>
              </button>`;
            })
            .join('')}
        </div>
      </section>

      <section class="card">
        <div class="between">
          <h2 class="card-title">Recent activity</h2>
          <button class="btn small ghost" data-go-progress>Open progress${icon('chevronRight', { size: 13 })}</button>
        </div>
        ${
          recent.length
            ? `<div class="list">${recent
                .map(([key, entry]) => {
                  const stats = exerciseStats(entry.exercises);
                  return `<button class="list-item tappable" data-open-day="${key}" style="padding:9px 0">
                    <span class="setting-icon" style="width:30px;height:30px">${icon('dumbbell', { size: 15 })}</span>
                    <span class="item-main">
                      <span class="item-name" style="display:block;font-size:14.5px">${esc(
                        entry.name || 'Workout'
                      )}</span>
                      <span class="item-meta" style="display:block">${esc(relativeDay(key))} · ${stats.setsDone} sets${
                        entry.durationSec ? ` · ${esc(formatDuration(entry.durationSec))}` : ''
                      }</span>
                    </span>
                    <span class="chev">${icon('chevronRight', { size: 16 })}</span>
                  </button>`;
                })
                .join('')}</div>`
            : `<p class="hint" style="padding:6px 0 2px">No workouts yet. Your first session will show here.</p>`
        }
      </section>
    </div>`;

  view.onclick = async (event) => {
    const target = event.target;

    if (handleHabitAction(event, today)) return;

    const addHabit = target.closest('[data-add-habit]');
    if (addHabit) {
      openHabitEditor();
      return;
    }

    const habitInfo = target.closest('[data-habit-row]');
    if (habitInfo) {
      openHabitSheet(habitInfo.dataset.habitRow);
      return;
    }

    const openHabit = target.closest('[data-open-habit]');
    if (openHabit) {
      openHabitSheet(openHabit.dataset.openHabit);
      return;
    }

    if (target.closest('[data-backup]')) {
      navigate('settings');
      return;
    }

    if (target.closest('[data-backup-later]')) {
      snoozeBackup(7);
      renderHome(view, getState());
      return;
    }

    const start = target.closest('[data-start]');
    if (start) {
      if (startWorkout({ key: today })) navigate('session');
      else if (getState().session) navigate('session');
      else toast('There is no workout planned for today.');
      return;
    }

    if (target.closest('[data-resume]')) {
      navigate('session');
      return;
    }

    if (target.closest('[data-discard-session]')) {
      const ok = await confirmDialog({
        title: 'Discard this workout?',
        message: 'Sets you logged in this session will be deleted. Saved workouts are not touched.',
        confirmLabel: 'Discard',
        danger: true,
      });
      if (ok) {
        discardWorkout();
        toast('Workout discarded.');
      }
      return;
    }

    if (target.closest('[data-train-anyway]')) {
      if (startEmptyWorkout('Workout')) navigate('session');
      return;
    }

    if (target.closest('[data-open-today]')) {
      openDaySheet(today);
      return;
    }

    const day = target.closest('[data-open-day]');
    if (day) {
      openDaySheet(day.dataset.openDay);
      return;
    }

    if (target.closest('[data-go-workouts]')) navigate('workouts');
    else if (target.closest('[data-go-progress]')) navigate('progress');
    else if (target.closest('[data-go-settings]')) navigate('settings');
    else if (target.closest('[data-manage-habits]')) navigate('settings');
  };
}
