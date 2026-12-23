// Little Universe · 随手记：刚看完 / 读完 / 玩过，记一条短评
// 只保留：分类（书 / 电影 / 游戏）+ 作品名 + 短评正文。不选关联、不填日期；
// 保存时若能匹配到收藏里的同名作品会立刻同步过去，匹配不上的等新数据同步进来时自动匹配。

import {
  getDB, logReview, updateJournal, deleteJournal, undoDelete, getContent, normTitle,
} from '../store.js';
import {
  esc, icon, toast, confirmDialog, debounce, todayISO, fmtDate,
} from '../ui.js';
import { REVIEW_KINDS, REVIEW_KIND_MAP } from '../data/presets.js';
import { noteCardHTML } from '../views.js';

const state = {
  q: '',
  highlight: null,
  editingId: null,
  focusComposer: false,
};

// 录入表单的当前值（模块级，重绘时保留未提交的输入）
const rv = { kind: 'film', title: '', body: '' };

const PLACEHOLDER = {
  film: '刚看完的是什么电影？写下名字',
  book: '刚读完的是什么书？写下名字',
  game: '刚玩完 / 通关的是什么游戏？写下名字',
};

function resetRv(keepKind = false) {
  rv.kind = keepKind ? rv.kind : 'film';
  rv.title = '';
  rv.body = '';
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
  if (!q) return sortedEntries();
  return sortedEntries().filter((j) => {
    const target = (j.target || {}).title || '';
    const hay = [j.title, target, j.body].map((x) => String(x || '').toLowerCase()).join(' ');
    return q.split(/\s+/).every((t) => hay.includes(t));
  });
}

function timelineHTML() {
  const list = filteredEntries();
  const db = getDB();
  if (!list.length) {
    if (!db.journal.length) {
      return `<div class="empty">
        <span class="empty-mark">评</span>
        <h3>还没有短评</h3>
        <p>刚看完一部电影、一本书，或通关了一款游戏？在上面选一下分类、写下名字和两三句感受就好。</p>
      </div>`;
    }
    return `<div class="empty">
      <span class="empty-mark">空</span>
      <h3>没有找到相关短评</h3>
      <p>换个关键词试试。</p>
      <div class="empty-actions"><button type="button" class="btn btn-line btn-sm" data-action="j-clear-search">清除搜索</button></div>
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

  // 从作品详情跳转「为此写一条短评」：预填分类与作品名（纯文本，不建立关联，保存时自动匹配）
  if (q.link) {
    const c = getContent(q.link);
    if (c && ['film', 'book', 'game'].includes(c.content_type)) {
      resetRv();
      rv.kind = c.content_type;
      rv.title = c.title;
      state.editingId = null;
      state.focusComposer = true;
    }
    delete ctx.query.link;
  }
  // 编辑短评：把条目内容填进表单
  const editing = state.editingId ? getDB().journal.find((j) => j.id === state.editingId) : null;
  if (editing) {
    const t = editing.target || {};
    rv.kind = ['film', 'book', 'game'].includes(t.content_type) ? t.content_type : 'film';
    rv.title = t.title || '';
    rv.body = editing.body || '';
  }

  return `<div class="page journal-page">
    <div class="page-head">
      <div>
        <p class="kicker">Journal · 随手记</p>
        <h1 class="page-title">刚看完的，<br><em>趁热记两句。</em></h1>
        <p class="lede">选一下这是什么，写下名字和两三句感受就好。以后每次同步新数据进来，会自动帮你匹配到收藏里的那部作品，并把短评同步过去。</p>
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

      <input class="input rv-title-input" id="rv-title" value="${esc(rv.title)}" placeholder="${esc(PLACEHOLDER[rv.kind] || PLACEHOLDER.film)}" autocomplete="off" aria-label="作品名">
      <textarea class="textarea composer-body rv-body" id="rv-body" rows="4" placeholder="两三句感受就行：最打动你的、最想吐槽的、一句台词……" aria-label="短评">${esc(rv.body)}</textarea>

      <div class="composer-foot">
        <span class="hint"><kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>Enter</kbd> 记下 · 收藏里已有同名作品会自动同步短评</span>
        <div style="display:flex;gap:8px;align-items:center">
          <button type="button" class="btn btn-ghost btn-sm" id="rv-cancel-edit" style="display:${editing ? '' : 'none'}">取消编辑</button>
          <button type="button" class="btn btn-primary" id="rv-save">${icon('pen', 16)} ${editing ? '保存修改' : '记下这条短评'}</button>
        </div>
      </div>
    </section>

    <div class="journal-toolbar">
      <div class="row">
        <div class="search-box">
          ${icon('search', 17)}
          <input class="input" id="j-search" type="search" placeholder="搜索作品名或短评…" value="${esc(state.q)}" aria-label="搜索随手记" autocomplete="off">
        </div>
      </div>
    </div>

    <div id="j-timeline">${timelineHTML()}</div>

    <div class="storage-note">
      ${icon('lock', 14)}
      <span>短评只保存在当前浏览器，默认私密，不会公开或发送给第三方。短评与收藏里的同名作品是「同步」关系：在这里改，收藏里也跟着变；没匹配上的短评，会在下次同步新数据（恢复备份 / 导入）时自动匹配过去。清理浏览器数据前，记得在「设置」里导出 JSON 备份。</span>
    </div>
  </div>`;
}

export function mount(root, ctx) {
  const page = root.querySelector('.page');
  if (!page) return;

  const composer = page.querySelector('#rv-composer');
  const titleEl = page.querySelector('#rv-title');
  const bodyEl = page.querySelector('#rv-body');
  const saveBtn = page.querySelector('#rv-save');
  const cancelBtn = page.querySelector('#rv-cancel-edit');
  const kindsEl = page.querySelector('#rv-kinds');

  const paintKinds = () => {
    kindsEl.querySelectorAll('button[data-rv-kind]').forEach((b) => {
      const on = b.dataset.rvKind === rv.kind;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', String(on));
    });
    titleEl.placeholder = PLACEHOLDER[rv.kind] || PLACEHOLDER.film;
  };

  kindsEl.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-rv-kind]');
    if (!b || b.dataset.rvKind === rv.kind) return;
    rv.kind = b.dataset.rvKind;
    paintKinds();
  });
  titleEl.addEventListener('input', () => { rv.title = titleEl.value; });
  bodyEl.addEventListener('input', () => { rv.body = bodyEl.value; });

  const save = () => {
    const title = titleEl.value.trim();
    const body = bodyEl.value.trim();
    rv.title = title; rv.body = body;
    if (!title) { toast('先写下作品名', { icon: 'info' }); titleEl.focus(); return; }
    if (!body) { toast('写两句感受再记下吧', { icon: 'info' }); bodyEl.focus(); return; }

    const editingEntry = state.editingId ? getDB().journal.find((j) => j.id === state.editingId) : null;
    if (editingEntry) {
      // 编辑：按新的分类 + 名字重新匹配（可能换了作品），再同步到收藏
      const db = getDB();
      const nt = normTitle(title);
      const content = db.contents.find((c) => c.content_type === rv.kind && (normTitle(c.title) === nt || (c.original_title && normTitle(c.original_title) === nt))) || null;
      updateJournal(editingEntry.id, {
        body,
        target: { content_type: rv.kind, title: content ? content.title : title },
        links: content ? [{ type: 'content', id: content.id }] : [],
      });
      state.editingId = null;
      resetRv(true);
      toast(content ? `短评已更新，并同步到《${content.title}》` : '短评已更新', { icon: 'check' });
      ctx.refresh();
      return;
    }

    let res = null;
    try {
      res = logReview({ kind: rv.kind, title, body });
    } catch (err) {
      toast(err.message || '保存失败', { icon: 'info' });
      return;
    }
    resetRv(true);
    if (res.matched && res.content) {
      toast(`已记下短评，并同步到《${res.content.title}》`, { icon: 'check' });
    } else {
      toast('已记下短评 · 收藏里还没有同名作品，等新数据同步时会自动匹配', { icon: 'check', duration: 4200 });
    }
    ctx.refresh();
  };

  saveBtn.addEventListener('click', save);
  bodyEl.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); save(); }
  });
  titleEl.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); save(); }
  });
  cancelBtn.addEventListener('click', () => {
    state.editingId = null;
    resetRv();
    ctx.refresh();
  });

  // 时间线操作
  page.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const action = el.dataset.action;
    if (action === 'edit-note') {
      const entry = getDB().journal.find((j) => j.id === el.dataset.id);
      if (!entry) return;
      if (entry.entry_type === 'review') {
        state.editingId = entry.id;
        ctx.refresh();
        setTimeout(() => {
          const c = page.querySelector('#rv-composer');
          if (c) c.scrollIntoView({ behavior: 'smooth', block: 'start' });
          const b = page.querySelector('#rv-body');
          if (b) b.focus({ preventScroll: true });
        }, 80);
      }
      return;
    }
    if (action === 'delete-note') {
      const entry = getDB().journal.find((j) => j.id === el.dataset.id);
      if (!entry) return;
      confirmDialog({
        title: '删除这条短评？',
        message: '只删除随手记里的这条短评；收藏里那部作品的短评会保留（想一起改可以去收藏详情里编辑）。删除后几秒内可以在底部提示条里点「撤销」。',
        confirmText: '删除',
        danger: true,
      }).then((ok) => {
        if (!ok) return;
        if (state.editingId === entry.id) { state.editingId = null; resetRv(); }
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
    if (action === 'j-clear-search') {
      state.q = '';
      const s = page.querySelector('#j-search');
      if (s) s.value = '';
      const box = page.querySelector('#j-timeline');
      if (box) box.innerHTML = timelineHTML();
    }
  });

  // 搜索
  const search = page.querySelector('#j-search');
  if (search) {
    search.addEventListener('input', debounce(() => {
      state.q = search.value;
      const box = page.querySelector('#j-timeline');
      if (box) box.innerHTML = timelineHTML();
    }, 160));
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
