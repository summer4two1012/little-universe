// Little Universe · AI 助手
// 默认：本地关键词 / 主题词检索（明确标注，非大模型）。
// 可选：用户自行填入 OpenAI 兼容接口，基于本地检索到的片段回答，需明确同意。

import { getDB, saveAISettings } from '../store.js';
import { esc, icon, toast, nowISO } from '../ui.js';
import { searchLocal, buildContextForLLM } from '../features/local-search.js';
import { openContentDetail } from '../features/content.js';
import { navigate } from '../app.js';

const messages = []; // { role: 'user'|'ai'|'error', text, cites?, terms?, mode?, meta? }
let busy = false;

const SUGGESTIONS = [
  '我看过哪些关于记忆的电影？',
  '帮我找找和城市有关的记录',
  '我评分最高的电影有哪些？',
  '总结一下我的观影偏好',
  '推荐下一部看什么？',
  '我提到过哪些关于表演的内容？',
];

function aiConfig() {
  const ai = getDB().settings.ai;
  const real = !!(ai && ai.enabled && ai.baseUrl && ai.model);
  return { ai: real ? ai : null, real };
}

function hostOf(url) {
  try { return new URL(url).host; } catch { return url; }
}

function highlightSnippet(text, terms) {
  let html = esc(text || '');
  const list = (terms || []).filter((t) => t && t.length >= 2).sort((a, b) => b.length - a.length);
  list.forEach((term) => {
    const e = esc(term);
    if (!e) return;
    const re = new RegExp(e.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    html = html.replace(re, (m) => `<mark>${m}</mark>`);
  });
  return html;
}

function citesHTML(msg) {
  if (!msg.cites || !msg.cites.length) return '';
  return `<div class="cites">${msg.cites.map((c, i) => `
    <button type="button" class="cite" data-action="open-cite" data-kind="${esc(c.kind)}" data-id="${esc(c.id)}">
      <span class="cite-no">${i + 1}</span>
      <span class="cite-main">
        <span class="cite-title">${esc(c.title)}</span>
        <span class="cite-snippet">${highlightSnippet(c.snippet, msg.terms) || esc(c.sub || '')}</span>
      </span>
    </button>`).join('')}</div>`;
}

function bubbleHTML(msg) {
  if (msg.role === 'user') {
    return `<div class="msg msg-user"><div class="msg-bubble">${esc(msg.text)}</div></div>`;
  }
  if (msg.role === 'error') {
    return `<div class="msg msg-ai msg-error">
      <div class="msg-bubble">${esc(msg.text)}</div>
      <div class="msg-meta">${icon('info', 12)} 真实模型调用失败 · 本次没有生成回答</div>
    </div>`;
  }
  const meta = msg.mode === 'real'
    ? `真实 AI · ${esc(msg.meta || '')} · 基于本地检索到的 ${(msg.cites || []).length} 条资料`
    : `本地检索 · 非大模型 · ${msg.total != null ? `命中 ${msg.total} 条` : '关键词匹配'}`;
  return `<div class="msg msg-ai">
    <div class="msg-bubble">${esc(msg.text)}</div>
    ${citesHTML(msg)}
    <div class="msg-meta">${icon(msg.mode === 'real' ? 'sparkle' : 'search', 12)} ${meta}</div>
  </div>`;
}

function welcomeHTML() {
  const db = getDB();
  const films = db.contents.filter((c) => c.content_type === 'film').length;
  const books = db.contents.filter((c) => c.content_type === 'book').length;
  const { real } = aiConfig();
  return `<div class="msg msg-ai">
    <div class="msg-bubble">你好，我是你的私人文化研究助理。

现在资料库里有 ${films} 部电影、${books} 本书、${db.journal.length} 条手记。${real ? '当前已接入你填写的真实大模型：提问时会先在本机检索相关资料，再把问题和命中的片段发送给该接口。' : '默认模式下，我只在你保存在本机的收藏与手记里做关键词和主题词匹配，回答会附上原始条目供你核对——不会调用任何大模型，也不会把你的内容发到外部。'}

试着问我一个关于你自己收藏的问题吧。</div>
    <div class="msg-meta">${icon('lock', 12)} 当前：${real ? `真实 AI · ${esc(real.model)} @ ${esc(hostOf(real.baseUrl))}` : '本地检索（非大模型） · 数据不离开这台设备'}</div>
  </div>`;
}

function logHTML() {
  if (!messages.length) return welcomeHTML();
  return messages.map(bubbleHTML).join('') + (busy ? `<div class="msg msg-ai"><div class="msg-bubble">正在翻你的档案馆…</div></div>` : '');
}

function indexLine() {
  const db = getDB();
  const films = db.contents.filter((c) => c.content_type === 'film').length;
  const books = db.contents.filter((c) => c.content_type === 'book').length;
  return `已索引：${films} 部电影 · ${books} 本书 · ${db.journal.length} 条手记 · ${db.collections.length} 个专题（全部来自本机数据）`;
}

export function title() {
  return 'AI 助手';
}

export function render() {
  const { ai, real } = aiConfig();
  const banner = real
    ? `<div class="ai-banner real">${icon('sparkle', 17)}
        <div><b>当前模式：真实 AI · ${esc(ai.model)}</b>
        你的问题和本地检索到的相关记录片段会发送到 <b>${esc(hostOf(ai.baseUrl))}</b> 由大模型生成回答；私人手记只在被检索命中时才会作为片段发送。API Key 只保存在此浏览器，不会上传到本站（本站是纯静态页面，没有服务器）。</div>
      </div>`
    : `<div class="ai-banner">${icon('info', 17)}
        <div><b>当前模式：本地检索（不是大模型）</b>
        下面的回答来自本机的关键词与主题词匹配——只会在你自己保存的收藏和手记里找线索，并列出原始条目。它不会真正“理解”语义，也不会把你的数据发给任何第三方。</div>
      </div>`;

  return `<div class="page ai-page">
    <div class="page-head">
      <div>
        <p class="kicker">AI Studio · AI 助手</p>
        <h1 class="page-title">你的私人<em>文化研究助理</em></h1>
        <p class="lede">用自然语言在收藏和手记里找线索：从一条主题出发，看它在你自己的档案馆里出现过几次。</p>
      </div>
    </div>

    ${banner}

    <div class="chat-box">
      <div class="chat-log" id="chat-log" aria-live="polite">${logHTML()}</div>
      ${messages.length ? '' : `<div class="suggestions" id="ai-suggestions">${SUGGESTIONS.map((s) => `<button type="button" class="chip" data-action="ask" data-q="${esc(s)}">${esc(s)}</button>`).join('')}</div>`}
      <div class="ai-index-line">${esc(indexLine())}</div>
      <div class="chat-input-row">
        <textarea class="textarea" id="ai-input" rows="1" placeholder="问点什么，比如：我看过哪些关于记忆的电影？" aria-label="向 AI 助手提问"></textarea>
        <button type="button" class="chat-send" id="ai-send" aria-label="发送" ${busy ? 'disabled' : ''}>${icon('send', 18)}</button>
      </div>
    </div>

    <details class="ai-config" id="ai-config">
      <summary>接入真实大模型（可选，默认关闭）<span class="chev">${icon('chevron', 16)}</span></summary>
      <div class="ai-config-body">
        <div class="notice">
          这部分是可选的进阶功能。<b>开启后</b>，你每次提问时，系统会先用本地检索在你自己的资料库里找出最相关的几条，再把「问题 + 这些片段」发送到你填写的 OpenAI 兼容接口（例如 OpenAI、DeepSeek、智谱、月之暗面、本地 Ollama 等）。不提问就不会发送任何内容。<br>
          接口地址与 API Key 只保存在<b>当前浏览器</b>（localStorage），请勿在共用电脑上保存 Key；如担心泄露，可随时点「清除接入」。
        </div>
        <div class="ai-config-grid">
          <div class="field">
            <label for="ai-base">接口地址 Base URL</label>
            <input class="input" id="ai-base" placeholder="https://api.openai.com/v1" value="${esc(ai ? ai.baseUrl : '')}" autocomplete="off">
          </div>
          <div class="field">
            <label for="ai-model">模型名</label>
            <input class="input" id="ai-model" placeholder="例如 gpt-4o-mini / deepseek-chat" value="${esc(ai ? ai.model : '')}" autocomplete="off">
          </div>
        </div>
        <div class="field">
          <label for="ai-key">API Key <span>本地地址（localhost / 127.0.0.1）可留空</span></label>
          <input class="input" id="ai-key" type="password" placeholder="sk-…" value="${esc(ai ? ai.apiKey || '' : '')}" autocomplete="off">
        </div>
        <label class="checkline">
          <input type="checkbox" id="ai-consent" ${ai ? 'checked' : ''}>
          <span>我已知悉：开启后，我的提问以及本地检索命中的收藏条目 / 手记片段会发送到上面填写的第三方接口，用于生成回答。</span>
        </label>
        <div class="ai-config-actions">
          <button type="button" class="btn btn-primary btn-sm" data-action="ai-save">${ai ? '更新接入设置' : '保存并接入'}</button>
          ${ai ? `<button type="button" class="btn btn-danger btn-sm" data-action="ai-clear">清除接入，回到本地检索</button>` : ''}
          <span class="muted" style="font-size:11.5px">${ai ? `当前已接入：${esc(ai.model)} @ ${esc(hostOf(ai.baseUrl))}` : '未接入 · 本地检索模式'}</span>
        </div>
      </div>
    </details>

    <div class="storage-note">
      ${icon('lock', 14)}
      <span>默认私密：你的收藏、手记与提问默认不公开、不用于训练、不分享。只有你主动开启「真实大模型」并勾选同意后，相关片段才会发送给你填写的接口。</span>
    </div>
  </div>`;
}

function scrollLog() {
  const log = document.querySelector('#chat-log');
  if (log) log.scrollTop = log.scrollHeight;
}

function updateLog() {
  const log = document.querySelector('#chat-log');
  if (!log) return;
  log.innerHTML = logHTML();
  const sug = document.querySelector('#ai-suggestions');
  if (sug && messages.length) sug.remove();
  const sendBtn = document.querySelector('#ai-send');
  if (sendBtn) sendBtn.disabled = busy;
  scrollLog();
}

function pushAI(result, mode = 'local', meta = '') {
  messages.push({
    role: 'ai', mode, meta,
    text: result.text,
    cites: result.cites || [],
    terms: result.terms || [],
    total: result.total,
  });
}

async function askLocal(question) {
  busy = true;
  updateLog();
  await new Promise((r) => setTimeout(r, 220));
  try {
    const result = searchLocal(question, { limit: 6 });
    pushAI(result, 'local');
  } catch (err) {
    messages.push({ role: 'error', text: `本地检索出错：${err && err.message ? err.message : '未知错误'}` });
  }
  busy = false;
  updateLog();
}

async function askReal(question, ai) {
  busy = true;
  updateLog();
  try {
    const { result, context } = buildContextForLLM(question, 7);
    const base = String(ai.baseUrl || '').replace(/\/+$/, '');
    const url = /\/chat\/completions$/.test(base) ? base : `${base}/chat/completions`;
    const system = `你是用户的私人文化研究助理「Little Universe」。请只根据下面提供的用户个人资料库片段回答，不要编造资料库里不存在的作品、评分或记录。引用作品时用《标题》，必要时指出依据来自哪一条资料。用中文回答，语气温暖、简洁、有一点编辑感。如果资料不足，直接说明资料库里没有相关信息，并告诉用户可以怎么补充。\n\n【用户资料库片段（由本机检索得到，可能不完整）】\n${context}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60000);
    let data; let res;
    try {
      res = await fetch(url, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          ...(ai.apiKey ? { Authorization: `Bearer ${ai.apiKey}` } : {}),
        },
        body: JSON.stringify({
          model: ai.model,
          temperature: 0.4,
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: question },
          ],
        }),
      });
    } catch (err) {
      const msg = err && err.name === 'AbortError' ? '请求超时（60 秒）' : (err && err.message) || '网络错误';
      throw new Error(msg);
    } finally {
      clearTimeout(timer);
    }
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      let detail = txt.slice(0, 200);
      try { const j = JSON.parse(txt); detail = (j.error && (j.error.message || j.error)) || detail; } catch { /* ignore */ }
      throw new Error(`接口返回 ${res.status}${detail ? `：${detail}` : ''}`);
    }
    data = await res.json();
    const choice = data && data.choices && data.choices[0];
    const content = choice && ((choice.message && choice.message.content) || choice.text);
    if (!content) throw new Error('模型没有返回内容');
    pushAI({ text: String(content).trim(), cites: result.cites, terms: result.terms, total: result.total }, 'real', ai.model);
  } catch (err) {
    messages.push({
      role: 'error',
      text: `真实模型调用失败：${err && err.message ? err.message : '未知错误'}。\n常见原因：接口地址或模型名有误、API Key 无效、余额不足，或该服务不允许浏览器直接跨域调用（CORS）。你可以在下面清除接入，回到本地检索；或换一个支持浏览器跨域调用的接口。`,
    });
  }
  busy = false;
  updateLog();
}

function send(text) {
  const q = String(text || '').trim();
  if (!q || busy) return;
  const input = document.querySelector('#ai-input');
  messages.push({ role: 'user', text: q });
  if (input) input.value = '';
  const { ai, real } = aiConfig();
  if (real) askReal(q, ai);
  else askLocal(q);
}

export function mount(root) {
  const page = root.querySelector('.page');
  if (!page) return;
  const input = page.querySelector('#ai-input');
  const sendBtn = page.querySelector('#ai-send');

  if (sendBtn) sendBtn.addEventListener('click', () => send(input ? input.value : ''));
  if (input) {
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        send(input.value);
      }
    });
  }

  page.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const action = el.dataset.action;
    if (action === 'ask') { send(el.dataset.q); return; }
    if (action === 'open-cite') {
      if (el.dataset.kind === 'content') openContentDetail(el.dataset.id);
      else navigate(`/journal?highlight=${encodeURIComponent(el.dataset.id)}`);
      return;
    }
    if (action === 'ai-save') {
      const baseUrl = (page.querySelector('#ai-base').value || '').trim();
      const model = (page.querySelector('#ai-model').value || '').trim();
      const apiKey = (page.querySelector('#ai-key').value || '').trim();
      const consent = page.querySelector('#ai-consent').checked;
      if (!/^https?:\/\//i.test(baseUrl)) { toast('接口地址需要以 http:// 或 https:// 开头', { icon: 'info' }); return; }
      if (!model) { toast('请填写模型名', { icon: 'info' }); return; }
      const isLocalHost = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i.test(baseUrl);
      if (!apiKey && !isLocalHost) { toast('请填写 API Key（本地接口可留空）', { icon: 'info' }); return; }
      if (!consent) { toast('请先勾选「我已知悉」再接入真实模型', { icon: 'info' }); return; }
      saveAISettings({ enabled: true, baseUrl, model, apiKey, consent: true, consentAt: nowISO(), updatedAt: nowISO() });
      toast(`已接入真实模型 ${model}。之后提问会把检索到的片段发送给该接口。`);
      return;
    }
    if (action === 'ai-clear') {
      saveAISettings(null);
      toast('已清除接入设置，回到本地检索模式');
    }
  });

  scrollLog();
}
