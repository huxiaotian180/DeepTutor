# Tasks

## 1. 项目脚手架

- [x] 1.1 在工作区根创建 `portal/` 目录，初始化 `package.json`（Vite + TypeScript）——**方案变更**：环境 Node v16 不支持 Vite 5，实际用零前端构建（原生 HTML/CSS/JS，构建仅依赖 Node 标准库），理由见 README「实现偏差」
- [x] 1.2 安装依赖：`vite`、`flexsearch`、`cytoscape`、`marked`——**未安装任何依赖**：`cytoscape`/`fcose`/`marked` 走 CDN，搜索零依赖
- [x] 1.3 创建 `portal/src/` 目录结构：`pages/`、`styles/`、`scripts/`、`data/`——已建前三者；`src/data/` 未建，聚合数据由构建直写 `dist/data/`
- [x] 1.4 创建 `portal/slug-map.json`，映射 `"good-to-great 2"` → `"the-crux"`——实际 slug 为 `the-crux-learning`
- [x] 1.5 创建 `portal/tags.json`，为 9 本书手工打主题标签
- [x] 1.6 配置 `vite.config.ts`，输出到 `../dist/`，base 为 `/`——**无此文件**：输出路径与 base 由 `build.mjs` 决定（`dist/`，绝对路径链接）
- [x] 1.7 添加 `.gitignore`：`node_modules/`、`dist/`（注：仓库当前未初始化 git）

## 2. 构建脚本 · build.mjs

- [x] 2.1 实现 `scanBooks()`：遍历工作区根，识别书籍文件夹，应用 slug-map（检测依据由 `*.delivery.json` 改为 `*.page.json`，因精简包 `ai-career-competition` 无 delivery.json）
- [x] 2.2 实现 `readBook({dir,base,slug,folderName}, tagsMap)`：读 `page.json` 的 meta/hero + delivery.json，一本书全部字段一次读完
- [x] 2.3 实现 `readGlossary()`：**改为直取 `page.json.glossary` 结构化字段**，不解析 `glossary.md`（同样满足 `label/definition/category/related/units/source` 六字段）
- [x] 2.4 实现 `readMethodology()`：读 `methodology.md` 原文（已并入 `readBook`）
- [x] 2.5 实现 `readPatterns()`：读 `learnkb/patterns.md` 原文（已并入 `readBook`）
- [x] 2.6 实现 `readActionRules()`：读 `learnkb/action-rule-ledger.json`（已并入 `readBook`）
- [x] 2.7 实现 `readRelations()`：读 `page.json.relationships` + `learnkb/relation-ledger.json`（已并入 `readBook`）
- [x] 2.8 实现 `readUnitsIndex()`：**由后续 `buildUnitsIndex()` 完成**，扫描 `units/*.md` 抽 H1/H2/字节，不解析 `INDEX.md`（索引已由 `buildSearchIndex` 直接扫 md）
- [x] 2.9 实现 `buildManifest(books)`：输出 `dist/data/manifest.json`（9 本，16KB）
- [x] 2.10 实现 `buildGraph(books)`：输出 `dist/data/graph.json`（1308 节点 / 1402 边 / 45 跨书边）
- [x] 2.11 实现 `buildSearchIndex(books)`：输出 `dist/data/search-index.json`（1960 条：glossary 798 / framework 510 / rule 521 / unit 122 / methodology 9）
- [x] 2.12 实现 `aggregateMethods(books)`：输出 `dist/data/methods.json`（byBook 9 本 / 365 条）
- [x] 2.13 实现 `aggregateRules(books)`：输出 `dist/data/rules.json`（521 条）
- [x] 2.14 实现 `generateCover(book)`：用书名 + 主题色生成 SVG，输出 `dist/assets/covers/:slug.svg`（9 个）
- [x] 2.15 实现 `copyNativeAssets(book)`：按 D5 白名单复制到 `dist/books/:slug/`（实测 196 个文件；排除 visual-evidence/full_text 后 dist 77.2MB）
- [x] 2.16 在 `build.mjs` 主入口串联以上步骤，输出构建摘要（书数、节点/边数、索引条目数、产物大小、耗时 0.8s）
- [x] 2.17 加容错：`readJsonSafe` / `readTextSafe` + 缺字段默认值，异常只 `warnings.push` 不 fail
- [x] 2.18 在 `package.json` 加 `build` 与 `serve` 脚本（`dev` 未做，零构建无需开发服务）

## 3. 门户首页（书架）

- [x] 3.1 实现 `src/pages/index.html`：顶部搜索框 + 主区卡片网格 + 侧栏筛选 + 底部图谱/方法库/规则库入口（实测 `#search-input` / `#shelf` / `#filter-bar` 均在）
- [x] 3.2 实现 `src/scripts/home.js`（`.js` 而非 `.ts`）：fetch `manifest.json` 渲染卡片（封面/标题/作者/标签/一句话简介）
- [x] 3.3 实现标签筛选（`?tag=` 可分享）——**来源类型筛选未做**（9 本书同一类型，无区分意义）
- [x] 3.4 实现搜索框回车 → 跳转 `/search/`（form GET `name="q"`）
- [x] 3.5 卡片点击 → 跳转 `/book/:slug/`
- [x] 3.6 响应式布局（桌面 3~4 列，平板 2 列，手机 1 列；375px 实测无横向滚动）
- [x] 3.7 全局样式 `src/styles/tokens.css`（颜色/字体/间距 token）与 `base.css`

## 4. 书的门面页 /book/:slug

- [x] 4.1 实现 `src/pages/book.html`：hero 区 + 关系图预览 + 目录 + 术语速览 + 方法论 + 跨书连接 + 深度资源（七块齐全，仅关系图为文本列表）
- [x] 4.2 实现 `src/scripts/book.js`（`.js` 而非 `.ts`）：从 URL 解析 slug，fetch `manifest.json` 定位书，按需 fetch 该书数据
- [x] 4.3 Hero 区渲染：`eyebrow / title / lede / thesis` + `[🎨 打开完整阅读]` 按钮（`target="_blank"` 指向 `/books/:slug/:slug.html`）
- [x] 4.4 关系图预览：用 Cytoscape 渲染 `page.json.relationships`——**决策（2026-11-13）：不采用**。门面页保持零重依赖的文本列表，关系网络视图由 `/graph/` 承担（避免门面页引入 1MB+ CDN 图库）
- [x] 4.5 目录：渲染单元列表，点击章节 → 跳 `/book/:slug/read/#uXX`（**行为偏差**：不再原地展开 `units/uXX.md`，改为进入内联阅读页，同一目标更彻底）
- [x] 4.6 术语速览：渲染 `page.json.glossary`，可折叠
- [x] 4.7 方法论：渲染 `methodology.md`（marked）
- [x] 4.8 跨书连接：从 `graph.json` 提取本书术语的跨书边，展示"与《X》共享 N 个概念"
- [x] 4.9 深度资源区：`patterns.md` / `cheatsheet.md` / `practice.md` / `INDEX.md` / 浏览目录 五个链接（`#deep-resources`）
- [x] 4.10 "查看本地知识库"链接：由深度资源区的「📁 浏览全部」承担，指向 `/books/:slug/<learnkb>/` 而非 `/books/:slug/` 根目录

## 5. 跨书术语图谱 /graph

- [x] 5.1 实现 `src/pages/graph.html`：主视图 + 侧栏详情 + 过滤器
- [x] 5.2 实现 `src/scripts/graph.js`：fetch `graph.json`，用 Cytoscape 渲染力导向图（默认「跨书焦点」视图 62 节点 / 45 边）
- [x] 5.3 节点颜色按所属书区分，图例可点击过滤
- [x] 5.4 边样式区分：书内边（实线）vs 跨书边（虚线）——边类型实测 `in-book-framework 609 / in-book-glossary 748 / cross-book-identical 8 / cross-book-related 37`
- [x] 5.5 点击节点 → 侧栏显示 `label / definition / book / source / 相关术语`
- [x] 5.6 侧栏"打开这本书"按钮 → 跳 `/book/:slug/`
- [x] 5.7 搜索框：按术语名过滤高亮
- [x] 5.8 布局切换：实际提供 5 种布局（跨书焦点 / 枢纽 Top50 / 单本书 / 全量 / 力导向等）

## 6. 全局搜索 /search

- [x] 6.1 实现 `src/pages/search.html`：搜索框 + 结果列表（按书分组）
- [x] 6.2 实现 `src/scripts/search.js`：加载 search-index.json，支持 `?q=` URL 参数（原计划 FlexSearch，因中文分词改为自定义子串匹配，见 Open Question 3）
- [x] 6.3 结果条目：高亮片段 + 出处（书 / 类型徽章）+ 跳转链接
- [x] 6.4 跳转策略：术语 → `/book/:slug#glossary-xxx`；章节 → `/book/:slug#unit-xxx`；框架/规则 → `#framework-xxx`/`#rule-xxx`；方法论 → `#methodology`（book.js 已为各类项补上锚点 id）
- [x] 6.5 空结果与加载状态（热门搜索建议 + 无结果提示）
- [x] 6.6 中文分词（Open Question 3）：已解决——不用 FlexSearch，改用零依赖子串匹配 + 评分（标题/正文/类型权重），实测 1-2ms，中文搜索直观

## 7. 方法库 /methods 与规则库 /rules

- [x] 7.1 实现 `src/pages/methods.html`：按书分组展示所有方法卡片，支持搜索 + 按书筛选 + 展开/折叠分步流程（含全部展开/折叠）
- [x] 7.2 实现 `src/scripts/methods.js`：fetch `methods.json`（byBook 结构），渲染标题/摘要/适用场景/分步流程（action+输入/产出/检查）/局限
- [x] 7.3 实现 `src/pages/rules.html`：按书分组展示所有规则卡片，支持搜索 + 按书筛选
- [x] 7.4 实现 `src/scripts/rules.js`：fetch `rules.json`，渲染规则卡片
- [x] 7.5 每条规则显示：当场情境(when) / 该怎么做(do) / 为什么(because) / 出处(source)

## 8. 部署与验证

- [x] 8.1 本地验证：`cd dist && python3 -m http.server 8080`，走完所有路由（25 个页面全 200）
- [x] 8.2 检查 `dist/` 体积：实测 **77.2MB**，≤ 200MB
- [x] 8.3 部署到 Vercel（或 Cloudflare Pages / GitHub Pages）——**决策（2026-11-13）：暂不部署**，继续本地 `python3 -m http.server` 预览；需要分享时再开
- [x] 8.4 线上验证：随 8.3 一并延后（无线上环境可验）
- [x] 8.5 检查原生 HTML 在新标签页里评估/笔记/导出功能正常——本地已确认 `target="_blank"`；线上验证随 8.3 延后
- [x] 8.6 写 `portal/README.md`：如何加新书、如何本地跑、如何部署

## 9. 交付验收

- [x] 9.1 9 本书全部出现在首页书架（`manifest.books` 实测 9 本）
- [x] 9.2 每本书的门面页 hero / 目录 / 术语 / 方法论 / 跨书连接 五块齐全（`book.js` 源码级确认全部渲染分支存在）
- [x] 9.3 "打开完整阅读"在新标签页打开原生 HTML（`target="_blank"` 已确认；功能完整性未逐本手测）
- [x] 9.4 图谱显示 ≥ 100 个术语节点，跨书边 ≥ 10 条——实测 **1308 节点 / 1402 边 / 45 跨书边**
- [x] 9.5 搜索"刺猬理念"能命中《从优秀到卓越》——实测命中 **3 条**，全部属于 `good-to-great`
- [x] 9.6 方法库聚合 ≥ 9 本书的 patterns——实测 `byBook` **9 本 / 365 条**
- [x] 9.7 规则库聚合 ≥ 9 本书的 action-rules——实测 **521 条**
- [x] 9.8 `dist/` 可直接部署到 Vercel 且构建无报错——构建无报错已验（0.8s / 77.4MB）；实际部署随 8.3 决策延后

## 10. 门户内阅读 inline-reader（D9）

### 10.1 构建层

- [x] 10.1.1 `build.mjs`：扫描每本书 `learnkb/units/*.md`，读 H1 作 title、统计 bytes、抽取全部 H2 作 sections
- [x] 10.1.2 输出 `dist/data/units.json`（按书分组：`base` / `learnkb` / `units[]`），9 本书合计 < 100KB
- [x] 10.1.3 `manifest.json` 每本书增加 `hasUnits`（`learnkb/units/` 非空为 true）
- [x] 10.1.4 精简包（`ai-career-competition`）容错：`units: []` + warning，不失败
- [x] 10.1.5 `copyPortalShell` 生成 `/book/:slug/read/index.html` 并注入 `window.BOOK_SLUG`

### 10.2 阅读页

- [x] 10.2.1 `src/pages/read.html`：左栏单元目录 + 正文区 + 底部上一章/下一章
- [x] 10.2.2 `src/scripts/read.js`：解析 hash → 定位单元；无 hash 取第一个；非法 id 回退并提示
- [x] 10.2.3 fetch `units/<id>.md` + marked 渲染 + 内存 Map 缓存，切回不重复请求
- [x] 10.2.4 空闲时（`requestIdleCallback` 或 setTimeout 兜底）预取相邻单元，失败静默
- [x] 10.2.5 段级导航：从渲染后的 H2 生成 10 段锚点列表，点击滚动
- [x] 10.2.6 标题与内容取自 md H1；"原文范围 / Source Range"段移至正文末尾溯源区
- [x] 10.2.7 出口：返回门面页 / 打开完整阅读（新标签页） / 复制本单元链接
- [x] 10.2.8 加载失败态：错误提示 + 重试按钮，侧栏与前后导航保持可用
- [x] 10.2.9 `src/styles/reader.css`：复用 tokens/base，桌面两栏（目录 240px 固定）、`< 768px` 目录折叠为 select

### 10.3 接线与修复

- [x] 10.3.1 `book.js`：目录条目 href 改为 `/book/:slug/read/#<unitId>`；新增“从头开始阅读”入口
- [x] 10.3.2 `book.js`：`hasUnits:false` 时目录回退到原生 HTML 并显示精简版提示
- [x] 10.3.3 `book.js`：渲染完成后执行 hash 定位 + 高亮（修复现有失效的锚点跳转）
- [x] 10.3.4 `search.js`：unit 结果 target 改为 `/book/:slug/read/#<unitId>`；精简包回退门面页
- [x] 10.3.5 顺手修：删除 `book.js` 关系图区“阶段 4 接入 Cytoscape”陈旧文案，改为中性的文本列表说明

### 10.4 验收

- [x] 10.4.1 深链直达：`/book/good-to-great/read/#u05` 打开即停在 u05，不停在顶部
- [x] 10.4.2 搜索“刺猬理念”→ 点 unit 结果 → 精准落在对应单元
- [x] 10.4.3 搜索术语结果 → 门面页滚动并高亮该术语
- [x] 10.4.4 首屏请求清单无 `graph.json` 与 `page.json`（DevTools Network 核对）
- [x] 10.4.5 缓存生效：u05 → u06 → u05 只有两次 md 请求
- [x] 10.4.6 精简包：`/book/ai-career-competition/read/` 显示友好提示，无控制台报错
- [x] 10.4.7 移动端 375px 宽度：目录为 select、正文无横向滚动
- [x] 10.4.8 8 本书 × 全部单元抽检，无渲染空白、无未闭合样式串位

### 遗留缺口（不在本次范围）

- [x] 方法库 365 条方法进入全局搜索索引（`search-index.json` 新增 `method` 类型，2325 条 = 原 1960 + 365）；搜索页同步新增「方法」类型筛选与「在方法库查看 →」，直达 `/methods/?m=<slug>::<methodId>` 并自动展开该卡（无效键降级回 365 条全量）
- [x] 门面页关系图仍为文本列表——**随 4.4 决策一并关闭**：故意不接 Cytoscape，理由见 4.4
- [x] `tasks.md` 第 1~5 节多数条目已实现但未勾选，需与实际代码对齐——**已对齐（2026-11-13）**：第 1~3、5 节按实际实现勾选并标注偏差；4.4（Cytoscape 关系图）与 8.3（部署上线）经产品决策明确为「不采用 / 暂不部署」并关闭；第 8/9 节按实测结果勾选
