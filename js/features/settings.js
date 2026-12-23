// Little Universe · 数据与设置：备份导出、恢复、导入入口、清空、添加主屏幕说明

import {
  getDB, exportData, exportContentCSV, exportJournalCSV, restoreBackup, normalizeBackup,
  removeSampleData, clearAllData, storageInfo, getRecordForContent,
} from '../store.js';
import { openModal, confirmDialog, toast, esc, icon } from '../ui.js';
import {
  getSyncConfig, saveSyncConfig, fetchCloud, cloudPull, cloudPush, cloudDirty, scheduleAutoPush,
} from './cloud.js';

function fmtCloudTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function downloadFile(name, content, mime = 'application/json') {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

export function openSettings() {
  const db = getDB();
  const info = storageInfo();
  const kb = Math.max(1, Math.round(info.bytes / 1024));
  const sampleCount = db.records.filter((r) => r.source === 'sample').length;
  const percent = Math.min(100, Math.max(1, Math.round((info.bytes / (5 * 1024 * 1024)) * 100)));

  const cfg = getSyncConfig();
  const body = `
    <div class="set-section">
      <h4>${icon('lock', 17)} 数据保存在哪里</h4>
      <p>这一版是纯静态网页，没有自己的服务器。你的收藏、评分、手记、专题保存在<b>当前浏览器的 localStorage</b> 里；同时会从本站的云端快照（<code>data/live.json</code>）<b>自动读取最新数据</b>——换设备、清缓存后重新打开链接即可恢复（详见下方「云端同步」）。</p>
      <div>
        <div class="storage-meter" title="约占浏览器 5MB 本地存储的 ${percent}%"><i style="width:${percent}%"></i></div>
        <p style="margin-top:5px;font-size:11.5px;color:var(--faint)">已用约 ${kb} KB（${esc(info.films)} 部电影 · ${esc(info.books)} 本书 · ${esc(info.games || 0)} 款游戏 · ${esc(info.journal)} 条手记 · ${esc(info.collections)} 个专题）${info.memoryOnly ? ' · ⚠️ 当前环境无法写入本地存储，刷新会丢失' : ''}</p>
      </div>
    </div>

    <div class="set-section" id="set-cloud">
      <h4>${icon('cloud', 17)} 云端同步（跨设备）</h4>
      <p>最新数据快照放在本站仓库的 <code>data/live.json</code>：<b>任何设备打开这个链接都会自动读取云端最新数据</b>，不需要登录。想把本机的新改动（随手记、评分等）上传到云端，才需要在这里填一次 GitHub 令牌。</p>
      <p class="set-cloud-status" id="set-cloud-status">正在检查云端…</p>
      <div class="btn-row">
        <button type="button" class="btn btn-primary btn-sm" data-act="cloud-push">${icon('upload', 14)} 上传本机到云端</button>
        <button type="button" class="btn btn-line btn-sm" data-act="cloud-pull">${icon('download', 14)} 从云端拉取最新（覆盖本机）</button>
      </div>
      <details class="ai-config" id="set-cloud-cfg" style="margin-top:10px">
        <summary>同步设置（GitHub 令牌 / 自动上传）<span class="chev">${icon('chevron', 16)}</span></summary>
        <div class="ai-config-body">
          <div class="field">
            <label for="set-cloud-token">GitHub 令牌 <span>只保存在这台设备的浏览器里，不会写进备份</span></label>
            <input class="input" id="set-cloud-token" type="password" placeholder="${cfg.token ? `已保存（尾号 ${esc(cfg.token.slice(-4))}）· 输入新令牌可替换` : '粘贴 GitHub 令牌'}" autocomplete="off">
            <span class="hint">建议在 GitHub → Settings → Developer settings → Fine-grained tokens 生成：Repository access 只选本仓库，Permissions → Contents 设为 Read and write。</span>
          </div>
          <label class="checkline" style="margin:6px 0"><input type="checkbox" id="set-cloud-auto" ${cfg.auto ? 'checked' : ''}> <span>自动上传：本机有改动后约 8 秒自动推到云端</span></label>
          <div class="detail-row2">
            <div class="field"><label for="set-cloud-repo">仓库（owner/name）</label><input class="input input-sm" id="set-cloud-repo" value="${esc(cfg.repo)}" autocomplete="off"></div>
            <div class="field"><label for="set-cloud-path">文件路径</label><input class="input input-sm" id="set-cloud-path" value="${esc(cfg.path)}" autocomplete="off"></div>
          </div>
          <div class="btn-row" style="margin-top:8px">
            <button type="button" class="btn btn-primary btn-sm" data-act="cloud-save">保存同步设置</button>
            ${cfg.token ? '<button type="button" class="btn btn-ghost btn-sm" data-act="cloud-clear-token">清除令牌</button>' : ''}
          </div>
        </div>
      </details>
      <p class="hint" style="font-size:11.5px;color:var(--faint);line-height:1.7">隐私提示：云端文件放在公开仓库里，任何拿到链接或仓库地址的人都能读到你的收藏与短评。如果介意，请告诉我改成私密方案（只用自己的备份文件搬运）。</p>
    </div>

    <div class="set-section">
      <h4>${icon('download', 17)} 导出备份</h4>
      <p>JSON 包含完整数据（可再次导入恢复）；CSV 方便用 Excel 查看或迁移到别处。导出文件只保存在你的电脑上。</p>
      <div class="btn-row">
        <button type="button" class="btn btn-primary btn-sm" data-act="export-json">${icon('download', 14)} 导出全部数据（JSON）</button>
        <button type="button" class="btn btn-line btn-sm" data-act="export-films">电影 CSV</button>
        <button type="button" class="btn btn-line btn-sm" data-act="export-books">书籍 CSV</button>
        <button type="button" class="btn btn-line btn-sm" data-act="export-journal">随手记 CSV</button>
      </div>
    </div>

    <div class="set-section">
      <h4>${icon('upload', 17)} 从 JSON 备份恢复</h4>
      <p>恢复会<b>覆盖当前全部数据</b>。恢复前建议先导出一次当前数据。</p>
      <p style="font-size:12px;color:var(--muted);line-height:1.7">换了手机或浏览器？数据只保存在各自设备的浏览器里，不会跟着链接同步——把之前在旧设备导出的 JSON 备份发到这台设备（例如用飞书 / 微信传文件），在这里选择它恢复即可。</p>
      <div class="btn-row">
        <label class="btn btn-line btn-sm" style="cursor:pointer">${icon('upload', 14)} 选择备份文件（.json）
          <input type="file" id="set-restore-file" accept=".json,application/json" style="display:none">
        </label>
      </div>
    </div>

    <div class="set-section">
      <h4>${icon('sparkle', 17)} 导入豆瓣记录</h4>
      <p>读取你自行导出的豆瓣电影 / 读书 CSV 或 JSON 文件，先预览、字段映射、去重，再写入收藏。不需要你的豆瓣账号密码，也不是实时同步。</p>
      <div class="btn-row">
        <button type="button" class="btn btn-line btn-sm" data-act="import-film">${icon('film', 14)} 导入电影记录</button>
        <button type="button" class="btn btn-line btn-sm" data-act="import-book">${icon('book', 14)} 导入读书记录</button>
      </div>
    </div>

    <div class="set-section">
      <h4>${icon('bookmark', 17)} 添加到 iPhone 主屏幕</h4>
      <p>用 Safari 打开本页 → 点底部「分享」按钮 → 选择「添加到主屏幕」。添加后从主屏幕图标打开，会以接近独立 App 的全屏方式运行，并支持离线打开基础界面（数据仍在浏览器本地）。Android Chrome 可在右上角菜单里选择「安装应用 / 添加到主屏幕」。</p>
    </div>

    <div class="set-section">
      <h4>${icon('info', 17)} 这一版完成了什么</h4>
      <ul class="kv-list">
        <li><b>已实现：</b>首页 / 收藏（电影 / 书 / 游戏）/ 随手记（作品短评）/ 探索（策展专题）/ AI 助手 / 数据画像 / 年度回顾（可视化报告）/ 今天看什么（随机推荐）、JSON / CSV 导出、JSON 恢复、豆瓣 CSV / JSON 导入、云端同步（跨设备）、PWA 离线外壳。</li>
        <li><b>本地逻辑（不是大模型）：</b>AI 助手默认做的是关键词 / 主题词匹配与简单统计；「探索」的主题匹配和「意外的连接」也是本地规则。</li>
        <li><b>可选真实 AI：</b>在「AI 助手」页底部可以自行填入 OpenAI 兼容接口，开启后基于本地检索结果回答，需你主动勾选同意。</li>
        <li><b>还没做：</b>账号体系（云端同步用 GitHub 令牌，没有自己的登录）、定时自动备份、豆瓣实时同步（豆瓣无官方个人 API）、图片 / 语音快速收集。</li>
      </ul>
    </div>

    ${sampleCount ? `<div class="set-section">
      <h4>${icon('bookmarkCheck', 17)} 初始样例数据</h4>
      <p>现在有 ${sampleCount} 条「初始样例」记录（你特别提到的影片）和对应的样例专题。它们不是从豆瓣导入的完整数据，导入你自己的记录后可以随时移除。</p>
      <div class="btn-row"><button type="button" class="btn btn-line btn-sm" data-act="remove-samples">移除初始样例</button></div>
    </div>` : ''}

    <div class="set-section danger">
      <h4>${icon('trash', 17)} 清空全部数据</h4>
      <p>会删除所有收藏、手记、专题和设置（包括已填的 AI 接口配置）。清空后几秒内可以点底部提示条撤销；超过时间就只能靠你导出的备份恢复了。</p>
      <div class="btn-row"><button type="button" class="btn btn-danger btn-sm" data-act="clear-all">清空全部数据…</button></div>
    </div>
    <p class="hint" style="font-size:11px;color:var(--faint);text-align:center">Little Universe · 个人文化档案馆 · v1.7.1</p>
  `;

  let ref;
  ref = openModal({
    title: '数据与设置',
    sub: '备份、导入、主屏幕与说明',
    body,
    foot: `<button type="button" class="btn btn-primary" data-act="done">完成</button>`,
    size: 'modal-wide',
    onMount: ({ modal, close }) => {
      modal.querySelector('[data-act="done"]').addEventListener('click', () => close());

      /* ---------- 云端同步：状态 / 上传 / 拉取 / 设置 ---------- */
      const cloudStatusEl = modal.querySelector('#set-cloud-status');
      const paintCloudStatus = async () => {
        if (!cloudStatusEl) return;
        cloudStatusEl.textContent = '正在检查云端…';
        const c = getSyncConfig();
        const dirty = cloudDirty();
        try {
          const res = await fetchCloud({ token: c.token || '', timeout: 9000 });
          if (!res || !res.data) {
            cloudStatusEl.innerHTML = '云端还没有数据文件 · 本机有 <b>' + getDB().contents.length + '</b> 部作品（填好令牌后点「上传本机到云端」发布）';
            return;
          }
          const cloud = res.data;
          const cloudAt = (cloud.meta && cloud.meta.updatedAt) || '';
          const parts = [
            `云端最新：<b>${esc(fmtCloudTime(cloudAt))}</b> · ${esc(cloud.contents.length)} 部作品`,
            dirty ? '本机有<b>未上传</b>的改动' : '本机已是最新',
            c.token ? `令牌已保存（尾号 ${esc(c.token.slice(-4))}）` : '未填令牌（只能读取云端）',
          ];
          cloudStatusEl.innerHTML = parts.join(' · ');
        } catch (err) {
          cloudStatusEl.textContent = `读取云端失败：${err && err.message ? err.message : '网络错误'}`;
        }
      };
      paintCloudStatus();

      modal.addEventListener('click', async (e) => {
        const btn = e.target.closest('[data-act]');
        if (!btn) return;
        const act = btn.dataset.act;

        if (act === 'cloud-save') {
          const tokenInput = modal.querySelector('#set-cloud-token');
          const patch = {
            auto: !!modal.querySelector('#set-cloud-auto').checked,
            repo: modal.querySelector('#set-cloud-repo').value.trim() || 'summer4two1012/little-universe',
            path: modal.querySelector('#set-cloud-path').value.trim() || 'data/live.json',
          };
          if (tokenInput && tokenInput.value.trim()) patch.token = tokenInput.value.trim();
          saveSyncConfig(patch);
          if (tokenInput) tokenInput.value = '';
          toast('同步设置已保存', { icon: 'check' });
          paintCloudStatus();
          if (getSyncConfig().token && getSyncConfig().auto && cloudDirty()) scheduleAutoPush();
          return;
        }
        if (act === 'cloud-clear-token') {
          saveSyncConfig({ token: '' });
          toast('已清除这台设备上的 GitHub 令牌');
          close();
          setTimeout(() => openSettings(), 80);
          return;
        }
        if (act === 'cloud-push') {
          const c = getSyncConfig();
          if (!c.token) {
            const d = modal.querySelector('#set-cloud-cfg');
            if (d) d.open = true;
            toast('先填写并保存 GitHub 令牌，才能上传到云端', { icon: 'info' });
            const ti = modal.querySelector('#set-cloud-token');
            if (ti) ti.focus();
            return;
          }
          const old = btn.innerHTML;
          btn.disabled = true; btn.innerHTML = '正在上传…';
          const r = await cloudPush();
          btn.disabled = false; btn.innerHTML = old;
          if (r.ok) toast('已上传到云端，其他设备打开即是最新', { icon: 'check' });
          else toast(`上传失败：${r.reason || '请检查令牌与网络'}`, { icon: 'info', duration: 5500 });
          paintCloudStatus();
          return;
        }
        if (act === 'cloud-pull') {
          const ok = await confirmDialog({
            title: '用云端数据覆盖本机？',
            message: '会从云端拉取最新数据并<b>覆盖本机当前全部内容</b>（本机还没上传的改动会丢失）。',
            confirmText: '拉取并覆盖',
            danger: true,
          });
          if (!ok) return;
          try {
            const r = await cloudPull({ force: true });
            if (r && r.ok && r.action === 'adopted') {
              close();
              toast(`已拉取云端最新数据：${r.contents} 部作品`, { icon: 'check' });
            } else {
              toast(r && r.reason ? r.reason : '云端还没有数据', { icon: 'info' });
              paintCloudStatus();
            }
          } catch (err) {
            toast(`拉取失败：${err && err.message ? err.message : '网络错误'}`, { icon: 'info' });
          }
          return;
        }

        if (act === 'export-json') {
          downloadFile(`little-universe-backup-${stamp()}.json`, JSON.stringify(exportData(), null, 2), 'application/json');
          toast('已导出完整 JSON 备份');
          return;
        }
        if (act === 'export-films') { downloadFile(`little-universe-电影-${stamp()}.csv`, exportContentCSV('film'), 'text/csv'); toast('已导出电影 CSV'); return; }
        if (act === 'export-books') { downloadFile(`little-universe-书籍-${stamp()}.csv`, exportContentCSV('book'), 'text/csv'); toast('已导出书籍 CSV'); return; }
        if (act === 'export-journal') { downloadFile(`little-universe-随手记-${stamp()}.csv`, exportJournalCSV(), 'text/csv'); toast('已导出手记 CSV'); return; }

        if (act === 'import-film') { close(); import('./importer.js').then((m) => m.openImporter({ kind: 'film' })); return; }
        if (act === 'import-book') { close(); import('./importer.js').then((m) => m.openImporter({ kind: 'book' })); return; }

        if (act === 'remove-samples') {
          const ok = await confirmDialog({
            title: '移除初始样例？',
            message: '会移除 9 条「初始样例」影片记录（仅限来源为样例的条目）以及样例专题，你自己添加或导入的内容不受影响。',
            confirmText: '移除样例',
            danger: true,
          });
          if (!ok) return;
          const n = removeSampleData();
          close();
          toast(`已移除 ${n} 条样例记录`);
          return;
        }

        if (act === 'clear-all') {
          const ok = await confirmDialog({
            title: '清空全部数据？',
            message: `当前有 ${info.contents} 部作品、${info.journal} 条手记、${info.collections} 个专题，清空后这些内容都会从本机删除。<br><br>强烈建议先点「导出全部数据（JSON）」留一份备份。<br>清空后几秒内可以点底部提示条「撤销」。`,
            confirmText: '确认清空',
            danger: true,
          });
          if (!ok) return;
          const snapshot = JSON.parse(JSON.stringify(exportData()));
          const aiConfig = JSON.parse(JSON.stringify(db.settings.ai || null));
          clearAllData();
          close();
          toast('已清空全部数据', {
            icon: 'trash', actionLabel: '撤销', duration: 9000,
            onAction: () => {
              restoreBackup(snapshot);
              if (aiConfig) { import('../store.js').then((s) => s.saveAISettings(aiConfig)); }
              toast('已恢复清空前的数据');
            },
          });
        }
      });

      const restoreInput = modal.querySelector('#set-restore-file');
      if (restoreInput) {
        restoreInput.addEventListener('change', async () => {
          const file = restoreInput.files && restoreInput.files[0];
          if (!file) return;
          try {
            const text = await file.text();
            let obj;
            try { obj = JSON.parse(text); } catch { throw new Error('不是有效的 JSON 文件'); }
            const normalized = normalizeBackup(obj);
            const cnt = {
              contents: normalized.contents.length,
              journal: normalized.journal.length,
              collections: normalized.collections.length,
            };
            const ok = await confirmDialog({
              title: '用备份覆盖当前数据？',
              message: `备份文件里有 <b>${cnt.contents}</b> 部作品、<b>${cnt.journal}</b> 条手记、<b>${cnt.collections}</b> 个专题。<br>确认后会用这份备份<b>覆盖</b>当前全部数据（当前 ${info.contents} 部作品、${info.journal} 条手记、${info.collections} 个专题）。`,
              confirmText: '覆盖并恢复',
              danger: true,
            });
            if (!ok) return;
            const res = restoreBackup(obj);
            close();
            toast(`已从备份恢复：${res.contents} 部作品、${res.journal} 条手记、${res.collections} 个专题`);
          } catch (err) {
            toast(`恢复失败：${err && err.message ? err.message : '文件格式不正确'}`, { icon: 'info' });
          } finally {
            restoreInput.value = '';
          }
        });
      }
    },
  });
  return ref;
}
