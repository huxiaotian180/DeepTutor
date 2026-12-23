# 知识库门户 (Knowledge Portal)

跨 5 本 `learn-from-materials` 学习包的静态门户站点。

## 当前数据快照（构建自动同步）

<!-- AUTO:METRICS:START（由 portal/build.mjs 自动重写，勿手改本块） -->
| 指标 | 当前值 |
| --- | --- |
| 书目 | 5 本 |
| 阅读单元 | 36 个 |
| 自检复习卡 | 70 张 |
| 方法库 | 40 个 |
| 搜索索引 | 578 条 |
| 构建产物 | 4.1 MB |
<!-- AUTO:METRICS:END -->

## 设计契约

详见 `../openspec/specs/`（长期需求基线，8 个 capability / 58 条 Requirement）与 `../openspec/changes/archive/`（三个已归档 change 的提案、design 与 tasks）：
- `2026-11-13-add-knowledge-portal/` — 为什么做 / 范围 / `design.md` 架构决策 D1~D9 / 五份 spec（portal-shell、content-manifest、book-facade、cross-book-discovery、inline-reader）
- `2026-11-13-add-retrieval-practice/` — 检索练习（自检复习卡）：`design.md` D1~D10、四类卡机械派生规则、`/review/` 页面与 localStorage 间隔重复

## 核心决策（摘要）

- **D1 混合方案**：门面页由门户渲染；深度阅读保留原生 HTML（不复刻其评估/笔记/导出/主题）
- **D2 新标签页**：`打开完整阅读` → `target="_blank"`，门户是指挥台，书是工作台
- **D3 构建时聚合**：`build.mjs` 生成 `manifest/graph/search-index/methods` 等 JSON
- **D5 排除大文件**：`visual-evidence/`、`full_text.md/txt`、`content-review.json` 等不进 `dist/`
- **D7 slug 映射**：`slug-map.json` 处理文件夹名带空格或不规范的情况；未列出的文件夹默认用 `*.page.json` 的基名作 slug

### 检索练习（add-retrieval-practice）

- **不编题库**：四类卡（`cloze` / `recall` / `apply` / `boundary`）全部由 `unit-records` 机械派生，答案一律是原文条目 + 出处；`answer` 逐条可回查（构建期派生并校验）
- **id 内容锚点**：`<slug>::<unitId>::<type>::<anchorKey>`，`scripts/check-review-ids.mjs` 连跑两次构建验证 0 漂移（id 一漂，复习进度即归零）
- **答案不夹出处**：`sections.*` 的内联出处必须拆成 `answer` + `source`；不能用 `[^\s]+\.pdf` 定位文件名（本库真实存在 `AI 重塑商业10讲.pdf`）
- **简化间隔重复**：三档自评 → `good` 走 `[1,3,7,14,30,60]` 天、`hard` 固定 +3、`again` 归零；每 10 张插 1 张旧卡抽检（防自我宽容）
- **按书分文件**：`review-index.json`（12KB）供计数，`data/review/<slug>.json` 按需 fetch（最大 128KB）；首页计数纯本地算，零 review 请求
- **进度隔离**：key `knowledge-learning-assistant-portal-review:v1`；localStorage 被禁时降级内存态并提示「本次进度不会保存」，不阻塞复习

## 本地跑

```bash
cd portal
node build.mjs                          # 生成 ../dist/
cd ../dist && python3 -m http.server 8099
# 浏览器打开 http://localhost:8099
```

或：

```bash
cd portal
npm run build
npm run serve
```

## 目录结构

```
portal/
├── build.mjs              构建脚本（仅依赖 Node 标准库，Node 16+）
├── package.json           npm scripts
├── slug-map.json          文件夹名 → slug 映射
├── book-order.json        书架顺序（首页卡片次序 + 封面 NO. 编号；未列出的书按 slug 字母序排后）
├── tags.json              每本书的主题标签（手工维护）
├── scripts/
│   ├── check-review-ids.mjs  复习卡 id 稳定性校验（连跑两次构建比对）
│   └── check-pager.mjs   方法库分页行为校验（真浏览器，需 Node 22+）
└── src/
    ├── pages/
    │   ├── index.html     书架首页
    │   ├── book.html      门面页模板（构建时按书复制并注入 slug）
    │   ├── read.html      阅读页模板（构建时按书复制并注入 slug）
    │   └── review.html    自检复习页（列表 + 会话同页，靠 ?slug= 分流）
    ├── styles/
    │   ├── tokens.css     视觉 token
    │   ├── base.css       全局样式
    │   └── review.css     自检复习样式（含 375px 底部固定评分条）
    └── scripts/
        ├── home.js        首页逻辑
        ├── book.js        门面页逻辑
        ├── read.js        内联阅读逻辑
        ├── review.js      自检复习逻辑（列表 / 会话 / 抽检 / 结束页）
        └── review-store.js 复习进度与间隔规则（localStorage）

../dist/                   构建产物（可直接部署）
├── index.html
├── book/:slug/index.html  每本书的门面页
├── book/:slug/read/index.html  每本书的门户内阅读页（单页 + hash 定位单元）
├── review/index.html      自检复习页
├── graph|search|methods/index.html  图谱/搜索/方法库页（全部已实现，无占位页）
├── styles/ scripts/       门户静态资源
├── data/
│   ├── manifest.json      书架数据
│   ├── graph.json         跨书术语图谱
│   ├── search-index.json  全文搜索索引
│   ├── methods.json       方法库聚合
│   ├── units.json         阅读索引（55 单元的 id/title/bytes/sections）
│   ├── review-index.json  自检卡索引（4 本书 / 563 张，供计数与入口）
│   └── review/:slug.json  单书全量复习卡（按需 fetch）
├── assets/covers/:slug.svg
└── books/:slug/           原生 HTML + learnkb 白名单文件
```

## 加新书

1. 把新的 `learn-from-materials` 产出文件夹丢到工作区根
2. 若文件夹名带空格或不规范，在 `slug-map.json` 加一条映射
3. 在 `tags.json` 为新 slug 打标签
4. 若需要指定书架位置，在 `book-order.json` 的 `order` 里调整 slug 次序（不在列表中的书按 slug 字母序排在后面）
5. 跑 `node build.mjs`

### 章节格式书包（book-to-skill 产出）

若新书是章节格式源包（`SKILL.md` + `chapters/chNN-*.md` 8 段结构 + `glossary.md` / `cheatsheet.md`），不走 learn-from-materials，改走适配器：在归档目录 `openspec/changes/archive/2026-11-19-chapters-to-portal-adapter/config/` 下为新书包写一份 `<slug>.json` 配置（meta / hero / methodChapters，参考目录内现成配置），再补 `tags.json` 标签，最后直接跑 `node build.mjs`。构建会自动发现章节包，检测到缺少生成物或源文件有更新时自动运行 `adapter.mjs`；也可以单独跑适配器，它支持 `--check` 自检幂等（连跑两次生成物逐字节一致）。

## 部署

`dist/` 是纯静态，可部署到：
- Vercel / Cloudflare Pages / GitHub Pages
- Nginx / Caddy
- 任何对象存储 + CDN

注意：`dist/` 约 4.0MB（排除 `visual-evidence/` 后），符合主流静态托管限额。

**目录 URL 兼容**：部分托管（如花生壳 Drop、简易文件服务器）只按文件路径读取、不认目录索引，访问 `/book/<slug>/read/` 会报 `is a directory`。构建会把产物里所有站内页面路由改写成显式 `index.html`（`/book/<slug>/read/index.html#u05` 等），因此部署后请用域名根下的 `/index.html` 作为入口；`/styles`、`/data`、原书资源路径保持不变。

## 阶段进度

- [x] 阶段 1 MVP：脚手架 + build.mjs + 首页书架 + 门面页（已浏览器验证）
- [x] 阶段 2 门面页（hero/跨书连接/目录/框架/术语/规则/方法论，已含在 MVP）
- [x] 阶段 3 搜索页（自定义子串匹配）——已浏览器验证：**852 条索引**（含 `method` 类型 78 条）/ 中文子串匹配 / 多关键词 AND / 评分排序 / 按书分组 / `<mark>` 高亮 / 7 类类型筛选 / 锚点精准跳转（方法类直达 `/methods/?m=<slug>::<methodId>` 并自动展开）/ 耗时 1-2ms
- [x] 阶段 4 图谱页（Cytoscape + fcose）——已浏览器验证：715 节点跨书图谱 / 4 种模式 / 搜索高亮 / 节点详情
- [x] 阶段 5 方法库页——已浏览器验证：方法库 78 卡片（可折叠分步流程/搜索/按书筛选，跨 5 本有方法的书）
- [x] 阶段 7 门户内阅读 `/book/:slug/read/`——已浏览器验证：55 个单元（4 本书）/ hash 深链定位 / 侧栏目录 + 段级导航 + 上一章下一章 / 相邻预取与缓存（切回不重复请求）/ 精简包回退 / 375px 无横向滚动；同时修复了门面页与搜索结果的锚点定位失效
- [x] 阶段 8 自检闭环 `/review/`——已浏览器验证：563 张卡（4 本书）/ 三档评分 / 刷新保留且已评卡不重复 / 每 10 张插入旧卡抽检 / localStorage 被禁时降级提示 / 深链回到原文落到 `#uXX` 且章名可见 / 375px 评分条贴底无横向滚动；构建期派生，加新书零改码
- [ ] 阶段 6 部署

## 实现偏差

- **未用 Vite/TS**：环境 Node v16（Vite 5+ 需 18+），改用零前端构建 + CDN（marked/cytoscape/fcose）。详见 design.md D4 实现偏差。未来可平滑迁移到 Vite。
- **未用 FlexSearch**：搜索改用自定义子串匹配（中文无空格，FlexSearch 默认分词不适用；1960 条线性扫描 1-2ms 无需倒排索引）。详见 design.md Open Question 3。搜索页零 CDN 依赖。
- **CDN 依赖**：marked/cytoscape/fcose 运行时需 jsdelivr 可达（搜索页不受此限）。若要离线/内网部署，需把这几个库 vendor 到 `dist/vendor/`。

## 运维注意

- `build.mjs` 只清理 `dist/` 子目录、保留 `dist/` 本身，因此重建**不会**杀死以 `dist` 为 CWD 的 `python3 -m http.server`。无需每次重建后重启服务器。
- 静态资源没有内容哈希：`/scripts/*.js`、`/styles/*.css` 都是固定路径。用 `python3 -m http.server` 验证时它只给 `Last-Modified`，浏览器会启发式缓存旧脚本（改完代码看不到效果就是命中这个），需硬刷新或禁用缓存；正式托管（Vercel / CF Pages）带 ETag 会逐次校验，不受影响。
- **分页回归**：改 `pager.js` / `methods.js` 后跑 `node portal/scripts/check-pager.mjs`（需 Node 22+ 与 8099 静态服务）。它用真浏览器点下一页、点页码、切每页 50、搜一次关键词，34 个断言覆盖：默认每页 10 条、页码窗口与高亮、筛选/切书/切每页条数后回第 1 页、组头跨页显示「本页 n / 全书 m」、空态隐藏分页、`/methods/?m=` 深链仍钉住单条。

## 已知限制（MVP）

- 门面页的关系图是只读文本列表，未接入 Cytoscape（完整网络视图见图谱页）
- 阅读页依赖 CDN 的 marked 渲染单元 md；断网时正文无法渲染（搜索页不受此限）
- 删书后 `tags.json`、`slug-map.json`、`adapter/config` 里的旧书残留会由构建在 Warnings 中提示，需手动清理
- 复习进度只存本浏览器（`localStorage`，无账号），无账号同步、无进度导入导出
- 抽检是概率机制（每 10 张评分插 1 张，且要求存在 `n>=2` 且未到期的卡），不保证每次会话都发生
- 当天练完（或练的全是新卡、次日才到期）时，首页「今日待复习」条不出现（`N=0` 隐藏是设计行为）；列表页仍会显示「今天的卡都清完了」
- 复习页的键盘操作（`Space` / `1` / `2` / `3` / `←` / `→`）在部分浏览器自动化环境无法派发真实按键，验收以点击路径覆盖同一逻辑
- 各页的类型/标签 chip 用 `<span>` 实现：可点击、不可键盘聚焦（后续可补 `role="button"` + `tabindex="0"` 与 Enter/Space 处理）
- `/book/:slug/read/#uXX` 的 hash 由 JS 消费，DOM 中并无 `id="uXX"`，第三方工具无法直接定位该锚点
- 方法库的页码只在内存里（默认每页 10 条，可切 10/20/50）：刷新或从别处回来都回到第 1 页，没有 `?page=` 深链；分页作用在「筛选后的扁平列表」上，所以一本书的方法可能被拆到相邻两页（组头用「本页 n / 全书 m」说明）
