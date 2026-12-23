// Little Universe · 数据画像：基于全部「看过 / 读过」内容的可视化分析（纯本地计算）

import { getDB, getRecordForContent } from '../store.js';
import { esc, icon } from '../ui.js';
import { openContentDetail } from '../features/content.js';

/* ------------------------------------------------------------------ */
/* 数据计算                                                            */
/* ------------------------------------------------------------------ */

function yearOf(dateStr) {
  const m = String(dateStr || '').match(/^((?:19|20)\d{2})/);
  return m ? Number(m[1]) : null;
}

function compute() {
  const db = getDB();
  const recOf = new Map(db.records.map((r) => [r.content_id, r]));
  const films = db.contents.filter((c) => c.content_type === 'film');
  const books = db.contents.filter((c) => c.content_type === 'book');
  const watched = films.filter((c) => (recOf.get(c.id) || {}).status === 'watched');
  const want = films.filter((c) => (recOf.get(c.id) || {}).status === 'want_to_watch');
  const read = books.filter((c) => (recOf.get(c.id) || {}).status === 'read');
  const wantRead = books.filter((c) => (recOf.get(c.id) || {}).status === 'want_to_read');
  const games = db.contents.filter((c) => c.content_type === 'game');
  const playedGames = games.filter((c) => ['played', 'playing'].includes((recOf.get(c.id) || {}).status));
  const wantPlay = games.filter((c) => (recOf.get(c.id) || {}).status === 'want_to_play');
  const recOfC = (c) => recOf.get(c.id) || {};
  const ratingOf = (c) => recOfC(c).personal_rating || 0;
  const dateOf = (c) => recOfC(c).marked_at || '';

  const countBy = (arr, fn) => {
    const m = new Map();
    arr.forEach((x) => { const k = fn(x); if (!k) return; m.set(k, (m.get(k) || 0) + 1); });
    return Array.from(m.entries()).sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]), 'zh'));
  };
  const countMulti = (arr, fn) => {
    const m = new Map();
    arr.forEach((x) => (fn(x) || []).forEach((k) => { if (k) m.set(k, (m.get(k) || 0) + 1); }));
    return Array.from(m.entries()).sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]), 'zh'));
  };
  const avgOf = (arr) => {
    const rs = arr.map(ratingOf).filter(Boolean);
    return rs.length ? { avg: rs.reduce((a, b) => a + b, 0) / rs.length, n: rs.length } : { avg: 0, n: 0 };
  };

  // 年度
  const yMin = 2013;
  const yMax = Math.max(new Date().getFullYear(), ...watched.map((c) => yearOf(dateOf(c)) || 0), ...read.map((c) => yearOf(dateOf(c)) || 0), ...playedGames.map((c) => yearOf(dateOf(c)) || 0));
  const years = [];
  for (let y = yMin; y <= yMax; y += 1) {
    years.push({ year: y, films: 0, books: 0, games: 0, avgSum: 0, avgN: 0, reviews: 0 });
  }
  const yearMap = new Map(years.map((x) => [x.year, x]));
  watched.forEach((c) => {
    const y = yearOf(dateOf(c)); const t = yearMap.get(y); if (!t) return;
    t.films += 1;
    const r = ratingOf(c); if (r) { t.avgSum += r; t.avgN += 1; }
    if ((recOfC(c).review || '').length) t.reviews += 1;
  });
  read.forEach((c) => { const y = yearOf(dateOf(c)); const t = yearMap.get(y); if (t) t.books += 1; });
  playedGames.forEach((c) => { const y = yearOf(dateOf(c)); const t = yearMap.get(y); if (t) t.games += 1; });
  const yearsWithData = years.filter((x) => x.films + x.books + x.games > 0);
  const yearTotal = (x) => x.films + x.books + x.games;
  const peakYear = [...yearsWithData].sort((a, b) => yearTotal(b) - yearTotal(a))[0];
  const peakFilmYear = [...yearsWithData].sort((a, b) => b.films - a.films)[0];
  const peakBookYear = [...yearsWithData].sort((a, b) => b.books - a.books)[0];
  const gameYears = yearsWithData.filter((x) => x.games > 0);
  const peakGameYear = [...gameYears].sort((a, b) => b.games - a.games)[0] || null;
  const busiestMonth = (() => {
    const m = new Array(12).fill(0);
    [...watched, ...read].forEach((c) => { const mm = Number(String(dateOf(c)).slice(5, 7)); if (mm >= 1 && mm <= 12) m[mm - 1] += 1; });
    const idx = m.indexOf(Math.max(...m));
    return { month: idx + 1, count: m[idx] };
  })();

  // 评分分布
  const distOf = (arr) => {
    const d = [0, 0, 0, 0, 0];
    arr.forEach((c) => { const r = ratingOf(c); if (r) d[Math.min(5, Math.max(1, Math.round(r))) - 1] += 1; });
    return d;
  };
  const distFilms = distOf(watched);
  const distBooks = distOf(read);
  const avgFilm = avgOf(watched);
  const avgBook = avgOf(read);
  const lowFilms = distFilms[0] + distFilms[1];
  const fiveFilms = distFilms[4];
  const fiveBooks = distBooks[4];

  // 类型 / 类型均分（只统计规范的类型名，排除豆瓣标签里混入的国家名、人名）
  const CANON_GENRES = new Set(['剧情', '喜剧', '动作', '爱情', '科幻', '动画', '悬疑', '惊悚', '恐怖', '犯罪', '同性', '音乐', '歌舞', '历史', '战争', '传记', '冒险', '奇幻', '武侠', '古装', '家庭', '儿童', '运动', '纪录片', '真人秀', '脱口秀', '情色', '黑色电影', '短片', '灾难', '西部', '荒诞', '戏曲', '舞台艺术', '音乐剧']);
  const genres = countMulti(watched, (c) => c.genres || []).filter(([g]) => CANON_GENRES.has(g));
  const genreAvgMap = new Map();
  watched.forEach((c) => {
    const r = ratingOf(c); if (!r) return;
    (c.genres || []).forEach((g) => {
      if (!CANON_GENRES.has(g)) return;
      if (!genreAvgMap.has(g)) genreAvgMap.set(g, { sum: 0, n: 0 });
      const o = genreAvgMap.get(g); o.sum += r; o.n += 1;
    });
  });
  const genreAvg = Array.from(genreAvgMap.entries()).filter(([, o]) => o.n >= 5)
    .map(([g, o]) => [g, o.sum / o.n, o.n]).sort((a, b) => b[1] - a[1]);

  // 国家（拆分 "英国 / 美国"）
  const countries = countBy(watched.flatMap((c) => String(c.country_or_region || '').split(/\s*\/\s*/).map((s) => s.trim()).filter(Boolean)), (x) => x);

  // 年代
  const decades = countBy(watched, (c) => (c.year ? `${Math.floor(c.year / 10) * 10}s` : '')).sort((a, b) => parseInt(a[0], 10) - parseInt(b[0], 10));
  const decadeAvg = (() => {
    const m = new Map();
    watched.forEach((c) => {
      const r = ratingOf(c); if (!r || !c.year) return;
      const k = `${Math.floor(c.year / 10) * 10}s`;
      if (!m.has(k)) m.set(k, { sum: 0, n: 0 });
      const o = m.get(k); o.sum += r; o.n += 1;
    });
    return Array.from(m.entries()).filter(([, o]) => o.n >= 8).map(([k, o]) => [k, o.sum / o.n, o.n]).sort((a, b) => b[1] - a[1]);
  })();

  // 影人 / 作者（与收藏页的「按导演 / 作者筛选」使用同一套拆分规则，点进去数字一致）
  const directorTokens = (c) => Array.from(new Set(String(c.creator || '').split(/\s*\/\s*/).map((s) => s.replace(/^\[[^\]]+\]\s*/, '').replace(/\s*等$/, '').trim()).filter(Boolean)));
  const directors = countBy(watched.flatMap((c) => directorTokens(c)), (x) => x).slice(0, 12);
  const firstAuthor = (c) => String(c.creator || '').split(/\s*[\/、,，]\s*/)[0].replace(/^\[[^\]]+\]\s*/, '').trim();
  const authors = countBy(read, (c) => firstAuthor(c)).slice(0, 10);

  // 口味迁徙
  const period = (from, to) => {
    const arr = watched.filter((c) => { const y = yearOf(dateOf(c)); return y >= from && y <= to; });
    const cList = countBy(arr.flatMap((c) => String(c.country_or_region || '').split(/\s*\/\s*/).map((s) => s.trim()).filter(Boolean)), (x) => x);
    return {
      from, to, n: arr.length,
      genres: countMulti(arr, (c) => c.genres || []).slice(0, 5),
      countries: cList.slice(0, 5),
      avg: avgOf(arr),
    };
  };
  const early = period(2013, 2017);
  const recent = period(2022, 2026);
  const earlyGenres = new Set(early.genres.map((x) => x[0]));
  const risenGenre = recent.genres.find((x) => !earlyGenres.has(x[0]));
  const earlyCountries = new Set(early.countries.map((x) => x[0]));
  const risenCountry = recent.countries.find((x) => !earlyCountries.has(x[0]));

  // 书影同名
  const norm = (s) => String(s || '').toLowerCase().replace(/[《》\s·:：\-—_.!?！？,，。'"“”()（）\/]/g, '');
  const bookMap = new Map();
  read.forEach((b) => { bookMap.set(norm(b.title), b); if (b.original_title) bookMap.set(norm(b.original_title), b); });
  const pairs = []; const pairSeen = new Set();
  watched.forEach((f) => {
    const hit = bookMap.get(norm(f.title)) || (f.original_title ? bookMap.get(norm(f.original_title)) : null);
    if (!hit) return;
    const k = `${norm(f.title)}|${norm(hit.title)}`;
    if (pairSeen.has(k)) return;
    pairSeen.add(k);
    pairs.push({ film: f, book: hit });
  });
  pairs.sort((a, b) => (ratingOf(a.film) + ratingOf(a.book)) - (ratingOf(b.film) + ratingOf(b.book)));

  // 游戏：总时长、时长榜、类型、评测数
  const gameMinutes = games.reduce((s, c) => s + (recOfC(c).playtime_minutes || 0), 0);
  const gamePlayedMinutes = playedGames.reduce((s, c) => s + (recOfC(c).playtime_minutes || 0), 0);
  const gameReviewed = games.filter((c) => (recOfC(c).review || '').trim()).length;
  const topGames = games
    .filter((c) => recOfC(c).playtime_minutes)
    .sort((a, b) => (recOfC(b).playtime_minutes || 0) - (recOfC(a).playtime_minutes || 0))
    .slice(0, 8)
    .map((c) => ({ c, hours: Math.round(((recOfC(c).playtime_minutes || 0) / 60) * 10) / 10 }));
  const gameGenres = countMulti(playedGames, (c) => c.genres || []).filter(([g]) => !['免费开玩', '抢先体验'].includes(g)).slice(0, 8);
  const gameRecent = playedGames
    .filter((c) => recOfC(c).status === 'playing')
    .sort((a, b) => (recOfC(b).playtime_minutes || 0) - (recOfC(a).playtime_minutes || 0));

  return {
    watched, want, read, wantRead, films, books,
    games, playedGames, wantPlay, gameMinutes, gamePlayedMinutes, gameReviewed, topGames, gameGenres, gameRecent,
    years, yearsWithData, peakYear, peakFilmYear, peakBookYear, peakGameYear, gameYears, busiestMonth,
    distFilms, distBooks, avgFilm, avgBook, lowFilms, fiveFilms, fiveBooks,
    genres, genreAvg, countries, decades, decadeAvg, directors, authors,
    early, recent, risenGenre, risenCountry, pairs,
    reviewCount: db.records.filter((r) => r.review).length,
    ratedCount: watched.filter((c) => ratingOf(c)).length + read.filter((c) => ratingOf(c)).length,
    noteCount: db.journal.length,
  };
}

/* ------------------------------------------------------------------ */
/* 短评高频词（2–4 字 n-gram）                                          */
/* ------------------------------------------------------------------ */

const WORD_STOP = new Set(('电影 一部 这个 那个 什么 没有 就是 还是 真的 一个 但是 不过 虽然 因为 所以 感觉 觉得 非常 比较 有点 很多 不是 可以 这样 这种 其实 已经 自己 我们 他们 知道 看到 看到 时候 时候 最后 整个 部分 地方 方式 故事 片子 影片 作品 导演 演员 角色 主角 镜头 画面 剧情 内容 结尾 开头 前半 后半 一段 一些 一点 这些 那些 所有 更多 太多 好多 而且 只是 只有 还要 真是 实在 确实 当然 应该 可能 甚至 尤其 特别 十分 完全 几乎 大概 也许 或者 然后 于是 由于 关于 对于 为了 通过 根据 按照 作为 成为 像是 好像 仿佛 似乎 的确 的时候 好的 看的 样的 人的 让人 来说 第一 总体 怎么 真的 真的很 好了 这样的 看了 算是 每个 部分 怎么 怎么 真的 这种 一部 两部 一点 一直 一部 这部 那部 电影 片子 故事 喜欢 好看 有意思 可爱 精彩 不错 很多 不少 一点 比较 真的 非常 特别 感觉 觉得 以为 希望 应该 需要 不能 不会 不要 只是 就是 还是 或者 而且 但是 不过 虽然 因为 所以 如果 的话 一样 时候 后来 开始 终于 居然 竟然 简直 完全 几乎 好像 仿佛 似乎 确实 的确 当然 其实 果然 毕竟 到底 究竟 无论 不管 即使 哪怕 只要 只有 除非 除了 关于 对于 至于 按照 根据 通过 为了 由于 因为 所以 因此 于是 然后 接着 最后 首先 其次 另外 此外 同时 与此同时').split(/\s+/));

function extractWords(reviews) {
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
  const sorted = Array.from(ngrams.entries()).filter(([, n]) => n >= 10).sort((a, b) => b[1] - a[1]);
  const picked = [];
  for (const [w, n] of sorted) {
    if (picked.some(([pw]) => pw.includes(w) && pw.length > w.length)) continue;
    picked.push([w, n]);
    if (picked.length >= 90) break;
  }
  const cleaned = picked.filter(([w, n]) => !picked.some(([w2, n2]) => w2 !== w && w2.includes(w) && n2 >= n * 0.8));
  return cleaned.slice(0, 32);
}

/* ------------------------------------------------------------------ */
/* HTML 片段                                                           */
/* ------------------------------------------------------------------ */

const pct = (n, total) => (total ? Math.round((n / total) * 100) : 0);
const f1 = (n) => (Math.round(n * 10) / 10).toFixed(1);

function barRows(rows, { max = 0, total = 0, unit = '', color = 'red', linkFn = null } = {}) {
  const top = max || Math.max(1, ...rows.map((r) => r[1]));
  return `<div class="ins-bars">${rows.map(([label, value, extra], i) => {
    const w = Math.max(4, Math.round((value / top) * 100));
    const inner = `<span class="ins-bar-label">${esc(label)}</span><span class="ins-bar-track"><i class="ins-bar-fill ${color}" style="width:${w}%"></i></span><span class="ins-bar-val">${value}${unit}${total ? `<small> ${pct(value, total)}%</small>` : ''}</span>`;
    return linkFn
      ? `<a class="ins-bar-row ins-bar-link" href="${linkFn(label)}">${inner}</a>`
      : `<div class="ins-bar-row">${inner}</div>`;
  }).join('')}</div>`;
}

/* ------------------------------------------------------------------ */
/* 页面渲染                                                            */
/* ------------------------------------------------------------------ */

export function title() { return '数据画像'; }

export function render() {
  const d = compute();
  const db = getDB();
  if (!d.watched.length && !d.read.length) {
    return `<div class="page insights-page">
      <div class="page-head"><div><p class="kicker">Portrait · 数据画像</p><h1 class="page-title">你的文化<em>自画像</em></h1></div><div class="mode-switch"><a href="#/insights" class="active">数据画像</a><a href="#/yearbook">年度年鉴</a></div></div>
      <div class="empty"><span class="empty-mark">画</span><h3>还没有可以画像的数据</h3><p>先在收藏里导入豆瓣记录、标记「看过 / 读过」，这里会长出属于你的年度图表。</p><div class="empty-actions"><a class="btn btn-primary btn-sm" href="#/library">去收藏</a></div></div>
    </div>`;
  }

  if (!d.yearsWithData.length) {
    return `<div class="page insights-page">
      <div class="page-head">
        <div>
          <p class="kicker">Portrait · 数据画像</p>
          <h1 class="page-title">你的文化<em>自画像</em></h1>
        </div>
        <div class="mode-switch"><a href="#/insights" class="active" aria-current="page">数据画像</a><a href="#/yearbook">年度年鉴</a></div>
      </div>
      <div class="empty">
        <span class="empty-mark">画</span>
        <h3>还没有可以画像的日期</h3>
        <p>数据画像按「标记日期 / 看完日期」统计年份。你已经有 ${d.watched.length} 部电影、${d.read.length} 本书，但它们都还没有日期——补上日期（或导入带日期的豆瓣记录）后，这里会长出你的年度柱图、年代罗盘与口味迁徙。</p>
        <div class="empty-actions">
          <a class="btn btn-primary btn-sm" href="#/library">去收藏里补日期</a>
          <a class="btn btn-line btn-sm" href="#/yearbook">看年度年鉴</a>
        </div>
      </div>
    </div>`;
  }

  const totalFilms = d.watched.length;
  const totalBooks = d.read.length;

  /* 01 年度柱图 */
  const maxYear = Math.max(1, ...d.years.map((y) => y.films));
  const maxBook = Math.max(1, ...d.years.map((y) => y.books));
  const maxGame = Math.max(1, ...d.years.map((y) => y.games));
  const hasGames = d.games.length > 0;
  const yearCols = d.years.map((y) => {
    const hf = y.films ? Math.max(3, Math.round((y.films / maxYear) * 74)) : 0;
    const hb = y.books ? Math.max(3, Math.round((y.books / maxBook) * 74)) : 0;
    const hg = y.games ? Math.max(3, Math.round((y.games / maxGame) * 74)) : 0;
    return `<div class="ins-col" title="${y.year} 年：电影 ${y.films} 部，书 ${y.books} 本${y.games ? `，游戏 ${y.games} 款` : ''}">
      <div class="ins-col-bars">
        <i class="ins-col-bar films" style="height:${hf}px"></i>
        <i class="ins-col-bar books" style="height:${hb}px"></i>
        ${y.games ? `<i class="ins-col-bar games" style="height:${hg}px"></i>` : ''}
      </div>
      <span class="ins-col-val">${y.films || '·'}</span>
      <span class="ins-col-year">${String(y.year).slice(2)}</span>
    </div>`;
  }).join('');
  const avgSpark = (() => {
    const pts = d.yearsWithData.filter((y) => y.avgN >= 5).map((y) => ({ year: y.year, avg: y.avgSum / y.avgN }));
    if (pts.length < 3) return '';
    const min = Math.min(...pts.map((p) => p.avg)) - 0.1; const max = Math.max(...pts.map((p) => p.avg)) + 0.1;
    const W = 560; const H = 92; const padX = 14; const padY = 12;
    const x = (i) => padX + (i * (W - padX * 2)) / (pts.length - 1);
    const y = (v) => padY + ((max - v) / (max - min)) * (H - padY * 2);
    const path = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.avg).toFixed(1)}`).join(' ');
    const dots = pts.map((p, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(p.avg).toFixed(1)}" r="3.2" class="ins-spark-dot"/><text x="${x(i).toFixed(1)}" y="${H - 2}" text-anchor="middle" class="ins-spark-label">${String(p.year).slice(2)}</text>`).join('');
    const best = [...pts].sort((a, b) => b.avg - a.avg)[0];
    return `<div class="ins-spark"><div class="ins-subhead">历年均分 <small>CV of taste · 有 5 部以上评分的年份</small></div>
      <svg viewBox="0 0 ${W} ${H + 14}" role="img" aria-label="历年电影平均分走势" preserveAspectRatio="none">
        <path d="${path}" class="ins-spark-line"/>
        ${dots}
      </svg>
      <p class="ins-note">最高的一年是 ${best.year}（${f1(best.avg)} 分）——打分这件事，本身也在记录你的心情。</p>
    </div>`;
  })();

  /* 02 评分分布 */
  const maxDist = Math.max(1, ...d.distFilms, ...d.distBooks);
  const ratingRows = [5, 4, 3, 2, 1].map((star) => {
    const fi = d.distFilms[star - 1]; const bi = d.distBooks[star - 1];
    return `<div class="ins-rate-row">
      <span class="ins-rate-star">${'★'.repeat(star)}<i>${'★'.repeat(5 - star)}</i></span>
      <span class="ins-rate-tracks">
        <span class="ins-rate-track"><i class="ins-rate-fill films" style="width:${Math.round((fi / maxDist) * 100)}%"></i></span>
        <span class="ins-rate-track"><i class="ins-rate-fill books" style="width:${Math.round((bi / maxDist) * 100)}%"></i></span>
      </span>
      <span class="ins-rate-num">${fi || '·'} <small>/</small> ${bi || '·'}</span>
    </div>`;
  }).join('');
  const lowPct = pct(d.lowFilms, totalFilms);

  /* 04 国家 / 05 年代 */
  const countryTotal = d.countries.reduce((s, x) => s + x[1], 0);

  /* 06 影人 */
  const maxDir = Math.max(1, ...d.directors.map((x) => x[1]));
  const maxAuth = Math.max(1, ...d.authors.map((x) => x[1]));

  /* 07 短评词云 */
  const reviews = db.records.map((r) => r.review || '').filter(Boolean);
  const words = extractWords(reviews);
  const maxWord = Math.max(1, ...words.map((w) => w[1]));
  const cloudHTML = words.map(([w, n], i) => {
    const lv = n >= maxWord * 0.55 ? 4 : n >= maxWord * 0.3 ? 3 : n >= maxWord * 0.16 ? 2 : 1;
    return `<span class="wc wc-c${i % 5} wc-s${lv}" title="${esc(w)} · 出现 ${n} 次">${esc(w)}</span>`;
  }).join('');

  /* 08 口味迁徙 */
  const periodCol = (p, tag) => {
    const totalG = p.genres.reduce((s, x) => s + x[1], 0) || 1;
    const totalC = p.n || 1;
    return `<div class="ins-period">
      <div class="ins-period-head"><b>${p.from}–${p.to}</b><span>${p.n} 部 · 均分 ${f1(p.avg.avg)}</span></div>
      <div class="ins-period-cols">
        <div><div class="ins-subhead">最常看${tag === 'early' ? '的' : '的'}类型</div>${p.genres.slice(0, 4).map(([g, n]) => `<div class="ins-mini"><span>${esc(g)}</span><i><b style="width:${Math.round((n / p.genres[0][1]) * 100)}%"></b></i><em>${pct(n, p.n)}%</em></div>`).join('')}</div>
        <div><div class="ins-subhead">最常看的国家 / 地区</div>${p.countries.slice(0, 4).map(([g, n]) => `<div class="ins-mini"><span>${esc(g)}</span><i><b style="width:${Math.round((n / p.countries[0][1]) * 100)}%"></b></i><em>${pct(n, p.n)}%</em></div>`).join('')}</div>
      </div>
    </div>`;
  };

  /* 09 书影同名 */
  const pairChips = d.pairs.slice(0, 10).map((p) => `<button type="button" class="ins-pair" data-action="ins-open" data-id="${esc(p.film.id)}"><span class="ins-pair-tag">影</span>${esc(p.film.title)}<span class="ins-pair-x">×</span><span class="ins-pair-tag book">书</span>${esc(p.book.title)}</button>`).join('');

  const yearsSpan = d.yearsWithData.length ? `${d.yearsWithData[0].year}–${d.yearsWithData[d.yearsWithData.length - 1].year}` : '';
  const wantYears = (d.want.length / 3 / 52).toFixed(1);
  const wantReadMonths = Math.ceil(d.wantRead.length / 1);
  const gameHours = Math.round(d.gameMinutes / 60);
  const gameAvgHours = d.playedGames.length ? Math.round((d.gamePlayedMinutes / 60 / d.playedGames.length) * 10) / 10 : 0;

  return `<div class="page insights-page" style="--ins-accent:var(--red)">
    <div class="page-head">
      <div>
        <p class="kicker">Portrait · 数据画像</p>
        <h1 class="page-title">你的文化<em>自画像</em></h1>
        <p class="lede">由 ${d.films.length} 部电影、${d.books.length} 本书${d.games.length ? `、${d.games.length} 款游戏` : ''}、${d.reviewCount} 条短评实时算出。不是打分，只是把你已经做过的事，换一种方式排列给你看。</p>
      </div>
      <div class="mode-switch"><a href="#/insights" class="active" aria-current="page">数据画像</a><a href="#/yearbook">年度年鉴</a></div>
    </div>

    <div class="ins-hero">
      <div class="ins-hero-cell" style="--tint:var(--red)"><b>${totalFilms}</b><span>部电影 · 看过</span><small>另有 ${d.want.length} 部想看</small></div>
      <div class="ins-hero-cell" style="--tint:var(--blue)"><b>${totalBooks}</b><span>本书 · 读过</span><small>另有 ${d.wantRead.length} 本想读</small></div>
      ${hasGames ? `<div class="ins-hero-cell" style="--tint:var(--sage)"><b>${d.playedGames.length}</b><span>款游戏 · 玩过</span><small>另有 ${d.wantPlay.length} 款想玩</small></div>
      <div class="ins-hero-cell" style="--tint:var(--sage)"><b>${gameHours}</b><span>小时 · 游戏总时长</span><small>已玩作品平均 ${gameAvgHours} 小时 / 款</small></div>` : ''}
      <div class="ins-hero-cell" style="--tint:var(--mustard)"><b>${d.ratedCount}</b><span>条我的评分</span><small>电影均分 ${f1(d.avgFilm.avg)} · 书 ${f1(d.avgBook.avg)}</small></div>
      <div class="ins-hero-cell" style="--tint:var(--sage)"><b>${d.reviewCount}</b><span>条短评、书评与评测</span><small>${yearsSpan} · 共 ${d.yearsWithData.length} 年</small></div>
    </div>

    <section class="ins-card">
      <div class="ins-head"><span class="ins-no">01</span><h2>${d.yearsWithData.length} 年的银幕、书页与手柄</h2><span class="en">${d.yearsWithData.length} Years in the Dark</span></div>
      <p class="ins-lead">最丰盛的一年是 <b>${d.peakYear.year}</b>（${d.peakYear.films + d.peakYear.books + d.peakYear.games} 件作品）；看电影最多的是 ${d.peakFilmYear.year} 年（${d.peakFilmYear.films} 部），读书最多的是 ${d.peakBookYear.year} 年（${d.peakBookYear.books} 本）${d.peakGameYear ? `，游戏评测最集中的是 ${d.peakGameYear.year} 年（${d.peakGameYear.games} 款）` : ''}。${d.busiestMonth.count ? `而你最常在 <b>${d.busiestMonth.month} 月</b> 打开一部片子——${d.busiestMonth.count} 次。` : ''}</p>
      <div class="ins-years">${yearCols}</div>
      <div class="ins-legend"><span><i style="background:var(--red)"></i>看过电影</span><span><i style="background:var(--mustard)"></i>读过书</span>${hasGames ? '<span><i style="background:var(--sage)"></i>玩过的游戏（按评测 / 游玩日期）</span>' : ''}<span class="muted">横轴为年份后两位（13 → ${String(d.years[d.years.length - 1].year).slice(2)}）</span></div>
      ${avgSpark}
    </section>

    <div class="ins-grid">
      <section class="ins-card">
        <div class="ins-head"><span class="ins-no">02</span><h2>你如何打分</h2><span class="en">How You Rate</span></div>
        <p class="ins-lead">你一共给出 ${d.ratedCount} 次评分。<b>${pct(d.fiveFilms, totalFilms)}%</b> 的电影拿到 5 星，${lowPct}% 落在 1–2 星——${lowPct <= 8 ? '你的银幕世界相当宽容，只有真的被冒犯时才舍得给低分。' : '你的评价有锋芒，也有自己的尺度。'}</p>
        <div class="ins-rate-head"><span></span><span><i class="lg films"></i>电影 ${totalFilms} 部</span><span><i class="lg books"></i>书 ${totalBooks} 本</span><span></span></div>
        ${ratingRows}
        <p class="ins-note">书比电影更常得到 5 星：读书是你主动挑的，电影有时是随手点开的。</p>
      </section>

      <section class="ins-card">
        <div class="ins-head"><span class="ins-no">03</span><h2>年代罗盘</h2><span class="en">Decades</span></div>
        <p class="ins-lead">你最常回到 <b>${esc((d.decades.slice().sort((a, b) => b[1] - a[1])[0] || ['—'])[0])}</b> 的电影${d.decadeAvg.length ? `；而平均分最高的是 <b>${esc(d.decadeAvg[0][0])}</b>（${f1(d.decadeAvg[0][1])} 分，${d.decadeAvg[0][2]} 部）——${parseInt(d.decadeAvg[0][0], 10) < 1970 ? '越老的片子，你越舍得给高分。' : '那个年代正好长在你的审美上。'}` : '。'}</p>
        <div class="ins-decades">
          ${d.decades.map(([dec, n]) => {
            const h = Math.max(4, Math.round((n / Math.max(1, ...d.decades.map((x) => x[1]))) * 96));
            const avgRow = d.decadeAvg.find((x) => x[0] === dec);
            return `<div class="ins-dec" title="${dec}：${n} 部${avgRow ? `，均分 ${f1(avgRow[1])}` : ''}"><div class="ins-dec-bar-wrap"><i class="ins-dec-bar" style="height:${h}px"></i></div><b>${n}</b><span>${dec.replace('s', '')}</span></div>`;
          }).join('')}
        </div>
        <p class="ins-note">横轴为作品上映年代（如 2010 = 2010–2019 年）；最高的柱子是你看得最多的十年，不是最老的十年。</p>
      </section>

      <section class="ins-card">
        <div class="ins-head"><span class="ins-no">04</span><h2>类型口味</h2><span class="en">Genres</span></div>
        <p class="ins-lead">你看过的最多的类型是 <b>${esc(d.genres[0] ? d.genres[0][0] : '—')}</b>（${d.genres[0] ? d.genres[0][1] : 0} 部）。${d.genreAvg.length ? `但在打分上，平均分最高的是 <b>${esc(d.genreAvg[0][0])}</b>（${f1(d.genreAvg[0][1])} 分，${d.genreAvg[0][2]} 部）——你常看什么，和什么最打动你，是两回事。` : ''}</p>
        <div class="ins-two-col">
          <div>
            <div class="ins-subhead">最常看的类型 <small>部数</small></div>
            ${barRows(d.genres.slice(0, 8), { color: 'red', unit: '' })}
          </div>
          <div>
            <div class="ins-subhead">平均分最高的类型 <small>我的评分均值（≥5 部）</small></div>
            ${barRows(d.genreAvg.slice(0, 6).map(([g, a, n]) => [g, f1(a), ` (${n})`]), { color: 'sage', max: 5 })}
          </div>
        </div>
        <p class="ins-note">只统计规范类型名；豆瓣标签里混入的国家名、人名已排除。</p>
      </section>

      <section class="ins-card">
        <div class="ins-head"><span class="ins-no">05</span><h2>你从哪些地方看电影</h2><span class="en">Where the Films Come From</span></div>
        <p class="ins-lead">${d.watched.length} 部电影来自 <b>${d.countries.length}</b> 个国家和地区。<b>${esc(d.countries[0][0])}</b> 以 ${d.countries[0][1]} 部遥遥领先${d.countries[1] ? `，其后是 ${esc(d.countries[1][0])}（${d.countries[1][1]} 部）与 ${esc(d.countries[2][0])}（${d.countries[2][1]} 部）` : ''}。</p>
        ${barRows(d.countries.slice(0, 8), { color: 'blue', total: countryTotal, linkFn: null })}
        <p class="ins-note">按「国家 / 地区」拆分统计（一部合拍片会分别计入每个国家）。</p>
      </section>

      <section class="ins-card">
        <div class="ins-head"><span class="ins-no">06</span><h2>影人与作者</h2><span class="en">Directors & Authors</span></div>
        <p class="ins-lead">你的片单里出现最多的导演是 <b>${esc(d.directors[0] ? d.directors[0][0] : '—')}</b>${d.directors[0] ? `（${d.directors[0][1]} 部）` : ''}；书架上，<b>${esc(d.authors[0] ? d.authors[0][0] : '—')}</b> 是你读得最多的作者${d.authors[0] ? `（${d.authors[0][1]} 本）` : ''}。点名字可以去看 Ta 的全部作品。</p>
        <div class="ins-two-col">
          <div>
            <div class="ins-subhead">导演 · 看过最多的</div>
            ${barRows(d.directors.slice(0, 8), { color: 'red', linkFn: (name) => `#/library?tab=film&creator=${encodeURIComponent(name)}` })}
          </div>
          <div>
            <div class="ins-subhead">作者 · 读过最多的</div>
            ${barRows(d.authors.slice(0, 6), { color: 'mustard', linkFn: (name) => `#/library?tab=book&creator=${encodeURIComponent(name)}` })}
          </div>
        </div>
        <p class="ins-note">只展示前几名；点任意名字可在收藏里查看 Ta 的全部作品。</p>
      </section>

      <section class="ins-card">
        <div class="ins-head"><span class="ins-no">07</span><h2>你写下的词</h2><span class="en">Words You Wrote</span></div>
        <p class="ins-lead">从 ${reviews.length} 条短评、书评与游戏评测里，自动找出出现最多的词（去掉“电影”“导演”这类通用词）。它们拼起来，就是你的影评口吻。</p>
        ${words.length ? `<div class="wordcloud">${words.slice(0, 26).map(([w, n], i) => {
          const lv = n >= maxWord * 0.55 ? 4 : n >= maxWord * 0.3 ? 3 : n >= maxWord * 0.16 ? 2 : 1;
          return `<span class="wc wc-c${i % 5} wc-s${lv}" title="${esc(w)} · 出现 ${n} 次">${esc(w)}</span>`;
        }).join('')}</div>` : '<p class="ins-note">短评还不够多，多写几条，这里就会长出你的词云。</p>'}
        <p class="ins-note">按 2–4 字词组频次统计，纯本地计算；同一个词的不同语境没有被区分。</p>
      </section>

      <section class="ins-card ins-wide">
        <div class="ins-head"><span class="ins-no">08</span><h2>口味的迁徙</h2><span class="en">A Shift of Taste</span></div>
        <p class="ins-lead">把最初五年（${d.early.from}–${d.early.to}，${d.early.n} 部）与最近五年（${d.recent.from}–${d.recent.to}，${d.recent.n} 部）并排放：${d.risenCountry ? `国家从「${esc(d.early.countries[0][0])}」的绝对主场，多了 <b>${esc(d.risenCountry[0])}</b> 的新位置` : '视野依然开阔'}${d.risenGenre ? `；类型上，<b>${esc(d.risenGenre[0])}</b> 悄悄挤进了前五。` : '。'}</p>
        <div class="ins-periods">
          ${periodCol(d.early, 'early')}
          <div class="ins-period-arrow">→</div>
          ${periodCol(d.recent, 'recent')}
        </div>
        <p class="ins-note">百分比为该时期内的占比（一部片可计入多个类型）。</p>
      </section>

      ${hasGames ? `<section class="ins-card ins-wide">
        <div class="ins-head"><span class="ins-no">09</span><h2>玩过的世界</h2><span class="en">Press Start</span></div>
        <p class="ins-lead">你在 Steam 上有 <b>${d.games.length}</b> 款游戏${d.playedGames.length ? `，其中 ${d.playedGames.length} 款玩过、累计 <b>${gameHours}</b> 小时` : ''}${d.topGames[0] ? `；花时间最多的是《${esc(d.topGames[0].c.title)}》（${d.topGames[0].hours} 小时）` : ''}${d.gameGenres[0] ? `，最常玩的类型是 <b>${esc(d.gameGenres[0][0])}</b>（${d.gameGenres[0][1]} 款）` : ''}。${d.gameReviewed ? `你还为 ${d.gameReviewed} 款游戏写下了评测。` : ''}</p>
        <div class="ins-two-col">
          <div>
            <div class="ins-subhead">游玩时长 TOP 8 <small>小时</small></div>
            ${barRows(d.topGames.map((g) => [g.c.title, g.hours]), { color: 'sage', unit: ' h' })}
          </div>
          <div>
            <div class="ins-subhead">最常玩的游戏类型 <small>款数</small></div>
            ${barRows(d.gameGenres.slice(0, 6), { color: 'mustard', unit: '' })}
            ${d.gameRecent.length ? `<div class="ins-subhead" style="margin-top:12px">最近在玩</div><div class="ins-recent-games">${d.gameRecent.slice(0, 4).map((c) => { const rr = getRecordForContent(c.id) || {}; const h = rr.playtime_minutes ? Math.round((rr.playtime_minutes / 60) * 10) / 10 : 0; return `<button type="button" class="tag sage" data-action="ins-open" data-id="${esc(c.id)}" style="border:none;cursor:pointer">${esc(c.title)}${h ? ` · ${h}h` : ''}</button>`; }).join('')}</div>` : ''}
          </div>
        </div>
        <p class="ins-note">按 Steam Web API 的完整游戏库统计（${d.games.length} 款，2026-12-23 同步）：游玩时长为 Steam 记录的总时长；评测 ${d.gameReviewed} 条。游戏按评测日期 / 最后游玩日期计入年度柱图；另有 ${d.wantPlay.length} 款在「想玩」清单里（未玩过的已拥有游戏 + 愿望单）。</p>
      </section>` : ''}

      <section class="ins-card">
        <div class="ins-head"><span class="ins-no">${hasGames ? '10' : '09'}</span><h2>同一个故事，两种讲法</h2><span class="en">Read &amp; Watched</span></div>
        <p class="ins-lead">有 <b>${d.pairs.length}</b> 部作品你既读了书，又看了电影。它们是两份互为注释的文本——点一下可以看你的评分与短评。</p>
        ${d.pairs.length ? `<div class="ins-pairs">${pairChips}</div>` : '<p class="ins-note">还没有书影同名的作品。</p>'}
        <p class="ins-note">按书名 / 原名与片名 / 原名精确匹配得出；这里列出前 10 组，完整对读见「探索 → 从书页到银幕」专题。</p>
      </section>

      <section class="ins-card ins-wish">
        <div class="ins-head"><span class="ins-no">${hasGames ? '11' : '10'}</span><h2>待看与想玩清单的重量</h2><span class="en">The Weight of Want</span></div>
        <div class="ins-wish-nums">
          <div><b>${d.want.length}</b><span>部电影 · 想看</span></div>
          <div><b>${d.wantRead.length}</b><span>本书 · 想读</span></div>
          ${hasGames ? `<div><b>${d.wantPlay.length}</b><span>款游戏 · 想玩</span></div>` : ''}
        </div>
        <p class="ins-lead">如果每周看 3 部电影、每月读 1 本书，清空这张清单大约需要 <b>${wantYears} 年</b> 和 <b>${Math.max(1, Math.round(wantReadMonths / 12))} 年</b>。</p>
        <p class="ins-note">待看清单不是任务。它只是你和未来的自己约好的一些下午——不知道从哪部开始的话，交给随机：</p>
        <a class="btn btn-primary btn-sm" href="#/pick" style="align-self:flex-start">${icon('shuffle', 15)} 去随机抽一部</a>
      </section>
    </div>

    <div class="storage-note">${icon('info', 14)}<span>以上图表全部由本机数据实时计算（纯本地统计，无大模型、无联网），统计「看过」的电影、「读过」的书与「玩过 / 在玩」的游戏；想看 / 想读 / 想玩只计入待看清单。</span></div>
  </div>`;
}

export function mount(root) {
  const page = root.querySelector('.page');
  if (!page) return;
  page.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action="ins-open"]');
    if (el) openContentDetail(el.dataset.id);
  });
}
