// Lightweight interactive SVG charts. Tap a point or a bar to read its value.
import { esc, fmtNumber } from './ui.js?v=2';

const pad = { top: 14, right: 8, bottom: 22, left: 34 };

function niceBounds(values) {
  const clean = values.filter((v) => Number.isFinite(v));
  if (!clean.length) return { min: 0, max: 1 };
  let min = Math.min(...clean);
  let max = Math.max(...clean);
  if (min === max) {
    min = min === 0 ? 0 : min - Math.max(1, min * 0.1);
    max = max + Math.max(1, max * 0.1);
  }
  if (min > 0 && min / max > 0.55) min = min - (max - min) * 0.5;
  if (min > 0) min = 0;
  return { min, max };
}

function axes({ width, height, min, max, unit }) {
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const ticks = [0, 0.5, 1].map((t) => {
    const value = min + (max - min) * t;
    const y = pad.top + innerH - innerH * t;
    return { y, value };
  });
  const grid = ticks
    .map(
      (tick) =>
        `<line class="chart-grid" x1="${pad.left}" x2="${pad.left + innerW}" y1="${tick.y.toFixed(1)}" y2="${tick.y.toFixed(1)}"/>`
    )
    .join('');
  const labels = ticks
    .map(
      (tick) =>
        `<text class="chart-axis" x="${pad.left - 6}" y="${(tick.y + 3.5).toFixed(1)}" text-anchor="end">${esc(
          `${fmtNumber(tick.value, tick.value % 1 === 0 ? 0 : 1)}${unit}`
        )}</text>`
    )
    .join('');
  return { innerW, innerH, grid, labels };
}

/**
 * Line chart. points: [{label, value, title?}]
 */
export function lineChart({ points = [], unit = '', height = 168, width = 340, area = true }) {
  if (!points.length) return `<div class="chart-empty">No data yet.</div>`;
  const values = points.map((p) => Number(p.value));
  const { min, max } = niceBounds(values);
  const { innerW, innerH, grid, labels } = axes({ width, height, min, max, unit });
  const stepX = points.length > 1 ? innerW / (points.length - 1) : 0;
  const yOf = (value) => pad.top + innerH - ((Number(value) - min) / (max - min || 1)) * innerH;
  const xOf = (index) => pad.left + (points.length > 1 ? index * stepX : innerW / 2);

  const coords = points.map((p, i) => ({ x: xOf(i), y: yOf(p.value), ...p }));
  const line = coords.map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  const areaPath = `${line} L${coords[coords.length - 1].x.toFixed(1)},${(pad.top + innerH).toFixed(1)} L${coords[
    0
  ].x.toFixed(1)},${(pad.top + innerH).toFixed(1)} Z`;

  const dots = coords
    .map((c) => {
      const title = c.title || `${c.label}: ${fmtNumber(c.value, 1)}${unit}`;
      return `<g class="chart-point" data-chart-point data-label="${esc(title)}">
        <circle class="chart-hit" cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="11"/>
        <circle class="chart-dot" cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="3.2"/>
      </g>`;
    })
    .join('');

  const first = points[0];
  const last = points[points.length - 1];
  const middle = points[Math.floor(points.length / 2)];
  const xLabels = points.length > 2
    ? [
        { x: pad.left, text: first.label, anchor: 'start' },
        { x: pad.left + innerW / 2, text: middle.label, anchor: 'middle' },
        { x: pad.left + innerW, text: last.label, anchor: 'end' },
      ]
    : [
        { x: pad.left, text: first.label, anchor: 'start' },
        { x: pad.left + innerW, text: last.label, anchor: 'end' },
      ];

  return `<div class="chart" data-chart>
    <svg viewBox="0 0 ${width} ${height}" width="100%" height="${height}" role="img">
      ${grid}
      ${labels}
      ${xLabels
        .map(
          (l) =>
            `<text class="chart-axis" x="${l.x.toFixed(1)}" y="${height - 6}" text-anchor="${l.anchor}">${esc(l.text)}</text>`
        )
        .join('')}
      ${area ? `<path class="chart-area" d="${areaPath}"/>` : ''}
      <path class="chart-line" d="${line}"/>
      ${dots}
    </svg>
    <p class="chart-readout" data-chart-readout>${esc(
      last.title || `${last.label}: ${fmtNumber(last.value, 1)}${unit}`
    )}</p>
  </div>`;
}

/**
 * Bar chart. bars: [{label, value, title?, muted?}]
 */
export function barChart({ bars = [], unit = '', height = 168, width = 340 }) {
  if (!bars.length) return `<div class="chart-empty">No data yet.</div>`;
  const values = bars.map((b) => Number(b.value) || 0);
  const max = Math.max(1, ...values);
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const slot = innerW / bars.length;
  const barW = Math.min(26, Math.max(6, slot * 0.56));

  const grid = [0, 0.5, 1]
    .map((t) => {
      const y = pad.top + innerH - innerH * t;
      return `<line class="chart-grid" x1="${pad.left}" x2="${pad.left + innerW}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}"/>
        <text class="chart-axis" x="${pad.left - 6}" y="${(y + 3.5).toFixed(1)}" text-anchor="end">${esc(
          fmtNumber(max * t, 0) + unit
        )}</text>`;
    })
    .join('');

  const barsHTML = bars
    .map((bar, i) => {
      const value = Number(bar.value) || 0;
      const h = value === 0 ? 0 : Math.max(3, (value / max) * innerH);
      const x = pad.left + slot * i + (slot - barW) / 2;
      const y = pad.top + innerH - h;
      const title = bar.title || `${bar.label}: ${fmtNumber(value, value % 1 === 0 ? 0 : 1)}${unit}`;
      return `<g class="chart-point" data-chart-point data-label="${esc(title)}">
        <rect class="chart-bar-hit" x="${(pad.left + slot * i).toFixed(1)}" y="${pad.top}" width="${slot.toFixed(
          1
        )}" height="${innerH}"/>
        <rect class="chart-bar ${bar.muted ? 'muted' : ''}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(
          1
        )}" height="${h.toFixed(1)}" rx="${Math.min(5, barW / 2).toFixed(1)}"/>
        <text class="chart-x" x="${(pad.left + slot * i + slot / 2).toFixed(1)}" y="${height - 6}" text-anchor="middle">${esc(
          bar.label
        )}</text>
      </g>`;
    })
    .join('');

  return `<div class="chart" data-chart>
    <svg viewBox="0 0 ${width} ${height}" width="100%" height="${height}" role="img">
      ${grid}
      ${barsHTML}
    </svg>
    <p class="chart-readout" data-chart-readout>${esc(
      bars[bars.length - 1].title ||
        `${bars[bars.length - 1].label}: ${fmtNumber(bars[bars.length - 1].value, 0)}${unit}`
    )}</p>
  </div>`;
}

/** Delegated tap handling for every chart inside a view. */
export function bindCharts(root) {
  root.addEventListener('click', (event) => {
    const point = event.target.closest('[data-chart-point]');
    if (!point) return;
    const chart = point.closest('[data-chart]');
    const readout = chart?.querySelector('[data-chart-readout]');
    if (!readout) return;
    readout.textContent = point.dataset.label || '';
  });
}

/** Horizontal distribution bars, e.g. muscle groups. */
export function distribution(rows = []) {
  if (!rows.length) return `<div class="chart-empty">No data yet.</div>`;
  const max = Math.max(1, ...rows.map((row) => row.value));
  return `<div class="dist">${rows
    .map(
      (row) => `<div class="dist-row">
        <div class="dist-head"><span>${esc(row.label)}</span><span class="muted tabular">${esc(
          row.valueLabel ?? fmtNumber(row.value)
        )}</span></div>
        <div class="dist-track"><span style="width:${Math.max(4, (row.value / max) * 100).toFixed(1)}%"></span></div>
      </div>`
    )
    .join('')}</div>`;
}
