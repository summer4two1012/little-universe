// Little Universe · 豆瓣 CSV / JSON 导入
// 纯前端解析：读取你自行导出的文件，预览、字段映射、去重、导入报告。
// 注意：这不是豆瓣官方同步，也不需要你的豆瓣账号密码或 Cookie。

import {
  getDB, findDuplicate, bulkImport, toList,
} from '../store.js';
import { openModal, toast, esc, icon, normalizeDate } from '../ui.js';
import { STATUS_META } from '../data/presets.js';

// 纯解析函数允许被构建脚本复用（浏览器端由下方 UI 使用）
export { parseInput, autoMapping, normalizeRows, parseFilmInfo, FIELD_DEFS };

/* ------------------------------------------------------------------ */
/* CSV / 文件解析                                                       */
/* ------------------------------------------------------------------ */

function parseCSV(text) {
  const src = String(text || '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') { cell += '"'; i += 1; }
        else inQuotes = false;
      } else cell += ch;
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell); cell = '';
    } else if (ch === '\r') {
      // 忽略，交给 \n 处理
    } else if (ch === '\n') {
      row.push(cell); cell = '';
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
    } else {
      cell += ch;
    }
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    if (row.some((c) => c.trim() !== '')) rows.push(row);
  }
  if (!rows.length) return { headers: [], rows: [], rowObjects: [] };
  const headers = rows[0].map((h) => String(h || '').trim().replace(/^\uFEFF/, ''));
  const rowObjects = rows.slice(1).map((r) => {
    const obj = {};
    headers.forEach((h, i) => { obj[h] = r[i] != null ? String(r[i]).trim() : ''; });
    return obj;
  });
  return { headers, rows: rows.slice(1), rowObjects };
}

function decodeBuffer(buffer) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    try { return new TextDecoder('gb18030').decode(buffer); }
    catch { return new TextDecoder('utf-8').decode(buffer); }
  }
}

function parseInput(text, fileName = '') {
  const trimmed = String(text || '').replace(/^\uFEFF/, '').trim();
  if (!trimmed) throw new Error('内容为空');
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    let data;
    try { data = JSON.parse(trimmed); } catch (err) { throw new Error(`JSON 解析失败：${err.message}`); }
    let list = null;
    if (Array.isArray(data)) list = data;
    else if (data && typeof data === 'object') {
      const candidates = ['list', 'data', 'items', 'records', 'movies', 'books', 'subjects', 'entries', 'results'];
      for (const k of candidates) {
        if (Array.isArray(data[k])) { list = data[k]; break; }
      }
      if (!list) {
        // 单个对象？或者 { data: { list: [...] } }
        if (data.data && typeof data.data === 'object') {
          for (const k of candidates) if (Array.isArray(data.data[k])) { list = data.data[k]; break; }
        }
      }
    }
    if (!Array.isArray(list)) throw new Error('JSON 里没有找到记录数组（支持直接是数组，或 list / data / items / records / movies / books 字段）');
    const rowObjects = list.filter((x) => x && typeof x === 'object').map((obj) => {
      const flat = {};
      Object.keys(obj).forEach((k) => {
        const v = obj[k];
        if (v == null) flat[String(k).trim()] = '';
        else if (Array.isArray(v)) flat[String(k).trim()] = v.map((x) => (typeof x === 'object' ? (x.name || JSON.stringify(x)) : String(x))).join(' / ');
        else if (typeof v === 'object') flat[String(k).trim()] = v.name || v.title || JSON.stringify(v);
        else flat[String(k).trim()] = String(v);
      });
      return flat;
    });
    const headerSet = [];
    rowObjects.forEach((r) => Object.keys(r).forEach((k) => { if (!headerSet.includes(k)) headerSet.push(k); }));
    return { headers: headerSet, rowObjects, fileName, format: 'json' };
  }
  const res = parseCSV(trimmed);
  if (!res.headers.length) throw new Error('没有识别到 CSV 表头');
  return { headers: res.headers, rowObjects: res.rowObjects, fileName, format: 'csv' };
}

/* ------------------------------------------------------------------ */
/* 字段别名与自动映射                                                    */
/* ------------------------------------------------------------------ */

const FIELD_DEFS = [
  { key: 'title', label: '标题 / 书名', required: true, aliases: ['标题', '书名', '名称', 'title', 'name', '条目名称', '作品名', '片名'] },
  { key: 'original_title', label: '原名 / 原作名', aliases: ['原名', '外文名', '原作名', '又名', '别名', '原名/别名', '原名 / 别名', 'original_title', 'originaltitle', 'original title'] },
  { key: 'year', label: '年份 / 出版年', aliases: ['年份', '上映年份', '出版年份', '出版年', '出版日期', '上映日期', 'year', 'release_year', 'pubdate', 'pub_year'] },
  { key: 'creator', label: '导演 / 作者', aliases: ['导演', '作者', 'creator', 'director', 'author'] },
  { key: 'country_or_region', label: '国家 / 地区', aliases: ['国家/地区', '国家', '地区', '制片国家/地区', '制片国家', 'country', 'region', 'country_or_region'] },
  { key: 'publisher', label: '出版信息（出版社）', aliases: ['出版社', '出版信息', '出版方', 'publisher', 'press'] },
  { key: 'genres', label: '类型 / 标签', aliases: ['类型', '标签', '流派', '题材', 'genres', 'genre', 'tags'] },
  { key: 'platform_rating', label: '豆瓣评分', aliases: ['豆瓣评分', '豆瓣', 'platform_rating', 'douban_rating', 'douban score', '豆瓣得分'] },
  { key: 'personal_rating', label: '我的评分', aliases: ['星级', '我的评分', '我的评分(10分)', '我的评分（10分）', '个人评分', '用户评分', '评分', '我的打分', 'personal_rating', 'my_rating', 'my rating', 'myrating', 'stars'] },
  { key: 'status', label: '状态', aliases: ['状态', '标记状态', '观看状态', '阅读状态', 'status', 'state'] },
  { key: 'marked_at', label: '标记日期', aliases: ['标记日期', '日期', '添加日期', '看过日期', '看过的日期', 'marked_at', 'date', 'added', '标记时间'] },
  { key: 'finished_at', label: '看完 / 读完日期', aliases: ['看完日期', '读完日期', '完成日期', 'finished_at', 'finish_date'] },
  { key: 'review', label: '短评 / 书评', aliases: ['短评', '评论', '书评', '影评', 'review', 'comment', 'remarks'] },
  { key: 'private_note', label: '备注 / 私人笔记', aliases: ['备注', '私人笔记', '笔记', 'private_note', 'note'] },
  { key: 'cover_url', label: '封面 / 海报链接', aliases: ['封面', '封面链接', '海报', '海报链接', '封面图', 'cover', 'cover_url', 'poster', 'img', 'image'] },
  { key: 'description', label: '简介', aliases: ['简介', '内容简介', 'description', 'summary', 'intro'] },
  { key: 'info', label: '影片信息（豆瓣完整信息，自动解析年份 / 导演 / 国家 / 类型）', aliases: ['影片信息', '豆瓣影片信息', 'info', 'douban_info', 'film_info'] },
  { key: 'douban_id', label: '豆瓣 ID', aliases: ['豆瓣id', '豆瓣条目id', '条目id', 'douban_id', 'doubanid', 'subject_id', '条目编号'] },
  { key: 'douban_url', label: '豆瓣链接', aliases: ['豆瓣链接', '条目链接', '链接', 'url', 'link', 'douban_url', 'subject_url', 'href'] },
  { key: 'isbn', label: 'ISBN', aliases: ['isbn', 'isbn-13', 'isbn_13', 'isbn13'] },
];

/* ------------------------------------------------------------------ */
/* 豆瓣「影片信息」字符串解析                                            */
/* 形如：2007-07-19(德国) / 主演 / … / 英国 / 美国 / 弗兰克·奥兹 / 90 分钟 / 片名 / 喜剧 / 编剧 / 英语 */
/* ------------------------------------------------------------------ */

const DOUBAN_COUNTRIES = new Set(('中国 中国大陆 中国香港 中国台湾 香港 台湾 澳门 美国 英国 法国 德国 西德 东德 意大利 日本 韩国 朝鲜 加拿大 澳大利亚 新西兰 西班牙 葡萄牙 希腊 俄罗斯 苏联 波兰 捷克 捷克斯洛伐克 斯洛伐克 匈牙利 罗马尼亚 保加利亚 南斯拉夫 塞尔维亚 克罗地亚 斯洛文尼亚 波黑 黑山 北马其顿 阿尔巴尼亚 乌克兰 白俄罗斯 立陶宛 拉脱维亚 爱沙尼亚 芬兰 瑞典 挪威 丹麦 冰岛 荷兰 比利时 卢森堡 瑞士 奥地利 爱尔兰 土耳其 以色列 伊朗 伊拉克 叙利亚 黎巴嫩 约旦 沙特阿拉伯 卡塔尔 阿联酋 科威特 巴林 也门 阿曼 埃及 摩洛哥 突尼斯 阿尔及利亚 南非 尼日利亚 肯尼亚 埃塞俄比亚 塞内加尔 加纳 科特迪瓦 马里 几内亚 喀麦隆 布基纳法索 乍得 刚果 卢旺达 乌干达 津巴布韦 莫桑比克 纳米比亚 博茨瓦纳 坦桑尼亚 索马里 苏丹 利比亚 印度 巴基斯坦 孟加拉国 孟加拉 斯里兰卡 尼泊尔 不丹 马尔代夫 泰国 越南 柬埔寨 老挝 缅甸 菲律宾 马来西亚 新加坡 印度尼西亚 文莱 蒙古 哈萨克斯坦 乌兹别克斯坦 吉尔吉斯斯坦 塔吉克斯坦 土库曼斯坦 格鲁吉亚 亚美尼亚 阿塞拜疆 阿富汗 墨西哥 巴西 阿根廷 智利 哥伦比亚 秘鲁 委内瑞拉 乌拉圭 巴拉圭 玻利维亚 厄瓜多尔 古巴 多米尼加 危地马拉 哥斯达黎加 巴拿马 波多黎各 塞浦路斯 马耳他 摩尔多瓦 法罗群岛 格陵兰 斐济 巴布亚新几内亚 科索沃 巴勒斯坦 摩纳哥 安道尔 圣马力诺 列支敦士登 梵蒂冈').split(/\s+/));

const DOUBAN_GENRES = new Set(('剧情 喜剧 动作 爱情 科幻 动画 悬疑 惊悚 恐怖 犯罪 同性 音乐 歌舞 历史 战争 传记 冒险 奇幻 武侠 古装 家庭 儿童 运动 纪录片 真人秀 脱口秀 情色 黑色电影 短片 灾难 西部 荒诞 戏曲 舞台艺术 音乐剧 剧情片 喜剧片 科幻片 动作片 爱情片 悬疑片 惊悚片 恐怖片 犯罪片 动画片 纪录片 真人秀 枪战 武侠 古装 鬼怪 冒险 儿童 家庭 历史 传记 运动 战争 歌舞 音乐 同性 情色 黑色电影').split(/\s+/));

function parseFilmInfo(raw, title = '') {
  const s = String(raw || '').trim();
  if (!s) return {};
  const parts = s.split(/\s*\/\s*/).map((x) => x.trim()).filter(Boolean);
  if (!parts.length) return {};

  // 年份：前 3 段里第一个 4 位年份
  let year = null;
  for (const p of parts.slice(0, 4)) {
    const m = p.match(/^((18|19|20)\d{2})([-.](\d{1,2})([-.](\d{1,2}))?)?/);
    if (m) { year = Number(m[1]); break; }
  }

  // 国家 / 地区：最长连续段
  let cStart = -1; let cEnd = -1;
  for (let i = 0; i < parts.length; i += 1) {
    if (DOUBAN_COUNTRIES.has(parts[i])) {
      let j = i;
      while (j + 1 < parts.length && DOUBAN_COUNTRIES.has(parts[j + 1])) j += 1;
      if (j - i >= cEnd - cStart) { cStart = i; cEnd = j; }
      i = j;
    }
  }
  const country = cStart >= 0 ? parts.slice(cStart, cEnd + 1).join(' / ') : '';

  // 类型：最长连续段（单个类型也要命中）
  let gStart = -1; let gEnd = -1;
  for (let i = 0; i < parts.length; i += 1) {
    if (DOUBAN_GENRES.has(parts[i])) {
      let j = i;
      while (j + 1 < parts.length && DOUBAN_GENRES.has(parts[j + 1])) j += 1;
      if (j - i >= gEnd - gStart) { gStart = i; gEnd = j; }
      i = j;
    }
  }
  const genres = gStart >= 0 ? parts.slice(gStart, gEnd + 1) : [];

  // 时长：第一个形如「90 分钟 / 122分钟(中国大陆) / USA: 163 分钟(edited)」的片段
  let durIdx = -1;
  for (let i = 0; i < parts.length; i += 1) {
    if (/(^|:|\s)\d+\s*分钟/.test(parts[i]) || /^\d+\s*分钟/.test(parts[i])) { durIdx = i; break; }
  }

  const isUrlLike = (t) => /^https?:\/\//i.test(t) || /^www\./i.test(t) || /^[\w-]+(\.[\w-]+)+(\/.*)?$/i.test(t) || /^[a-z0-9_]+$/i.test(t);
  const normForTitle = (s) => String(s || '').replace(/[\s:：·・\-—,，.。!！?？'"“”()（）《》〈〉\/]/g, '').toLowerCase();
  const titleLike = (t) => {
    if (!t) return true;
    const nt = normForTitle(title);
    const tt = normForTitle(t);
    if (!nt || !tt) return false;
    return nt === tt || nt.includes(tt) || tt.includes(nt);
  };

  let creator = '';
  if (durIdx > 0) {
    const segStart = (cEnd >= 0 && cEnd < durIdx) ? cEnd + 1 : Math.max(1, durIdx - 4);
    const cands = [];
    for (let i = segStart; i < durIdx; i += 1) {
      const t = parts[i];
      if (!t) continue;
      if (DOUBAN_COUNTRIES.has(t) || DOUBAN_GENRES.has(t)) continue;
      if (isUrlLike(t) || titleLike(t) || /^\d/.test(t) || t.length > 30) continue;
      cands.push(t);
    }
    if (!cands.length && durIdx > 1) {
      const t = parts[durIdx - 1];
      if (t && !DOUBAN_COUNTRIES.has(t) && !DOUBAN_GENRES.has(t) && !isUrlLike(t) && !titleLike(t) && !/^\d/.test(t)) cands.push(t);
    }
    if (cands.length <= 3) creator = cands.join(' / ');
    else creator = `${cands.slice(0, 2).join(' / ')} 等`;
  }
  return { year, creator, country, genres };
}

function normHeader(h) {
  return String(h || '').toLowerCase().replace(/[\s_\-（）()：:]/g, '');
}

function autoMapping(headers, kind, sampleRows) {
  const mapping = {};
  const used = new Set();
  const normHeaders = headers.map((h) => ({ h, n: normHeader(h) }));
  FIELD_DEFS.forEach((def) => {
    const aliasList = def.aliases.map(normHeader);
    let hit = normHeaders.find(({ h, n }) => aliasList.includes(n) && !used.has(h));
    if (!hit && def.key === 'personal_rating') {
      // 只有「评分」一列时：看取值判断是个人的 5 星制还是豆瓣 10 分制
      hit = normHeaders.find(({ h, n }) => n === '评分' && !used.has(h));
    }
    if (!hit && def.key === 'creator' && kind === 'book') {
      hit = normHeaders.find(({ h, n }) => ['作者', 'author', 'creator'].map(normHeader).includes(n) && !used.has(h));
    }
    if (hit) { mapping[def.key] = hit.h; used.add(hit.h); }
  });
  // 只有一列「评分」时判断归属
  if (mapping.personal_rating && !mapping.platform_rating) {
    const vals = sampleRows.map((r) => parseFloat(r[mapping.personal_rating])).filter((n) => Number.isFinite(n));
    const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
    const hasExplicitPersonal = /我的|个人|用户|my|personal/i.test(mapping.personal_rating);
    if (!hasExplicitPersonal && vals.length && avg > 5.2) {
      mapping.platform_rating = mapping.personal_rating;
      delete mapping.personal_rating;
    }
  }
  // 标题兜底：第一列
  if (!mapping.title && headers.length) mapping.title = headers[0];
  return mapping;
}

/* ------------------------------------------------------------------ */
/* 行规范化                                                            */
/* ------------------------------------------------------------------ */

function parseStatus(raw, kind) {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return '';
  const filmMap = {
    watched: ['看过', '看过了', '已看', '看完', '看过这部电影', 'watched', 'seen', 'done'],
    want_to_watch: ['想看', '想看这部电影', '待看', 'want_to_watch', 'want', 'wish', 'plan'],
    watching: ['在看', '正在看', '看剧中', 'watching'],
    paused: ['搁置', '弃剧', '弃', '暂停', 'paused', 'on hold', 'on_hold', 'hold'],
    read: ['读过', '读完', '已读', 'read', 'done'],
    want_to_read: ['想读', '想读这本书', '待读', 'want_to_read', 'wish'],
    reading: ['在读', '正在读', 'reading'],
  };
  let found = '';
  // 先找完全匹配，再做包含匹配（避免「想看」被「看过」之类的短词误伤）
  Object.keys(filmMap).some((key) => {
    if (filmMap[key].some((w) => s === w)) { found = key; return true; }
    return false;
  });
  if (!found) {
    Object.keys(filmMap).some((key) => {
      if (filmMap[key].some((w) => s.includes(w))) { found = key; return true; }
      return false;
    });
  }
  if (!found) return '';
  if (kind === 'book') {
    if (found === 'watched') return 'read';
    if (found === 'want_to_watch') return 'want_to_read';
    if (found === 'watching') return 'reading';
  } else {
    if (found === 'read') return 'watched';
    if (found === 'want_to_read') return 'want_to_watch';
    if (found === 'reading') return 'watching';
  }
  return found;
}

function parseYear(raw) {
  const m = String(raw || '').match(/(1[5-9]\d{2}|20\d{2}|21\d{2})/);
  return m ? Number(m[1]) : null;
}

function parseRating(raw, max) {
  const s = String(raw || '').trim();
  if (!s) return null;
  const n = parseFloat(s.replace(/[^\d.]/g, ''));
  if (!Number.isFinite(n) || n <= 0) return null;
  let v = n;
  if (max === 5) {
    if (v > 5 && v <= 10) v = v / 2;
    if (v > 5) return null;
    v = Math.round(v * 2) / 2; // 0.5 星步进
    return Math.min(5, Math.max(0.5, v));
  }
  if (v <= 5) v = v * 2; // 5 分制 → 10 分制
  return Math.min(10, Math.max(0, Math.round(v * 10) / 10));
}

function cleanUrl(raw) {
  let s = String(raw || '').trim();
  if (!s) return '';
  if (s.startsWith('//')) s = `https:${s}`;
  if (s.startsWith('/')) s = `https://www.douban.com${s}`;
  if (!/^https?:\/\//i.test(s)) {
    // 有些导出只写了链接文字
    return '';
  }
  return s;
}

function normalizeRows(rowObjects, mapping, kind) {
  const get = (row, key) => (mapping[key] && row[mapping[key]] != null ? String(row[mapping[key]]).trim() : '');
  return rowObjects.map((row) => {
    const doubanUrl = cleanUrl(get(row, 'douban_url'));
    let doubanId = get(row, 'douban_id').replace(/\D/g, '');
    if (!doubanId && doubanUrl) {
      const m = doubanUrl.match(/(?:subject|movie|book)\/(\d+)/);
      if (m) doubanId = m[1];
    }
    const title = get(row, 'title').replace(/^《|》$/g, '').trim();
    const creatorRaw = get(row, 'creator');
    let creator = kind === 'film' ? creatorRaw.split(/\s*\/\s*/)[0] || creatorRaw : creatorRaw;
    let country = kind === 'film' ? get(row, 'country_or_region') : '';
    let year = parseYear(get(row, 'year'));
    // 豆瓣的「标签」列用空格分隔多个标签（如「失忆 结构 推理」），「类型」列用 / 分隔，分别处理
    const genreHeader = mapping.genres || '';
    const rawGenres = get(row, 'genres');
    let genres = /标签|tags/i.test(genreHeader)
      ? rawGenres.split(/[\s,，;；|｜\/、]+/).map((g) => g.trim()).filter((g) => g && !/^\d+$/.test(g))
      : toList(rawGenres);
    genres = genres.map((g) => g.replace(/^#/, '').trim()).filter(Boolean);

    // 纳豆 / 豆瓣档案格式：「影片信息」是一整串「上映日期 / 主演 / 国家 / 导演 / 时长 / 片名 / 类型 / 编剧 / 语言」
    // 自动拆出年份、导演、国家地区与类型（仅在对应列没有值时补充）
    let infoRaw = '';
    if (kind === 'film' && mapping.info) {
      infoRaw = get(row, 'info') || (row[mapping.info] != null ? String(row[mapping.info]).trim() : '');
      if (infoRaw) {
        const p = parseFilmInfo(infoRaw, title);
        if (!year && p.year) year = p.year;
        if (!creator && p.creator) creator = p.creator;
        if (!country && p.country) country = p.country;
        if (p.genres && p.genres.length) {
          const seen = new Set(genres);
          p.genres.forEach((g) => { if (!seen.has(g)) { genres.push(g); seen.add(g); } });
        }
      }
    }

    // 原始字段：保留非空原始列（已解析的影片信息、已单独保存的映射列除外，避免归档体积膨胀）
    const raw = {};
    Object.keys(row).forEach((k) => {
      const v = row[k];
      if (v == null || v === '') return;
      if (mapping.info && k === mapping.info) return;
      if (mapping.review && k === mapping.review) return;
      raw[k] = v;
    });

    return {
      title,
      original_title: get(row, 'original_title'),
      year,
      creator,
      country_or_region: kind === 'film' ? country : '',
      publisher: kind === 'book' ? (get(row, 'publisher') || get(row, 'country_or_region')) : '',
      genres,
      cover_url: cleanUrl(get(row, 'cover_url')),
      platform_rating: parseRating(get(row, 'platform_rating'), 10),
      personal_rating: parseRating(get(row, 'personal_rating'), 5),
      status: parseStatus(get(row, 'status'), kind),
      marked_at: normalizeDate(get(row, 'marked_at')),
      finished_at: normalizeDate(get(row, 'finished_at')),
      review: get(row, 'review'),
      private_note: get(row, 'private_note'),
      description: get(row, 'description'),
      douban_id: doubanId,
      douban_url: doubanUrl,
      isbn: kind === 'book' ? get(row, 'isbn') : '',
      raw: Object.keys(raw).length ? raw : null,
      info_raw: infoRaw || undefined,
    };
  });
}

/* ------------------------------------------------------------------ */
/* 导入器 UI                                                           */
/* ------------------------------------------------------------------ */

export function openImporter({ kind: initialKind = 'film' } = {}) {
  let kind = initialKind === 'book' ? 'book' : 'film';
  let step = 1;
  let parsed = null; // { headers, rowObjects, fileName, format }
  let mapping = {};
  let report = null;
  let pasteText = '';
  let parseError = '';
  let fileName = '';

  let ref = null;

  const fieldsForKind = () => FIELD_DEFS.filter((f) => (kind === 'book' ? !['info'].includes(f.key) : !['publisher', 'isbn'].includes(f.key)));

  const stepsHTML = () => `<div class="import-steps">
    <span class="import-step ${step === 1 ? 'on' : step > 1 ? 'done' : ''}"><i>${step > 1 ? '✓' : '1'}</i>选择文件</span>
    <span class="muted">→</span>
    <span class="import-step ${step === 2 ? 'on' : step > 2 ? 'done' : ''}"><i>${step > 2 ? '✓' : '2'}</i>预览与字段映射</span>
    <span class="muted">→</span>
    <span class="import-step ${step === 3 ? 'on' : ''}"><i>3</i>导入报告</span>
  </div>`;

  const step1HTML = () => `
    ${stepsHTML()}
    <div class="field">
      <span class="field-label">导入到</span>
      <div class="seg" id="imp-kind" style="align-self:flex-start">
        <button type="button" data-kind="film" class="${kind === 'film' ? 'active' : ''}">${icon('film', 15)} 电影（看过 / 想看）</button>
        <button type="button" data-kind="book" class="${kind === 'book' ? 'active' : ''}">${icon('book', 15)} 书籍（读过 / 想读）</button>
      </div>
    </div>
    <label class="import-drop" for="imp-file">
      ${icon('upload', 24)}
      <b>选择豆瓣导出文件（CSV 或 JSON）</b>
      <span>支持常见豆瓣导出工具生成的文件；也可用下面的粘贴方式</span>
      <input type="file" id="imp-file" accept=".csv,.json,.txt,text/csv,application/json">
    </label>
    ${fileName ? `<p class="hint" style="font-size:12px;color:var(--sage)">已选择：${esc(fileName)}</p>` : ''}
    <div class="field">
      <label for="imp-paste">或者直接粘贴 CSV / JSON 内容</label>
      <textarea class="textarea import-textarea" id="imp-paste" placeholder="标题,原名,年份,导演,类型,国家/地区,我的评分,豆瓣评分,状态,日期,短评…&#10;记忆碎片,Memento,2000,克里斯托弗·诺兰,悬疑,美国,5,8.7,看过,2020-03-15,很好看">${esc(pasteText)}</textarea>
      <span class="hint">CSV 需要第一行是表头；JSON 可以是数组，或 { "list": [...] } 这类结构。文件编码支持 UTF-8 与 GBK。</span>
    </div>
    ${parseError ? `<p class="hint" style="font-size:12px;color:var(--red-deep)">${esc(parseError)}</p>` : ''}
    <details class="ai-config">
      <summary>关于豆瓣导入，你需要知道的<span class="chev">${icon('chevron', 16)}</span></summary>
      <div class="ai-config-body">
        <div class="notice">
          本功能只读取你<b>自己导出的文件</b>，不会也无需登录你的豆瓣账号、不需要密码或 Cookie，也不会在后台抓取豆瓣。<br>
          豆瓣没有面向个人的稳定导出接口，所以这里不做「实时同步」：你更新了豆瓣记录后，重新导出并再导入一次即可，同一条目（按豆瓣 ID 或 标题+年份）只会更新变化项，不会产生重复。<br>
          豆瓣评分（10 分制）与「我的评分」（5 星制）会严格分开保存；短评、日期、状态按文件里实际有的字段导入，没有的字段不会编造。
        </div>
      </div>
    </details>
  `;

  const step2HTML = () => {
    if (!parsed) return step1HTML();
    const sample = parsed.rowObjects.slice(0, 4);
    const normalized = normalizeRows(parsed.rowObjects, mapping, kind);
    const validTitles = normalized.filter((r) => r.title).length;
    let dup = 0;
    const dupSeen = new Set();
    normalized.forEach((r) => {
      if (!r.title) return;
      const existing = findDuplicate(kind, { title: r.title, year: r.year, creator: r.creator, douban_id: r.douban_id });
      const key = `${r.douban_id || r.title}|${r.year || ''}`;
      if (existing || dupSeen.has(key)) dup += 1;
      dupSeen.add(key);
    });
    const previewFields = ['title', 'original_title', 'year', 'creator', 'country_or_region', 'genres', 'platform_rating', 'personal_rating', 'status', 'marked_at', 'review'];
    const mapRows = fieldsForKind().map((def) => `
      <div class="import-map-row">
        <label for="map-${def.key}">${esc(def.label)}${def.required ? ' *' : ''}</label>
        <select class="select" id="map-${def.key}" data-map="${def.key}">
          <option value="">— 不导入 —</option>
          ${parsed.headers.map((h) => `<option value="${esc(h)}"${mapping[def.key] === h ? ' selected' : ''}>${esc(h)}</option>`).join('')}
        </select>
      </div>`).join('');

    return `
      ${stepsHTML()}
      <div class="import-summary">
        <div class="import-stat"><b>${parsed.rowObjects.length}</b><span>文件里的记录总数（${parsed.format.toUpperCase()}）</span></div>
        <div class="import-stat"><b>${validTitles}</b><span>能识别出标题的行</span></div>
        <div class="import-stat"><b>${dup}</b><span>与现有收藏重复或文件内重复（将只更新变化项）</span></div>
        <div class="import-stat"><b>${parsed.rowObjects.length - validTitles}</b><span>缺少标题的行（导入时跳过并计入失败）</span></div>
      </div>
      <div class="field">
        <span class="field-label">字段对应 <span>已自动识别，可手动调整</span></span>
        <div class="import-mapping">${mapRows}</div>
      </div>
      <div class="field">
        <span class="field-label">映射后的预览（前 ${sample.length} 行）</span>
        <div class="preview-table-wrap"><table class="preview-table">
          <thead><tr>${previewFields.map((k) => `<th>${esc(FIELD_DEFS.find((f) => f.key === k).label)}</th>`).join('')}</tr></thead>
          <tbody>${normalized.slice(0, 4).map((r) => `<tr>${previewFields.map((k) => {
            let val = Array.isArray(r[k]) ? r[k].join(' / ') : (r[k] == null ? '' : r[k]);
            if (k === 'status' && val) {
              let label = val;
              Object.values(STATUS_META).some((list) => { const hit = list.find((x) => x.key === val); if (hit) { label = hit.label; return true; } return false; });
              val = label;
            }
            return `<td>${esc(val)}</td>`;
          }).join('')}</tr>`).join('')}</tbody>
        </table></div>
        <span class="hint">确认无误后点右下角「开始导入」。导入前不会修改任何现有数据。</span>
      </div>
    `;
  };

  const step3HTML = () => {
    const r = report || { total: 0, added: 0, updated: 0, skipped: 0, failed: 0, failures: [] };
    return `
      ${stepsHTML()}
      <div class="import-report">
        <div class="import-summary">
          <div class="import-stat"><b>${r.added}</b><span>新增条目</span></div>
          <div class="import-stat"><b>${r.updated}</b><span>更新了已有条目</span></div>
          <div class="import-stat"><b>${r.skipped}</b><span>没有变化，已跳过</span></div>
          <div class="import-stat"><b>${r.failed}</b><span>失败 / 跳过（缺标题等）</span></div>
        </div>
        ${r.failures && r.failures.length ? `<details class="ai-config"><summary>查看失败明细（${r.failures.length} 条）<span class="chev">${icon('chevron', 16)}</span></summary><div class="ai-config-body"><div class="import-report">${r.failures.slice(0, 100).map((f) => `<div class="report-fail">${esc(f)}</div>`).join('')}${r.failures.length > 100 ? `<div class="report-fail">……另有 ${r.failures.length - 100} 条未展开</div>` : ''}</div></div></details>` : ''}
        <div class="notice" style="font-size:12px;color:var(--ink-2);line-height:1.75;background:var(--paper);border:1px solid var(--line-2);border-radius:8px;padding:10px 12px">
          <b>导入完成，数据已保存到当前浏览器。</b><br>
          · 新增的条目状态默认为「${kind === 'book' ? '想读' : '想看'}」，除非文件里写明了状态。<br>
          · 再次导入同一个文件不会产生重复记录：只会更新有变化的字段。<br>
          · 现在可以去「收藏」里检查、修正评分和封面；有不对的地方可以直接点开条目编辑或删除。
        </div>
      </div>
    `;
  };

  const footHTML = () => {
    if (step === 1) {
      return `<button type="button" class="btn btn-ghost foot-left" data-act="template">下载 CSV 示例</button>
        <button type="button" class="btn btn-line" data-act="close">取消</button>
        <button type="button" class="btn btn-primary" data-act="parse">${icon('arrow', 15)} 解析并预览</button>`;
    }
    if (step === 2) {
      return `<button type="button" class="btn btn-line foot-left" data-act="back">← 重新选择文件</button>
        <button type="button" class="btn btn-primary" data-act="import">确认导入 ${parsed ? parsed.rowObjects.length : 0} 条记录</button>`;
    }
    return `<button type="button" class="btn btn-line foot-left" data-act="again">再导入一份</button>
      <button type="button" class="btn btn-primary" data-act="close">完成</button>`;
  };

  const paint = (modal) => {
    modal.querySelector('.modal-body').innerHTML = step === 1 ? step1HTML() : step === 2 ? step2HTML() : step3HTML();
    modal.querySelector('.modal-foot').innerHTML = footHTML();
  };

  const doParse = async (modal) => {
    parseError = '';
    const ta = modal.querySelector('#imp-paste');
    if (ta) pasteText = ta.value;
    if (!pasteText.trim()) {
      parseError = '还没有文件内容：请选择文件，或把 CSV / JSON 粘贴到上面的输入框。';
      paint(modal);
      return;
    }
    try {
      parsed = parseInput(pasteText, fileName || '粘贴的内容');
      if (!parsed.rowObjects.length) throw new Error('文件里没有可导入的记录行');
      mapping = autoMapping(parsed.headers, kind, parsed.rowObjects.slice(0, 5));
      step = 2;
      paint(modal);
    } catch (err) {
      parseError = err && err.message ? err.message : '解析失败';
      paint(modal);
    }
  };

  ref = openModal({
    title: '导入豆瓣记录',
    sub: 'CSV / JSON · 预览、去重、导入报告（仅读取你自行导出的文件）',
    body: '',
    foot: '',
    size: 'modal-xl',
    staticOverlay: true,
    onMount: ({ modal, close }) => {
      paint(modal);
      modal.addEventListener('change', async (e) => {
        if (e.target.id === 'imp-file') {
          const file = e.target.files && e.target.files[0];
          if (!file) return;
          try {
            if (file.size > 30 * 1024 * 1024) throw new Error('文件超过 30MB，建议先拆分后再导入');
            const buf = await file.arrayBuffer();
            pasteText = decodeBuffer(buf);
            fileName = file.name;
            parseError = '';
            const ta = modal.querySelector('#imp-paste');
            if (ta) ta.value = pasteText;
            toast(`已读取 ${file.name}，点「解析并预览」继续`);
          } catch (err) {
            parseError = err && err.message ? `读取文件失败：${err.message}` : '读取文件失败';
            paint(modal);
          }
          return;
        }
        const sel = e.target.closest('select[data-map]');
        if (sel) {
          // 同一个列被选给两个字段时，把旧的清掉
          const key = sel.dataset.map;
          if (sel.value) {
            Object.keys(mapping).forEach((k) => { if (k !== key && mapping[k] === sel.value) delete mapping[k]; });
            mapping[key] = sel.value;
          } else {
            delete mapping[key];
          }
          paint(modal);
        }
      });
      modal.addEventListener('click', (e) => {
        const kindBtn = e.target.closest('#imp-kind button[data-kind]');
        if (kindBtn && kindBtn.dataset.kind !== kind) {
          kind = kindBtn.dataset.kind;
          if (parsed) mapping = autoMapping(parsed.headers, kind, parsed.rowObjects.slice(0, 5));
          paint(modal);
          return;
        }
        const btn = e.target.closest('[data-act]');
        if (!btn) return;
        const act = btn.dataset.act;
        if (act === 'close') { close(); return; }
        if (act === 'parse') { doParse(modal); return; }
        if (act === 'back') { step = 1; parseError = ''; paint(modal); return; }
        if (act === 'again') { step = 1; parsed = null; mapping = {}; report = null; pasteText = ''; fileName = ''; parseError = ''; paint(modal); return; }
        if (act === 'template') {
          const headers = kind === 'book'
            ? ['书名', '原作名', '作者', '出版年份', '出版社', '类型', '我的评分', '豆瓣评分', '阅读状态', '标记日期', '读完日期', '短评', '私人笔记', '封面链接', 'ISBN', '豆瓣链接']
            : ['标题', '原名', '年份', '导演', '国家/地区', '类型', '我的评分', '豆瓣评分', '观看状态', '标记日期', '看完日期', '短评', '私人笔记', '封面链接', '豆瓣链接'];
          const csv = `\uFEFF${headers.join(',')}\r\n`;
          const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
          const a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = kind === 'book' ? 'little-universe-读书-模板.csv' : 'little-universe-电影-模板.csv';
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(a.href), 2000);
          return;
        }
        if (act === 'import') {
          if (!parsed) return;
          const rows = normalizeRows(parsed.rowObjects, mapping, kind);
          report = bulkImport(kind, rows, fileName || parsed.fileName || '粘贴的内容');
          step = 3;
          paint(modal);
          toast(`导入完成：新增 ${report.added}，更新 ${report.updated}`, { icon: 'check' });
        }
      });
    },
  });
  return ref;
}
