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
  db.contents.forEach((c) => {
    const r = getRecordForContent(c.id) || {};
    const y = yearOf(workDate(r));
    if (y !== year) return;
    if (c.content_type === 'book') {
      if (r.status === 'read' || r.status === 'reading' || r.status === 'paused') bookItems.push({ c, r });
    } else if (r.status === 'watched') {
      filmItems.push({ c, r });
    }
  });
  const notes = db.journal.filter((j) => yearOf(j.entry_date) === year)
    .sort((a, b) => String(a.entry_date).localeCompare(String(b.entry_date)));

  return { filmItems, bookItems, notes, works: [...filmItems, ...bookItems] };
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

function summaryText(year, data) {
  const { filmItems, bookItems, notes } = data;
  return `我的 ${year} 文化年鉴（Little Universe）：看过 ${filmItems.length} 部电影，读过 ${bookItems.length} 本书，写下 ${notes.length} 条手记。`;
}

function renderYear(year, db) {
  const data = collectYear(year);
  const { filmItems, bookItems, notes, works } = data;
  const hasData = works.length > 0 || notes.length > 0;
  const years = availableYears(db);

  const rated = works.filter(({ r }) => r.personal_rating).sort((a, b) => b.r.personal_rating - a.r.personal_rating);
  const topWork = rated[0] || null;
  const topDirectors = topCount(filmItems, ({ c }) => c.creator);
  const topAuthors = topCount(bookItems, ({ c }) => c.creator);
  const topCountries = topCount(filmItems, ({ c }) => c.country_or_region);
  const topGenres = topCount(works, ({ c }) => c.genres || []);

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

  const cover = `<div class="yearbook-cover">
    <div class="yb-kicker">Little Universe Yearbook · 年度回顾</div>
    <div class="yb-year">${year}</div>
    <div class="yb-title">我的文化年鉴</div>
    <div class="yb-sub">A year of films, books, notes & little moments.</div>
    <div class="yb-stamp">PRIVATE<br>ARCHIVE<br>${year}</div>
  </div>`;

  const selector = `<div class="year-selector" role="tablist" aria-label="选择年份">
    ${years.map((y) => `<button type="button" class="chip${y === year ? ' active' : ''}" data-action="yb-year" data-year="${y}" role="tab" aria-selected="${y === year}">${y} 年</button>`).join('')}
  </div>`;

  if (!hasData) {
    return `<div class="page yearbook-page">
      <div class="page-head">
        <div>
          <p class="kicker">Yearbook · 年度回顾</p>
          <h1 class="page-title">一本只写给你看的<em>文化年鉴</em></h1>
          <p class="lede">把一年的观看、阅读、记录和兴趣变化，整理成一本可以回看的个人年鉴。数据全部来自你自己的收藏与手记。</p>
        </div>
      </div>
      ${selector}
      ${cover}
      <div class="empty" style="padding:34px 18px">
        <span class="empty-mark">${year}</span>
        <h3>${year} 年的年鉴还空着</h3>
        <p>年鉴只统计「有日期」的记录：在收藏详情里填上「看完 / 读完日期」，或给随手记填上日期，它们就会出现在对应的年份里。</p>
        <p style="font-size:12px;color:var(--faint)">目前档案馆里共有 ${db.contents.filter((c) => c.content_type === 'film').length} 部电影、${db.contents.filter((c) => c.content_type === 'book').length} 本书、${db.journal.length} 条手记；初始样例的 9 部影片没有填写日期，所以暂时不计入年鉴。</p>
        <div class="empty-actions">
          <a class="btn btn-primary btn-sm" href="#/library">去收藏里补日期</a>
          <a class="btn btn-line btn-sm" href="#/journal">去写一条带日期的手记</a>
        </div>
      </div>
    </div>`;
  }

  const actionBar = `<div class="yb-actions no-print">
    <button type="button" class="btn btn-primary btn-sm" data-action="yb-share">${icon('share', 15)} 分享这一年</button>
    <button type="button" class="btn btn-line btn-sm" data-action="yb-copy">${icon('copy', 15)} 复制年度摘要</button>
    <button type="button" class="btn btn-line btn-sm" data-action="yb-print">${icon('printer', 15)} 打印 / 存为 PDF</button>
  </div>`;

  return `<div class="page yearbook-page">
    <div class="page-head no-print">
      <div>
        <p class="kicker">Yearbook · 年度回顾</p>
        <h1 class="page-title">一本只写给你看的<em>文化年鉴</em></h1>
        <p class="lede">把一年的观看、阅读、记录和兴趣变化，整理成一本可以回看的个人年鉴。默认私人，分享由你主动触发。</p>
      </div>
    </div>
    ${selector}
    ${actionBar}
    ${cover}

    <div class="yb-numbers">
      <div class="yb-num"><b>${filmItems.length}</b><span>部电影</span></div>
      <div class="yb-num"><b>${bookItems.length}</b><span>本书</span></div>
      <div class="yb-num"><b>${notes.length}</b><span>条手记</span></div>
    </div>

    <div class="yb-two-col">
      <section class="yb-section">
        <h3>年度之最 <small>Top of the year</small></h3>
        ${topWork ? `<div class="yb-top-work">
          <div class="cover-box cover" style="position:relative;overflow:hidden">${coverHTML(topWork.c)}</div>
          <div class="info">
            <h4>《${esc(topWork.c.title)}》</h4>
            <div class="sub">${esc([topWork.c.content_type === 'book' ? '书籍' : '电影', topWork.c.year, topWork.c.creator].filter(Boolean).join(' · '))}</div>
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
      <div class="collage">${works.slice(0, 24).map(({ c }) => `<a href="#/library?tab=${c.content_type === 'book' ? 'book' : 'film'}" data-action="yb-open" data-id="${esc(c.id)}" title="${esc(c.title)}" aria-label="${esc(c.title)}"><span class="cover-box" style="display:block;width:100%;height:100%;position:relative;overflow:hidden">${coverHTML(c)}</span></a>`).join('')}</div>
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

    <div class="storage-note">${icon('lock', 14)}<span>年鉴由本机数据实时计算，只统计带日期的观看 / 阅读记录与手记；分享或打印只有你主动点击时才会发生。</span></div>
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
