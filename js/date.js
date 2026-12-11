// Date helpers. All stored dates are local "YYYY-MM-DD" keys.
// A key is built from local calendar fields, never from toISOString(),
// so a 23:30 workout stays on the right day.

export const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];
export const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const WEEKDAYS_MIN = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
export const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
export const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const pad2 = (n) => String(n).padStart(2, '0');

/** Local Date -> "YYYY-MM-DD" */
export function dateKey(date = new Date()) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/** "YYYY-MM-DD" -> local Date at noon (DST safe) */
export function parseKey(key) {
  const [y, m, d] = String(key).split('-').map(Number);
  if (!y || !m || !d) return new Date(NaN);
  return new Date(y, m - 1, d, 12, 0, 0, 0);
}

export function isValidKey(key) {
  return typeof key === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(key) && !isNaN(parseKey(key));
}

export function todayKey() {
  return dateKey(new Date());
}

export function addDays(key, delta) {
  const d = parseKey(key);
  d.setDate(d.getDate() + delta);
  return dateKey(d);
}

/** 0 = Sunday ... 6 = Saturday, in local time. */
export function weekdayOf(key) {
  return parseKey(key).getDay();
}

/** Monday-first start of week. */
export function startOfWeek(key) {
  return addDays(key, -((weekdayOf(key) + 6) % 7));
}

export function endOfWeek(key) {
  return addDays(startOfWeek(key), 6);
}

export function startOfMonth(key) {
  const d = parseKey(key);
  return dateKey(new Date(d.getFullYear(), d.getMonth(), 1, 12));
}

export function endOfMonth(key) {
  const d = parseKey(key);
  return dateKey(new Date(d.getFullYear(), d.getMonth() + 1, 0, 12));
}

export function addMonths(key, delta) {
  const d = parseKey(key);
  d.setDate(1);
  d.setMonth(d.getMonth() + delta);
  return dateKey(d);
}

export function daysBetween(fromKey, toKey) {
  return Math.round((parseKey(toKey) - parseKey(fromKey)) / 86400000);
}

/** Monday-first calendar grid: 6 weeks of 7 cells (null for padding). */
export function monthGrid(key) {
  const first = startOfMonth(key);
  const lead = (weekdayOf(first) + 6) % 7;
  const total = 42;
  const cells = [];
  for (let i = 0; i < total; i++) {
    const offset = i - lead;
    const d = parseKey(first);
    d.setDate(d.getDate() + offset);
    cells.push(dateKey(d));
  }
  return {
    month: parseKey(first).getMonth(),
    year: parseKey(first).getFullYear(),
    first,
    last: endOfMonth(key),
    showSixthWeek: cells.slice(35).some((k) => parseKey(k).getMonth() === parseKey(first).getMonth()),
    cells,
  };
}

// ---------- formatting ----------
export function formatDate(key, opts = { month: 'short', day: 'numeric' }) {
  return new Intl.DateTimeFormat('en-GB', opts).format(parseKey(key));
}

export function formatLong(key) {
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(parseKey(key));
}

export function formatDayMonth(key) {
  return formatDate(key, { day: 'numeric', month: 'long' });
}

export function relativeDay(key, today = todayKey()) {
  if (key === today) return 'Today';
  if (key === addDays(today, -1)) return 'Yesterday';
  if (key === addDays(today, 1)) return 'Tomorrow';
  return formatLong(key);
}

export function greeting(hour = new Date().getHours()) {
  if (hour < 5) return 'Late night';
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

export function timeLabel(hhmm) {
  if (!/^\d{2}:\d{2}$/.test(hhmm || '')) return '';
  const [h, m] = hhmm.split(':').map(Number);
  const d = new Date();
  d.setHours(h, m, 0, 0);
  // use the device locale so it matches the native time input
  return new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' }).format(d);
}

export function nowMinutes() {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
}

export function minutesOf(hhmm) {
  if (!/^\d{2}:\d{2}$/.test(hhmm || '')) return null;
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}
