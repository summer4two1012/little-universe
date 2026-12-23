// Little Universe · 数据层
// 第一版：浏览器 localStorage 持久化（纯前端、无服务器）。数据结构与导出格式已为后续云端同步预留。

import {
  JOURNAL_TYPE_MAP, SAMPLE_FILMS, SAMPLE_COLLECTIONS, defaultStatus, doneStatus,
} from './data/presets.js';
import { uid, nowISO, todayISO, normalizeDate } from './ui.js';

const STORAGE_KEY = 'little-universe.db.v1';
const SCHEMA_VERSION = 1;

let db = null;
let memoryOnly = false;
let storageError = '';
const listeners = new Set();
let lastDeleted = null;

/* ------------------------------------------------------------------ */
/* 基础：加载 / 保存 / 订阅                                            */
/* ------------------------------------------------------------------ */

function emptyDB() {
  return {
    meta: {
      schemaVersion: SCHEMA_VERSION,
      app: 'Little Universe',
      createdAt: nowISO(),
      updatedAt: nowISO(),
    },
    contents: [],
    records: [],
    journal: [],
    tags: [],
    collections: [],
    collection_items: [],
    relationships: [],
    settings: { ai: null },
  };
}

function buildSeedDB() {
  const data = emptyDB();
  const filmIdByKey = {};
  SAMPLE_FILMS.forEach((f) => {
    const id = `film-sample-${f.key.toLowerCase()}`;
    filmIdByKey[f.key] = id;
    data.contents.push({
      id,
      content_type: 'film',
      title: f.title,
      original_title: f.original_title,
      year: f.year,
      creator: f.creator,
      country_or_region: f.country_or_region,
      publisher: '',
      genres: f.genres,
      cover_url: f.cover_url,
      external_ids: {},
      description: f.description,
      created_at: nowISO(),
      updated_at: nowISO(),
    });
    data.records.push({
      id: `rec-sample-${f.key.toLowerCase()}`,
      content_id: id,
      status: 'watched',
      personal_rating: 5, // 用户提到「特别喜欢」的 9 部影片
      platform_rating: null,
      marked_at: '',
      finished_at: '',
      review: '',
      private_note: '',
      source: 'sample',
      import_raw: null,
      created_at: nowISO(),
      updated_at: nowISO(),
    });
  });
  SAMPLE_COLLECTIONS.forEach((c, ci) => {
    const cid = `collection-sample-${ci + 1}`;
    data.collections.push({
      id: cid,
      title: c.title,
      description: c.description,
      tint: c.tint || '',
      cover: '',
      source: 'sample',
      created_at: nowISO(),
      updated_at: nowISO(),
    });
    c.films.forEach((key, i) => {
      data.collection_items.push({
        id: uid('ci'),
        collection_id: cid,
        item_type: 'content',
        item_id: filmIdByKey[key],
        sort_order: i,
        created_at: nowISO(),
      });
    });
  });
  return data;
}

function safeGetStorage() {
  try {
    const s = window.localStorage;
    const probe = '__lu_probe__';
    s.setItem(probe, '1');
    s.removeItem(probe);
    return s;
  } catch (err) {
    memoryOnly = true;
    storageError = err && err.message ? err.message : String(err);
    return null;
  }
}

function migrate(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const base = emptyDB();
  const merged = { ...base, ...raw };
  merged.meta = { ...base.meta, ...(raw.meta || {}) };
  merged.settings = { ai: null, ...(raw.settings || {}) };
  ['contents', 'records', 'journal', 'tags', 'collections', 'collection_items', 'relationships'].forEach((k) => {
    if (!Array.isArray(merged[k])) merged[k] = [];
  });
  // 兼容未来小版本
  merged.meta.schemaVersion = SCHEMA_VERSION;
  return merged;
}

export function initStore() {
  const s = safeGetStorage();
  let loaded = null;
  if (s) {
    try {
      const text = s.getItem(STORAGE_KEY);
      if (text) loaded = migrate(JSON.parse(text));
    } catch (err) {
      // 损坏的数据不直接覆盖：另存一份原始文本，重新开始
      try {
        const bad = s.getItem(STORAGE_KEY);
        if (bad) s.setItem(`${STORAGE_KEY}.corrupt.${Date.now()}`, bad);
      } catch { /* ignore */ }
      loaded = null;
    }
  }
  if (!loaded) {
    loaded = buildSeedDB();
    db = loaded;
    persist();
  } else {
    db = loaded;
  }
  // 启动时把「还没关联到收藏」的短评随手记同步一次（例如数据恢复 / 重新导入后）
  const synced = syncReviewEntriesIn(db);
  if (synced > 0) persist();
  return db;
}

function persist() {
  if (memoryOnly || !db) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch (err) {
    memoryOnly = true;
    storageError = err && err.message ? err.message : String(err);
    window.dispatchEvent(new CustomEvent('lu:storage-error', { detail: storageError }));
  }
}

function emit() {
  persist();
  listeners.forEach((fn) => {
    try { fn(db); } catch (err) { console.error('[store listener]', err); }
  });
}

export function getDB() {
  return db;
}

export function isMemoryOnly() {
  return memoryOnly;
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function commit(mutator) {
  const result = mutator(db);
  db.meta.updatedAt = nowISO();
  emit();
  return result;
}

/* ------------------------------------------------------------------ */
/* 小工具                                                              */
/* ------------------------------------------------------------------ */

export function toList(value) {
  if (Array.isArray(value)) return value.map((v) => String(v).trim()).filter(Boolean);
  if (value == null) return [];
  return String(value).split(/[\/、,，;；|｜]+/).map((v) => v.trim()).filter(Boolean);
}

export function normTitle(s) {
  return String(s || '').toLowerCase().replace(/[《》〈〉“”"'’\s·:：\-—_.!?！？,，。]/g, '');
}

export function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('读取文件失败'));
    reader.readAsDataURL(file);
  });
}

/* ------------------------------------------------------------------ */
/* 收藏：作品 + 个人记录                                                */
/* ------------------------------------------------------------------ */

export function getContent(id) {
  return db.contents.find((c) => c.id === id) || null;
}

export function getRecordsForContent(contentId) {
  return db.records.filter((r) => r.content_id === contentId);
}

export function getRecordForContent(contentId) {
  return db.records.find((r) => r.content_id === contentId) || null;
}

const CONTENT_KINDS = ['film', 'book', 'game'];
function normKind(kind) {
  return CONTENT_KINDS.includes(kind) ? kind : 'film';
}

export function findDuplicate(kind, { title, year, creator, douban_id, steam_appid } = {}) {
  const type = normKind(kind);
  if (douban_id) {
    const byId = db.contents.find((c) => c.content_type === type && c.external_ids && String(c.external_ids.douban_id) === String(douban_id));
    if (byId) return byId;
  }
  if (steam_appid) {
    const bySteam = db.contents.find((c) => c.content_type === type && c.external_ids && String(c.external_ids.steam_appid) === String(steam_appid));
    if (bySteam) return bySteam;
  }
  const nt = normTitle(title);
  if (!nt) return null;
  return db.contents.find((c) => {
    if (c.content_type !== type) return false;
    if (normTitle(c.title) !== nt) return false;
    if (year && c.year && Number(year) !== Number(c.year)) return false;
    if (!year && creator && c.creator && String(creator).trim().toLowerCase() !== String(c.creator).trim().toLowerCase()) {
      // 年份都缺失时，再用作者/导演/开发商 区分同名作品
      return false;
    }
    return true;
  }) || null;
}

function cleanContent(kind, data, base = {}) {
  const type = normKind(kind);
  return {
    id: base.id || data.id || uid(type === 'book' ? 'book' : type === 'game' ? 'game' : 'film'),
    content_type: type,
    title: String(data.title || '').trim(),
    original_title: String(data.original_title || '').trim(),
    year: data.year ? (Number(data.year) || null) : null,
    creator: String(data.creator || '').trim(),
    country_or_region: String(data.country_or_region || '').trim(),
    publisher: String(data.publisher || '').trim(),
    genres: toList(data.genres),
    cover_url: String(data.cover_url || '').trim(),
    cover_fit: data.cover_fit === 'wide' ? 'wide' : '',
    external_ids: { ...(base.external_ids || {}), ...(data.external_ids || {}) },
    description: String(data.description || '').trim(),
    created_at: base.created_at || nowISO(),
    updated_at: nowISO(),
  };
}

function cleanRecord(data, base = {}) {
  const rating = data.personal_rating;
  const personal = rating === '' || rating == null ? null : Math.round(Number(rating) * 10) / 10;
  const platform = data.platform_rating === '' || data.platform_rating == null ? null : Math.round(Number(data.platform_rating) * 10) / 10;
  const pt = data.playtime_minutes === '' || data.playtime_minutes == null ? null : Number(data.playtime_minutes);
  return {
    id: base.id || uid('rec'),
    content_id: base.content_id || data.content_id,
    status: data.status || base.status || 'want_to_watch',
    personal_rating: personal != null && Number.isFinite(personal) ? Math.min(5, Math.max(0.5, personal)) : null,
    platform_rating: platform != null && Number.isFinite(platform) ? Math.min(10, Math.max(0, platform)) : null,
    playtime_minutes: pt != null && Number.isFinite(pt) && pt >= 0 ? Math.round(pt) : null,
    marked_at: normalizeDate(data.marked_at) || base.marked_at || '',
    finished_at: normalizeDate(data.finished_at) || base.finished_at || '',
    review: data.review !== undefined ? String(data.review) : (base.review || ''),
    private_note: data.private_note !== undefined ? String(data.private_note) : (base.private_note || ''),
    source: data.source || base.source || 'manual',
    import_raw: data.import_raw !== undefined ? data.import_raw : (base.import_raw || null),
    extra: data.extra !== undefined ? (data.extra || null) : (base.extra || null),
    created_at: base.created_at || nowISO(),
    updated_at: nowISO(),
  };
}

/** 新增作品 + 一条个人记录 */
export function addContent(kind, contentData, recordData = {}) {
  const type = normKind(kind);
  const content = cleanContent(type, contentData);
  if (!content.title) throw new Error('标题不能为空');
  const record = cleanRecord({
    ...recordData,
    status: recordData.status || defaultStatus(type),
    source: recordData.source || 'manual',
  }, { content_id: content.id });
  commit((d) => {
    d.contents.push(content);
    d.records.push(record);
    syncReviewEntriesIn(d);
  });
  return { content, record };
}

export function updateContent(id, patch) {
  let updated = null;
  commit((d) => {
    const idx = d.contents.findIndex((c) => c.id === id);
    if (idx < 0) return;
    const base = d.contents[idx];
    updated = cleanContent(base.content_type, { ...base, ...patch }, base);
    d.contents[idx] = updated;
  });
  return updated;
}

export function updateRecord(recordId, patch) {
  let updated = null;
  commit((d) => {
    const idx = d.records.findIndex((r) => r.id === recordId);
    if (idx < 0) return;
    const base = d.records[idx];
    const merged = { ...base, ...patch };
    // 空字符串表示清空日期
    if (patch.marked_at === '') merged.marked_at = '';
    if (patch.finished_at === '') merged.finished_at = '';
    updated = cleanRecord(merged, base);
    if (patch.marked_at === '') updated.marked_at = '';
    if (patch.finished_at === '') updated.finished_at = '';
    updated.id = base.id;
    updated.content_id = base.content_id;
    updated.created_at = base.created_at;
    updated.source = patch.source || base.source;
    d.records[idx] = updated;
  });
  return updated;
}

/** 保存详情弹层：同时更新作品与个人记录 */
export function saveContentDetail(contentId, recordId, contentPatch, recordPatch) {
  const content = getContent(contentId);
  const record = getRecordForContent(contentId);
  if (!content) return null;
  const type = content.content_type;
  const newContent = cleanContent(type, { ...content, ...contentPatch }, content);
  let newRecord = null;
  if (record) {
    const merged = { ...record, ...recordPatch };
    newRecord = cleanRecord(merged, record);
    newRecord.id = record.id;
    newRecord.content_id = record.content_id;
    newRecord.created_at = record.created_at;
    newRecord.source = merged.source || record.source;
    newRecord.marked_at = recordPatch.marked_at !== undefined ? normalizeDate(recordPatch.marked_at) : record.marked_at;
    newRecord.finished_at = recordPatch.finished_at !== undefined ? normalizeDate(recordPatch.finished_at) : record.finished_at;
    if (recordPatch.personal_rating === null) newRecord.personal_rating = null;
    if (recordPatch.platform_rating === null) newRecord.platform_rating = null;
  }
  commit((d) => {
    const ci = d.contents.findIndex((c) => c.id === contentId);
    if (ci >= 0) d.contents[ci] = newContent;
    if (newRecord) {
      const ri = d.records.findIndex((r) => r.id === newRecord.id);
      if (ri >= 0) d.records[ri] = newRecord;
      else d.records.push(newRecord);
      // 如果这部作品有同步的短评随手记，在收藏里改了短评也回写到随手记，保持两边一致
      const reviewNow = String(newRecord.review || '').trim();
      if (record && String(record.review || '').trim() !== reviewNow) {
        d.journal.forEach((j) => {
          if (j.entry_type !== 'review') return;
          if (!(j.links || []).some((l) => l.type === 'content' && l.id === contentId)) return;
          if (String(j.body || '').trim() !== reviewNow) { j.body = reviewNow; j.updated_at = nowISO(); }
        });
      }
    }
  });
  return { content: newContent, record: newRecord };
}

export function deleteContent(id) {
  const content = getContent(id);
  if (!content) return false;
  const records = db.records.filter((r) => r.content_id === id);
  const items = db.collection_items.filter((ci) => ci.item_type === 'content' && ci.item_id === id);
  const linkedJournalIds = db.journal.filter((j) => (j.links || []).some((l) => l.type === 'content' && l.id === id)).map((j) => j.id);
  commit((d) => {
    d.contents = d.contents.filter((c) => c.id !== id);
    d.records = d.records.filter((r) => r.content_id !== id);
    d.collection_items = d.collection_items.filter((ci) => !(ci.item_type === 'content' && ci.item_id === id));
    d.journal.forEach((j) => {
      if (j.links) j.links = j.links.filter((l) => !(l.type === 'content' && l.id === id));
    });
  });
  lastDeleted = { kind: 'content', content, records, items, linkedJournalIds };
  return true;
}

/* ------------------------------------------------------------------ */
/* 随手记                                                              */
/* ------------------------------------------------------------------ */

export function cleanJournal(data, base = {}) {
  const tags = Array.from(new Set(toList(data.tags).map((t) => t.replace(/^#/, '').trim()).filter(Boolean)));
  let links = data.links;
  if (!Array.isArray(links)) links = base.links || [];
  const ratingRaw = data.rating !== undefined ? data.rating : base.rating;
  const ratingNum = ratingRaw === '' || ratingRaw == null ? null : Number(ratingRaw);
  const rating = ratingNum != null && Number.isFinite(ratingNum) && ratingNum > 0 ? Math.min(5, Math.max(0.5, Math.round(ratingNum * 10) / 10)) : null;
  const t = data.target !== undefined ? data.target : base.target;
  const target = t && typeof t === 'object' && String(t.title || '').trim()
    ? { content_type: ['film', 'book', 'game', 'other'].includes(t.content_type) ? t.content_type : 'other', title: String(t.title).trim() }
    : null;
  return {
    id: base.id || uid('note'),
    entry_type: JOURNAL_TYPE_MAP[data.entry_type] ? data.entry_type : (base.entry_type || 'thought'),
    title: String(data.title || '').trim(),
    body: String(data.body || '').trim(),
    url: String(data.url || '').trim(),
    entry_date: normalizeDate(data.entry_date) || base.entry_date || todayISO(),
    tags,
    links,
    rating,
    target,
    created_at: base.created_at || nowISO(),
    updated_at: nowISO(),
  };
}

export function addJournal(data) {
  const entry = cleanJournal(data);
  if (!entry.body && !entry.title && !entry.url && !entry.rating) throw new Error('写点什么再收进来吧');
  commit((d) => {
    d.journal.unshift(entry);
    entry.tags.forEach((name) => ensureTagIn(d, name));
  });
  return entry;
}

export function updateJournal(id, patch) {
  let updated = null;
  commit((d) => {
    const idx = d.journal.findIndex((j) => j.id === id);
    if (idx < 0) return;
    const base = d.journal[idx];
    updated = cleanJournal({ ...base, ...patch }, base);
    updated.id = base.id;
    updated.created_at = base.created_at;
    d.journal[idx] = updated;
    updated.tags.forEach((name) => ensureTagIn(d, name));
    syncReviewEntriesIn(d);
  });
  return updated;
}

export function deleteJournal(id) {
  const entry = db.journal.find((j) => j.id === id);
  if (!entry) return false;
  const items = db.collection_items.filter((ci) => ci.item_type === 'journal' && ci.item_id === id);
  commit((d) => {
    d.journal = d.journal.filter((j) => j.id !== id);
    d.collection_items = d.collection_items.filter((ci) => !(ci.item_type === 'journal' && ci.item_id === id));
  });
  lastDeleted = { kind: 'journal', entry, items };
  return true;
}

/**
 * 短评随手记 ↔ 收藏 的同步：
 * - 找到「还没关联到收藏」的短评（target 为 film/book/game），按作品名（含原名）在收藏里匹配并补上关联；
 * - 短评以随手记为准同步进收藏记录：写入 review；状态若还是「想看 / 想读 / 想玩」则改为看过 / 读过 / 玩过；补上标记 / 看完日期。
 * 返回发生变化的条目数。启动 / 导入 / 恢复备份 / 新增作品 / 改短评后都会调用。
 */
function syncReviewEntriesIn(d) {
  let changed = 0;
  const now = nowISO();
  // 按时间先后处理：同一部作品有多条短评时，最新的一条为准
  const reviews = d.journal
    .filter((j) => j && j.entry_type === 'review')
    .slice()
    .sort((a, b) => {
      const d1 = String(a.entry_date || '').localeCompare(String(b.entry_date || ''));
      if (d1 !== 0) return d1;
      return String(a.created_at || '').localeCompare(String(b.created_at || ''));
    });
  reviews.forEach((j) => {
    if (!j || j.entry_type !== 'review') return;
    const target = j.target || {};
    const type = target.content_type;
    if (!['film', 'book', 'game'].includes(type)) return;
    const links = Array.isArray(j.links) ? j.links : [];
    let content = null;
    const link = links.find((l) => l.type === 'content');
    if (link) content = d.contents.find((c) => c.id === link.id && c.content_type === type) || null;
    if (!content) {
      const nt = normTitle(target.title || j.title || '');
      if (!nt) return;
      content = d.contents.find((c) => c.content_type === type && (normTitle(c.title) === nt || (c.original_title && normTitle(c.original_title) === nt))) || null;
      if (!content) return;
      j.links = [...links.filter((l) => l.type !== 'content'), { type: 'content', id: content.id }];
      j.updated_at = now;
      changed += 1;
    }
    let rec = d.records.find((r) => r.content_id === content.id);
    if (!rec) {
      rec = cleanRecord({
        content_id: content.id,
        status: doneStatus(type),
        personal_rating: j.rating ?? null,
        marked_at: j.entry_date || '',
        finished_at: j.entry_date || '',
        review: j.body || '',
        source: 'manual',
      }, { content_id: content.id });
      d.records.push(rec);
      changed += 1;
      return;
    }
    let recChanged = false;
    const body = String(j.body || '').trim();
    if (body && String(rec.review || '').trim() !== body) { rec.review = body; recChanged = true; }
    if (j.rating && Number(rec.personal_rating) !== Number(j.rating)) { rec.personal_rating = j.rating; recChanged = true; }
    const want = ['want_to_watch', 'want_to_read', 'want_to_play', '', null, undefined];
    if (want.includes(rec.status)) { rec.status = doneStatus(type); recChanged = true; }
    if (j.entry_date) {
      if (!rec.marked_at) { rec.marked_at = j.entry_date; recChanged = true; }
      if (!rec.finished_at) { rec.finished_at = j.entry_date; recChanged = true; }
    }
    if (recChanged) { rec.updated_at = now; changed += 1; }
  });
  return changed;
}

/**
 * 记一条作品短评（随手记 / 首页快速记录共用）：
 * 纯文本作品名 + 分类 + 短评；若收藏里已有同名作品则立即关联并同步，
 * 否则先留在随手记里「待匹配」，等新数据同步进来时由 syncReviewEntriesIn 自动补上。
 */
export function logReview({ kind, title, body, date } = {}) {
  const type = ['film', 'book', 'game'].includes(kind) ? kind : 'film';
  const t = String(title || '').trim();
  const b = String(body || '').trim();
  const d0 = normalizeDate(date) || todayISO();
  if (!t) throw new Error('先写下作品名');
  if (!b) throw new Error('写两句感受再记下吧');
  let entry = null;
  commit((d) => {
    const nt = normTitle(t);
    const content = d.contents.find((c) => c.content_type === type && (normTitle(c.title) === nt || (c.original_title && normTitle(c.original_title) === nt))) || null;
    entry = cleanJournal({
      entry_type: 'review', body: b, entry_date: d0,
      target: { content_type: type, title: content ? content.title : t },
      links: content ? [{ type: 'content', id: content.id }] : [],
    });
    d.journal.unshift(entry);
    syncReviewEntriesIn(d);
  });
  const link = (entry.links || []).find((l) => l.type === 'content');
  const content = link ? db.contents.find((c) => c.id === link.id) || null : null;
  return { entry, matched: !!content, content };
}

/** 手动触发一次同步（导入 / 恢复备份 / 新增收藏后自动调用；也可以由页面主动调用） */
export function syncReviewEntries() {
  if (!db) return 0;
  const n = syncReviewEntriesIn(db);
  if (n > 0) { db.meta.updatedAt = nowISO(); emit(); }
  return n;
}

/* ------------------------------------------------------------------ */
/* 标签 / 专题                                                         */
/* ------------------------------------------------------------------ */

function ensureTagIn(d, name) {
  const clean = String(name || '').trim();
  if (!clean) return;
  if (!d.tags.some((t) => t.name === clean)) {
    d.tags.push({ id: uid('tag'), name: clean, color: '' });
  }
}

export function ensureTag(name) {
  commit((d) => ensureTagIn(d, name));
}

export function addCollection({ title, description = '', tint = '', itemRefs = [] }) {
  const cleanTitle = String(title || '').trim();
  if (!cleanTitle) throw new Error('专题需要一个名字');
  const collection = {
    id: uid('coll'),
    title: cleanTitle,
    description: String(description || '').trim(),
    tint,
    cover: '',
    source: 'manual',
    created_at: nowISO(),
    updated_at: nowISO(),
  };
  commit((d) => {
    d.collections.unshift(collection);
    itemRefs.forEach((ref, i) => {
      if (!ref || !ref.item_id) return;
      const dup = d.collection_items.some((ci) => ci.collection_id === collection.id && ci.item_type === ref.item_type && ci.item_id === ref.item_id);
      if (!dup) {
        d.collection_items.push({
          id: uid('ci'), collection_id: collection.id,
          item_type: ref.item_type, item_id: ref.item_id, sort_order: i, created_at: nowISO(),
        });
      }
    });
  });
  return collection;
}

export function updateCollection(id, patch) {
  let updated = null;
  commit((d) => {
    const idx = d.collections.findIndex((c) => c.id === id);
    if (idx < 0) return;
    const base = d.collections[idx];
    updated = {
      ...base,
      title: patch.title !== undefined ? String(patch.title).trim() || base.title : base.title,
      description: patch.description !== undefined ? String(patch.description).trim() : base.description,
      tint: patch.tint !== undefined ? patch.tint : base.tint,
      updated_at: nowISO(),
    };
    d.collections[idx] = updated;
  });
  return updated;
}

export function deleteCollection(id) {
  const collection = db.collections.find((c) => c.id === id);
  if (!collection) return false;
  const items = db.collection_items.filter((ci) => ci.collection_id === id);
  commit((d) => {
    d.collections = d.collections.filter((c) => c.id !== id);
    d.collection_items = d.collection_items.filter((ci) => ci.collection_id !== id);
  });
  lastDeleted = { kind: 'collection', collection, items };
  return true;
}

export function getCollection(id) {
  return db.collections.find((c) => c.id === id) || null;
}

export function getCollectionItems(collectionId) {
  return db.collection_items
    .filter((ci) => ci.collection_id === collectionId)
    .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
}

export function addCollectionItem(collectionId, itemType, itemId, note = '') {
  const exists = db.collection_items.some((ci) => ci.collection_id === collectionId && ci.item_type === itemType && ci.item_id === itemId);
  if (exists) return false;
  const count = db.collection_items.filter((ci) => ci.collection_id === collectionId).length;
  commit((d) => {
    d.collection_items.push({
      id: uid('ci'), collection_id: collectionId, item_type: itemType, item_id: itemId, note: note || undefined, sort_order: count, created_at: nowISO(),
    });
    const c = d.collections.find((x) => x.id === collectionId);
    if (c) c.updated_at = nowISO();
  });
  return true;
}

export function removeCollectionItem(collectionId, itemType, itemId) {
  commit((d) => {
    d.collection_items = d.collection_items.filter((ci) => !(ci.collection_id === collectionId && ci.item_type === itemType && ci.item_id === itemId));
  });
}

/* ------------------------------------------------------------------ */
/* 撤销删除                                                            */
/* ------------------------------------------------------------------ */

export function canUndoDelete() {
  return !!lastDeleted;
}

export function undoDelete() {
  if (!lastDeleted) return false;
  const snap = lastDeleted;
  lastDeleted = null;
  commit((d) => {
    if (snap.kind === 'content') {
      if (!d.contents.some((c) => c.id === snap.content.id)) d.contents.push(snap.content);
      snap.records.forEach((r) => { if (!d.records.some((x) => x.id === r.id)) d.records.push(r); });
      snap.items.forEach((ci) => { if (!d.collection_items.some((x) => x.id === ci.id)) d.collection_items.push(ci); });
    } else if (snap.kind === 'journal') {
      if (!d.journal.some((j) => j.id === snap.entry.id)) d.journal.unshift(snap.entry);
      snap.items.forEach((ci) => { if (!d.collection_items.some((x) => x.id === ci.id)) d.collection_items.push(ci); });
    } else if (snap.kind === 'collection') {
      if (!d.collections.some((c) => c.id === snap.collection.id)) d.collections.unshift(snap.collection);
      snap.items.forEach((ci) => { if (!d.collection_items.some((x) => x.id === ci.id)) d.collection_items.push(ci); });
    }
  });
  return true;
}

/* ------------------------------------------------------------------ */
/* 清理样例 / 清空                                                      */
/* ------------------------------------------------------------------ */

export function removeSampleData() {
  const sampleContentIds = db.records.filter((r) => r.source === 'sample').map((r) => r.content_id);
  const sampleCollIds = db.collections.filter((c) => c.source === 'sample').map((c) => c.id);
  const before = db.contents.length;
  commit((d) => {
    d.contents = d.contents.filter((c) => !sampleContentIds.includes(c.id));
    d.records = d.records.filter((r) => r.source !== 'sample' && !sampleContentIds.includes(r.content_id));
    d.collections = d.collections.filter((c) => !sampleCollIds.includes(c.id));
    d.collection_items = d.collection_items.filter((ci) => !sampleCollIds.includes(ci.collection_id) && !sampleContentIds.includes(ci.item_id));
  });
  return before - db.contents.length;
}

export function clearAllData() {
  const fresh = emptyDB();
  fresh.meta.createdAt = db.meta.createdAt;
  db = fresh;
  lastDeleted = null;
  emit();
  return true;
}

/* ------------------------------------------------------------------ */
/* 导出                                                                */
/* ------------------------------------------------------------------ */

export function exportData() {
  return { ...db, exportedAt: nowISO() };
}

function csvCell(v) {
  const s = v == null ? '' : String(v);
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function toCSV(headers, rows) {
  const lines = [headers.map(csvCell).join(',')];
  rows.forEach((r) => lines.push(r.map(csvCell).join(',')));
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

export function exportContentCSV(kind) {
  const type = normKind(kind);
  const headers = type === 'book'
    ? ['书名', '原作名', '作者', '出版年份', '出版信息', '类型', '我的评分', '豆瓣评分', '阅读状态', '标记日期', '读完日期', '短评', '私人笔记', '封面链接', 'ISBN', '豆瓣ID', '豆瓣链接', '来源']
    : type === 'game'
      ? ['游戏名', '原名', '开发商', '发行年份', '发行商 / 平台', '类型', '我的评分', '游玩状态', '标记日期', '玩完日期', '游玩时长（分钟）', '短评', '私人笔记', '封面链接', 'Steam AppID', '来源']
      : ['标题', '原名', '导演', '年份', '国家/地区', '类型', '我的评分', '豆瓣评分', '观看状态', '标记日期', '看完日期', '短评', '私人笔记', '封面链接', '豆瓣ID', '豆瓣链接', '来源'];
  const rows = [];
  db.contents.filter((c) => c.content_type === type).forEach((c) => {
    const r = getRecordForContent(c.id) || {};
    const eids = c.external_ids || {};
    if (type === 'book') {
      rows.push([c.title, c.original_title, c.creator, c.year || '', c.publisher || '', (c.genres || []).join(' / '), r.personal_rating ?? '', r.platform_rating ?? '', r.status || '', r.marked_at || '', r.finished_at || '', r.review || '', r.private_note || '', c.cover_url || '', eids.isbn || '', eids.douban_id || '', eids.douban_url || '', r.source || '']);
    } else if (type === 'game') {
      rows.push([c.title, c.original_title, c.creator, c.year || '', c.publisher || '', (c.genres || []).join(' / '), r.personal_rating ?? '', r.status || '', r.marked_at || '', r.finished_at || '', r.playtime_minutes ?? '', r.review || '', r.private_note || '', c.cover_url || '', eids.steam_appid || '', r.source || '']);
    } else {
      rows.push([c.title, c.original_title, c.creator, c.year || '', c.country_or_region || '', (c.genres || []).join(' / '), r.personal_rating ?? '', r.platform_rating ?? '', r.status || '', r.marked_at || '', r.finished_at || '', r.review || '', r.private_note || '', c.cover_url || '', eids.douban_id || '', eids.douban_url || '', r.source || '']);
    }
  });
  return toCSV(headers, rows);
}

export function exportJournalCSV() {
  const headers = ['类型', '标题', '正文', '链接', '日期', '标签', '关联作品', '创建时间'];
  const rows = db.journal.map((j) => {
    const typeLabel = JOURNAL_TYPE_MAP[j.entry_type] ? JOURNAL_TYPE_MAP[j.entry_type].label : j.entry_type;
    const linked = (j.links || []).filter((l) => l.type === 'content').map((l) => {
      const c = getContent(l.id);
      return c ? c.title : '';
    }).filter(Boolean).join(' / ');
    return [typeLabel, j.title || '', j.body || '', j.url || '', j.entry_date || '', (j.tags || []).join(' / '), linked, j.created_at || ''];
  });
  return toCSV(headers, rows);
}

/* ------------------------------------------------------------------ */
/* 备份恢复                                                            */
/* ------------------------------------------------------------------ */

export function normalizeBackup(obj) {
  if (!obj || typeof obj !== 'object') throw new Error('不是有效的备份文件');
  const raw = obj.data && typeof obj.data === 'object' ? obj.data : obj;
  if (!Array.isArray(raw.contents) || !Array.isArray(raw.records)) {
    throw new Error('备份文件缺少收藏数据（contents / records）');
  }
  const base = emptyDB();
  const merged = { ...base, ...raw };
  merged.meta = { ...base.meta, ...(raw.meta || {}) };
  merged.settings = { ai: null, ...(raw.settings || {}) };
  ['journal', 'tags', 'collections', 'collection_items', 'relationships'].forEach((k) => {
    if (!Array.isArray(merged[k])) merged[k] = [];
  });
  // 简单校验每条作品与记录
  merged.contents = merged.contents.filter((c) => c && c.id && c.title);
  merged.records = merged.records.filter((r) => r && r.id && r.content_id);
  return merged;
}

export function restoreBackup(obj) {
  const normalized = normalizeBackup(obj);
  db = normalized;
  lastDeleted = null;
  syncReviewEntriesIn(db);
  emit();
  return {
    contents: db.contents.length,
    journal: db.journal.length,
    collections: db.collections.length,
  };
}

/** 是否是「全新设备」的初始样例数据（9 部样例电影 + 3 个样例专题 + 没有手记） */
export function isFreshSeed(dbArg) {
  const d = dbArg || db;
  if (!d) return false;
  return d.contents.length > 0
    && d.contents.every((c) => String(c.id).startsWith('film-sample-'))
    && d.collections.every((c) => c.source === 'sample')
    && d.journal.length === 0;
}

/**
 * 采用云端数据（整份替换本机数据），并把云端版本时间记为本机基准（cloudBaseAt）。
 * 之后本机再有修改（meta.updatedAt 变新）就会被视为「有未上传的改动」。
 */
export function adoptCloud(obj) {
  const normalized = normalizeBackup(obj);
  const cloudAt = (obj && obj.meta && obj.meta.updatedAt) || '';
  normalized.meta.cloudBaseAt = cloudAt;
  normalized.meta.cloudPulledAt = nowISO();
  db = normalized;
  lastDeleted = null;
  syncReviewEntriesIn(db);
  emit();
  return { contents: db.contents.length, updatedAt: cloudAt };
}

/** 上传到云端成功后，记录云端基准时间（不触发重绘） */
export function setCloudBase(at) {
  if (!db) return;
  db.meta.cloudBaseAt = String(at || '');
  db.meta.cloudPushedAt = nowISO();
  persist();
}

/* ------------------------------------------------------------------ */
/* 批量导入（豆瓣 CSV / JSON）                                          */
/* ------------------------------------------------------------------ */

/**
 * rows: 已规范化的对象数组：
 * { douban_id, douban_url, title, original_title, year, creator, country_or_region, publisher,
 *   genres, cover_url, platform_rating, personal_rating, status, marked_at, finished_at,
 *   review, private_note, description, raw }
 */
export function bulkImport(kind, rows, fileName = '') {
  const type = normKind(kind);
  const report = { total: rows.length, added: 0, updated: 0, skipped: 0, failed: 0, failures: [] };
  const now = nowISO();

  rows.forEach((row, index) => {
    const rowNo = index + 1;
    try {
      const title = String(row.title || '').trim();
      if (!title) {
        report.failed += 1;
        report.failures.push(`第 ${rowNo} 行：缺少标题，已跳过`);
        return;
      }
      const externalIds = {};
      if (row.douban_id) externalIds.douban_id = String(row.douban_id);
      if (row.douban_url) externalIds.douban_url = String(row.douban_url);
      if (row.isbn) externalIds.isbn = String(row.isbn);

      const existing = findDuplicate(type, { title, year: row.year, creator: row.creator, douban_id: row.douban_id });
      const incoming = {
        title,
        original_title: row.original_title || '',
        year: row.year || null,
        creator: row.creator || '',
        country_or_region: row.country_or_region || '',
        publisher: row.publisher || '',
        genres: row.genres || [],
        cover_url: row.cover_url || '',
        description: row.description || '',
        external_ids: externalIds,
      };

      if (existing) {
        // 只更新有变化的字段；来源字段为空时不覆盖已有内容
        let changed = false;
        const merged = { ...existing };
        const fields = ['original_title', 'creator', 'country_or_region', 'publisher', 'cover_url', 'description'];
        fields.forEach((f) => {
          const inc = String(incoming[f] || '').trim();
          if (inc && String(existing[f] || '').trim() !== inc) { merged[f] = inc; changed = true; }
        });
        if (incoming.year && Number(existing.year) !== Number(incoming.year)) { merged.year = incoming.year; changed = true; }
        if (incoming.genres.length && JSON.stringify(incoming.genres) !== JSON.stringify(existing.genres || [])) { merged.genres = incoming.genres; changed = true; }
        if (Object.keys(externalIds).length) {
          const nextIds = { ...(existing.external_ids || {}), ...externalIds };
          if (JSON.stringify(nextIds) !== JSON.stringify(existing.external_ids || {})) { merged.external_ids = nextIds; changed = true; }
        }
        merged.updated_at = now;
        const existingRecord = db.records.find((r) => r.content_id === existing.id) || null;
        let record = existingRecord;
        let recordChanged = false;
        if (!record) {
          record = cleanRecord({
            content_id: existing.id,
            status: row.status || defaultStatus(type),
            personal_rating: row.personal_rating ?? null,
            platform_rating: row.platform_rating ?? null,
            marked_at: row.marked_at || '',
            finished_at: row.finished_at || '',
            review: row.review || '',
            private_note: row.private_note || '',
            source: 'douban_import',
            import_raw: row.raw && Object.keys(row.raw).length ? row.raw : null,
          });
          recordChanged = true;
          changed = true;
        } else {
          const nextRecord = { ...record };
          if (row.douban_id || row.review || row.personal_rating != null || row.platform_rating != null || row.marked_at || row.finished_at || row.status) {
            if (row.status && row.status !== record.status) { nextRecord.status = row.status; recordChanged = true; }
            if (row.personal_rating != null && Number(row.personal_rating) !== Number(record.personal_rating)) { nextRecord.personal_rating = Number(row.personal_rating); recordChanged = true; }
            if (row.platform_rating != null && Number(row.platform_rating) !== Number(record.platform_rating)) { nextRecord.platform_rating = Number(row.platform_rating); recordChanged = true; }
            if (row.marked_at && normalizeDate(row.marked_at) !== record.marked_at) { nextRecord.marked_at = normalizeDate(row.marked_at); recordChanged = true; }
            if (row.finished_at && normalizeDate(row.finished_at) !== record.finished_at) { nextRecord.finished_at = normalizeDate(row.finished_at); recordChanged = true; }
            // 手动写下的短评（例如随手记同步过来的）不被导入数据覆盖；只补空
            if (row.review && !(record.review && record.source === 'manual') && String(row.review).trim() !== (record.review || '')) { nextRecord.review = String(row.review).trim(); recordChanged = true; }
            if (row.private_note && String(row.private_note).trim() !== (record.private_note || '')) { nextRecord.private_note = String(row.private_note).trim(); recordChanged = true; }
          }
          if (recordChanged) {
            nextRecord.updated_at = now;
            if (record.source === 'manual' || record.source === 'sample') nextRecord.source = 'douban_import';
            nextRecord.import_raw = row.raw && Object.keys(row.raw).length ? row.raw : nextRecord.import_raw;
            record = nextRecord;
          }
        }

        if (changed || recordChanged) {
          const ci = db.contents.findIndex((c) => c.id === existing.id);
          if (ci >= 0) db.contents[ci] = merged;
          if (existingRecord) {
            const ri = db.records.findIndex((r) => r.id === existingRecord.id);
            if (ri >= 0) db.records[ri] = record;
          } else {
            db.records.push(record);
          }
          report.updated += 1;
        } else {
          report.skipped += 1;
        }
        return;
      }

      // 新增
      const content = cleanContent(type, incoming);
      content.created_at = now;
      content.updated_at = now;
      const record = cleanRecord({
        content_id: content.id,
        status: row.status || defaultStatus(type),
        personal_rating: row.personal_rating ?? null,
        platform_rating: row.platform_rating ?? null,
        marked_at: row.marked_at || '',
        finished_at: row.finished_at || '',
        review: row.review || '',
        private_note: row.private_note || '',
        source: 'douban_import',
        import_raw: row.raw && Object.keys(row.raw).length ? row.raw : null,
      });
      content.record_source_file = undefined;
      db.contents.push(content);
      db.records.push(record);
      report.added += 1;
    } catch (err) {
      report.failed += 1;
      report.failures.push(`第 ${rowNo} 行：${err && err.message ? err.message : '未知错误'}`);
    }
  });

  const synced = syncReviewEntriesIn(db);
  db.meta.updatedAt = now;
  db.meta.lastImport = { fileName, kind: type, at: now, total: report.total, added: report.added, updated: report.updated, skipped: report.skipped, failed: report.failed, synced };
  emit();
  return report;
}

/* ------------------------------------------------------------------ */
/* 设置                                                                */
/* ------------------------------------------------------------------ */

export function saveAISettings(ai) {
  commit((d) => { d.settings.ai = ai; });
}

export function storageInfo() {
  let bytes = 0;
  try { bytes = new Blob([JSON.stringify(db)]).size; } catch { bytes = JSON.stringify(db).length * 2; }
  return {
    bytes,
    memoryOnly,
    error: storageError,
    contents: db.contents.length,
    films: db.contents.filter((c) => c.content_type === 'film').length,
    books: db.contents.filter((c) => c.content_type === 'book').length,
    games: db.contents.filter((c) => c.content_type === 'game').length,
    journal: db.journal.length,
    collections: db.collections.length,
  };
}
