// Little Universe · 年度回顾：一本只写给你看的个人文化年鉴（详细可视化报告）
// 统计范围：这一年「看过 / 读过 / 玩过」+ 新加入「想看 / 想读 / 想玩」+ 这一年写下的短评

import { getDB, getRecordForContent } from '../store.js';
import { esc, icon, toast, yearOf, fmtDate } from '../ui.js';
import { coverHTML, starsHTML, tagColor } from '../views.js';
import { openContentDetail } from '../features/content.js';

let selectedYear = null;
let currentSummary = '';

const MONTHS = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'];

function availableYears(db) {
  const nowY = new Date().getFullYear();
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

/* ------------------------------------------------------------------ */
/* 数据收集：看过/读过/玩过 + 想看/想读/想玩 + 短评                       */
/* ------------------------------------------------------------------ */

function collectYear(year) {
  const db = getDB();
  const filmItems = [];
  const bookItems = [];
  const gameItems = [];
  const wantFilms = [];
  const wantBooks = [];
  const wantGames = [];
  db.contents.forEach((c) => {
    const r = getRecordForContent(c.id) || {};
    if (c.content_type === 'film') {
      if (r.status === 'watched') { if (yearOf(workDate(r)) === year) filmItems.push({ c, r }); }
      else if (r.status === 'want_to_watch') { if (yearOf(r.marked_at) === year) wantFilms.push({ c, r }); }
    } else if (c.content_type === 'book') {
      if (r.status === 'read' || r.status === 'reading' || r.status === 'paused') { if (yearOf(workDate(r)) === year) bookItems.push({ c, r }); }
      else if (r.status === 'want_to_read') { if (yearOf(r.marked_at) === year) wantBooks.push({ c, r }); }
    } else if (c.content_type === 'game') {
      if (r.status === 'played' || r.status === 'playing' || r.status === 'paused') { if (yearOf(workDate(r)) === year) gameItems.push({ c, r }); }
      else if (r.status === 'want_to_play') { if (yearOf(r.marked_at) === year) wantGames.push({ c, r }); }
    }
  });
  const notes = db.journal.filter((j) => yearOf(j.entry_date) === year)
    .sort((a, b) => String(a.entry_date).localeCompare(String(b.entry_date)));

  return { filmItems, bookItems, gameItems, wantFilms, wantBooks, wantGames, notes, works: [...filmItems, ...bookItems, ...gameItems] };
}

/* ------------------------------------------------------------------ */
/* 小工具                                                              */
/* ------------------------------------------------------------------ */

const pct = (n, total) => (total ? Math.round((n / total) * 100) : 0);
const f1 = (n) => (Math.round(n * 10) / 10).toFixed(1);
function fmtHours(min) {
  const h = (min || 0) / 60;
  if (!h) return '0';
  return h >= 100 ? String(Math.round(h)) : String(Math.round(h * 10) / 10);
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

function topMulti(items, keyFn) {
  return topCount(items, (it) => (keyFn(it) || []).filter(Boolean));
}

const splitDirectors = (c) => Array.from(new Set(String(c.creator || '').split(/\s*[\/、,，]\s*/).map((s) => s.replace(/^\[[^\]]+\]\s*/, '').replace(/\s*等$/, '').trim()).filter(Boolean)));
const firstAuthor = (c) => String(c.creator || '').split(/\s*[\/、,，]\s*/)[0].replace(/^\[[^\]]+\]\s*/, '').replace(/\s*等$/, '').trim();
const splitDevs = (c) => Array.from(new Set(String(c.creator || '').split(/\s*\/\s*/).map((s) => s.trim()).filter(Boolean)));
const splitCountries = (c) => String(c.country_or_region || '').split(/\s*\/\s*/).map((s) => s.trim()).filter(Boolean);
const monthOf = (d) => { const m = Number(String(d || '').slice(5, 7)); return m >= 1 && m <= 12 ? m : 0; };

function avgRating(items) {
  const rs = items.map(({ r }) => r.personal_rating).filter(Boolean);
  return rs.length ? { avg: rs.reduce((a, b) => a + b, 0) / rs.length, n: rs.length } : { avg: 0, n: 0 };
}

function ybBars(rows, { color = 'red', unit = '', max = 0, total = 0, empty = '暂无数据' } = {}) {
  if (!rows.length) return `<p class="yb-empty-line">${esc(empty)}</p>`;
  const top = max || Math.max(1, ...rows.map((r) => r[1]));
  return `<div class="yb-bars">${rows.map(([label, value, extra]) => {
    const w = Math.max(3, Math.round((value / top) * 100));
    return `<div class="yb-bar-row"><span class="yb-bar-label" title="${esc(label)}">${esc(label)}</span><span class="yb-bar-track"><i class="yb-bar-fill ${color}" style="width:${w}%"></i></span><span class="yb-bar-val">${esc(String(value))}${esc(unit)}${extra ? `<small> ${esc(extra)}</small>` : ''}${total ? `<small> ${pct(value, total)}%</small>` : ''}</span></div>`;
  }).join('')}</div>`;
}

/* 年度短评词云（2–4 字 n-gram，与数据画像同一套停用词） */
const WORD_STOP = new Set(('电影 一部 这个 那个 什么 没有 就是 还是 真的 一个 但是 不过 虽然 因为 所以 感觉 觉得 非常 比较 有点 很多 不是 可以 这样 这种 其实 已经 自己 我们 他们 知道 看到 时候 最后 整个 部分 地方 方式 故事 片子 影片 作品 导演 演员 角色 主角 镜头 画面 剧情 内容 结尾 开头 前半 后半 一段 一些 一点 这些 那些 所有 更多 太多 好多 而且 只是 只有 还要 真是 实在 确实 当然 应该 可能 甚至 尤其 特别 十分 完全 几乎 大概 也许 或者 然后 于是 由于 关于 对于 为了 通过 根据 按照 作为 成为 像是 好像 仿佛 似乎 的确 的时候 好的 看的 样的 人的 让人 来说 第一 总体 怎么 真的很 好了 这样的 看了 算是 每个 一直 这部 那部 喜欢 好看 有意思 可爱 精彩 不错 不少 以为 希望 需要 不能 不会 不要 如果 的话 一样 后来 开始 终于 居然 竟然 简直 好像 果然 毕竟 到底 究竟 无论 不管 即使 哪怕 只要 除非 除了 至于 因此 接着 首先 其次 另外 此外 同时 与此同时 游戏 玩过 通关 流程 时候 有点 好玩 推荐 设计 系统 机制 部分').split(/\s+/));

function extractWords(reviews, minCount = 4) {
  const ngrams = new Map();
  for (const text of reviews) {
    if (!text || text.length < 10) continue;
    const clean = String(text).replace(/[^\u4e00-\u9fff]+/g, ' ').trim();
    if (!clean) continue;
    clean.split(/\s+/).forEach((seg) => {
      if (seg.length < 2) return;
      for (const n of [2, 3, 4]) {
        for (let i = 0; i + n <= seg.length; i += 1) {
          const w = seg.slice(i, i + n);
          if (WORD_STOP.has(w)) continue;
          if (n === 2 && /^[的了是在有和与就都也很不我你他她它这那一说着过地得之而]/.test(w)) continue;
          ngrams.set(w, (ngrams.get(w) || 0) + 1);
        }
      }
    });
  }
  const sorted = Array.from(ngrams.entries()).filter(([, n]) => n >= minCount).sort((a, b) => b[1] - a[1]);
  const picked = [];
  for (const [w, n] of sorted) {
    if (picked.some(([pw]) => pw.includes(w) && pw.length > w.length)) continue;
    picked.push([w, n]);
    if (picked.length >= 70) break;
  }
  const cleaned = picked.filter(([w, n]) => !picked.some(([w2, n2]) => w2 !== w && w2.includes(w) && n2 >= n * 0.8));
  return cleaned.slice(0, 24);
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
  const theme = currentTheme;
  if (currentSummary) return currentSummary;
  const { filmItems, bookItems, gameItems, notes } = data;
  const gamePart = gameItems && gameItems.length ? `，玩了 ${gameItems.length} 款游戏` : '';
  return `我的 ${year} 文化年鉴${theme && theme.title ? ` · ${theme.title}` : ''}（Little Universe）：看过 ${filmItems.length} 部电影，读过 ${bookItems.length} 本书${gamePart}，写下 ${notes.length} 条手记。`;
}

/* ------------------------------------------------------------------ */
/* 页面渲染                                                            */
/* ------------------------------------------------------------------ */

function renderYear(year, db) {
  const data = collectYear(year);
  const { filmItems, bookItems, gameItems, wantFilms, wantBooks, wantGames, notes, works } = data;
  const hasData = works.length > 0 || notes.length > 0 || wantFilms.length > 0 || wantBooks.length > 0 || wantGames.length > 0;
  const years = availableYears(db);
  const hasGamesLib = db.contents.some((c) => c.content_type === 'game');

  /* ---------- 基础统计 ---------- */
  const ratedWorks = works.filter(({ r }) => r.personal_rating).sort((a, b) => b.r.personal_rating - a.r.personal_rating);
  const topWork = ratedWorks[0] || null;
  const fiveStars = ratedWorks.filter(({ r }) => r.personal_rating >= 4.5);
  const avgFilm = avgRating(filmItems);
  const avgBook = avgRating(bookItems);
  const avgGame = avgRating(gameItems);

  const topDirectors = topCount(filmItems, ({ c }) => splitDirectors(c));
  const topAuthors = topCount(bookItems, ({ c }) => firstAuthor(c));
  const topCountries = topCount(filmItems, ({ c }) => splitCountries(c));
  const topGenres = topCount([...filmItems, ...bookItems], ({ c }) => c.genres || []);
  const topGameGenres = topCount(gameItems, ({ c }) => (c.genres || []).filter((g) => !['免费开玩', '抢先体验'].includes(g)));
  const topFilmGenres = topMulti(filmItems, ({ c }) => c.genres || []);
  const topDevelopers = topCount(gameItems, ({ c }) => splitDevs(c));

  /* ---------- 月份 ---------- */
  const mFilm = new Array(12).fill(0); const mBook = new Array(12).fill(0); const mGame = new Array(12).fill(0); const mNote = new Array(12).fill(0);
  const mWantF = new Array(12).fill(0); const mWantB = new Array(12).fill(0); const mWantG = new Array(12).fill(0);
  filmItems.forEach(({ r }) => { const m = monthOf(workDate(r)); if (m) mFilm[m - 1] += 1; });
  bookItems.forEach(({ r }) => { const m = monthOf(workDate(r)); if (m) mBook[m - 1] += 1; });
  gameItems.forEach(({ r }) => { const m = monthOf(workDate(r)); if (m) mGame[m - 1] += 1; });
  notes.forEach((j) => { const m = monthOf(j.entry_date); if (m) mNote[m - 1] += 1; });
  wantFilms.forEach(({ r }) => { const m = monthOf(r.marked_at); if (m) mWantF[m - 1] += 1; });
  wantBooks.forEach(({ r }) => { const m = monthOf(r.marked_at); if (m) mWantB[m - 1] += 1; });
  wantGames.forEach(({ r }) => { const m = monthOf(r.marked_at); if (m) mWantG[m - 1] += 1; });
  const monthWorkTotals = MONTHS.map((_, i) => mFilm[i] + mBook[i] + mGame[i]);
  const monthAllTotals = MONTHS.map((_, i) => mFilm[i] + mBook[i] + mGame[i] + mNote[i]);
  const monthWantTotals = MONTHS.map((_, i) => mWantF[i] + mWantB[i] + mWantG[i]);
  const maxWorkMonth = Math.max(1, ...monthWorkTotals);
  const maxAllMonth = Math.max(1, ...monthAllTotals);
  const maxWantMonth = Math.max(1, ...monthWantTotals);
  const busiestIdx = monthAllTotals.indexOf(Math.max(...monthAllTotals));
  const quietIdx = monthAllTotals.indexOf(Math.min(...monthAllTotals));
  const wantBusiestIdx = monthWantTotals.indexOf(Math.max(...monthWantTotals));
  const hasAnyWant = wantFilms.length + wantBooks.length + wantGames.length > 0;
  const busiestMonth = monthAllTotals[busiestIdx] > 0 ? `${busiestIdx + 1} 月` : '—';

  /* ---------- 国家 / 年代 / 老片 ---------- */
  const countryTotal = topCountries.reduce((s, x) => s + x[1], 0);
  const decadeMap = new Map();
  filmItems.forEach(({ c }) => { if (c.year) { const k = Math.floor(c.year / 10) * 10; decadeMap.set(k, (decadeMap.get(k) || 0) + 1); } });
  const decades = Array.from(decadeMap.entries()).sort((a, b) => a[0] - b[0]);
  const maxDecade = Math.max(1, ...decades.map((x) => x[1]));
  const filmYears = filmItems.map(({ c }) => c.year).filter(Boolean).sort((a, b) => a - b);
  const oldestFilm = filmItems.filter(({ c }) => c.year).sort((a, b) => a.c.year - b.c.year)[0] || null;
  const newestFilm = filmItems.filter(({ c }) => c.year).sort((a, b) => b.c.year - a.c.year)[0] || null;
  const avgFilmYear = filmYears.length ? Math.round(filmYears.reduce((a, b) => a + b, 0) / filmYears.length) : 0;
  const pre2000 = filmItems.filter(({ c }) => c.year && c.year < 2000).length;

  /* ---------- 新遇见的人 / 地方（对比全部历史） ---------- */
  const firstDirectorYear = new Map();
  const firstCountryYear = new Map();
  const firstAuthorYear = new Map();
  db.contents.forEach((c) => {
    const r = getRecordForContent(c.id) || {};
    if (c.content_type === 'film' && r.status === 'watched') {
      const y = yearOf(workDate(r)); if (!y) return;
      splitDirectors(c).forEach((d) => { if (!firstDirectorYear.has(d) || y < firstDirectorYear.get(d)) firstDirectorYear.set(d, y); });
      splitCountries(c).forEach((x) => { if (!firstCountryYear.has(x) || y < firstCountryYear.get(x)) firstCountryYear.set(x, y); });
    } else if (c.content_type === 'book' && ['read', 'reading', 'paused'].includes(r.status)) {
      const y = yearOf(workDate(r)); if (!y) return;
      const a = firstAuthor(c);
      if (a && (!firstAuthorYear.has(a) || y < firstAuthorYear.get(a))) firstAuthorYear.set(a, y);
    }
  });
  const newDirectors = topDirectors.filter(([name]) => firstDirectorYear.get(name) === year);
  const newCountries = Array.from(firstCountryYear.entries()).filter(([, y]) => y === year).map(([k]) => k);
  const newAuthors = topAuthors.filter(([name]) => firstAuthorYear.get(name) === year);

  /* ---------- 游戏 ---------- */
  const gameMinutes = gameItems.reduce((s, { r }) => s + (r.playtime_minutes || 0), 0);
  const topGames = gameItems.filter(({ r }) => r.playtime_minutes)
    .sort((a, b) => (b.r.playtime_minutes || 0) - (a.r.playtime_minutes || 0)).slice(0, 8)
    .map(({ c, r }) => [c.title, Math.round((r.playtime_minutes / 6)) / 10]);
  const gameReviewed = gameItems.filter(({ r }) => (r.review || '').trim());
  const gameRec = gameReviewed.filter(({ r }) => r.extra && r.extra.steam_recommended === true).length;
  const gameNotRec = gameReviewed.filter(({ r }) => r.extra && r.extra.steam_recommended === false).length;
  const gameRecent = gameItems.filter(({ r }) => r.status === 'playing');

  /* ---------- 想看 / 想读 / 想玩 ---------- */
  const wantTotal = wantFilms.length + wantBooks.length + wantGames.length;
  const wantGenres = topMulti(wantFilms, ({ c }) => c.genres || []).slice(0, 6);
  const wantCountries = topCount(wantFilms, ({ c }) => splitCountries(c)).slice(0, 6);
  const wantDecades = topCount(wantFilms, ({ c }) => (c.year ? `${Math.floor(c.year / 10) * 10}s` : '')).sort((a, b) => parseInt(a[0], 10) - parseInt(b[0], 10));
  const wantGenreTotal = wantGenres.reduce((s, x) => s + x[1], 0);
  const wantCountryTotal = wantCountries.reduce((s, x) => s + x[1], 0);
  const dbWantFilms = db.contents.filter((c) => c.content_type === 'film' && (getRecordForContent(c.id) || {}).status === 'want_to_watch');
  const oldestPending = dbWantFilms.filter((c) => (getRecordForContent(c.id) || {}).marked_at)
    .sort((a, b) => String((getRecordForContent(a.id) || {}).marked_at).localeCompare(String((getRecordForContent(b.id) || {}).marked_at)))[0] || null;
  const oldestPendingRec = oldestPending ? (getRecordForContent(oldestPending.id) || {}) : null;
  const oldestPendingYears = oldestPendingRec ? Math.max(0, Math.round((Date.now() - new Date(oldestPendingRec.marked_at).getTime()) / (365.25 * 86400000))) : 0;

  /* ---------- 短评词云 ---------- */
  const yearReviews = works.map(({ r }) => (r.review || '').trim()).filter((t) => t.length >= 8);
  const words = extractWords(yearReviews, yearReviews.length > 40 ? 5 : 2);
  const maxWord = Math.max(1, ...words.map((w) => w[1]));

  /* ---------- 与往年对比 & 历史排名 ---------- */
  const yearCounts = {}; // year -> { films, books, games }
  db.contents.forEach((c) => {
    const r = getRecordForContent(c.id) || {};
    let y = 0;
    if (c.content_type === 'film' && r.status === 'watched') y = yearOf(workDate(r));
    else if (c.content_type === 'book' && ['read', 'reading', 'paused'].includes(r.status)) y = yearOf(workDate(r));
    else if (c.content_type === 'game' && ['played', 'playing', 'paused'].includes(r.status)) y = yearOf(workDate(r));
    if (!y) return;
    if (!yearCounts[y]) yearCounts[y] = { films: 0, books: 0, games: 0 };
    if (c.content_type === 'film') yearCounts[y].films += 1;
    else if (c.content_type === 'book') yearCounts[y].books += 1;
    else yearCounts[y].games += 1;
  });
  const prev = yearCounts[year - 1] || { films: 0, books: 0, games: 0 };
  const rankOf = (key) => {
    const list = Object.entries(yearCounts).map(([y, v]) => [Number(y), v[key]]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
    const idx = list.findIndex(([y]) => y === year);
    return { rank: idx >= 0 ? idx + 1 : 0, total: list.length, top: list[0] || null };
  };
  const rankFilms = rankOf('films');
  const rankBooks = rankOf('books');
  const rankGames = rankOf('games');
  const last5 = (key) => {
    const vals = [];
    for (let y = year - 4; y <= year - 1; y += 1) if (yearCounts[y]) vals.push(yearCounts[y][key]);
    return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
  };
  const yearsRecorded = Object.keys(yearCounts).map(Number).filter((y) => y <= year).sort();
  const nthYear = yearsRecorded.indexOf(year) >= 0 ? yearsRecorded.indexOf(year) + 1 : yearsRecorded.length;

  /* ---------- 年度句子 ---------- */
  const quotes = [];
  notes.filter((j) => j.entry_type === 'quote' && (j.body || j.title)).forEach((j) => {
    quotes.push({ text: j.body || j.title, by: `手记 · ${fmtDate(j.entry_date, 'cn')}` });
  });
  works.filter(({ r }) => r.review && r.review.trim().length >= 6).forEach(({ c, r }) => {
    quotes.push({ text: r.review.trim(), by: `《${c.title}》短评` });
  });
  const pickQuotes = quotes.slice(0, 6);

  /* ---------- 年度拼贴：高分优先，最多 24 张 ---------- */
  const collageWorks = works.slice().sort((a, b) => (b.r.personal_rating || 0) - (a.r.personal_rating || 0) || String(workDate(b.r)).localeCompare(String(workDate(a.r))));

  /* ---------- 主题 ---------- */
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

  /* ---------- 分享摘要 ---------- */
  currentSummary = [
    `我的 ${year} 文化年鉴${theme && theme.title ? ` · ${theme.title}` : ''}（Little Universe）`,
    `看过 ${filmItems.length} 部电影、读过 ${bookItems.length} 本书${hasGamesLib ? `、玩过 ${gameItems.length} 款游戏` : ''}，写下 ${notes.length} 条短评`,
    hasAnyWant ? `新加入想看 ${wantFilms.length} 部、想读 ${wantBooks.length} 本${wantGames.length ? `、想玩 ${wantGames.length} 款` : ''}` : '',
    topWork ? `年度之最《${topWork.c.title}》（${topWork.r.personal_rating} 星）` : '',
    topDirectors[0] ? `最常看的导演 ${topDirectors[0][0]}（${topDirectors[0][1]} 部）` : '',
    gameMinutes ? `游戏累计 ${fmtHours(gameMinutes)} 小时` : '',
  ].filter(Boolean).join('；') + '。';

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

  /* ---------- 01 年度总览 ---------- */
  const totalRecords = filmItems.length + bookItems.length + gameItems.length + wantFilms.length + wantBooks.length + wantGames.length + notes.length;
  const highlightItems = [];
  if (monthAllTotals[busiestIdx] > 0) highlightItems.push({ k: '最活跃的月份', v: `${busiestIdx + 1} 月`, s: `${monthAllTotals[busiestIdx]} 条记录` });
  if (avgFilmYear) highlightItems.push({ k: '观影平均年代', v: `${avgFilmYear} 年`, s: oldestFilm && newestFilm ? `最老 ${oldestFilm.c.year} · 最新 ${newestFilm.c.year}` : '' });
  if (newDirectors.length) highlightItems.push({ k: '今年新遇见的导演', v: `${newDirectors.length} 位`, s: newDirectors.slice(0, 3).map(([n]) => n).join('、') });
  if (gameMinutes) highlightItems.push({ k: '今年玩过的游戏累计时长', v: `${fmtHours(gameMinutes)} 小时`, s: `${gameItems.length} 款游戏` });
  if (wantTotal) highlightItems.push({ k: '今年新加入的待看 / 待玩', v: `${wantTotal} 条`, s: `想看 ${wantFilms.length} · 想读 ${wantBooks.length}${wantGames.length ? ` · 想玩 ${wantGames.length}` : ''}` });
  if (avgFilm.n) highlightItems.push({ k: '今年电影均分', v: `${f1(avgFilm.avg)} 分`, s: `${avgFilm.n} 部打分` });

  const overviewHTML = `<section class="yb-section yb-overview">
    <h3>年度总览 <small>${year} in numbers</small></h3>
    <p class="yb-overview-line">这一年，你一共留下 <b>${totalRecords}</b> 条带日期的记录：看过 <b>${filmItems.length}</b> 部电影、读过 <b>${bookItems.length}</b> 本书${hasGamesLib ? `、玩过 <b>${gameItems.length}</b> 款游戏` : ''}；新加入想看 <b>${wantFilms.length}</b> 部、想读 <b>${wantBooks.length}</b> 本${wantGames.length ? `、想玩 <b>${wantGames.length}</b> 款` : ''}；写下 <b>${notes.length}</b> 条短评。这是你记录的第 <b>${nthYear}</b> 年。</p>
    ${highlightItems.length ? `<div class="yb-highlights">${highlightItems.map((h) => `<div class="yb-highlight"><span class="ybh-k">${esc(h.k)}</span><b class="ybh-v">${esc(h.v)}</b>${h.s ? `<small class="ybh-s">${esc(h.s)}</small>` : ''}</div>`).join('')}</div>` : ''}
  </section>`;

  /* ---------- 02 一年的节奏 ---------- */
  const monthStack = (series, colors, totals, max, tips) => `<div class="yb-monthbars">${MONTHS.map((m, i) => {
    const segs = series.map((s, k) => (s[i] ? `<i class="yb-mb-seg" style="height:${Math.max(3, Math.round((s[i] / max) * 82))}px;background:${colors[k]}" title="${m} ${tips[k]} ${s[i]}"></i>` : '')).join('');
    return `<div class="yb-mb-col" title="${m}：${tips.map((t, k) => `${t} ${series[k][i] || 0}`).join('，')}"><div class="yb-mb-stack">${segs || '<i class="yb-mb-zero"></i>'}</div><span class="yb-mb-count">${totals[i] || ''}</span><span class="yb-mb-label">${i + 1}</span></div>`;
  }).join('')}</div>`;

  const rhythmHTML = `<section class="yb-section yb-rhythm">
    <h3>一年的节奏 <small>Through the year</small></h3>
    <div class="yb-subhead">每月看完 / 读完 / 玩完 <small>按「看完 / 读完 / 玩完」日期 · 共 ${filmItems.length + bookItems.length + gameItems.length} 部（柱图不含短评）</small></div>
    ${monthStack([mFilm, mBook, mGame], ['var(--red)', 'var(--mustard)', 'var(--sage)'], monthWorkTotals, maxWorkMonth, ['电影', '书', '游戏'])}
    <div class="yb-legend"><span><i style="background:var(--red)"></i>电影</span><span><i style="background:var(--mustard)"></i>书</span><span><i style="background:var(--sage)"></i>游戏</span></div>
    <p class="yb-insight-line">${monthAllTotals[busiestIdx] > 0 ? `最活跃的是 <b>${busiestIdx + 1} 月</b>：电影 ${mFilm[busiestIdx]} · 书 ${mBook[busiestIdx]} · 游戏 ${mGame[busiestIdx]} · 短评 ${mNote[busiestIdx]}（共 ${monthAllTotals[busiestIdx]} 条记录），最安静的是 <b>${quietIdx + 1} 月</b>（${monthAllTotals[quietIdx]} 条）。` : ''}${hasAnyWant ? ` 短评写得最多的是 ${mNote.indexOf(Math.max(...mNote)) + 1} 月（${Math.max(...mNote)} 条）。` : ''}</p>
    ${hasAnyWant ? `<div class="yb-subhead" style="margin-top:16px">每月新加入「想看 / 想读 / 想玩」 <small>按标记日期 · 共 ${wantTotal} 条</small></div>
    ${monthStack([mWantF, mWantB, mWantG], ['var(--blue)', 'var(--plum)', '#B65A3C'], monthWantTotals, maxWantMonth, ['想看', '想读', '想玩'])}
    <div class="yb-legend"><span><i style="background:var(--blue)"></i>想看（电影）</span><span><i style="background:var(--plum)"></i>想读（书）</span><span><i style="background:#B65A3C"></i>想玩（游戏）</span></div>
    <p class="yb-insight-line">${monthWantTotals[wantBusiestIdx] > 0 ? `最「贪心」的是 <b>${wantBusiestIdx + 1} 月</b>——一口气往清单里加了 ${monthWantTotals[wantBusiestIdx]} 条${mWantF[wantBusiestIdx] ? `（其中想看 ${mWantF[wantBusiestIdx]} 部）` : ''}。` : ''}</p>` : ''}
  </section>`;

  /* ---------- 03 年度之最 · 五星 · 评分 ---------- */
  const distFilms = [0, 0, 0, 0, 0]; const distBooks = [0, 0, 0, 0, 0];
  filmItems.forEach(({ r }) => { if (r.personal_rating) distFilms[Math.min(5, Math.max(1, Math.round(r.personal_rating))) - 1] += 1; });
  bookItems.forEach(({ r }) => { if (r.personal_rating) distBooks[Math.min(5, Math.max(1, Math.round(r.personal_rating))) - 1] += 1; });
  const maxRate = Math.max(1, ...distFilms, ...distBooks);
  const ratingRows = [5, 4, 3, 2, 1].map((star) => {
    const fi = distFilms[star - 1]; const bi = distBooks[star - 1];
    return `<div class="yb-rate-row"><span class="yb-rate-star">${'★'.repeat(star)}<i>${'★'.repeat(5 - star)}</i></span><span class="yb-rate-tracks"><span class="yb-rate-track"><i class="yb-rate-fill films" style="width:${Math.round((fi / maxRate) * 100)}%"></i></span><span class="yb-rate-track"><i class="yb-rate-fill books" style="width:${Math.round((bi / maxRate) * 100)}%"></i></span></span><span class="yb-rate-num">${fi || '·'} <small>/</small> ${bi || '·'}</span></div>`;
  }).join('');
  const fiveWall = fiveStars.slice(0, 12).map(({ c, r }) => `<button type="button" class="yb-five" data-action="yb-open" data-id="${esc(c.id)}" title="《${esc(c.title)}》 · ${esc(c.content_type === 'book' ? '书' : c.content_type === 'game' ? '游戏' : '电影')} · ${esc(r.personal_rating)} 星">
      <span class="yb-five-cover cover-box">${coverHTML(c)}</span>
      <span class="yb-five-title">${esc(c.title)}</span>
      <span class="yb-five-sub">${c.content_type === 'book' ? '书' : c.content_type === 'game' ? '游戏' : '电影'} · ${esc(r.personal_rating)}★</span>
    </button>`).join('');

  const topHTML = `<section class="yb-section yb-top">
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

    ${fiveStars.length ? `<div class="yb-subhead" style="margin-top:16px">今年打满分的作品 <small>${fiveStars.length} 部${fiveStars.length > 12 ? ' · 展示前 12 部' : ''}</small></div>
    <div class="yb-fives">${fiveWall}</div>` : ''}

    <div class="yb-two-col" style="margin-top:16px">
      <div>
        <div class="yb-subhead">今年评分分布 <small>电影 / 书</small></div>
        ${(avgFilm.n || avgBook.n) ? `<div class="yb-rate-head"><span></span><span><i class="lg films"></i>电影 ${avgFilm.n} 部 · 均分 ${f1(avgFilm.avg)}</span><span><i class="lg books"></i>书 ${avgBook.n} 本 · 均分 ${f1(avgBook.avg)}</span><span></span></div>${ratingRows}` : '<p class="yb-empty-line">这一年还没有打分。</p>'}
      </div>
      <div>
        <div class="yb-subhead">今年的几个数字 <small>导演 · 作者 · 国家 · 类型</small></div>
        <div class="yb-pairs yb-pairs-tight">
          ${topDirectors.length ? `<div class="yb-pair"><div class="yp-label">最常出现的导演</div><div class="yp-value">${esc(topDirectors[0][0])}</div><div class="yp-sub">${topDirectors[0][1]} 部${topDirectors[1] ? ` · 其次是 ${esc(topDirectors[1][0])}` : ''}</div></div>` : ''}
          ${topAuthors.length ? `<div class="yb-pair"><div class="yp-label">最常读的作者</div><div class="yp-value">${esc(topAuthors[0][0])}</div><div class="yp-sub">${topAuthors[0][1]} 本</div></div>` : ''}
          ${topCountries.length ? `<div class="yb-pair"><div class="yp-label">最常出现的国家 / 地区</div><div class="yp-value">${esc(topCountries[0][0])}</div><div class="yp-sub">${topCountries[0][1]} 部</div></div>` : ''}
          ${topGenres.length ? `<div class="yb-pair"><div class="yp-label">最偏爱的类型</div><div class="yp-value">${esc(topGenres.slice(0, 2).map(([g]) => g).join(' / '))}</div><div class="yp-sub">${topGenres.slice(0, 3).map(([g, n]) => `${g} ${n}`).join(' · ')}</div></div>` : ''}
          ${topGameGenres.length ? `<div class="yb-pair"><div class="yp-label">最常玩的游戏类型</div><div class="yp-value">${esc(topGameGenres.slice(0, 2).map(([g]) => g).join(' / '))}</div><div class="yp-sub">${topGameGenres.slice(0, 3).map(([g, n]) => `${g} ${n}`).join(' · ')}</div></div>` : ''}
          <div class="yb-pair"><div class="yp-label">最活跃的月份</div><div class="yp-value">${busiestMonth}</div><div class="yp-sub">${monthAllTotals[busiestIdx] || 0} 条记录</div></div>
        </div>
      </div>
    </div>
  </section>`;

  /* ---------- 04 类型与口味 ---------- */
  const genreHTML = `<section class="yb-section yb-genres">
    <h3>类型与口味 <small>Genres</small></h3>
    <div class="yb-two-col">
      <div>
        <div class="yb-subhead">今年看的电影类型 <small>TOP 8 · 共 ${filmItems.length} 部</small></div>
        ${ybBars(topFilmGenres.slice(0, 8), { color: 'red', unit: ' 部', empty: '这一年没有带类型标签的电影' })}
      </div>
      <div>
        <div class="yb-subhead">今年玩的游戏类型 <small>TOP 6 · 共 ${gameItems.length} 款</small></div>
        ${ybBars(topGameGenres.slice(0, 6), { color: 'sage', unit: ' 款', empty: '这一年没有玩游戏' })}
      </div>
    </div>
    <p class="yb-insight-line">${topFilmGenres.length ? `你今年最常看的是 <b>${esc(topFilmGenres[0][0])}</b>（${topFilmGenres[0][1]} 部，占 ${pct(topFilmGenres[0][1], filmItems.length)}%）${topFilmGenres[1] ? `，其次是 ${esc(topFilmGenres[1][0])}（${topFilmGenres[1][1]} 部）` : ''}。` : ''}${topGameGenres.length ? ` 游戏里最常玩的是 <b>${esc(topGameGenres[0][0])}</b>（${topGameGenres[0][1]} 款）。` : ''}</p>
  </section>`;

  /* ---------- 05 国家与年代 ---------- */
  const countryHTML = `<section class="yb-section yb-countries">
    <h3>从哪里来，回到哪个年代 <small>Where & When</small></h3>
    <div class="yb-two-col">
      <div>
        <div class="yb-subhead">电影的国家 / 地区 <small>TOP 8 · 共 ${countryTotal} 次（合拍片按国家分别计）</small></div>
        ${ybBars(topCountries.slice(0, 8), { color: 'blue', unit: ' 部', total: countryTotal, empty: '这一年没有电影记录' })}
      </div>
      <div>
        <div class="yb-subhead">电影的上映年代 <small>按作品年份</small></div>
        ${decades.length ? `<div class="yb-decades">${decades.map(([dec, n]) => `<div class="yb-dec" title="${dec}s：${n} 部"><div class="yb-dec-wrap"><i class="yb-dec-bar" style="height:${Math.max(4, Math.round((n / maxDecade) * 74))}px"></i></div><b>${n}</b><span>${String(dec).slice(2)}</span></div>`).join('')}</div>` : '<p class="yb-empty-line">这一年没有带年份的电影</p>'}
        ${avgFilmYear ? `<div class="yb-callouts">
          <span class="yb-callout"><i>平均上映年份</i><b>${avgFilmYear}</b></span>
          ${oldestFilm ? `<span class="yb-callout"><i>最老的一部</i><b>${esc(oldestFilm.c.title)}</b><small>${oldestFilm.c.year}</small></span>` : ''}
          ${newestFilm ? `<span class="yb-callout"><i>最新的一部</i><b>${esc(newestFilm.c.title)}</b><small>${newestFilm.c.year}</small></span>` : ''}
          <span class="yb-callout"><i>2000 年前的老片</i><b>${pre2000} 部</b><small>占 ${pct(pre2000, filmItems.length)}%</small></span>
        </div>` : ''}
        ${newCountries.length ? `<p class="yb-insight-line">今年第一次涉足的国家 / 地区：<b>${newCountries.map((x) => esc(x)).join('、')}</b>。</p>` : ''}
      </div>
    </div>
  </section>`;

  /* ---------- 06 影人 · 作者 · 开发商 ---------- */
  const peopleHTML = `<section class="yb-section yb-people">
    <h3>影人 · 作者 · 开发商 <small>People of the year</small></h3>
    <div class="yb-two-col">
      <div>
        <div class="yb-subhead">导演 <small>今年看得最多的</small></div>
        ${ybBars(topDirectors.slice(0, 8), { color: 'red', unit: ' 部', empty: '这一年没有电影记录' })}
      </div>
      <div>
        <div class="yb-subhead">作者 <small>今年读得最多的</small></div>
        ${ybBars(topAuthors.slice(0, 6), { color: 'mustard', unit: ' 本', empty: '这一年没有读书记录' })}
        <div class="yb-subhead" style="margin-top:12px">游戏开发商 <small>今年玩得最多的</small></div>
        ${ybBars(topDevelopers.slice(0, 5), { color: 'sage', unit: ' 款', empty: '这一年没有游戏记录' })}
      </div>
    </div>
    ${(newDirectors.length || newAuthors.length) ? `<p class="yb-insight-line">${newDirectors.length ? `今年你第一次遇见了 <b>${newDirectors.length}</b> 位导演${newDirectors.length ? `（${newDirectors.slice(0, 5).map(([n]) => esc(n)).join('、')}${newDirectors.length > 5 ? ' 等' : ''}）` : ''}。` : ''}${newAuthors.length ? ` 第一次读的作者有 <b>${newAuthors.length}</b> 位。` : ''}</p>` : ''}
  </section>`;

  /* ---------- 07 游戏篇 ---------- */
  const gameHTML = gameItems.length ? `<section class="yb-section yb-games">
    <h3>游戏篇 <small>Press Start · ${gameItems.length} 款</small></h3>
    <p class="yb-insight-line">今年玩过 <b>${gameItems.length}</b> 款游戏，这些游戏在 Steam 上累计 <b>${fmtHours(gameMinutes)}</b> 小时${gameReviewed.length ? `；你为其中 <b>${gameReviewed.length}</b> 款写下评测（推荐 ${gameRec} · 不推荐 ${gameNotRec}）` : ''}。${gameRecent.length ? `最近还在玩：${gameRecent.map(({ c }) => `《${esc(c.title)}》`).join('、')}。` : ''}</p>
    <div class="yb-two-col">
      <div>
        <div class="yb-subhead">今年玩过的游戏 · 时长 TOP 8 <small>Steam 累计时长（小时）</small></div>
        ${ybBars(topGames, { color: 'sage', unit: ' h', empty: '没有游玩时长记录' })}
      </div>
      <div>
        <div class="yb-subhead">最常玩的游戏类型 <small>TOP 6 · 款数</small></div>
        ${ybBars(topGameGenres.slice(0, 6), { color: 'mustard', unit: ' 款' })}
        ${gameRecent.length ? `<div class="yb-subhead" style="margin-top:12px">最近在玩</div><div class="yb-chips">${gameRecent.map(({ c, r }) => `<button type="button" class="tag sage" data-action="yb-open" data-id="${esc(c.id)}" style="border:none;cursor:pointer">${esc(c.title)}${r.playtime_minutes ? ` · ${fmtHours(r.playtime_minutes)}h` : ''}</button>`).join('')}</div>` : ''}
      </div>
    </div>
  </section>` : '';

  /* ---------- 08 书页 ---------- */
  const bookHTML = bookItems.length ? `<section class="yb-section yb-books">
    <h3>今年读过的书 <small>${bookItems.length} 本${avgBook.n ? ` · 均分 ${f1(avgBook.avg)}` : ''}</small></h3>
    <div class="yb-bookwall">${bookItems.slice().sort((a, b) => (b.r.personal_rating || 0) - (a.r.personal_rating || 0)).slice(0, 15).map(({ c, r }) => `<button type="button" class="yb-book" data-action="yb-open" data-id="${esc(c.id)}" title="《${esc(c.title)}》${r.personal_rating ? ` · ${esc(r.personal_rating)} 星` : ''}">
      <span class="yb-book-cover cover-box">${coverHTML(c)}</span>
      <span class="yb-book-title">${esc(c.title)}</span>
      <span class="yb-book-sub">${esc(c.creator || '')}${r.personal_rating ? ` · ${esc(r.personal_rating)}★` : ''}</span>
    </button>`).join('')}</div>
    ${bookItems.length > 15 ? `<p class="yb-more-note">仅展示评分最高的 15 本，共 ${bookItems.length} 本</p>` : ''}
  </section>` : '';

  /* ---------- 09 想看 · 想读 · 想玩 ---------- */
  const wantHTML = hasAnyWant ? `<section class="yb-section yb-wants">
    <h3>想看 · 想读 · 想玩 <small>${wantTotal} 条新的期待</small></h3>
    <p class="yb-insight-line">这一年你往清单里新加了 <b>${wantFilms.length}</b> 部想看、<b>${wantBooks.length}</b> 本想读${wantGames.length ? `、<b>${wantGames.length}</b> 款想玩` : ''}。${oldestPending ? `想看清单里现在还有 ${dbWantFilms.length} 部；最老的「钉子户」是《${esc(oldestPending.title)}》，从 ${esc(oldestPendingRec.marked_at)} 起就在等了（约 ${oldestPendingYears} 年）。` : ''}</p>
    ${wantFilms.length ? `<div class="yb-two-col">
      <div>
        <div class="yb-subhead">想看的类型 <small>TOP 6</small></div>
        ${ybBars(wantGenres, { color: 'blue', unit: ' 部' })}
      </div>
      <div>
        <div class="yb-subhead">想看的国家 / 地区 <small>TOP 6</small></div>
        ${ybBars(wantCountries, { color: 'plum', unit: ' 部' })}
      </div>
    </div>
    ${wantDecades.length ? `<div class="yb-subhead" style="margin-top:12px">想看的年代 <small>按作品年份</small></div><div class="yb-chips">${wantDecades.map(([dec, n]) => `<span class="tag">${esc(dec)} ×${n}</span>`).join('')}</div>` : ''}` : ''}
    ${wantGames.length ? `<div class="yb-subhead" style="margin-top:12px">今年加入想玩的游戏 <small>${wantGames.length} 款</small></div><div class="yb-chips">${wantGames.slice(0, 20).map(({ c }) => `<button type="button" class="tag sage" data-action="yb-open" data-id="${esc(c.id)}" style="border:none;cursor:pointer">${esc(c.title)}</button>`).join('')}</div>` : ''}
    ${wantBooks.length ? `<div class="yb-subhead" style="margin-top:12px">今年加入想读的书 <small>${wantBooks.length} 本</small></div><div class="yb-chips">${wantBooks.slice(0, 20).map(({ c }) => `<button type="button" class="tag blue" data-action="yb-open" data-id="${esc(c.id)}" style="border:none;cursor:pointer">${esc(c.title)}</button>`).join('')}</div>` : ''}
  </section>` : '';

  /* ---------- 10 今年写下的词 ---------- */
  const wordsHTML = words.length ? `<section class="yb-section yb-wordcloud">
    <h3>今年写下的词 <small>Words of ${year}</small></h3>
    <p class="yb-insight-line">从今年 ${yearReviews.length} 条短评里自动找出的高频词——它们拼起来，就是这一年的观影与阅读口吻。</p>
    <div class="wordcloud">${words.map(([w, n], i) => {
      const lv = n >= maxWord * 0.55 ? 4 : n >= maxWord * 0.3 ? 3 : n >= maxWord * 0.16 ? 2 : 1;
      return `<span class="wc wc-c${i % 5} wc-s${lv}" title="${esc(w)} · 出现 ${n} 次">${esc(w)}</span>`;
    }).join('')}</div>
  </section>` : '';

  /* ---------- 11 关键词与标签（保留） ---------- */
  const tagCounts = new Map();
  notes.forEach((j) => (j.tags || []).forEach((t) => tagCounts.set(t, (tagCounts.get(t) || 0) + 1)));
  const topTags = Array.from(tagCounts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 14);
  const keywordsHTML = (topTags.length || topGenres.length) ? `<section class="yb-section">
    <h3>关键词与标签 <small>Words of the year</small></h3>
    <div style="display:flex;gap:6px;flex-wrap:wrap">
      ${topTags.map(([t, n], i) => `<span class="tag ${tagColor(t)}" style="font-size:${i < 3 ? 14 : 12}px;padding:${i < 3 ? '3px 10px' : '2px 8px'}">${esc(t)}${n > 1 ? ` ×${n}` : ''}</span>`).join('')}
      ${topGenres.slice(0, topTags.length ? 8 : 14).map(([g, n], i) => `<span class="tag ${tagColor(g)}" style="font-size:${!topTags.length && i < 3 ? 14 : 12}px;padding:${!topTags.length && i < 3 ? '3px 10px' : '2px 8px'}">${esc(g)}${n > 1 ? ` ×${n}` : ''}</span>`).join('')}
    </div>
    ${!topTags.length ? '<p class="muted" style="font-size:11.5px;margin-top:8px">今年还没有带标签的手记，这里先列出你看过的作品里最常出现的类型。</p>' : ''}
  </section>` : '';

  /* ---------- 12 今年 vs 往年 ---------- */
  const diffStr = (cur, before) => { const d = cur - before; return d === 0 ? '持平' : d > 0 ? `＋${d}` : `${d}`; };
  const rankText = (rk) => (rk.rank ? (rk.rank === 1 ? '历史最多' : `历史第 ${rk.rank} 多`) : '');
  const avg5Films = last5('films'); const avg5Books = last5('books'); const avg5Games = last5('games');
  const compareHTML = `<section class="yb-section yb-compare">
    <h3>今年 vs 往年 <small>${year} vs ${year - 1} &amp; history</small></h3>
    <div class="yb-compare">
      <div class="yb-cmp-row yb-cmp-head"><span></span><span>${year} 年</span><span>${year - 1} 年</span><span>近 4 年平均</span><span>历史排名</span></div>
      <div class="yb-cmp-row"><span class="yb-cmp-k">电影</span><span><b>${filmItems.length}</b> 部</span><span>${prev.films} 部 <small>${diffStr(filmItems.length, prev.films)}</small></span><span>${avg5Films ? f1(avg5Films) : '—'}</span><span>${rankText(rankFilms)}${rankFilms.top && rankFilms.top[0] !== year ? `<small>（${rankFilms.top[0]} 年 ${rankFilms.top[1]} 部）</small>` : ''}</span></div>
      <div class="yb-cmp-row"><span class="yb-cmp-k">书</span><span><b>${bookItems.length}</b> 本</span><span>${prev.books} 本 <small>${diffStr(bookItems.length, prev.books)}</small></span><span>${avg5Books ? f1(avg5Books) : '—'}</span><span>${rankText(rankBooks)}</span></div>
      ${hasGamesLib ? `<div class="yb-cmp-row"><span class="yb-cmp-k">游戏</span><span><b>${gameItems.length}</b> 款</span><span>${prev.games} 款 <small>${diffStr(gameItems.length, prev.games)}</small></span><span>${avg5Games ? f1(avg5Games) : '—'}</span><span>${rankText(rankGames)}</span></div>` : ''}
    </div>
    ${avgFilm.n || avgBook.n ? `<p class="yb-insight-line">今年电影均分 <b>${avgFilm.n ? f1(avgFilm.avg) : '—'}</b>${avgBook.n ? `、书均分 <b>${f1(avgBook.avg)}</b>` : ''}；${rankFilms.rank === 1 ? '今年是你看电影最多的一年。' : (rankFilms.rank ? `看电影数量在 ${rankFilms.total} 个有记录的年份里排第 ${rankFilms.rank}。` : '')}${hasGamesLib && rankGames.rank === 1 && gameItems.length ? ' 今年也是你玩游戏最多的一年。' : ''}</p>` : ''}
  </section>`;

  /* ---------- 13 年度收藏拼贴 ---------- */
  const collageHTML = works.length ? `<section class="yb-section">
    <h3>年度收藏拼贴 <small>${works.length} works</small></h3>
    <div class="collage">${collageWorks.slice(0, 24).map(({ c }) => `<a href="#/library?tab=${c.content_type === 'book' ? 'book' : c.content_type === 'game' ? 'game' : 'film'}" data-action="yb-open" data-id="${esc(c.id)}" title="${esc(c.title)}" aria-label="${esc(c.title)}"><span class="cover-box" style="display:block;width:100%;height:100%;position:relative;overflow:hidden">${coverHTML(c)}</span></a>`).join('')}</div>
    ${works.length > 24 ? `<p class="muted" style="font-size:11.5px;margin-top:8px;text-align:center">仅展示前 24 部，共 ${works.length} 部</p>` : ''}
  </section>` : '';

  /* ---------- 14 留给这一年的话 ---------- */
  const quotesHTML = pickQuotes.length ? `<section class="yb-section">
    <h3>留给这一年的话 <small>Lines that stayed</small></h3>
    <div class="quote-list">
      ${pickQuotes.map((q) => `<div class="quote-item"><p>${esc(q.text)}</p><span>${esc(q.by)}</span></div>`).join('')}
    </div>
  </section>` : '';

  return `<div class="page yearbook-page" style="${pageVars}">
    <div class="page-head no-print">
      <div>
        <p class="kicker">Yearbook · 年度回顾</p>
        <h1 class="page-title">一本只写给你看的<em>文化年鉴</em></h1>
        <p class="lede">每一年都有自己的一张封面、一套配色和一段题记——它们由那一年的观看、阅读与游戏写成。默认私人，分享由你主动触发。</p>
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
      ${hasGamesLib ? `<div class="yb-num"><b>${gameItems.length}</b><span>款游戏${gameMinutes ? ` · ${fmtHours(gameMinutes)} 小时` : ''}</span></div>` : ''}
      <div class="yb-num"><b>${notes.length}</b><span>条手记</span></div>
    </div>

    ${overviewHTML}
    ${rhythmHTML}
    ${topHTML}
    ${genreHTML}
    ${countryHTML}
    ${peopleHTML}
    ${gameHTML}
    ${bookHTML}
    ${wantHTML}
    ${wordsHTML}
    ${keywordsHTML}
    ${compareHTML}
    ${collageHTML}
    ${quotesHTML}

    <div class="storage-note">${icon('lock', 14)}<span>年鉴由本机数据实时计算：统计这一年「看过 / 读过 / 玩过」的作品、新加入「想看 / 想读 / 想玩」的条目与这一年写下的短评（游戏按评测 / 最后游玩日期计入，时长取自 Steam 记录的总时长）；分享或打印只有你主动点击时才会发生。</span></div>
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
      currentSummary = '';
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
