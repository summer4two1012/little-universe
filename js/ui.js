// Little Universe · 通用 UI 工具：转义、图标、弹层、提示、轻量工具函数

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

export function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function uid(prefix = 'id') {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

export function nowISO() {
  return new Date().toISOString();
}

export function todayISO() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** 把 YYYY-MM-DD / ISO / 常见中文日期规范成 YYYY-MM-DD；无法解析返回 '' */
export function normalizeDate(value) {
  if (!value) return '';
  const s = String(value).trim();
  if (!s) return '';
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/^(\d{4})[-/.](\d{1,2})$/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-01`;
  m = s.match(/^(\d{4})年(\d{1,2})月(\d{1,2})日?/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/^(\d{4})年?$/);
  if (m) return `${m[1]}-01-01`;
  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) {
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }
  return '';
}

export function fmtDate(iso, style = 'dot') {
  if (!iso) return '';
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return String(iso);
  if (style === 'cn') return `${m[1]} 年 ${Number(m[2])} 月 ${Number(m[3])} 日`;
  if (style === 'cn-short') return `${Number(m[2])} 月 ${Number(m[3])} 日`;
  return `${m[1]}.${m[2]}.${m[3]}`;
}

export function yearOf(iso) {
  const m = String(iso || '').match(/^(\d{4})/);
  return m ? Number(m[1]) : null;
}

export function debounce(fn, wait = 180) {
  let t;
  return function debounced(...args) {
    clearTimeout(t);
    t = setTimeout(() => fn.apply(this, args), wait);
  };
}

export function hashString(str) {
  let h = 0;
  for (let i = 0; i < String(str).length; i += 1) {
    h = ((h << 5) - h + String(str).charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

export function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

/* ------------------------------------------------------------------ */
/* Icons                                                              */
/* ------------------------------------------------------------------ */

const ICON_PATHS = {
  home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5.5 9.5V20h5v-5.5h3V20h5V9.5"/>',
  library: '<rect x="3" y="4" width="4.6" height="16" rx="1"/><rect x="9.4" y="4" width="4.6" height="16" rx="1"/><path d="m16 5.6 4.3-1.1 2 15.2-4.2 1.1z" transform="rotate(8 19 12)"/>',
  pen: '<path d="M4 20l4.2-1 10.6-10.6a2.1 2.1 0 0 0-3-3L5.2 16z"/><path d="m14 7 3 3"/><path d="M4 20h7"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2.2 5-5 2.2 2.2-5z"/>',
  sparkle: '<path d="M12 3l1.7 5.1L19 10l-5.3 1.9L12 17l-1.7-5.1L5 10l5.3-1.9z"/><path d="M18.5 15.5l.6 1.9 1.9.6-1.9.6-.6 1.9-.6-1.9-1.9-.6 1.9-.6z"/>',
  yearbook: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M8 3v4M16 3v4M4 10h16"/><path d="M8 14h2M12 14h2M16 14h.01M8 17h2M12 17h2"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.6-3.6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  arrowUpRight: '<path d="M7 17 17 7M8 7h9v9"/>',
  trash: '<path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13"/><path d="M10 11v5M14 11v5"/>',
  edit: '<path d="M4 20l4.2-1 10.6-10.6a2.1 2.1 0 0 0-3-3L5.2 16z"/><path d="m14 7 3 3"/>',
  filter: '<path d="M4 6h16M7 12h10M10 18h4"/>',
  grid: '<rect x="4" y="4" width="6.5" height="9" rx="1"/><rect x="13.5" y="4" width="6.5" height="9" rx="1"/><rect x="4" y="16" width="6.5" height="4.5" rx="1"/><rect x="13.5" y="16" width="6.5" height="4.5" rx="1"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>',
  film: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/>',
  book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15.5H6.5A2.5 2.5 0 0 0 4 21z"/><path d="M4 18.5A2.5 2.5 0 0 1 6.5 16H20"/>',
  game: '<rect x="2.5" y="7" width="19" height="10" rx="4"/><path d="M7 10.2v3.6M5.2 12h3.6M15.5 11h.01M17.5 13h.01"/>',
  cloud: '<path d="M7 18.5h10.2a3.8 3.8 0 0 0 .7-7.55A5.8 5.8 0 0 0 6.4 9.4 4.6 4.6 0 0 0 7 18.5z"/><path d="M12 15.5V11M9.8 13l2.2-2.2 2.2 2.2"/>',
  quote: '<path d="M9 7H5.5A2.5 2.5 0 0 0 3 9.5V12a2 2 0 0 0 2 2h2v1.5A2.5 2.5 0 0 1 4.5 18H4"/><path d="M20 7h-3.5A2.5 2.5 0 0 0 14 9.5V12a2 2 0 0 0 2 2h2v1.5a2.5 2.5 0 0 1-2.5 2.5H15"/>',
  link: '<path d="M10 14a4.2 4.2 0 0 0 6 0l2.5-2.5a4.2 4.2 0 0 0-6-6L11 7"/><path d="M14 10a4.2 4.2 0 0 0-6 0l-2.5 2.5a4.2 4.2 0 0 0 6 6L13 17"/>',
  send: '<path d="M4 12 20 4l-4 16-4.5-6.5z"/><path d="m11.5 13.5 8.5-9.5"/>',
  download: '<path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/>',
  upload: '<path d="M12 16V5M7 9.5l5-5 5 5M5 20h14"/>',
  share: '<circle cx="6" cy="12" r="2.6"/><circle cx="17.5" cy="5.5" r="2.6"/><circle cx="17.5" cy="18.5" r="2.6"/><path d="m8.4 10.8 6.8-4M8.4 13.2l6.8 4"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.8h.01"/>',
  shuffle: '<path d="M3 7h3.5c4.5 0 6.5 10 11 10H21M17.5 13.5 21 17l-3.5 3.5M3 17h3.5c1.6 0 2.9-1.2 4-2.7M14.5 8.2c.8-.7 1.8-1.2 3-1.2H21M17.5 3.5 21 7l-3.5 3.5"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14.5-4M4 4v4h4M4 13a8 8 0 0 0 14.5 4M20 20v-4h-4"/>',
  lock: '<rect x="5" y="10" width="14" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  bookmark: '<path d="M6 3.5h12v17l-6-4-6 4z"/>',
  printer: '<path d="M7 8V3.5h10V8M7 17H4.5V9h15v8H17"/><rect x="8" y="14" width="8" height="6.5"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
  bulb: '<path d="M9 18h6M10 21h4"/><path d="M8.5 15.5a6 6 0 1 1 7 0c-.6.5-1 1.1-1 2h-5c0-.9-.4-1.5-1-2z"/>',
  bookmarkCheck: '<path d="M6 3.5h12v17l-6-4-6 4z"/><path d="m9.2 9.3 2 2 3.6-3.8"/>',
};

export function icon(name, size = 20, extraClass = '') {
  const body = ICON_PATHS[name] || ICON_PATHS.info;
  return `<svg class="${extraClass}" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

/* ------------------------------------------------------------------ */
/* Toast                                                              */
/* ------------------------------------------------------------------ */

export function toast(message, opts = {}) {
  const root = $('#toast-root');
  if (!root) return;
  const el = document.createElement('div');
  el.className = 'toast';
  el.setAttribute('role', 'status');
  el.innerHTML = `
    <span class="toast-icon">${icon(opts.icon || 'check', 16)}</span>
    <span class="toast-msg">${esc(message)}</span>
    ${opts.actionLabel ? `<button type="button" class="toast-act">${esc(opts.actionLabel)}</button>` : ''}
  `;
  if (opts.actionLabel && typeof opts.onAction === 'function') {
    el.querySelector('.toast-act').addEventListener('click', () => {
      dismiss();
      opts.onAction();
    });
  }
  const dismiss = () => {
    if (!el.isConnected) return;
    el.classList.add('out');
    setTimeout(() => el.remove(), 220);
  };
  root.appendChild(el);
  setTimeout(dismiss, opts.duration || 3200);
}

/* ------------------------------------------------------------------ */
/* Modal stack                                                        */
/* ------------------------------------------------------------------ */

const modalStack = [];

export function openModal({ title = '', sub = '', body = '', foot = '', size = '', onClose = null, dismissible = true, staticOverlay = false, onMount = null }) {
  const root = $('#modal-root');
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `
    <div class="modal ${size}" role="dialog" aria-modal="true" aria-label="${esc(title || '对话框')}">
      <div class="modal-head">
        <div>
          <h2>${esc(title)}</h2>
          ${sub ? `<p class="mh-sub">${esc(sub)}</p>` : ''}
        </div>
        <button type="button" class="modal-close" aria-label="关闭">${icon('close', 18)}</button>
      </div>
      <div class="modal-body"></div>
      ${foot !== undefined && foot !== null && foot !== false ? `<div class="modal-foot"></div>` : ''}
    </div>
  `;
  const modalEl = overlay.querySelector('.modal');
  const bodyEl = overlay.querySelector('.modal-body');
  if (body instanceof Node) bodyEl.appendChild(body); else bodyEl.innerHTML = body;
  const footEl = overlay.querySelector('.modal-foot');
  if (foot) {
    if (foot instanceof Node) footEl.appendChild(foot); else footEl.innerHTML = foot;
  }

  let closed = false;
  const entry = {
    overlay,
    close(result) {
      if (closed) return;
      closed = true;
      const idx = modalStack.indexOf(entry);
      if (idx >= 0) modalStack.splice(idx, 1);
      overlay.remove();
      if (!modalStack.length) document.body.classList.remove('modal-open');
      if (typeof onClose === 'function') onClose(result);
    },
  };

  overlay.querySelector('.modal-close').addEventListener('click', () => entry.close());
  overlay.addEventListener('mousedown', (e) => {
    if (e.target === overlay && dismissible && !staticOverlay) entry.close();
  });
  root.appendChild(overlay);
  document.body.classList.add('modal-open');
  modalStack.push(entry);

  setTimeout(() => {
    const focusTarget = modalEl.querySelector('[autofocus]') || modalEl.querySelector('input:not([type=hidden]), textarea, select, button');
    if (focusTarget) {
      try { focusTarget.focus({ preventScroll: true }); } catch { /* noop */ }
    }
  }, 60);

  if (typeof onMount === 'function') onMount({ modal: modalEl, body: bodyEl, foot: footEl, close: entry.close });

  return { modal: modalEl, body: bodyEl, foot: footEl, close: entry.close };
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && modalStack.length) {
    modalStack[modalStack.length - 1].close();
  }
});

export function confirmDialog({ title = '确认操作', message = '', confirmText = '确认', cancelText = '取消', danger = false, extraHTML = '' }) {
  return new Promise((resolve) => {
    let decided = false;
    const { modal, close } = openModal({
      title,
      body: `<p style="font-size:14px;line-height:1.75;color:var(--ink-2)">${message}</p>${extraHTML}`,
      foot: `<button type="button" class="btn btn-line" data-act="cancel">${esc(cancelText)}</button>
             <button type="button" class="btn ${danger ? 'btn-danger-solid' : 'btn-primary'}" data-act="ok">${esc(confirmText)}</button>`,
      onClose: () => { if (!decided) resolve(false); },
    });
    modal.querySelector('[data-act="cancel"]').addEventListener('click', () => {
      decided = true; resolve(false); close();
    });
    modal.querySelector('[data-act="ok"]').addEventListener('click', () => {
      decided = true; resolve(true); close();
    });
  });
}

/** 更简单的按钮驱动弹层关闭：找到节点所属 overlay 并调用栈顶 close */
export function closeTopModal() {
  if (modalStack.length) modalStack[modalStack.length - 1].close();
}
