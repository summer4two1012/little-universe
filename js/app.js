// Little Universe · 应用入口：路由、导航、渲染调度

import { initStore, subscribe, isMemoryOnly, getDB } from './store.js';
import { $, esc, toast } from './ui.js';
import { cloudPull, scheduleAutoPush, getSyncConfig } from './features/cloud.js';
import * as home from './pages/home.js';
import * as library from './pages/library.js';
import * as journal from './pages/journal.js';
import * as discover from './pages/discover.js';
import * as ai from './pages/ai.js';
import * as yearbook from './pages/yearbook.js';
import * as insights from './pages/insights.js';
import * as pick from './pages/pick.js';

const NAV = [
  { key: 'home', path: '/home', label: '首页', icon: 'home' },
  { key: 'library', path: '/library', label: '收藏', icon: 'library' },
  { key: 'journal', path: '/journal', label: '随手记', icon: 'pen', capture: true },
  { key: 'discover', path: '/discover', label: '探索', icon: 'compass' },
  { key: 'ai', path: '/ai', label: 'AI 助手', icon: 'sparkle' },
  { key: 'yearbook', path: '/yearbook', label: '年度回顾', icon: 'yearbook' },
];

const ROUTES = [
  { re: /^\/home$/, page: home, key: 'home', title: '首页' },
  { re: /^\/library$/, page: library, key: 'library', title: '收藏' },
  { re: /^\/journal$/, page: journal, key: 'journal', title: '随手记' },
  { re: /^\/discover$/, page: discover, key: 'discover', title: '探索' },
  { re: /^\/theme\/([\w-]+)$/, page: discover, key: 'discover', title: '探索' },
  { re: /^\/collections\/([\w-]+)$/, page: discover, key: 'discover', title: '专题' },
  { re: /^\/ai$/, page: ai, key: 'ai', title: 'AI 助手' },
  { re: /^\/yearbook$/, page: yearbook, key: 'yearbook', title: '年度回顾' },
  { re: /^\/insights$/, page: insights, key: 'yearbook', title: '数据画像' },
  { re: /^\/pick$/, page: pick, key: 'discover', title: '今天看什么' },
];

let currentRoute = null;
let lastPath = null;
let currentPage = null;

export function parseHash() {
  const raw = location.hash.replace(/^#/, '') || '/home';
  const [pathPart, queryPart = ''] = raw.split('?');
  const path = pathPart.startsWith('/') ? pathPart : `/${pathPart}`;
  const query = {};
  queryPart.split('&').forEach((pair) => {
    if (!pair) return;
    const [k, v = ''] = pair.split('=');
    try { query[decodeURIComponent(k)] = decodeURIComponent(v); } catch { query[k] = v; }
  });
  return { path, query };
}

export function navigate(path, { replace = false } = {}) {
  const target = `#${path}`;
  if (location.hash === target) {
    renderRoute({ scroll: false });
    return;
  }
  if (replace) {
    history.replaceState(null, '', target);
    renderRoute({ scroll: true });
  } else {
    location.hash = target;
  }
}

function buildNav() {
  const main = $('#main-nav');
  const tab = $('#tabbar');
  if (main) {
    main.innerHTML = NAV.map((n) => `<a href="#${n.path}" data-nav="${n.key}">${esc(n.label)}</a>`).join('');
  }
  if (tab) {
    tab.innerHTML = NAV.map((n) => {
      if (n.capture) {
        return `<a class="tab tab-capture" href="#${n.path}" data-nav="${n.key}" aria-label="随手记">
          <span class="tab-fab">${iconSvg(n.icon)}</span><span>随手记</span></a>`;
      }
      const short = { home: '首页', library: '收藏', discover: '探索', ai: 'AI', yearbook: '年鉴' }[n.key] || n.label;
      return `<a class="tab" href="#${n.path}" data-nav="${n.key}">${iconSvg(n.icon)}<span>${short}</span></a>`;
    }).join('');
  }
}

import { icon } from './ui.js';
function iconSvg(name) { return icon(name, 22); }

function setActiveNav(key) {
  document.querySelectorAll('[data-nav]').forEach((el) => {
    const on = el.getAttribute('data-nav') === key;
    el.classList.toggle('active', on);
    if (on) el.setAttribute('aria-current', 'page'); else el.removeAttribute('aria-current');
  });
}

function resolveRoute(path) {
  for (const r of ROUTES) {
    const m = path.match(r.re);
    if (m) return { ...r, params: m.slice(1) };
  }
  return { ...ROUTES[0], params: [] };
}

function storageBanner() {
  if (!isMemoryOnly()) return '';
  return `<div class="ai-banner" style="margin-bottom:16px" role="alert">
    ${icon('info', 17)}
    <div><b>当前环境无法写入本地存储</b>数据只保存在本次打开的页面里，刷新后会丢失。请换用普通浏览器窗口（或部署后的正式链接）打开，并在「设置」中定期导出备份。</div>
  </div>`;
}

export function refreshPage({ scroll = false } = {}) {
  if (!currentRoute || !currentPage) return;
  const app = $('#app');
  const y = window.scrollY;
  const ctx = makeCtx(currentRoute);
  app.innerHTML = storageBanner() + currentPage.render(ctx);
  if (typeof currentPage.mount === 'function') currentPage.mount(app, ctx);
  if (scroll) window.scrollTo({ top: 0, behavior: 'auto' });
  else window.scrollTo({ top: y, behavior: 'auto' });
}

function makeCtx(route) {
  return {
    route,
    params: route.params,
    query: route.query,
    navigate,
    refresh: (opts) => refreshPage(opts),
    rerender: (opts) => refreshPage(opts),
  };
}

function renderRoute({ scroll = true } = {}) {
  const { path, query } = parseHash();
  const route = resolveRoute(path);
  currentRoute = { ...route, path, query };
  currentPage = route.page;
  const app = $('#app');
  const ctx = makeCtx(currentRoute);
  app.innerHTML = storageBanner() + currentPage.render(ctx);
  if (typeof currentPage.mount === 'function') currentPage.mount(app, ctx);
  setActiveNav(route.key);
  const pageTitle = typeof currentPage.title === 'function' ? currentPage.title(ctx) : route.title;
  document.title = `${pageTitle} · Little Universe`;
  if (scroll || lastPath !== path) {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }
  lastPath = path;
}

async function boot() {
  let hadLocal = false;
  try { hadLocal = !!localStorage.getItem('little-universe.db.v1'); } catch { hadLocal = false; }
  initStore();
  buildNav();

  // 云端同步开关：?nosync=1 或同步配置 disabled 时跳过（测试 / 离线用）
  let noSync = false;
  try { noSync = new URLSearchParams(location.search).has('nosync') || !!getSyncConfig().disabled; } catch { noSync = false; }

  const app = $('#app');
  // 全新访客（本机没有数据）：先从云端载入最新数据，避免先闪一下初始样例
  if (!hadLocal && !noSync) {
    if (app) app.innerHTML = '<div class="boot-loading"><span class="boot-dot"></span>正在载入最新数据…</div>';
    try {
      const r = await cloudPull({ timeout: 6000 });
      if (r && r.action === 'adopted') console.info('[LU cloud] loaded from cloud:', r.contents);
    } catch (e) {
      console.warn('[LU cloud] initial pull failed:', e && e.message);
    }
  }

  renderRoute({ scroll: true });

  window.addEventListener('hashchange', () => renderRoute({ scroll: true }));

  // 数据变更后重绘当前页面（保持滚动位置），并在开启自动同步时把改动推到云端
  subscribe(() => {
    refreshPage({ scroll: false });
    scheduleAutoPush();
  });

  // 已有本机数据：后台检查云端是否有更新（云端更新且本机没有未上传改动时自动采用）
  if (hadLocal && !noSync) {
    cloudPull({ timeout: 12000 }).then((r) => {
      if (r && r.action === 'adopted') {
        refreshPage({ scroll: false });
        toast('已同步云端最新数据', { icon: 'check' });
      } else if (r && r.action === 'skipped-dirty') {
        console.info('[LU cloud] 云端有更新，但本机有未上传的改动——可在 设置 → 云端同步 里选择上传或拉取');
      }
    }).catch((e) => console.warn('[LU cloud] pull failed:', e && e.message));
  }

  window.addEventListener('lu:cloud-synced', (e) => {
    const d = e.detail || {};
    if (d.action === 'pushed') toast('已上传到云端，其他设备打开即是最新', { icon: 'check' });
    else if (d.action === 'push-failed') toast(`云端上传失败：${d.reason || '请检查令牌'}`, { icon: 'info', duration: 5000 });
  });

  window.addEventListener('lu:storage-error', () => {
    const app = $('#app');
    if (app && !app.querySelector('[data-storage-banner]')) {
      app.insertAdjacentHTML('afterbegin', storageBanner().replace('class="ai-banner"', 'class="ai-banner" data-storage-banner'));
    }
  });

  // 全局：打开设置
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action="open-settings"]');
    if (btn) {
      import('./features/settings.js').then((m) => m.openSettings());
    }
  });

  // PWA Service Worker（仅 https / localhost 生效）
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    window.addEventListener('load', () => {
      const hadController = !!navigator.serviceWorker.controller;
      navigator.serviceWorker.register('./sw.js').catch((err) => {
        console.warn('[Little Universe] Service Worker 注册失败：', err);
      });
      // 新版 Service Worker 接管后自动刷新一次，避免老访客停留在旧版页面上
      if (hadController) {
        let reloaded = false;
        navigator.serviceWorker.addEventListener('controllerchange', () => {
          if (reloaded) return;
          try { if (sessionStorage.getItem('lu:sw-reloaded')) return; sessionStorage.setItem('lu:sw-reloaded', '1'); } catch { /* ignore */ }
          reloaded = true;
          location.reload();
        });
      } else {
        try { sessionStorage.removeItem('lu:sw-reloaded'); } catch { /* ignore */ }
      }
    });
  }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
