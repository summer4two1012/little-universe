// Little Universe · 年度回顾：一本只写给你看的个人文化年鉴

import { getDB, getRecordForContent } from '../store.js';
import { esc, icon, toast, yearOf, fmtDate } from '../ui.js';
import { JOURNAL_TYPE_MAP } from '../data/presets.js';
import { coverHTML, starsHTML, tagColor } from '../views.js';
import { openContentDetail } from '../features/content.js';

let selectedYear = null;

const MONTHS = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'];

function availableYears(db) {
  const nowY = new Date().getFullYear();
  // 始终给出最近三年，方便翻看没有记录的空年份；更早的年份只在有数据时出现
  const set = new Set([nowY, nowY - 1, nowY - 2]);
  db.contents.forEach((c) => {
    const r = getRecordForContent(c.id);
    if (!r) return;
    [r.finished_at, r.marked_at].forEach((d) => { const y = yearOf(d); if (y) set.add(y); });
  });
  db.journal.forEach((j) => { const y = yearOf(j.entry_date); if (y) set.add(y); });
  return Array.from(set).sort((a, b) => b - a);
}

function workDate(r) {
  return r.finished_at || r.marked_at || '';
}

function collectYear(year) {
  const db = getDB();
  const filmItems = [];
  const bookItems = [];
  const gameItems = [];
  db.contents.forEach((c) => {
    const r = getRecordForContent(c.id) || {};
    const y = yearOf(workDate(r));
    if (y !== year) return;
    if (c.content_type === 'book') {
      if (r.status === 'read' || r.status === 'reading' || r.status === 'paused') bookItems.push({ c, r });
    } else if (c.content_type === 'game') {
      if (['played', 'playing', 'paused'].includes(r.status)) gameItems.push({ c, r });
    } else if (r.status === 'watched') {
      filmItems.push({ c, r });
    }
  });
  const notes = db.journal.filter((j) => yearOf(j.entry_date) === year)
    .sort((a, b) => String(a.entry_date).localeCompare(String(b.entry_date)));

  return { filmItems, bookItems, gameItems, notes, works: [...filmItems, ...bookItems, ...gameItems] };
}

function topCount(items, keyFn) {
  const map = new Map();
  items.forEach((it) => {
    const keys = keyFn(it);
    (Array.isArray(keys) ? keys : [keys]).forEach((k) => {
      if (!k) return;
      map.set(k, (map.get(k) || 0) + 1);
    });
  });
  return Array.from(map.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh'));
}

/* ------------------------------------------------------------------ */
/* 年鉴主题：每年一套配色 / 图案 / 题记（优先用备份里的 meta.yearbook，缺省自动生成） */
/* ------------------------------------------------------------------ */

const FALLBACK_PALETTES = [
  { bg: '#231F1A', ink: '#FBF4E6', accent: '#E9B55E', accent2: '#C4442C' },
  { bg: '#143C3A', ink: '#F6EFE0', accent: '#E4B25F', accent2: '#D46A4C' },
  { bg: '#1E3A5C', ink: '#F5EEDC', accent: '#E7B95C', accent2: '#D36B52' },
  { bg: '#5A1F2A', ink: '#F7E9D8', accent: '#E6B565', accent2: '#E07A54' },
  { bg: '#2F3A2A', ink: '#F3EEDD', accent: '#D6A84C', accent2: '#C76A45' },
  { bg: '#2B3F52', ink: '#F4EEE0', accent: '#E7BE63', accent2: '#E2805A' },
  { bg: '#5C3048', ink: '#F8ECDF', accent: '#E9BE6A', accent2: '#DE7F5D' },
  { bg: '#263E4B', ink: '#F4EEE0', accent: '#E2B45E', accent2: '#D06C4A' },
];
const FALLBACK_MOTIFS = ['sun', 'orbit', 'rain', 'moon', 'stairs', 'wave', 'eye', 'window', 'arch', 'grid', 'stars'];

function motifSVG(name) {
  const A = 'var(--yb-accent)'; const B = 'var(--yb-accent2)'; const I = 'var(--yb-ink)';
  switch (name) {
    case 'sun':
      return `<svg class="yb-motif" viewBox="0 0 220 220" aria-hidden="true"><circle cx="142" cy="82" r="46" fill="${A}"/><path d="M18 152 H202 M40 170 H180 M64 188 H156" stroke="${B}" stroke-width="4" stroke-linecap="round"/><circle cx="62" cy="50" r="6" fill="${B}"/></svg>`;
    case 'orbit':
      return `<svg class="yb-motif" viewBox="0 0 220 220" aria-hidden="true"><ellipse cx="110" cy="110" rx="96" ry="40" fill="none" stroke="${I}" stroke-width="2.4" transform="rotate(-24 110 110)" opacity=".75"/><circle cx="110" cy="110" r="48" fill="${A}"/><circle cx="192" cy="52" r="13" fill="${B}"/></svg>`;
    case 'rain':
      return `<svg class="yb-motif" viewBox="0 0 220 220" aria-hidden="true">${[0, 1, 2, 3, 4, 5, 6, 7].map((i) => `<path d="M${44 + i * 22} ${28 + (i % 3) * 18} l-14 122" stroke="${i % 2 ? A : B}" stroke-width="3.2" stroke-linecap="round" opacity="${0.55 + (i % 3) * 0.15}"/>`).join('')}<circle cx="176" cy="44" r="17" fill="${A}" opacity=".92"/></svg>`;
    case 'moon':
      return `<svg class="yb-motif" viewBox="0 0 220 220" aria-hidden="true"><path d="M152 34a78 78 0 1 0 36 134 64 64 0 1 1-36-134z" fill="${A}"/>${[[46, 62, 3.4], [84, 38, 2.6], [34, 130, 2.6], [66, 176, 3.2], [188, 40, 2.2]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${B}"/>`).join('')}</svg>`;
    case 'stairs':
      return `<svg class="yb-motif" viewBox="0 0 220 220" aria-hidden="true"><path d="M24 196h42v-36h42v-36h42V88h42V56" fill="none" stroke="${A}" stroke-width="13" stroke-linejoin="round" stroke-linecap="round"/><circle cx="174" cy="34" r="10" fill="${B}"/></svg>`;
    case 'wave':
      return `<svg class="yb-motif" viewBox="0 0 220 220" aria-hidden="true">${[0, 1, 2, 3].map((i) => `<path d="M8 ${84 + i * 27} q30 -24 60 0 t60 0 t60 0 t30 0" fill="none" stroke="${i === 1 ? B : A}" stroke-width="4.6" stroke-linecap="round" opacity="${0.9 - i * 0.13}"/>`).join('')}<circle cx="176" cy="42" r="15" fill="${A}"/></svg>`;
    case 'eye':
      return `<svg class="yb-motif" viewBox="0 0 220 220" aria-hidden="true"><path d="M14 110 Q110 34 206 110 Q110 186 14 110Z" fill="none" stroke="${I}" stroke-width="3.2"/><circle cx="110" cy="110" r="36" fill="${A}"/><circle cx="110" cy="110" r="13" fill="${I}"/><circle cx="122" cy="100" r="4" fill="${I}"/></svg>`;
    case 'window':
      return `<svg class="yb-motif" viewBox="0 0 220 220" aria-hidden="true"><rect x="44" y="32" width="132" height="156" rx="4" fill="none" stroke="${I}" stroke-width="3.2"/><rect x="51" y="39" width="55" height="68" fill="${A}"/><rect x="114" y="39" width="55" height="68" fill="${B}" opacity=".85"/><rect x="51" y="115" width="55" height="66" fill="${B}" opacity=".5"/><rect x="114" y="115" width="55" height="66" fill="${A}" opacity=".5"/></svg>`;
    case 'arch':
      return `<svg class="yb-motif" viewBox="0 0 220 220" aria-hidden="true">${[0, 1, 2].map((i) => `<path d="M${36 + i * 20} 198 V${116 - i * 18} a${54 - i * 18} ${54 - i * 18} 0 0 1 ${108 - i * 36} 0 V198" fill="none" stroke="${i === 1 ? B : A}" stroke-width="4.4"/>`).join('')}<circle cx="176" cy="44" r="11" fill="${A}"/></svg>`;
    case 'grid':
      return `<svg class="yb-motif" viewBox="0 0 220 220" aria-hidden="true">${Array.from({ length: 36 }, (_, i) => `<circle cx="${42 + (i % 6) * 27}" cy="${46 + Math.floor(i / 6) * 27}" r="${i % 5 === 0 ? 5.2 : 2.8}" fill="${i % 5 === 0 ? B : A}"/>`).join('')}</svg>`;
    case 'stars':
      return `<svg class="yb-motif" viewBox="0 0 220 220" aria-hidden="true">${[[58, 62, 11], [142, 42, 6], [172, 112, 10], [82, 130, 8], [132, 170, 6], [44, 168, 4]].map(([x, y, s]) => `<path d="M${x} ${y - s} L${x + s * 0.3} ${y - s * 0.3} L${x + s} ${y} L${x + s * 0.3} ${y + s * 0.3} L${x} ${y + s} L${x - s * 0.3} ${y + s * 0.3} L${x - s} ${y} L${x - s * 0.3} ${y - s * 0.3}Z" fill="${s > 7 ? A : B}"/>`).join('')}</svg>`;
    default:
      return '';
  }
}

function resolveTheme(db, year, info) {
  const custom = db.meta && db.meta.yearbook && db.meta.yearbook[String(year)];
  if (custom && custom.title) {
    return {
      ...custom,
      palette: { ...FALLBACK_PALETTES[0], ...(custom.palette || {}) },
      keywords: custom.keywords || [],
      motif: custom.motif || 'orbit',
      auto: false,
    };
  }
  const n = Math.abs(Number(year) || 0);
  const palette = FALLBACK_PALETTES[n % FALLBACK_PALETTES.length];
  const motif = FALLBACK_MOTIFS[(n * 7) % FALLBACK_MOTIFS.length];
  const g = info.topGenre || '';
  const has = info.films + info.books + (info.games || 0) > 0;
  const gamePart = info.games ? `、玩了 ${info.games} 款游戏` : '';
  return {
    auto: true,
    title: g ? `${g}之年` : `${year} 年鉴`,
    en: 'A Year in Review',
    keywords: [g, info.films ? `${info.films} 部电影` : '', info.books ? `${info.books} 本书` : '', info.games ? `${info.games} 款游戏` : ''].filter(Boolean),
    palette,
    motif,
    essay: has
      ? `这一年，你看了 ${info.films} 部电影、读了 ${info.books} 本书${gamePart}${g ? `，「${g}」出现得最多` : ''}。${info.topWork ? `最高分留给了《${info.topWork}》。` : ''}数字只是路标，真正留下来的，是那些让你停下来想了一会儿的瞬间。`
      : '这一年的页码还空着。等你看完一部电影、读完一本书，它们会自己走进来。',
  };
}

let currentTheme = null;

function summaryText(year, data) {
  const { filmItems, bookItems, gameItems, notes } = data;
  const theme = currentTheme;
  const gamePart = gameItems && gameItems.length ? `，玩了 ${gameItems.length} 款游戏` : '';
  return `我的 ${year} 文化年鉴${theme && theme.title ? ` · ${theme.title}` : ''}（Little Universe）：看过 ${filmItems.length} 部电影，读过 ${bookItems.length} 本书${gamePart}，写下 ${notes.length} 条手记。`;
}

function renderYear(year, db) {
  const data = collectYear(year);
  const { filmItems, bookItems, gameItems, notes, works } = data;
  const hasData = works.length > 0 || notes.length > 0;
  const years = availableYears(db);
  const hasGamesLib = db.contents.some((c) => c.content_type === 'game');

  const rated = works.filter(({ r }) => r.personal_rating).sort((a, b) => b.r.personal_rating - a.r.personal_rating);
  const topWork = rated[0] || null;
  const topDirectors = topCount(filmItems, ({ c }) => c.creator);
  const topAuthors = topCount(bookItems, ({ c }) => c.creator);
  const topCountries = topCount(filmItems, ({ c }) => c.country_or_region);
  const topGenres = topCount([...filmItems, ...bookItems], ({ c }) => c.genres || []);
  const topGameGenres = topCount(gameItems, ({ c }) => (c.genres || []).filter((g) => !['免费开玩', '抢先体验'].includes(g)));
  const gameHours = Math.round(gameItems.reduce((s, { r }) => s + (r.playtime_minutes || 0), 0) / 60);

  // 月份分布
  const monthWorks = new Array(12).fill(0);
  const monthNotes = new Array(12).fill(0);
  works.forEach(({ r }) => {
    const m = Number(String(workDate(r)).slice(5, 7));
    if (m >= 1 && m <= 12) monthWorks[m - 1] += 1;
  });
  notes.forEach((j) => {
    const m = Number(String(j.entry_date).slice(5, 7));
    if (m >= 1 && m <= 12) monthNotes[m - 1] += 1;
  });
  const monthTotals = monthWorks.map((n, i) => n + monthNotes[i]);
  const maxMonth = Math.max(1, ...monthTotals);
  const busiest = monthTotals.indexOf(Math.max(...monthTotals));
  const busiestMonth = monthTotals[busiest] > 0 ? `${busiest + 1} 月` : '—';

  // 标签 & 主题
  const tagCounts = new Map();
  notes.forEach((j) => (j.tags || []).forEach((t) => tagCounts.set(t, (tagCounts.get(t) || 0) + 1)));
  const topTags = Array.from(tagCounts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 14);

  // 年度句子：引用类手记 + 写过的短评
  const quotes = [];
  notes.filter((j) => j.entry_type === 'quote' && (j.body || j.title)).forEach((j) => {
    quotes.push({ text: j.body || j.title, by: `手记 · ${fmtDate(j.entry_date, 'cn')}` });
  });
  works.filter(({ r }) => r.review && r.review.trim().length >= 6).forEach(({ c, r }) => {
    quotes.push({ text: r.review.trim(), by: `《${c.title}》短评` });
  });
  const pickQuotes = quotes.slice(0, 4);

  // 与上一年比较（只有上一年也有数据时才展示）
  const prev = collectYear(year - 1);
  const prevWorks = prev.works.length;
  const prevNotes = prev.notes.length;
  const showCompare = (prevWorks + prevNotes) > 0;
  const diffW = works.length - prevWorks;
  const diffN = notes.length - prevNotes;

  const theme = resolveTheme(db, year, {
    films: filmItems.length,
    books: bookItems.length,
    games: gameItems.length,
    topGenre: topGenres.length ? topGenres[0][0] : '',
    topWork: topWork ? topWork.c.title : '',
  });
  currentTheme = theme;
  const p = theme.palette;
  const pageVars = `--yb-bg:${p.bg};--yb-ink:${p.ink};--yb-accent:${p.accent};--yb-accent2:${p.accent2}`;

  const cover = `<div class="yearbook-cover" style="${pageVars}">
    <div class="yb-pattern">${motifSVG(theme.motif)}</div>
    <div class="yb-kicker">Little Universe Yearbook · ${year}</div>
    <div class="yb-year">${year}</div>
    <div class="yb-title">${esc(theme.title)}</div>
    <div class="yb-sub">${esc(theme.en || '')}</div>
    <div class="yb-stamp">PRIVATE<br>ARCHIVE<br>${year}</div>
  </div>`;

  const preface = hasData && theme.essay ? `<div class="yb-preface" style="${pageVars}">
    <div class="yb-preface-head">
      <span class="kicker plain" style="color:var(--yb-accent2)">年度题记 · Preface</span>
      <div class="yb-kw">${(theme.keywords || []).map((k) => `<span class="tag">${esc(k)}</span>`).join('')}</div>
    </div>
    <p class="yb-essay">${esc(theme.essay)}</p>
    <div class="yb-sign">— 你的 ${year} 年文化年鉴${theme.auto ? ' · 题记由当年数据自动生成' : ''}</div>
  </div>` : '';

  const modeSwitch = `<div class="mode-switch"><a href="#/insights">数据画像</a><a href="#/yearbook" class="active" aria-current="page">年度年鉴</a></div>`;

  const selector = `<div class="year-selector" role="tablist" aria-label="选择年份">
    ${years.map((y) => `<button type="button" class="chip${y === year ? ' active' : ''}" data-action="yb-year" data-year="${y}" role="tab" aria-selected="${y === year}">${y} 年</button>`).join('')}
  </div>`;

  if (!hasData) {
    return `<div class="page yearbook-page" style="${pageVars}">
      <div class="page-head">
        <div>
          <p class="kicker">Yearbook · 年度回顾</p>
          <h1 class="page-title">一本只写给你看的<em>文化年鉴</em></h1>
          <p class="lede">每一年都有自己的一张封面、一套配色和一段题记。数据全部来自你自己的收藏与手记。</p>
        </div>
        ${modeSwitch}
      </div>
      ${selector}
      ${cover}
      <div class="empty" style="padding:34px 18px">
        <span class="empty-mark">${year}</span>
        <h3>${year} 年的年鉴还空着</h3>
        <p>年鉴只统计「带日期」的记录：在收藏详情里填上「看完 / 读完日期」，或给随手记填上日期，它们就会出现在对应的年份里。</p>
        <p style="font-size:12px;color:var(--faint)">目前档案馆里共有 ${db.contents.filter((c) => c.content_type === 'film').length} 部电影、${db.contents.filter((c) => c.content_type === 'book').length} 本书${hasGamesLib ? `、${db.contents.filter((c) => c.content_type === 'game').length} 款游戏` : ''}、${db.journal.length} 条手记。换一个年份看看，或者回到「数据画像」看全部年份的总览。</p>
        <div class="empty-actions">
          <a class="btn btn-primary btn-sm" href="#/insights">看数据画像</a>
          <a class="btn btn-line btn-sm" href="#/library">去收藏里补日期</a>
        </div>
      </div>
    </div>`;
  }

  const actionBar = `<div class="yb-actions no-print">
    <button type="button" class="btn btn-primary btn-sm" data-action="yb-share">${icon('share', 15)} 分享这一年</button>
    <button type="button" class="btn btn-line btn-sm" data-action="yb-copy">${icon('copy', 15)} 复制年度摘要</button>
    <button type="button" class="btn btn-line btn-sm" data-action="yb-print">${icon('printer', 15)} 打印 / 存为 PDF</button>
  </div>`;

  return `<div class="page yearbook-page" style="${pageVars}">
    <div class="page-head no-print">
      <div>
        <p class="kicker">Yearbook · 年度回顾</p>
        <h1 class="page-title">一本只写给你看的<em>文化年鉴</em></h1>
        <p class="lede">每一年都有自己的一张封面、一套配色和一段题记——它们由那一年的观看与阅读写成。默认私人，分享由你主动触发。</p>
      </div>
      ${modeSwitch}
    </div>
    ${selector}
    ${actionBar}
    ${cover}
    ${preface}

    <div class="yb-numbers${hasGamesLib ? ' has-games' : ''}">
      <div class="yb-num"><b>${filmItems.length}</b><span>部电影</span></div>
      <div class="yb-num"><b>${bookItems.length}</b><span>本书</span></div>
      ${hasGamesLib ? `<div class="yb-num"><b>${gameItems.length}</b><span>款游戏${gameHours ? ` · ${gameHours} 小时` : ''}</span></div>` : ''}
      <div class="yb-num"><b>${notes.length}</b><span>条手记</span></div>
    </div>

    <div class="yb-two-col">
      <section class="yb-section">
        <h3>年度之最 <small>Top of the year</small></h3>
        ${topWork ? `<div class="yb-top-work">
          <div class="cover-box cover" style="position:relative;overflow:hidden">${coverHTML(topWork.c)}</div>
          <div class="info">
            <h4>《${esc(topWork.c.title)}》</h4>
            <div class="sub">${esc([topWork.c.content_type === 'book' ? '书籍' : topWork.c.content_type === 'game' ? '游戏' : '电影', topWork.c.year, topWork.c.creator].filter(Boolean).join(' · '))}</div>
            <div style="margin-bottom:8px">${starsHTML(topWork.r.personal_rating, { lg: true })} <span class="muted" style="font-size:11.5px">我的评分 ${esc(topWork.r.personal_rating)}</span></div>
            ${topWork.r.review ? `<blockquote>${esc(topWork.r.review)}</blockquote>` : ''}
            <button type="button" class="text-btn" data-action="yb-open" data-id="${esc(topWork.c.id)}" style="margin-top:8px">打开这条收藏 →</button>
          </div>
        </div>` : '<p class="muted" style="font-size:13px">这一年还没有给作品打过分。</p>'}

        <div class="yb-pairs" style="margin-top:16px">
          ${topDirectors.length ? `<div class="yb-pair"><div class="yp-label">最常出现的导演</div><div class="yp-value">${esc(topDirectors[0][0])}</div><div class="yp-sub">${topDirectors[0][1]} 部${topDirectors[1] ? ` · 其次是 ${esc(topDirectors[1][0])}` : ''}</div></div>` : ''}
          ${topAuthors.length ? `<div class="yb-pair"><div class="yp-label">最常读的作者</div><div class="yp-value">${esc(topAuthors[0][0])}</div><div class="yp-sub">${topAuthors[0][1]} 本</div></div>` : ''}
          ${topCountries.length ? `<div class="yb-pair"><div class="yp-label">最常出现的国家 / 地区</div><div class="yp-value">${esc(topCountries[0][0])}</div><div class="yp-sub">${topCountries[0][1]} 部</div></div>` : ''}
          ${topGenres.length ? `<div class="yb-pair"><div class="yp-label">最偏爱的类型</div><div class="yp-value">${esc(topGenres.slice(0, 2).map(([g]) => g).join(' / '))}</div><div class="yp-sub">${topGenres.slice(0, 3).map(([g, n]) => `${g} ${n}`).join(' · ')}</div></div>` : ''}
          ${topGameGenres.length ? `<div class="yb-pair"><div class="yp-label">最常玩的游戏类型</div><div class="yp-value">${esc(topGameGenres.slice(0, 2).map(([g]) => g).join(' / '))}</div><div class="yp-sub">${topGameGenres.slice(0, 3).map(([g, n]) => `${g} ${n}`).join(' · ')}</div></div>` : ''}
          <div class="yb-pair"><div class="yp-label">最活跃的月份</div><div class="yp-value">${busiestMonth}</div><div class="yp-sub">${monthTotals[busiest] || 0} 条观看 / 阅读 / 手记</div></div>
          ${showCompare ? `<div class="yb-pair"><div class="yp-label">和 ${year - 1} 年相比</div><div class="yp-value">${diffW >= 0 ? `＋${diffW}` : diffW} 部 · ${diffN >= 0 ? `＋${diffN}` : diffN} 条</div><div class="yp-sub">作品与手记的变化</div></div>` : ''}
        </div>
      </section>

      <section class="yb-section">
        <h3>时间分布 <small>Through the year</small></h3>
        <div class="bars" role="img" aria-label="每月作品与手记数量柱状图">
          ${MONTHS.map((m, i) => {
            const w = monthWorks[i]; const n = monthNotes[i];
            const hw = Math.round((w / maxMonth) * 76);
            const hn = Math.round((n / maxMonth) * 76);
            return `<div class="bar-col">
              ${n ? `<div class="bar b2" style="height:${Math.max(2, hn)}px" title="${m} 手记 ${n} 条"></div>` : ''}
              ${w ? `<div class="bar" style="height:${Math.max(2, hw)}px" title="${m} 作品 ${w} 部"></div>` : ''}
              ${!w && !n ? '<div class="bar" style="height:2px;opacity:.15"></div>' : ''}
              <div class="bar-m">${i + 1}</div>
            </div>`;
          }).join('')}
        </div>
        <div class="bar-legend"><span><i></i>看完 / 读完的作品</span><span><i class="b2"></i>手记</span></div>
      </section>
    </div>

    ${works.length ? `<section class="yb-section">
      <h3>年度收藏拼贴 <small>${works.length} works</small></h3>
      <div class="collage">${works.slice(0, 24).map(({ c }) => `<a href="#/library?tab=${c.content_type === 'book' ? 'book' : c.content_type === 'game' ? 'game' : 'film'}" data-action="yb-open" data-id="${esc(c.id)}" title="${esc(c.title)}" aria-label="${esc(c.title)}"><span class="cover-box" style="display:block;width:100%;height:100%;position:relative;overflow:hidden">${coverHTML(c)}</span></a>`).join('')}</div>
      ${works.length > 24 ? `<p class="muted" style="font-size:11.5px;margin-top:8px;text-align:center">仅展示前 24 部，共 ${works.length} 部</p>` : ''}
    </section>` : ''}

    ${(topTags.length || topGenres.length) ? `<section class="yb-section">
      <h3>关键词与标签 <small>Words of the year</small></h3>
      <div style="display:flex;gap:6px;flex-wrap:wrap">
        ${topTags.map(([t, n], i) => `<span class="tag ${tagColor(t)}" style="font-size:${i < 3 ? 14 : 12}px;padding:${i < 3 ? '3px 10px' : '2px 8px'}">${esc(t)}${n > 1 ? ` ×${n}` : ''}</span>`).join('')}
        ${topGenres.slice(0, topTags.length ? 8 : 14).map(([g, n], i) => `<span class="tag ${tagColor(g)}" style="font-size:${!topTags.length && i < 3 ? 14 : 12}px;padding:${!topTags.length && i < 3 ? '3px 10px' : '2px 8px'}">${esc(g)}${n > 1 ? ` ×${n}` : ''}</span>`).join('')}
      </div>
      ${!topTags.length ? '<p class="muted" style="font-size:11.5px;margin-top:8px">今年还没有带标签的手记，这里先列出你看过的作品里最常出现的类型；写手记时加上标签，它们也会出现在这里。</p>' : ''}
    </section>` : ''}

    ${pickQuotes.length ? `<section class="yb-section">
      <h3>留给这一年的话 <small>Lines that stayed</small></h3>
      <div class="quote-list">
        ${pickQuotes.map((q) => `<div class="quote-item"><p>${esc(q.text)}</p><span>${esc(q.by)}</span></div>`).join('')}
      </div>
    </section>` : ''}

    <div class="storage-note">${icon('lock', 14)}<span>年鉴由本机数据实时计算，只统计带日期的观看 / 阅读 / 游戏记录与手记（游戏按评测 / 游玩日期计入）；分享或打印只有你主动点击时才会发生。</span></div>
  </div>`;
}

export function title() {
  return '年度回顾';
}

export function render() {
  const db = getDB();
  const years = availableYears(db);
  if (!selectedYear || !years.includes(selectedYear)) selectedYear = new Date().getFullYear();
  return renderYear(selectedYear, db);
}

export function mount(root) {
  const page = root.querySelector('.page');
  if (!page) return;
  page.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const action = el.dataset.action;
    if (action === 'yb-year') {
      selectedYear = Number(el.dataset.year);
      window.scrollTo({ top: 0, behavior: 'auto' });
      // 直接整页重绘
      import('../app.js').then((m) => m.refreshPage({ scroll: false }));
      return;
    }
    if (action === 'yb-open') {
      e.preventDefault();
      openContentDetail(el.dataset.id);
      return;
    }
    if (action === 'yb-copy') {
      const text = summaryText(selectedYear, collectYear(selectedYear));
      const done = () => toast('年度摘要已复制，可以粘贴到任何地方');
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text, done));
      } else fallbackCopy(text, done);
      return;
    }
    if (action === 'yb-share') {
      const text = summaryText(selectedYear, collectYear(selectedYear));
      if (navigator.share) {
        navigator.share({ title: `我的 ${selectedYear} 文化年鉴 · Little Universe`, text }).catch(() => { /* 用户取消 */ });
      } else {
        fallbackCopy(text, () => toast('当前浏览器不支持系统分享，摘要已复制，可自行粘贴分享'));
      }
      return;
    }
    if (action === 'yb-print') {
      window.print();
    }
  });
}

function fallbackCopy(text, done) {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    if (typeof done === 'function') done();
  } catch {
    toast('复制失败，请手动选择文字复制', { icon: 'info' });
  }
}
