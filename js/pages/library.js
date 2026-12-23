// Little Universe · 收藏（电影 / 书籍）：海报墙、列表、搜索、筛选、统计

import { getDB, getRecordsForContent, getRecordForContent } from '../store.js';
import { esc, icon, debounce, fmtDate } from '../ui.js';
import { statusMetaFor, statusLabel } from '../data/presets.js';
import { posterCardHTML, starsHTML, kindLabel, fmtPlaytime } from '../views.js';
import { openContentDetail, openContentForm } from '../features/content.js';

const KIND_LABEL = { film: '电影', book: '书籍', game: '游戏' };
const KIND_UNIT = { film: '部', book: '本', game: '款' };
const CREATOR_LABEL = { film: '导演', book: '作者', game: '开发商' };

const state = {
  tab: 'film',
  view: 'wall',
  q: '',
  status: 'all',
  year: 'all',
  genre: 'all',
  country: 'all',
  creator: 'all',
  minRating: 'all',
  sort: 'added',
  filtersOpen: false,
  limit: 48,
};

const PAGE_SIZE = 48;
function resetLimit() { state.limit = PAGE_SIZE; }

let pageCtx = null;
let searchBound = false;

function tabContents() {
  return getDB().contents.filter((c) => c.content_type === state.tab);
}

function creatorTokens(c) {
  return String(c.creator || '').split(/\s*[\/、,，]\s*/).map((s) => s.replace(/^\[[^\]]+\]\s*/, '').replace(/\s*等$/, '').trim()).filter(Boolean);
}

function norm(s) {
  return String(s || '').toLowerCase();
}

function matchesQuery(c, rec, q) {
  if (!q) return true;
  const hay = [
    c.title, c.original_title, c.creator, c.country_or_region, c.publisher,
    (c.genres || []).join(' '), c.description, rec.review, rec.private_note,
  ].map(norm).join(' ');
  const tokens = q.toLowerCase().split(/\s+/).filter(Boolean);
  return tokens.every((t) => hay.includes(t));
}

function filtered() {
  const db = getDB();
  const list = [];
  tabContents().forEach((c) => {
    const rec = getRecordForContent(c.id) || {};
    if (!matchesQuery(c, rec, state.q.trim())) return;
    if (state.status !== 'all' && rec.status !== state.status) return;
    if (state.year !== 'all' && String(c.year || '') !== state.year) return;
    if (state.genre !== 'all' && !(c.genres || []).includes(state.genre)) return;
    if (state.country !== 'all' && (c.country_or_region || '') !== state.country) return;
    if (state.creator !== 'all' && !creatorTokens(c).includes(state.creator)) return;
    if (state.minRating !== 'all') {
      const min = Number(state.minRating);
      if (!rec.personal_rating || rec.personal_rating < min) return;
    }
    list.push({ c, rec });
  });

  const cmp = {
    added: (a, b) => String(b.c.created_at).localeCompare(String(a.c.created_at)),
    rating: (a, b) => (b.rec.personal_rating || 0) - (a.rec.personal_rating || 0) || String(b.c.created_at).localeCompare(String(a.c.created_at)),
    year: (a, b) => (b.c.year || 0) - (a.c.year || 0) || a.c.title.localeCompare(b.c.title, 'zh'),
    title: (a, b) => a.c.title.localeCompare(b.c.title, 'zh'),
    finished: (a, b) => String(b.rec.finished_at || b.rec.marked_at || '').localeCompare(String(a.rec.finished_at || a.rec.marked_at || '')),
    playtime: (a, b) => (b.rec.playtime_minutes || 0) - (a.rec.playtime_minutes || 0) || a.c.title.localeCompare(b.c.title, 'zh'),
  }[state.sort] || ((a, b) => 0);

  return list.sort(cmp);
}

function uniqueSorted(values) {
  return Array.from(new Set(values.filter(Boolean))).sort((a, b) => String(b).localeCompare(String(a), 'zh', { numeric: true }));
}

function activeFilterCount() {
  return ['status', 'year', 'genre', 'country', 'creator', 'minRating'].filter((k) => state[k] !== 'all').length + (state.q.trim() ? 1 : 0);
}

function statsHTML() {
  const items = tabContents().map((c) => ({ c, rec: getRecordForContent(c.id) || {} }));
  const kind = state.tab;
  const statusList = statusMetaFor(kind);
  const counts = {};
  statusList.forEach((s) => { counts[s.key] = 0; });
  let rated = 0; let sum = 0; let platformSum = 0; let platformN = 0; let playMinutes = 0;
  const dist = [0, 0, 0, 0, 0]; // 1..5
  items.forEach(({ rec }) => {
    if (rec.status && counts[rec.status] != null) counts[rec.status] += 1;
    if (rec.personal_rating) {
      rated += 1; sum += rec.personal_rating;
      const bucket = Math.min(5, Math.max(1, Math.round(rec.personal_rating)));
      dist[bucket - 1] += 1;
    }
    if (rec.platform_rating) { platformSum += rec.platform_rating; platformN += 1; }
    if (rec.playtime_minutes) playMinutes += rec.playtime_minutes;
  });
  const avg = rated ? (sum / rated).toFixed(1) : '—';
  const maxDist = Math.max(1, ...dist);
  const primary = statusList.slice(0, 2).map((s) => `<span class="lib-stat-pill">${esc(s.label)} <b>${counts[s.key]}</b></span>`).join('');
  const extra = statusList.slice(2).filter((s) => counts[s.key] > 0).map((s) => `<span class="lib-stat-pill">${esc(s.label)} <b>${counts[s.key]}</b></span>`).join('');
  const hoursText = playMinutes >= 60 ? String(Math.round(playMinutes / 60)) : '';
  return `
    <span class="lib-stat-pill ${kind === 'book' ? 'red' : 'red'}">共 <b>${items.length}</b> ${KIND_UNIT[kind] || '部'}</span>
    ${primary}${extra}
    ${kind === 'game' && playMinutes ? `<span class="lib-stat-pill">总游玩时长 <b>${hoursText || (Math.round(playMinutes / 6) / 10)}</b> 小时</span>` : ''}
    ${kind !== 'game' ? `<span class="lib-stat-pill">我的均分 <b>${avg}</b></span>` : ''}
    ${platformN ? `<span class="lib-stat-pill">豆瓣均分 <b>${(platformSum / platformN).toFixed(1)}</b></span>` : ''}
    <span class="lib-stat-pill" title="我的评分分布（1–5 星）">评分分布
      <span class="rating-bars" aria-hidden="true">${dist.map((n) => `<i style="height:${Math.max(2, Math.round((n / maxDist) * 20))}px" title="${n} 条"></i>`).join('')}</span>
    </span>
  `;
}

function filterOptionsHTML() {
  const items = tabContents();
  const kind = state.tab;
  const statusList = statusMetaFor(kind);
  const years = uniqueSorted(items.map((c) => c.year));
  const genres = uniqueSorted(items.flatMap((c) => c.genres || []));
  const countries = uniqueSorted(items.map((c) => c.country_or_region));
  const creators = uniqueSorted(items.flatMap((c) => creatorTokens(c)));
  const creatorLabel = CREATOR_LABEL[kind] || '导演';
  const opt = (val, label, current) => `<option value="${esc(val)}"${String(current) === String(val) ? ' selected' : ''}>${esc(label)}</option>`;
  return `
    <select class="select" data-filter="status" aria-label="按状态筛选">
      ${opt('all', '全部状态', state.status)}
      ${statusList.map((s) => opt(s.key, s.label, state.status)).join('')}
    </select>
    <select class="select" data-filter="year" aria-label="按年份筛选">
      ${opt('all', '全部年份', state.year)}
      ${years.map((y) => opt(y, `${y} 年`, state.year)).join('')}
    </select>
    <select class="select" data-filter="genre" aria-label="按类型筛选">
      ${opt('all', '全部类型', state.genre)}
      ${genres.map((g) => opt(g, g, state.genre)).join('')}
    </select>
    ${kind === 'film' ? `<select class="select" data-filter="country" aria-label="按国家地区筛选">
      ${opt('all', '全部国家 / 地区', state.country)}
      ${countries.map((g) => opt(g, g, state.country)).join('')}
    </select>` : ''}
    <select class="select" data-filter="creator" aria-label="按${creatorLabel}筛选">
      ${opt('all', `全部${creatorLabel}`, state.creator)}
      ${creators.map((g) => opt(g, g, state.creator)).join('')}
    </select>
    <select class="select" data-filter="minRating" aria-label="按最低评分筛选">
      ${opt('all', '我的评分不限', state.minRating)}
      ${opt('5', '我的 5 星', state.minRating)}
      ${opt('4', '我的 4 星及以上', state.minRating)}
      ${opt('3', '我的 3 星及以上', state.minRating)}
    </select>
    <select class="select" data-filter="sort" aria-label="排序方式">
      ${opt('added', '排序：最近添加', state.sort)}
      ${opt('rating', '排序：我的评分最高', state.sort)}
      ${kind === 'game' ? opt('playtime', '排序：游玩时长最长', state.sort) : ''}
      ${opt('finished', `排序：最近${kind === 'book' ? '读完' : kind === 'game' ? '玩完 / 标记' : '看完'}`, state.sort)}
      ${opt('year', '排序：作品年份最新', state.sort)}
      ${opt('title', '排序：标题', state.sort)}
    </select>
    <button type="button" class="text-btn muted filter-reset" data-action="lib-reset">清除全部筛选</button>
  `;
}

function resultsHTML() {
  const list = filtered();
  if (!list.length) {
    const hasAny = tabContents().length > 0;
    if (hasAny) {
      return `<div class="empty">
        <span class="empty-mark">空</span>
        <h3>没有符合条件的条目</h3>
        <p>换个关键词，或者清除筛选再看看。</p>
        <div class="empty-actions"><button type="button" class="btn btn-line btn-sm" data-action="lib-reset">清除筛选</button></div>
      </div>`;
    }
    if (state.tab === 'book') {
      return `<div class="empty">
        <span class="empty-mark">书</span>
        <h3>书架还空着</h3>
        <p>可以手动添加一本正在读的书，也可以导入豆瓣读书的导出文件（CSV / JSON）。</p>
        <div class="empty-actions">
          <button type="button" class="btn btn-primary btn-sm" data-action="lib-add">＋ 添加书籍</button>
          <button type="button" class="btn btn-line btn-sm" data-action="lib-import">导入豆瓣读书记录</button>
        </div>
      </div>`;
    }
    if (state.tab === 'game') {
      return `<div class="empty">
        <span class="empty-mark">游</span>
        <h3>游戏收藏还空着</h3>
        <p>在「随手记」里记一条游戏短评，或者手动添加一款玩过的游戏。</p>
        <div class="empty-actions">
          <button type="button" class="btn btn-primary btn-sm" data-action="lib-add">＋ 添加游戏</button>
          <a class="btn btn-line btn-sm" href="#/journal">去随手记写短评</a>
        </div>
      </div>`;
    }
    return `<div class="empty">
      <span class="empty-mark">影</span>
      <h3>还没有电影</h3>
      <p>添加一部看过的电影，或者导入豆瓣电影的导出文件（CSV / JSON）。</p>
      <div class="empty-actions">
        <button type="button" class="btn btn-primary btn-sm" data-action="lib-add">＋ 添加电影</button>
        <button type="button" class="btn btn-line btn-sm" data-action="lib-import">导入豆瓣电影记录</button>
      </div>
    </div>`;
  }

  const shown = list.slice(0, state.limit);
  const moreHTML = list.length > shown.length
    ? `<div class="load-more-wrap"><button type="button" class="btn btn-line" data-action="lib-more">显示更多（还有 ${list.length - shown.length} ${KIND_UNIT[state.tab] || '部'}）</button></div>`
    : '';

  if (state.view === 'list') {
    return `<ol class="catalog-list">${shown.map(({ c, rec }, i) => `
      <li><button type="button" class="catalog-row" data-action="open-content" data-id="${esc(c.id)}">
        <span class="row-no">${String(i + 1).padStart(2, '0')}</span>
        <span class="row-main">
          <h3>${esc(c.title)}${c.original_title ? `<span class="orig">${esc(c.original_title)}</span>` : ''}${rec.source === 'sample' ? '<span class="badge red">样例</span>' : ''}</h3>
          <span class="row-sub">${esc([c.year, c.creator, c.country_or_region || c.publisher, (c.genres || []).slice(0, 3).join(' / ')].filter(Boolean).join(' · '))}</span>
        </span>
        <span class="row-side">
          ${rec.personal_rating ? starsHTML(rec.personal_rating) : '<span class="muted" style="font-size:11px">未评分</span>'}
          ${c.content_type === 'game' && rec.playtime_minutes ? `<span class="douban">已玩 ${esc(fmtPlaytime(rec.playtime_minutes))}</span>` : ''}
          ${rec.platform_rating && c.content_type !== 'game' ? `<span class="douban">豆瓣 ${esc(rec.platform_rating)}</span>` : ''}
          <span class="badge${['watched', 'read', 'played'].includes(rec.status) ? ' ink' : ''}">${esc(statusLabel(c.content_type, rec.status))}</span>
        </span>
      </button></li>`).join('')}</ol>${moreHTML}`;
  }

  return `<div class="poster-wall">${shown.map(({ c, rec }) => posterCardHTML(c, rec, { showSample: true })).join('')}</div>${moreHTML}`;
}

function updateResults() {
  const box = document.querySelector('#lib-results');
  if (box) box.innerHTML = resultsHTML();
  const line = document.querySelector('#lib-result-line');
  if (line) line.innerHTML = resultLineHTML();
  const stats = document.querySelector('#lib-stats');
  if (stats) stats.innerHTML = statsHTML();
  const toggle = document.querySelector('#lib-filter-toggle');
  if (toggle) {
    const n = ['status', 'year', 'genre', 'country', 'creator', 'minRating'].filter((k) => state[k] !== 'all').length;
    toggle.classList.toggle('has-filter', n > 0);
    toggle.innerHTML = `${icon('filter', 15)} 筛选${n ? ` · ${n}` : ''}`;
  }
  const reset = document.querySelector('.filter-reset');
  if (reset) reset.style.display = activeFilterCount() ? '' : 'none';
}

function resultLineHTML() {
  const n = filtered().length;
  const total = tabContents().length;
  return `<span>${state.q.trim() ? `搜索「${esc(state.q.trim())}」 · ` : ''}显示 ${n} / ${total} ${KIND_UNIT[state.tab] || '部'}</span>
    ${activeFilterCount() ? '<button type="button" class="text-btn muted" data-action="lib-reset">清除筛选</button>' : ''}`;
}

export function title() {
  return state.tab === 'game' ? '游戏收藏' : state.tab === 'book' ? '书籍收藏' : '电影收藏';
}

export function render(ctx) {
  pageCtx = ctx;
  const qTab = ['book', 'film', 'game'].includes(ctx.query.tab) ? ctx.query.tab : null;
  // 通过链接 / 首页票根切换电影 ↔ 书籍时，重置筛选，避免把电影的筛选条件带到书架上
  if (qTab && qTab !== state.tab) {
    state.tab = qTab;
    state.status = 'all'; state.year = 'all'; state.genre = 'all'; state.country = 'all';
    state.creator = 'all'; state.minRating = 'all'; state.q = '';
    resetLimit();
  }
  // 从数据画像点导演 / 作者名字进来：清掉其它筛选，只按该影人 / 类型筛选
  if (ctx.query.creator || ctx.query.genre) {
    state.status = 'all'; state.year = 'all'; state.genre = 'all'; state.country = 'all';
    state.creator = 'all'; state.minRating = 'all'; state.q = ''; state.sort = 'added';
    resetLimit();
    if (ctx.query.creator) {
      const exists = tabContents().some((c) => creatorTokens(c).includes(ctx.query.creator));
      if (exists) state.creator = ctx.query.creator;
    }
    if (ctx.query.genre) {
      const exists = tabContents().some((c) => (c.genres || []).includes(ctx.query.genre));
      if (exists) state.genre = ctx.query.genre;
    }
  }
  if (ctx.query.view === 'list' || ctx.query.view === 'wall') state.view = ctx.query.view;
  searchBound = false;

  const films = getDB().contents.filter((c) => c.content_type === 'film').length;
  const books = getDB().contents.filter((c) => c.content_type === 'book').length;
  const games = getDB().contents.filter((c) => c.content_type === 'game').length;
  const kind = state.tab;
  const kinds = KIND_LABEL[kind] || '电影';
  const creatorLabel = CREATOR_LABEL[kind] || '导演';
  const ledeText = kind === 'book'
    ? '读到一半的书也可以先放在「在读」里。'
    : kind === 'game'
      ? '玩过的、在玩的、想玩的，都算数。游玩时长与评测来自你的 Steam 账号，评分由你自己打。'
      : '看过的、想看的，都算数。';
  const noteText = kind === 'book'
    ? `书籍共 ${tabContents().length} 条。豆瓣评分与「我的评分」分开保存；导入的豆瓣记录来自你提供的导出文件，不是实时同步。`
    : kind === 'game'
      ? `游戏共 ${tabContents().length} 条（Steam 已拥有游戏 + 愿望单）。游玩时长、类型与评测来自你的 Steam 账号（2026-12-23 通过 Steam Web API 与公开评测同步），不是实时同步；「我的评分」由你自己打。`
      : `电影共 ${tabContents().length} 条。豆瓣评分与「我的评分」分开保存；导入的豆瓣记录来自你提供的导出文件，不是实时同步。`;

  return `<div class="page library-page">
    <div class="page-head">
      <div>
        <p class="kicker">Library · 收藏</p>
        <h1 class="page-title">我的<em>${kinds}</em>收藏</h1>
        <p class="lede">电影、书与游戏，按你自己的方式收着。${ledeText}</p>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        ${kind !== 'game' ? `<button type="button" class="btn btn-line btn-sm" data-action="lib-import">${icon('upload', 15)} 导入豆瓣记录</button>` : ''}
        <button type="button" class="btn btn-primary" data-action="lib-add">${icon('plus', 16)} 添加${kinds === '书籍' ? '书籍' : kinds === '游戏' ? '游戏' : '电影'}</button>
      </div>
    </div>

    <div class="lib-tabs-row">
      <div class="seg" role="tablist" aria-label="收藏类型">
        <button type="button" role="tab" aria-selected="${kind === 'film'}" class="${kind === 'film' ? 'active' : ''}" data-action="lib-tab" data-tab="film">${icon('film', 15)} 电影 <span class="cnt">${films}</span></button>
        <button type="button" role="tab" aria-selected="${kind === 'book'}" class="${kind === 'book' ? 'active' : ''}" data-action="lib-tab" data-tab="book">${icon('book', 15)} 书籍 <span class="cnt">${books}</span></button>
        <button type="button" role="tab" aria-selected="${kind === 'game'}" class="${kind === 'game' ? 'active' : ''}" data-action="lib-tab" data-tab="game">${icon('game', 15)} 游戏 <span class="cnt">${games}</span></button>
      </div>
      <div class="muted" style="font-size:12px">点按海报查看 / 修改评分与笔记</div>
    </div>

    <div class="lib-toolbar">
      <div class="search-box">
        ${icon('search', 17)}
        <input class="input" id="lib-search" type="search" placeholder="搜索标题、${creatorLabel}、类型、短评、笔记…" value="${esc(state.q)}" aria-label="搜索收藏" autocomplete="off">
      </div>
      <button type="button" class="filter-toggle${['status', 'year', 'genre', 'country', 'creator', 'minRating'].some((k) => state[k] !== 'all') ? ' has-filter' : ''}" id="lib-filter-toggle" aria-expanded="false">${icon('filter', 15)} 筛选</button>
      <div class="view-toggle" role="group" aria-label="视图切换">
        <button type="button" class="${state.view === 'wall' ? 'active' : ''}" data-action="lib-view" data-view="wall" aria-label="海报墙视图" title="海报墙">${icon('grid', 17)}</button>
        <button type="button" class="${state.view === 'list' ? 'active' : ''}" data-action="lib-view" data-view="list" aria-label="列表视图" title="列表">${icon('list', 17)}</button>
      </div>
    </div>

    <div class="filter-panel${state.filtersOpen ? ' open' : ''}" id="lib-filter-panel">${filterOptionsHTML()}</div>

    <div class="lib-stats" id="lib-stats">${statsHTML()}</div>
    <div class="result-line" id="lib-result-line">${resultLineHTML()}</div>
    <div id="lib-results">${resultsHTML()}</div>

    <div class="storage-note">
      ${icon('info', 14)}
      <span>${esc(noteText)}</span>
    </div>
  </div>`;
}

export function mount(root, ctx) {
  const page = root.querySelector('.page');
  if (!page) return;
  const panel = page.querySelector('#lib-filter-panel');
  const search = page.querySelector('#lib-search');

  const doSearch = debounce(() => {
    state.q = search ? search.value : '';
    resetLimit();
    updateResults();
  }, 160);
  if (search) {
    search.addEventListener('input', doSearch);
    search.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        state.q = search.value;
        resetLimit();
        updateResults();
      }
    });
  }

  page.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    const filterToggle = e.target.closest('#lib-filter-toggle');
    if (filterToggle) {
      state.filtersOpen = !state.filtersOpen;
      panel.classList.toggle('open', state.filtersOpen);
      filterToggle.setAttribute('aria-expanded', String(state.filtersOpen));
      return;
    }
    if (!el) return;
    const action = el.dataset.action;
    if (action === 'lib-tab') {
      if (state.tab === el.dataset.tab) return;
      state.tab = el.dataset.tab;
      state.status = 'all'; state.year = 'all'; state.genre = 'all'; state.country = 'all'; state.creator = 'all'; state.minRating = 'all'; state.q = '';
      resetLimit();
      if (search) search.value = '';
      ctx.navigate(`/library?tab=${state.tab}`);
      return;
    }
    if (action === 'lib-more') {
      state.limit += PAGE_SIZE;
      updateResults();
      return;
    }
    if (action === 'lib-view') {
      state.view = el.dataset.view;
      page.querySelectorAll('[data-action="lib-view"]').forEach((b) => b.classList.toggle('active', b.dataset.view === state.view));
      updateResults();
      return;
    }
    if (action === 'lib-add') {
      openContentForm({ kind: state.tab });
      return;
    }
    if (action === 'lib-import') {
      if (state.tab === 'game') return;
      import('../features/importer.js').then((m) => m.openImporter({ kind: state.tab }));
      return;
    }
    if (action === 'lib-reset') {
      ['status', 'year', 'genre', 'country', 'creator', 'minRating'].forEach((k) => { state[k] = 'all'; });
      state.q = '';
      if (search) search.value = '';
      state.sort = 'added';
      resetLimit();
      panel.innerHTML = filterOptionsHTML();
      updateResults();
      return;
    }
    if (action === 'open-content') {
      openContentDetail(el.dataset.id);
    }
  });

  if (panel) {
    panel.addEventListener('change', (e) => {
      const sel = e.target.closest('select[data-filter]');
      if (!sel) return;
      state[sel.dataset.filter] = sel.value;
      resetLimit();
      updateResults();
    });
  }
}
