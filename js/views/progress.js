// Progress — statistics, charts, personal records, measurements and history.
import { getState, loadPhotos, MEASURE_FIELDS, MEASURE_LABELS } from '../store.js?v=4';
import {
  RANGES,
  bodyweightSeries,
  calendarMonth,
  exerciseNames,
  exerciseStats,
  fmtWeight,
  habitRecent,
  habitStats,
  habitStreak,
  logEntriesBetween,
  measurementSummary,
  monthStats,
  muscleBreakdown,
  personalRecords,
  rangeStart,
  strengthSeries,
  toDisplayWeight,
  totals,
  unitLabel,
  volumeSeries,
  weeklyReport,
  workoutHistory,
  workoutStreak,
} from '../selectors.js?v=4';
import {
  addPhoto,
  deleteWorkout,
  removeBodyweight,
  removeMeasurements,
  removePhoto,
  saveWorkoutNotes,
  setBodyweight,
  setMeasurements,
} from '../actions.js?v=4';
import {
  addMonths,
  formatDate,
  formatDuration,
  parseKey,
  startOfMonth,
  todayKey,
  WEEKDAYS_SHORT,
} from '../date.js?v=4';
import {
  confirmDialog,
  esc,
  fmtNumber,
  icon,
  imageFileToDataUrl,
  openSheet,
  requestRender,
  toast,
} from '../ui.js?v=4';
import { barChart, bindCharts, distribution, lineChart } from '../chart.js?v=4';
import { openDaySheet, openHabitSheet, openTextSheet } from './shared.js?v=4';

let range = 'month';
let selectedExercise = null;
let monthKey = startOfMonth(todayKey());
let showAllPrs = false;
let showAllHistory = false;
let chartsBound = false;

const RANGE_TITLE = {
  week: 'Last 7 days',
  month: 'Last 30 days',
  '3m': 'Last 3 months',
  year: 'Last 12 months',
  all: 'All time',
};

function volumeLabel(state, kg) {
  const display = toDisplayWeight(state, kg);
  return `${fmtNumber(display, 1)} ${unitLabel(state)}`;
}

function rangeNumbers(state, from) {
  let sets = 0;
  let volume = 0;
  let seconds = 0;
  let workouts = 0;
  for (const [, log] of logEntriesBetween(state, from)) {
    const stats = exerciseStats(log.exercises);
    sets += stats.setsDone;
    volume += stats.volume;
    seconds += Number(log.durationSec) || 0;
    workouts += 1;
  }
  return { sets, volume, minutes: Math.round(seconds / 60), workouts };
}

function bodyweightSummary(state) {
  const entries = Object.entries(state.logs.bodyweight)
    .filter(([key, value]) => /^\d{4}-\d{2}-\d{2}$/.test(key) && Number(value) > 0)
    .sort((a, b) => (a[0] < b[0] ? -1 : 1));
  if (!entries.length) return { latest: null, previous: null, delta: 0 };
  const latest = entries[entries.length - 1];
  const previous = entries.length > 1 ? entries[entries.length - 2] : null;
  const latestDisplay = toDisplayWeight(state, latest[1]);
  const previousDisplay = previous ? toDisplayWeight(state, previous[1]) : null;
  return {
    latest: { key: latest[0], kg: latest[1], display: latestDisplay },
    previous: previous ? { key: previous[0], kg: previous[1], display: previousDisplay } : null,
    delta: previousDisplay === null ? 0 : Math.round((latestDisplay - previousDisplay) * 10) / 10,
  };
}

function openWorkoutMenu(key) {
  const state = getState();
  const log = state.logs.workouts[key];
  if (!log) return;
  const stats = exerciseStats(log.exercises);

  openSheet({
    title: log.name || 'Workout',
    subtitle: `${formatDate(key, { weekday: 'long', day: 'numeric', month: 'long' })} · ${stats.setsDone} sets`,
    body: `<div class="stack">
      <div class="stats-grid three">
        <div class="stat">
          <div class="stat-value sm">${fmtNumber(toDisplayWeight(state, stats.volume), 0)}</div>
          <div class="stat-label">Volume ${esc(unitLabel(state))}</div>
        </div>
        <div class="stat">
          <div class="stat-value sm">${stats.setsDone}</div>
          <div class="stat-label">Sets</div>
        </div>
        <div class="stat">
          <div class="stat-value sm">${log.durationSec ? esc(formatDuration(log.durationSec)) : '—'}</div>
          <div class="stat-label">Duration</div>
        </div>
      </div>
      <div class="field">
        <span class="field-label">Notes</span>
        <p class="small ${log.notes ? '' : 'muted'}">${log.notes ? esc(log.notes) : 'No notes for this workout.'}</p>
      </div>
      <button class="btn ghost block" data-edit-notes>${icon('pencil', { size: 16 })}Edit notes</button>
      <button class="btn danger block" data-delete-workout>${icon('trash', { size: 16 })}Delete workout</button>
    </div>`,
    onMount(sheet, close) {
      sheet.addEventListener('click', async (event) => {
        if (event.target.closest('[data-edit-notes]')) {
          openTextSheet({
            title: 'Workout notes',
            subtitle: 'How did it feel? Anything to remember for next time.',
            multiline: true,
            value: getState().logs.workouts[key]?.notes || '',
            placeholder: 'Felt strong, add 2.5 kg next week…',
            confirmLabel: 'Save notes',
            onSave(value) {
              saveWorkoutNotes(key, value);
              toast('Notes saved.');
              return true;
            },
          });
          return;
        }
        if (event.target.closest('[data-delete-workout]')) {
          const ok = await confirmDialog({
            title: 'Delete this workout?',
            message: 'This session, and every set in it, is removed from your history. This cannot be undone.',
            confirmLabel: 'Delete workout',
            danger: true,
          });
          if (!ok) return;
          deleteWorkout(key);
          close();
          toast('Workout deleted.');
        }
      });
    },
  });
}

function openBodyweightSheet() {
  const state = getState();
  const today = todayKey();
  const unit = unitLabel(state);
  const current = state.logs.bodyweight[today] ? toDisplayWeight(state, state.logs.bodyweight[today]) : '';

  openTextSheet({
    title: 'Log bodyweight',
    subtitle: 'One weigh-in a day is enough. Morning, after the bathroom, is most consistent.',
    label: `Weight (${unit})`,
    value: current ? String(current) : '',
    placeholder: unit === 'lb' ? 'e.g. 172.5' : 'e.g. 78.4',
    confirmLabel: 'Save weight',
    onSave(value) {
      const n = Number(String(value).replace(',', '.'));
      if (!Number.isFinite(n) || n <= 0) {
        toast('Enter a weight first.');
        return false;
      }
      const kg = unit === 'lb' ? n / 2.20462 : n;
      if (kg < 20 || kg > 500) {
        toast('That weight looks out of range.');
        return false;
      }
      if (!setBodyweight(today, kg)) {
        toast('Could not save that weight.');
        return false;
      }
      toast('Bodyweight saved.');
      return true;
    },
  });
}

function openMeasureSheet() {
  const state = getState();
  const today = todayKey();
  const current = state.logs.measurements[today] || {};
  const latest = measurementSummary(state).latest;
  const valueOf = (field) => current[field] ?? latest?.values[field] ?? '';
  openSheet({
    title: 'Body measurements',
    subtitle: 'In centimetres. Leave a field empty to skip it.',
    body: `<div class="stack">
      <div class="measure-grid">
        ${MEASURE_FIELDS.map(
          (field) => `<div class="field">
            <label class="field-label" for="m-${field}">${esc(MEASURE_LABELS[field])}</label>
            <input id="m-${field}" class="input" type="number" min="5" max="300" step="0.5"
              inputmode="decimal" data-measure="${field}" value="${valueOf(field)}" placeholder="cm" />
          </div>`
        ).join('')}
      </div>
      <p class="hint">Measured at the same time of day, relaxed, gives the clearest trend.</p>
    </div>`,
    actions: `<button class="btn ghost" data-sheet-close>Cancel</button>
      ${current && Object.keys(current).length ? '<button class="btn danger" data-measure-clear>Clear today</button>' : ''}
      <button class="btn primary" data-measure-save>Save</button>`,
    onMount(sheet, close) {
      const clear = sheet.querySelector('[data-measure-clear]');
      if (clear) {
        clear.addEventListener('click', async () => {
          const ok = await confirmDialog({
            title: "Clear today's measurements?",
            message: 'The numbers saved today are removed. Other days stay.',
            confirmLabel: 'Clear',
            danger: true,
          });
          if (!ok) return;
          removeMeasurements(today);
          close();
          toast('Today’s measurements cleared.');
        });
      }
      sheet.querySelector('[data-measure-save]').addEventListener('click', () => {
        const patch = {};
        let any = false;
        sheet.querySelectorAll('[data-measure]').forEach((input) => {
          const value = Number(String(input.value).replace(',', '.'));
          patch[input.dataset.measure] = Number.isFinite(value) && value > 0 ? value : 0;
          if (patch[input.dataset.measure] > 0) any = true;
        });
        if (!any) {
          toast('Enter at least one measurement.');
          return;
        }
        if (!setMeasurements(today, patch)) {
          toast('Could not save those measurements.');
          return;
        }
        close();
        toast('Measurements saved.');
      });
    },
  });
}

function openPhotoSheet(photo) {
  openSheet({
    title: 'Progress photo',
    subtitle: formatDate(photo.date, { day: 'numeric', month: 'long', year: 'numeric' }),
    body: `<img class="photo-full" src="${esc(photo.data)}" alt="Progress photo from ${esc(photo.date)}" />
      ${photo.note ? `<p class="small" style="margin-top:10px">${esc(photo.note)}</p>` : ''}`,
    actions: `<button class="btn ghost" data-sheet-close>Close</button>
      <button class="btn danger" data-photo-delete>Delete photo</button>`,
    onMount(sheet, close) {
      sheet.querySelector('[data-photo-delete]').addEventListener('click', async () => {
        const ok = await confirmDialog({
          title: 'Delete this photo?',
          message: 'The photo is removed from this device. This cannot be undone.',
          confirmLabel: 'Delete',
          danger: true,
        });
        if (!ok) return;
        removePhoto(photo.id);
        close();
        toast('Photo deleted.');
      });
    },
  });
}

export function renderProgress(view, state) {
  if (!chartsBound) {
    bindCharts(view);
    chartsBound = true;
  }

  const today = todayKey();
  const from = rangeStart(state, range, today);
  const all = totals(state);
  const inRange = rangeNumbers(state, from);
  const streak = workoutStreak(state, today);
  const month = monthStats(state, today);
  const unit = unitLabel(state);
  const history = workoutHistory(state);
  const prs = personalRecords(state);
  const weight = bodyweightSummary(state);
  const report = weeklyReport(state, today);
  const measures = measurementSummary(state);
  const photos = loadPhotos();
  const goalPct = Math.min(100, report.goalPct);
  const consistency =
    report.completed >= report.goal
      ? 'Weekly goal reached. That is a strong week.'
      : report.completed
        ? `${report.goal - report.completed} more workout${
            report.goal - report.completed === 1 ? '' : 's'
          } to reach your weekly goal.`
        : 'No workouts logged this week yet. Start with one session.';

  const names = exerciseNames(state);
  if (!selectedExercise || !names.includes(selectedExercise)) {
    selectedExercise =
      names.find((name) => strengthSeries(state, name, from).length > 0) || names[0] || '';
  }
  const strength = strengthSeries(state, selectedExercise, from);
  const strengthDelta =
    strength.length > 1 ? Math.round((strength[strength.length - 1].value - strength[0].value) * 10) / 10 : 0;
  const volume = volumeSeries(state, from, range);
  const weightSeries = bodyweightSeries(state, from);
  const muscles = muscleBreakdown(state, from).map((row) => ({
    ...row,
    valueLabel: `${row.value} ${row.value === 1 ? 'set' : 'sets'}`,
  }));
  const calendar = calendarMonth(state, monthKey, today);
  const canGoNext = monthKey < startOfMonth(today);
  const habits = (state.habits || []).filter((habit) => habit.enabled !== false);
  const habitOverview = habitStats(state, today);
  const visiblePrs = showAllPrs ? prs : prs.slice(0, 8);
  const visibleHistory = showAllHistory ? history : history.slice(0, 8);

  view.innerHTML = `
    <header class="view-head">
      <p class="eyebrow">Your training</p>
      <h1 class="title" style="margin-top:8px">Progress</h1>
      <p class="subtitle">${esc(RANGE_TITLE[range] || 'Last 30 days')} · ${inRange.workouts} workout${
        inRange.workouts === 1 ? '' : 's'
      }</p>
    </header>

    <div class="stack">
      <section class="card">
        <div class="between" style="align-items:flex-start">
          <div>
            <p class="eyebrow">All time</p>
            <p class="stat-hero" style="margin-top:6px">${fmtNumber(all.workouts)}</p>
            <p class="small muted">workouts completed</p>
          </div>
          <span class="pill ${streak > 0 ? 'green' : ''}">
            ${icon('flame', { size: 13 })}${streak} streak
          </span>
        </div>
        <div class="divider"></div>
        <div class="stats-grid three">
          <div class="stat plain">
            <div class="stat-value sm">${fmtNumber(inRange.sets)}</div>
            <div class="stat-label">Sets</div>
          </div>
          <div class="stat plain">
            <div class="stat-value sm">${fmtNumber(toDisplayWeight(state, inRange.volume), 0)}<span class="muted" style="font-size:11.5px"> ${esc(
              unit
            )}</span></div>
            <div class="stat-label">Volume</div>
          </div>
          <div class="stat plain">
            <div class="stat-value sm">${fmtNumber(inRange.minutes)}<span class="muted" style="font-size:11.5px"> min</span></div>
            <div class="stat-label">Trained</div>
          </div>
        </div>
        <p class="tiny muted" style="margin-top:12px">
          ${
            month.scheduled
              ? `This month: ${month.completed} of ${month.scheduled} planned workouts.`
              : 'No planned workouts before today in this month.'
          }
          ${all.volume ? ` ${volumeLabel(state, all.volume)} lifted in total.` : ''}
        </p>
      </section>

      <section class="card">
        <div class="between" style="align-items:flex-start">
          <div>
            <p class="eyebrow">Weekly report</p>
            <h2 class="card-title" style="margin-top:3px">This week</h2>
          </div>
          <span class="pill ${goalPct >= 100 ? 'green' : 'accent'}">${icon('target', {
            size: 12,
          })}${report.completed}/${report.goal}</span>
        </div>
        <div class="progress thin" style="margin:10px 0 12px"><span style="width:${goalPct}%"></span></div>
        <div class="report-grid">
          <div class="report-item">
            <p class="report-value">${report.completed}<span class="muted">/${report.planned || '—'}</span></p>
            <p class="report-label">Workouts done</p>
          </div>
          <div class="report-item">
            <p class="report-value">${fmtNumber(toDisplayWeight(state, report.volume), 0)}</p>
            <p class="report-label">Volume ${esc(unit)}</p>
          </div>
          <div class="report-item">
            <p class="report-value">${report.exercises}</p>
            <p class="report-label">Exercises done</p>
          </div>
          <div class="report-item">
            <p class="report-value">${report.minutes}<span class="muted"> min</span></p>
            <p class="report-label">Time trained</p>
          </div>
          <div class="report-item">
            <p class="report-value">${report.habitPct}<span class="muted">%</span></p>
            <p class="report-label">Habits</p>
          </div>
          <div class="report-item">
            <p class="report-value">${report.prs}</p>
            <p class="report-label">New records</p>
          </div>
        </div>
        ${
          report.improvements.length
            ? `<div class="divider"></div>
              <p class="field-label">Biggest strength gains</p>
              ${report.improvements
                .map(
                  (gain) => `<div class="between" style="padding:5px 0;gap:10px">
                    <span class="small grow" style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(
                      gain.name
                    )}</span>
                    <span class="tiny muted tabular">${fmtNumber(gain.before, 1)} → ${fmtNumber(
                      gain.after,
                      1
                    )} ${esc(unit)}</span>
                    <span class="pill green">+${fmtNumber(gain.delta, 1)}</span>
                  </div>`
                )
                .join('')}`
            : ''
        }
        <p class="small muted" style="margin-top:10px">${esc(consistency)}${
          report.prs ? ` ${report.prs} new personal record${report.prs === 1 ? '' : 's'}.` : ''
        }</p>
      </section>

      <div class="segmented" role="group" aria-label="Time range">
        ${RANGES.map(
          (entry) =>
            `<button data-range="${entry.id}" aria-pressed="${entry.id === range}">${esc(entry.label)}</button>`
        ).join('')}
      </div>

      <section class="card">
        <div class="between" style="margin-bottom:10px">
          <div>
            <h2 class="card-title">Strength</h2>
            <p class="item-meta">Estimated 1RM over time</p>
          </div>
          ${
            strength.length > 1 && strengthDelta
              ? `<span class="pill ${strengthDelta > 0 ? 'green' : ''}">${icon('trend', { size: 12 })}${strengthDelta > 0
                  ? '+'
                  : ''}${fmtNumber(strengthDelta, 1)} ${esc(unit)}</span>`
              : ''
          }
        </div>
        ${
          names.length
            ? `<select class="select" data-exercise aria-label="Exercise">
                ${names
                  .map(
                    (name) =>
                      `<option value="${esc(name)}" ${name === selectedExercise ? 'selected' : ''}>${esc(name)}</option>`
                  )
                  .join('')}
              </select>`
            : ''
        }
        <div style="margin-top:12px">
          ${
            strength.length > 1
              ? lineChart({ points: strength, unit: ` ${unit}`, height: 160 })
              : strength.length === 1
                ? `<div class="stat" style="padding:16px">
                    <div class="stat-value">${fmtNumber(strength[0].value, 1)}<span class="muted" style="font-size:13px"> ${esc(
                      unit
                    )}</span></div>
                    <div class="stat-label">Estimated 1RM · ${esc(strength[0].label)}</div>
                  </div>
                  <p class="tiny muted" style="margin-top:8px">One session in this period. Log ${esc(
                    selectedExercise || 'this exercise'
                  )} again to see the trend.</p>`
                : `<div class="chart-empty">No sets logged yet. Finish a workout to see your strength curve.</div>`
          }
        </div>
      </section>

      <section class="card">
        <div class="card-head" style="margin-bottom:6px">
          <div>
            <h2 class="card-title">Training volume</h2>
            <p class="item-meta">${range === 'week' ? 'Per day' : 'Per week'} · weight × reps</p>
          </div>
          <span class="pill">${esc(unit)}</span>
        </div>
        ${barChart({ bars: volume, unit: ` ${unit}`, height: 150 })}
      </section>

      <section class="card">
        <div class="between" style="align-items:flex-start">
          <div>
            <h2 class="card-title">Bodyweight</h2>
            <p class="item-meta">${
              weight.latest
                ? `Last logged ${esc(formatDate(weight.latest.key, { day: 'numeric', month: 'short' }))}`
                : 'No weigh-ins yet'
            }</p>
          </div>
          ${
            weight.latest
              ? `<div style="text-align:right">
                  <p class="stat-value sm">${fmtNumber(weight.latest.display, 1)}<span class="muted" style="font-size:11.5px"> ${esc(
                    unit
                  )}</span></p>
                  ${
                    weight.delta
                      ? `<p class="tiny muted">${weight.delta > 0 ? '+' : ''}${fmtNumber(weight.delta, 1)} ${esc(
                          unit
                        )} since last</p>`
                      : ''
                  }
                </div>`
              : ''
          }
        </div>
        <div style="margin-top:10px">
          ${
            weightSeries.length > 1
              ? lineChart({ points: weightSeries, unit: ` ${unit}`, height: 140 })
              : weightSeries.length === 1
                ? `<div class="banner">${icon('scale', { size: 16 })}One weigh-in logged. Add another to see the trend.</div>`
                : `<div class="chart-empty">Log your weight to follow the trend.</div>`
          }
        </div>
        <div class="row" style="margin-top:12px;gap:8px">
          <button class="btn ghost grow" data-log-weight>${icon('scale', { size: 16 })}${
            state.logs.bodyweight[today] ? 'Update today' : 'Log weight'
          }</button>
          ${
            state.logs.bodyweight[today]
              ? `<button class="btn danger" data-remove-weight aria-label="Remove today’s weight">${icon('trash', {
                  size: 16,
                })}</button>`
              : ''
          }
        </div>
      </section>

      <section class="card">
        <div class="between" style="align-items:flex-start">
          <div>
            <h2 class="card-title">Measurements</h2>
            <p class="item-meta">${
              measures.latest
                ? `Last updated ${esc(formatDate(measures.latest.key, { day: 'numeric', month: 'short' }))}`
                : 'No measurements yet'
            }</p>
          </div>
          <button class="btn small ghost" data-measure>${icon('pencil', { size: 14 })}${
            measures.latest ? 'Update' : 'Add'
          }</button>
        </div>
        ${
          measures.fields.length
            ? `<div class="stats-grid three" style="margin-top:12px">${measures.fields
                .map(
                  (item) => `<div class="stat">
                    <div class="stat-value sm">${fmtNumber(item.value, 1)}<span class="muted" style="font-size:10.5px"> cm</span></div>
                    <div class="stat-label">${esc(MEASURE_LABELS[item.field] || item.field)}${
                      item.delta ? ` · ${item.delta > 0 ? '+' : ''}${fmtNumber(item.delta, 1)}` : ''
                    }</div>
                  </div>`
                )
                .join('')}</div>`
            : `<p class="hint" style="padding:8px 0 2px">Add waist, chest or arm size to follow the change over time.</p>`
        }
        ${
          measures.entries.length > 1
            ? `<p class="tiny muted" style="margin-top:10px">${measures.entries.length} entries since ${esc(
                formatDate(measures.entries[measures.entries.length - 1].key, { day: 'numeric', month: 'short' })
              )}.</p>`
            : ''
        }
      </section>

      <section class="card">
        <div class="between">
          <div>
            <h2 class="card-title">Progress photos</h2>
            <p class="item-meta">${photos.length} photo${photos.length === 1 ? '' : 's'} on this device</p>
          </div>
          <button class="btn small ghost" data-add-photo>${icon('plus', { size: 15 })}Add</button>
        </div>
        <input id="photo-file" type="file" accept="image/*" hidden />
        <div class="photo-grid" style="margin-top:12px">
          <button class="photo-tile photo-add" data-add-photo aria-label="Add a progress photo">
            ${icon('plus', { size: 22 })}<span>Add photo</span>
          </button>
          ${photos
            .slice(0, 9)
            .map(
              (photo) => `<button class="photo-tile" data-open-photo="${photo.id}" aria-label="Photo from ${esc(
                formatDate(photo.date, { day: 'numeric', month: 'short' })
              )}">
                <img src="${esc(photo.data)}" alt="Progress photo from ${esc(photo.date)}" loading="lazy" />
                <span class="photo-date">${esc(formatDate(photo.date, { day: 'numeric', month: 'short' }))}</span>
              </button>`
            )
            .join('')}
        </div>
        <p class="tiny muted" style="margin-top:10px">Photos stay on this device and are included in a JSON backup.</p>
      </section>

      <section class="card">
        <div class="between" style="margin-bottom:8px">
          <div>
            <h2 class="card-title">Personal records</h2>
            <p class="item-meta">Best estimated 1RM per exercise</p>
          </div>
          <span class="pill">${prs.length}</span>
        </div>
        ${
          visiblePrs.length
            ? `<div>${visiblePrs
                .map(
                  (record) => `<button class="pr-row" data-open-day="${record.date}" style="width:100%;text-align:left">
                    <span class="setting-icon amber">${icon('trophy', { size: 16 })}</span>
                    <span class="item-main">
                      <span class="item-name" style="display:block">${esc(record.name)}</span>
                      <span class="item-meta" style="display:block">${esc(
                        fmtWeight(state, record.weight)
                      )} × ${record.reps} · ${esc(formatDate(record.date, { day: 'numeric', month: 'short' }))}</span>
                    </span>
                    <span class="tabular" style="font-size:13px;color:var(--muted);flex:none">
                      ${fmtNumber(toDisplayWeight(state, record.e1rm), 1)} ${esc(unit)}
                    </span>
                  </button>`
                )
                .join('')}</div>
            ${prs.length > 8 ? `<button class="btn ghost block" style="margin-top:10px" data-toggle-prs>${
              showAllPrs ? 'Show less' : `Show all ${prs.length}`
            }</button>` : ''}`
            : `<p class="hint" style="padding:8px 0">No records yet. Finish a workout with weights to set your first PR.</p>`
        }
      </section>

      <section class="card">
        <div class="card-head" style="margin-bottom:10px">
          <div>
            <h2 class="card-title">Muscle groups</h2>
            <p class="item-meta">Completed sets in this period</p>
          </div>
        </div>
        ${distribution(muscles)}
      </section>

      <section class="card">
        <div class="between" style="margin-bottom:10px">
          <div>
            <h2 class="card-title">Habits</h2>
            <p class="item-meta">${
              habits.length
                ? `${habitOverview.currentStreak} day streak · ${habitOverview.weekPct}% this week`
                : 'No habits yet'
            }</p>
          </div>
          ${habits.length ? `<span class="pill">${habits.length}</span>` : ''}
        </div>
        ${
          habits.length
            ? `<div class="list">${habits
                .map((habit) => {
                  const streak = habitStreak(state, habit, today);
                  const cells = habitRecent(state, habit, 14, today);
                  return `<button class="list-item tappable habit-history-row" data-habit-history="${habit.id}">
                    <span class="item-main">
                      <span class="item-name" style="display:block">${esc(habit.name)}</span>
                      <span class="item-meta" style="display:block">${
                        streak > 0 ? `${streak} day streak` : 'No streak yet'
                      }</span>
                      <span class="habit-dots" aria-hidden="true">${cells
                        .map(
                          (cell) =>
                            `<i class="habit-dot ${cell.done ? 'done' : ''} ${cell.due ? '' : 'off'} ${
                              cell.isToday ? 'today' : ''
                            }"></i>`
                        )
                        .join('')}</span>
                    </span>
                    <span class="chev">${icon('chevronRight', { size: 17 })}</span>
                  </button>`;
                })
                .join('')}</div>
              <p class="tiny muted" style="margin-top:8px">Last 14 days. Tap a habit to open its calendar.</p>`
            : `<p class="hint" style="padding:8px 0">Add a habit on Home to start its history.</p>`
        }
      </section>

      <section class="card">
        <div class="cal-head">
          <button class="btn-icon" data-cal-nav="-1" aria-label="Previous month">${icon('chevronLeft', { size: 18 })}</button>
          <strong style="font-size:14.5px">${esc(calendar.title)}</strong>
          <button class="btn-icon" data-cal-nav="1" aria-label="Next month" ${canGoNext ? '' : 'disabled'}>${icon(
            'chevronRight',
            { size: 18 }
          )}</button>
        </div>
        <div class="cal-dow">
          ${[1, 2, 3, 4, 5, 6, 0].map((day) => `<span>${WEEKDAYS_SHORT[day][0]}</span>`).join('')}
        </div>
        <div class="cal-grid">
          ${calendar.cells
            .map((cell) => {
              if (!cell.inMonth) return '<div class="cal-cell blank"></div>';
              const future = cell.key > today;
              // today is not "missed" until it is over
              const status =
                cell.key === today && cell.status === 'missed' ? 'scheduled' : cell.status;
              const title = `${formatDate(cell.key, { weekday: 'short', day: 'numeric', month: 'short' })}: ${
                status === 'completed'
                  ? cell.workout || 'Workout'
                  : status === 'missed'
                    ? 'Missed workout'
                    : status === 'scheduled'
                      ? 'Scheduled workout'
                      : 'Rest day'
              }`;
              return `<button class="cal-cell ${cell.isToday ? 'is-today' : ''} ${
                future ? 'is-future' : ''
              }" data-date="${cell.key}" data-status="${status}" aria-label="${esc(title)}"
                title="${esc(title)}">${parseKey(cell.key).getDate()}</button>`;
            })
            .join('')}
        </div>
        <div class="cal-legend">
          <span><i class="legend-dot" style="background:var(--accent)"></i>Completed</span>
          <span><i class="legend-dot" style="background:var(--accent-soft)"></i>Scheduled</span>
          <span><i class="legend-dot" style="background:var(--red-soft)"></i>Missed</span>
          <span><i class="legend-dot" style="background:var(--surface-3)"></i>Rest</span>
        </div>
        <p class="tiny muted" style="margin-top:10px">Tap any date to see the exercises, sets and weights.</p>
      </section>

      <section class="card">
        <div class="between" style="margin-bottom:8px">
          <div>
            <h2 class="card-title">History</h2>
            <p class="item-meta">${history.length} saved workout${history.length === 1 ? '' : 's'}</p>
          </div>
        </div>
        ${
          visibleHistory.length
            ? `<div>${visibleHistory
                .map((entry) => {
                  const date = parseKey(entry.key);
                  return `<div class="history-row">
                    <button class="date-badge" data-open-day="${entry.key}" aria-label="Open ${esc(entry.name)}">
                      <span class="d">${date.getDate()}</span>
                      <span class="m">${esc(
                        new Intl.DateTimeFormat('en-GB', { month: 'short' }).format(date).replace('.', '')
                      )}</span>
                    </button>
                    <button class="item-main" data-open-day="${entry.key}" style="background:none;text-align:left">
                      <span class="item-name" style="display:block">${esc(entry.name)}</span>
                      <span class="item-meta" style="display:block">${entry.setsDone} ${
                        entry.setsDone === 1 ? 'set' : 'sets'
                      }${
                        entry.volume ? ` · ${esc(volumeLabel(state, entry.volume))}` : ''
                      }${entry.durationSec ? ` · ${esc(formatDuration(entry.durationSec))}` : ''}</span>
                    </button>
                    <button class="btn-icon plain" data-history-menu="${entry.key}"
                      aria-label="More for ${esc(entry.name)}">${icon('dots', { size: 18 })}</button>
                  </div>`;
                })
                .join('')}</div>
            ${history.length > 8 ? `<button class="btn ghost block" style="margin-top:10px" data-toggle-history>${
              showAllHistory ? 'Show less' : `Show all ${history.length}`
            }</button>` : ''}`
            : `<p class="hint" style="padding:8px 0">No workouts saved yet. Start one from the Workouts tab.</p>`
        }
      </section>
    </div>`;

  view.onchange = async (event) => {
    if (event.target.id === 'photo-file') {
      const [file] = event.target.files || [];
      event.target.value = '';
      if (!file) return;
      if (!file.type.startsWith('image/')) {
        toast('Pick an image file.');
        return;
      }
      try {
        const data = await imageFileToDataUrl(file, { max: 900, quality: 0.62 });
        if (!addPhoto({ data })) {
          toast('Could not save that photo. This browser’s storage may be full.');
          return;
        }
        toast('Photo added.');
      } catch (err) {
        toast(err.message || 'That photo could not be read.');
      }
      return;
    }
    const select = event.target.closest('[data-exercise]');
    if (!select) return;
    selectedExercise = select.value;
    requestRender();
  };

  view.onclick = (event) => {
    const target = event.target;

    const rangeButton = target.closest('[data-range]');
    if (rangeButton) {
      if (rangeButton.dataset.range === range) return;
      range = rangeButton.dataset.range;
      requestRender();
      return;
    }

    const nav = target.closest('[data-cal-nav]');
    if (nav) {
      const next = addMonths(monthKey, Number(nav.dataset.calNav));
      if (next <= startOfMonth(todayKey())) monthKey = next;
      requestRender();
      return;
    }

    const day = target.closest('[data-open-day]');
    if (day) {
      openDaySheet(day.dataset.openDay);
      return;
    }

    const habitRow = target.closest('[data-habit-history]');
    if (habitRow) {
      openHabitSheet(habitRow.dataset.habitHistory);
      return;
    }

    const dateCell = target.closest('[data-date]');
    if (dateCell) {
      openDaySheet(dateCell.dataset.date);
      return;
    }

    const menu = target.closest('[data-history-menu]');
    if (menu) {
      openWorkoutMenu(menu.dataset.historyMenu);
      return;
    }

    if (target.closest('[data-measure]')) {
      openMeasureSheet();
      return;
    }

    if (target.closest('[data-add-photo]')) {
      if (loadPhotos().length >= 40) {
        toast('You can keep 40 photos here. Delete one first.');
        return;
      }
      view.querySelector('#photo-file')?.click();
      return;
    }

    const photoButton = target.closest('[data-open-photo]');
    if (photoButton) {
      const photo = loadPhotos().find((entry) => entry.id === photoButton.dataset.openPhoto);
      if (photo) openPhotoSheet(photo);
      return;
    }

    if (target.closest('[data-log-weight]')) {
      openBodyweightSheet();
      return;
    }
    if (target.closest('[data-remove-weight]')) {
      removeBodyweight(todayKey());
      toast('Today’s weight removed.');
      return;
    }
    if (target.closest('[data-toggle-prs]')) {
      showAllPrs = !showAllPrs;
      requestRender();
      return;
    }
    if (target.closest('[data-toggle-history]')) {
      showAllHistory = !showAllHistory;
      requestRender();
    }
  };
}
