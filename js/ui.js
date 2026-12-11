// UI primitives: escaping, toasts, sheets, confirm dialogs.
import { icon } from './icons.js';
export { icon } from './icons.js';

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
 * @param {{title:string, subtitle?:string, body:string, actions?:string, onMount?:(root:HTMLElement, close:()=>void)=>void, dismissible?:boolean}} opts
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
  // focus first field, but not on touch devices (avoids keyboard jump)
  const field = sheet.querySelector('input, textarea, select');
  if (field && window.matchMedia('(hover: hover)').matches) {
    setTimeout(() => field.focus({ preventScroll: true }), 60);
  }
  // keep this listener removable with the sheet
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

/** Ask the app shell to re-render (used for view-only state like graph mode). */
export function requestRender() {
  window.dispatchEvent(new Event('reps:render'));
}

export function emptyState(text) {
  return `<div class="empty">${esc(text)}</div>`;
}

export function pct(part, total) {
  if (!total) return 0;
  return Math.round((part / total) * 100);
}

export function ring(value, { size = 62, stroke = 6, label = null } = {}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, value));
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

/** Bind a tap handler that also works from keyboard. */
export function onTap(el, handler) {
  el.addEventListener('click', handler);
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      handler(e);
    }
  });
}
