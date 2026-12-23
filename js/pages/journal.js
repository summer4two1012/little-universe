// Little Universe · 随手记：低摩擦捕捉 + 时间线

import {
  getDB, addJournal, updateJournal, deleteJournal, undoDelete, getContent, getCollection, toList,
} from '../store.js';
import {
  esc, icon, toast, confirmDialog, debounce, todayISO, fmtDate,
} from '../ui.js';
import { JOURNAL_TYPES, JOURNAL_TYPE_MAP } from '../data/presets.js';
import { noteCardHTML, journalTypeChips, tagColor } from '../views.js';
import { navigate } from '../app.js';

const state = {
  type: 'all',
  q: '',
  tag: 'all',
  editingId: null,
  composerType: 'thought',
  highlight: null,
};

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
    if (state.type !== 'all' && j.entry_type !== state.type) return false;
    if (state.tag !== 'all' && !(j.tags || []).includes(state.tag)) return false;
    if (q) {
      const hay = [j.title, j.body, j.url, (j.tags || []).join(' ')].map((x) => String(x || '').toLowerCase()).join(' ');
      if (!q.split(/\s+/).every((t) => hay.includes(t))) return false;
    }
    return true;
  });
}

function typeCounts() {
  const entries = getDB().journal;
  const counts = { all: entries.length };
  JOURNAL_TYPES.forEach((t) => { counts[t.key] = 0; });
  entries.forEach((j) => { if (counts[j.entry_type] != null) counts[j.entry_type] += 1; });
  return counts;
}

function allTags() {
  const map = new Map();
  getDB().journal.forEach((j) => (j.tags || []).forEach((t) => map.set(t, (map.get(t) || 0) + 1)));
  return Array.from(map.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh'));
}

function timelineHTML() {
  const list = filteredEntries();
  if (!list.length) {
    if (!getDB().journal.length) {
      return `<div class="empty">
        <span class="empty-mark">记</span>
        <h3>还没有手记</h3>
        <p>不必完整，先记下来。一句话、一个画面、一句台词，都可以先放进这里。</p>
      </div>`;
    }
    return `<div class="empty">
      <span class="empty-mark">空</span>
      <h3>没有符合条件的记录</h3>
      <p>换个关键词或筛选条件试试。</p>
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

function contentOptionsHTML(selectedId) {
  const contents = [...getDB().contents].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  return `<option value="">不关联作品</option>${contents.map((c) => `<option value="${esc(c.id)}"${c.id === selectedId ? ' selected' : ''}>${c.content_type === 'book' ? '书籍' : '电影'} · ${esc(c.title)}</option>`).join('')}`;
}

function collectionOptionsHTML(selectedId) {
  return `<option value="">不关联专题</option>${getDB().collections.map((c) => `<option value="${esc(c.id)}"${c.id === selectedId ? ' selected' : ''}>${esc(c.title)}</option>`).join('')}`;
}

function composerTypesHTML(active) {
  return JOURNAL_TYPES.map((t) => `<button type="button" class="seal-chip${t.key === active ? ' active' : ''}" data-type="${t.key}" aria-pressed="${t.key === active}"><span class="seal">${t.seal}</span>${t.label}</button>`).join('');
}

function typeHint(type) {
  return (JOURNAL_TYPE_MAP[type] || JOURNAL_TYPE_MAP.thought).hint;
}

export function title() {
  return '随手记';
}

export function render(ctx) {
  const q = ctx.query || {};
  if (q.highlight) state.highlight = q.highlight;
  else if (!q.highlight && state.highlight && !q.keep) state.highlight = null;
  // 进入编辑状态时，如果被编辑的条目已被删除则复位
  if (state.editingId && !getDB().journal.some((j) => j.id === state.editingId)) {
    state.editingId = null;
    state.composerType = 'thought';
  }
  if (q.link && getContent(q.link)) state.pendingLink = q.link;
  if (q.focus) state.focusComposer = true;

  const tags = allTags();
  const counts = typeCounts();
  const preLink = state.pendingLink || '';
  const editing = state.editingId ? getDB().journal.find((j) => j.id === state.editingId) : null;
  const linkedContent = editing ? ((editing.links || []).find((l) => l.type === 'content') || {}).id || '' : preLink;
  const linkedColl = editing ? ((editing.links || []).find((l) => l.type === 'collection') || {}).id || '' : '';

  return `<div class="page journal-page">
    <div class="page-head">
      <div>
        <p class="kicker">Journal · 随手记</p>
        <h1 class="page-title">不必完整，<br><em>先记下来。</em></h1>
        <p class="lede">想法、观察、句子、瞬间、链接——它们不需要被整理得像文章，只要先被留下。</p>
      </div>
    </div>

    <section class="composer" id="j-composer" aria-label="记录一条手记">
      <div class="capture-top">
        <span class="capture-title"><span class="pen-dot"></span>写下此刻</span>
        <span class="capture-date" style="display:flex;align-items:center;gap:8px">
          <span class="composer-editing-tip" id="j-edit-tip" style="display:none">正在编辑一条手记</span>
          <span id="j-composer-date">${esc(fmtDate(todayISO()))}</span>
        </span>
      </div>
      <div class="composer-types" id="j-types">${composerTypesHTML(editing ? editing.entry_type : state.composerType)}</div>
      <textarea class="textarea composer-body" id="j-body" placeholder="不必完整，先记下来……（${esc(typeHint(editing ? editing.entry_type : state.composerType))}）" aria-label="手记正文">${esc(editing ? editing.body : '')}</textarea>
      <input class="input" id="j-url" type="url" inputmode="url" placeholder="粘贴链接地址 https://…" value="${esc(editing ? editing.url || '' : '')}" style="display:${(editing ? editing.entry_type : state.composerType) === 'link' ? '' : 'none'};margin-top:6px" aria-label="链接地址">
      <div class="composer-extra" id="j-extra" style="margin-top:10px">
        <div class="field">
          <label for="j-date">日期</label>
          <input class="input input-sm" type="date" id="j-date" value="${esc(editing ? editing.entry_date : todayISO())}">
        </div>
        <div class="field span2">
          <label for="j-tags">标签 <span>用逗号或空格分隔，选填</span></label>
          <input class="input input-sm" id="j-tags" placeholder="例如：夜、香港电影、待想" value="${esc(editing ? (editing.tags || []).join(' / ') : '')}" autocomplete="off">
        </div>
      </div>
      <details class="ai-config" id="j-more" style="margin-top:10px"${editing && (editing.title || linkedContent || linkedColl) ? ' open' : ''}>
        <summary>更多选项（标题、关联作品 / 专题）<span class="chev">${icon('chevron', 16)}</span></summary>
        <div class="ai-config-body">
          <div class="field">
            <label for="j-title">标题 <span>选填，不写也可以</span></label>
            <input class="input" id="j-title" placeholder="给它起个小标题" value="${esc(editing ? editing.title || '' : '')}" autocomplete="off">
          </div>
          <div class="ai-config-grid">
            <div class="field">
              <label for="j-link-content">关联作品</label>
              <select class="select" id="j-link-content">${contentOptionsHTML(linkedContent)}</select>
            </div>
            <div class="field">
              <label for="j-link-coll">关联专题</label>
              <select class="select" id="j-link-coll">${collectionOptionsHTML(linkedColl)}</select>
            </div>
          </div>
        </div>
      </details>
      <div class="composer-foot">
        <span class="hint"><kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>Enter</kbd> 保存 · 只写一句也可以</span>
        <div style="display:flex;gap:8px;align-items:center">
          <button type="button" class="btn btn-ghost btn-sm" id="j-cancel-edit" style="display:${editing ? '' : 'none'}">取消编辑</button>
          <button type="button" class="btn btn-primary" id="j-save">${icon('pen', 16)} ${editing ? '保存修改' : '收进来'}</button>
        </div>
      </div>
    </section>

    <div class="journal-toolbar">
      <div class="row">
        <div class="search-box">
          ${icon('search', 17)}
          <input class="input" id="j-search" type="search" placeholder="搜索手记正文、标题、标签…" value="${esc(state.q)}" aria-label="搜索手记" autocomplete="off">
        </div>
      </div>
      <div class="type-filter-row" id="j-type-filter">${journalTypeChips(state.type, { includeAll: true, counts })}</div>
      ${tags.length ? `<div class="tag-cloud" id="j-tag-cloud">
        <button type="button" class="tag-filter${state.tag === 'all' ? ' active' : ''}" data-tag="all">全部标签</button>
        ${tags.slice(0, 16).map(([t, n]) => `<button type="button" class="tag-filter${state.tag === t ? ' active' : ''}" data-tag="${esc(t)}">#${esc(t)} · ${n}</button>`).join('')}
      </div>` : ''}
    </div>

    <div id="j-timeline">${timelineHTML()}</div>

    <div class="storage-note">
      ${icon('lock', 14)}
      <span>手记只保存在当前浏览器，默认私密，不会公开或发送给第三方。清理浏览器数据前，记得在「设置」里导出 JSON 备份。</span>
    </div>
  </div>`;
}

export function mount(root, ctx) {
  const page = root.querySelector('.page');
  if (!page) return;
  const composer = page.querySelector('#j-composer');
  const bodyEl = page.querySelector('#j-body');
  const urlEl = page.querySelector('#j-url');
  const typesEl = page.querySelector('#j-types');
  const saveBtn = page.querySelector('#j-save');
  const cancelBtn = page.querySelector('#j-cancel-edit');
  const tipEl = page.querySelector('#j-edit-tip');

  const currentType = () => state.editingId
    ? (getDB().journal.find((j) => j.id === state.editingId) || {}).entry_type || state.composerType
    : state.composerType;

  const paintTypes = (active) => {
    typesEl.innerHTML = composerTypesHTML(active);
    urlEl.style.display = active === 'link' ? '' : 'none';
    bodyEl.placeholder = `不必完整，先记下来……（${typeHint(active)}）`;
  };

  const setEditing = (entry) => {
    if (!entry) {
      state.editingId = null;
      state.composerType = 'thought';
      return;
    }
    state.editingId = entry.id;
    state.composerType = entry.entry_type;
  };

  const save = () => {
    const editingEntry = state.editingId ? getDB().journal.find((j) => j.id === state.editingId) : null;
    const activeType = editingEntry ? editingEntry.entry_type : state.composerType;
    const body = bodyEl.value.trim();
    const url = urlEl.value.trim();
    if (!body && !url) {
      toast('写点什么再收进来吧', { icon: 'info' });
      bodyEl.focus();
      return;
    }
    const links = [];
    const contentSel = page.querySelector('#j-link-content');
    const collSel = page.querySelector('#j-link-coll');
    if (contentSel && contentSel.value) links.push({ type: 'content', id: contentSel.value });
    if (collSel && collSel.value) {
      const col = getCollection(collSel.value);
      if (col) links.push({ type: 'collection', id: col.id, label: col.title });
    }
    const payload = {
      entry_type: activeType,
      title: page.querySelector('#j-title').value.trim(),
      body,
      url: activeType === 'link' ? url : '',
      entry_date: page.querySelector('#j-date').value || todayISO(),
      tags: toList(page.querySelector('#j-tags').value),
      links,
    };
    if (editingEntry) {
      state.editingId = null;
      state.composerType = 'thought';
      updateJournal(editingEntry.id, payload);
      toast('手记已更新');
    } else {
      state.composerType = 'thought';
      addJournal(payload);
      toast('已收进随手记');
    }
  };

  // 编辑 / 取消
  cancelBtn.addEventListener('click', () => {
    state.editingId = null;
    state.composerType = 'thought';
    ctx.refresh();
  });

  // 类型切换
  typesEl.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-type]');
    if (!b) return;
    const type = b.dataset.type;
    if (state.editingId) {
      // 编辑时也允许改类型
      const entry = getDB().journal.find((j) => j.id === state.editingId);
      if (entry) { entry.entry_type = type; }
    } else {
      state.composerType = type;
    }
    paintTypes(type);
  });

  saveBtn.addEventListener('click', save);
  bodyEl.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      save();
    }
  });

  // 工具栏：搜索 / 类型 / 标签
  const search = page.querySelector('#j-search');
  const rerenderTimeline = () => {
    const box = page.querySelector('#j-timeline');
    if (box) box.innerHTML = timelineHTML();
  };
  const doSearch = debounce(() => {
    state.q = search.value;
    rerenderTimeline();
  }, 160);
  search.addEventListener('input', doSearch);

  page.querySelector('#j-type-filter').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-jtype]');
    if (!b) return;
    state.type = b.dataset.jtype;
    page.querySelector('#j-type-filter').innerHTML = journalTypeChips(state.type, { includeAll: true, counts: typeCounts() });
    rerenderTimeline();
  });

  const cloud = page.querySelector('#j-tag-cloud');
  if (cloud) {
    cloud.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-tag]');
      if (!b) return;
      state.tag = b.dataset.tag;
      cloud.querySelectorAll('.tag-filter').forEach((x) => x.classList.toggle('active', x.dataset.tag === state.tag));
      rerenderTimeline();
    });
  }

  // 时间线内操作
  page.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const action = el.dataset.action;
    if (action === 'edit-note') {
      const entry = getDB().journal.find((j) => j.id === el.dataset.id);
      if (!entry) return;
      setEditing(entry);
      // 直接填入表单（避免整页重绘丢失滚动位置）
      paintTypes(entry.entry_type);
      bodyEl.value = entry.body || '';
      urlEl.value = entry.url || '';
      page.querySelector('#j-date').value = entry.entry_date || todayISO();
      page.querySelector('#j-tags').value = (entry.tags || []).join(' / ');
      page.querySelector('#j-title').value = entry.title || '';
      const contentLink = (entry.links || []).find((l) => l.type === 'content');
      const collLink = (entry.links || []).find((l) => l.type === 'collection');
      page.querySelector('#j-link-content').innerHTML = contentOptionsHTML(contentLink ? contentLink.id : '');
      page.querySelector('#j-link-coll').innerHTML = collectionOptionsHTML(collLink ? collLink.id : '');
      if (entry.title || contentLink || collLink) page.querySelector('#j-more').open = true;
      composer.classList.add('editing');
      tipEl.style.display = '';
      cancelBtn.style.display = '';
      saveBtn.innerHTML = `${icon('pen', 16)} 保存修改`;
      page.querySelector('#j-composer-date').textContent = '编辑中';
      composer.scrollIntoView({ behavior: 'smooth', block: 'start' });
      bodyEl.focus({ preventScroll: true });
      return;
    }
    if (action === 'delete-note') {
      const entry = getDB().journal.find((j) => j.id === el.dataset.id);
      if (!entry) return;
      confirmDialog({
        title: '删除这条手记？',
        message: '删除后几秒内可以在底部提示条里点「撤销」。',
        confirmText: '删除',
        danger: true,
      }).then((ok) => {
        if (!ok) return;
        if (state.editingId === entry.id) { state.editingId = null; state.composerType = 'thought'; }
        deleteJournal(entry.id);
        toast('已删除这条手记', {
          icon: 'trash', actionLabel: '撤销', duration: 7000,
          onAction: () => { undoDelete(); toast('已恢复'); },
        });
      });
      return;
    }
    if (action === 'filter-tag') {
      state.tag = el.dataset.tag;
      const c = page.querySelector('#j-tag-cloud');
      if (c) c.querySelectorAll('.tag-filter').forEach((x) => x.classList.toggle('active', x.dataset.tag === state.tag));
      rerenderTimeline();
      page.querySelector('#j-timeline').scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    if (action === 'open-content') {
      import('../features/content.js').then((m) => m.openContentDetail(el.dataset.id));
      return;
    }
    if (action === 'j-clear-filter') {
      state.type = 'all'; state.q = ''; state.tag = 'all';
      search.value = '';
      page.querySelector('#j-type-filter').innerHTML = journalTypeChips(state.type, { includeAll: true, counts: typeCounts() });
      if (cloud) cloud.querySelectorAll('.tag-filter').forEach((x) => x.classList.toggle('active', x.dataset.tag === 'all'));
      rerenderTimeline();
    }
  });

  // 从详情跳转：高亮某条手记 / 聚焦输入框
  if (state.highlight) {
    const target = page.querySelector('.entry.highlight');
    if (target) setTimeout(() => target.scrollIntoView({ behavior: 'smooth', block: 'center' }), 120);
  }
  if (state.focusComposer) {
    state.focusComposer = false;
    setTimeout(() => {
      composer.scrollIntoView({ behavior: 'smooth', block: 'center' });
      bodyEl.focus({ preventScroll: true });
    }, 120);
  }
  state.pendingLink = '';
}
