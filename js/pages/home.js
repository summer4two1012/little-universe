// Little Universe · 首页：个人宇宙的入口

import {
  getDB, logReview, getRecordForContent, getContent, getCollection, getCollectionItems,
} from '../store.js';
import { esc, fmtDate, toast, icon, todayISO } from '../ui.js';
import { REVIEW_KINDS } from '../data/presets.js';
import { posterCardHTML, noteCardHTML, noteMeta, coverHTML, starsHTML } from '../views.js';
import { openContentDetail, openContentForm } from '../features/content.js';
import { navigate } from '../app.js';

let recallKey = null;
let quickKind = 'film';

const QUICK_PLACEHOLDER = {
  film: '刚看完的是什么电影？写下名字',
  book: '刚读完的是什么书？写下名字',
  game: '刚玩完 / 通关的是什么游戏？写下名字',
};

const WEEKDAYS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

function greetingForHour(h) {
  if (h < 5) return '夜深了';
  if (h < 11) return '早上好';
  if (h < 13) return '中午好';
  if (h < 18) return '下午好';
  return '晚上好';
}

function orbitBadgeHTML() {
  return `<svg class="orbit-badge" viewBox="0 0 200 200" aria-hidden="true">
    <defs><path id="lu-orbit-path" d="M100,100 m-80,0 a80,80 0 1,1 160,0 a80,80 0 1,1 -160,0"/></defs>
    <ellipse cx="100" cy="100" rx="74" ry="26" fill="none" stroke="#231F1A" stroke-width="1.5" transform="rotate(-22 100 100)" opacity=".65"/>
    <circle cx="100" cy="100" r="40" fill="#C4442C"/>
    <text x="100" y="110" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-weight="700" font-size="30" fill="#FBF4E6">LU</text>
    <circle cx="163" cy="62" r="8" fill="#D9A035"/>
    <g class="orbit-spin">
      <text class="orbit-text"><textPath href="#lu-orbit-path" startOffset="0">A LITTLE UNIVERSE OF YOUR OWN · EST. 2026 · CAPTURE FIRST ·</textPath></text>
    </g>
  </svg>`;
}

function captureKindsHTML() {
  return REVIEW_KINDS.map((k) => `<button type="button" class="seal-chip${k.key === quickKind ? ' active' : ''}" data-kind="${k.key}" data-type="${k.key}" aria-pressed="${k.key === quickKind}"><span class="seal">${k.seal}</span>${k.label}</button>`).join('');
}

function pickRecall(db) {
  const pool = [
    ...db.journal.map((j) => ({ type: 'journal', id: j.id })),
    ...db.contents.map((c) => ({ type: 'content', id: c.id })),
  ];
  if (!pool.length) return null;
  if (recallKey) {
    const same = pool.find((p) => `${p.type}:${p.id}` === recallKey);
    if (same && pool.length === 1) return same;
  }
  let next;
  let guard = 0;
  do {
    next = pool[Math.floor(Math.random() * pool.length)];
    guard += 1;
  } while (pool.length > 1 && `${next.type}:${next.id}` === recallKey && guard < 12);
  recallKey = `${next.type}:${next.id}`;
  return next;
}

function recallHTML(db) {
  const pick = pickRecall(db);
  if (!pick) {
    return `<div class="recall">
      <span class="kicker">抽一张 · Recall</span>
      <p class="recall-body">档案馆才刚刚开张。等你收进第一部电影、第一条手记，这里会随机给你翻出旧东西。</p>
      <div class="recall-foot"><span class="recall-meta">Nothing to recall yet</span></div>
    </div>`;
  }
  let inner = '';
  let meta = '';
  if (pick.type === 'journal') {
    const j = db.journal.find((x) => x.id === pick.id);
    if (!j) return '';
    const metaType = noteMeta(j);
    inner = j.entry_type === 'quote'
      ? `<div class="recall-body">“${esc(j.body || j.title)}”</div>`
      : `<div class="recall-body plain">${esc((j.body || j.title || '').slice(0, 160))}</div>`;
    meta = `${metaType.label} · ${fmtDate(j.entry_date, 'cn')} · 随手记`;
    return `<div class="recall">
      <span class="kicker">抽一张 · Recall</span>
      ${inner}
      <div class="recall-meta">${esc(meta)}</div>
      <div class="recall-foot">
        <button type="button" class="btn btn-sm" data-action="recall-again">${icon('shuffle', 15)} 再抽一张</button>
        <button type="button" class="text-btn" data-action="recall-open" data-kind="journal" data-id="${esc(j.id)}" style="color:var(--mustard)">去随手记看看 →</button>
      </div>
    </div>`;
  }
  const c = getContent(pick.id);
  if (!c) return '';
  const r = getRecordForContent(c.id);
  const line = (r && r.review) || c.description || '';
  inner = `<div class="recall-body">${esc(c.title)}${c.original_title ? ` <span style="font-family:var(--latin);font-style:italic;font-size:15px;opacity:.7">${esc(c.original_title)}</span>` : ''}</div>
    ${line ? `<p style="font-family:var(--sans);font-size:14px;line-height:1.7;opacity:.86;margin:0 0 10px">${esc(line)}</p>` : ''}`;
  meta = [c.content_type === 'book' ? '书籍' : c.content_type === 'game' ? '游戏' : '电影', c.year, c.creator].filter(Boolean).join(' · ');
  return `<div class="recall">
    <span class="kicker">抽一张 · Recall</span>
    ${inner}
    <div class="recall-meta">${esc(meta)}</div>
    <div class="recall-foot">
      <button type="button" class="btn btn-sm" data-action="recall-again">${icon('shuffle', 15)} 再抽一张</button>
      <button type="button" class="text-btn" data-action="open-content" data-id="${esc(c.id)}" style="color:var(--mustard)">打开这条收藏 →</button>
    </div>
  </div>`;
}

export function render(ctx) {
  const db = getDB();
  const now = new Date();
  const hour = now.getHours();
  const dateStr = `${now.getFullYear()} 年 ${now.getMonth() + 1} 月 ${now.getDate()} 日`;
  const films = db.contents.filter((c) => c.content_type === 'film');
  const books = db.contents.filter((c) => c.content_type === 'book');
  const games = db.contents.filter((c) => c.content_type === 'game');
  const notes = db.journal;

  const filmWantN = db.contents.filter((c) => c.content_type === 'film' && (getRecordForContent(c.id) || {}).status === 'want_to_watch').length;
  const bookWantN = db.contents.filter((c) => c.content_type === 'book' && (getRecordForContent(c.id) || {}).status === 'want_to_read').length;
  const gameWantN = db.contents.filter((c) => c.content_type === 'game' && (getRecordForContent(c.id) || {}).status === 'want_to_play').length;

  // 最近收藏：按「看完 / 读完 / 玩完 / 标记」的日期排，让三种媒介混在一起；没有日期的按加入时间
  const recentStamp = (c) => {
    const r = getRecordForContent(c.id) || {};
    return r.finished_at || r.marked_at || c.created_at || '';
  };
  const recentContents = [...db.contents]
    .sort((a, b) => String(recentStamp(b)).localeCompare(String(recentStamp(a))))
    .slice(0, 8);
  // 全新设备（只有初始样例数据）：提示数据不会跟着链接走，引导恢复备份
  const isFreshSeed = db.contents.length > 0
    && db.contents.every((c) => String(c.id).startsWith('film-sample-'))
    && db.collections.every((c) => c.source === 'sample')
    && db.journal.length === 0;
  const recentNotes = [...notes]
    .sort((a, b) => String(b.entry_date || b.created_at).localeCompare(String(a.entry_date || a.created_at)))
    .slice(0, 3);
  // 首页只展示 3 个专题：有多个时按「一年中的第几天」轮换，让首页每天有点不一样
  const allCols = db.collections;
  const dayIdx = Math.floor((Date.now() - new Date(now.getFullYear(), 0, 0)) / 86400000);
  const collections = allCols.length <= 3
    ? allCols
    : Array.from({ length: 3 }, (_, i) => allCols[(dayIdx + i) % allCols.length]);

  return `<div class="page home-page">
    ${isFreshSeed ? `<section class="fresh-banner" aria-label="提示">
      <div class="fb-text">${icon('info', 17)}<div><b>这台设备还没有你的数据，现在显示的是初始样例。</b><span>数据只保存在各自设备的浏览器里，不会跟着链接走。如果你在电脑上用过，请在右上角 ⚙ 设置 → 从 JSON 备份恢复，选择之前导出的备份文件（例如 little-universe-backup-2026-12-23-v4.json）。</span></div></div>
      <button type="button" class="btn btn-primary btn-sm" data-action="fresh-open-settings">去恢复备份</button>
    </section>` : ''}
    <section class="home-hero">
      <div>
        <div class="hero-date">${esc(dateStr)} · ${WEEKDAYS[now.getDay()]}</div>
        <h1 class="hero-title">${greetingForHour(hour)}。<br>把值得记住的事，<span class="hl">慢慢收进来。</span></h1>
        <p class="hero-sub">这里收藏你看过的电影、读过的书、玩过的游戏，还有那些一闪而过的念头与瞬间。</p>
        <p class="hero-en">A little universe of your own — capture first, organize later.</p>
      </div>
      <div class="orbit-wrap">${orbitBadgeHTML()}</div>
    </section>

    <section class="capture-card" aria-label="快速记短评">
      <div class="capture-top">
        <span class="capture-title"><span class="pen-dot"></span>刚看完 / 读完 / 玩过？记两句</span>
        <span class="capture-date">${esc(fmtDate(todayISO()))}</span>
      </div>
      <div class="capture-types" id="home-capture-types">${captureKindsHTML()}</div>
      <input class="input" id="home-capture-title" placeholder="${esc(QUICK_PLACEHOLDER[quickKind])}" aria-label="作品名" autocomplete="off" style="margin-bottom:8px">
      <textarea class="textarea" id="home-capture-body" rows="3" placeholder="两三句感受就行：最打动你的、最想吐槽的、一句台词……" aria-label="短评"></textarea>
      <div class="capture-foot">
        <span class="capture-hint"><kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>Enter</kbd> 记下 · 收藏里已有同名作品会自动同步短评</span>
        <button type="button" class="btn btn-primary" id="home-capture-save">${icon('pen', 16)} 记下短评</button>
      </div>
      <div class="quick-add-row">
        <span class="capture-hint" style="margin-right:2px">或者，先记一部作品：</span>
        <button type="button" class="btn btn-line btn-sm" data-action="add-film">${icon('film', 15)} ＋ 标记电影</button>
        <button type="button" class="btn btn-line btn-sm" data-action="add-book">${icon('book', 15)} ＋ 添加书籍</button>
        <button type="button" class="btn btn-line btn-sm" data-action="add-game">${icon('game', 15)} ＋ 添加游戏</button>
      </div>
    </section>

    <section class="stats-row" aria-label="档案馆统计">
      <a class="stat-ticket" href="#/library" style="--tint:var(--red)">
        <span class="st-label">电影</span><span class="st-num">${films.length}</span><span class="st-en">films</span>
      </a>
      <a class="stat-ticket" href="#/library?tab=book" style="--tint:var(--blue)">
        <span class="st-label">书籍</span><span class="st-num">${books.length}</span><span class="st-en">books</span>
      </a>
      <a class="stat-ticket" href="#/library?tab=game" style="--tint:var(--sage)">
        <span class="st-label">游戏</span><span class="st-num">${games.length}</span><span class="st-en">games</span>
      </a>
      <a class="stat-ticket" href="#/journal" style="--tint:var(--mustard)">
        <span class="st-label">手记</span><span class="st-num">${notes.length}</span><span class="st-en">notes</span>
      </a>
      <a class="stat-ticket" href="#/discover" style="--tint:var(--plum)">
        <span class="st-label">专题</span><span class="st-num">${db.collections.length}</span><span class="st-en">collections</span>
      </a>
    </section>

    ${(filmWantN + bookWantN + gameWantN) > 0 ? `<section class="pick-band" aria-label="随机推荐">
      <div class="pick-band-text">
        <span class="kicker plain red">Pick · 今天看什么</span>
        <p><b>${filmWantN}</b> 部电影、<b>${bookWantN}</b> 本书${gameWantN ? `、<b>${gameWantN}</b> 款游戏` : ''}在「想看」里等你。不想挑？掷一次骰子，抽到不喜欢就换一部。</p>
      </div>
      <div class="pick-band-actions">
        <a class="btn btn-ink btn-sm" href="#/pick?type=film&draw=1">${icon('shuffle', 15)} 抽一部电影</a>
        <a class="btn btn-line btn-sm" href="#/pick?type=book&draw=1">${icon('shuffle', 15)} 抽一本书</a>
        ${gameWantN ? `<a class="btn btn-line btn-sm" href="#/pick?type=game&draw=1">${icon('shuffle', 15)} 抽一款游戏</a>` : ''}
        <a class="text-btn" href="#/pick">随机推荐页 →</a>
      </div>
    </section>` : ''}

    ${(() => {
      const watchedN = db.contents.filter((c) => c.content_type === 'film' && (getRecordForContent(c.id) || {}).status === 'watched').length;
      const readN = db.contents.filter((c) => c.content_type === 'book' && (getRecordForContent(c.id) || {}).status === 'read').length;
      const playedN = db.contents.filter((c) => c.content_type === 'game' && ['played', 'playing'].includes((getRecordForContent(c.id) || {}).status)).length;
      if (watchedN + readN + playedN < 5) return '';
      return `<a class="home-insight-link" href="#/insights">${icon('sparkle', 15)} <span><b>${watchedN}</b> 部电影、<b>${readN}</b> 本书${playedN ? `、<b>${playedN}</b> 款游戏` : ''}算出的你：评分、类型、年代、影人与短评词云</span><em>查看数据画像 →</em></a>`;
    })()}

    <div class="home-grid">
      <div>
        <div class="section-head">
          <span class="sec-no">01</span><h2>最近收藏</h2><span class="sec-rule"></span>
          <a class="sec-more" href="#/library">全部收藏 →</a>
        </div>
        ${recentContents.length
          ? `<div class="poster-strip">${recentContents.map((c) => posterCardHTML(c, getRecordForContent(c.id) || {}, { showSample: true })).join('')}</div>`
          : `<div class="empty"><span class="empty-mark">藏</span><h3>收藏还是空的</h3><p>先添加一部电影或一本书，它们会以海报墙的方式留在这里。</p><div class="empty-actions"><button type="button" class="btn btn-primary btn-sm" data-action="add-film">＋ 添加电影</button></div></div>`}

        <div style="height:26px"></div>

        <div class="section-head">
          <span class="sec-no">02</span><h2>最近记录</h2><span class="sec-rule"></span>
          <a class="sec-more" href="#/journal">全部手记 →</a>
        </div>
        ${recentNotes.length
          ? `<div class="note-mini-list">${recentNotes.map((j) => {
            const meta = noteMeta(j);
            const colorMap = { thought: 'var(--red)', observation: 'var(--mustard)', quote: 'var(--sage)', moment: 'var(--blue)', link: 'var(--plum)' };
            return `<button type="button" class="note-mini ${esc(j.entry_type)}" data-action="open-note" data-id="${esc(j.id)}" style="--c:${colorMap[j.entry_type] || 'var(--red)'}">
              <div class="nm-meta"><span>${esc(meta.seal)} · ${esc(meta.label)}</span><span class="dot"></span><span>${esc(fmtDate(j.entry_date, 'cn-short'))}</span></div>
              <div class="nm-body">${esc(j.body || j.title || '')}</div>
            </button>`;
          }).join('')}</div>`
          : `<div class="empty"><span class="empty-mark">记</span><h3>还没有手记</h3><p>从一句没头没尾的话开始也可以。上面的输入框，几秒就能记完。</p></div>`}
      </div>

      <div>
        <div class="section-head">
          <span class="sec-no">03</span><h2>正在进行的专题</h2><span class="sec-rule"></span>
          <a class="sec-more" href="#/discover">探索 →</a>
        </div>
        ${collections.length
          ? `<div class="collection-cards">${collections.map((c) => {
            const items = getCollectionItems(c.id);
            const covers = items.filter((i) => i.item_type === 'content').map((i) => getContent(i.item_id)).filter(Boolean).slice(0, 3);
            return `<a class="collection-card" href="#/collections/${esc(c.id)}">
              <span class="cc-mark" style="--tint:${esc(c.tint || '#F5E6C2')}"></span>
              <div class="cc-top"><span class="cc-title">${esc(c.title)}</span>${c.source === 'curated' ? `<span class="badge">${esc(c.category || '策展')}策展</span>` : (c.source === 'sample' ? '<span class="badge red">初始样例</span>' : '')}</div>
              ${c.subtitle ? `<div class="cc-sub">${esc(c.subtitle)}</div>` : ''}
              <p class="cc-desc">${esc(c.description || '还没有写专题说明。')}</p>
              <div class="cc-foot">
                <span class="cc-stack">${covers.map((fc) => `<span class="cover-box mini-cover" style="display:inline-block;position:relative;overflow:hidden">${coverHTML(fc)}</span>`).join('')}</span>
                <span class="cc-count">${items.length} 条内容 →</span>
              </div>
            </a>`;
          }).join('')}</div>`
          : `<div class="empty"><span class="empty-mark">题</span><h3>还没有专题</h3><p>去「探索」里挑一个感兴趣的主题，或者创建一个属于自己的专题。</p><div class="empty-actions"><a class="btn btn-line btn-sm" href="#/discover">去探索</a></div></div>`}

        <div style="height:22px"></div>
        <div id="home-recall">${recallHTML(db)}</div>
      </div>
    </div>

    <div class="storage-note">
      ${icon('lock', 14)}
      <span>所有内容只保存在这台设备的浏览器里，不会自动跨设备同步；清理浏览器数据可能丢失。建议偶尔去右上角「设置」导出一次 JSON 备份。</span>
    </div>
  </div>`;
}

export function mount(root, ctx) {
  const ta = root.querySelector('#home-capture-body');
  const titleInput = root.querySelector('#home-capture-title');
  const kindWrap = root.querySelector('#home-capture-types');
  const saveBtn = root.querySelector('#home-capture-save');

  if (kindWrap) {
    kindWrap.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-kind]');
      if (!b) return;
      quickKind = b.dataset.kind;
      kindWrap.innerHTML = captureKindsHTML();
      if (titleInput) titleInput.placeholder = QUICK_PLACEHOLDER[quickKind] || QUICK_PLACEHOLDER.film;
    });
  }

  const save = () => {
    if (!ta || !titleInput) return;
    const title = titleInput.value.trim();
    const body = ta.value.trim();
    if (!title) { toast('先写下作品名', { icon: 'info' }); titleInput.focus(); return; }
    if (!body) { toast('写两句感受再记下吧', { icon: 'info' }); ta.focus(); return; }
    try {
      const res = logReview({ kind: quickKind, title, body });
      titleInput.value = '';
      ta.value = '';
      if (res.matched && res.content) toast(`已记下短评，并同步到《${res.content.title}》`, { icon: 'check' });
      else toast('已记下短评 · 收藏里还没有同名作品，等新数据同步时会自动匹配', { icon: 'check', duration: 4200 });
    } catch (err) {
      toast(err.message || '保存失败', { icon: 'info' });
    }
  };
  if (saveBtn) saveBtn.addEventListener('click', save);
  [ta, titleInput].forEach((el) => {
    if (!el) return;
    el.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        save();
      }
    });
  });

  const page = root.querySelector('.page');
  if (!page) return;
  page.addEventListener('click', (e) => {
    const freshSet = e.target.closest('[data-action="fresh-open-settings"]');
    if (freshSet) { import('../features/settings.js').then((m) => m.openSettings()); return; }
    const addFilm = e.target.closest('[data-action="add-film"]');
    if (addFilm) { openContentForm({ kind: 'film' }); return; }
    const addBook = e.target.closest('[data-action="add-book"]');
    if (addBook) { openContentForm({ kind: 'book' }); return; }
    const addGame = e.target.closest('[data-action="add-game"]');
    if (addGame) { openContentForm({ kind: 'game' }); return; }
    const openC = e.target.closest('[data-action="open-content"]');
    if (openC) { openContentDetail(openC.dataset.id); return; }
    const again = e.target.closest('[data-action="recall-again"]');
    if (again) {
      const box = root.querySelector('#home-recall');
      if (box) box.innerHTML = recallHTML(getDB());
      return;
    }
    const note = e.target.closest('[data-action="open-note"]');
    if (note) { navigate(`/journal?highlight=${encodeURIComponent(note.dataset.id)}`); return; }
    const recOpen = e.target.closest('[data-action="recall-open"]');
    if (recOpen) { navigate(`/journal?highlight=${encodeURIComponent(recOpen.dataset.id)}`); }
  });
}
