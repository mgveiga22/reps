// Profile & settings: rename, creatine, appearance, export / import, reset.
import { buildBackup, parseBackup, replaceState } from '../store.js';
import { creatineStats, habitStats, workoutHistory } from '../selectors.js';
import {
  renameProfile,
  resetEverything,
  resetProfileData,
  setCreatineEnabled,
  setCreatineTime,
} from '../actions.js';
import { getTheme, setTheme } from '../theme.js';
import { notificationState, requestNotificationPermission } from '../reminders.js';
import { confirmDialog, esc, icon, openSheet, requestRender, toast } from '../ui.js';
import { formatDate, timeLabel, todayKey } from '../date.js';
import { initials, openProfileSwitcher, profileChip } from './shared.js';

function notificationCopy() {
  const state = notificationState();
  if (!state.supported) {
    return { label: 'Unavailable', text: 'This browser does not support notifications. The in-app reminder still works.' };
  }
  if (state.permission === 'granted') return { label: 'Allowed', text: 'Notifications are allowed on this device.' };
  if (state.permission === 'denied') return { label: 'Blocked', text: 'Blocked. Allow notifications in your browser settings.' };
  return { label: 'Enable', text: 'Ask this browser for permission.' };
}

function openRenameSheet(profile) {
  openSheet({
    title: 'Rename profile',
    subtitle: 'The name shows on Home. You can use any name.',
    body: `<div class="field">
        <label for="profile-name">Profile name</label>
        <input id="profile-name" class="input" maxlength="40" value="${esc(profile.name)}" />
      </div>`,
    actions: `<button class="btn ghost" data-sheet-close>Cancel</button>
      <button class="btn primary" id="save-name">Save</button>`,
    onMount(sheet, close) {
      sheet.querySelector('#save-name').addEventListener('click', () => {
        const value = sheet.querySelector('#profile-name').value;
        if (!renameProfile(profile.id, value)) {
          toast('Enter a name first.');
          return;
        }
        close();
        toast('Profile renamed.');
      });
    },
  });
}

function downloadBackup() {
  const backup = buildBackup();
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `reps-backup-${todayKey()}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
  toast('Backup downloaded.');
}

async function importBackup(file) {
  if (!file) return;
  if (file.size > 8 * 1024 * 1024) {
    toast('That file is too large.');
    return;
  }
  let raw;
  try {
    raw = await file.text();
  } catch {
    toast('Could not read that file.');
    return;
  }
  const result = parseBackup(raw);
  if (!result.ok) {
    toast(result.error);
    return;
  }
  const ok = await confirmDialog({
    title: 'Restore this backup?',
    message:
      'The backup replaces the data of both profiles on this device. Your current data is not kept unless you export it first.',
    confirmLabel: 'Replace data',
    danger: true,
  });
  if (!ok) return;
  replaceState(result.state);
  toast('Backup restored.');
}

export function renderProfile(view, profile) {
  const today = todayKey();
  const habits = habitStats(profile, today);
  const creatine = creatineStats(profile, today);
  const sessions = workoutHistory(profile).length;
  const notify = notificationCopy();
  const theme = getTheme();

  view.innerHTML = `
    <header class="view-head">
      <div class="between">
        <p class="eyebrow">Settings</p>
        ${profileChip(profile)}
      </div>
      <h1 class="title" style="margin-top:10px">Profile</h1>
    </header>

    <div class="stack">
      <section class="card">
        <div class="row">
          <span class="profile-dot" style="width:48px;height:48px;font-size:16px">${esc(initials(profile.name))}</span>
          <div class="grow">
            <h2 class="card-title" style="font-size:18px">${esc(profile.name)}</h2>
            <p class="small muted">${habits.totalCompleted} habits · ${sessions} session${sessions === 1 ? '' : 's'} logged</p>
          </div>
          <button class="btn small ghost" data-rename>Rename</button>
        </div>
        <div class="divider"></div>
        <button class="list-item" data-switch-profile style="width:100%;text-align:left;align-items:center;border-top:0;padding:4px 0">
          <span class="item-main">
            <span class="item-name" style="display:block;font-size:15px">Switch profile</span>
            <span class="item-meta" style="display:block">Manuel and Girlfriend stay independent</span>
          </span>
          ${icon('chevronRight', { size: 18, cls: 'muted' })}
        </button>
      </section>

      <section class="card">
        <div class="between">
          <div class="row">
            <span style="width:34px;height:34px;border-radius:11px;display:grid;place-items:center;background:var(--green-soft);color:var(--green)">
              ${icon('droplet', { size: 18 })}
            </span>
            <div>
              <h2 class="card-title">Creatine</h2>
              <p class="small muted">${
                creatine.enabled ? `Daily reminder at ${timeLabel(creatine.time)}` : 'Reminders are off'
              }</p>
            </div>
          </div>
          <button class="switch" role="switch" aria-checked="${creatine.enabled}" data-creatine-toggle
            aria-label="Creatine reminder"></button>
        </div>

        ${
          creatine.enabled
            ? `<div class="between" style="margin-top:16px;align-items:flex-end">
                <div class="field">
                  <label for="creatine-time">Reminder time</label>
                  <input id="creatine-time" class="input" type="time" value="${esc(creatine.time)}"
                    data-creatine-time style="max-width:150px" />
                </div>
                <div class="stat" style="min-width:104px">
                  <div class="stat-value">${creatine.pct}%</div>
                  <div class="stat-label">Last 30 days</div>
                </div>
              </div>
              <div class="between" style="margin-top:16px;align-items:flex-start">
                <div class="grow">
                  <p class="field-label">Browser notifications</p>
                  <p class="tiny muted" style="margin-top:2px">${notify.text}</p>
                </div>
                ${
                  notify.label === 'Allowed'
                    ? `<span class="pill green">${icon('check', { size: 13 })}On</span>`
                    : notify.label === 'Unavailable' || notify.label === 'Blocked'
                      ? `<span class="pill grey">${notify.label}</span>`
                      : `<button class="btn small ghost" data-notify>Enable</button>`
                }
              </div>
              <p class="hint" style="margin-top:14px">
                A static site cannot wake itself up in the background. The reminder shows in the app when it is due,
                and as a browser notification only while the app is open. iPhone support for web notifications is
                limited, so use the in-app reminder there.
              </p>`
            : `<p class="hint" style="margin-top:12px">Turn this on to track creatine and get an in-app reminder.</p>`
        }
      </section>

      <section class="card">
        <h2 class="card-title">Appearance</h2>
        <div class="segmented" style="margin-top:10px">
          <button data-theme-choice="system" aria-pressed="${theme === 'system'}">System</button>
          <button data-theme-choice="light" aria-pressed="${theme === 'light'}">Light</button>
          <button data-theme-choice="dark" aria-pressed="${theme === 'dark'}">Dark</button>
        </div>
      </section>

      <section class="card">
        <h2 class="card-title">Your data</h2>
        <p class="hint" style="margin-top:4px">
          Both profiles live in this browser only. Export a JSON backup before you clear your browser data.
        </p>
        <div class="stack-sm" style="margin-top:12px">
          <button class="btn ghost block" data-export>${icon('download', { size: 17 })}Export backup</button>
          <button class="btn ghost block" data-import>${icon('upload', { size: 17 })}Import backup</button>
          <input id="import-file" type="file" accept="application/json,.json" hidden />
          <button class="btn danger block" data-reset-profile>Reset ${esc(profile.name)}'s data</button>
          <button class="btn danger block" data-reset-all>Reset everything</button>
        </div>
        <p class="tiny muted" style="margin-top:10px">
          Backups are validated before they replace anything. Reset asks for confirmation.
        </p>
      </section>

      <section class="card">
        <h2 class="card-title">About</h2>
        <p class="small muted" style="margin-top:6px">
          Reps is a small offline app for two people. No account, no server, no tracking.
        </p>
        <p class="hint" style="margin-top:8px">
          Install it on iPhone: open this page in Safari, tap Share, then Add to Home Screen. It then opens full
          screen and works offline.
        </p>
        <p class="tiny muted" style="margin-top:10px">Version 1.0 · Tracking ${esc(profile.name)} since ${formatDate(profile.createdAt, { day: 'numeric', month: 'short', year: 'numeric' })}</p>
      </section>
    </div>`;

  view.onclick = async (event) => {
    const target = event.target;

    if (target.closest('[data-switch-profile]')) {
      openProfileSwitcher();
      return;
    }
    if (target.closest('[data-rename]')) {
      openRenameSheet(profile);
      return;
    }
    if (target.closest('[data-creatine-toggle]')) {
      setCreatineEnabled(profile.id, !creatine.enabled);
      toast(creatine.enabled ? 'Creatine reminder off.' : 'Creatine reminder on.');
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
    const themeButton = target.closest('[data-theme-choice]');
    if (themeButton) {
      setTheme(themeButton.dataset.themeChoice);
      return;
    }
    if (target.closest('[data-export]')) {
      downloadBackup();
      return;
    }
    if (target.closest('[data-import]')) {
      view.querySelector('#import-file')?.click();
      return;
    }
    if (target.closest('[data-reset-profile]')) {
      const ok = await confirmDialog({
        title: `Reset ${profile.name}'s data?`,
        message:
          'The weekly plan, habits, creatine history and workout history of this profile are cleared and the starter plan is restored. The other profile is not touched. This cannot be undone.',
        confirmLabel: 'Reset profile',
        danger: true,
      });
      if (!ok) return;
      resetProfileData(profile.id);
      toast('Profile reset.');
      return;
    }
    if (target.closest('[data-reset-all]')) {
      const ok = await confirmDialog({
        title: 'Reset everything?',
        message:
          'Both profiles and all saved history on this device are deleted. Export a backup first if you want to keep it. This cannot be undone.',
        confirmLabel: 'Delete all data',
        danger: true,
      });
      if (!ok) return;
      resetEverything();
      toast('All data reset.');
    }
  };

  view.onchange = async (event) => {
    const target = event.target;
    if (target.id === 'import-file') {
      const [file] = target.files || [];
      target.value = '';
      await importBackup(file);
      return;
    }
    if (target.closest('[data-creatine-time]')) {
      if (!setCreatineTime(profile.id, target.value)) {
        toast('Pick a valid time.');
        requestRender();
      }
    }
  };
}
