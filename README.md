# Little Universe · 个人文化档案馆

> 一个属于个人的文化档案馆：收藏电影、书籍、灵感、生活片段与探索轨迹，并通过本地检索帮你在它们之间发现联系。

第一版（v1.0.0）是一个 **纯静态、手机优先的响应式网页 / PWA**：没有任何后端与构建步骤，所有数据保存在浏览器本地，可以直接部署到任意 HTTPS 静态托管（GitHub Pages、Netlify、Cloudflare Pages、自己的服务器等）。

**在线访问（GitHub Pages，HTTPS）：** https://summer4two1012.github.io/little-universe/

---

## 一、这一版真实完成了什么

| 模块 | 已实现 |
| --- | --- |
| 首页 | 时间问候语、快速捕捉条（想法 / 观察 / 句子 / 瞬间 / 链接，几秒记一条）、统计票根、最近收藏海报条、最近手记、进行中的专题、随机回看 |
| 收藏 | 电影 / 书籍两个资料库；海报墙与列表两种视图；搜索（标题、原名、导演/作者、类型、短评、笔记）；按状态、年份、类型、国家/地区、导演/作者、最低评分筛选与排序；收藏统计（数量、平均分、评分分布）；添加、编辑、评分（我的 1–5 星）、豆瓣评分（0–10，独立字段）、日期、短评、私人笔记；删除带确认与撤销；同名 / 同豆瓣 ID 查重 |
| 随手记 | 五种类型（想法 / 观察 / 句子 / 瞬间 / 链接）；正文为主、标题选填；日期、标签、关联作品 / 专题；按类型、标签、关键词筛选；按月份时间线展示；编辑、删除（可撤销）；`Ctrl/⌘+Enter` 快速保存 |
| 探索 | 6 个预设灵感主题（电影与身份、跨文化观察、留下来的句子、城市作为角色、表演的艺术、意外的连接），按关键词在本机匹配你的收藏与手记；可一键收成专题；自建专题、增删条目（作品 / 手记 / 新链接）；「意外的连接」随机配对并给出共同点 |
| AI 助手 | **默认是本地检索（明确标注，不是大模型）**：关键词 / 主题词匹配 + 简单统计 + 推荐排序，回答附原文依据可点开核对；**可选**自行填入 OpenAI 兼容接口接入真实模型（需勾选知情同意；只发送本地检索命中的片段） |
| 年度回顾 | 按年份生成个人文化年鉴：年度数量、年度之最、最常出现的导演 / 作者 / 国家 / 类型、最活跃月份、月度分布柱状图、年度收藏拼贴、关键词与标签、年度句子、与上一年对比（有数据时）；复制摘要、系统分享、打印 / 存为 PDF |
| 数据 | 完整 JSON 导出 / 恢复；电影、书籍、随手记 CSV 导出；豆瓣 CSV / JSON 导入（预览、字段映射、去重、导入报告）；移除初始样例；清空全部数据（可撤销） |
| PWA | manifest、192 / 512 图标、apple-touch-icon、Service Worker 离线外壳、iOS 添加到主屏幕 meta |

### 初始样例（不是豆瓣数据）

首次打开会预置 **9 部你特别提到的影片**（《记忆碎片》《银翼杀手》《布达佩斯大饭店》《爆裂鼓手》《梦之安魂曲》《色，戒》《心慌方》《大红灯笼高高挂》《热情似火》）、3 个样例专题，界面均标注「初始样例」。

- 它们**不是**从豆瓣导入的完整数据（你的豆瓣 ID 69202875 的记录并没有被自动抓取或同步）。
- 没有编造观看日期、短评或豆瓣评分；样例影片只设置了「看过 + 5 星」。
- 导入你自己的数据后，可在「设置 → 初始样例数据」里一键移除。

### 明确仍属本地 / 模拟逻辑的部分

- **AI 助手默认不是大模型**：是本地关键词与主题词匹配 + 规则统计，不会真正理解语义；界面顶部始终标注当前模式。
- 「探索」的主题匹配、「意外的连接」、「推荐下一部」都是本地规则，不是大模型推理。
- **没有云端同步**：数据只保存在当前浏览器的 localStorage（key：`little-universe.db.v1`）。
- **没有豆瓣实时同步**：豆瓣没有面向个人的官方导出 API，也不能绕过登录 / 验证码 / 反爬；导入只读取你自行导出的 CSV / JSON 文件。
- 没有图片 / 语音快速收集、没有多用户、没有自动备份。

---

## 二、目录结构

```
little-universe/
├─ index.html                 入口页（中文界面）
├─ manifest.webmanifest       PWA 清单
├─ sw.js                      Service Worker（离线外壳缓存）
├─ serve.mjs                  零依赖本地预览服务器
├─ css/styles.css             设计系统（暖纸色 / 墨色 / 砖红，Playful Editorial + Digital Scrapbook）
├─ js/
│  ├─ app.js                  hash 路由、导航、渲染调度
│  ├─ store.js                数据层：localStorage、CRUD、导入导出、撤销、备份
│  ├─ views.js                跨页面展示片段（封面占位、海报卡、手记卡…）
│  ├─ ui.js                   转义、图标、弹层栈、确认框、toast
│  ├─ data/presets.js         样例数据、主题、状态、检索词表
│  ├─ pages/                  home / library / journal / discover / ai / yearbook
│  └─ features/               content（详情与表单）、importer（豆瓣导入）、settings、local-search
├─ icons/                     icon-192.png / icon-512.png / apple-touch-icon.png
├─ posters/                   9 张样例影片海报（本地，400px 宽）
└─ README.md
```

### 数据模型（`little-universe.db.v1`）

- `contents`（作品元数据）：`id, content_type(film|book), title, original_title, year, creator, country_or_region, publisher, genres[], cover_url, external_ids{douban_id, douban_url, isbn}, description, created_at, updated_at`
- `records`（个人记录）：`id, content_id, status, personal_rating(1–5), platform_rating(0–10), marked_at, finished_at, review, private_note, source(sample|manual|douban_import), import_raw, created_at, updated_at`
- `journal`（随手记）：`id, entry_type(thought|observation|quote|moment|link), title, body, url, entry_date, tags[], links[{type,id}], created_at, updated_at`
- `collections` + `collection_items`（专题与关联）、`tags`、`relationships`、`settings.ai`

同一部作品只保存一份元数据，个人评分 / 短评 / 笔记存在 `records` 里；豆瓣评分 `platform_rating` 与我的评分 `personal_rating` 永远分开。

---

## 三、本地运行

不需要安装任何依赖，任选其一：

```bash
# 方式 1：项目自带零依赖服务器（Node 18+ 或 Bun）
node serve.mjs            # 打开 http://localhost:4173
# 或
bun serve.mjs

# 方式 2：Python
python -m http.server 4173

# 方式 3：VS Code Live Server 等任意静态服务器
```

> 直接双击 `index.html` 以 `file://` 打开也能看界面，但 Service Worker / PWA 安装需要 `http://localhost` 或 HTTPS。

---

## 四、部署到公网（HTTPS）

本项目是纯静态站点，整个 `little-universe/` 目录即发布内容，无需构建。

### GitHub Pages（免费、永久、HTTPS）

1. 新建一个仓库（例如 `little-universe`），把本目录全部文件推到仓库根目录。
2. 仓库 `Settings → Pages → Build and deployment` 选择 `Deploy from a branch`，分支选 `main`，目录选 `/ (root)`。
3. 等待 1–2 分钟，得到 `https://<你的用户名>.github.io/little-universe/`。
4. 所有资源都使用相对路径，放在子路径下可直接运行。

### 其他静态托管

- **Netlify / Cloudflare Pages**：直接拖入目录或连接 Git 仓库，构建命令留空，发布目录填 `/`。
- **自己的服务器（Nginx / 宝塔等）**：把目录放到站点根目录，配置 HTTPS 证书即可。示例 Nginx：

```nginx
server {
  listen 443 ssl http2;
  server_name your.domain.com;
  root /var/www/little-universe;
  index index.html;
  location / { try_files $uri $uri/ /index.html; }
  location = /sw.js { add_header Cache-Control "no-cache"; }
}
```

- **重要**：PWA（添加到主屏幕、离线外壳）需要 **HTTPS**（`localhost` 除外）。
- 部署后请用手机 Safari / Chrome 实际打开验证；「添加到主屏幕」见下一节。
- 本站没有服务器与数据库，API Key 等敏感信息不会上传到任何地方；如后续接入云端同步，请使用 Supabase 等服务端 RLS 方案，不要把密钥写进前端。

### iPhone 添加到主屏幕

1. 用 **Safari** 打开部署后的 HTTPS 链接。
2. 点底部「分享」按钮 → 「添加到主屏幕」→ 名称默认 `Little Universe` → 添加。
3. 从主屏幕图标打开：独立全屏显示、支持离线打开基础界面（数据仍存在该浏览器的本地存储里）。
4. 注意：iOS 上主屏幕 PWA 与 Safari 的本地存储是分开的；如果先在 Safari 里用过，添加到主屏幕后看到的是新的空存档。可以在 Safari 的「设置 → 导出全部数据（JSON）」再在主屏幕 App 的「设置 → 从 JSON 备份恢复」导入迁移。

---

## 五、豆瓣导入操作说明

**前提：请使用你自己导出的文件，不要把豆瓣账号密码、Cookie 或 Token 交给任何网站或模型。** 本项目不会登录豆瓣、不会抓取豆瓣页面，也无法实时同步。

1. 用你信任的豆瓣导出工具（例如豆伴等本地工具）导出「看过 / 想看」电影和「读过 / 想读」书籍，得到 CSV 或 JSON 文件。
2. 打开本应用 → 「收藏」右上角「导入豆瓣记录」（或「设置 → 导入豆瓣记录」），选择 **电影** 或 **书籍**。
3. 选择文件或直接粘贴 CSV / JSON 内容（UTF-8 与 GBK 编码均可自动识别）→ 点「解析并预览」。
4. 核对自动识别的字段映射（可手动改下拉框），查看映射后的前 4 行预览与统计：总数、可识别标题数、重复数、缺少标题数。
5. 点「确认导入」，查看导入报告：新增 / 更新 / 跳过 / 失败条数及失败明细。
6. 支持的数据形态：
   - CSV（第一行表头）：常见列名如 `标题 / 书名、原名、年份、导演 / 作者、国家/地区、出版社、类型、我的评分、豆瓣评分、状态、标记日期、看完日期 / 读完日期、短评、备注、封面链接、豆瓣链接 / 豆瓣 ID` 等，别名见 `js/features/importer.js`。
   - JSON：数组，或 `{ list: [...] }`、`{ data: [...] }`、`{ records: [...] }`、`{ movies: [...] }`、`{ books: [...] }` 等。
7. 清洗与去重规则：
   - 优先按豆瓣 ID（或豆瓣链接中的 subject ID）匹配；没有 ID 时用「标题 + 年份」，年份缺失时再看导演 / 作者；文件内重复也会识别。
   - 重复导入只更新有变化的字段，不产生重复记录；文件里没有的字段不会覆盖已有内容，也不会编造。
   - 「我的评分」按 5 星制保存（若来源是 10 分制会自动折半）；「豆瓣评分」按 10 分制保存，两者独立。
   - 状态归一化：看过 / 想看 / 在看 / 搁置、读过 / 想读 / 在读 / 搁置；日期规范为 `YYYY-MM-DD`。
   - 原始行保存在 `records.import_raw` 便于追溯。
8. 导入后在「收藏」里逐条检查；字段不对可点开条目编辑，错误条目可删除。

> 若豆瓣导出工具给出的是「我的评分 = 空」而只有「评分」一列：系统会依据数值判断归属（平均值明显高于 5 视为豆瓣评分，否则视为我的评分），并可在映射里手动改。

---

## 六、AI 助手说明

- **默认模式：本地检索（不是大模型）**。在 `js/features/local-search.js` 里做关键词切分、主题词扩展、字段加权匹配与规则统计；回答附命中依据（原始条目 / 手记片段），可点击打开原文。界面顶部与每条回答下都会明确标注「本地检索 · 非大模型」。
- **可选：接入真实大模型**。在「AI 助手」页底部「接入真实大模型（可选，默认关闭）」中填写：
  - 接口地址 Base URL（OpenAI 兼容，例如 `https://api.openai.com/v1`、`https://api.deepseek.com/v1`；本地 Ollama 如 `http://localhost:11434/v1`）
  - 模型名
  - API Key（本地地址可留空）
  - 勾选「我已知悉：提问与命中的片段会发送到该接口」
- 开启后每次提问的流程：本地检索最多 7 条相关资料 → 连同问题一起 POST 到 `<Base URL>/chat/completions` → 展示回答并列出所依据的本地条目。**不提问就不会发送任何内容。**
- 配置仅存于当前浏览器 `settings.ai`，不经过本站（本站没有服务器）。共用电脑请勿保存 Key，用完可点「清除接入，回到本地检索」。
- 可能失败的原因：接口地址 / 模型名有误、Key 无效、余额不足，或服务不允许浏览器跨域调用（CORS）。失败时会显示错误原因，不会伪装成已回答。
- 年度回顾不调用 AI（全部为本地确定性计算）。

---

## 七、隐私与数据安全

- 默认私密：没有账号、没有上传、没有统计脚本、没有第三方字体 / CDN；页面只请求同源静态资源。
- 数据只存在 `localStorage['little-universe.db.v1']`。清理站点数据、换浏览器 / 换设备、使用无痕模式、iOS 主屏幕与 Safari 之间都不会自动同步。
- 请定期在「设置 → 导出全部数据（JSON）」备份；恢复时会覆盖当前全部数据（有二次确认）。
- 如果浏览器环境禁止 localStorage（例如沙箱 iframe），页面顶部会显示明确提示，数据仅保存在当前页面内存中，刷新会丢失。

---

## 八、已知限制与后续阶段

- **阶段三（未做）**：Supabase 账号、云端数据库、RLS、跨设备同步、自动备份、localStorage 迁移、PWA 离线队列同步。
- **阶段四（部分）**：已提供可选的真实模型接入与本地检索上下文，但未做向量检索 / RAG 索引、主题聚类、跨内容自动关联、AI 生成年度回顾。
- 书籍封面 / 电影海报不会自动从网络补全（没有 TMDB / Google Books Key）；可手动粘贴封面链接或上传本地图片（自动压缩到宽 400px，存入本地）。
- 年度回顾只统计带日期的观看 / 阅读记录与手记；样例影片没有日期，所以首次打开时当前年份年鉴为空，补上日期或导入数据后即会出现。
- 分享长图：当前提供「复制年度摘要」「系统分享（navigator.share）」「打印 / 存为 PDF」，未实现一键导出 PNG 长图。
- 单条作品目前对应一条个人记录（多次重看可在私人笔记里追加）。

---

## 九、测试

开发时用 Edge 无头浏览器 + CDP 跑了 390×844 移动端视口与 1280 桌面端的自动化检查（脚本在工作区 `tools/`，不随站点发布）：

- 9 个路由 × 2 个视口无横向溢出；
- 60 项交互断言全部通过：快速捕捉、收藏搜索 / 筛选 / 详情保存、添加与查重、手记增删改与撤销、主题收成专题、专题增删与撤销、AI 本地检索与真实模型配置校验、年度回顾统计、豆瓣 CSV 导入与二次去重、JSON/CSV 导出、Service Worker 离线打开界面；页面 0 异常。

---

*Little Universe · 个人文化档案馆 · v1.0.0*
