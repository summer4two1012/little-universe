// Little Universe · 预设数据：初始样例、记录类型、探索主题、检索词表

export const JOURNAL_TYPES = [
  { key: 'review', label: '短评', seal: '评', color: 'red', hint: '刚看完 / 读完 / 玩过的东西，两三句感受' },
  { key: 'thought', label: '想法', seal: '想', color: 'red', hint: '脑子里冒出来的一句话' },
  { key: 'observation', label: '观察', seal: '察', color: 'mustard', hint: '今天注意到的一个细节' },
  { key: 'quote', label: '句子', seal: '句', color: 'sage', hint: '书里、台词里、别人说过的一句话' },
  { key: 'moment', label: '瞬间', seal: '瞬', color: 'blue', hint: '一个想留住的片刻' },
  { key: 'link', label: '链接', seal: '链', color: 'plum', hint: '一篇想回看的文章或资料' },
];

export const JOURNAL_TYPE_MAP = Object.fromEntries(JOURNAL_TYPES.map((t) => [t.key, t]));

/** 短评随手记的「这是什么」分类（录入只有 书 / 电影 / 游戏；「其他」仅用于兼容旧数据） */
export const REVIEW_KINDS = [
  { key: 'film', label: '电影', seal: '影', color: 'red' },
  { key: 'book', label: '书', seal: '书', color: 'blue' },
  { key: 'game', label: '游戏', seal: '游', color: 'sage' },
];
export const REVIEW_KIND_MAP = {
  ...Object.fromEntries(REVIEW_KINDS.map((k) => [k.key, k])),
  other: { key: 'other', label: '其他', seal: '他', color: 'mustard' },
};

export const STATUS_META = {
  film: [
    { key: 'watched', label: '看过' },
    { key: 'want_to_watch', label: '想看' },
    { key: 'watching', label: '在看' },
    { key: 'paused', label: '搁置' },
  ],
  book: [
    { key: 'read', label: '读过' },
    { key: 'want_to_read', label: '想读' },
    { key: 'reading', label: '在读' },
    { key: 'paused', label: '搁置' },
  ],
  game: [
    { key: 'played', label: '玩过' },
    { key: 'want_to_play', label: '想玩' },
    { key: 'playing', label: '在玩' },
    { key: 'paused', label: '搁置' },
  ],
};

/** 内容类型 → 状态表（未知类型按电影处理） */
export function statusMetaFor(kind) {
  return STATUS_META[kind] || STATUS_META.film;
}

export function statusLabel(kind, status) {
  const list = statusMetaFor(kind);
  const hit = list.find((s) => s.key === status);
  if (hit) return hit.label;
  // 兼容异常值
  const global = {
    watched: '看过', want_to_watch: '想看', watching: '在看',
    read: '读过', want_to_read: '想读', reading: '在读',
    played: '玩过', want_to_play: '想玩', playing: '在玩',
    paused: '搁置',
  };
  return global[status] || status || '未标记';
}

export function defaultStatus(kind) {
  if (kind === 'book') return 'want_to_read';
  if (kind === 'game') return 'want_to_play';
  return 'want_to_watch';
}

/** 看完 / 读完 / 玩过 之后的状态码 */
export function doneStatus(kind) {
  if (kind === 'book') return 'read';
  if (kind === 'game') return 'played';
  return 'watched';
}

export const COVER_PALETTE = [
  { bg: '#D9A035', fg: '#231F1A' },
  { bg: '#728468', fg: '#FBF4E6' },
  { bg: '#5E7C8E', fg: '#FBF4E6' },
  { bg: '#C4442C', fg: '#FBF4E6' },
  { bg: '#E4D6BE', fg: '#231F1A' },
  { bg: '#7B4B5A', fg: '#FBF4E6' },
  { bg: '#D8C29B', fg: '#463D33' },
  { bg: '#B65A3C', fg: '#FBF4E6' },
];

/* 初始样例：用户特别提到的 9 部影片（不是完整豆瓣数据，界面上均标注「初始样例」） */
export const SAMPLE_FILMS = [
  {
    key: 'Memento', title: '记忆碎片', original_title: 'Memento', year: 2000,
    creator: '克里斯托弗·诺兰', country_or_region: '美国', genres: ['剧情', '悬疑', '惊悚'],
    cover_url: 'posters/Memento.jpg',
    description: '一个失去短期记忆能力的男人，靠纹身、拍立得和纸条追查妻子的凶手。',
  },
  {
    key: 'BladeRunner', title: '银翼杀手', original_title: 'Blade Runner', year: 1982,
    creator: '雷德利·斯科特', country_or_region: '美国', genres: ['科幻', '惊悚', '剧情'],
    cover_url: 'posters/BladeRunner.jpg',
    description: '在阴雨与霓虹交织的未来洛杉矶，一名银翼杀手追捕复制人，也开始怀疑人的定义。',
  },
  {
    key: 'GrandBudapest', title: '布达佩斯大饭店', original_title: 'The Grand Budapest Hotel', year: 2014,
    creator: '韦斯·安德森', country_or_region: '美国 / 德国', genres: ['剧情', '喜剧', '冒险'],
    cover_url: 'posters/GrandBudapest.jpg',
    description: '一座粉色大饭店的传奇门童，串起旧欧洲的优雅、荒诞与消逝。',
  },
  {
    key: 'Whiplash', title: '爆裂鼓手', original_title: 'Whiplash', year: 2014,
    creator: '达米恩·查泽雷', country_or_region: '美国', genres: ['剧情', '音乐'],
    cover_url: 'posters/Whiplash.jpg',
    description: '一个想成为顶尖爵士鼓手的少年，遇上一位以摧毁为教学方式的严师。',
  },
  {
    key: 'Requiem', title: '梦之安魂曲', original_title: 'Requiem for a Dream', year: 2000,
    creator: '达伦·阿伦诺夫斯基', country_or_region: '美国', genres: ['剧情'],
    cover_url: 'posters/Requiem.jpg',
    description: '四个被欲望与成瘾裹挟的人，在夏天里一步步走向各自的幻觉与崩塌。',
  },
  {
    key: 'LustCaution', title: '色，戒', original_title: 'Lust, Caution', year: 2007,
    creator: '李安', country_or_region: '中国台湾 / 中国大陆 / 美国', genres: ['剧情', '爱情'],
    cover_url: 'posters/LustCaution.jpg',
    description: '战时的香港与上海，一场以身体和情感为武器的刺杀行动，最终输给了片刻的心动。',
  },
  {
    key: 'Cube', title: '心慌方', original_title: 'Cube', year: 1997,
    creator: '文森佐·纳塔利', country_or_region: '加拿大', genres: ['科幻', '悬疑', '惊悚'],
    cover_url: 'posters/Cube.jpg',
    description: '六个陌生人醒来时身陷由无数机关房间组成的立方体迷宮，必须找出规律才能出去。',
  },
  {
    key: 'RedLantern', title: '大红灯笼高高挂', original_title: 'Raise the Red Lantern', year: 1991,
    creator: '张艺谋', country_or_region: '中国大陆 / 中国台湾', genres: ['剧情'],
    cover_url: 'posters/RedLantern.jpg',
    description: '深宅大院里，红灯笼点在哪一房，就决定了谁的荣宠与命运。',
  },
  {
    key: 'SomeLikeItHot', title: '热情似火', original_title: 'Some Like It Hot', year: 1959,
    creator: '比利·怀尔德', country_or_region: '美国', genres: ['喜剧', '爱情', '犯罪'],
    cover_url: 'posters/SomeLikeItHot.jpg',
    description: '两名乐手目睹黑帮枪杀后男扮女装混入女子乐团，在火车与酒店里闹出一连串误会。',
  },
];

export const SAMPLE_COLLECTIONS = [
  {
    title: '记忆与身份',
    description: '当记忆不再可靠，人靠什么确认自己是谁？从两部关于「记忆」的电影开始。',
    films: ['Memento', 'BladeRunner'],
    tint: '#F3DFD6',
  },
  {
    title: '表演的艺术',
    description: '鼓手、演员与伪装者：关于身体、节奏与舞台上的自我。',
    films: ['Whiplash', 'SomeLikeItHot', 'LustCaution'],
    tint: '#EBDDE1',
  },
  {
    title: '城市作为角色',
    description: '大饭店、深宅大院与封闭迷宮——空间如何成为故事真正的主角。',
    films: ['GrandBudapest', 'RedLantern', 'Cube'],
    tint: '#DCE6EA',
  },
];

export const THEMES = [
  {
    id: 'memory-identity',
    no: '01',
    title: '电影与身份',
    en: 'Memory & Identity',
    desc: '记忆、自我、成长与身份——我们如何用故事确认自己是谁。',
    questions: [
      '哪部电影让你第一次意识到「记忆并不完全可信」？',
      '你收藏里的主角，是在寻找过去，还是在重新发明自己？',
      '有没有一个角色，让你想起某个阶段的自己？',
    ],
    keywords: ['记忆', '身份', '自我', '成长', '梦', '时间', '过去', '遗忘', '孤独', '存在', '碎片', '复制人', '定义'],
    bg: '#F3DFD6', fg: '#9C3220', tint: '#C4442C',
  },
  {
    id: 'cross-culture',
    no: '02',
    title: '跨文化观察',
    en: 'Cross-Cultural Notes',
    desc: '不同文化里的日常细节——礼节、餐桌、家庭与城市节奏。',
    questions: [
      '有哪些作品让你注意到「原来别人是这样生活的」？',
      '你手记里记下过哪些和异乡有关的细节？',
      '同一种情感，在不同文化里会怎样被表达？',
    ],
    keywords: ['文化', '日常', '习俗', '礼节', '语言', '国家', '东方', '西方', '传统', '家庭', '异乡', '旅行'],
    bg: '#E2E8D8', fg: '#47603D', tint: '#728468',
  },
  {
    id: 'lines',
    no: '03',
    title: '留下来的句子',
    en: 'Lines That Stay',
    desc: '书、电影台词、歌词，以及某个人说过的一句话。',
    questions: [
      '哪一句话，你隔了很久还会想起？',
      '把这些句子连起来读，它们在说同一件事吗？',
      '有没有一句台词，改变过你对一部作品的看法？',
    ],
    keywords: ['句子', '台词', '引用', '说过', '写下', '一句话', '诗', '对白'],
    bg: '#F5E6C2', fg: '#7E560E', tint: '#D9A035',
  },
  {
    id: 'city-character',
    no: '04',
    title: '城市作为角色',
    en: 'The City as a Character',
    desc: '从电影、文学和艺术观察城市：街道、建筑与生活其中的人。',
    questions: [
      '有哪座城市，在作品里比人物更让你难忘？',
      '你更喜欢开阔的街道，还是封闭的宅院、旅馆、迷宮？',
      '如果把你的收藏画成一张地图，它会是什么样子？',
    ],
    keywords: ['城市', '街道', '建筑', '香港', '上海', '纽约', '巴黎', '东京', '北京', '旅馆', '饭店', '大院', '宅院', '空间', '迷宮', '立方体'],
    bg: '#DCE6EA', fg: '#33505F', tint: '#5E7C8E',
  },
  {
    id: 'performance',
    no: '05',
    title: '表演的艺术',
    en: 'The Art of Performance',
    desc: '演员、导演、表演风格，以及舞台与银幕上的魔力。',
    questions: [
      '谁的表演让你忘记了「这是在演」？',
      '你更被哪种导演风格吸引：克制的，还是浓烈的？',
      '有没有一场戏，让你反复回看？',
    ],
    keywords: ['表演', '演员', '导演', '舞台', '音乐', '舞蹈', '鼓', '喜剧', '魔术', '伪装', '角色'],
    bg: '#EBDDE1', fg: '#5E3342', tint: '#7B4B5A',
  },
  {
    id: 'unexpected',
    no: '06',
    title: '意外的连接',
    en: 'Unexpected Connections',
    desc: '从一个兴趣跳到另一个兴趣——看似无关的两件事，也许有一条暗线。',
    questions: [
      '你最喜欢的导演，和最近常听的音乐之间有什么共同点？',
      '如果要把一部电影和一条手记放在同一页，你会选哪两个？',
      '最近有没有哪个念头，总是反复出现？',
    ],
    keywords: [],
    bg: '#EFE4D0', fg: '#231F1A', tint: '#C4442C',
  },
];

export const THEME_MAP = Object.fromEntries(THEMES.map((t) => [t.id, t]));

/* 本地检索引擎用的主题词表：把口语化的概念扩成相关词（纯规则，不涉及大模型） */
export const CONCEPT_LEXICON = {
  记忆: ['记忆', '遗忘', '过去', '回忆', '碎片', '时间', '梦'],
  身份: ['身份', '自我', '认同', '成长', '我是谁', '复制人'],
  孤独: ['孤独', '寂寞', '独处', '一个人', '疏离', '孤立'],
  城市: ['城市', '街道', '建筑', '空间', '旅馆', '饭店', '大院', '宅院', '香港', '上海', '纽约', '东京', '北京', '巴黎'],
  表演: ['表演', '演员', '导演', '舞台', '音乐', '舞蹈', '鼓', '喜剧', '伪装'],
  文化: ['文化', '国家', '传统', '习俗', '语言', '东方', '西方', '异乡', '旅行'],
  爱情: ['爱情', '爱', '浪漫', '关系', '情感', '心动'],
  家庭: ['家庭', '家人', '父母', '亲人', '孩子'],
  梦境: ['梦', '梦境', '幻觉', '迷幻', '安魂曲'],
  成长: ['成长', '青春', '少年', '长大', '改变'],
  自由: ['自由', '反抗', '逃离', '压迫', '控制'],
  悬疑: ['悬疑', '惊悚', '犯罪', '谋杀', '谜', '迷宮', '推理', '侦探', '探案'],
  时间: ['时间', '过去', '未来', '记忆', '碎片'],
  音乐: ['音乐', '鼓', '爵士', '舞台', '节奏'],
  游戏: ['游戏', '冒险', '独立', '角色扮演', '模拟', '解谜', '互动', '叙事', 'Steam', '通关', '玩过'],
};

export const STOPWORDS = new Set([
  '我', '你', '的', '了', '吗', '呢', '吧', '啊', '是', '在', '有', '和', '与', '及', '或', '就', '都', '也', '很', '还',
  '哪些', '什么', '怎么', '怎样', '如何', '为什么', '有没有', '以前', '曾经', '关于', '有关', '提到', '提到过', '说过',
  '找找', '帮我', '帮忙', '看看', '一下', '一些', '可以', '能不能', '请', '想', '要', '想看', '看过', '读过', '看过哪些',
  '的电影', '电影', '影片', '片子', '书籍', '的书', '书', '作品', '笔记', '手记', '记录', '收藏', '里面', '里', '中',
  '相关', '类似', '推荐', '下一部', '什么好', '统计', '总结', '一下', '多少', '几部', '几本', '几条', '数量', '最', '和',
  '都看过', '读过书', '哪些书', '哪些电影', '怎么', '有没有', '我记得', '记得', '写过', '看到的', '看到过', '遇到过',
]);
