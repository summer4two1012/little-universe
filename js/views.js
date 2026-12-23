// Little Universe · 跨页面复用的展示片段

import { esc, hashString, fmtDate, icon } from './ui.js';
import { COVER_PALETTE, JOURNAL_TYPE_MAP, statusLabel, REVIEW_KIND_MAP } from './data/presets.js';
import { getContent, getRecordForContent } from './store.js';

export function kindLabel(kind) {
  if (kind === 'book') return '书籍';
  if (kind === 'game') return '游戏';
  if (kind === 'other') return '其他';
  return '电影';
}

/** 短的分类名（电影 / 书 / 游戏 / 其他） */
export function kindShort(kind) {
  if (kind === 'book') return '书';
  if (kind === 'game') return '游戏';
  if (kind === 'other') return '其他';
  return '电影';
}

/** 播放时长格式化：90 分钟 → 1.5 小时；20 分钟 → 20 分钟 */
export function fmtPlaytime(minutes) {
  const m = Number(minutes);
  if (!m || m <= 0) return '';
  if (m < 60) return `${Math.round(m)} 分钟`;
  const h = m / 60;
  const txt = h >= 100 ? String(Math.round(h)) : String(Math.round(h * 10) / 10);
  return `${txt} 小时`;
}

export function safeUrl(url) {
  const s = String(url || '').trim();
  if (/^https?:\/\//i.test(s)) return s;
  return '';
}

export function fallbackCover(c) {
  const pal = COVER_PALETTE[hashString(`${c.title}${c.year || ''}`) % COVER_PALETTE.length];
  const kind = c.content_type === 'book' ? 'BOOK' : c.content_type === 'game' ? 'GAME' : 'FILM';
  return `<div class="cover-fallback" style="--c-bg:${pal.bg};--c-fg:${pal.fg}">
    <span class="cf-top">${kind}${c.year ? ` · ${esc(c.year)}` : ''}</span>
    <span class="cf-title">${esc(c.title || '未命名')}</span>
    <span class="cf-bottom">${esc(c.creator || 'Little Universe')}</span>
  </div>`;
}

/** 封面：有真实封面用真实封面，加载失败或没有封面时用统一的文字占位封面；横版图（部分 Steam 游戏）用 contain 完整显示 */
export function coverHTML(c) {
  const fb = fallbackCover(c).replace('class="cover-fallback"', 'class="cover-fallback fb"');
  if (!c.cover_url) return fallbackCover(c);
  const wideStyle = c.cover_fit === 'wide' ? ' style="object-fit:contain;background:#1c1713"' : '';
  return `<img src="${esc(c.cover_url)}" alt="${esc(c.title)} 封面" loading="lazy"${wideStyle} onerror="this.style.display='none'; this.parentElement.classList.add('show-fb')">${fb}`;
}

export function starsHTML(rating, { lg = false, showEmpty = false } = {}) {
  const r = Number(rating) || 0;
  if (!r && !showEmpty) return '';
  const full = Math.floor(r + 0.001);
  const half = r - full >= 0.5;
  let html = '';
  for (let i = 1; i <= 5; i += 1) {
    if (i <= full) html += '<span>★</span>';
    else if (i === full + 1 && half) html += '<span class="half">★</span>';
    else html += '<span class="off">★</span>';
  }
  return `<span class="stars${lg ? ' lg' : ''}" aria-label="我的评分 ${r} 星">${html}</span>`;
}

export function contentMetaLine(c) {
  const parts = [];
  if (c.year) parts.push(c.year);
  if (c.creator) parts.push(c.creator);
  if (c.content_type === 'book' && c.publisher) parts.push(c.publisher);
  else if (c.content_type === 'game' && c.publisher) parts.push(c.publisher);
  else if (c.country_or_region) parts.push(c.country_or_region);
  return parts.join(' · ');
}

export function posterCardHTML(c, rec = {}, { showSample = false } = {}) {
  const kind = c.content_type;
  const sub = [c.year, c.creator].filter(Boolean).join(' · ');
  const hours = kind === 'game' && rec && rec.playtime_minutes ? fmtPlaytime(rec.playtime_minutes) : '';
  let stamp = '';
  if (rec && rec.status) {
    if (rec.status === 'want_to_watch' || rec.status === 'want_to_read' || rec.status === 'want_to_play') stamp = `<span class="stamp want">${esc(statusLabel(kind, rec.status))}</span>`;
    else if (rec.status === 'paused') stamp = `<span class="stamp paused">搁置</span>`;
    else stamp = `<span class="stamp">${esc(statusLabel(kind, rec.status))}</span>`;
  }
  const sample = showSample && rec.source === 'sample' ? '<span class="stamp sample">初始样例</span>' : '';
  return `<button type="button" class="poster-card" data-action="open-content" data-id="${esc(c.id)}" aria-label="查看《${esc(c.title)}》">
    <div class="poster-frame">${coverHTML(c)}${stamp}${sample}</div>
    <div class="poster-meta">
      <h3>${esc(c.title)}</h3>
      <div class="pm-sub">${esc(sub || '&nbsp;')}</div>
      ${(rec && rec.personal_rating) || hours ? `<div class="pm-row">${rec && rec.personal_rating ? `${starsHTML(rec.personal_rating)}<span class="muted" style="font-size:10.5px">${esc(rec.personal_rating)}</span>` : '<span></span>'}${hours ? `<span class="pm-hours">已玩 ${esc(hours)}</span>` : ''}</div>` : ''}
    </div>
  </button>`;
}

export function tagHTML(name, color = '') {
  return `<span class="tag ${color}">${esc(name)}</span>`;
}

const TYPE_COLORS = ['red', 'mustard', 'sage', 'blue', 'plum'];
export function tagColor(name) {
  return TYPE_COLORS[hashString(name) % TYPE_COLORS.length];
}

export function noteMeta(entry) {
  return JOURNAL_TYPE_MAP[entry.entry_type] || JOURNAL_TYPE_MAP.thought;
}

/** 短评随手记卡片：针对一部作品（电影 / 书 / 游戏 / 其他）的短评 */
export function reviewCardHTML(entry, { showActions = true, highlight = false } = {}) {
  const target = entry.target || {};
  const link = (entry.links || []).find((l) => l.type === 'content');
  const c = link ? getContent(link.id) : null;
  const kind = c ? c.content_type : (['film', 'book', 'game'].includes(target.content_type) ? target.content_type : 'other');
  const title = c ? c.title : (target.title || entry.title || '未命名');
  const rec = c ? (getRecordForContent(c.id) || {}) : {};
  const meta = REVIEW_KIND_MAP[kind] || REVIEW_KIND_MAP.other;
  const kindCls = kind === 'book' ? 'blue' : kind === 'game' ? 'sage' : kind === 'film' ? 'red' : 'mustard';
  const cover = c
    ? coverHTML(c)
    : `<div class="cover-fallback" style="--c-bg:#E4D6BE;--c-fg:#463D33"><span class="cf-top">NOTE</span><span class="cf-title">${esc(title)}</span></div>`;
  const syncText = c
    ? `已同步到收藏 · ${statusLabel(kind, rec.status)}`
    : (kind === 'other' ? '随手记 · 不进入收藏' : '待匹配 · 新数据同步后会自动匹配');
  return `<article class="entry review-entry${highlight ? ' highlight' : ''}" data-entry-id="${esc(entry.id)}">
    <div class="rv-card">
      <button type="button" class="rv-cover cover-box" data-action="${c ? 'open-content' : 'edit-note'}" data-id="${esc(c ? c.id : entry.id)}" aria-label="查看《${esc(title)}》">${cover}</button>
      <div class="rv-main">
        <div class="rv-head">
          <span class="rv-kind ${kindCls}">${esc(meta.label)}</span>
          ${entry.rating ? starsHTML(entry.rating) : ''}
          <span class="rv-date">${esc(fmtDate(entry.entry_date))}</span>
        </div>
        <h3 class="rv-title">《${esc(title)}》</h3>
        ${entry.body ? `<p class="rv-body">${esc(entry.body)}</p>` : ''}
        <div class="rv-foot">
          <span class="rv-sync${c ? ' on' : ''}">${esc(syncText)}</span>
          <span class="spacer"></span>
          ${showActions ? `<button type="button" class="act" data-action="edit-note" data-id="${esc(entry.id)}">编辑</button>
          <button type="button" class="act danger" data-action="delete-note" data-id="${esc(entry.id)}">删除</button>` : ''}
        </div>
      </div>
    </div>
  </article>`;
}

export function noteCardHTML(entry, { showActions = true, highlight = false, showLinked = true } = {}) {
  if (entry.entry_type === 'review') return reviewCardHTML(entry, { showActions, highlight });
  const meta = noteMeta(entry);
  const url = safeUrl(entry.url);
  const linkedChips = [];
  if (showLinked && Array.isArray(entry.links)) {
    entry.links.forEach((l) => {
      if (l.type === 'content') {
        const c = getContent(l.id);
        if (!c) return;
        linkedChips.push(`<button type="button" class="entry-link-chip" data-action="open-content" data-id="${esc(c.id)}" style="border:1px solid var(--line);cursor:pointer">${icon(c.content_type === 'book' ? 'book' : c.content_type === 'game' ? 'game' : 'film', 12)} ${esc(c.title)}</button>`);
      } else if (l.type === 'collection') {
        const name = l.label || '专题';
        linkedChips.push(`<span class="entry-link-chip">${icon('bookmark', 12)} ${esc(name)}</span>`);
      }
    });
  }
  return `<article class="entry ${esc(entry.entry_type)}${highlight ? ' highlight' : ''}" data-entry-id="${esc(entry.id)}">
    <div class="entry-head">
      <span class="entry-type"><span class="seal">${esc(meta.seal)}</span>${esc(meta.label)}</span>
      ${entry.title ? '' : ''}
      <span class="entry-date">${esc(fmtDate(entry.entry_date))}</span>
    </div>
    ${entry.title ? `<h3 class="entry-title">${esc(entry.title)}</h3>` : ''}
    ${entry.body ? `<div class="entry-body">${esc(entry.body)}</div>` : ''}
    ${url ? `<a class="entry-url" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(url)}</a>` : ''}
    <div class="entry-foot">
      ${linkedChips.join('')}
      ${(entry.tags || []).map((t) => `<button type="button" class="tag ${tagColor(t)}" data-action="filter-tag" data-tag="${esc(t)}" style="border:none;cursor:pointer">${esc(t)}</button>`).join('')}
      <span class="spacer"></span>
      ${showActions ? `<button type="button" class="act" data-action="edit-note" data-id="${esc(entry.id)}">编辑</button>
      <button type="button" class="act danger" data-action="delete-note" data-id="${esc(entry.id)}">删除</button>` : ''}
    </div>
  </article>`;
}

export function journalTypeChips(active, { name = 'jtype', includeAll = false, counts = null } = {}) {
  const all = includeAll
    ? `<button type="button" class="${active === 'all' ? 'chip active' : 'chip'}" data-jtype="all">全部${counts ? `<span class="cnt">${counts.all}</span>` : ''}</button>`
    : '';
  return all + JOURNAL_TYPES_ORDER.map((key) => {
    const t = JOURNAL_TYPE_MAP[key];
    const cnt = counts && counts[key] != null ? `<span class="cnt">${counts[key]}</span>` : '';
    return `<button type="button" class="${active === key ? 'chip active' : 'chip'}" data-jtype="${key}">${esc(t.label)}${cnt}</button>`;
  }).join('');
}

const JOURNAL_TYPES_ORDER = ['thought', 'observation', 'quote', 'moment', 'link'];
