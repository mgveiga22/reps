// Settings: personalisation, appearance, workouts, habits, notifications, data.
import {
  GOALS,
  autoBackupInfo,
  buildBackup,
  lastBackup,
  markBackup,
  parseBackup,
  replaceState,
  restoreAutoBackup,
  savePhotos,
} from '../store.js?v=4';
import { resetAllData, resetHistory, setSettings, updateHabit } from '../actions.js?v=4';
import { workoutHistory } from '../selectors.js?v=4';
import { notificationState, requestNotificationPermission } from '../reminders.js?v=4';
import { PALETTES } from '../theme.js?v=4';
import { confirmDialog, esc, icon, imageFileToDataUrl, openSheet, requestRender, toast } from '../ui.js?v=4';
import { formatDate, timeLabel, todayKey, WEEKDAYS_SHORT } from '../date.js?v=4';
import { navigate } from '../router.js?v=4';
import { avatarHTML, openHabitEditor, openRestPicker, openTextSheet } from './shared.js?v=4';

const GOAL_ORDER = [1, 2, 3, 4, 5, 6, 0];

const goalText = (settings) => settings.customGoal || settings.goal || 'Set a goal';

function dayLabel(days = []) {
  if (days.length === 7) return 'Every day';
  return GOAL_ORDER.filter((day) => days.includes(day))
    .map((day) => WEEKDAYS_SHORT[day].slice(0, 2))
    .join(' ');
}

function notificationCopy() {
  const info = notificationState();
  if (!info.supported) {
    return {
      label: 'Unavailable',
      text: 'This browser does not support notifications. In-app reminders still work while the app is open.',
    };
  }
  if (info.permission === 'granted') {
    return { label: 'Allowed', text: 'Notifications are allowed on this device.' };
  }
  if (info.permission === 'denied') {
    return { label: 'Blocked', text: 'Blocked. Allow notifications in your browser settings to turn them on.' };
  }
  return { label: 'Enable', text: 'Ask this browser for permission.' };
}

function download(filename, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}

function csvCell(value) {
  const text = String(value ?? '');
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function exportCsv(state) {
  const rows = [['date', 'workout', 'exercise', 'muscle', 'set', 'weight_kg', 'reps', 'volume', 'drop_set']];
  const keys = Object.keys(state.logs.workouts).filter(Boolean).sort();
  for (const key of keys) {
    const log = state.logs.workouts[key];
    for (const exercise of log.exercises || []) {
      (exercise.sets || []).forEach((set, index) => {
        if (!set.done) return;
        rows.push([
          key,
          log.name || 'Workout',
          exercise.name,
          exercise.muscle || 'Full body',
          index + 1,
          set.weight || 0,
          set.reps || 0,
          Math.round((Number(set.weight) || 0) * (Number(set.reps) || 0) * 100) / 100,
          set.drop ? 'yes' : 'no',
        ]);
      });
    }
  }
  const csv = rows.map((row) => row.map(csvCell).join(',')).join('\n');
  download(`reps-workouts-${todayKey()}.csv`, `${csv}\n`, 'text/csv;charset=utf-8');
  toast(rows.length > 1 ? `Exported ${rows.length - 1} sets.` : 'No sets to export yet.');
}

function exportBackup() {
  const backup = buildBackup();
  download(`reps-backup-${todayKey()}.json`, JSON.stringify(backup, null, 2), 'application/json');
  markBackup();
  toast('Backup downloaded.');
}

async function importBackup(file) {
  if (!file) return;
  if (file.size > 8 * 1024 * 1024) {
    toast('That file is too large.');
    return;
  }
  let text = '';
  try {
    text = await file.text();
  } catch {
    toast('Could not read that file.');
    return;
  }
  const result = parseBackup(text);
  if (!result.ok) {
    toast(result.error || 'That backup could not be read.');
    return;
  }
  const ok = await confirmDialog({
    title: 'Restore this backup?',
    message:
      'The backup replaces everything on this device: settings, programs, habits and history. Your current data is not kept unless you export it first.',
    confirmLabel: 'Replace data',
    danger: true,
  });
  if (!ok) return;
  replaceState(result.state);
  // photos live in their own key so the main save stays small
  if (Array.isArray(result.photos) && result.photos.length) savePhotos(result.photos);
  navigate('home');
  toast(result.migrated ? 'Old backup imported and upgraded.' : 'Backup restored.');
}

function openNameSheet(settings) {
  openTextSheet({
    title: 'Your name',
    subtitle: 'It shows on the Home screen greeting.',
    label: 'Display name',
    value: settings.name,
    placeholder: 'e.g. Manuel',
    confirmLabel: 'Save',
    onSave(value) {
      const clean = String(value || '').trim();
      if (!clean) {
        toast('Enter a name first.');
        return false;
      }
      if (!setSettings({ name: clean })) {
        toast('Could not save the name.');
        return false;
      }
      toast('Name updated.');
      return true;
    },
  });
}

function openGreetingSheet(settings) {
  openTextSheet({
    title: 'Home greeting',
    subtitle: 'Leave it empty to greet by the time of day.',
    label: 'Greeting',
    value: settings.greeting || '',
    placeholder: 'e.g. Ready to train',
    confirmLabel: 'Save',
    onSave(value) {
      if (!setSettings({ greeting: String(value || '').trim() })) {
        toast('Could not save the greeting.');
        return false;
      }
      toast(value.trim() ? 'Greeting updated.' : 'Greeting set to automatic.');
      return true;
    },
  });
}

function openWeeklyGoalSheet(settings) {
  openSheet({
    title: 'Weekly workout goal',
    subtitle: 'The number you aim to finish each week.',
    body: `<div class="list">${[1, 2, 3, 4, 5, 6, 7]
      .map(
        (count) => `<button class="list-item tappable" data-goal-count="${count}">
          <span class="item-main"><span class="item-name" style="display:block">${count} workout${
            count === 1 ? '' : 's'
          } a week</span></span>
          ${
            Number(settings.weeklyGoal) === count
              ? `<span class="pill accent">${icon('check', { size: 12 })}Current</span>`
              : `<span class="chev">${icon('chevronRight', { size: 17 })}</span>`
          }
        </button>`
      )
      .join('')}</div>`,
    onMount(sheet, close) {
      sheet.addEventListener('click', (event) => {
        const pick = event.target.closest('[data-goal-count]');
        if (!pick) return;
        if (!setSettings({ weeklyGoal: Number(pick.dataset.goalCount) })) {
          toast('Could not save the goal.');
          return;
        }
        close();
        toast('Weekly goal updated.');
      });
    },
  });
}

function openDefaultsSheet(settings) {
  openSheet({
    title: 'New exercise defaults',
    subtitle: 'Used when you add an exercise to a day or a workout.',
    body: `<div class="field-row">
      <div class="field">
        <label class="field-label" for="default-sets">Sets</label>
        <input id="default-sets" class="input" type="number" min="1" max="20" inputmode="numeric"
          value="${settings.defaultSets}" />
      </div>
      <div class="field">
        <label class="field-label" for="default-reps">Reps</label>
        <input id="default-reps" class="input" maxlength="24" value="${esc(settings.defaultReps)}"
          placeholder="8-12" />
      </div>
    </div>`,
    actions: `<button class="btn ghost" data-sheet-close>Cancel</button>
      <button class="btn primary" data-defaults-save>Save</button>`,
    onMount(sheet, close) {
      sheet.querySelector('[data-defaults-save]').addEventListener('click', () => {
        const sets = Number(sheet.querySelector('#default-sets').value);
        const reps = sheet.querySelector('#default-reps').value.trim();
        if (!Number.isFinite(sets) || sets < 1 || sets > 20) {
          toast('Pick between 1 and 20 sets.');
          return;
        }
        if (!reps) {
          toast('Add a rep target.');
          return;
        }
        if (!setSettings({ defaultSets: sets, defaultReps: reps })) {
          toast('Could not save the defaults.');
          return;
        }
        close();
        toast('Defaults updated.');
      });
    },
  });
}

function openGoalSheet(settings) {
  openSheet({
    title: 'Fitness goal',
    subtitle: 'Used as your focus line on Home.',
    body: `<div class="list">
      ${GOALS.map(
        (goal) => `<button class="list-item tappable" data-goal="${esc(goal)}">
          <span class="item-main"><span class="item-name" style="display:block">${esc(goal)}</span></span>
          ${
            settings.goal === goal && !settings.customGoal
              ? `<span class="pill accent">${icon('check', { size: 12 })}Current</span>`
              : `<span class="chev">${icon('chevronRight', { size: 17 })}</span>`
          }
        </button>`
      ).join('')}
    </div>
    <div class="field" style="margin-top:16px">
      <label class="field-label" for="custom-goal">Or write your own</label>
      <input id="custom-goal" class="input" maxlength="80" placeholder="e.g. Run a sub-50 10K"
        value="${esc(settings.customGoal)}" />
    </div>`,
    actions: `<button class="btn ghost" data-sheet-close>Cancel</button>
      <button class="btn primary" data-goal-custom>Use custom goal</button>`,
    onMount(sheet, close) {
      sheet.addEventListener('click', (event) => {
        const pick = event.target.closest('[data-goal]');
        if (pick) {
          setSettings({ goal: pick.dataset.goal, customGoal: '' });
          close();
          toast(`Goal set: ${pick.dataset.goal}.`);
          return;
        }
        if (event.target.closest('[data-goal-custom]')) {
          const value = sheet.querySelector('#custom-goal').value.trim();
          if (!value) {
            toast('Write your goal first.');
            return;
          }
          setSettings({ goal: 'Custom', customGoal: value });
          close();
          toast('Goal updated.');
        }
      });
    },
  });
}

export function renderSettings(view, state) {
  const settings = state.settings;
  const sessions = workoutHistory(state).length;
  const habits = state.habits;
  const enabledHabits = habits.filter((habit) => habit.enabled !== false).length;
  const notify = notificationCopy();
  const auto = autoBackupInfo();
  const accent = settings.accent;
  const button = settings.button;

  view.innerHTML = `
    <header class="view-head">
      <p class="eyebrow">Make it yours</p>
      <h1 class="title" style="margin-top:8px">Settings</h1>
    </header>

    <div class="stack">
      <section class="card">
        <div class="row" style="gap:14px;align-items:flex-start">
          ${avatarHTML(state, { size: 64 })}
          <div class="grow">
            <h2 class="card-title" style="font-size:19px">${esc(settings.name)}</h2>
            <p class="small muted" style="margin-top:2px">${esc(goalText(settings))}</p>
            <p class="tiny muted" style="margin-top:3px">${sessions} workout${sessions === 1 ? '' : 's'} · ${
              enabledHabits
            } habit${enabledHabits === 1 ? '' : 's'} on</p>
          </div>
          <button class="btn small ghost" data-edit-name>Edit</button>
        </div>
        <div class="row" style="margin-top:14px;gap:8px">
          <button class="btn small ghost grow" data-photo>${icon('upload', { size: 15 })}Change photo</button>
          ${
            settings.avatar
              ? `<button class="btn small ghost" data-remove-photo>${icon('trash', { size: 15 })}Remove</button>`
              : ''
          }
        </div>
        <input id="avatar-file" type="file" accept="image/*" hidden />
        <input id="import-file" type="file" accept="application/json,.json" hidden />
      </section>

      <p class="settings-group-title">Personalisation</p>
      <section class="card">
        <button class="setting-row tappable" data-edit-name>
          <span class="setting-icon">${icon('user', { size: 17 })}</span>
          <span class="item-main">
            <span class="item-name" style="display:block;font-size:14.5px">Display name</span>
            <span class="item-meta" style="display:block">Shown in the greeting</span>
          </span>
          <span class="setting-value">${esc(settings.name)}</span>
          <span class="chev">${icon('chevronRight', { size: 17 })}</span>
        </button>
        <button class="setting-row tappable" data-greeting>
          <span class="setting-icon">${icon('sparkles', { size: 17 })}</span>
          <span class="item-main">
            <span class="item-name" style="display:block;font-size:14.5px">Home greeting</span>
            <span class="item-meta" style="display:block">${esc(
              settings.greeting || 'Automatic by time of day'
            )}</span>
          </span>
          <span class="chev">${icon('chevronRight', { size: 17 })}</span>
        </button>
        <button class="setting-row tappable" data-edit-goal>
          <span class="setting-icon">${icon('target', { size: 17 })}</span>
          <span class="item-main">
            <span class="item-name" style="display:block;font-size:14.5px">Fitness goal</span>
            <span class="item-meta" style="display:block">${esc(goalText(settings))}</span>
          </span>
          <span class="chev">${icon('chevronRight', { size: 17 })}</span>
        </button>
        <div class="setting-row">
          <span class="setting-icon">${icon('scale', { size: 17 })}</span>
          <span class="item-main">
            <span class="item-name" style="display:block;font-size:14.5px">Weight units</span>
            <span class="item-meta" style="display:block">Logging and charts</span>
          </span>
          <div class="segmented" style="width:132px;flex:none">
            <button data-units="kg" aria-pressed="${settings.units !== 'lb'}">kg</button>
            <button data-units="lb" aria-pressed="${settings.units === 'lb'}">lb</button>
          </div>
        </div>
      </section>

      <p class="settings-group-title">Appearance</p>
      <section class="card">
        <div class="field">
          <span class="field-label">Theme</span>
          <div class="segmented" style="margin-top:6px">
            <button data-theme-choice="system" aria-pressed="${settings.theme === 'system'}">System</button>
            <button data-theme-choice="light" aria-pressed="${settings.theme === 'light'}">Light</button>
            <button data-theme-choice="dark" aria-pressed="${settings.theme === 'dark'}">Dark</button>
          </div>
        </div>

        <div class="field" style="margin-top:16px">
          <span class="field-label">Accent palette</span>
          <div class="swatches" style="margin-top:8px">
            ${PALETTES.map(
              (palette) => `<button class="swatch" data-palette="${palette.id}" aria-label="${esc(
                palette.name
              )}" aria-pressed="${palette.accent.toLowerCase() === accent}" style="background:${palette.accent}"></button>`
            ).join('')}
          </div>
        </div>

        <div class="row" style="margin-top:18px;gap:20px;align-items:flex-start">
          <div class="field">
            <span class="field-label">Accent</span>
            <div class="row" style="gap:8px;margin-top:6px">
              <label class="color-input" style="background:${esc(accent)}">
                <input type="color" value="${esc(accent)}" data-color="accent" aria-label="Custom accent colour" />
              </label>
              <span class="small muted tabular">${esc(accent.toUpperCase())}</span>
            </div>
          </div>
          <div class="field">
            <span class="field-label">Buttons</span>
            <div class="row" style="gap:8px;margin-top:6px">
              <label class="color-input" style="background:${esc(button)}">
                <input type="color" value="${esc(button)}" data-color="button" aria-label="Custom button colour" />
              </label>
              <span class="small muted tabular">${esc(button.toUpperCase())}</span>
            </div>
          </div>
        </div>

        <button class="btn small ghost block" style="margin-top:16px" data-use-accent>
          ${icon('swap', { size: 15 })}Use accent for buttons
        </button>

        <div class="setting-row" style="margin-top:6px;border-top:0;padding-bottom:0">
          <div class="row grow" style="gap:8px">
            <button class="btn small primary" data-preview-button>Sample</button>
            <span class="pill accent">Accent</span>
            <span class="pill green">${icon('check', { size: 12 })}Done</span>
          </div>
        </div>
      </section>

      <p class="settings-group-title">Workout</p>
      <section class="card">
        <button class="setting-row tappable" data-rest-default>
          <span class="setting-icon">${icon('timer', { size: 17 })}</span>
          <span class="item-main">
            <span class="item-name" style="display:block;font-size:14.5px">Default rest timer</span>
            <span class="item-meta" style="display:block">Starts after each completed set</span>
          </span>
          <span class="setting-value">${settings.restTimer}s</span>
          <span class="chev">${icon('chevronRight', { size: 17 })}</span>
        </button>

        <button class="setting-row tappable" data-weekly-goal>
          <span class="setting-icon">${icon('target', { size: 17 })}</span>
          <span class="item-main">
            <span class="item-name" style="display:block;font-size:14.5px">Weekly workout goal</span>
            <span class="item-meta" style="display:block">Used by the home ring and the weekly report</span>
          </span>
          <span class="setting-value">${settings.weeklyGoal}/week</span>
          <span class="chev">${icon('chevronRight', { size: 17 })}</span>
        </button>

        <button class="setting-row tappable" data-default-ex>
          <span class="setting-icon">${icon('dumbbell', { size: 17 })}</span>
          <span class="item-main">
            <span class="item-name" style="display:block;font-size:14.5px">New exercise defaults</span>
            <span class="item-meta" style="display:block">Applied when you add an exercise</span>
          </span>
          <span class="setting-value">${settings.defaultSets} × ${esc(settings.defaultReps)}</span>
          <span class="chev">${icon('chevronRight', { size: 17 })}</span>
        </button>

        <div class="setting-row">
          <span class="setting-icon">${icon('bell', { size: 17 })}</span>
          <span class="item-main">
            <span class="item-name" style="display:block;font-size:14.5px">Workout reminder</span>
            <span class="item-meta" style="display:block">${
              settings.workoutReminderEnabled
                ? `Reminds you at ${timeLabel(settings.workoutReminder) || settings.workoutReminder}`
                : 'Off'
            }</span>
          </span>
          <button class="switch" role="switch" aria-checked="${settings.workoutReminderEnabled}"
            data-reminder-toggle aria-label="Workout reminder"></button>
        </div>
        ${
          settings.workoutReminderEnabled
            ? `<div class="field" style="padding:2px 0 12px 44px">
                <label class="field-label" for="reminder-time">Reminder time</label>
                <input id="reminder-time" class="input" type="time" value="${esc(
                  settings.workoutReminder
                )}" data-reminder-time style="max-width:150px" />
              </div>`
            : ''
        }

        <button class="setting-row tappable" data-manage-splits>
          <span class="setting-icon green">${icon('dumbbell', { size: 17 })}</span>
          <span class="item-main">
            <span class="item-name" style="display:block;font-size:14.5px">Manage workout splits</span>
            <span class="item-meta" style="display:block">${state.splits.length} program${
              state.splits.length === 1 ? '' : 's'
            } · ${state.splits.find((split) => split.id === state.activeSplitId)?.name || 'Active split'}</span>
          </span>
          <span class="chev">${icon('chevronRight', { size: 17 })}</span>
        </button>
        <button class="setting-row tappable" data-library>
          <span class="setting-icon green">${icon('folder', { size: 17 })}</span>
          <span class="item-main">
            <span class="item-name" style="display:block;font-size:14.5px">Exercise library</span>
            <span class="item-meta" style="display:block">${state.library.length} exercises</span>
          </span>
          <span class="chev">${icon('chevronRight', { size: 17 })}</span>
        </button>
      </section>

      <p class="settings-group-title">Habits</p>
      <section class="card">
        <div class="between">
          <div>
            <h2 class="card-title">Your habits</h2>
            <p class="tiny muted" style="margin-top:2px">${enabledHabits} of ${habits.length} turned on</p>
          </div>
          <button class="btn small ghost" data-add-habit>${icon('plus', { size: 15 })}Add</button>
        </div>
        <div class="list" style="margin-top:4px">
          ${
            habits.length
              ? habits
                  .map(
                    (habit) => `<div class="setting-row">
                      <span class="setting-icon">${icon(habit.icon, { size: 17 })}</span>
                      <button class="item-main" style="text-align:left" data-habit-open="${habit.id}">
                        <span class="item-name" style="display:block;font-size:14.5px;${habit.enabled ? '' : 'color:var(--muted)'}">${esc(
                          habit.name
                        )}</span>
                        <span class="item-meta" style="display:block">${esc(
                          `${Math.round(Number(habit.target) * 100) / 100}${habit.unit ? ` ${habit.unit}` : ''} · ${dayLabel(
                            habit.days
                          )}${habit.time ? ` · ${habit.time}` : ''}`
                        )}</span>
                      </button>
                      <button class="switch" role="switch" aria-checked="${habit.enabled !== false}"
                        data-habit-switch="${habit.id}" aria-label="Enable ${esc(habit.name)}"></button>
                    </div>`
                  )
                  .join('')
              : '<p class="hint" style="padding:8px 0">No habits yet. Add one to start a streak.</p>'
          }
        </div>
        <button class="btn ghost block" style="margin-top:12px" data-add-habit>
          ${icon('plus', { size: 16 })}New habit
        </button>
        <p class="hint" style="margin-top:10px">
          Tap a habit to change its target, days or reminder. A reminder can only appear while the app is open:
          a static site cannot wake itself up in the background.
        </p>
      </section>

      <p class="settings-group-title">Notifications</p>
      <section class="card">
        <div class="between">
          <div class="row">
            <span class="setting-icon">${icon(notify.label === 'Allowed' ? 'bell' : 'bellOff', { size: 17 })}</span>
            <div>
              <p class="card-title" style="font-size:15px">Browser notifications</p>
              <p class="tiny muted" style="margin-top:1px">${esc(notify.text)}</p>
            </div>
          </div>
          ${
            notify.label === 'Enable'
              ? `<button class="btn small ghost" data-notify>Enable</button>`
              : `<span class="pill ${notify.label === 'Allowed' ? 'green' : 'amber'}">${esc(notify.label)}</span>`
          }
        </div>
        <p class="hint" style="margin-top:12px">
          Reminders are honest about their limits: they work in the app and as a browser notification only while
          Reps is open. iPhone web apps have limited notification support, so treat in-app reminders as the main signal.
        </p>
      </section>

      <p class="settings-group-title">Data</p>
      <section class="card">
        <p class="hint">
          Everything lives in this browser only. There is no account and no server. Export a backup before you clear
          browser data or change phone.
        </p>
        <div class="list" style="margin-top:6px">
          <button class="setting-row tappable" data-auto-restore>
            <span class="setting-icon green">${icon('database', { size: 17 })}</span>
            <span class="item-main">
              <span class="item-name" style="display:block;font-size:14.5px">Automatic backup</span>
              <span class="item-meta" style="display:block">${
                auto
                  ? `Recovery point saved ${esc(formatDate(auto.at, { day: 'numeric', month: 'short' }))} · ${auto.workouts} workouts`
                  : 'Starts with your next change'
              }</span>
            </span>
            ${auto ? `<span class="pill green">Restore</span>` : ''}
            <span class="chev">${icon('chevronRight', { size: 17 })}</span>
          </button>
          <button class="setting-row tappable" data-export-json>
            <span class="setting-icon">${icon('download', { size: 17 })}</span>
            <span class="item-main">
              <span class="item-name" style="display:block;font-size:14.5px">Export JSON backup</span>
              <span class="item-meta" style="display:block">Settings, programs, habits and full history</span>
            </span>
            <span class="chev">${icon('chevronRight', { size: 17 })}</span>
          </button>
          <button class="setting-row tappable" data-import-json>
            <span class="setting-icon">${icon('upload', { size: 17 })}</span>
            <span class="item-main">
              <span class="item-name" style="display:block;font-size:14.5px">Import backup</span>
              <span class="item-meta" style="display:block">Validated before it replaces anything</span>
            </span>
            <span class="chev">${icon('chevronRight', { size: 17 })}</span>
          </button>
          <button class="setting-row tappable" data-export-csv>
            <span class="setting-icon">${icon('chart', { size: 17 })}</span>
            <span class="item-main">
              <span class="item-name" style="display:block;font-size:14.5px">Export workout CSV</span>
              <span class="item-meta" style="display:block">One row per set, for spreadsheets</span>
            </span>
            <span class="chev">${icon('chevronRight', { size: 17 })}</span>
          </button>
          <button class="setting-row tappable" data-reset-history>
            <span class="setting-icon amber">${icon('refresh', { size: 17 })}</span>
            <span class="item-main">
              <span class="item-name" style="display:block;font-size:14.5px;color:var(--amber)">Reset history</span>
              <span class="item-meta" style="display:block">Clears workouts, habit ticks and bodyweight</span>
            </span>
          </button>
          <button class="setting-row tappable" data-reset-all>
            <span class="setting-icon red">${icon('trash', { size: 17 })}</span>
            <span class="item-main">
              <span class="item-name" style="display:block;font-size:14.5px;color:var(--red)">Reset everything</span>
              <span class="item-meta" style="display:block">Deletes all data and restores the starter program</span>
            </span>
          </button>
        </div>
        ${
          state.archive
            ? `<p class="hint" style="margin-top:10px">
                Your older two-profile data was migrated. The other profile is kept inside the JSON backup so nothing
                is lost.
              </p>`
            : ''
        }
        <p class="tiny muted" style="margin-top:10px">
          ${
            lastBackup()?.at
              ? `Last backup: ${esc(
                  formatDate(lastBackup().at, { day: 'numeric', month: 'short', year: 'numeric' })
                )}.`
              : 'No backup yet. Export a JSON file to keep your history safe.'
          }
          Keep one backup per month. Deleted history cannot be recovered.
        </p>
      </section>

      <p class="settings-group-title">About</p>
      <section class="card">
        <div class="between">
          <div>
            <p class="card-title">Reps</p>
            <p class="small muted" style="margin-top:2px">Training &amp; habits, offline by design.</p>
          </div>
          <span class="pill">Version 2.2</span>
        </div>
        <div class="divider"></div>
        <p class="hint">
          No account, no server, no tracking. Your data stays on this device unless you export it.
        </p>
        <p class="hint" style="margin-top:10px">
          Install on iPhone: open this page in Safari, tap Share, then Add to Home Screen. It then opens full screen
          and works offline.
        </p>
        <p class="tiny muted" style="margin-top:10px">
          Tracking since ${esc(formatDate(state.splits[0]?.createdAt || todayKey(), {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
          }))}
        </p>
      </section>
    </div>`;

  view.onclick = async (event) => {
    const target = event.target;

    if (target.closest('[data-photo]')) {
      view.querySelector('#avatar-file')?.click();
      return;
    }
    if (target.closest('[data-remove-photo]')) {
      if (!setSettings({ avatar: null })) toast('Could not remove the photo.');
      else toast('Photo removed.');
      return;
    }
    if (target.closest('[data-edit-name]')) {
      openNameSheet(settings);
      return;
    }
    if (target.closest('[data-edit-goal]')) {
      openGoalSheet(settings);
      return;
    }
    if (target.closest('[data-greeting]')) {
      openGreetingSheet(settings);
      return;
    }
    if (target.closest('[data-weekly-goal]')) {
      openWeeklyGoalSheet(settings);
      return;
    }
    if (target.closest('[data-default-ex]')) {
      openDefaultsSheet(settings);
      return;
    }
    if (target.closest('[data-auto-restore]')) {
      if (!auto) {
        toast('No automatic backup yet. It saves with your next change.');
        return;
      }
      const ok = await confirmDialog({
        title: 'Restore the automatic backup?',
        message: `This replaces today's data with the recovery point saved on ${formatDate(
          auto.at,
          { day: 'numeric', month: 'short' }
        )}. Export a backup first if you are not sure.`,
        confirmLabel: 'Restore',
        danger: true,
      });
      if (!ok) return;
      const result = restoreAutoBackup();
      toast(result.ok ? 'Automatic backup restored.' : result.error || 'Could not restore the backup.');
      return;
    }

    const units = target.closest('[data-units]');
    if (units) {
      if (!setSettings({ units: units.dataset.units })) toast('Could not change units.');
      return;
    }

    const themeChoice = target.closest('[data-theme-choice]');
    if (themeChoice) {
      if (!setSettings({ theme: themeChoice.dataset.themeChoice })) toast('Could not change the theme.');
      return;
    }

    const palette = target.closest('[data-palette]');
    if (palette) {
      const found = PALETTES.find((entry) => entry.id === palette.dataset.palette);
      if (found) {
        setSettings({ accent: found.accent, button: found.button });
        toast(`${found.name} palette applied.`);
      }
      return;
    }
    if (target.closest('[data-use-accent]')) {
      if (!setSettings({ button: accent })) toast('Could not change the button colour.');
      else toast('Buttons now use your accent colour.');
      return;
    }
    if (target.closest('[data-preview-button]')) {
      toast('This is how your buttons look.');
      return;
    }
    if (target.closest('[data-rest-default]')) {
      openRestPicker(settings.restTimer, (seconds) => {
        if (!setSettings({ restTimer: seconds })) toast('Could not save the rest timer.');
        else toast(`Default rest: ${seconds}s.`);
      });
      return;
    }
    if (target.closest('[data-reminder-toggle]')) {
      const next = !settings.workoutReminderEnabled;
      setSettings({ workoutReminderEnabled: next });
      toast(next ? 'Workout reminder on.' : 'Workout reminder off.');
      return;
    }
    if (target.closest('[data-manage-splits]') || target.closest('[data-library]')) {
      navigate('workouts');
      return;
    }

    const habitSwitch = target.closest('[data-habit-switch]');
    if (habitSwitch) {
      const current = habitSwitch.getAttribute('aria-checked') === 'true';
      if (!updateHabit(habitSwitch.dataset.habitSwitch, { enabled: !current })) toast('Could not change the habit.');
      return;
    }
    const habitOpen = target.closest('[data-habit-open]');
    if (habitOpen) {
      openHabitEditor(habitOpen.dataset.habitOpen);
      return;
    }
    if (target.closest('[data-add-habit]')) {
      openHabitEditor();
      return;
    }

    if (target.closest('[data-notify]')) {
      const permission = await requestNotificationPermission();
      if (permission === 'granted') toast('Notifications enabled.');
      else if (permission === 'denied') toast('Notifications blocked in this browser.');
      else if (permission === 'unsupported') toast('This browser has no notification support.');
      else toast('Notifications were not enabled.');
      requestRender();
      return;
    }

    if (target.closest('[data-export-json]')) {
      exportBackup();
      return;
    }
    if (target.closest('[data-import-json]')) {
      view.querySelector('#import-file')?.click();
      return;
    }
    if (target.closest('[data-export-csv]')) {
      exportCsv(state);
      return;
    }
    if (target.closest('[data-reset-history]')) {
      const ok = await confirmDialog({
        title: 'Reset history?',
        message:
          'Workout history, habit check-ins and bodyweight entries are deleted. Programs, habits and settings stay. This cannot be undone.',
        confirmLabel: 'Reset history',
        danger: true,
      });
      if (!ok) return;
      if (!resetHistory()) toast('Nothing to reset.');
      else toast('History reset.');
      return;
    }
    if (target.closest('[data-reset-all]')) {
      const ok = await confirmDialog({
        title: 'Reset everything?',
        message:
          'All data on this device is deleted: programs, habits, settings and history. The starter program returns. Export a backup first if you want to keep it. This cannot be undone.',
        confirmLabel: 'Delete all data',
        danger: true,
      });
      if (!ok) return;
      resetAllData();
      toast('All data reset.');
    }
  };

  view.onchange = async (event) => {
    const target = event.target;

    if (target.id === 'avatar-file') {
      const [file] = target.files || [];
      target.value = '';
      if (!file) return;
      if (!file.type.startsWith('image/')) {
        toast('Pick an image file.');
        return;
      }
      try {
        const dataUrl = await imageFileToDataUrl(file, { max: 256, quality: 0.82 });
        if (!setSettings({ avatar: dataUrl })) toast('Could not save the photo. Storage may be full.');
        else toast('Photo updated.');
      } catch (err) {
        toast(err.message || 'That image could not be read.');
      }
      return;
    }

    if (target.id === 'import-file') {
      const [file] = target.files || [];
      target.value = '';
      await importBackup(file);
      return;
    }

    if (target.dataset.color) {
      const key = target.dataset.color === 'button' ? 'button' : 'accent';
      if (!setSettings({ [key]: target.value })) toast('Could not save that colour.');
      return;
    }

    if (target.closest('[data-reminder-time]')) {
      if (!setSettings({ workoutReminder: target.value })) toast('Pick a valid time.');
    }
  };
}
