// Home dashboard — today's activity, in one short scroll.
import { getState } from '../store.js';
import {
  creatineStats,
  dayPlan,
  habitDoneIds,
  scheduledHabits,
  weekStats,
  workoutLog,
  workoutProgress,
  workoutStreak,
} from '../selectors.js';
import {
  completeWorkout,
  setCreatineTaken,
  toggleExerciseDone,
  toggleHabit,
} from '../actions.js';
import { formatLong, greeting, timeLabel, todayKey } from '../date.js';
import { esc, icon, ring, toast } from '../ui.js';
import { navigate } from '../router.js';
import { motivation, openProfileSwitcher, profileChip } from './shared.js';

export function renderHome(view, profile) {
  view.onchange = null;
  const today = todayKey();
  const plan = dayPlan(profile, today);
  const log = plan.rest ? null : workoutLog(profile, today);
  const progress = log ? workoutProgress(log) : { total: 0, done: 0, pct: 0, complete: false };
  const habits = scheduledHabits(profile, today);
  const doneIds = habitDoneIds(profile, today);
  const habitDone = habits.filter((habit) => doneIds.includes(habit.id)).length;
  const habitPct = habits.length ? Math.round((habitDone / habits.length) * 100) : 0;
  const creatine = creatineStats(profile, today);
  const week = weekStats(profile, today);
  const streak = workoutStreak(profile, today);

  const workoutCard = plan.rest
    ? `<section class="card">
        <div class="between">
          <div>
            <p class="eyebrow">Today</p>
            <h2 class="card-title" style="font-size:24px;margin-top:4px">Rest day</h2>
            <p class="small muted" style="margin-top:4px">Recovery is part of the plan.</p>
          </div>
          <span class="pill grey" style="height:30px;padding:0 12px;letter-spacing:0.08em">REST DAY</span>
        </div>
      </section>`
    : `<section class="card">
        <div class="between" style="align-items:flex-start">
          <div class="grow">
            <p class="eyebrow">Today's workout</p>
            <h2 class="card-title" style="font-size:21px;margin-top:3px">${esc(log.name)}</h2>
            <p class="small muted" style="margin-top:3px">${progress.done} of ${progress.total} exercises done</p>
          </div>
          ${ring(progress.pct, { size: 58 })}
        </div>
        <div class="progress" style="margin-top:14px"><span style="width:${progress.pct}%"></span></div>
        <div class="list" style="margin-top:4px">
          ${log.exercises
            .map(
              (ex) => `<div class="list-item" style="padding:11px 0">
                <button class="check" role="checkbox" aria-checked="${ex.done}" data-ex="${ex.id}"
                  aria-label="${esc(ex.name)}">${icon('check')}</button>
                <div class="item-main">
                  <p class="item-name ${ex.done ? 'done' : ''}">${esc(ex.name)}</p>
                  <p class="item-meta">${ex.sets} × ${esc(ex.reps || '—')}${ex.weight ? ` · ${esc(ex.weight)} kg` : ''}</p>
                </div>
              </div>`
            )
            .join('')}
        </div>
        <div class="row" style="margin-top:12px">
          ${
            progress.complete
              ? `<span class="pill green" style="height:34px;padding:0 12px">${icon('check', { size: 15 })}Workout complete</span>
                 <button class="btn ghost small" data-open-workouts>Review</button>`
              : `<button class="btn primary small" data-complete-workout>${icon('check', { size: 16 })}Mark complete</button>
                 <button class="btn ghost small" data-open-workouts>${icon('dumbbell', { size: 15 })}Open</button>`
          }
        </div>
      </section>`;

  const creatineCard = `<section class="card tight">
    <div class="between">
      <div class="row">
        <span style="width:34px;height:34px;border-radius:11px;display:grid;place-items:center;background:var(--green-soft);color:var(--green)">
          ${icon('droplet', { size: 18 })}
        </span>
        <div>
          <p class="card-title">Creatine</p>
          <p class="small muted">${
            !creatine.enabled
              ? 'Reminders off'
              : creatine.takenToday
                ? `Taken today · ${creatine.streak} day streak`
                : creatine.due
                  ? 'Due now — mark it when you take it'
                  : `Reminder at ${timeLabel(creatine.time)}`
          }</p>
        </div>
      </div>
      ${
        creatine.enabled
          ? `<button class="btn small ${creatine.takenToday ? 'ghost' : 'primary'}" data-creatine>
              ${creatine.takenToday ? 'Undo' : 'Mark taken'}
            </button>`
          : `<button class="btn small ghost" data-open-profile>Turn on</button>`
      }
    </div>
  </section>`;

  const habitsCard = `<section class="card">
    <div class="between">
      <h2 class="card-title">Habits</h2>
      <span class="pill ${habitPct === 100 ? 'green' : ''}">${habitDone} / ${habits.length}</span>
    </div>
    ${
      habits.length
        ? `<div class="progress" style="margin-top:10px"><span style="width:${habitPct}%"></span></div>
           <div class="list" style="margin-top:4px">
             ${habits
               .map(
                 (habit) => `<div class="list-item" style="padding:10px 0">
                   <button class="check square" role="checkbox" aria-checked="${doneIds.includes(habit.id)}"
                     data-habit="${habit.id}" aria-label="${esc(habit.name)}">${icon('check')}</button>
                   <div class="item-main"><p class="item-name ${doneIds.includes(habit.id) ? 'done' : ''}" style="font-size:14.5px">${esc(habit.name)}</p></div>
                 </div>`
               )
               .join('')}
           </div>`
        : '<p class="hint" style="margin-top:8px">No habits scheduled today. Add some in the Habits tab.</p>'
    }
  </section>`;

  view.innerHTML = `
    <header class="view-head">
      <div class="between">
        <p class="eyebrow">${esc(formatLong(today))}</p>
        ${profileChip(profile)}
      </div>
      <h1 class="title" style="margin-top:10px">${greeting()}, ${esc(profile.name)}</h1>
      <p class="subtitle">${esc(motivation(today))}</p>
    </header>

    <div class="stack">
      ${workoutCard}
      ${creatineCard}
      ${habitsCard}

      <section class="card">
        <div class="between">
          <h2 class="card-title">This week</h2>
          <button class="btn small ghost" data-open-habits>${icon('habits', { size: 15 })}Progress</button>
        </div>
        <div class="stats-grid" style="margin-top:12px">
          <div class="stat">
            <div class="stat-value">${streak}${streak > 0 ? icon('flame', { size: 16, cls: 'green' }) : ''}</div>
            <div class="stat-label">Workout streak</div>
          </div>
          <div class="stat">
            <div class="stat-value">${week.workoutsCompleted}<span class="muted" style="font-size:14px">/${week.workoutsScheduled}</span></div>
            <div class="stat-label">Workouts this week</div>
          </div>
          <div class="stat">
            <div class="stat-value">${week.habitPct}%</div>
            <div class="stat-label">Habits this week</div>
          </div>
          <div class="stat">
            <div class="stat-value">${week.exercisesDone}</div>
            <div class="stat-label">Exercises done</div>
          </div>
        </div>
      </section>
    </div>`;

  view.onclick = (event) => {
    const target = event.target;
    const exercise = target.closest('[data-ex]');
    if (exercise) {
      toggleExerciseDone(profile.id, today, exercise.dataset.ex);
      const fresh = getState();
      const updated = workoutProgress(workoutLog(fresh.profiles[profile.id], today));
      if (updated.complete) toast('Workout complete.');
      return;
    }
    const habit = target.closest('[data-habit]');
    if (habit) {
      toggleHabit(profile.id, today, habit.dataset.habit);
      return;
    }
    if (target.closest('[data-creatine]')) {
      setCreatineTaken(profile.id, today, !creatine.takenToday);
      toast(creatine.takenToday ? 'Creatine unchecked.' : 'Creatine taken.');
      return;
    }
    if (target.closest('[data-complete-workout]')) {
      completeWorkout(profile.id, today);
      toast('Workout complete.');
      return;
    }
    if (target.closest('[data-switch-profile]')) {
      openProfileSwitcher();
      return;
    }
    if (target.closest('[data-open-workouts]')) navigate('workouts');
    else if (target.closest('[data-open-habits]')) navigate('habits');
    else if (target.closest('[data-open-profile]')) navigate('profile');
  };
}
