// Contribution graph + monthly calendar markup (built from saved habit records).
import { calendarData, heatmapData } from './selectors.js';
import { formatDate, MONTHS, parseKey, startOfMonth, WEEKDAYS_MIN } from './date.js';
import { esc } from './ui.js';
import { LEVEL_TEXT } from './views/shared.js';

const DAY_LABELS = ['', 'Mon', '', 'Wed', '', 'Fri', ''];

export function heatmapHTML(profile, today) {
  const { columns, labels } = heatmapData(profile, today, 12);
  const monthRow = columns
    .map((_, index) => {
      const label = labels.find((entry) => entry.index === index);
      return `<div class="heat-month-slot">${label ? `<span class="heat-month">${label.text}</span>` : ''}</div>`;
    })
    .join('');

  const grid = columns
    .map((cells) => {
      const cellHTML = cells
        .map((cell) => {
          if (cell.disabled) return '<div class="heat-cell blank"></div>';
          const label = `${formatDate(cell.key, { weekday: 'short', day: 'numeric', month: 'short' })}: ${LEVEL_TEXT[cell.level]}`;
          return `<button class="heat-cell ${cell.isToday ? 'is-today' : ''}" data-date="${cell.key}" data-level="${cell.level}" aria-label="${esc(label)}" title="${esc(label)}"></button>`;
        })
        .join('');
      return `<div class="heat-col">${cellHTML}</div>`;
    })
    .join('');

  return `
    <div class="heat-wrap">
      <div class="heat-days">${DAY_LABELS.map((label) => `<span>${label}</span>`).join('')}</div>
      <div class="heat-scroll" data-heat-scroll>
        <div class="heat">
          <div class="heat-months">${monthRow}</div>
          <div class="heat-grid">${grid}</div>
        </div>
      </div>
    </div>
    <div class="legend">
      <span class="row" style="gap:5px"><i class="heat-cell" data-level="0"></i>None</span>
      <span class="row" style="gap:5px"><i class="heat-cell" data-level="1"></i>Some</span>
      <span class="row" style="gap:5px"><i class="heat-cell" data-level="2"></i>Most</span>
      <span class="row" style="gap:5px"><i class="heat-cell" data-level="3"></i>All</span>
    </div>
    <p class="tiny muted" style="margin-top:8px">Each square is one day. Tap a square to open it.</p>`;
}

export function calendarHTML(profile, monthKey, today) {
  const data = calendarData(profile, monthKey);
  const title = `${MONTHS[parseKey(data.first).getMonth()]} ${data.year}`;
  const canGoNext = data.first < startOfMonth(today);
  const cells = data.cells.map((cell) => {
    if (!cell.inMonth) return '<div class="cal-cell blank"></div>';
    const level = cell.isFuture ? 0 : cell.level;
    const label = `${formatDate(cell.key, { weekday: 'short', day: 'numeric', month: 'short' })}: ${LEVEL_TEXT[level]}`;
    return `<button class="cal-cell ${cell.isToday ? 'is-today' : ''}" data-date="${cell.key}" data-level="${level}"
      aria-label="${esc(label)}">${parseKey(cell.key).getDate()}</button>`;
  }).join('');

  return `
    <div class="cal-head">
      <button class="btn-icon" data-cal-nav="-1" aria-label="Previous month">${'‹'}</button>
      <strong style="font-size:14.5px">${esc(title)}</strong>
      <button class="btn-icon" data-cal-nav="1" aria-label="Next month" ${canGoNext ? '' : 'disabled'}>${'›'}</button>
    </div>
    <div class="cal-dow">${[1, 2, 3, 4, 5, 6, 0].map((d) => `<span>${WEEKDAYS_MIN[d]}</span>`).join('')}</div>
    <div class="cal-grid">${cells}</div>
    <p class="tiny muted" style="margin-top:10px">Darker squares mean more habits done. Tap a date to open it.</p>`;
}
