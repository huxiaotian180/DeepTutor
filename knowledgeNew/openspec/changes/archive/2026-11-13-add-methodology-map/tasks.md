# Tasks

## 1. 数据管线

- [x] 1.1 `portal/build.mjs` 新增 `buildMethodology(books, pageDataMap)`：遍历 9 本 `page.json`，取 `methodology`，产出 `dist/data/methodology/<slug>.json`
- [x] 1.2 单本数据保留 `methodology` 原字段（`title/structure/problem/outcome/note/entryNodes/mainPath/nodes/edges/constraints/coverage`）不做改写
- [x] 1.3 补 `refs.units`：从 `contentUnits` 抽取被 `nodes[].unitIds` 引用到的单元，形如 `{u01:{label,title}}`
- [x] 1.4 补 `refs.rules`：从 `decisionRules` 抽取被 `nodes[].methodIds` 中以 `r-` 开头的 id，形如 `{r-x:{when,do,because,source}}`
- [x] 1.5 补 `refs.names`：`frameworks.name` ∪ `decisionRules.do`（截前 40 字），覆盖 `methodIds` 全部 `f-*` / `r-*`
- [x] 1.6 产出 `dist/data/methodology-index.json`：`{version, generatedAt, vendorSha1, books:[{slug,title,structure,nodeCount,edgeCount,available}]}`
- [x] 1.7 缺 `methodology` 或 `status !== 'ready'` 的书标 `available:false` 并打印 warn，不中断构建
- [x] 1.8 新增 vendor 指纹校验：抽 9 本 HTML 的 `LFMHoverBridge` 起点到 `LFMGraphStudio` 终点区间算 sha1，与 `methodology-index.json` 记录值比对，不一致打印 warn
- [x] 1.9 构建后实测：9 份单本数据合计 504 KB（单本 14~139 KB，中文 UTF-8 占 3 字节）；`refs` 三表非空；`refs.names` 不含 `r-*`（避免与 `refs.rules` 重复）

## 2. 渲染器快照

- [x] 2.1 从 `ai-reshapes-business-10-lectures-learning.html` 复制 4864–5549 到 `portal/src/vendor/lfm-graph-studio.js`
- [x] 2.2 文件头写入：来源文件与行号、9 本 sha1 `e2c485dca4`（52226 B）、升级步骤说明
- [x] 2.3 确认无语法错误：`node --check portal/src/vendor/lfm-graph-studio.js`
- [x] 2.4 确认 4 个出口齐全：`LFMHoverBridge.contains`、`LFMScrollChain.route`、`LFMGraphMotion.mount/symmetric`、`LFMGraphStudio.mount/ordered`
- [x] 2.5 `build.mjs` 已有 `copyDirRecursive(src/scripts)` 与 `styles`，新增 `src/vendor` → `dist/vendor` 的复制

## 3. 样式：`--dg-*` 重映射

- [x] 3.1 新建 `portal/src/styles/methodology.css`，照原书 121 条 `.diagram-*` 规则移植（选择器与结构不动）
- [x] 3.2 定义全部 56 个 `--dg-*`，值一律指向门户 token：纸面/卡片/文字/线/按钮/连接点/过渡/选中/面板/气泡按 design D3 表归位
- [x] 3.3 三态连线语义落在 token 上：`--dg-wire`→`--accent`、`--dg-wire-inference`→`--signal`、`--dg-wire-feedback`→`--signal`
- [x] 3.4 三色角色（`--dg-tone-0/1/2`、`--dg-num-*-bg/ink`）分别归入 accent 系 / signal 系 / ink-muted 系
- [x] 3.5 `--dg-scrim` → `rgba(31,39,51,.50)`；门户当前只有单一主题（`tokens.css` 仅 `:root`，无 dark 变体），因此不写“深色模式跟随”的分支，全部走 token
- [x] 3.6 页面级布局样式：顶部 tab 条（横向滚动、隐藏滚动条）、画布容器、右详情栏（窄屏底部抽屉）
- [x] 3.7 全文件搜索确认无原书色值残留（`#3c6a60`、`#f4f3ed`、`#253d41`、`#a2763a` 等）

## 4. 页面与切书

- [x] 4.1 新建 `portal/src/pages/methodology.html`：nav（含「方法论」active）+ 标题区 + `#book-tabs` + `#diagram-host` + `#detail-panel`
- [x] 4.2 新建 `portal/src/scripts/methodology.js`：初始化只拉 `methodology-index.json` 渲染 tab
- [x] 4.3 `show(slug)` 实现 design D7：`destroy()` → `host.replaceChildren()` → `requestAnimationFrame` 内 `mount()`，并缓存已加载数据
- [x] 4.4 `structure` 中文映射与 tab 第二行（`层级型 · 14 节点`），书名 `max-width:12em` + 省略 + `title` 全名
- [x] 4.5 `?slug=` 预选；非法或 `available:false` 回落第一本；切书时 `history.replaceState` 同步地址
- [x] 4.6 加载失败与空态：可重试提示，tab 与 nav 保持可用
- [x] 4.7 `build.mjs` 在 `copyPortalShell` 增加 `/methodology/index.html` 输出
- [x] 4.8 实现两张文案映射表（`edgeKind` 9 键 / `role` 3 键），`mount` 前派生 `summary = node.output`、`tag = role[node.role]`、`label = edgeLabel(edge)`（`feedback` 且有 `condition` 时优先显示 `condition`）——数据里没有这三个字段，漏了会导致卡片无摘要、边上无字
- [x] 4.9 浏览器实测：9 本书逐本打开，图能画出来且节点/边数与索引一致

## 5. 详情区 describe

- [x] 5.1 实现 `describe(nodeId, edgeId)` 返回 `DocumentFragment`，挂到 `options.describe`
- [x] 5.2 节点头：序号 + 标题 + 所属部分 + `role` 中文标记（概念/行动/判断）
- [x] 5.3 四段文案按 `structure` 分派（`process`/`decision_tree` 一套，其余一套），沿用原书 `processual` 判断
- [x] 5.4 `evidence === 'inference'` 增加推断标注
- [x] 5.5 关联行动规则：`methodIds` 中 `r-*` 渲染 `<details>` 折叠区，每条 `when → do → because` + 出处；数量写在 summary（`关联行动规则 (5)`）
- [x] 5.6 关联框架：`f-*` 经 `refs.names` 渲染一行「关联框架：A · B · C」
- [x] 5.7 跳章节：`unitIds` 逐个渲染 `/book/<slug>/read/#<unitId>`，文案用 `refs.units[id].label` + `title`
- [x] 5.8 边详情：`condition / handoff / why / source` 四段
- [x] 5.9 引用缺失时跳过该条，不抛错（对应 spec「引用可解析」）
- [x] 5.10 实测：任选 3 本书各点 3 个节点，四段与规则折叠均有内容；点「跳章节」落到正确单元且 hash 命中高亮

## 6. 入口与导航

- [x] 6.1 10 个 `portal/src/pages/*.html` 的 nav 在「图谱」后插入 `<a href="/methodology/">方法论</a>`
- [x] 6.2 `base.css` 给 `.topnav` 加 `overflow-x:auto` + 隐藏滚动条，`brand` 与 `nav-links` 设 `flex:none`
- [x] 6.3 `portal/src/scripts/book.js` 门面页加「看这本书的方法论图 →」，`href` 带 `?slug=<slug>`
- [x] 6.4 反向确认：`ai-career-competition`（精简包）也有方法论图，入口不应被其他降级逻辑拦住
- [x] 6.5 实测导航：26 个路由全部 200，nav 中「方法论」出现在「图谱」与「方法库」之间

## 7. 验证

- [x] 7.1 `node portal/build.mjs` 成功，输出 9 本书 / 77.x MB / 耗时 < 2s
- [x] 7.2 路由冒烟：`/`、`/paths/`、`/paths/<id>/`、`/review/`、`/graph/`、`/methodology/`、`/methods/`、`/rules/`、`/search/`、`/book/<slug>/`、`/book/<slug>/read/` 全部 200 且 console 无报错
- [x] 7.3 切书泄漏测试：9 本书来回切 3 轮，观察画布只有一张图、动画不逐轮变慢
- [x] 7.4 色值检查：`/methodology/` 计算样式里不存在原书绿系值；`--dg-*` 在 `:root` 上解析到的都是门户 token（悬停气泡挂在 body 下也能取到）
- [x] 7.5 响应式：375×812 下 `document.scrollWidth === 375`，nav 与 tab 各自内部可横滚，详情区变底部抽屉
- [x] 7.6 回归既有页面：`/graph/` 4 种视图模式、`/methods/` 搜索与按书筛选、`/rules/` 521 条、`/review/` 抽卡均无变化
- [x] 7.7 体积与耗时记录进 `README.md` 的已知限制/度量段

## 8. 文档同步

- [x] 8.1 `portal/README.md`：目录树补 `src/vendor/`、`methodology.html/js/css`、`data/methodology/`；阶段进度补本能力
- [x] 8.2 `README.md` 已知限制补一条：渲染器为快照副本，原书改版需手工重新取快照（附升级步骤）
- [x] 8.3 `openspec/specs/methodology-map/spec.md` 已在归档前同步：新建主 spec（Purpose + 9 条 Requirement），`openspec validate --specs` 9/9 通过
- [x] 8.4 若实施中出现与 design 不一致的决定，回写 design.md 的 Decisions 并说明原因（沿用本项目既有做法）—— 已新增 `D12: 实施期间的偏差修正（回写）`，6 条：详情栏显隐 `rAF → queueMicrotask`、hovercard 指针事件、`.methodology-main{margin-inline:0}`、隐藏 `.diagram-more`、提取脚本整块跳过 `@keyframes`、`/methods/` 的 `select{min-width:0}`

## 收尾记录（2026-11-13）

全部 task 已完成，`openspec validate add-methodology-map --strict` 通过，主 spec 已同步（`openspec/specs/methodology-map/spec.md`，9 条 Requirement）。

**已可验证**：`node portal/build.mjs` 绿（9 books / 86 nodes / 93 edges / 78.0 MB / 1.0s / 无指纹告警）；`dist` 与 `src` 逐文件 `diff` 一致；11 处 nav 均含「方法论」且在「图谱」与「方法库」之间。

- `5.10` 已验：`/methodology/?slug=good-to-great` 点「第5级经理人」→ `.mt-unit` href `/book/good-to-great/read/#u02` → 落地后 `.unit-item.active` 的 `data-id` 就是 `u02`（另用直链 `#u02` 独立复现）；不存在单元 `#u99` 会回落首单元并提示，无 console 报错。
- **顺带修掉两个真问题**：
  1. 详情栏显隐原来只靠 `requestAnimationFrame`，标签页在后台/被遮挡时 rAF 被挂起 → 用户看到「点了没反应」。改为 `queueMicrotask` 开面板、rAF 只留给 `scrollIntoView`；隐藏标签页下一帧内实测 `hidden=false / display:block / 601×493`。
  2. vendor 在连线列表里塞的「查看详细说明与出处」按钮（`.diagram-more`）会反过来把常驻面板关掉，已用 CSS 隐藏（`display:none`），无可视按钮。

**眼睛验收（2026-11-13 晚，已补上）**：IDE 浏览器视图始终 `visible=false`，`take_screenshot` 一直 `NATIVE_BROWSER_VIEWPORT_UNAVAILABLE`。绕法：新增 `portal/scripts/shoot.mjs`（零依赖，用系统 Chrome 157 的 CDP，需 Node 22+ 的全局 `WebSocket`），一次产出 6 张图 + JSON 量测，落在 `verify/`：`1280-viewport / 1280-fullpage / detail-node / detail-edge / fit-all / 375-fullpage`。看图后挑出并修掉 4 个只在像素上看得见的问题（详见 design.md D12 的 #7–#10）：

1. **画布被 `main` 的内边距缩了一圈**：`base.css` 的 `main{padding:32px 24px}` 对 grid item 同样生效 → 画布比右栏窄 48 px、下移 32 px，与详情卡错行。重置 `.methodology-main` 的 `margin-inline / max-width / padding` 后：画布 846→894 px，`#diagram-host` 与 `.methodology-rail` 的 `top` 都是 352.8。
2. **右栏未选中时全空**（320 px 白块）：改成 `.methodology-rail`（sticky 挂在栅格项上）+ `[hidden]` 时显示虚线提示卡。
3. **「▸关联行动规则」箭头贴字**：`inline-block` 伪元素会折叠 `content` 的尾随空格，改成 `content:"▸"` + `margin-right`。
4. **书级说明把画布推低**：`#book-note` 移出 `<main>`，跨两列 + `max-width:76ch`。

看图确认没问题的：卡片文字不溢出、六张卡片零重叠（`nodeOverlaps: 0`）、7 条边标签全部可见、配色全对（`fill:none` / `stroke rgba(61,90,128,.45)`）、详情四段 + 规则折叠 + 边详情文字完整、宽窄两个视口均无整页横滚、console 零报错。

**一个已知遗留（原书即如此，不是缺陷）**：画布是固定高 + 内部竖向滚动（原书 `calc(100dvh - 170px)` 同理），1280×900 下可视 594 px / 内容 1351 px，首屏只能看到前两到三张卡片。工具条的「查看全图」已验真实可用：点后 `scrollH === clientH === 594`，整张缩到 38% 一张图看完（字小，用于看结构而非阅读）。

**遗留已清零**：`portal/.scratch/`（提取脚本的临时目录）已删除；`verify/original/`（原书对照的空壳）已删除。归档目录里现在只有 4 份工件 + `verify/` 下 6 张验收图。

