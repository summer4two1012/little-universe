// Little Universe · 探索：灵感主题、我的专题、意外的连接

import {
  getDB, getContent, getRecordForContent, getCollection, getCollectionItems,
  addCollection, updateCollection, deleteCollection, undoDelete,
  addCollectionItem, removeCollectionItem, addJournal,
} from '../store.js';
import {
  esc, icon, toast, confirmDialog, openModal, debounce, normalizeDate, todayISO, hashString,
} from '../ui.js';
import { THEMES, THEME_MAP, JOURNAL_TYPE_MAP } from '../data/presets.js';
import { posterCardHTML, noteCardHTML, coverHTML, safeUrl, tagColor, starsHTML } from '../views.js';
import { openContentDetail } from '../features/content.js';
import { navigate } from '../app.js';

const TINTS = ['#F3DFD6', '#F5E6C2', '#E2E8D8', '#DCE6EA', '#EBDDE1', '#EFE4D0'];

let connPair = null;
let collFilter = 'all';
const CAT_ORDER = ['主题', '类型', '影人', '年代', '书单', '互文'];

export function title(ctx) {
  const path = (ctx.route && ctx.route.path) || '';
  if (path.startsWith('/theme/')) {
    const t = THEME_MAP[ctx.params[0]];
    return t ? `主题 · ${t.title}` : '探索';
  }
  if (path.startsWith('/collections/')) {
    const c = getCollection(ctx.params[0]);
    return c ? `专题 · ${c.title}` : '专题';
  }
  return '探索';
}

/* ------------------------------------------------------------------ */
/* 本地匹配：按主题关键词在收藏与手记里找相关内容                        */
/* ------------------------------------------------------------------ */

function matchTheme(theme) {
  const kws = theme.keywords || [];
  if (!kws.length) return { contents: [], notes: [], scores: new Map() };
  const db = getDB();
  const scores = new Map();
  const scoreOf = (text, weightMap) => {
    let s = 0;
    const lower = String(text || '').toLowerCase();
    kws.forEach((kw) => {
      if (lower.includes(kw.toLowerCase())) s += 1;
    });
    return s;
  };
  const contents = [];
  db.contents.forEach((c) => {
    const rec = getRecordForContent(c.id) || {};
    const s = scoreOf(c.title, 3) * 2 + scoreOf(c.original_title, 3) * 2 + scoreOf(c.creator, 2) + scoreOf((c.genres || []).join(' '), 2) * 1.5
      + scoreOf(c.country_or_region, 2) + scoreOf(c.description, 1) + scoreOf(rec.review, 1.2) + scoreOf(rec.private_note, 1.2);
    if (s > 0) { contents.push({ c, rec, score: s }); scores.set(c.id, s); }
  });
  const notes = [];
  db.journal.forEach((j) => {
    const s = scoreOf(j.title, 2) + scoreOf(j.body, 1.5) + scoreOf((j.tags || []).join(' '), 3) + (theme.id === 'lines' && j.entry_type === 'quote' ? 4 : 0);
    if (s > 0) { notes.push({ j, score: s }); scores.set(j.id, s); }
  });
  contents.sort((a, b) => b.score - a.score);
  notes.sort((a, b) => b.score - a.score);
  return { contents, notes, scores };
}

/* ------------------------------------------------------------------ */
/* 意外的连接                                                           */
/* ------------------------------------------------------------------ */

function buildConnection() {
  const db = getDB();
  const pool = [
    ...db.contents.map((c) => ({ type: 'content', id: c.id, label: c.title, sub: [c.year, c.creator, c.country_or_region || c.publisher].filter(Boolean).join(' · '), c, rec: getRecordForContent(c.id) || {} })),
    ...db.journal.map((j) => ({ type: 'journal', id: j.id, label: j.title || (j.body || '').slice(0, 24), sub: `${(JOURNAL_TYPE_MAP[j.entry_type] || {}).label || '手记'} · ${j.entry_date || ''}`, j })),
  ];
  if (pool.length < 2) return null;
  let a; let b; let guard = 0;
  do {
    a = pool[Math.floor(Math.random() * pool.length)];
    b = pool[Math.floor(Math.random() * pool.length)];
    guard += 1;
  } while (a.type === b.type && a.id === b.id && guard < 20);
  if (a.type === b.type && a.id === b.id) return null;

  // 找共同点
  let reason = '';
  if (a.type === 'content' && b.type === 'content') {
    const ca = a.c; const cb = b.c;
    const sharedCreator = ca.creator && ca.creator === cb.creator ? ca.creator : '';
    const sharedGenre = (ca.genres || []).find((g) => (cb.genres || []).includes(g));
    const sharedCountry = ca.country_or_region && ca.country_or_region === cb.country_or_region ? ca.country_or_region : '';
    const sameYear = ca.year && ca.year === cb.year;
    const sharedColl = getDB().collections.find((col) => {
      const items = getCollectionItems(col.id);
      return items.some((i) => i.item_id === ca.id) && items.some((i) => i.item_id === cb.id);
    });
    if (sharedCreator) reason = `同一个创作者：<b>${esc(sharedCreator)}</b>。可以顺着 Ta 的作品继续看下去。`;
    else if (sharedGenre) reason = `它们都带着 <b>「${esc(sharedGenre)}」</b> 的标签。是不是同一种情绪在不同故事里换了衣服？`;
    else if (sharedColl) reason = `它们现在都住在专题 <b>「${esc(sharedColl.title)}」</b> 里。回头看，是谁先把它们放在一起的？`;
    else if (sharedCountry) reason = `都来自 <b>${esc(sharedCountry)}</b>。同一片土地上的故事，往往共享某种底色。`;
    else if (sameYear) reason = `都诞生于 <b>${esc(ca.year)}</b> 年。同一年份的作品，常常在回答同一个时代的同一个问题。`;
    else reason = '表面上看，它们属于完全不同的故事。把它们放在同一页，哪一个共同的关键词会先跳出来？';
  } else if (a.type === 'journal' && b.type === 'journal') {
    const sharedTag = (a.j.tags || []).find((t) => (b.j.tags || []).includes(t));
    const sameMonth = String(a.j.entry_date || '').slice(0, 7) === String(b.j.entry_date || '').slice(0, 7);
    if (sharedTag) reason = `两条手记都打了 <b>#${esc(sharedTag)}</b> 的标签。也许这个标签正在变成你的一个长期兴趣。`;
    else if (a.j.entry_type === b.j.entry_type) reason = `同一种记录类型（${esc((JOURNAL_TYPE_MAP[a.j.entry_type] || {}).label || '手记')}）。把这两条连起来读，你在重复思考什么？`;
    else if (sameMonth) reason = '它们写在同一个月份。那个月，你在关心什么？';
    else reason = '一条想法和另一条想法之间，往往隔着一次散步的距离。试着用一句话把它们连起来。';
  } else {
    const contentItem = a.type === 'content' ? a : b;
    const noteItem = a.type === 'journal' ? a : b;
    const c = contentItem.c; const j = noteItem.j;
    const linked = (j.links || []).some((l) => l.type === 'content' && l.id === c.id);
    const kw = (j.tags || []).find((t) => `${c.title} ${c.genres || []} ${c.description} ${c.country_or_region}`.includes(t));
    if (linked) reason = `这条手记本来就关联着《${esc(c.title)}》。这是你自己留下的一条线索。`;
    else if (kw) reason = `手记里的 <b>#${esc(kw)}</b> 和《${esc(c.title)}》悄悄对上了。也许这就是它们之间的联系。`;
    else reason = `一边是《${esc(c.title)}》，一边是一条手记。它们之间有什么？也许是一句台词、一种天气，或者一个你还没说出口的念头。`;
  }
  return { a, b, reason };
}

function connectionHTML() {
  if (!connPair) connPair = buildConnection();
  if (!connPair) {
    return `<div class="connection-card">
      <p class="kicker plain red">意外的连接 · Unexpected Connection</p>
      <p class="conn-reason" style="margin-top:8px">再收进几部作品或几条手记，就可以让它们随机相遇了。</p>
    </div>`;
  }
  const { a, b, reason } = connPair;
  const itemHTML = (it) => `<div class="conn-item">
    <div class="ci-type">${it.type === 'content' ? (it.c.content_type === 'book' ? '书籍' : '电影') : '手记'}</div>
    <div class="ci-title">${esc(it.label)}</div>
    <div class="muted" style="font-size:11px;margin-top:2px">${esc(it.sub)}</div>
  </div>`;
  return `<div class="connection-card" id="connection-card">
    <p class="kicker plain red">意外的连接 · Unexpected Connection</p>
    <div class="conn-pair">${itemHTML(a)}<span class="conn-plus">＋</span>${itemHTML(b)}</div>
    <p class="conn-reason">${reason}</p>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">
      <button type="button" class="btn btn-line btn-sm" data-action="conn-again">${icon('shuffle', 15)} 换一对</button>
      <button type="button" class="btn btn-ghost btn-sm" data-action="conn-open" data-type="${a.type}" data-id="${esc(a.id)}">打开左边这条 →</button>
      <button type="button" class="btn btn-ghost btn-sm" data-action="conn-open" data-type="${b.type}" data-id="${esc(b.id)}">打开右边这条 →</button>
    </div>
  </div>`;
}

/* ------------------------------------------------------------------ */
/* 探索首页                                                             */
/* ------------------------------------------------------------------ */

function themeCardsHTML() {
  return THEMES.map((t) => `<a class="theme-card" href="#/theme/${esc(t.id)}" style="--tint-bg:${t.bg};--tint-fg:${t.fg};--tint:${t.tint}">
    <span class="th-shape"></span>
    <span class="th-no">Theme ${esc(t.no)}</span>
    <span class="th-title">${esc(t.title)}</span>
    <span class="th-desc">${esc(t.desc)}</span>
    <span class="th-go">顺着这个主题看看 →</span>
  </a>`).join('');
}

function collectionCardHTML(c) {
  const items = getCollectionItems(c.id);
  const covers = items.filter((i) => i.item_type === 'content').map((i) => getContent(i.item_id)).filter(Boolean).slice(0, 3);
  const bookCount = items.filter((i) => i.item_type === 'journal').length;
  const badge = c.source === 'curated'
    ? `<span class="badge">${esc(c.category || '策展')}策展</span>`
    : (c.source === 'sample' ? '<span class="badge red">初始样例</span>' : '');
  return `<a class="collection-card" href="#/collections/${esc(c.id)}">
    <span class="cc-mark" style="--tint:${esc(c.tint || '#F5E6C2')}"></span>
    <div class="cc-top"><span class="cc-title">${esc(c.title)}</span>${badge}</div>
    ${(c.subtitle || c.en) ? `<div class="cc-sub">${esc(c.subtitle || '')}${c.en ? ` <i>${esc(c.en)}</i>` : ''}</div>` : ''}
    <p class="cc-desc">${esc(c.description || '还没有写专题说明。')}</p>
    ${(c.motifs || []).length ? `<div class="cc-motifs">${c.motifs.slice(0, 4).map((m) => `<span class="tag">${esc(m)}</span>`).join('')}</div>` : ''}
    <div class="cc-foot">
      <span class="cc-stack">${covers.map((fc) => `<span class="cover-box mini-cover" style="display:inline-block;position:relative;overflow:hidden">${coverHTML(fc)}</span>`).join('')}</span>
      <span class="cc-count">${items.length} 条内容${bookCount ? ` · ${bookCount} 条手记` : ''} →</span>
    </div>
  </a>`;
}

function renderDiscover() {
  const db = getDB();
  return `<div class="page discover-page">
    <div class="page-head">
      <div>
        <p class="kicker">Discover · 探索</p>
        <h1 class="page-title">顺着好奇心走，<br><em>不设目的地。</em></h1>
        <p class="lede">从一个主题出发，看看你的收藏和手记里已经藏着哪些线索；也可以自己建一个专题，把电影、书和笔记收在一起。</p>
      </div>
      <button type="button" class="btn btn-primary" data-action="new-collection">${icon('plus', 16)} 新建专题</button>
    </div>

    <div class="section-head"><span class="sec-no">01</span><h2>灵感主题</h2><span class="sec-rule"></span><span class="sec-more">六个可以随时出发的入口</span></div>
    <div class="theme-grid">${themeCardsHTML()}</div>

    <div class="section-head"><span class="sec-no">02</span><h2>我的专题</h2><span class="sec-rule"></span><span class="sec-more">${db.collections.length} 个</span></div>
    ${db.collections.length
      ? `${(() => {
        const all = db.collections;
        const cats = [];
        all.forEach((c) => { const k = c.category || '专题'; if (!cats.includes(k)) cats.push(k); });
        cats.sort((a, b) => ((CAT_ORDER.indexOf(a) + 1) || 99) - ((CAT_ORDER.indexOf(b) + 1) || 99));
        if (collFilter !== 'all' && !cats.includes(collFilter)) collFilter = 'all';
        const shown = collFilter === 'all' ? all : all.filter((c) => (c.category || '专题') === collFilter);
        const chips = cats.length > 1
          ? `<div class="coll-filter" role="tablist" aria-label="按类别筛选专题">
              <button type="button" class="chip${collFilter === 'all' ? ' active' : ''}" data-action="coll-filter" data-cat="all">全部 <span class="cnt">${all.length}</span></button>
              ${cats.map((k) => `<button type="button" class="chip${collFilter === k ? ' active' : ''}" data-action="coll-filter" data-cat="${esc(k)}">${esc(k)} <span class="cnt">${all.filter((c) => (c.category || '专题') === k).length}</span></button>`).join('')}
            </div>`
          : '';
        return `${chips}<div class="collection-grid">${shown.map(collectionCardHTML).join('')}</div>`;
      })()}`
      : `<div class="empty"><span class="empty-mark">题</span><h3>还没有自己的专题</h3><p>「女性电影作者」「孤独的建筑」「日本城市流行文化」……任何让你想继续收集下去的题目都可以。</p><div class="empty-actions"><button type="button" class="btn btn-primary btn-sm" data-action="new-collection">＋ 新建专题</button></div></div>`}

    <div style="margin-top:30px">${connectionHTML()}</div>

    <div class="storage-note">${icon('info', 14)}<span>主题匹配和「意外的连接」都是在本机按关键词与标签做的小规则，不是大模型推理——但它们只读你自己的数据，不会联网。</span></div>
  </div>`;
}

/* ------------------------------------------------------------------ */
/* 主题详情                                                             */
/* ------------------------------------------------------------------ */

function renderTheme(theme) {
  const { contents, notes } = matchTheme(theme);
  const total = contents.length + notes.length;
  return `<div class="page theme-page">
    <div class="theme-hero" style="--tint-bg:${theme.bg};--tint-fg:${theme.fg};--tint:${theme.tint}">
      <a href="#/discover" class="kicker" style="color:${theme.fg}">← 探索 · Theme ${esc(theme.no)}</a>
      <h1>${esc(theme.title)}</h1>
      <div class="latin" style="font-style:italic;color:var(--muted);font-size:13px;letter-spacing:.04em">${esc(theme.en)}</div>
      <p class="th-lead" style="margin-top:10px">${esc(theme.desc)}</p>
      <ul class="theme-questions">${theme.questions.map((q) => `<li>${esc(q)}</li>`).join('')}</ul>
      <div class="collection-actions">
        <button type="button" class="btn btn-primary" data-action="theme-to-collection" data-theme="${esc(theme.id)}">${icon('bookmark', 15)} ${total ? `把 ${total} 条相关内容收成专题` : '以此建一个专题'}</button>
        <a class="btn btn-line" href="#/discover">返回探索</a>
      </div>
    </div>

    ${total ? `
      ${contents.length ? `<div class="section-head"><span class="sec-no">A</span><h2>收藏里的线索</h2><span class="sec-rule"></span><span class="sec-more">${contents.length} 部</span></div>
      <div class="poster-wall">${contents.map(({ c, rec }) => posterCardHTML(c, rec, { showSample: true })).join('')}</div>` : ''}
      ${notes.length ? `<div style="height:24px"></div>
      <div class="section-head"><span class="sec-no">B</span><h2>手记里的回声</h2><span class="sec-rule"></span><span class="sec-more">${notes.length} 条</span></div>
      <div class="timeline-list">${notes.map(({ j }) => noteCardHTML(j, { showActions: false })).join('')}</div>` : ''}
    ` : `<div class="empty">
      <span class="empty-mark">?</span>
      <h3>你的收藏里还没有和这个主题直接相关的记录</h3>
      <p>${theme.id === 'unexpected' ? '「意外的连接」没有固定关键词——直接让两条内容随机相遇吧。' : '这很正常。可以先去收藏里补几部作品，或者直接把这个主题建为专题，边看边收。'}</p>
      <div class="empty-actions">
        <button type="button" class="btn btn-primary btn-sm" data-action="theme-to-collection" data-theme="${esc(theme.id)}">＋ 以此建专题</button>
        <a class="btn btn-line btn-sm" href="#/library">去收藏看看</a>
      </div>
    </div>`}

    ${theme.id === 'unexpected' ? `<div style="margin-top:26px">${connectionHTML()}</div>` : ''}
  </div>`;
}

/* ------------------------------------------------------------------ */
/* 专题详情                                                             */
/* ------------------------------------------------------------------ */

function collectionItemRow(it, collId) {
  if (it.item_type === 'content') {
    const c = getContent(it.item_id);
    if (!c) return '';
    const rec = getRecordForContent(c.id) || {};
    return `<div class="coll-item" style="padding:0;border:none">
      <button type="button" class="poster-card" data-action="open-content" data-id="${esc(c.id)}" style="width:112px;flex:none">
        <div class="poster-frame">${coverHTML(c)}</div>
        <div class="poster-meta"><h3>${esc(c.title)}</h3><div class="pm-sub">${esc([c.year, c.creator].filter(Boolean).join(' · '))}</div></div>
      </button>
      <div class="ci-main"><h4>${esc(c.title)}</h4><p>${esc([c.content_type === 'book' ? '书籍' : '电影', c.year, c.creator].filter(Boolean).join(' · '))}${rec.personal_rating ? ` · 我的 ${esc(rec.personal_rating)} 星` : ''}</p></div>
      <button type="button" class="ci-remove" data-action="coll-remove" data-coll="${esc(collId)}" data-type="content" data-id="${esc(c.id)}" aria-label="从专题移除《${esc(c.title)}》">${icon('close', 16)}</button>
    </div>`;
  }
  const j = getDB().journal.find((x) => x.id === it.item_id);
  if (!j) return '';
  return `<div class="coll-item" style="padding:0;border:none">
    <div style="flex:1;min-width:0">${noteCardHTML(j, { showActions: false })}</div>
    <button type="button" class="ci-remove" data-action="coll-remove" data-coll="${esc(collId)}" data-type="journal" data-id="${esc(j.id)}" aria-label="从专题移除这条手记">${icon('close', 16)}</button>
  </div>`;
}

function renderCollection(coll) {
  const allItems = getCollectionItems(coll.id).filter((it) => (it.item_type === 'content' && getContent(it.item_id)) || (it.item_type === 'journal' && getDB().journal.some((j) => j.id === it.item_id)));
  const contentItems = allItems.filter((i) => i.item_type === 'content');
  const journalItems = allItems.filter((i) => i.item_type === 'journal');
  const hasNotes = contentItems.some((it) => it.note);
  const kindName = coll.source === 'curated' ? '策展专题 · Curated Collection' : 'Collection · 专题';

  const removeBtn = (type, id, label) => `<button type="button" class="ci-remove" data-action="coll-remove" data-coll="${esc(coll.id)}" data-type="${type}" data-id="${esc(id)}" aria-label="${esc(label)}">${icon('close', 15)}</button>`;

  const curationList = `<ol class="curation-list">${contentItems.map((it, i) => {
    const c = getContent(it.item_id);
    const rec = getRecordForContent(c.id) || {};
    const meta = [c.content_type === 'book' ? '书籍' : '电影', c.year, c.creator].filter(Boolean).join(' · ');
    return `<li class="curation-item">
      <span class="cur-no">${String(i + 1).padStart(2, '0')}</span>
      <button type="button" class="cur-cover cover-box" data-action="open-content" data-id="${esc(c.id)}" aria-label="查看《${esc(c.title)}》">${coverHTML(c)}</button>
      <div class="cur-main">
        <div class="cur-head">
          <button type="button" class="cur-title" data-action="open-content" data-id="${esc(c.id)}">${esc(c.title)}</button>
          ${rec.personal_rating ? starsHTML(rec.personal_rating) : ''}
        </div>
        <div class="cur-meta">${esc(meta)}</div>
        ${it.note ? `<p class="cur-note">${esc(it.note)}</p>` : ''}
      </div>
      ${removeBtn('content', c.id, `从专题移除《${c.title}》`)}
    </li>`;
  }).join('')}</ol>`;

  return `<div class="page collection-page">
    <div class="collection-hero">
      <a href="#/discover" class="kicker">← 探索 · ${coll.source === 'curated' ? '策展专题' : 'Collection'}</a>
      <h1 class="cc-title">${esc(coll.title)}</h1>
      ${(coll.subtitle || coll.en) ? `<div class="cc-subtitle">${esc(coll.subtitle || '')}${coll.en ? ` <i>${esc(coll.en)}</i>` : ''}</div>` : ''}
      <p class="cc-desc">${esc(coll.description || '还没有写专题说明。')}</p>
      ${(coll.motifs || []).length ? `<div class="cur-motifs">${coll.motifs.map((m) => `<span class="tag ${tagColor(m)}">${esc(m)}</span>`).join('')}</div>` : ''}
      <div class="collection-actions">
        <button type="button" class="btn btn-primary" data-action="coll-add" data-coll="${esc(coll.id)}">${icon('plus', 16)} 添加条目</button>
        <button type="button" class="btn btn-line btn-sm" data-action="coll-edit" data-coll="${esc(coll.id)}">${icon('edit', 14)} 编辑专题</button>
        <button type="button" class="btn btn-danger btn-sm" data-action="coll-delete" data-coll="${esc(coll.id)}">${icon('trash', 14)} 删除专题</button>
      </div>
    </div>

    ${allItems.length ? `
      ${contentItems.length ? `<div class="coll-section">
        <div class="section-head"><span class="sec-no">A</span><h2>${hasNotes ? '展签 · 为什么它们在一起' : '作品'}</h2><span class="sec-rule"></span><span class="sec-more">${contentItems.length} 部${coll.source === 'curated' ? ' · 只选你看过 / 读过的' : ''}</span></div>
        ${hasNotes ? curationList : `<div class="poster-wall">${contentItems.map((it) => {
          const c = getContent(it.item_id);
          const rec = getRecordForContent(c.id) || {};
          return `<div style="position:relative">${posterCardHTML(c, rec, { showSample: true })}
            <button type="button" class="ci-remove" data-action="coll-remove" data-coll="${esc(coll.id)}" data-type="content" data-id="${esc(c.id)}" aria-label="从专题移除《${esc(c.title)}》" style="position:absolute;top:4px;left:4px;background:rgba(251,247,239,.92);border-radius:50%;width:26px;height:26px;display:grid;place-items:center;z-index:2;box-shadow:var(--shadow-s)">${icon('close', 14)}</button>
          </div>`;
        }).join('')}</div>`}
      </div>` : ''}
      ${journalItems.length ? `<div class="coll-section">
        <div class="section-head"><span class="sec-no">B</span><h2>手记</h2><span class="sec-rule"></span><span class="sec-more">${journalItems.length} 条</span></div>
        <div class="timeline-list">${journalItems.map((it) => {
          const j = getDB().journal.find((x) => x.id === it.item_id);
          return `<div style="display:flex;gap:8px;align-items:flex-start">
            <div style="flex:1;min-width:0">${noteCardHTML(j, { showActions: false })}</div>
            <button type="button" class="ci-remove" data-action="coll-remove" data-coll="${esc(coll.id)}" data-type="journal" data-id="${esc(j.id)}" aria-label="移除这条手记" style="flex:none;margin-top:8px">${icon('close', 16)}</button>
          </div>`;
        }).join('')}</div>
      </div>` : ''}
    ` : `<div class="empty">
      <span class="empty-mark">＋</span>
      <h3>这个专题还是空的</h3>
      <p>可以从收藏里挑几部电影或书，也可以把写过的手记、想回看的链接放进来。</p>
      <div class="empty-actions"><button type="button" class="btn btn-primary btn-sm" data-action="coll-add" data-coll="${esc(coll.id)}">＋ 添加第一条</button></div>
    </div>`}

    <div class="storage-note">${icon('info', 14)}<span>${coll.source === 'curated' ? '策展专题只从你看过 / 读过的作品里挑选；展签是为这部作品单独写的“它为什么在这里”。' : '专题只是把已有内容聚在一起，不会复制原条目；原条目删除后，专题里的关联会自动移除。'}</span></div>
  </div>`;
}

/* ------------------------------------------------------------------ */
/* 专题弹层：新建 / 编辑 / 添加条目 / 删除                               */
/* ------------------------------------------------------------------ */

function openCollectionForm({ collection = null, onDone = null } = {}) {
  const editing = !!collection;
  let tint = collection ? (collection.tint || TINTS[0]) : TINTS[hashString(String(Date.now())) % TINTS.length];
  const body = `
    <div class="field">
      <label for="cf-title">专题名字 <span>必填</span></label>
      <input class="input" id="cf-title" value="${esc(editing ? collection.title : '')}" placeholder="例如：日本城市流行文化" autocomplete="off">
    </div>
    <div class="field">
      <label for="cf-desc">一句说明 <span>选填</span></label>
      <textarea class="textarea" id="cf-desc" rows="3" placeholder="为什么想建这个专题？想在里面找什么？">${esc(editing ? collection.description || '' : '')}</textarea>
    </div>
    <div class="field">
      <span class="field-label">封面色卡</span>
      <div style="display:flex;gap:8px;flex-wrap:wrap" id="cf-tints">
        ${TINTS.map((t) => `<button type="button" data-tint="${t}" aria-label="色卡 ${t}" style="width:34px;height:34px;border-radius:50%;border:2px solid ${t === tint ? 'var(--ink)' : 'transparent'};background:${t};box-shadow:0 0 0 1px var(--line)"></button>`).join('')}
      </div>
    </div>
  `;
  let ref;
  ref = openModal({
    title: editing ? '编辑专题' : '新建专题',
    sub: editing ? '' : '先起个名字，内容可以之后慢慢添',
    body,
    foot: `<button type="button" class="btn btn-line" data-act="cancel">取消</button>
           <button type="button" class="btn btn-primary" data-act="save">${editing ? '保存修改' : '创建专题'}</button>`,
    onMount: ({ modal }) => {
      modal.querySelector('#cf-tints').addEventListener('click', (e) => {
        const b = e.target.closest('button[data-tint]');
        if (!b) return;
        tint = b.dataset.tint;
        modal.querySelectorAll('#cf-tints button').forEach((x) => { x.style.borderColor = x.dataset.tint === tint ? 'var(--ink)' : 'transparent'; });
      });
      modal.querySelector('[data-act="cancel"]').addEventListener('click', () => ref.close());
      modal.querySelector('[data-act="save"]').addEventListener('click', () => {
        const title = modal.querySelector('#cf-title').value.trim();
        const description = modal.querySelector('#cf-desc').value.trim();
        if (!title) { toast('先给专题起个名字', { icon: 'info' }); modal.querySelector('#cf-title').focus(); return; }
        if (editing) {
          updateCollection(collection.id, { title, description, tint });
          ref.close();
          toast('专题已更新');
        } else {
          const created = addCollection({ title, description, tint });
          ref.close();
          toast(`专题「${created.title}」已创建`);
          if (onDone) onDone(created);
        }
      });
    },
  });
  return ref;
}

function addJournalToCollection(collId, payload) {
  const col = getCollection(collId);
  if (!col) return;
  const links = [{ type: 'collection', id: col.id, label: col.title }];
  if (payload.links) links.push(...payload.links);
  const entry = addJournal({ ...payload, links });
  addCollectionItem(collId, 'journal', entry.id);
}

function openCollectionAdd(collectionId) {
  const coll = getCollection(collectionId);
  if (!coll) return;
  let tab = 'content';
  let selected = new Map(); // key type:id -> true
  let qContent = '';
  let qNote = '';
  const existing = new Set(getCollectionItems(collectionId).map((ci) => `${ci.item_type}:${ci.item_id}`));

  const contentRows = () => {
    const db = getDB();
    const q = qContent.trim().toLowerCase();
    const list = db.contents
      .filter((c) => !existing.has(`content:${c.id}`))
      .filter((c) => !q || `${c.title} ${c.original_title} ${c.creator} ${(c.genres || []).join(' ')}`.toLowerCase().includes(q))
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    if (!list.length) return '<p class="hint" style="font-size:12.5px;color:var(--faint);padding:8px 2px">没有可添加的作品了（已全部在专题里，或还没有收藏）。</p>';
    return `<div class="linked-list" style="gap:4px">${list.map((c) => {
      const key = `content:${c.id}`;
      const on = selected.has(key);
      return `<button type="button" class="linked-item" data-pick="${esc(key)}" style="background:${on ? 'var(--mustard-soft)' : 'var(--paper)'};border-color:${on ? 'var(--ink)' : 'var(--line-2)'}">
        <span style="width:26px;height:38px;border-radius:3px;overflow:hidden;flex:none;display:block;position:relative" class="cover-box">${coverHTML(c)}</span>
        <span class="li-body"><b>${esc(c.title)}</b> <span class="muted" style="font-size:11.5px">${esc([c.content_type === 'book' ? '书籍' : '电影', c.year, c.creator].filter(Boolean).join(' · '))}</span></span>
        <span class="badge ${on ? 'ink' : ''}">${on ? '已选' : '选择'}</span>
      </button>`;
    }).join('')}</div>`;
  };

  const noteRows = () => {
    const q = qNote.trim().toLowerCase();
    const list = getDB().journal
      .filter((j) => !existing.has(`journal:${j.id}`))
      .filter((j) => !q || `${j.title} ${j.body} ${(j.tags || []).join(' ')}`.toLowerCase().includes(q));
    if (!list.length) return '<p class="hint" style="font-size:12.5px;color:var(--faint);padding:8px 2px">没有可添加的手记。可以切到「新链接」或先去随手记写一条。</p>';
    return `<div class="linked-list" style="gap:4px">${list.map((j) => {
      const key = `journal:${j.id}`;
      const on = selected.has(key);
      const meta = JOURNAL_TYPE_MAP[j.entry_type] || JOURNAL_TYPE_MAP.thought;
      return `<button type="button" class="linked-item" data-pick="${esc(key)}" style="background:${on ? 'var(--mustard-soft)' : 'var(--paper)'};border-color:${on ? 'var(--ink)' : 'var(--line-2)'}">
        <span class="badge ${tagColor(j.entry_type)}">${esc(meta.label)}</span>
        <span class="li-body">${esc(j.title || j.body).slice(0, 46)} <span class="muted" style="font-size:11px">· ${esc(j.entry_date || '')}</span></span>
        <span class="badge ${on ? 'ink' : ''}">${on ? '已选' : '选择'}</span>
      </button>`;
    }).join('')}</div>`;
  };

  const newLinkHTML = () => `
    <div class="field"><label for="al-title">标题 <span>选填</span></label><input class="input" id="al-title" placeholder="这篇资料 / 网站叫什么"></div>
    <div class="field"><label for="al-url">链接 <span>必填</span></label><input class="input" id="al-url" type="url" inputmode="url" placeholder="https://…"></div>
    <div class="field"><label for="al-body">一句说明 <span>选填</span></label><textarea class="textarea" id="al-body" rows="2" style="min-height:60px" placeholder="为什么想把它放进这个专题？"></textarea></div>
  `;

  const body = `
    <div class="seg" id="ca-tabs" style="align-self:flex-start">
      <button type="button" data-tab="content" class="active">从收藏选</button>
      <button type="button" data-tab="journal">从手记选</button>
      <button type="button" data-tab="link">新链接</button>
    </div>
    <div id="ca-panel"></div>
  `;

  let ref;
  ref = openModal({
    title: `添加到「${coll.title}」`,
    sub: '可多选；链接会作为一条「链接」手记收进专题',
    body,
    foot: `<span class="foot-left muted" style="font-size:12px" id="ca-count">已选 0 条</span>
           <button type="button" class="btn btn-line" data-act="close">取消</button>
           <button type="button" class="btn btn-primary" data-act="confirm">加入专题</button>`,
    size: 'modal-wide',
    onMount: ({ modal }) => {
      const panel = modal.querySelector('#ca-panel');
      const tabs = modal.querySelector('#ca-tabs');
      const countEl = modal.querySelector('#ca-count');
      const paintCount = () => { countEl.textContent = `已选 ${selected.size} 条`; };
      const paintPanel = () => {
        tabs.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
        if (tab === 'content') {
          panel.innerHTML = `<div class="search-box" style="margin-bottom:8px">${icon('search', 17)}<input class="input input-sm" id="ca-q" type="search" placeholder="搜索收藏…" value="${esc(qContent)}"></div><div id="ca-rows">${contentRows()}</div>`;
        } else if (tab === 'journal') {
          panel.innerHTML = `<div class="search-box" style="margin-bottom:8px">${icon('search', 17)}<input class="input input-sm" id="ca-q" type="search" placeholder="搜索手记…" value="${esc(qNote)}"></div><div id="ca-rows">${noteRows()}</div>`;
        } else {
          panel.innerHTML = newLinkHTML();
        }
      };
      const onSearch = debounce(() => {
        const inp = panel.querySelector('#ca-q');
        if (!inp) return;
        if (tab === 'content') { qContent = inp.value; panel.querySelector('#ca-rows').innerHTML = contentRows(); }
        else if (tab === 'journal') { qNote = inp.value; panel.querySelector('#ca-rows').innerHTML = noteRows(); }
      }, 150);

      tabs.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-tab]');
        if (!b || b.dataset.tab === tab) return;
        tab = b.dataset.tab;
        paintPanel();
      });
      panel.addEventListener('input', (e) => { if (e.target.id === 'ca-q') onSearch(); });
      panel.addEventListener('click', (e) => {
        const b = e.target.closest('[data-pick]');
        if (!b) return;
        const key = b.dataset.pick;
        if (selected.has(key)) selected.delete(key); else selected.set(key, true);
        if (tab === 'content') panel.querySelector('#ca-rows').innerHTML = contentRows();
        else if (tab === 'journal') panel.querySelector('#ca-rows').innerHTML = noteRows();
        paintCount();
      });

      modal.querySelector('[data-act="close"]').addEventListener('click', () => ref.close());
      modal.querySelector('[data-act="confirm"]').addEventListener('click', () => {
        let added = 0;
        if (tab === 'link') {
          const title = modal.querySelector('#al-title').value.trim();
          const url = modal.querySelector('#al-url').value.trim();
          const bodyText = modal.querySelector('#al-body').value.trim();
          if (!url && !title) { toast('至少填一个标题或链接', { icon: 'info' }); return; }
          addJournalToCollection(collectionId, { entry_type: 'link', title, url, body: bodyText, entry_date: todayISO(), tags: [], links: [] });
          added = 1;
        }
        selected.forEach((_, key) => {
          const [type, ...rest] = key.split(':');
          const id = rest.join(':');
          if (addCollectionItem(collectionId, type, id)) added += 1;
        });
        ref.close();
        toast(added ? `已把 ${added} 条内容加入专题` : '没有选择新的条目', { icon: added ? 'check' : 'info' });
      });
      paintPanel();
      paintCount();
    },
  });
  return ref;
}

function openThemeToCollection(themeId) {
  const theme = THEME_MAP[themeId];
  if (!theme) return;
  const { contents, notes } = matchTheme(theme);
  const refs = [
    ...contents.map(({ c }) => ({ item_type: 'content', item_id: c.id })),
    ...notes.map(({ j }) => ({ item_type: 'journal', item_id: j.id })),
  ];
  // 同名专题已存在：直接追加
  const existing = getDB().collections.find((c) => c.title === theme.title);
  if (existing) {
    let added = 0;
    refs.forEach((r) => { if (addCollectionItem(existing.id, r.item_type, r.item_id)) added += 1; });
    toast(added ? `已把 ${added} 条相关内容加入原有专题「${existing.title}」` : '相关内容已经在专题里了');
    navigate(`/collections/${existing.id}`);
    return;
  }
  const created = addCollection({
    title: theme.title,
    description: theme.desc,
    tint: theme.tint === '#C4442C' ? '#F3DFD6' : theme.bg,
    itemRefs: refs,
  });
  toast(`专题「${created.title}」已创建${refs.length ? `，收进了 ${refs.length} 条相关内容` : ''}`);
  navigate(`/collections/${created.id}`);
}

/* ------------------------------------------------------------------ */
/* 页面入口                                                             */
/* ------------------------------------------------------------------ */

export function render(ctx) {
  const path = ctx.route.path;
  if (path.startsWith('/theme/')) {
    const theme = THEME_MAP[ctx.params[0]];
    if (!theme) {
      return `<div class="page"><div class="empty"><span class="empty-mark">?</span><h3>没有找到这个主题</h3><div class="empty-actions"><a class="btn btn-line btn-sm" href="#/discover">返回探索</a></div></div></div>`;
    }
    return renderTheme(theme);
  }
  if (path.startsWith('/collections/')) {
    const coll = getCollection(ctx.params[0]);
    if (!coll) {
      return `<div class="page"><div class="empty"><span class="empty-mark">?</span><h3>这个专题不存在，可能已经被删除</h3><div class="empty-actions"><a class="btn btn-line btn-sm" href="#/discover">返回探索</a></div></div></div>`;
    }
    return renderCollection(coll);
  }
  return renderDiscover();
}

export function mount(root, ctx) {
  const page = root.querySelector('.page');
  if (!page) return;

  page.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const action = el.dataset.action;

    if (action === 'coll-filter') {
      collFilter = el.dataset.cat || 'all';
      ctx.refresh();
      return;
    }
    if (action === 'new-collection') {
      openCollectionForm({
        onDone: (created) => { navigate(`/collections/${created.id}`); },
      });
      return;
    }
    if (action === 'theme-to-collection') {
      openThemeToCollection(el.dataset.theme);
      return;
    }
    if (action === 'conn-again') {
      connPair = buildConnection();
      const card = page.querySelector('#connection-card');
      if (card) card.outerHTML = connectionHTML();
      return;
    }
    if (action === 'conn-open') {
      if (el.dataset.type === 'content') openContentDetail(el.dataset.id);
      else navigate(`/journal?highlight=${encodeURIComponent(el.dataset.id)}`);
      return;
    }
    if (action === 'open-content') {
      openContentDetail(el.dataset.id);
      return;
    }
    if (action === 'coll-add') {
      openCollectionAdd(el.dataset.coll);
      return;
    }
    if (action === 'coll-edit') {
      const coll = getCollection(el.dataset.coll);
      if (coll) openCollectionForm({ collection: coll });
      return;
    }
    if (action === 'coll-delete') {
      const coll = getCollection(el.dataset.coll);
      if (!coll) return;
      confirmDialog({
        title: `删除专题「${coll.title}」？`,
        message: '只会删除这个专题本身，里面的电影、书籍和手记都还在原来的地方。删除后几秒内可以在提示条里点「撤销」。',
        confirmText: '删除专题',
        danger: true,
      }).then((ok) => {
        if (!ok) return;
        deleteCollection(coll.id);
        navigate('/discover');
        toast(`已删除专题「${coll.title}」`, {
          icon: 'trash', actionLabel: '撤销', duration: 7000,
          onAction: () => { undoDelete(); toast('已恢复专题'); navigate(`/collections/${coll.id}`); },
        });
      });
      return;
    }
    if (action === 'coll-remove') {
      const collId = el.dataset.coll;
      const type = el.dataset.type;
      const id = el.dataset.id;
      removeCollectionItem(collId, type, id);
      toast('已从专题移除（原条目不受影响）', { icon: 'check' });
    }
  });
}
