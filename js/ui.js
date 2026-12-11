// UI primitives: escaping, toasts, sheets, confirm dialogs, small widgets.
import { icon } from './icons.js?v=4';
export { icon } from './icons.js?v=4';

export function esc(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

const overlay = () => document.getElementById('overlay');
let sheetCleanup = null;
let lastFocus = null;

/**
 * Open a bottom sheet.
 * @param {{title:string, subtitle?:string, body:string, actions?:string,
 *   onMount?:(root:HTMLElement, close:()=>void)=>void, dismissible?:boolean}} opts
 */
export function openSheet(opts) {
  closeSheet({ silent: true });
  lastFocus = document.activeElement;
  const root = overlay();
  root.innerHTML = `
    <div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(opts.title)}">
      <div class="grabber"></div>
      <div class="sheet-head">
        <div class="grow">
          <h2 class="sheet-title">${esc(opts.title)}</h2>
          ${opts.subtitle ? `<p class="sheet-sub">${esc(opts.subtitle)}</p>` : ''}
        </div>
        ${
          opts.dismissible === false
            ? ''
            : `<button class="btn-icon" data-sheet-close aria-label="Close">${icon('x', { size: 20 })}</button>`
        }
      </div>
      <div class="sheet-body ${opts.actions ? 'pad-bottom' : ''}">
        ${opts.body || ''}
        ${opts.actions ? `<div class="sheet-actions">${opts.actions}</div>` : ''}
      </div>
    </div>`;

  root.hidden = false;
  document.body.style.overflow = 'hidden';

  const close = () => closeSheet();
  // delegate: sheet bodies get repainted by some views, so buttons must not
  // depend on listeners added when the sheet opened
  root.onclick = (e) => {
    if (e.target.closest('[data-sheet-close]')) close();
  };
  root.onpointerdown = (e) => {
    if (e.target === root) close();
  };
  const onKey = (e) => {
    if (e.key === 'Escape') close();
  };
  document.addEventListener('keydown', onKey);

  const sheet = root.querySelector('.sheet');
  if (opts.onMount) {
    sheetCleanup = opts.onMount(sheet, close) || null;
  }
  const field = sheet.querySelector('input, textarea, select');
  if (field && window.matchMedia('(hover: hover)').matches) {
    setTimeout(() => field.focus({ preventScroll: true }), 60);
  }
  const prevCleanup = sheetCleanup;
  sheetCleanup = () => {
    document.removeEventListener('keydown', onKey);
    if (typeof prevCleanup === 'function') prevCleanup();
  };
  return sheet;
}

export function closeSheet({ silent = false } = {}) {
  const root = overlay();
  if (!root || root.hidden) return;
  if (typeof sheetCleanup === 'function') {
    try {
      sheetCleanup();
    } catch (err) {
      console.warn('sheet cleanup failed', err);
    }
  }
  sheetCleanup = null;
  root.hidden = true;
  root.innerHTML = '';
  root.onpointerdown = null;
  root.onclick = null;
  document.body.style.overflow = '';
  if (!silent && lastFocus && document.contains(lastFocus)) {
    try {
      lastFocus.focus({ preventScroll: true });
    } catch {
      /* ignore */
    }
  }
  lastFocus = null;
}

/** Yes/no confirmation. Resolves true only when the user confirms. */
export function confirmDialog({
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger = false,
}) {
  return new Promise((resolve) => {
    const layer = document.createElement('div');
    layer.className = 'overlay confirm-layer';
    layer.style.zIndex = '90';
    layer.innerHTML = `
      <div class="sheet" role="alertdialog" aria-modal="true" style="max-width:420px">
        <div class="sheet-head">
          <div class="grow">
            <h2 class="sheet-title">${esc(title)}</h2>
            <p class="sheet-sub" style="margin-top:6px">${esc(message)}</p>
          </div>
        </div>
        <div class="sheet-body">
          <div class="sheet-actions">
            <button class="btn ghost" data-no>${esc(cancelLabel)}</button>
            <button class="btn ${danger ? 'danger' : 'primary'}" data-yes>${esc(confirmLabel)}</button>
          </div>
        </div>
      </div>`;
    document.body.appendChild(layer);
    const done = (value) => {
      layer.remove();
      resolve(value);
    };
    layer.querySelector('[data-yes]').addEventListener('click', () => done(true));
    layer.querySelector('[data-no]').addEventListener('click', () => done(false));
    layer.addEventListener('pointerdown', (e) => {
      if (e.target === layer) done(false);
    });
    document.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Escape') done(false);
      },
      { once: true }
    );
    layer.querySelector('[data-yes]').focus({ preventScroll: true });
  });
}

let toastTimer = null;
export function toast(message) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
}

/** Ask the app shell to re-render (used for view-only state like a graph range). */
export function requestRender() {
  window.dispatchEvent(new Event('reps:render'));
}

export function pct(part, total) {
  if (!total) return 0;
  return Math.round((part / total) * 100);
}

export function haptic(ms = 8) {
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* haptics are optional */
  }
}

/** Read an image file, downscale it and return a small JPEG data URL. */
export function imageFileToDataUrl(file, { max = 900, quality = 0.7 } = {}) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      try {
        const scale = Math.min(1, max / Math.max(image.width, image.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        resolve(canvas.toDataURL('image/jpeg', quality));
      } catch (err) {
        URL.revokeObjectURL(url);
        reject(err);
      }
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('That image could not be read.'));
    };
    image.src = url;
  });
}

export function ring(value, { size = 62, stroke = 6, label = null } = {}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, Number(value) || 0));
  const offset = c - (clamped / 100) * c;
  return `
    <div class="ring" style="width:${size}px;height:${size}px">
      <svg width="${size}" height="${size}" aria-hidden="true">
        <circle class="ring-track" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke-width="${stroke}"/>
        <circle class="ring-fill" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke-width="${stroke}"
          stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}"/>
      </svg>
      <span class="ring-label">${esc(label ?? `${Math.round(clamped)}%`)}</span>
    </div>`;
}

/** Number with a thin space for thousands, no trailing ".0". */
export function fmtNumber(value, digits = 0) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '0';
  return n.toLocaleString('en-GB', {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  });
}

/** A small row of week-day toggles. Returns markup; bind with data-day. */
export function weekdayPicker(selected = [0, 1, 2, 3, 4, 5, 6]) {
  const labels = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
  const order = [1, 2, 3, 4, 5, 6, 0];
  return `<div class="day-picker">${order
    .map(
      (day, index) =>
        `<button type="button" class="day-toggle ${selected.includes(day) ? 'on' : ''}"
          data-day="${day}" aria-pressed="${selected.includes(day)}">${labels[index]}</button>`
    )
    .join('')}</div>`;
}
