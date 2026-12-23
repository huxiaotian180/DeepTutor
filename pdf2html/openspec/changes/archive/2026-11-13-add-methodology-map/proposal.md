# Add Methodology Map

## Why

门户已经有三种"看全局"的方式，但都不是"这一本书的骨架"：

| 已有能力 | 回答的问题 | 局限 |
|---|---|---|
| `/graph/` 跨书图谱 | 两个概念在书与书之间有没有关系 | 1308 个扁平的节点，没有层级、没有顺序 |
| `/paths/` 问题路线 | 为某个具体问题该读哪几个单元 | 跨书配给，不解释单本书内部结构 |
| `/methods/` 方法库 | 这本书给了哪些可执行方法 | 365 张卡片平铺，看不出彼此先后 |

而每本原书 HTML 的「04 行动规则」里都有一张**方法论关系图**：把全书的方法论节点画成一张带层级、带边语义（包含/属于、促成、反馈）、带出处标注的图。它是作者对"这本书的骨架"最直接的表达——`ai-reshapes` 那张把 44 个框架与 47 条规则挂到「三大逻辑 → 三大部分 → 十讲」上，`leadership` 那张是 17 个节点的完整流程。

门户目前对这份数据**零消费**。

实测确认可做：

- 9 本书的 `page.json.methodology` **全部存在且 `status: ready`**，合计 **86 节点 / 93 边 / 187 KB**
- 渲染它的不是 Cytoscape，是原书内联的 4 个自包含 IIFE（`LFMHoverBridge` / `LFMScrollChain` / `LFMGraphMotion` / `LFMGraphStudio`），共 **52.2 KB**，**9 本区间 sha1 完全一致**（`e2c485dca4`，行 4864–5549 / 52226 B），零业务数据耦合
- 样式用独立的 `--dg-*` 命名空间（56 个变量）+ 121 条 `.diagram-*` 规则，与门户 `tokens.css` 无命名冲突

## What Changes

新增 `methodology-map` 能力：

- **路由**：`/methodology/`，导航插在「图谱」之后、「方法库」之前
- **一页一本**：顶部书签 tab 切换 9 本书，每本一张图；tab 上标 `structure` 类型（流程型 / 层级型 / 决策树 / 因果型）与节点数
- **原样渲染**：把原书那 4 个 IIFE 抽成 `portal/src/vendor/lfm-graph-studio.js` 快照（52.2 KB），`mount(host, {nodes, edges, kind:'methodology', title, …})` 直接复用，保留缩放 / 适合宽度 / 查看全图 / 方向演示 / 全屏这套工具条
- **门户配色**：不引用原书色值，把 56 个 `--dg-*` 全量重映射到门户 token（蓝 `--accent` = 材料依据，金 `--signal` = 整合推断 / 反馈回路），语义不变、观感统一
- **节点详情**：重建 `describe()`，右栏显示「已知条件 / 具体怎么做 / 会得到什么 / 怎么确认」+ **关联行动规则就地折叠**（`when → do → because` + 出处）+ **跳章节**（`/book/<slug>/read/#uXX`）
- **数据**：`build.mjs` 新增 `buildMethodology()`，按书输出 `dist/data/methodology/<slug>.json`（含 describe 需要的 `units` / `rules` / `names` 三张映射表）+ `methodology-index.json`
- **反链**：门面页 `/book/<slug>/` 新增「看这本书的方法论图 →」

**不做的事**：

- **不做规则库深链**（`/rules/?r=<id>`）。就地折叠已给全 `when/do/because/出处`，跳过去是同一条内容、且规则库没有跨书对照能力，是死胡同。等规则库支持跨书主题聚合时再补。
- **不 iframe 嵌原书**。实测原书 HTML 无 `location.hash` / `hashchange` / `searchParams`，无法深链到「04 → 方法论关系图」，会落在默认 tab；要支持得改 9 本 4 MB 产物。
- **不并入 Cytoscape**。方法论节点 id 体系（`m-root` / `m-l01`）与图谱（`f-xxx` / `g-xxx`）零交集，塞进同一张网会把卡片图降级成圆点，丢失「接着做 / 满足条件才做 / 返回修正 / 提供支持 / 包含属于 / 促成导致 / 先要具备 / 并行并列 / 对比」这套边语义（9 种定义，9 本实际用到 6 种）。
- **不做跨书合并视图**。9 本叠一张会得到 86 张卡片乱炖，层级感消失。
- **不引入新依赖**。渲染器是本地快照，零 CDN。

## Impact

- **新增能力**：`methodology-map`
- **新增路由**：`/methodology/index.html`
- **新增数据**：`dist/data/methodology/<slug>.json`（9 个，单本 14~139 KB，合计 504 KB；中文字段 UTF-8 占 3 字节，所以字节数约为字符数的 3 倍）、`dist/data/methodology-index.json`（约 3 KB）
- **新增源文件**：
  - `portal/src/pages/methodology.html`
  - `portal/src/scripts/methodology.js`
  - `portal/src/styles/methodology.css`
  - `portal/src/vendor/lfm-graph-studio.js`（52.2 KB 快照，文件头记录来源与 9 本 sha1）
- **改动文件**：
  - `portal/build.mjs`（新增 `buildMethodology()`、`/methodology/` 页面输出、vendor 快照的 sha1 校验告警）
  - `portal/src/pages/*.html` × 10（nav 加「方法论」一项）
  - `portal/src/styles/base.css`（`.topnav` 加横向滚动兜底，见 D9）
  - `portal/src/scripts/book.js`（门面页反链）
  - `portal/README.md`（目录树、阶段进度、已知限制）
- **不改动**：所有 `books/*/*` 原书产物、既有 7 份 `dist/data/*.json`、`/graph/` 与 `/methods/` 的现有行为
- **体积**：dist 净增约 **560 KB**（9 份数据 504 KB + 快照 52 KB + 样式），77.4 MB → 78.0 MB
