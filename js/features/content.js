// Little Universe · 收藏作品：详情弹层、添加 / 编辑表单、删除与撤销

import {
  openModal, confirmDialog, toast, esc, icon, normalizeDate,
} from '../ui.js';
import {
  getDB, getContent, getRecordForContent, findDuplicate, addContent, saveContentDetail,
  deleteContent, undoDelete,
} from '../store.js';
import { STATUS_META, defaultStatus, statusMetaFor } from '../data/presets.js';
import { coverHTML, kindLabel, contentMetaLine, fmtPlaytime } from '../views.js';
import { navigate } from '../app.js';

/* ------------------------------------------------------------------ */
/* 详情                                                                */
/* ------------------------------------------------------------------ */

export function openContentDetail(contentId) {
  const c = getContent(contentId);
  if (!c) return;
  const db = getDB();
  const rec = getRecordForContent(contentId) || {
    id: '', content_id: contentId, status: defaultStatus(c.content_type),
    personal_rating: null, platform_rating: null, marked_at: '', finished_at: '',
    review: '', private_note: '', source: 'manual',
  };
  const kind = c.content_type;
  const linkedNotes = db.journal.filter((j) => (j.links || []).some((l) => l.type === 'content' && l.id === contentId));
  const eids = c.external_ids || {};
  const doubanUrl = kind === 'game' ? '' : (eids.douban_url || (eids.douban_id ? `https://${kind === 'book' ? 'book' : 'movie'}.douban.com/subject/${eids.douban_id}/` : ''));
  const steamUrl = kind === 'game' && eids.steam_appid ? `https://store.steampowered.com/app/${eids.steam_appid}/` : '';
  const hoursText = rec.playtime_minutes ? fmtPlaytime(rec.playtime_minutes) : '';

  let rating = rec.personal_rating || 0;
  let status = rec.status || defaultStatus(kind);

  const statusBtns = statusMetaFor(kind);
  const isBook = kind === 'book';
  const isGame = kind === 'game';

  const starsInput = (val) => [1, 2, 3, 4, 5].map((i) => `<button type="button" data-star="${i}" class="${i <= val ? 'on' : ''}" aria-label="${i} 星">★</button>`).join('');

  const body = `
    <div class="detail-grid">
      <div class="cover-box detail-cover">${coverHTML(c)}</div>
      <div class="detail-right">
        <h3>${esc(c.title)}</h3>
        ${c.original_title ? `<div class="orig">${esc(c.original_title)}</div>` : ''}
        <div class="meta-line">${esc(contentMetaLine(c))}</div>
        <div class="detail-tags" style="margin-top:7px">
          ${(c.genres || []).map((g) => `<span class="tag ${isBook ? 'blue' : isGame ? 'mustard' : 'sage'}">${esc(g)}</span>`).join('')}
          ${rec.source === 'sample' ? '<span class="badge red">初始样例</span>' : ''}
          ${rec.source === 'douban_import' ? '<span class="badge sage">来自豆瓣导入</span>' : ''}
          ${rec.source === 'steam_import' ? '<span class="badge sage">来自 Steam 资料</span>' : ''}
          ${hoursText ? `<span class="badge ink">已玩 ${esc(hoursText)}</span>` : ''}
          ${isGame && rec.extra && rec.extra.steam_recommended === false ? '<span class="badge red">Steam 评测：不推荐</span>' : ''}
          ${isGame && rec.extra && rec.extra.steam_recommended === true ? '<span class="badge mustard">Steam 评测：推荐</span>' : ''}
        </div>
        <div class="score-line">
          <span class="stars-input" id="dt-stars">${starsInput(rating)}</span>
          ${rec.platform_rating && !isGame ? `<span class="badge mustard">豆瓣评分 ${esc(rec.platform_rating)}</span>` : ''}
        </div>
        <button type="button" class="text-btn muted" data-act="edit-info" style="margin-top:6px">编辑作品资料（标题、${isBook ? '作者' : isGame ? '开发商' : '导演'}、封面等）</button>
      </div>
    </div>

    <div class="detail-block">
      <span class="db-label">我的状态</span>
      <div class="seg" id="dt-status">
        ${statusBtns.map((s) => `<button type="button" data-status="${s.key}" class="${s.key === status ? 'active' : ''}">${esc(s.label)}</button>`).join('')}
      </div>
    </div>

    <div class="detail-row2">
      <div class="field"><label for="dt-marked">标记日期</label><input class="input input-sm" type="date" id="dt-marked" value="${esc(rec.marked_at || '')}"></div>
      <div class="field"><label for="dt-finished">${isBook ? '读完日期' : isGame ? '玩完 / 通关日期' : '看完日期'}</label><input class="input input-sm" type="date" id="dt-finished" value="${esc(rec.finished_at || '')}"></div>
    </div>

    <div class="field">
      <label for="dt-review">短评 <span>${isBook ? '读后的一句感受' : isGame ? '玩后的一句感受' : '看完的一句话'}</span></label>
      <textarea class="textarea" id="dt-review" rows="2" placeholder="一句话也行…">${esc(rec.review || '')}</textarea>
    </div>
    <div class="field">
      <label for="dt-note">私人笔记 <span>只给自己看</span></label>
      <textarea class="textarea" id="dt-note" rows="3" placeholder="想记下的细节、疑问或联想…">${esc(rec.private_note || '')}</textarea>
    </div>

    ${c.description ? `<div class="field"><span class="db-label">简介</span><p style="font-size:13px;color:var(--ink-2);line-height:1.7">${esc(c.description)}</p></div>` : ''}

    <div class="field">
      <span class="db-label">关联手记 <span class="muted">${linkedNotes.length}</span></span>
      ${linkedNotes.length ? `<div class="linked-list">${linkedNotes.map((n) => `<button type="button" class="linked-item" data-act="open-note" data-id="${esc(n.id)}"><span class="badge">手记</span><span class="li-body">${esc(n.title || n.body).slice(0, 60)}</span>${icon('arrow', 14)}</button>`).join('')}</div>` : '<p class="hint" style="font-size:12px;color:var(--faint)">还没有和它关联的手记。</p>'}
      <button type="button" class="text-btn" data-act="write-note" style="margin-top:4px">＋ 为此写一条手记</button>
    </div>

    ${doubanUrl ? `<div style="font-size:12px"><span class="db-label">豆瓣条目 </span><a class="douban-link" href="${esc(doubanUrl)}" target="_blank" rel="noopener noreferrer">${esc(doubanUrl)}</a></div>` : ''}
    ${steamUrl ? `<div style="font-size:12px"><span class="db-label">Steam 条目 </span><a class="douban-link" href="${esc(steamUrl)}" target="_blank" rel="noopener noreferrer">${esc(steamUrl)}</a></div>` : ''}
    ${rec.source === 'sample' && !rec.marked_at ? '<p class="hint" style="font-size:11.5px;color:var(--faint);line-height:1.6">这是一条初始样例（来自你特别提到的影片），不是完整豆瓣数据。补充日期与笔记后，它会出现在年度回顾里。</p>' : ''}
  `;

  const foot = `
    <button type="button" class="btn btn-danger btn-sm foot-left" data-act="delete">${icon('trash', 15)} 删除</button>
    <button type="button" class="btn btn-line" data-act="cancel">取消</button>
    <button type="button" class="btn btn-primary" data-act="save">保存</button>
  `;

  const ref = openModal({
    title: `${kindLabel(kind)} · ${c.year || '年份未填'}`,
    sub: '我的收藏记录',
    body,
    foot,
    size: 'modal-wide',
    onMount: ({ modal, close }) => {
      const starsEl = modal.querySelector('#dt-stars');
      const paintStars = () => {
        starsEl.querySelectorAll('button').forEach((b) => {
          b.classList.toggle('on', Number(b.dataset.star) <= rating);
        });
      };
      starsEl.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-star]');
        if (!b) return;
        const v = Number(b.dataset.star);
        rating = rating === v ? 0 : v;
        paintStars();
      });
      const statusEl = modal.querySelector('#dt-status');
      statusEl.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-status]');
        if (!b) return;
        status = b.dataset.status;
        statusEl.querySelectorAll('button').forEach((x) => x.classList.toggle('active', x.dataset.status === status));
      });

      modal.querySelector('[data-act="cancel"]').addEventListener('click', () => close());

      modal.querySelector('[data-act="save"]').addEventListener('click', () => {
        saveContentDetail(c.id, rec.id, {}, {
          status,
          personal_rating: rating || null,
          marked_at: modal.querySelector('#dt-marked').value || '',
          finished_at: modal.querySelector('#dt-finished').value || '',
          review: modal.querySelector('#dt-review').value.trim(),
          private_note: modal.querySelector('#dt-note').value.trim(),
        });
        close();
        toast('已保存到你的收藏', { icon: 'check' });
      });

      modal.querySelector('[data-act="delete"]').addEventListener('click', async () => {
        const ok = await confirmDialog({
          title: `删除《${c.title}》？`,
          message: '它的评分、短评和私人笔记会一起删除，专题里的关联也会移除。删除后几秒内可以在底部提示条里点「撤销」。',
          confirmText: '删除',
          danger: true,
        });
        if (!ok) return;
        deleteContent(c.id);
        close();
        toast(`已删除《${c.title}》`, {
          icon: 'trash',
          actionLabel: '撤销',
          duration: 7000,
          onAction: () => { undoDelete(); toast('已恢复'); },
        });
      });

      modal.querySelector('[data-act="edit-info"]').addEventListener('click', () => {
        close();
        openContentForm({ kind, content: c });
      });

      modal.querySelector('[data-act="write-note"]').addEventListener('click', () => {
        close();
        navigate(`/journal?focus=1&link=${encodeURIComponent(c.id)}`);
      });

      modal.querySelectorAll('[data-act="open-note"]').forEach((btn) => {
        btn.addEventListener('click', () => {
          close();
          navigate(`/journal?highlight=${encodeURIComponent(btn.dataset.id)}`);
        });
      });
    },
  });
  return ref;
}

/* ------------------------------------------------------------------ */
/* 添加 / 编辑作品                                                      */
/* ------------------------------------------------------------------ */

function resizeImageFile(file, maxW = 400) {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) { reject(new Error('请选择图片文件')); return; }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('读取图片失败'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('图片解析失败'));
      img.onload = () => {
        const scale = Math.min(1, maxW / img.width);
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#F5EEE1';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

export function openContentForm({ kind: initialKind = 'film', content = null } = {}) {
  const editing = !!content;
  let kind = content ? content.content_type : (['book', 'game'].includes(initialKind) ? initialKind : 'film');
  const rec = editing ? (getRecordForContent(content.id) || {}) : {};

  let values = {
    title: content ? content.title : '',
    original_title: content ? (content.original_title || '') : '',
    year: content && content.year ? String(content.year) : '',
    creator: content ? (content.creator || '') : '',
    country_or_region: content ? (content.country_or_region || '') : '',
    publisher: content ? (content.publisher || '') : '',
    genres: content ? (content.genres || []).join(' / ') : '',
    cover_url: content ? (content.cover_url || '') : '',
    description: content ? (content.description || '') : '',
    personal_rating: rec.personal_rating || 0,
    platform_rating: rec.platform_rating != null ? String(rec.platform_rating) : '',
    status: rec.status || defaultStatus(kind),
    marked_at: rec.marked_at || '',
    finished_at: rec.finished_at || '',
    review: rec.review || '',
    private_note: rec.private_note || '',
    douban_id: content && content.external_ids ? (content.external_ids.douban_id || '') : '',
    douban_url: content && content.external_ids ? (content.external_ids.douban_url || '') : '',
    steam_appid: content && content.external_ids ? (content.external_ids.steam_appid || '') : '',
  };

  let ref = null;

  function formHTML() {
    const statuses = statusMetaFor(kind);
    if (!statuses.some((s) => s.key === values.status)) values.status = defaultStatus(kind);
    const isBook = kind === 'book';
    const isGame = kind === 'game';
    return `
      ${editing ? '' : `<div class="field"><span class="field-label">类型</span>
        <div class="seg" id="f-kind" style="align-self:flex-start">
          <button type="button" data-kind="film" class="${kind === 'film' ? 'active' : ''}">${icon('film', 15)} 电影</button>
          <button type="button" data-kind="book" class="${kind === 'book' ? 'active' : ''}">${icon('book', 15)} 书籍</button>
          <button type="button" data-kind="game" class="${kind === 'game' ? 'active' : ''}">${icon('game', 15)} 游戏</button>
        </div></div>`}

      <div class="field">
        <label for="f-title">${isBook ? '书名' : isGame ? '游戏名' : '片名'} <span>必填</span></label>
        <input class="input" id="f-title" value="${esc(values.title)}" placeholder="${isBook ? '例如：百年孤独' : isGame ? '例如：奥伯拉丁的回归' : '例如：花样年华'}" autocomplete="off">
      </div>

      <div class="detail-row2">
        <div class="field">
          <label for="f-creator">${isBook ? '作者' : isGame ? '开发商' : '导演'}</label>
          <input class="input" id="f-creator" value="${esc(values.creator)}" placeholder="${isBook ? '作者' : isGame ? '开发商 / 工作室' : '导演'}" autocomplete="off">
        </div>
        <div class="field">
          <label for="f-year">${isBook ? '出版年份' : isGame ? '发行年份' : '上映年份'}</label>
          <input class="input" id="f-year" type="number" inputmode="numeric" min="1000" max="2100" value="${esc(values.year)}" placeholder="选填">
        </div>
      </div>

      <div class="detail-row2">
        <div class="field">
          <span class="field-label">我的评分</span>
          <div class="stars-input" id="f-stars">
            ${[1, 2, 3, 4, 5].map((i) => `<button type="button" data-star="${i}" class="${i <= (Number(values.personal_rating) || 0) ? 'on' : ''}" aria-label="${i} 星">★</button>`).join('')}
          </div>
        </div>
        <div class="field">
          <span class="field-label">状态</span>
          <div class="seg" id="f-status" style="align-self:flex-start">
            ${statuses.map((s) => `<button type="button" data-status="${s.key}" class="${s.key === values.status ? 'active' : ''}">${esc(s.label)}</button>`).join('')}
          </div>
        </div>
      </div>

      <div class="field">
        <label for="f-review">${isBook ? '短评 / 读后感受' : isGame ? '短评 / 玩后感受' : '短评'} <span>选填</span></label>
        <textarea class="textarea" id="f-review" rows="2" style="min-height:64px" placeholder="一句话也可以">${esc(values.review)}</textarea>
      </div>

      <details class="ai-config">
        <summary>更多信息（原名、类型、封面、${isGame ? 'Steam 链接' : '豆瓣链接'}…）<span class="chev">${icon('chevron', 16)}</span></summary>
        <div class="ai-config-body">
          <div class="detail-row2">
            <div class="field">
              <label for="f-orig">${isBook ? '原作名' : isGame ? '英文名 / 原名' : '原名 / 外文名'}</label>
              <input class="input" id="f-orig" value="${esc(values.original_title)}" placeholder="选填">
            </div>
            <div class="field">
              <label for="f-region">${isBook ? '出版信息（出版社等）' : isGame ? '发行商 / 平台' : '国家 / 地区'}</label>
              <input class="input" id="f-region" value="${esc(isBook || isGame ? values.publisher : values.country_or_region)}" placeholder="选填">
            </div>
          </div>
          <div class="field">
            <label for="f-genres">类型 / 标签 <span>用 / 或逗号分隔</span></label>
            <input class="input" id="f-genres" value="${esc(values.genres)}" placeholder="${isBook ? '小说 / 魔幻现实主义' : isGame ? '冒险 / 独立 / 角色扮演' : '剧情 / 悬疑'}">
          </div>
          <div class="field">
            <label for="f-cover">封面 / 海报链接 <span>没有封面也可以，会生成一张文字占位封面</span></label>
            <input class="input" id="f-cover" value="${esc(values.cover_url)}" placeholder="https://… 或 上传本地图片">
            <label class="btn btn-line btn-sm" style="align-self:flex-start;margin-top:2px;cursor:pointer">
              ${icon('upload', 14)} 上传本地封面
              <input type="file" id="f-cover-file" accept="image/*" style="display:none">
            </label>
            <span class="hint">上传的图片会在本地压缩到宽 400px 后保存，不上传到任何服务器。</span>
          </div>
          ${isGame ? `<div class="field">
            <label for="f-steam">Steam AppID <span>选填，用于生成商店链接（如 653530）</span></label>
            <input class="input" id="f-steam" value="${esc(values.steam_appid)}" placeholder="数字 AppID" inputmode="numeric" autocomplete="off">
          </div>` : `<div class="detail-row2">
            <div class="field">
              <label for="f-douban-url">豆瓣链接 <span>选填</span></label>
              <input class="input" id="f-douban-url" value="${esc(values.douban_url)}" placeholder="https://…">
            </div>
            <div class="field">
              <label for="f-platform">豆瓣评分 <span>0–10，与你自己的评分分开存</span></label>
              <input class="input" id="f-platform" type="number" step="0.1" min="0" max="10" value="${esc(values.platform_rating)}" placeholder="选填">
            </div>
          </div>`}
          <div class="detail-row2">
            <div class="field">
              <label for="f-marked">标记日期</label>
              <input class="input" type="date" id="f-marked" value="${esc(values.marked_at)}">
            </div>
            <div class="field">
              <label for="f-finished">${isBook ? '读完日期' : isGame ? '玩完 / 通关日期' : '看完日期'}</label>
              <input class="input" type="date" id="f-finished" value="${esc(values.finished_at)}">
            </div>
          </div>
          <div class="field">
            <label for="f-note">私人笔记</label>
            <textarea class="textarea" id="f-note" rows="3" placeholder="只给自己看">${esc(values.private_note)}</textarea>
          </div>
          <div class="field">
            <label for="f-desc">简介 <span>选填</span></label>
            <textarea class="textarea" id="f-desc" rows="2" style="min-height:60px">${esc(values.description)}</textarea>
          </div>
        </div>
      </details>
      <p class="hint" style="font-size:11.5px;color:var(--faint)">数据只保存在当前浏览器。豆瓣评分与你自己的评分是两套独立字段，不会混在一起。</p>
    `;
  }

  function mountForm(modal) {
    const bodyEl = modal.querySelector('.modal-body');
    const collect = () => {
      const v = (id) => { const el = modal.querySelector(id); return el ? el.value : ''; };
      const title = v('#f-title').trim();
      const yearRaw = v('#f-year').trim();
      const region = v('#f-region').trim();
      const isBook = kind === 'book';
      const isGame = kind === 'game';
      const toPublisher = isBook || isGame;
      return {
        title,
        original_title: v('#f-orig').trim(),
        year: yearRaw ? Number(yearRaw) : null,
        creator: v('#f-creator').trim(),
        country_or_region: toPublisher ? '' : region,
        publisher: toPublisher ? region : '',
        genres: v('#f-genres'),
        cover_url: v('#f-cover').trim(),
        description: v('#f-desc').trim(),
        personal_rating: Number(values.personal_rating) || 0,
        platform_rating: isGame ? '' : v('#f-platform').trim(),
        status: values.status,
        marked_at: normalizeDate(v('#f-marked')),
        finished_at: normalizeDate(v('#f-finished')),
        review: v('#f-review').trim(),
        private_note: v('#f-note').trim(),
        douban_url: isGame ? '' : v('#f-douban-url').trim(),
        steam_appid: isGame ? v('#f-steam').trim() : '',
      };
    };

    const bind = () => {
      const starsEl = modal.querySelector('#f-stars');
      if (starsEl) {
        starsEl.addEventListener('click', (e) => {
          const b = e.target.closest('button[data-star]');
          if (!b) return;
          const n = Number(b.dataset.star);
          values.personal_rating = Number(values.personal_rating) === n ? 0 : n;
          starsEl.querySelectorAll('button').forEach((x) => x.classList.toggle('on', Number(x.dataset.star) <= values.personal_rating));
        });
      }
      const statusEl = modal.querySelector('#f-status');
      if (statusEl) {
        statusEl.addEventListener('click', (e) => {
          const b = e.target.closest('button[data-status]');
          if (!b) return;
          values.status = b.dataset.status;
          statusEl.querySelectorAll('button').forEach((x) => x.classList.toggle('active', x.dataset.status === values.status));
        });
      }
      const kindEl = modal.querySelector('#f-kind');
      if (kindEl) {
        kindEl.addEventListener('click', (e) => {
          const b = e.target.closest('button[data-kind]');
          if (!b || b.dataset.kind === kind) return;
          values = { ...values, ...collect() };
          kind = b.dataset.kind;
          values.status = defaultStatus(kind);
          bodyEl.innerHTML = formHTML();
          bind();
        });
      }
      const coverInput = modal.querySelector('#f-cover');
      const fileInput = modal.querySelector('#f-cover-file');
      if (fileInput) {
        fileInput.addEventListener('change', async () => {
          const file = fileInput.files && fileInput.files[0];
          if (!file) return;
          try {
            const dataUrl = await resizeImageFile(file, 400);
            values.cover_url = dataUrl;
            coverInput.value = dataUrl;
            toast('封面已压缩并放入表单，记得点保存');
          } catch (err) {
            toast(err.message || '图片处理失败，已忽略', { icon: 'info' });
          }
        });
      }
    };

    bodyEl.innerHTML = formHTML();
    bind();

    modal.querySelector('[data-act="cancel"]').addEventListener('click', () => ref.close());

    modal.querySelector('[data-act="save"]').addEventListener('click', () => {
      const v = collect();
      if (!v.title) {
        toast('先给它一个标题吧', { icon: 'info' });
        const t = modal.querySelector('#f-title');
        if (t) t.focus();
        return;
      }
      const yearNum = v.year && Number.isFinite(v.year) ? v.year : null;
      const contentData = {
        title: v.title,
        original_title: v.original_title,
        year: yearNum,
        creator: v.creator,
        country_or_region: v.country_or_region,
        publisher: v.publisher,
        genres: v.genres,
        cover_url: v.cover_url,
        description: v.description,
      };
      const recordData = {
        status: v.status,
        personal_rating: v.personal_rating || null,
        platform_rating: v.platform_rating === '' ? null : Number(v.platform_rating),
        marked_at: v.marked_at,
        finished_at: v.finished_at,
        review: v.review,
        private_note: v.private_note,
      };

      if (editing) {
        const patchContent = { ...contentData };
        if (kind === 'game') {
          patchContent.external_ids = { ...(content.external_ids || {}) };
          if (v.steam_appid) patchContent.external_ids.steam_appid = v.steam_appid;
          else delete patchContent.external_ids.steam_appid;
        } else if (v.douban_url || (content.external_ids && content.external_ids.douban_id)) {
          patchContent.external_ids = { ...(content.external_ids || {}) };
          if (v.douban_url) patchContent.external_ids.douban_url = v.douban_url;
        }
        saveContentDetail(content.id, rec.id || '', patchContent, recordData);
        // 保持原始来源；来源字段由 saveContentDetail 沿用旧值
        ref.close();
        toast('已更新作品资料');
        return;
      }

      // 新增：先查重
      const doubanIdMatch = (v.douban_url || '').match(/subject\/(\d+)/);
      const dup = findDuplicate(kind, { title: v.title, year: yearNum, creator: v.creator, douban_id: doubanIdMatch ? doubanIdMatch[1] : '', steam_appid: v.steam_appid || '' });
      if (dup) {
        ref.close();
        toast(`收藏里已有《${dup.title}》，已为你打开它的详情`, { icon: 'info' });
        openContentDetail(dup.id);
        return;
      }
      const external_ids = {};
      if (kind === 'game') {
        if (v.steam_appid) external_ids.steam_appid = v.steam_appid;
      } else if (v.douban_url) {
        external_ids.douban_url = v.douban_url;
        const m = v.douban_url.match(/subject\/(\d+)/);
        if (m) external_ids.douban_id = m[1];
      }
      addContent(kind, { ...contentData, external_ids }, { ...recordData, source: 'manual' });
      ref.close();
      toast(kind === 'book' ? `《${v.title}》已放进书架` : kind === 'game' ? `《${v.title}》已收进游戏收藏` : `《${v.title}》已收进收藏`);
    });
  }

  ref = openModal({
    title: editing ? `编辑${kindLabel(kind)}资料` : (kind === 'book' ? '添加一本书' : kind === 'game' ? '添加一款游戏' : '添加一部电影'),
    sub: editing ? '修改后点「保存修改」' : '只有标题是必填，其他可以慢慢补',
    body: '',
    foot: `<button type="button" class="btn btn-line" data-act="cancel">取消</button>
           <button type="button" class="btn btn-primary" data-act="save">${editing ? '保存修改' : '收进收藏'}</button>`,
    size: 'modal-wide',
    onMount: ({ modal }) => mountForm(modal),
  });
  return ref;
}
