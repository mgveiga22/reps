// Creatine reminder. Honest limits: a static site can only remind while open.
import { getState } from './store.js';
import { creatineStats, getProfile } from './selectors.js';
import { todayKey } from './date.js';
import { toast } from './ui.js';

const firedKey = (profileId) => `reps.creatine.notified.${profileId}`;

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

function alreadyNotified(profileId) {
  try {
    return localStorage.getItem(firedKey(profileId)) === todayKey();
  } catch {
    return false;
  }
}

function markNotified(profileId) {
  try {
    localStorage.setItem(firedKey(profileId), todayKey());
  } catch {
    /* ignore */
  }
}

export function checkCreatineReminder() {
  const state = getState();
  const profile = getProfile(state);
  const stats = creatineStats(profile, todayKey());
  if (!stats.enabled || !stats.due || stats.takenToday || alreadyNotified(profile.id)) return;

  markNotified(profile.id);
  const message = `Time for creatine, ${profile.name}.`;

  if (document.hidden && notificationState().permission === 'granted') {
    try {
      new Notification('Creatine reminder', {
        body: message,
        icon: new URL('icons/icon-192.png', location.href).href,
        tag: 'reps-creatine',
      });
      return;
    } catch (err) {
      console.warn('Notification failed, using in-app reminder.', err);
    }
  }
  toast(message);
}

export function startReminders() {
  const tick = () => checkCreatineReminder();
  tick();
  window.setInterval(tick, 30000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) tick();
  });
}
