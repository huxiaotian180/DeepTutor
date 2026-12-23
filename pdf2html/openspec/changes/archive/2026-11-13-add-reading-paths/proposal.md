# Add Reading Paths

## Why

门户把「跨书连接」做成了图谱：1308 节点 / 1402 边，其中跨书边仅 45 条。实测原因很硬——**775 个术语里真正跨书同名的只有 5 个**（规模经济、转换成本、网络效应、需求生成、洞察力），规则 1/2 再也榨不出更多边。于是图谱能表达的只有"这两本书好像有点关系"，回答不了读者真正的问题：

- **9 本书先读哪本？** 书架是并列的，没有顺序、没有取舍依据。
- **为了我这个具体问题，最少读哪几个单元？** 现在只能全书打开、从头读、读到一半放弃。
- **书和书打架的时候听谁的？** 图谱只连"相关"，不连"冲突"。

而素材恰好支持人工策展：116 个单元各有 `core`（一句核心思想）与 `frameworks`（框架名 + 适用情境 `when`），3769 条主张带页码，51 条 `limitation`（作者自认的边界）。顾问真正交付的第一件东西从来不是"资料库"，是**配给**：读这三章、跳过那两本、这个问题上没有共识。

## What Changes

新增 `reading-paths` 能力：

- **内容**：`portal/paths.json` 手工维护 **18 条问题驱动路线**，每条包含「真实问题 → 3~5 个单元的阅读顺序（含每步的理由）→ ≥1 个跨书冲突点与边界 → 1 个可交付动作」。首选/可选两步分层，可选步可跳过。
- **页面**：`/paths/`（路线列表，按能力簇分组）+ `/paths/<pathId>/`（路线详情，构建时按路线生成静态页）。
- **进度**：每步可标记"读完"，存 `knowledge-learning-assistant-portal-paths:v1`，与复习进度互不干扰。
- **联动**：每步「读完」按钮直达 `/review?slug=&unit=`（复用 ① 已定义的路由参数），形成「路线 → 读 → 自检」闭环。
- **图谱降级**：`/graph` 保留为"探索模式"，首页主入口由"跨书图谱"改为"按问题开始"，不做删除。

**不做的事**：

- 不做推荐算法 / 不做 embedding 相似度（与纯静态、可审计的既有边界冲突，见 `add-knowledge-portal` D6）
- 不做自动生成路线（路线是顾问判断，必须人工写，构建只做校验与计时）
- 不引入新依赖，零 CDN
- 不索引 `ai-career-competition`（无 `learnkb/units/`，单元深链会落到回退页）

## Impact

- **新增能力**：`reading-paths`
- **新增路由**：`/paths/index.html`、`/paths/<pathId>/index.html`（18 个）
- **新增数据**：`dist/data/paths.json`（约 30KB，含构建期校验结果与每步 `minutes` 估算）
- **新增源文件**：`portal/paths.json`、`portal/src/pages/paths.html`、`paths-detail.html`、`src/scripts/paths.js`、`src/styles/paths.css`
- **改动文件**：`portal/build.mjs`（新增 `buildPaths()` 与静态页生成，复用 `copyPortalShell` 机制）、`src/pages/index.html` + `src/scripts/home.js`（首页主入口改为"按问题开始"）、`src/scripts/book.js`（门面页标注"本书出现在 N 条路线"）
- **不改动**：所有 `books/*/*`、既有 5 份 `dist/data/*.json`、`/graph` 与 `/search` 行为
- **体积**：净增 < 100KB
