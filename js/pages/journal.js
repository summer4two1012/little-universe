// Little Universe · 随手记：刚看完 / 读完 / 玩过的东西，记一条短评（自动同步到收藏）
// 旧版「想法 / 观察 / 句子 / 瞬间 / 链接」折叠保留在下方，数据不丢。

import {
  getDB, addJournal, updateJournal, deleteJournal, undoDelete, getContent, getCollection, toList,
  addContent, updateRecord, getRecordForContent, findDuplicate, normTitle,
} from '../store.js';
import {
  esc, icon, toast, confirmDialog, debounce, todayISO, fmtDate,
} from '../ui.js';
import {
  JOURNAL_TYPES, JOURNAL_TYPE_MAP, REVIEW_KINDS, REVIEW_KIND_MAP, statusLabel, doneStatus,
} from '../data/presets.js';
import { noteCardHTML, coverHTML, kindLabel, kindShort } from '../views.js';
import { navigate } from '../app.js';

const state = {
  kind: 'all',          // all | film | book | game | other | note
  q: '',
  highlight: null,
  editingId: null,      // 正在编辑的短评
  editingNoteId: null,  // 正在编辑的旧式手记
  oldType: 'thought',
  focusComposer: false,
  pendingLink: '',
};

// 短评表单的当前值（模块级，重绘时保留未提交的输入）
const rv = { kind: 'film', linkedId: '', title: '', rating: 0, body: '', date: todayISO() };

const OLD_TYPES = ['thought', 'observation', 'quote', 'moment', 'link'];
const OLD_COLORS = { thought: 'var(--red)', observation: 'var(--mustard)', quote: 'var(--sage)', moment: 'var(--blue)', link: 'var(--plum)' };

function resetRv(keepKind = false) {
  rv.kind = keepKind ? rv.kind : 'film';
  rv.linkedId = '';
  rv.title = '';
  rv.rating = 0;
  rv.body = '';
  rv.date = todayISO();
}

function entryKind(j) {
  if (j.entry_type !== 'review') return 'note';
  const t = (j.target || {}).content_type;
  return ['film', 'book', 'game', 'other'].includes(t) ? t : 'other';
}

function sortedEntries() {
  return [...getDB().journal].sort((a, b) => {
    const d = String(b.entry_date || '').localeCompare(String(a.entry_date || ''));
    if (d !== 0) return d;
    return String(b.created_at).localeCompare(String(a.created_at));
  });
}

function filteredEntries() {
  const q = state.q.trim().toLowerCase();
  return sortedEntries().filter((j) => {
    const k = entryKind(j);
    if (state.kind !== 'all' && k !== state.kind) return false;
    if (q) {
      const target = (j.target || {}).title || '';
      const hay = [j.title, target, j.body, (j.tags || []).join(' ')].map((x) => String(x || '').toLowerCase()).join(' ');
      if (!q.split(/\s+/).every((t) => hay.includes(t))) return false;
    }
    return true;
  });
}

function kindCounts() {
  const entries = getDB().journal;
  const counts = { all: entries.length, film: 0, book: 0, game: 0, other: 0, note: 0 };
  entries.forEach((j) => { counts[entryKind(j)] += 1; });
  return counts;
}

function kindChipsHTML() {
  const c = kindCounts();
  const items = [
    ['all', '全部'], ['film', '电影'], ['book', '书'], ['game', '游戏'], ['other', '其他'],
  ];
  if (c.note > 0) items.push(['note', '一句话手记']);
  return items.map(([k, label]) => `<button type="button" class="chip${state.kind === k ? ' active' : ''}" data-jkind="${k}">${esc(label)}<span class="cnt">${c[k] || 0}</span></button>`).join('');
}

function timelineHTML() {
  const list = filteredEntries();
  const db = getDB();
  if (!list.length) {
    if (!db.journal.length) {
      return `<div class="empty">
        <span class="empty-mark">评</span>
        <h3>还没有短评</h3>
        <p>刚看完一部电影、一本书，或通关了一款游戏？在上面的输入框写下它的名字和两三句感受，它会自动同步进你的收藏。</p>
      </div>`;
    }
    return `<div class="empty">
      <span class="empty-mark">空</span>
      <h3>没有符合条件的记录</h3>
      <p>换个关键词或分类试试。</p>
      <div class="empty-actions"><button type="button" class="btn btn-line btn-sm" data-action="j-clear-filter">清除筛选</button></div>
    </div>`;
  }
  const groups = new Map();
  list.forEach((j) => {
    const key = String(j.entry_date || '').slice(0, 7) || '未知日期';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(j);
  });
  const chunks = [];
  groups.forEach((entries, key) => {
    const [y, m] = key.split('-');
    const label = m ? `${y} 年 ${Number(m)} 月` : '日期未填';
    chunks.push(`<section class="timeline-group">
      <div class="timeline-month">${esc(label)} <span class="muted" style="font-weight:400;letter-spacing:0">· ${entries.length} 条</span></div>
      <div class="timeline-list">${entries.map((j) => noteCardHTML(j, { showActions: true, highlight: j.id === state.highlight })).join('')}</div>
    </section>`);
  });
  return chunks.join('');
}

function linkedInfoHTML() {
  if (rv.kind === 'other') return `<span class="rv-link-note">只记在随手记里，不进入收藏</span>`;
  const title = rv.title.trim();
  if (!title) return `<span class="rv-link-note">输入名字后：从收藏里选一部，或直接新建并收进${kindLabel(rv.kind)}收藏</span>`;
  let c = rv.linkedId ? getContent(rv.linkedId) : null;
  if (c && c.content_type !== rv.kind) c = null;
  if (c) {
    const rec = getRecordForContent(c.id) || {};
    return `<span class="rv-link-chip on">${icon(rv.kind === 'book' ? 'book' : rv.kind === 'game' ? 'game' : 'film', 13)} 已关联收藏《${esc(c.title)}》 · ${esc(statusLabel(rv.kind, rec.status || ''))}${rec.personal_rating ? ` · ${esc(rec.personal_rating)}★` : ''}<button type="button" class="rv-unlink" data-rv-unlink="1" aria-label="取消关联">×</button></span>`;
  }
  const exact = findDuplicate(rv.kind, { title });
  if (exact) {
    rv.linkedId = exact.id;
    const rec = getRecordForContent(exact.id) || {};
    return `<span class="rv-link-chip on">${icon(rv.kind === 'book' ? 'book' : rv.kind === 'game' ? 'game' : 'film', 13)} 找到收藏里的《${esc(exact.title)}》 · ${esc(statusLabel(rv.kind, rec.status || ''))}，保存时会同步到它的短评<button type="button" class="rv-unlink" data-rv-unlink="1" aria-label="取消关联">×</button></span>`;
  }
  return `<span class="rv-link-note new">＋ 新作品：保存后会收进${kindLabel(rv.kind)}收藏，并标记为「${statusLabel(rv.kind, doneStatus(rv.kind))}」</span>`;
}

function suggestHTML() {
  const title = rv.title.trim();
  if (!title || rv.kind === 'other') return '';
  const q = title.toLowerCase();
  const list = getDB().contents
    .filter((c) => c.content_type === rv.kind)
    .filter((c) => `${c.title} ${c.original_title || ''} ${c.creator || ''}`.toLowerCase().includes(q))
    .sort((a, b) => {
      const as = normTitle(a.title).startsWith(normTitle(title)) ? 0 : 1;
      const bs = normTitle(b.title).startsWith(normTitle(title)) ? 0 : 1;
      if (as !== bs) return as - bs;
      return ((getRecordForContent(b.id) || {}).personal_rating || 0) - ((getRecordForContent(a.id) || {}).personal_rating || 0);
    })
    .slice(0, 6);
  const exact = findDuplicate(rv.kind, { title });
  const rows = list.map((c) => {
    const rec = getRecordForContent(c.id) || {};
    return `<button type="button" class="rv-sug" data-rv-pick="${esc(c.id)}">
      <span class="rv-sug-cover cover-box">${coverHTML(c)}</span>
      <span class="rv-sug-main"><b>${esc(c.title)}</b><small>${esc([c.year, c.creator].filter(Boolean).join(' · '))}${rec.status ? ` · ${esc(statusLabel(c.content_type, rec.status))}` : ''}${rec.personal_rating ? ` · ${esc(rec.personal_rating)}★` : ''}</small></span>
    </button>`;
  }).join('');
  const newRow = exact ? '' : `<button type="button" class="rv-sug rv-sug-new" data-rv-new="1"><span class="rv-sug-plus">＋</span><span class="rv-sug-main"><b>新建「${esc(title)}」</b><small>收进${kindLabel(rv.kind)}收藏并标记为「${esc(statusLabel(rv.kind, doneStatus(rv.kind)))}」</small></span></button>`;
  return rows + newRow;
}

/* ------------------------------------------------------------------ */
/* 旧版手记（折叠保留）                                                  */
/* ------------------------------------------------------------------ */

function oldComposerHTML() {
  const editing = state.editingNoteId ? getDB().journal.find((j) => j.id === state.editingNoteId) : null;
  const type = editing ? editing.entry_type : state.oldType;
  const contents = [...getDB().contents].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  const linkedContent = editing ? (((editing.links || []).find((l) => l.type === 'content') || {}).id || '') : '';
  const linkedColl = editing ? (((editing.links || []).find((l) => l.type === 'collection') || {}).id || '') : '';
  return `<details class="old-composer" id="j-old-wrap"${editing ? ' open' : ''}>
    <summary>只想随手记一句话（想法 / 观察 / 句子 / 瞬间 / 链接）<span class="chev">${icon('chevron', 16)}</span></summary>
    <div class="old-composer-body">
      <div class="composer-types" id="j-old-types">${JOURNAL_TYPES.filter((t) => OLD_TYPES.includes(t.key)).map((t) => `<button type="button" class="seal-chip${t.key === type ? ' active' : ''}" data-old-type="${t.key}" aria-pressed="${t.key === type}"><span class="seal">${t.seal}</span>${t.label}</button>`).join('')}</div>
      <textarea class="textarea" id="j-body" rows="3" placeholder="不必完整，先记下来……（${esc((JOURNAL_TYPE_MAP[type] || JOURNAL_TYPE_MAP.thought).hint)}）" aria-label="手记正文">${esc(editing ? editing.body : '')}</textarea>
      <input class="input" id="j-url" type="url" inputmode="url" placeholder="粘贴链接地址 https://…" value="${esc(editing ? editing.url || '' : '')}" style="display:${type === 'link' ? '' : 'none'};margin-top:6px" aria-label="链接地址">
      <div class="composer-extra" style="margin-top:10px">
        <div class="field">
          <label for="j-date-old">日期</label>
          <input class="input input-sm" type="date" id="j-date-old" value="${esc(editing ? editing.entry_date : todayISO())}">
        </div>
        <div class="field">
          <label for="j-tags-old">标签 <span>选填</span></label>
          <input class="input input-sm" id="j-tags-old" placeholder="例如：夜、待想" value="${esc(editing ? (editing.tags || []).join(' / ') : '')}" autocomplete="off">
        </div>
      </div>
      <div class="composer-extra" style="margin-top:8px">
        <div class="field">
          <label for="j-title-old">标题 <span>选填</span></label>
          <input class="input input-sm" id="j-title-old" value="${esc(editing ? editing.title || '' : '')}" autocomplete="off">
        </div>
        <div class="field">
          <label for="j-link-content">关联作品 <span>选填</span></label>
          <select class="select input-sm" id="j-link-content"><option value="">不关联作品</option>${contents.map((c) => `<option value="${esc(c.id)}"${c.id === linkedContent ? ' selected' : ''}>${esc(kindLabel(c.content_type))} · ${esc(c.title)}</option>`).join('')}</select>
        </div>
      </div>
      <div class="field" style="margin-top:8px">
        <label for="j-link-coll">关联专题 <span>选填</span></label>
        <select class="select input-sm" id="j-link-coll"><option value="">不关联专题</option>${getDB().collections.map((c) => `<option value="${esc(c.id)}"${c.id === linkedColl ? ' selected' : ''}>${esc(c.title)}</option>`).join('')}</select>
      </div>
      <div class="composer-foot">
        <span class="hint">这些旧式手记不会进入收藏，只留在随手记里</span>
        <div style="display:flex;gap:8px;align-items:center">
          <button type="button" class="btn btn-ghost btn-sm" id="j-cancel-old" style="display:${editing ? '' : 'none'}">取消编辑</button>
          <button type="button" class="btn btn-line btn-sm" id="j-save-old">${icon('pen', 15)} ${editing ? '保存修改' : '收进随手记'}</button>
        </div>
      </div>
    </div>
  </details>`;
}

/* ------------------------------------------------------------------ */
/* 页面渲染                                                            */
/* ------------------------------------------------------------------ */

export function title() {
  return '随手记';
}

export function render(ctx) {
  const q = ctx.query || {};
  if (q.highlight) state.highlight = q.highlight;
  else if (!q.highlight && state.highlight && !q.keep) state.highlight = null;
  if (q.focus) { state.focusComposer = true; delete ctx.query.focus; }

  // 正在编辑的条目若已被删除 → 复位
  if (state.editingId && !getDB().journal.some((j) => j.id === state.editingId)) state.editingId = null;
  if (state.editingNoteId && !getDB().journal.some((j) => j.id === state.editingNoteId)) state.editingNoteId = null;

  // 从作品详情跳转「为此写一条短评」：预填分类与作品
  if (q.link) {
    const c = getContent(q.link);
    if (c && ['film', 'book', 'game'].includes(c.content_type)) {
      state.pendingLink = c.id;
    }
    delete ctx.query.link;
  }
  if (state.pendingLink) {
    const c = getContent(state.pendingLink);
    state.pendingLink = '';
    if (c) {
      resetRv();
      rv.kind = c.content_type;
      rv.linkedId = c.id;
      rv.title = c.title;
      state.editingId = null;
      state.focusComposer = true;
    }
  }
  // 编辑短评：把条目内容填进表单
  const editing = state.editingId ? getDB().journal.find((j) => j.id === state.editingId) : null;
  if (editing) {
    const t = editing.target || {};
    const link = (editing.links || []).find((l) => l.type === 'content');
    rv.kind = ['film', 'book', 'game'].includes(t.content_type) ? t.content_type : 'other';
    rv.linkedId = link ? link.id : '';
    rv.title = t.title || '';
    rv.rating = editing.rating || 0;
    rv.body = editing.body || '';
    rv.date = editing.entry_date || todayISO();
  }

  const counts = kindCounts();
  const placeholderByKind = {
    film: '刚看完的是什么电影？输入名字，从收藏里选，或直接新建',
    book: '刚读完的是什么书？输入名字，从收藏里选，或直接新建',
    game: '刚玩完 / 通关的是什么游戏？输入名字，从收藏里选，或直接新建',
    other: '刚看完 / 逛完 / 听完的是什么？例如：某部剧、某个展、一场演出',
  };

  return `<div class="page journal-page">
    <div class="page-head">
      <div>
        <p class="kicker">Journal · 随手记</p>
        <h1 class="page-title">刚看完的，<br><em>趁热记两句。</em></h1>
        <p class="lede">选一下这是什么——电影、书，还是游戏——写下名字和两三句感受。保存时会自动同步进你的收藏：状态、评分、短评一起更新。</p>
      </div>
    </div>

    <section class="composer review-composer${editing ? ' editing' : ''}" id="rv-composer" aria-label="记录一条短评">
      <div class="capture-top">
        <span class="capture-title"><span class="pen-dot"></span>${editing ? '编辑短评' : '记一条短评'}</span>
        <span class="capture-date" style="display:flex;align-items:center;gap:8px">
          <span class="composer-editing-tip" id="rv-edit-tip" style="display:${editing ? '' : 'none'}">正在编辑一条短评</span>
          <span id="rv-date-label">${editing ? '编辑中' : esc(fmtDate(todayISO()))}</span>
        </span>
      </div>

      <div class="rv-kinds" id="rv-kinds" role="tablist" aria-label="这是什么">
        ${REVIEW_KINDS.map((k) => `<button type="button" class="seal-chip rv-kind-chip${k.key === rv.kind ? ' active' : ''}" data-rv-kind="${k.key}" data-type="${k.key}" role="tab" aria-selected="${k.key === rv.kind}"><span class="seal">${k.seal}</span>${k.label}</button>`).join('')}
      </div>

      <div class="rv-work">
        <input class="input rv-title-input" id="rv-title" value="${esc(rv.title)}" placeholder="${esc(placeholderByKind[rv.kind] || placeholderByKind.film)}" autocomplete="off" aria-label="作品名" aria-autocomplete="list">
        <div class="rv-suggest" id="rv-suggest" hidden></div>
      </div>
      <div class="rv-linked" id="rv-linked">${linkedInfoHTML()}</div>

      <div class="rv-row">
        <div class="rv-stars-wrap">
          <span class="field-label">我的评分 <small>选填</small></span>
          <div class="stars-input" id="rv-stars">
            ${[1, 2, 3, 4, 5].map((i) => `<button type="button" data-star="${i}" class="${i <= rv.rating ? 'on' : ''}" aria-label="${i} 星">★</button>`).join('')}
          </div>
        </div>
        <div class="rv-date-wrap">
          <label class="field-label" for="rv-date">看完 / 读完 / 玩完的日期</label>
          <input class="input input-sm" type="date" id="rv-date" value="${esc(rv.date)}">
        </div>
      </div>

      <textarea class="textarea composer-body rv-body" id="rv-body" rows="4" placeholder="看完的第一感受、最喜欢或最不喜欢的一场戏、一句台词……两三句就够" aria-label="短评">${esc(rv.body)}</textarea>

      <div class="composer-foot">
        <span class="hint"><kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>Enter</kbd> 记下 · 短评会同步到收藏里这部作品的短评与评分</span>
        <div style="display:flex;gap:8px;align-items:center">
          <button type="button" class="btn btn-ghost btn-sm" id="rv-cancel-edit" style="display:${editing ? '' : 'none'}">取消编辑</button>
          <button type="button" class="btn btn-primary" id="rv-save">${icon('pen', 16)} ${editing ? '保存修改' : '记下这条短评'}</button>
        </div>
      </div>
    </section>

    ${oldComposerHTML()}

    <div class="journal-toolbar">
      <div class="row">
        <div class="search-box">
          ${icon('search', 17)}
          <input class="input" id="j-search" type="search" placeholder="搜索作品名、短评正文…" value="${esc(state.q)}" aria-label="搜索随手记" autocomplete="off">
        </div>
      </div>
      <div class="type-filter-row" id="j-kind-filter">${kindChipsHTML()}</div>
    </div>

    <div id="j-timeline">${timelineHTML()}</div>

    <div class="storage-note">
      ${icon('lock', 14)}
      <span>短评只保存在当前浏览器，默认私密，不会公开或发送给第三方。短评与收藏里的同一部作品是「同步」关系：在这里改，收藏里也跟着变；之后如果导入了同名作品的数据，没关联上的短评会自动补上关联。清理浏览器数据前，记得在「设置」里导出 JSON 备份。</span>
    </div>
  </div>`;
}

/* ------------------------------------------------------------------ */
/* 交互                                                                */
/* ------------------------------------------------------------------ */

export function mount(root, ctx) {
  const page = root.querySelector('.page');
  if (!page) return;

  const composer = page.querySelector('#rv-composer');
  const titleEl = page.querySelector('#rv-title');
  const suggestEl = page.querySelector('#rv-suggest');
  const linkedEl = page.querySelector('#rv-linked');
  const starsEl = page.querySelector('#rv-stars');
  const bodyEl = page.querySelector('#rv-body');
  const dateEl = page.querySelector('#rv-date');
  const saveBtn = page.querySelector('#rv-save');
  const cancelBtn = page.querySelector('#rv-cancel-edit');
  const kindsEl = page.querySelector('#rv-kinds');
  const placeholderByKind = {
    film: '刚看完的是什么电影？输入名字，从收藏里选，或直接新建',
    book: '刚读完的是什么书？输入名字，从收藏里选，或直接新建',
    game: '刚玩完 / 通关的是什么游戏？输入名字，从收藏里选，或直接新建',
    other: '刚看完 / 逛完 / 听完的是什么？例如：某部剧、某个展、一场演出',
  };

  const paintStars = () => {
    if (!starsEl) return;
    starsEl.querySelectorAll('button').forEach((b) => b.classList.toggle('on', Number(b.dataset.star) <= rv.rating));
  };
  const paintKinds = () => {
    if (!kindsEl) return;
    kindsEl.querySelectorAll('button[data-rv-kind]').forEach((b) => {
      const on = b.dataset.rvKind === rv.kind;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', String(on));
    });
    if (titleEl) titleEl.placeholder = placeholderByKind[rv.kind] || placeholderByKind.film;
  };
  const renderLinked = () => { if (linkedEl) linkedEl.innerHTML = linkedInfoHTML(); };
  const hideSuggest = () => { if (suggestEl) { suggestEl.hidden = true; suggestEl.innerHTML = ''; } };
  const showSuggest = () => {
    if (!suggestEl) return;
    const html = suggestHTML();
    if (!html) { hideSuggest(); return; }
    suggestEl.innerHTML = html;
    suggestEl.hidden = false;
  };

  // 输入同步到 rv
  titleEl.addEventListener('input', () => {
    rv.title = titleEl.value;
    rv.linkedId = '';
    renderLinked();
    showSuggest();
  });
  titleEl.addEventListener('focus', () => { if (titleEl.value.trim()) showSuggest(); });
  titleEl.addEventListener('blur', () => { setTimeout(hideSuggest, 180); });
  bodyEl.addEventListener('input', () => { rv.body = bodyEl.value; });
  dateEl.addEventListener('change', () => { rv.date = dateEl.value || todayISO(); });

  // 分类切换
  kindsEl.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-rv-kind]');
    if (!b || b.dataset.rvKind === rv.kind) return;
    rv.kind = b.dataset.rvKind;
    rv.linkedId = '';
    paintKinds();
    renderLinked();
    if (titleEl.value.trim()) showSuggest(); else hideSuggest();
  });

  // 评分
  starsEl.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-star]');
    if (!b) return;
    const v = Number(b.dataset.star);
    rv.rating = rv.rating === v ? 0 : v;
    paintStars();
  });

  // 保存（新建 / 编辑共用）
  const save = () => {
    const title = titleEl.value.trim();
    const body = bodyEl.value.trim();
    const date = dateEl.value || todayISO();
    rv.title = title; rv.body = body; rv.date = date;
    if (!title) {
      toast('先写下这是什么作品', { icon: 'info' });
      titleEl.focus();
      return;
    }
    if (!body && !rv.rating) {
      toast('写两句感受，或者打个分吧', { icon: 'info' });
      bodyEl.focus();
      return;
    }
    const editingEntry = state.editingId ? getDB().journal.find((j) => j.id === state.editingId) : null;
    const kind = rv.kind;

    if (kind === 'other') {
      const payload = {
        entry_type: 'review', body, entry_date: date, rating: rv.rating || null,
        target: { content_type: 'other', title }, links: [],
      };
      if (editingEntry) { updateJournal(editingEntry.id, payload); toast('短评已更新'); } else { addJournal(payload); toast('已记下这条短评'); }
      state.editingId = null;
      resetRv(true);
      ctx.refresh();
      return;
    }

    // 找到 / 新建收藏里的作品
    let c = rv.linkedId ? getContent(rv.linkedId) : null;
    if (c && c.content_type !== kind) c = null;
    if (!c) c = findDuplicate(kind, { title });
    const done = doneStatus(kind);
    let createdNew = false;
    if (c) {
      const rec = getRecordForContent(c.id);
      if (rec) {
        const patch = {
          marked_at: rec.marked_at || date,
          finished_at: date,
          review: body || rec.review || '',
        };
        if (rv.rating) patch.personal_rating = rv.rating;
        else if (editingEntry) patch.personal_rating = null;
        if (!editingEntry) {
          // 新建短评：如果是「想看 / 想读 / 想玩」或还没有状态，就标记为看过 / 读过 / 玩过
          const want = ['want_to_watch', 'want_to_read', 'want_to_play', '', null, undefined];
          if (want.includes(rec.status)) patch.status = done;
        }
        updateRecord(rec.id, patch);
      }
    } else {
      const added = addContent(kind, { title }, {
        status: done, marked_at: date, finished_at: date, review: body,
        personal_rating: rv.rating || null, source: 'manual',
      });
      c = added.content;
      createdNew = true;
    }

    const journalPayload = {
      entry_type: 'review', body, entry_date: date, rating: rv.rating || null,
      target: { content_type: kind, title: c.title },
      links: [{ type: 'content', id: c.id }],
    };
    if (editingEntry) {
      updateJournal(editingEntry.id, journalPayload);
      toast(`短评已更新，并同步到《${c.title}》`, { icon: 'check' });
    } else {
      addJournal(journalPayload);
      toast(createdNew ? `已记下短评，并把《${c.title}》收进了${kindLabel(kind)}收藏` : `已记下短评，并同步到《${c.title}》`, { icon: 'check' });
    }
    state.editingId = null;
    resetRv(true);
    ctx.refresh();
  };
  saveBtn.addEventListener('click', save);
  bodyEl.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); save(); }
  });
  cancelBtn.addEventListener('click', () => {
    state.editingId = null;
    resetRv();
    ctx.refresh();
  });

  /* ---------- 旧式手记 ---------- */
  const oldWrap = page.querySelector('#j-old-wrap');
  const oldTypesEl = page.querySelector('#j-old-types');
  const oldBody = page.querySelector('#j-body');
  const oldUrl = page.querySelector('#j-url');
  const oldSave = page.querySelector('#j-save-old');
  const oldCancel = page.querySelector('#j-cancel-old');
  if (oldTypesEl) {
    oldTypesEl.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-old-type]');
      if (!b) return;
      state.oldType = b.dataset.oldType;
      oldTypesEl.querySelectorAll('button').forEach((x) => { x.classList.toggle('active', x.dataset.oldType === state.oldType); x.setAttribute('aria-pressed', String(x.dataset.oldType === state.oldType)); });
      oldUrl.style.display = state.oldType === 'link' ? '' : 'none';
      oldBody.placeholder = `不必完整，先记下来……（${(JOURNAL_TYPE_MAP[state.oldType] || JOURNAL_TYPE_MAP.thought).hint}）`;
    });
  }
  if (oldSave) {
    oldSave.addEventListener('click', () => {
      const editing = state.editingNoteId ? getDB().journal.find((j) => j.id === state.editingNoteId) : null;
      const type = editing ? editing.entry_type : state.oldType;
      const body = oldBody.value.trim();
      const url = oldUrl.value.trim();
      if (!body && !url) { toast('写点什么再收进来吧', { icon: 'info' }); oldBody.focus(); return; }
      const links = [];
      const contentSel = page.querySelector('#j-link-content');
      const collSel = page.querySelector('#j-link-coll');
      if (contentSel && contentSel.value) links.push({ type: 'content', id: contentSel.value });
      if (collSel && collSel.value) {
        const col = getCollection(collSel.value);
        if (col) links.push({ type: 'collection', id: col.id, label: col.title });
      }
      const payload = {
        entry_type: type,
        title: page.querySelector('#j-title-old').value.trim(),
        body,
        url: type === 'link' ? url : '',
        entry_date: page.querySelector('#j-date-old').value || todayISO(),
        tags: toList(page.querySelector('#j-tags-old').value),
        links,
      };
      if (editing) { updateJournal(editing.id, payload); toast('手记已更新'); } else { addJournal(payload); toast('已收进随手记'); }
      state.editingNoteId = null;
      state.oldType = 'thought';
      ctx.refresh();
    });
  }
  if (oldCancel) {
    oldCancel.addEventListener('click', () => { state.editingNoteId = null; state.oldType = 'thought'; ctx.refresh(); });
  }

  /* ---------- 建议下拉：点选作品 / 新建 ---------- */
  page.addEventListener('mousedown', (e) => {
    // mousedown 时阻止输入框失焦，保证点击下拉项可靠触发
    if (e.target.closest && e.target.closest('#rv-suggest')) e.preventDefault();
  });
  page.addEventListener('click', (e) => {
    const pick = e.target.closest('[data-rv-pick]');
    if (pick) {
      const c = getContent(pick.dataset.rvPick);
      if (c) {
        rv.linkedId = c.id;
        rv.title = c.title;
        titleEl.value = c.title;
        renderLinked();
        hideSuggest();
        bodyEl.focus();
      }
      return;
    }
    if (e.target.closest('[data-rv-new]')) {
      rv.linkedId = '';
      renderLinked();
      hideSuggest();
      bodyEl.focus();
      return;
    }
    if (e.target.closest('[data-rv-unlink]')) {
      rv.linkedId = '';
      renderLinked();
      titleEl.focus();
      return;
    }
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const action = el.dataset.action;
    if (action === 'edit-note') {
      const entry = getDB().journal.find((j) => j.id === el.dataset.id);
      if (!entry) return;
      if (entry.entry_type === 'review') {
        state.editingNoteId = null;
        state.editingId = entry.id;
        ctx.refresh();
        setTimeout(() => {
          const c = page.querySelector('#rv-composer');
          if (c) c.scrollIntoView({ behavior: 'smooth', block: 'start' });
          const b = page.querySelector('#rv-body');
          if (b) b.focus({ preventScroll: true });
        }, 80);
      } else {
        state.editingId = null;
        state.editingNoteId = entry.id;
        state.oldType = entry.entry_type;
        ctx.refresh();
        setTimeout(() => {
          const w = page.querySelector('#j-old-wrap');
          if (w) w.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 80);
      }
      return;
    }
    if (action === 'delete-note') {
      const entry = getDB().journal.find((j) => j.id === el.dataset.id);
      if (!entry) return;
      const isReview = entry.entry_type === 'review';
      confirmDialog({
        title: isReview ? '删除这条短评？' : '删除这条手记？',
        message: isReview
          ? '只删除随手记里的这条短评；收藏里那部作品的评分与短评会保留（想一起改可以去收藏详情里编辑）。删除后几秒内可以在底部提示条里点「撤销」。'
          : '删除后几秒内可以在底部提示条里点「撤销」。',
        confirmText: '删除',
        danger: true,
      }).then((ok) => {
        if (!ok) return;
        if (state.editingId === entry.id) { state.editingId = null; resetRv(); }
        if (state.editingNoteId === entry.id) state.editingNoteId = null;
        deleteJournal(entry.id);
        toast('已删除', {
          icon: 'trash', actionLabel: '撤销', duration: 7000,
          onAction: () => { undoDelete(); toast('已恢复'); },
        });
      });
      return;
    }
    if (action === 'open-content') {
      import('../features/content.js').then((m) => m.openContentDetail(el.dataset.id));
      return;
    }
    if (action === 'j-clear-filter') {
      state.kind = 'all'; state.q = ''; state.highlight = null;
      const s = page.querySelector('#j-search');
      if (s) s.value = '';
      const kf = page.querySelector('#j-kind-filter');
      if (kf) kf.innerHTML = kindChipsHTML();
      const box = page.querySelector('#j-timeline');
      if (box) box.innerHTML = timelineHTML();
    }
  });

  /* ---------- 工具栏：搜索 / 分类 ---------- */
  const search = page.querySelector('#j-search');
  const rerenderTimeline = () => {
    const box = page.querySelector('#j-timeline');
    if (box) box.innerHTML = timelineHTML();
  };
  if (search) {
    search.addEventListener('input', debounce(() => {
      state.q = search.value;
      rerenderTimeline();
    }, 160));
  }
  const kindFilter = page.querySelector('#j-kind-filter');
  if (kindFilter) {
    kindFilter.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-jkind]');
      if (!b) return;
      state.kind = b.dataset.jkind;
      kindFilter.innerHTML = kindChipsHTML();
      rerenderTimeline();
    });
  }

  // 滚动定位 / 聚焦
  if (state.highlight) {
    const target = page.querySelector('.entry.highlight');
    if (target) setTimeout(() => target.scrollIntoView({ behavior: 'smooth', block: 'center' }), 140);
  }
  if (state.focusComposer) {
    state.focusComposer = false;
    setTimeout(() => {
      if (composer) composer.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (rv.title) bodyEl.focus({ preventScroll: true });
      else titleEl.focus({ preventScroll: true });
    }, 140);
  }
}
