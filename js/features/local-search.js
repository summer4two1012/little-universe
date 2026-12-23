// Little Universe · 本地检索（不是大模型）
// 在用户保存在本机的收藏与手记里做关键词 / 主题词匹配，返回可追溯的条目引用。

import { getDB, getRecordForContent, getContent } from '../store.js';
import { CONCEPT_LEXICON, JOURNAL_TYPE_MAP, statusLabel } from '../data/presets.js';

const STOP_PHRASES = [
  '我看过哪些关于', '我读过哪些关于', '我提到过哪些关于', '我写过哪些关于',
  '帮我在资料库里找', '帮我找找', '帮我找', '帮我看看', '帮我', '找一找', '找找', '搜索一下', '搜索', '查一下', '查查',
  '有没有', '有哪些', '哪些', '关于', '有关', '相关的', '相关', '类似', '提到的', '提到过', '提到', '说过的', '说过',
  '写过的', '写过', '记得的', '我记得', '我想看', '我想读', '推荐一下', '推荐', '下一部', '接下来', '看什么', '读什么', '什么好',
  '的电影', '的影片', '的片子', '的书籍', '的书', '的手记', '的笔记', '的记录', '的收藏', '的句子', '的内容', '的台词',
  '收藏里', '收藏中', '里面', '记忆里', '城市里', '书里', '电影里',
  '多少部', '多少本', '多少条', '几部', '几本', '几条', '数量', '统计一下', '统计', '总结一下', '总结', '偏好', '喜欢什么', '喜欢',
  '最高', '最常', '最多', '分布', '平均', '均分', '一共', '总共',
  '电影', '影片', '片子', '书籍', '图书', '手记', '笔记', '记录', '作品', '收藏', '内容',
  '我们', '我', '你', '的', '了', '吗', '呢', '吧', '啊', '是', '在', '有', '和', '与', '及', '或', '就', '都', '也', '很', '还', '最', '请',
  '看过', '读过', '想看', '想读', '提到过', '写过', '说过', '关于', '里面', '一下', '一些', '什么', '怎么', '怎样', '如何', '为什么',
];

const SINGLE_STOP = /[我你他的了吗呢吧啊是在有和与及或就都也很还请把这被给让能会要想去来这那它他们]/g;

export function extractTerms(query) {
  const raw = String(query || '').toLowerCase();
  const terms = new Map();
  const add = (term, weight) => {
    const t = String(term || '').trim();
    if (!t) return;
    if (terms.has(t)) terms.set(t, Math.max(terms.get(t), weight));
    else terms.set(t, weight);
  };

  // 主题词表扩展：概念 → 相关词
  Object.keys(CONCEPT_LEXICON).forEach((concept) => {
    if (raw.includes(concept)) {
      add(concept, 3);
      CONCEPT_LEXICON[concept].forEach((w) => add(w, 1.5));
    }
  });

  let cleaned = raw.replace(/[？?！!。，,、；;：:“”"'‘’（）()【】\[\]《》<>·\-—_/\\|]/g, ' ');
  // 先去掉多字停用短语（长到短）
  const phrases = [...STOP_PHRASES].sort((a, b) => b.length - a.length);
  phrases.forEach((p) => {
    if (!p) return;
    cleaned = cleaned.split(p).join(' ');
  });
  cleaned = cleaned.replace(SINGLE_STOP, ' ');

  const tokens = cleaned.split(/\s+/).map((t) => t.trim()).filter((t) => t.length >= 2);
  tokens.forEach((tok) => {
    add(tok, 3);
    if (/[\u4e00-\u9fff]{3,}/.test(tok)) {
      for (let i = 0; i < tok.length - 1; i += 1) add(tok.slice(i, i + 2), 1.3);
    }
  });
  return terms;
}

function hay(text) {
  return String(text || '').toLowerCase();
}

function buildDocs() {
  const db = getDB();
  const docs = [];
  db.contents.forEach((c) => {
    const rec = getRecordForContent(c.id) || {};
    const kindName = c.content_type === 'book' ? '书籍' : c.content_type === 'game' ? '游戏' : '电影';
    docs.push({
      kind: 'content',
      contentType: c.content_type,
      id: c.id,
      title: c.title,
      fields: {
        title: hay(`${c.title} ${c.original_title || ''}`),
        creator: hay(c.creator),
        meta: hay(`${(c.genres || []).join(' ')} ${c.country_or_region || ''} ${c.publisher || ''} ${c.year || ''}`),
        body: hay(c.description),
        note: hay(`${rec.review || ''} ${rec.private_note || ''} ${statusLabel(c.content_type, rec.status)}`),
      },
      display: {
        title: `《${c.title}》`,
        sub: `${kindName} · ${[c.year, c.creator, c.country_or_region || c.publisher].filter(Boolean).join(' · ')}`,
        snippet: rec.review || rec.private_note || c.description || `${(c.genres || []).join(' / ')}`,
      },
      rating: rec.personal_rating || 0,
      status: rec.status || '',
      year: c.year || null,
      date: rec.finished_at || rec.marked_at || '',
    });
  });
  db.journal.forEach((j) => {
    const meta = JOURNAL_TYPE_MAP[j.entry_type] || JOURNAL_TYPE_MAP.thought;
    docs.push({
      kind: 'journal',
      id: j.id,
      title: j.title || (j.body || '').slice(0, 20),
      fields: {
        title: hay(`${j.title || ''} ${meta.label}`),
        creator: '',
        meta: hay((j.tags || []).join(' ')),
        body: hay(j.body),
        note: hay(j.url),
      },
      display: {
        title: j.title || `${meta.label} · ${j.entry_date || ''}`,
        sub: `随手记 · ${meta.label} · ${j.entry_date || ''}`,
        snippet: j.body || j.url || '',
      },
      rating: 0,
      status: j.entry_type,
      year: j.entry_date ? Number(String(j.entry_date).slice(0, 4)) : null,
      date: j.entry_date || '',
    });
  });
  return docs;
}

function scoreDoc(doc, terms) {
  let score = 0;
  const matched = new Set();
  terms.forEach((weight, term) => {
    let s = 0;
    if (doc.fields.title.includes(term)) s += 6 * weight;
    if (doc.fields.creator.includes(term)) s += 4 * weight;
    if (doc.fields.meta.includes(term)) s += 3 * weight;
    if (doc.fields.body.includes(term)) s += 2.2 * weight;
    if (doc.fields.note.includes(term)) s += 1.8 * weight;
    if (s > 0) { score += s; matched.add(term); }
  });
  return { score, matched: Array.from(matched) };
}

function makeSnippet(doc, terms) {
  const text = String(doc.display.snippet || '').replace(/\s+/g, ' ').trim();
  if (!text) return '';
  const lower = text.toLowerCase();
  let pos = -1;
  let len = 0;
  for (const term of terms) {
    const p = lower.indexOf(term);
    if (p >= 0 && (pos < 0 || p < pos)) { pos = p; len = term.length; }
  }
  if (pos < 0) return text.length > 90 ? `${text.slice(0, 90)}…` : text;
  const start = Math.max(0, pos - 34);
  const end = Math.min(text.length, pos + len + 56);
  return `${start > 0 ? '…' : ''}${text.slice(start, end)}${end < text.length ? '…' : ''}`;
}

function toCite(doc, terms, matched) {
  return {
    kind: doc.kind,
    id: doc.id,
    title: doc.display.title,
    sub: doc.display.sub,
    snippet: makeSnippet(doc, terms),
    matched: matched || [],
  };
}

function detectType(query) {
  const q = query;
  const hasFilm = /电影|影片|片子|导演|豆瓣电影/.test(q);
  const hasBook = /书|读过|作者|阅读/.test(q);
  const hasJournal = /手记|笔记|想法|句子|观察|瞬间|链接|写过|记录/.test(q);
  if (hasFilm && !hasBook) return 'film';
  if (hasBook && !hasFilm) return 'book';
  if (hasJournal && !hasFilm && !hasBook) return 'journal';
  return 'all';
}

function detectYear(query) {
  const m = String(query).match(/(19|20)\d{2}/);
  if (!m) return null;
  const y = Number(m[0]);
  const now = new Date().getFullYear();
  if (y >= 1900 && y <= now + 2) return y;
  return null;
}

/* ------------------------------------------------------------------ */
/* 统计 / 偏好总结                                                      */
/* ------------------------------------------------------------------ */

function topOf(items, keyFn, n = 3) {
  const map = new Map();
  items.forEach((it) => {
    const k = keyFn(it);
    if (!k) return;
    map.set(k, (map.get(k) || 0) + 1);
  });
  return Array.from(map.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh')).slice(0, n);
}

function answerOverview(query) {
  const db = getDB();
  const films = db.contents.filter((c) => c.content_type === 'film');
  const books = db.contents.filter((c) => c.content_type === 'book');
  const fRecs = films.map((c) => ({ c, r: getRecordForContent(c.id) || {} }));
  const bRecs = books.map((c) => ({ c, r: getRecordForContent(c.id) || {} }));
  const ratedF = fRecs.filter((x) => x.r.personal_rating);
  const ratedB = bRecs.filter((x) => x.r.personal_rating);
  const avgF = ratedF.length ? (ratedF.reduce((s, x) => s + x.r.personal_rating, 0) / ratedF.length).toFixed(1) : '—';
  const avgB = ratedB.length ? (ratedB.reduce((s, x) => s + x.r.personal_rating, 0) / ratedB.length).toFixed(1) : '—';
  const topGenres = topOf(films, (c) => (c.genres || [])[0], 1);
  const genreCounts = new Map();
  db.contents.forEach((c) => (c.genres || []).forEach((g) => genreCounts.set(g, (genreCounts.get(g) || 0) + 1)));
  const genres = Array.from(genreCounts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const directors = topOf(films, (c) => c.creator, 2);
  const authors = topOf(books, (c) => c.creator, 2);
  const countries = topOf(films, (c) => c.country_or_region, 2);
  const allRated = [...ratedF, ...ratedB].sort((a, b) => b.r.personal_rating - a.r.personal_rating);
  const topRated = allRated.filter((x) => x.r.personal_rating >= 4.5).slice(0, 5);

  const lines = [];
  lines.push(`我翻了一下你的本地档案馆（共 ${db.contents.length} 部作品、${db.journal.length} 条手记）：`);
  lines.push(`· 电影 ${films.length} 部，书籍 ${books.length} 本`);
  lines.push(`· 我的平均分：电影 ${avgF}${ratedF.length ? `（${ratedF.length} 部评过分）` : ''}，书籍 ${avgB}`);
  if (genres.length) lines.push(`· 最常出现的类型：${genres.map(([g, n]) => `${g}（${n} 部）`).join('、')}`);
  if (directors.length) lines.push(`· 收藏里出现最多的导演：${directors.map(([d, n]) => `${d}（${n} 部）`).join('、')}`);
  if (authors.length) lines.push(`· 收藏里出现最多的作者：${authors.map(([d, n]) => `${d}（${n} 本）`).join('、')}`);
  if (countries.length) lines.push(`· 最常出现的国家 / 地区：${countries.map(([d, n]) => `${d}（${n} 部）`).join('、')}`);
  if (topRated.length) lines.push(`· 我给出高分的作品：${topRated.map((x) => `《${x.c.title}》`).join('、')}`);
  if (db.journal.length) {
    const typeCounts = topOf(db.journal, (j) => (JOURNAL_TYPE_MAP[j.entry_type] || {}).label, 2);
    lines.push(`· 手记 ${db.journal.length} 条，写得最多的是：${typeCounts.map(([t, n]) => `${t}（${n} 条）`).join('、')}`);
  }
  lines.push('');
  lines.push('以上只是对本地数据的简单统计，不是大模型推断。');

  const cites = topRated.slice(0, 4).map(({ c, r }) => {
    const doc = {
      kind: 'content', id: c.id, display: { title: `《${c.title}》`, sub: `我的评分 ${r.personal_rating} 星 · ${[c.year, c.creator].filter(Boolean).join(' · ')}`, snippet: r.review || c.description || '' },
    };
    return { kind: 'content', id: c.id, title: doc.display.title, sub: doc.display.sub, snippet: doc.display.snippet, matched: [] };
  });
  return { intent: 'overview', terms: [], text: lines.join('\n'), cites, total: cites.length };
}

/* ------------------------------------------------------------------ */
/* 推荐                                                                 */
/* ------------------------------------------------------------------ */

function answerRecommend(query) {
  const db = getDB();
  const type = detectType(query);
  const wantStatuses = [];
  if (type === 'book') wantStatuses.push('want_to_read', 'reading');
  else if (type === 'film') wantStatuses.push('want_to_watch', 'watching');
  else wantStatuses.push('want_to_watch', 'want_to_read', 'watching', 'reading');

  const wants = db.contents
    .filter((c) => wantStatuses.includes((getRecordForContent(c.id) || {}).status))
    .filter((c) => (type === 'book' ? c.content_type === 'book' : type === 'film' ? c.content_type === 'film' : true));

  const rated = db.contents
    .map((c) => ({ c, r: getRecordForContent(c.id) || {} }))
    .filter((x) => x.r.personal_rating >= 4)
    .sort((a, b) => b.r.personal_rating - a.r.personal_rating);

  if (wants.length) {
    const favGenres = new Set();
    const favCreators = new Set();
    rated.forEach(({ c }) => { (c.genres || []).forEach((g) => favGenres.add(g)); if (c.creator) favCreators.add(c.creator); });
    const scored = wants.map((c) => {
      const overlap = (c.genres || []).filter((g) => favGenres.has(g));
      const sameCreator = favCreators.has(c.creator);
      return { c, overlap, sameCreator, score: overlap.length + (sameCreator ? 2 : 0) };
    }).sort((a, b) => b.score - a.score);
    const top = scored.slice(0, 3);
    const lines = [`你的「想看 / 想读」清单里现在有 ${wants.length} 部作品。按你收藏里常出现的类型和创作者来排，可以先从这些开始：`];
    top.forEach(({ c, overlap, sameCreator }, i) => {
      const reasons = [];
      if (sameCreator) reasons.push(`和你喜欢的 ${c.creator} 有关`);
      if (overlap.length) reasons.push(`和你常看的「${overlap.slice(0, 2).join(' / ')}」类型重合`);
      if (!reasons.length) reasons.push('它在你的待看清单里');
      lines.push(`${i + 1}. 《${c.title}》${c.year ? `（${c.year}）` : ''}—— ${reasons.join('，')}`);
    });
    lines.push('');
    lines.push('这是基于类型与创作者重合度的本地规则排序，不是大模型推荐。');
    const cites = top.map(({ c }) => {
      const r = getRecordForContent(c.id) || {};
      return {
        kind: 'content', id: c.id, title: `《${c.title}》`,
        sub: `${c.content_type === 'book' ? '书籍' : c.content_type === 'game' ? '游戏' : '电影'} · 状态：${statusLabel(c.content_type, r.status)} · ${[c.year, c.creator].filter(Boolean).join(' · ')}`,
        snippet: c.description || (c.genres || []).join(' / '), matched: [],
      };
    });
    return { intent: 'recommend', terms: [], text: lines.join('\n'), cites, total: cites.length };
  }

  const lines = [];
  if (type === 'book' && !db.contents.some((c) => c.content_type === 'book')) {
    lines.push('你的书籍收藏还是空的，所以暂时没法推荐书。可以先去「收藏 → 书籍」添加正在读的书，或导入豆瓣读书的导出文件。');
  } else if (type === 'film' && !db.contents.some((c) => c.content_type === 'film')) {
    lines.push('你的电影收藏还是空的，所以暂时没法推荐电影。可以先去「收藏」添加几部看过的片子，或导入豆瓣电影的导出文件。');
  } else {
    const genreCounts = new Map();
    db.contents.forEach((c) => (c.genres || []).forEach((g) => genreCounts.set(g, (genreCounts.get(g) || 0) + 1)));
    const topG = Array.from(genreCounts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 3);
    lines.push('你的收藏里还没有标记为「想看 / 想读」的条目，所以我没法从待看清单里挑。');
    if (topG.length) {
      lines.push(`不过从已有收藏看，你最常被打动的类型是：${topG.map(([g, n]) => `${g}（${n} 部）`).join('、')}。可以顺着这些类型，或者顺着手头高分作品的导演 / 作者继续找。`);
    }
    lines.push('把想看的片子或书标成「想看 / 想读」，下次我就能结合你的口味帮你排个顺序。');
  }
  const cites = rated.slice(0, 4).map(({ c, r }) => ({
    kind: 'content', id: c.id, title: `《${c.title}》`,
    sub: `我的评分 ${r.personal_rating} 星 · ${[c.year, c.creator].filter(Boolean).join(' · ')}`,
    snippet: r.review || c.description || (c.genres || []).join(' / '), matched: [],
  }));
  return { intent: 'recommend', terms: [], text: lines.join('\n'), cites, total: cites.length };
}

/* ------------------------------------------------------------------ */
/* 入口                                                                 */
/* ------------------------------------------------------------------ */

/**
 * @param {string} query
 * @param {{ limit?: number }} opts
 * @returns {{ intent: string, mode: 'local', terms: string[], text: string, cites: object[], total: number }}
 */
export function searchLocal(query, { limit = 6 } = {}) {
  const q = String(query || '').trim();
  if (!q) {
    return { intent: 'empty', mode: 'local', terms: [], text: '想问点什么？可以直接说你想找的主题、类型、导演，或者让我帮你统计偏好。', cites: [], total: 0 };
  }

  if (/统计|偏好|总结|数量|多少|几部|几本|几条|均分|平均|最高分|最常|最多|分布/.test(q)) {
    return { intent: 'overview', mode: 'local', ...answerOverview(q) };
  }
  if (/推荐|下一部|接下来|看什么|读什么|哪部好看|哪本好看/.test(q)) {
    return { intent: 'recommend', mode: 'local', ...answerRecommend(q) };
  }

  const termsMap = extractTerms(q);
  const terms = Array.from(termsMap.keys());
  if (!terms.length) {
    // 只有停用词（例如「帮我看看」）：给一个温和的引导
    return {
      intent: 'empty', mode: 'local', terms: [], cites: [], total: 0,
      text: '我能在你的本地资料库里按关键词找内容。试试带上一个具体的词，比如「记忆」「城市」「表演」，或者一位导演的名字；也可以问「统计一下我的偏好」或「推荐下一部看什么」。',
    };
  }

  const type = detectType(q);
  const year = detectYear(q);
  let docs = buildDocs();
  if (type === 'film') docs = docs.filter((d) => d.kind === 'content' && d.contentType === 'film');
  else if (type === 'book') docs = docs.filter((d) => d.kind === 'content' && d.contentType === 'book');
  else if (type === 'journal') docs = docs.filter((d) => d.kind === 'journal');
  if (year) {
    docs = docs.filter((d) => d.year === year || String(d.date || '').startsWith(String(year)));
  }

  const scored = [];
  docs.forEach((doc) => {
    const { score, matched } = scoreDoc(doc, termsMap);
    if (score > 0) scored.push({ doc, score, matched });
  });
  scored.sort((a, b) => b.score - a.score);

  const hits = scored.slice(0, limit);
  const cites = hits.map((h) => toCite(h.doc, terms, h.matched));

  if (!scored.length) {
    const scope = type === 'film' ? '电影收藏' : type === 'book' ? '书籍收藏' : type === 'journal' ? '手记' : '收藏和手记';
    return {
      intent: 'search', mode: 'local', terms, cites: [], total: 0,
      text: `我在你的${scope}里没有找到和「${terms.slice(0, 4).join('、')}」直接相关的记录${year ? `（限定了 ${year} 年）` : ''}。\n可以换个更具体的词（主题、类型、导演 / 作者、片名），或者先在收藏 / 随手记里添加相关内容。`,
    };
  }

  const lines = [`在本地资料库里找到 ${scored.length} 条相关记录${year ? `（限定 ${year} 年）` : ''}，最相关的是：`];
  hits.slice(0, 3).forEach((h, i) => {
    const d = h.doc;
    const why = h.matched.slice(0, 3).map((t) => `「${t}」`).join('、');
    const name = d.kind === 'content' ? `《${d.title}》` : `一条${(JOURNAL_TYPE_MAP[d.status] || {}).label || '手记'}`;
    lines.push(`${i + 1}. ${name}${d.kind === 'journal' && d.title ? `：${d.title}` : ''} —— 命中了 ${why}`);
  });
  if (scored.length > 3) lines.push(`……另外还有 ${Math.min(scored.length - 3, limit - 3)} 条列在下方依据里。`);
  lines.push('');
  lines.push('这是本机关键词 / 主题词匹配的结果，不是大模型推理；点开下面的依据可以核对原文。');

  return { intent: 'search', mode: 'local', terms, text: lines.join('\n'), cites, total: scored.length };
}

/** 给真实大模型准备上下文 */
export function buildContextForLLM(query, limit = 7) {
  const result = searchLocal(query, { limit });
  const db = getDB();
  const chunks = [];
  result.cites.forEach((cite, i) => {
    if (cite.kind === 'content') {
      const c = getContent(cite.id);
      const r = getRecordForContent(cite.id) || {};
      if (!c) return;
      chunks.push(`[${i + 1}] 作品：《${c.title}》${c.original_title ? `（${c.original_title}）` : ''}
类型：${c.content_type === 'book' ? '书籍' : c.content_type === 'game' ? '游戏' : '电影'}；年份：${c.year || '未知'}；导演/作者/开发商：${c.creator || '未知'}；国家/地区/出版信息：${c.country_or_region || c.publisher || '未知'}；类型标签：${(c.genres || []).join(' / ') || '无'}；我的评分：${r.personal_rating || '未评分'}；状态：${statusLabel(c.content_type, r.status)}；豆瓣评分：${r.platform_rating || '无'}
简介：${c.description || '无'}
我的短评：${r.review || '无'}
我的私人笔记：${r.private_note || '无'}`);
    } else {
      const j = db.journal.find((x) => x.id === cite.id);
      if (!j) return;
      const meta = JOURNAL_TYPE_MAP[j.entry_type] || JOURNAL_TYPE_MAP.thought;
      chunks.push(`[${i + 1}] 手记（${meta.label}）：标题：${j.title || '无'}；日期：${j.entry_date || '未知'}；标签：${(j.tags || []).join(' / ') || '无'}
正文：${j.body || ''}${j.url ? `\n链接：${j.url}` : ''}`);
    }
  });
  return { result, context: chunks.join('\n\n') || '（资料库里没有检索到直接相关的条目，只有总体统计：' + JSON.stringify({ 电影: db.contents.filter((c) => c.content_type === 'film').length, 书籍: db.contents.filter((c) => c.content_type === 'book').length, 手记: db.journal.length }) + '）' };
}
