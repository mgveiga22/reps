// Reminders. Honest limits: a static site can only remind while it is open.
import { getState } from './store.js?v=2';
import { habitsForDate, habitDone, habitValue, planForDate } from './selectors.js?v=2';
import { todayKey, nowMinutes, minutesOf, timeLabel } from './date.js?v=2';
import { toast } from './ui.js?v=2';

const firedKey = (id) => `reps.notified.${id}`;

export function notificationState() {
  if (!('Notification' in window)) return { supported: false, permission: 'unsupported' };
  return { supported: true, permission: Notification.permission };
}

export async function requestNotificationPermission() {
  if (!('Notification' in window)) return 'unsupported';
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

function alreadySent(id) {
  try {
    return localStorage.getItem(firedKey(id)) === todayKey();
  } catch {
    return false;
  }
}

function markSent(id) {
  try {
    localStorage.setItem(firedKey(id), todayKey());
  } catch {
    /* ignore */
  }
}

async function notify(title, body, tag) {
  if (document.hidden && notificationState().permission === 'granted') {
    try {
      const registration = await navigator.serviceWorker?.getRegistration();
      if (registration?.showNotification) {
        await registration.showNotification(title, {
          body,
          tag,
          icon: new URL('icons/icon-192.png', location.href).href,
          badge: new URL('icons/icon-192.png', location.href).href,
        });
        return;
      }
      new Notification(title, { body, icon: new URL('icons/icon-192.png', location.href).href, tag });
      return;
    } catch (err) {
      console.warn('Notification failed, using in-app reminder.', err);
    }
  }
  toast(body);
}

function checkReminders() {
  const state = getState();
  const today = todayKey();
  const now = nowMinutes();

  for (const habit of habitsForDate(state, today)) {
    if (!habit.time) continue;
    const at = minutesOf(habit.time);
    if (at === null || now < at) continue;
    if (habitDone(state, today, habit)) continue;
    const id = `habit.${habit.id}.${habit.time}`;
    if (alreadySent(id)) continue;
    markSent(id);
    const value = habitValue(state, today, habit.id);
    const progress = habit.target > 1 ? ` ${value}/${habit.target} ${habit.unit || ''}`.trim() : '';
    notify(habit.name, `${habit.name} is due at ${timeLabel(habit.time)}.${progress ? ` You are at${progress}.` : ''}`, id);
  }

  const settings = state.settings;
  if (settings.workoutReminderEnabled && settings.workoutReminder) {
    const at = minutesOf(settings.workoutReminder);
    const plan = planForDate(state, today);
    const logged = Boolean(state.logs.workouts[today]);
    if (at !== null && now >= at && !plan.rest && !logged) {
      const id = 'workout';
      if (!alreadySent(id)) {
        markSent(id);
        notify('Workout reminder', `${plan.name} is planned for today.`, id);
      }
    }
  }
}

export function startReminders() {
  const tick = () => {
    try {
      checkReminders();
    } catch (err) {
      console.warn('Reminder check failed.', err);
    }
  };
  tick();
  window.setInterval(tick, 30000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) tick();
  });
}
