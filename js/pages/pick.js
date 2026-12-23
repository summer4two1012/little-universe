// Little Universe · 今天看什么：从「想看 / 想读」清单里随机抽一部（可选按口味加权）

import { getDB, getRecordForContent, getContent, updateRecord } from '../store.js';
import { esc, icon, toast, todayISO } from '../ui.js';
import { coverHTML, starsHTML } from '../views.js';
import { openContentDetail } from '../features/content.js';

const state = {
  type: 'all',          // all | film | book | game
  genre: 'all',
  weighted: false,
  currentId: null,
  altIds: [],
  recent: [],           // 最近抽到过的内容 id
  seen: new Set(),      // 已经当过「主推」的 id，尽量不重复
  drawn: 0,
};

const normName = (s) => s.replace(/^\[[^\]]+\]\s*/, '').replace(/\s*等$/, '').trim();
const splitCreators = (c) => Array.from(new Set(String(c.creator || '').split(/\s*[\/、,，]\s*/).map(normName).filter(Boolean)));
const isBook = (c) => c.content_type === 'book';
const isGame = (c) => c.content_type === 'game';
const kindText = (c) => (isBook(c) ? '书' : isGame(c) ? '游戏' : '电影');
const wantStatus = { film: 'want_to_watch', book: 'want_to_read', game: 'want_to_play' };
const doneStatus = { film: 'watched', book: 'read', game: 'played' };
const doneWord = { film: '看过了', book: '读过了', game: '玩过了' };
const doneBadge = { film: '看过', book: '读过', game: '玩过' };
const wantWord = { film: '想看', book: '想读', game: '想玩' };

function wantPool(db, recOf) {
  return db.contents.filter((c) => {
    const r = recOf.get(c.id) || {};
    const want = wantStatus[c.content_type];
    return want && r.status === want;
  });
}

function tasteProfile(db, recOf) {
  const favGenres = new Map(); const favCreators = new Map(); const favCountries = new Map();
  db.contents.forEach((c) => {
    const r = recOf.get(c.id) || {};
    if (!(r.personal_rating >= 4) || !(r.status === 'watched' || r.status === 'read')) return;
    (c.genres || []).forEach((g) => favGenres.set(g, (favGenres.get(g) || 0) + 1));
    splitCreators(c).forEach((n) => favCreators.set(n, (favCreators.get(n) || 0) + 1));
    String(c.country_or_region || '').split(/\s*\/\s*/).forEach((x) => { const s = x.trim(); if (s) favCountries.set(s, (favCountries.get(s) || 0) + 1); });
  });
  const top = (map, n) => new Set(Array.from(map.entries()).sort((a, b) => b[1] - a[1]).slice(0, n).map((x) => x[0]));
  return {
    favGenres, favCreators, favCountries,
    topGenres: top(favGenres, 8),
    topCreators: top(favCreators, 30),
    topCountries: top(favCountries, 5),
  };
}

function weightOf(c, taste) {
  const overlap = (c.genres || []).filter((g) => taste.topGenres.has(g));
  const sameCreator = splitCreators(c).find((n) => taste.topCreators.has(n)) || '';
  const sameCountry = String(c.country_or_region || '').split(/\s*\/\s*/).map((s) => s.trim()).find((x) => taste.topCountries.has(x)) || '';
  const w = 1 + 0.9 * Math.min(3, overlap.length) + (sameCreator ? 0.9 : 0) + (sameCountry ? 0.3 : 0);
  return { w, overlap, sameCreator, sameCountry };
}

function pickOne(list, weighted, taste) {
  if (!list.length) return null;
  if (!weighted) return list[Math.floor(Math.random() * list.length)];
  const ws = list.map((c) => weightOf(c, taste).w);
  const total = ws.reduce((a, b) => a + b, 0);
  let r = Math.random() * total;
  for (let i = 0; i < list.length; i += 1) {
    r -= ws[i];
    if (r <= 0) return list[i];
  }
  return list[list.length - 1];
}

function candidates(db, recOf) {
  let pool = wantPool(db, recOf);
  if (state.type === 'film' || state.type === 'book' || state.type === 'game') pool = pool.filter((c) => c.content_type === state.type);
  if (state.type !== 'book' && state.genre !== 'all') {
    const gType = state.type === 'game' ? 'game' : 'film';
    pool = pool.filter((c) => c.content_type === gType && (c.genres || []).includes(state.genre));
  }
  return pool;
}

function drawPick() {
  const db = getDB();
  const recOf = new Map(db.records.map((r) => [r.content_id, r]));
  const pool = candidates(db, recOf);
  if (!pool.length) {
    state.currentId = null; state.altIds = [];
    return;
  }
  const taste = tasteProfile(db, recOf);
  let unseen = pool.filter((c) => !state.seen.has(c.id));
  if (!unseen.length) { state.seen.clear(); unseen = pool.slice(); }
  const main = pickOne(unseen, state.weighted, taste);
  state.currentId = main.id;
  state.seen.add(main.id);
  const rest = unseen.filter((c) => c.id !== main.id);
  const alts = [];
  for (let i = 0; i < 3 && rest.length; i += 1) {
    const a = pickOne(rest, state.weighted, taste);
    alts.push(a.id);
    rest.splice(rest.indexOf(a), 1);
  }
  state.altIds = alts;
  state.recent = [main.id, ...alts, ...state.recent.filter((id) => id !== main.id && !alts.includes(id))].slice(0, 8);
  state.drawn += 1;
}

function pickReason(c) {
  if (!state.weighted) return `纯随机抽中 · 这次是第 ${state.drawn} 次掷骰子`;
  const db = getDB();
  const recOf = new Map(db.records.map((r) => [r.content_id, r]));
  const taste = tasteProfile(db, recOf);
  const info = weightOf(c, taste);
  const parts = [];
  if (info.overlap.length) {
    const g = info.overlap[0];
    const ref = db.contents
      .filter((x) => x.content_type === 'film' && x.id !== c.id && (getRecordForContent(x.id) || {}).status === 'watched' && (getRecordForContent(x.id) || {}).personal_rating >= 4 && (x.genres || []).includes(g))
      .sort((a, b) => ((getRecordForContent(b.id) || {}).personal_rating || 0) - ((getRecordForContent(a.id) || {}).personal_rating || 0))[0];
    parts.push(`和你看过并喜欢的${ref ? `《${ref.title}》` : '电影'}共享「${info.overlap.slice(0, 2).join(' / ')}」`);
  }
  if (info.sameCreator) parts.push(`${isBook(c) ? '作者' : isGame(c) ? '开发商' : '导演'} ${info.sameCreator} 的作品你给过 4 星以上`);
  if (info.sameCountry && parts.length < 2) parts.push(`来自你偏爱的 ${info.sameCountry}`);
  if (!parts.length) return '口味加权这一次没有找到明显重合，于是随机光临';
  return parts.join('；');
}

/* ------------------------------------------------------------------ */
/* 渲染                                                                */
/* ------------------------------------------------------------------ */

export function title() { return '今天看什么'; }

export function render(ctx) {
  const db = getDB();
  const recOf = new Map(db.records.map((r) => [r.content_id, r]));
  const pool = wantPool(db, recOf);
  const filmWant = pool.filter((c) => c.content_type === 'film').length;
  const bookWant = pool.filter((c) => c.content_type === 'book').length;
  const gameWant = pool.filter((c) => c.content_type === 'game').length;

  // 从首页 / 画像带参数进来：设置类型并自动抽一次；随后清掉 query，避免刷新时重复抽
  if (['film', 'book', 'game', 'all'].includes(ctx.query.type)) state.type = ctx.query.type;
  if (ctx.query.draw === '1') {
    drawPick();
    try { history.replaceState(null, '', `#/pick${state.type !== 'all' ? `?type=${state.type}` : ''}`); } catch { /* ignore */ }
    delete ctx.query.draw;
    delete ctx.query.type;
  }

  const filmPool = pool.filter((c) => c.content_type === 'film');
  const gamePool = pool.filter((c) => c.content_type === 'game');
  const genreSource = state.type === 'game' ? gamePool : filmPool;
  const genreCounts = new Map();
  genreSource.forEach((c) => (c.genres || []).forEach((g) => genreCounts.set(g, (genreCounts.get(g) || 0) + 1)));
  const GENRE_WHITELIST = new Set(['剧情', '喜剧', '动作', '爱情', '科幻', '动画', '悬疑', '惊悚', '恐怖', '犯罪', '同性', '音乐', '歌舞', '历史', '战争', '传记', '冒险', '奇幻', '武侠', '古装', '家庭', '儿童', '运动', '纪录片', '真人秀', '脱口秀', '情色', '黑色电影', '短片', '灾难', '西部', '荒诞', '戏曲', '舞台艺术', '音乐剧']);
  const GAME_GENRE_SKIP = new Set(['免费开玩', '抢先体验']);
  const topGenres = Array.from(genreCounts.entries())
    .filter(([g]) => (state.type === 'game' ? !GAME_GENRE_SKIP.has(g) : GENRE_WHITELIST.has(g)))
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh')).slice(0, 12);

  const cur = state.currentId ? getContent(state.currentId) : null;
  const curRec = cur ? (getRecordForContent(cur.id) || {}) : {};
  const curKind = cur ? cur.content_type : 'film';
  const curDone = cur ? ['watched', 'watching', 'read', 'reading', 'played', 'playing', 'paused'].includes(curRec.status) : false;
  const poolCountForType = state.type === 'film' ? filmWant : state.type === 'book' ? bookWant : state.type === 'game' ? gameWant : filmWant + bookWant + gameWant;
  const genrePoolCount = (state.type !== 'book' && state.genre !== 'all')
    ? genreSource.filter((c) => (c.genres || []).includes(state.genre)).length
    : 0;
  const kindCls = curKind === 'book' ? 'blue' : curKind === 'game' ? 'mustard' : 'red';

  const cover = cur ? `<div class="pick-cover cover-box">${coverHTML(cur)}</div>` : '';
  const stage = cur ? `<article class="pick-card">
      ${cover}
      <div class="pick-info">
        <div class="pick-kicker">
          <span class="badge ${kindCls}">${kindText(cur)} · ${wantWord[curKind] || '想看'}</span>
          ${curRec.personal_rating ? starsHTML(curRec.personal_rating) : ''}
          ${curDone ? `<span class="badge sage">已${doneBadge[curKind] || '看过'} ✓</span>` : ''}
        </div>
        <h2 class="pick-title">${esc(cur.title)}</h2>
        ${cur.original_title ? `<div class="pick-orig">${esc(cur.original_title)}</div>` : ''}
        <div class="pick-meta">${esc([cur.year, cur.creator, isBook(cur) || isGame(cur) ? (cur.publisher || '') : (cur.country_or_region || '')].filter(Boolean).join(' · '))}</div>
        ${(cur.genres || []).length ? `<div class="pick-tags">${cur.genres.slice(0, 6).map((g) => `<span class="tag ${curKind === 'book' ? 'blue' : curKind === 'game' ? 'mustard' : 'sage'}">${esc(g)}</span>`).join('')}</div>` : ''}
        ${cur.description ? `<p class="pick-desc">${esc(cur.description)}</p>` : ''}
        <p class="pick-reason">${icon('sparkle', 13)} ${esc(pickReason(cur))}</p>
        <div class="pick-card-actions">
          <button type="button" class="btn btn-line btn-sm" data-action="pick-open" data-id="${esc(cur.id)}">打开详情</button>
          ${curDone ? `<span class="pick-done-note">已从「${wantWord[curKind] || '想看'}」清单移出</span>` : `<button type="button" class="btn btn-ghost btn-sm" data-action="pick-done" data-id="${esc(cur.id)}">${doneWord[curKind] || '看过了'}，移出清单</button>`}
        </div>
      </div>
    </article>` : `<div class="pick-empty">
      <div class="pick-empty-mark">?</div>
      <h3>把选择交给骰子</h3>
      <p>${poolCountForType ? `当前范围里有 ${poolCountForType} 部作品可以抽。点下面的按钮，随机挑一部。` : '当前筛选条件下没有可抽的作品，换个类型或类型标签试试。'}</p>
    </div>`;

  const alts = state.altIds.map((id) => getContent(id)).filter(Boolean);
  const altsHTML = alts.length ? `<div class="pick-alts">
      <div class="ins-subhead">不合眼缘？备选里挑一张 <small>点一下换成主推</small></div>
      <div class="pick-alts-grid">${alts.map((c) => `<button type="button" class="pick-alt" data-action="pick-alt" data-id="${esc(c.id)}">
        <span class="pick-alt-cover cover-box">${coverHTML(c)}</span>
        <span class="pick-alt-title">${esc(c.title)}</span>
        <span class="pick-alt-meta">${esc([kindText(c), c.year, c.creator].filter(Boolean).join(' · '))}</span>
      </button>`).join('')}</div>
    </div>` : '';

  const recentItems = state.recent.map((id) => getContent(id)).filter(Boolean);
  const recentHTML = recentItems.length ? `<div class="pick-recent">
      <span class="pick-recent-label">今天抽到过</span>
      <div class="pick-recent-list">${recentItems.map((c) => `<button type="button" class="pick-recent-item" data-action="pick-recent" data-id="${esc(c.id)}" title="${esc(c.title)}"><span class="cover-box">${coverHTML(c)}</span></button>`).join('')}</div>
    </div>` : '';

  return `<div class="page pick-page">
    <div class="page-head">
      <div>
        <p class="kicker">Pick · 随机推荐</p>
        <h1 class="page-title">今天<em>看什么</em>？</h1>
        <p class="lede">不知道从哪部开始，就把选择交给骰子。你的清单里有 <b>${filmWant}</b> 部电影、<b>${bookWant}</b> 本书${gameWant ? `、<b>${gameWant}</b> 款游戏` : ''}——都是你自己曾经想看的。</p>
      </div>
      <a class="btn btn-line btn-sm" href="#/library?tab=film">去看全部想看 →</a>
    </div>

    <div class="pick-panel">
      <div class="pick-controls">
        <div class="seg" id="pick-type" role="tablist" aria-label="从哪类里抽">
          <button type="button" data-pick-type="all" class="${state.type === 'all' ? 'active' : ''}">全部 <span class="cnt">${filmWant + bookWant + gameWant}</span></button>
          <button type="button" data-pick-type="film" class="${state.type === 'film' ? 'active' : ''}">电影 <span class="cnt">${filmWant}</span></button>
          <button type="button" data-pick-type="book" class="${state.type === 'book' ? 'active' : ''}">书 <span class="cnt">${bookWant}</span></button>
          <button type="button" data-pick-type="game" class="${state.type === 'game' ? 'active' : ''}">游戏 <span class="cnt">${gameWant}</span></button>
        </div>
        ${state.type !== 'book' ? `<div class="pick-genres" id="pick-genres" role="group" aria-label="按类型抽${state.type === 'game' ? '游戏' : '电影'}">
          <button type="button" class="chip${state.genre === 'all' ? ' active' : ''}" data-pick-genre="all">类型不限</button>
          ${topGenres.map(([g, n]) => `<button type="button" class="chip${state.genre === g ? ' active' : ''}" data-pick-genre="${esc(g)}">${esc(g)} <span class="cnt">${n}</span></button>`).join('')}
        </div>` : '<p class="pick-hint">书的「想读」清单没有类型标签，直接抽就好。</p>'}
        <label class="checkline pick-weighted">
          <input type="checkbox" id="pick-weighted" ${state.weighted ? 'checked' : ''}>
          <span><b>按我的口味加权</b>：和你给过 4 星以上的作品在类型 / 导演·作者·开发商 / 国家上越接近，越容易被抽到；只是改变概率，不会排除任何一部。</span>
        </label>
      </div>

      <div id="pick-stage">${stage}</div>

      <div class="pick-actions">
        <button type="button" class="btn btn-primary btn-lg btn-block" data-action="pick-draw" ${poolCountForType ? '' : 'disabled'}>
          ${icon('shuffle', 18)} ${cur ? '换一部' : '抽一部'}${state.type === 'film' ? '电影' : state.type === 'book' ? '书' : state.type === 'game' ? '游戏' : ''}${state.genre !== 'all' && state.type !== 'book' ? ` · ${esc(state.genre)}` : ''}
        </button>
        <p class="pick-count">当前可抽 <b>${state.type !== 'book' && state.genre !== 'all' ? genrePoolCount : poolCountForType}</b> 部${state.weighted ? ' · 已开启口味加权' : ' · 纯随机'}${state.drawn ? ` · 今天已抽 ${state.drawn} 次` : ''}</p>
      </div>

      ${altsHTML}
      ${recentHTML}
    </div>

    <div class="storage-note">${icon('info', 14)}<span>随机推荐完全在本机进行：只从你标记为「想看 / 想读 / 想玩」的作品里抽，不会联网，也不会改动任何数据（除了你主动点「看过了 / 读过了 / 玩过了」）。</span></div>
  </div>`;
}

export function mount(root, ctx) {
  const page = root.querySelector('.page');
  if (!page) return;

  page.addEventListener('click', (e) => {
    const typeBtn = e.target.closest('[data-pick-type]');
    if (typeBtn) {
      state.type = typeBtn.dataset.pickType || 'all';
      // 电影与游戏的类型标签不是同一套：切换时清掉类型筛选
      if (state.type === 'game' || state.type === 'book') state.genre = 'all';
      const cur = state.currentId ? getContent(state.currentId) : null;
      const mismatch = cur && state.type !== 'all' && cur.content_type !== state.type;
      const genreMismatch = cur && state.type !== 'book' && state.genre !== 'all' && !(cur.genres || []).includes(state.genre);
      if (mismatch || genreMismatch) drawPick();
      ctx.refresh();
      return;
    }
    const genreBtn = e.target.closest('[data-pick-genre]');
    if (genreBtn) {
      state.genre = genreBtn.dataset.pickGenre || 'all';
      if (state.currentId) drawPick();
      ctx.refresh();
      return;
    }
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const action = el.dataset.action;
    if (action === 'pick-draw') {
      drawPick();
      ctx.refresh();
      return;
    }
    if (action === 'pick-alt' || action === 'pick-recent') {
      const id = el.dataset.id;
      if (!getContent(id)) return;
      if (action === 'pick-alt') {
        state.altIds = state.altIds.filter((x) => x !== id);
        state.seen.add(id);
      }
      state.currentId = id;
      state.recent = [id, ...state.recent.filter((x) => x !== id)].slice(0, 8);
      ctx.refresh();
      return;
    }
    if (action === 'pick-open') {
      openContentDetail(el.dataset.id);
      return;
    }
    if (action === 'pick-done') {
      const c = getContent(el.dataset.id);
      const rec = c ? getRecordForContent(c.id) : null;
      if (!c || !rec) return;
      const k = c.content_type;
      updateRecord(rec.id, {
        status: doneStatus[k] || 'watched',
        marked_at: rec.marked_at || todayISO(),
        finished_at: rec.finished_at || todayISO(),
      });
      toast(`已标记为${doneWord[k] || '看过了'}，移出了${wantWord[k] || '想看'}清单`, { icon: 'check' });
    }
  });

  page.addEventListener('change', (e) => {
    if (e.target && e.target.id === 'pick-weighted') {
      state.weighted = e.target.checked;
      if (state.currentId) drawPick();
      ctx.refresh();
    }
  });
}
