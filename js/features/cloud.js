// Little Universe · 云端同步
// 数据快照放在站点仓库的 data/live.json：
// - 任何设备打开链接都会自动读取云端最新数据（无需登录 / 令牌）；
// - 想把本机的新改动上传到云端，需要在「设置 → 云端同步」里填一次 GitHub 令牌（只保存在本机浏览器里）。
// - 读取：有令牌时走 GitHub API（绕过 CDN 缓存，拿到最新提交）；无令牌时走站点同源的 data/live.json。

import { getDB, adoptCloud, setCloudBase, isFreshSeed } from '../store.js';
import { nowISO } from '../ui.js';

const SYNC_KEY = 'little-universe.sync.v1';
const DEFAULTS = {
  token: '',
  repo: 'summer4two1012/little-universe',
  branch: 'main',
  path: 'data/live.json',
  auto: true,
  disabled: false,
  lastPushAt: '',
  lastPullAt: '',
  lastError: '',
};

export function getSyncConfig() {
  try {
    return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(SYNC_KEY) || '{}')) };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSyncConfig(patch) {
  const next = { ...getSyncConfig(), ...patch };
  try { localStorage.setItem(SYNC_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  return next;
}

export function cloudDirty(dbArg) {
  const d = dbArg || getDB();
  if (!d || !d.meta) return false;
  const baseAt = String(d.meta.cloudBaseAt || '');
  if (!baseAt) return false; // 从没和云端对齐过（例如刚从备份恢复）：不算「未上传改动」，以云端/首次拉取为准
  return String(d.meta.updatedAt || '') > baseAt;
}

function base64EncodeUtf8(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

/**
 * 读取云端数据。返回 { data, source } 或 null（云端还没有文件）。
 * token 可选：传了就带上（走 GitHub API，拿到的是最新提交而非 Pages CDN 缓存）。
 */
export async function fetchCloud({ token = '', timeout = 15000 } = {}) {
  const c = getSyncConfig();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    if (token) {
      const url = `https://api.github.com/repos/${c.repo}/contents/${c.path}?ref=${encodeURIComponent(c.branch)}&t=${Date.now()}`;
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github.raw+json' },
        cache: 'no-store',
        signal: ctrl.signal,
      });
      if (res.status === 404) return null;
      if (res.status === 401 || res.status === 403) throw new Error('GitHub 令牌无效，或没有读取该仓库的权限');
      if (!res.ok) throw new Error(`GitHub API ${res.status}`);
      const data = await res.json();
      return { data, source: 'api' };
    }
    const res = await fetch(`./data/live.json?t=${Date.now()}`, { cache: 'no-store', signal: ctrl.signal });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return { data, source: 'site' };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 拉取云端：
 * - 本机还是初始样例（全新设备）→ 直接采用云端数据；
 * - 本机没有未上传改动，且云端比本机新 → 采用云端数据；
 * - 本机有未上传改动，且云端也更新了 → 不自动覆盖，返回 skipped-dirty（由用户在设置里决定上传还是拉取）；
 * - force=true → 无论新旧都用云端覆盖本机。
 */
export async function cloudPull({ force = false, timeout = 15000 } = {}) {
  const local = getDB();
  const c = getSyncConfig();
  const res = await fetchCloud({ token: force && c.token ? c.token : '', timeout });
  if (!res || !res.data || !Array.isArray(res.data.contents) || !Array.isArray(res.data.records)) {
    return { ok: false, reason: '云端还没有数据文件' };
  }
  const cloud = res.data;
  const cloudAt = String((cloud.meta && cloud.meta.updatedAt) || '');
  const localAt = String((local.meta && local.meta.updatedAt) || '');
  const baseAt = String((local.meta && local.meta.cloudBaseAt) || '');
  const seed = isFreshSeed(local);
  const dirty = cloudDirty(local);

  if (force) {
    const r = adoptCloud(cloud);
    saveSyncConfig({ lastPullAt: nowISO(), lastError: '' });
    return { ok: true, action: 'adopted', cloudAt, contents: r.contents };
  }
  if (seed) {
    const r = adoptCloud(cloud);
    saveSyncConfig({ lastPullAt: nowISO(), lastError: '' });
    return { ok: true, action: 'adopted', cloudAt, contents: r.contents, reason: 'seed' };
  }
  if (cloudAt <= localAt || cloudAt <= baseAt) {
    return { ok: true, action: 'none', cloudAt };
  }
  if (dirty) {
    return { ok: true, action: 'skipped-dirty', cloudAt };
  }
  const r = adoptCloud(cloud);
  saveSyncConfig({ lastPullAt: nowISO(), lastError: '' });
  return { ok: true, action: 'adopted', cloudAt, contents: r.contents };
}

/** 把本机数据上传到云端（覆盖 data/live.json） */
export async function cloudPush({ message = '' } = {}) {
  const c = getSyncConfig();
  if (!c.token) return { ok: false, reason: '还没有填写 GitHub 令牌' };
  const db = getDB();
  const text = JSON.stringify(db);
  let content;
  try { content = base64EncodeUtf8(text); } catch (e) { return { ok: false, reason: '数据编码失败' }; }
  const api = `https://api.github.com/repos/${c.repo}/contents/${c.path}`;
  const authHeaders = { Authorization: `Bearer ${c.token}`, Accept: 'application/vnd.github+json' };
  const getSha = async () => {
    const r = await fetch(`${api}?ref=${encodeURIComponent(c.branch)}&t=${Date.now()}`, { headers: authHeaders, cache: 'no-store' });
    if (r.status === 404) return null;
    if (r.status === 401 || r.status === 403) throw new Error('GitHub 令牌无效，或没有写入该仓库的权限');
    if (!r.ok) throw new Error(`读取云端版本失败（${r.status}）`);
    const j = await r.json();
    return j.sha || null;
  };
  let sha;
  try { sha = await getSha(); } catch (e) { saveSyncConfig({ lastError: e.message }); return { ok: false, reason: e.message }; }
  for (let attempt = 0; attempt < 2; attempt += 1) {
    let res;
    try {
      res = await fetch(api, {
        method: 'PUT',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: message || `sync: 更新数据 ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`, content, sha: sha || undefined, branch: c.branch }),
      });
    } catch (e) {
      const msg = '网络错误，上传失败';
      saveSyncConfig({ lastError: msg });
      return { ok: false, reason: msg };
    }
    if (res.ok) {
      const j = await res.json().catch(() => ({}));
      const pushedAt = String((db.meta && db.meta.updatedAt) || nowISO());
      setCloudBase(pushedAt);
      saveSyncConfig({ lastPushAt: nowISO(), lastError: '' });
      return { ok: true, sha: (j.content && j.content.sha) || '' };
    }
    if ((res.status === 409 || res.status === 422) && attempt === 0) {
      try { sha = await getSha(); } catch { /* ignore */ }
      continue;
    }
    const msg = res.status === 401 || res.status === 403
      ? 'GitHub 令牌无效，或没有写入权限（需要 Contents 读写）'
      : `上传失败（${res.status}）`;
    saveSyncConfig({ lastError: msg });
    return { ok: false, reason: msg };
  }
  return { ok: false, reason: '上传冲突，请重试' };
}

/* ------------------------------------------------------------------ */
/* 自动上传：本机有改动时，约 8 秒后推到云端（需要令牌 + 开启自动同步）        */
/* ------------------------------------------------------------------ */

let pushTimer = null;
let pushing = false;

export function scheduleAutoPush() {
  const c = getSyncConfig();
  if (c.disabled || !c.token || !c.auto) return;
  clearTimeout(pushTimer);
  pushTimer = setTimeout(async () => {
    if (pushing) return;
    if (!cloudDirty()) return;
    pushing = true;
    const r = await cloudPush();
    pushing = false;
    if (r.ok) {
      window.dispatchEvent(new CustomEvent('lu:cloud-synced', { detail: { action: 'pushed' } }));
    } else {
      console.warn('[LU cloud] auto push failed:', r.reason);
      window.dispatchEvent(new CustomEvent('lu:cloud-synced', { detail: { action: 'push-failed', reason: r.reason } }));
    }
  }, 8000);
}

export function cancelAutoPush() {
  clearTimeout(pushTimer);
  pushTimer = null;
}
