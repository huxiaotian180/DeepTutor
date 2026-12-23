# Design

## Context

**原书里那张图是什么**：每本 `<slug>.html` 的「04 行动规则」页有两个子视图（`方法论卡片` / `方法论关系图`），后者由 4 个内联 IIFE 渲染，全部用 `window.*` 暴露自己：

| 模块 | 行号 | 体积 | 出口 | 职责 |
|---|---|---|---|---|
| `LFMHoverBridge` | 4864–4875 | 0.6 KB | `{contains}` | 悬停命中判定 |
| `LFMScrollChain` | 4877–4928 | 3.4 KB | `{route}` | 全屏 / 滚动链 |
| `LFMGraphMotion` | 4932–5003 | 4.2 KB | `{mount, symmetric}` | 连线流动 + 方向演示 |
| `LFMGraphStudio` | 5007–5548 | 43.2 KB | `{mount, ordered}` | 布局 + 工具栏 + 全屏 |

合计 **52.2 KB（4864–5549，52226 B）**，9 本 HTML 该区间 **sha1 完全一致**（`e2c485dca4`）——说明它们是同一个生成器的产物，抽一份即覆盖全部。

`mount(host, options)` 的签名是纯渲染式，业务数据全部由调用方传入：

```js
mount(host, {
  language,                       // 'zh-CN' | 'en'
  kind: 'methodology',            // 影响标题眉标与列宽策略
  title,                          // 「AI 重塑商业10讲 · 全文方法论层级」
  nodes: [{id, title, summary, tag, ...}],
  edges: [{id, from, to, kind, label, ...}],
  mainPath,                       // 有则按其排序，否则按源顺序
  onSelect,                       // 点节点回调
  detail,                         // 详情容器（可空）
  describe,                       // (nodeId, edgeId?) => DocumentFragment
})
// 返回 { refresh, hide, motion, destroy }
```

**数据实测**（9 本 `page.json.methodology`，全部 `status: ready`）：

| slug | structure | 节点 | 边 | 原始 JSON |
|---|---|---|---|---|
| `ai-career-competition` | process | 6 | 7 | 14 KB |
| `ai-reshapes-business-10-lectures-learning` | hierarchy | 14 | 13 | 23 KB |
| `good-strategy-bad-strategy-learning` | hierarchy | 5 | 6 | 17 KB |
| `the-crux-learning` | decision_tree | 9 | 12 | 31 KB |
| `good-to-great` | process | 7 | 7 | 10 KB |
| `leadership-challenge-7-learning` | process | 17 | 17 | 33 KB |
| `storm-learning` | process | 8 | 7 | 17 KB |
| `toad-counseling` | process | 13 | 16 | 27 KB |
| `zhineng-ai-era-learning` | causal | 7 | 8 | 14 KB |
| **合计** | 4 种 | **86** | **93** | **187 KB** |

字段实测（9 本并集）：

- `node`：`id, title, role, input, action, output, check, unitIds, methodIds, evidence, sources`
- `edge`：`id, from, to, kind, condition, handoff, why, evidence, source`
- `role` 值域：`concept` / `action` / `decision`
- `methodIds` 是**两套 id 混用**：`f-*`（框架）与 `r-*`（决策规则）
- `sources[]`：`{source, sourceIds[], quote}`

**样式实测**：`.diagram-*` 121 条规则 + **56 个 `--dg-*` 变量**（原书第 1352–1379 行，亮/暗两套）。`--dg-*` 是独立命名空间，与门户 `tokens.css` 唯一重名的是 `--font-display`（同义，可直连）。

**原书 `describe()` 的依赖**（门户需重建）：`nodes` + `names`（`frameworks.name` ∪ `decisionRules.do`）+ `units`（`contentUnits` → label/title）+ `ruleCards`（`decisionRules` 全文）。这四样都在 `page.json` 里，门户可直接重建。

**关键陷阱：渲染器不自带文案映射**。数据里 `edge` 只有 `kind`，**没有 `label` 字段**；`node` 只有 `output` / `role`，**没有 `summary` / `tag`**。原书是在调用处补的：

```js
nodes: model.nodes.map(n => ({...n, summary: n.output, tag: role[n.role]})),
edges: model.edges.map(e => ({...e, label: edgeLabel(e)})),
```

两张映射表必须由门户自带（9 本 `kind` 值域固定，不重复写进 9 份 JSON）：

| `kind` | 标签 | | `kind` | 标签 |
|---|---|---|---|---|
| `main` | 接着做 | | `contains` | 包含 / 属于 |
| `branch` | 满足条件才做 | | `causes` | 促成 / 导致 |
| `feedback` | 返回修正（有 `condition` 时优先显示 condition） | | `prerequisite` | 先要具备 |
| `supports` | 提供支持 | | `parallel` | 并行 / 并列 |
| | | | `contrasts` | 对比 |

| `role` | 标记 |
|---|---|
| `concept` | 概念与机制 |
| `action` | 行动节点 |
| `decision` | 判断与分支 |

9 本实际用到的 `kind` 是 6 种（`main / branch / feedback / contains / supports / causes`），其余 3 种保留在映射表里以防上游扩写。

## Goals / Non-Goals

**Goals**

- `/methodology/` 一页看一本书的骨架，切换书即时换图，切换后无监听器泄漏
- 图**原样**：布局算法、边路由、边标签、缩放 / 适合宽度 / 查看全图 / 方向演示 / 全屏全部保留
- **观感与门户一致**：不出现原书那套偏绿色板
- 点节点能看到四段说明 + **关联行动规则**（就地折叠）+ **跳章节**

**Non-Goals**

- 不做跨书合并视图（9 本叠一张会让层级感消失）
- 不做图内编辑 / 不做节点搜索之外的筛选（原书的搜索框保留，不扩展）
- 不改原书产物，不动 `books/*/*`
- 不做规则库深链（理由见 D8）

## Decisions

### D1: 独立路由 `/methodology/`，不做 `/graph/` 的第 5 个视图

**决定**：新建页面，导航插在「图谱」之后。

**理由——画布宽度算术**。渲染器布局是硬编码「每行最多 3 张卡」（`for (let i=0;i<ready.length;i+=3)`），卡片测量宽 228 px：

```
最小可用画布宽 ≈ 3 × 228 + 2 × 间距 + padding ≈ 750 px
```

若挤进 `/graph/` 的三栏（260 侧栏 + 320 详情）：

| 视口 | 左侧列表方案画布宽 | 结论 |
|---|---|---|
| 1280 | 1280 − 260 − 320 = **700** | 卡死在 3 列边缘 |
| 1024 | 444 | 掉成 1 列 |
| 768 | 188 | 不可用 |

顶部 tab 方案在 1280 下画布 960 px，稳定 3 列。

**否决的替代**：`/graph/` 增第 5 个 `视图模式`——语义上更省一个路由，但会把这个图逼进单列长条，等于毁掉它的价值。

### D2: 4 个 IIFE 整块快照为 `portal/src/vendor/lfm-graph-studio.js`

**决定**：一次性复制原书 4864–5548 到 `portal/src/vendor/lfm-graph-studio.js`，文件头写入出处与指纹：

```js
// vendored from ai-reshapes-business-10-lectures-learning.html:4864-5549
// 9 本书该区间 sha1 = e2c485dca4（52226 B，全部一致）
// 升级方式：从任一本书重新整段复制，更新 sha1，跑一遍 /methodology/ 验收
```

`build.mjs` 增加一条校验：构建时抽样计算 9 本书该区间的 sha1，若与 `methodology-index.json` 里记录的值不符，打印 warn（不阻断构建）。这样"原书改版了但门户没跟"能被看见。

**否决的替代**：
- **build 期自动切片**：需要按 `window.LFMGraphStudio=` 锚点 + 配对的 IIFE 边界解析，书一改写格式就崩，且每次构建都要读 4 MB × 9。收益不抵脆弱性。
- **不抽、iframe 嵌原书**：见 D3 的实测否决。

### D3: 门户配色覆盖 `--dg-*`，语义对齐而非照搬

**决定**：`methodology.css` 里重写全部 56 个 `--dg-*`，值一律指向门户 token；**不复制原书的色值**。

关键映射（其余同族变量按语义归入）：

| 原书变量 | 语义 | 门户值 |
|---|---|---|
| `--dg-paper` / `--dg-dot` | 画布底 / 点阵 | `var(--paper)` / `var(--line)` |
| `--dg-card` / `--dg-card-border` / `--dg-card-shadow` | 卡片 | `var(--surface)` / `var(--line-strong)` / `var(--sh-1)` |
| `--dg-ink` / `--dg-summary` / `--dg-tag` | 三级文字 | `var(--ink)` / `var(--ink-soft)` / `var(--ink-muted)` |
| `--dg-line` / `--dg-heading-bg` | 分隔 / 标题带 | `var(--line)` / `linear-gradient(120deg, var(--accent-soft), var(--paper-deep))` |
| **`--dg-wire`** / `--dg-arrow` | **材料依据** | **`var(--accent)`** `#3d5a80` |
| **`--dg-wire-inference`** / `--dg-arrow-inference` | **整合推断** | **`var(--signal)`** `#c9a227`（虚线） |
| **`--dg-wire-feedback`** / `--dg-arrow-feedback` | **反馈 / 回路** | **`var(--signal)`** |
| `--dg-sel-border` / `-ring` / `-shadow` | 选中态 | `var(--accent)` / `var(--accent-strong)` / `var(--sh-2)` |
| `--dg-tone-0/1/2` + `--dg-num-0/1/2-*` | 概念 / 行动 / 判断三色 | accent 系 / signal 系 / ink-muted 系 |
| `--dg-scrim` | 全屏遮罩 | `rgba(31,39,51,.50)` |

**为什么这个映射成立**：原书用「蓝 = 材料、金 = 推断」表达证据强度，门户的 `--accent`（蓝）与 `--signal`（金）刚好承担同一对语义，不是硬凑。

**否决的替代**：
- **保留 `--dg-*` 原值**：观感与门户割裂（原书偏绿 `#3c6a60` vs 门户 `#3d5a80`），用户已明确要求"配置和现在这个站点颜色保持对应"。
- **iframe 嵌原书 HTML**：实测原书无 `location.hash` / `hashchange` / `searchParams`，无法深链到「04 → 方法论关系图」，只能落在默认 tab；改 9 本 4 MB 产物的代价远大于抽 52 KB。

### D4: 顶部书签 tab，标 `structure` 与节点数

**决定**：

```
┌────────────────┬─────────────────┬──────────────┐
│ AI 重塑商业10讲  │ 《好战略，坏战略》 │ 从优秀到卓越  │
│ 层级型 · 14 节点 │ 层级型 · 5 节点  │ 流程型 · 7 节点│
└────────────────┴─────────────────┴──────────────┘
```

- 书名取 `meta.title`，CSS `max-width: 12em` + 省略号，`title` 属性给全名
- 第二行 `structure` 中文映射：`process→流程型`、`hierarchy→层级型`、`decision_tree→决策树`、`causal→因果型`；未知值原样显示
- 超过一屏时 tab 条横向滚动（`overflow-x:auto`，隐藏滚动条），与 nav 同一套兜底

**理由**：用户切书前就能知道"会看到什么形状的图"（4 种 `structure` 对应不同布局分支），避免点进去才发现是 5 个节点的短线图。

### D5: 数据按书拆分，`refs` 三张映射表随书下发

**决定**：`build.mjs` 新增 `buildMethodology()`：

```
dist/data/methodology-index.json     // 9 条摘要
dist/data/methodology/<slug>.json    // 单本全量，切换时才拉
```

**索引契约**：

```json
{
  "version": 1,
  "generatedAt": "…",
  "vendorSha1": "e2c485dca4",
  "books": [
    { "slug": "…", "title": "…", "structure": "hierarchy",
      "nodeCount": 14, "edgeCount": 13, "available": true }
  ]
}
```

**单本契约**：

```json
{
  "slug": "…", "title": "…", "structure": "hierarchy",
  "problem": "…", "outcome": "…", "note": "…",
  "entryNodes": ["m-root"], "mainPath": [],
  "nodes": [ /* 原样 11 字段，不改写 */ ],
  "edges": [ /* 原样 9 字段，不改写 */ ],
  "constraints": [ … ], "coverage": [ … ],
  "refs": {
    "units": { "u01": { "label": "第一讲", "title": "AI 的本质与商业空间逻辑" } },
    "rules": { "r-demand-origin": { "when": "…", "do": "…", "because": "…", "source": "…" } },
    "names": { "f-lever": "杠杆模型", "r-demand-origin": "以底层需求为原点" }
  }
}
```

**为什么带 `refs`**：`describe()` 需要 `units`（跳章节按钮文案）、`rules`（关联行动规则折叠区）、`names`（`methodIds` → 可读名）。这三张表只包含本书被引用到的条目，不做全量镜像。

**为什么按书拆**：切书本来就该懒加载；187 KB（字符数）全量一次吃没必要。**实测字节数 14~139 KB（合计 504 KB）**——中文字段 UTF-8 占 3 字节，所以按字节看是字符数的 3 倍，且 `refs.rules` 占单本 50~77%（最长的是 `the-crux-learning` 的 139 KB，因为它的 9 个节点引用了大量决策规则）。考虑到静态托管通常开 gzip（中文+重复字符串压缩率很高），不做二次拆分：拆出去会让 `describe` 从同步变异步，增加切节点时的状态管理复杂度，不值。

**构建告警**（不阻断）：某书 `methodology` 缺失或 `status !== 'ready'` → `available: false`，tab 置灰显示「暂无方法论图」。

### D6: 重建 `describe()`，右栏承载四段说明 + 规则折叠 + 跳章节

**决定**：门户自己实现 `describe(nodeId, edgeId)`，产出 `DocumentFragment` 交给 `LFMGraphStudio`：

```
┌ 节点详情 ────────────────────┐
│ 02  概念与机制                │
│ 第一部分 · 重塑商业的底层逻辑   │
│ [材料依据]                    │
│                               │
│ 已知条件  读了总纲，进入第一…    │
│ 具体怎么做 把第一至三讲归并为…   │
│ 会得到什么 理解认知前提与稀缺…   │
│ 怎么确认  能否说明这三讲如何…    │
│                               │
│ ▸ 关联行动规则 (5)             │   ← 就地 <details> 折叠
│     站今天判断未来 → …          │      when → do → because + 出处
│ ⤴ 第一讲 · AI 的本质…           │   ← 跳 /book/<slug>/read/#u01
└───────────────────────────────┘
```

- 四段标题按 `structure` 分派：`process` / `decision_tree` 用「开始前有什么 / 具体怎么做 / 会得到什么 / 怎么确认」，其余用「已知条件 / 这一步说明什么 / 可以得出什么 / 怎么确认」（沿用原书 `processual` 判断）
- `evidence === 'inference'` 的节点标注「根据材料作出的推断（不是原文直接结论）」
- `methodIds` 分两路解析：`r-*` → `refs.rules` 渲染折叠区；`f-*` → `refs.names` 渲染一行「关联框架：A · B · C」
- `unitIds` → 按钮 `/book/<slug>/read/#<unitId>`，跳章节
- 边详情（点边标签）沿用：显示 `condition / handoff / why / source`

### D7: 切书 = `destroy()` → 清空 → `mount()`

**决定**：模块内维持单一引用：

```js
let current = null;              // { diagram, slug }
function show(slug) {
  if (current) { current.diagram?.destroy?.(); host.replaceChildren(); }
  const data = await load(slug); // 已加载的走内存缓存
  current = { slug, diagram: window.LFMGraphStudio.mount(host, {…}) };
}
```

**理由**：原书里 `mount()` 一生只跑一次，**从没被反复调用过**。它内部挂了 `ResizeObserver`、`window.resize`、`document.fonts` 监听和 `LFMGraphMotion` 的动画集，`destroy()` 正是为回收这些准备的。切书不调 `destroy()` 会累积监听器——这是"抽出来复用"才会出现的新 bug 类，必须在实现时写死。

**附加约束**：`mount()` 在宿主宽度为 0 时不会正确布局（原书靠 `ResizeObserver` 兜底）。切书后新容器的第一次 `mount` 必须发生在**可见状态**下——tab 切换先改可见性、再 `requestAnimationFrame` 里 mount。

### D8: 不做 `/rules/?r=<id>` 深链（**可否决**）

**决定**：关联规则只在右栏就地折叠，不提供跳转规则库的入口。

**理由**：
1. 信息无增量——折叠区已给 `when / do / because / source` 全字段，跳过去看到的是同一条规则。
2. 落点是死胡同——`/rules/` 目前只有「按书分组 + 关键词筛」，没有跨书对照，跳进去只能往回走。
3. 扩大回归面——要动 `rules.js`（钉住 + 滚动 + 高亮）并重跑 521 条规则的搜索/筛选回归，为一个零增量链接不划算。

**保留潜力**：`methodology.nodes[].methodIds` 同时含 `f-*` 与 `r-*`，将来规则库若支持"跨书同主题规则"，补 `?r=` 才有意义。

**否决方式**：若坚持要做，改本决定 + 在 tasks 增一节「规则库深链」，成本约 15 行代码 + 一轮回归。

### D9: 导航加第 8 项，并给 `.topnav` 补横向滚动兜底

**决定**：11 个页面模板（10 个现有 + 新的 `methodology.html`）的 nav 在「图谱」后插入 `<a href="/methodology/">方法论</a>`；同时改 `base.css`：

```css
.topnav { overflow-x: auto; scrollbar-width: none; }
.topnav::-webkit-scrollbar { display: none; }
.topnav .brand { flex: none; }
.topnav .nav-links { flex: none; }
```

**理由——这是个被放大的既有缺陷**。当前 7 项在 375 px 下已经超出视口：

```
brand(≈105) + padding(24) + gap(12)
+ 书架(46) 路线(46) 自检(46) 图谱(46) 方法库(59) 规则库(59) 搜索(46) + gap(8×6=48)
≈ 537 px  >  375 px
```

`.topnav` 既无 `overflow-x` 也无 `flex-wrap`，溢出会撑宽整页。加第 8 项（方法论 59 + gap 8）后约 **604 px**。导航本来就有横向滚动兜底，不加则手机端整页可横拖。

**否决的替代**：375 px 下把 nav 收进「更多」菜单——改动面远大于本需求，且引入新的交互状态。

### D10: 门面页反链

**决定**：`/book/<slug>/` 在「这本书出现在 N 条问题路线」旁新增：

```html
<a class="btn-ghost" href="/methodology/?slug=<slug>">看这本书的方法论图 →</a>
```

**理由**：解决"我正在看这本书，不知道有骨架图"的发现性问题。成本约 5 行，价值高于规则库深链（D8）。

### D11: `?slug=` 决定初始书，非法值回落第一本

**决定**：`/methodology/?slug=xxx` 预选该书；`slug` 不在索引中或 `available: false` → 回落索引第一本，不报错、不空白。

**理由**：反链与分享都需要可寻址；回落规则与 `methods.js` 的 `?m=` 无效键降级（退全量）保持同一哲学——**坏参数降级，不卡死**。

### D12: 实施期间的偏差修正（回写）

以下 6 条是实施与浏览器验收阶段发现、与 D3/D6/D7/D9 原写法**不一致**的决定，均已在代码中落地。列在此处是为了让下一个改动本能力的人不必重新踩一遍。

| # | 原设计 | 实际做法 | 原因 |
|---|---|---|---|
| 1 | D6：点节点后靠 `requestAnimationFrame` 把 `detail.hidden` 置回 `false` | 改 `queueMicrotask` 开面板，`requestAnimationFrame` 只留给窄屏 `scrollIntoView` | 标签页在后台或被遮挡时 rAF 被挂起，用户看到「点了没反应」。显隐是状态变更，不该依赖动画帧；滚动定位是纯视觉行为，掉一帧无影响 |
| 2 | D3：`--dg-*` 重映射即可，交互不另加规则 | 追加 `.diagram-hovercard.is-visible{pointer-events:none}`；`≤640px` 时 `.diagram-hovercard{display:none}` | vendor 在气泡可见时给 `pointer-events:auto`，气泡中心会盖住卡片/连线标签，吃掉第一次点击；窄屏下气泡宽 `calc(100vw - 24px)` 几乎铺满，只剩遮挡作用 |
| 3 | D4/D3：未提栅格列宽约束 | `.methodology-main{margin-inline:0;width:100%}` | `base.css` 的 `main{margin:0 auto}` 会作用到 `/methodology/` 的 `<main>`；它同时是 grid item，inline 轴一有 auto 外边距，`stretch` 对齐即被取消，宽度退化为 `fit-content`，再被 `.diagram-sizer` 内联 `width`（stage 宽 × zoom）驱动成 754 px —— 375 px 下整页横滚 395 px。`justify-self:stretch` 无效，只有清掉 auto 外边距才生效 |
| 4 | D6：`options.detail` 交给 vendor 管显隐 | 右栏常驻，追加 `.methodology-main .diagram-more{display:none}` | vendor 在 `onSelect` 里会追加「查看详细说明与出处」按钮 toggle 面板 —— 那套交互属于原书「点击才展开」的布局。门户右栏常驻，这个按钮只会把刚出现的内容关掉 |
| 5 | D3：从原书抽 `.diagram-*` 规则做重映射 | 提取脚本必须整块识别 `@keyframes`（`portal/scripts/extract-diagram-css.mjs`），输出前断言花括号净值为 0 | 按第一个 `}` 切分的朴素解析器会把 `@keyframes dg-draw{from{…}to{…}}` 切碎，错位后吞掉紧随的 `.diagram-flow{fill:none;stroke:…}` 并留下孤立 `}`。花括号不平衡会让 CSSOM 丢弃整条规则，症状是 SVG 路径 `fill` 回落 `rgb(0,0,0)` —— 画布整片纯黑，且不报任何错 |
| 6 | 不在本 change 范围内 | `.lib-toolbar select{min-width:0;max-width:100%}` | 回归 `/methods/` 时发现 `#book-select` 的 `min-width:auto` 被最长 option 顶开，375 px 下溢出 118 px。与本能力正交，但同属「小屏整页横滚」这一验收项，顺手修掉 |
| 7 | D3/D4：右栏未选中时整个 `<aside>` 带 `hidden` | 右栏改为 `.methodology-rail`（sticky 挂在栅格项上），`#detail-panel[hidden]` 时用相邻选择器显示 `.rail-hint` 虚线提示卡 | 320 px 的常驻列在未选中时是全空，看起来像「没加载完」。把待选区显式化成一句提示，不用改 vendor 对 `detail.hidden` 的接管 |
| 8 | D4：未约束列宽与内边距 | `.methodology-main{margin-inline:0;max-width:none;padding:0}` | `base.css` 的 `main{margin:0 auto;padding:32px 24px}` 也命中这里：画布因此比右栏窄 48 px、整体下移 32 px，与详情卡错行。与 #3 同一类坑（全局元素选择器遇上 grid item） |
| 9 | — | `.mt-rules > summary::before{content:"▸";margin-right:5px}`，不写 `content:"▸ "` | `inline-block` 的伪元素会把尾随空格折叠掉，箭头直接贴在「关联行动规则」上 |
| 10 | D6：书级说明在左列顶部 | `#book-note` 移出 `<main>`，改 `grid-column:1/-1` + `max-width:76ch` | 它留在左列会把画布推低 ~60 px，右栏就跟画布错行；跨两列后画布与详情卡顶对齐 |

其中第 5 条是本能力唯一一个**静默失败**类风险：CSS 解析错误不抛异常、不进 console，只表现为样式没生效。因此 `methodology.css` 的 vendor 段不允许手工编辑，一律由脚本生成并跑双断言（花括号平衡 + 无硬编码色值）。

第 3/8/10 条同属一类：`base.css` 里针对全局 `main` 的 `margin:0 auto` 与 `padding:32px 24px`，会在 `<main>` 变成 grid item 时改变对齐与宽度，而且**不报错、只在像素上看得出来**。改 `base.css` 前先确认目标页的 `<main>` 是否在某处 grid 里。

## Risks / Trade-offs

| 风险 | 影响 | 缓解 |
|---|---|---|
| 52 KB 快照与原书脱钩 | 原书改版后门户仍是旧图 | 文件头写 sha1；构建时抽样校验 9 本该区间并 warn；升级路径写进注释 |
| `mount()` 反复调用泄漏 | 切几次书后动画/监听叠加、掉帧 | D7 强制 `destroy()` + `replaceChildren()`；验收时切 9 次书测 `getEventListeners` 或观察帧率 |
| 门户配色覆盖不全 | 图上出现原书绿色残留 | 56 个变量逐个映射（不做"能跑就行"的部分覆盖）；验收时截图比对色值 |
| 375 px 下图不可用 | 手机端体验差 | 图本身保留横向滚动（原书即如此）；详情栏在窄屏改为底部抽屉（复用 `graph.css` 的 `.graph-detail.open` 模式） |
| 新增 300 KB 数据 | dist 体积 77.4 → 77.7 MB | 按书懒加载，单次请求 ≤ 40 KB |

## Migration Plan

1. 先落数据管线（`buildMethodology()` + 两份 JSON），用 `curl` 验契约，不动前端
2. 再落 vendor 快照与样式，做一个最简 `/methodology/` 页面只渲染图（无详情栏、无 tab），浏览器验渲染是否与原书一致
3. 补顶部 tab + `?slug=` + `destroy()` 生命周期
4. 补右栏 `describe()`（四段 + 规则折叠 + 跳章节）
5. 最后统一改 nav（11 处）+ `.topnav` 溢出兜底 + 门面页反链
6. 回归：全站 26 个路由冒烟 + 既有页面 375 px 无横向滚动

**回滚**：本 change 只新增文件 + 修改 nav 与 `base.css`。回滚 = 删 `portal/src/{pages,scripts,styles,vendor}` 下 4 个新文件 + 还原 11 处 nav 与 `base.css` 三行；数据 JSON 由构建自动清理，无需手工。

## Open Questions

无。以下 5 项是**代用户拍板、可否决**的决策，改任一决定只需改本文档对应条目再动工：

| # | 决定 | 可否决点 |
|---|---|---|
| 1 | 独立路由 `/methodology/`（D1） | 若坚持放进 `/graph/` 当第 5 视图，画布会掉成 1~2 列 |
| 2 | 命名用「方法论」，页面 `<h1>` 写「各书方法论关系图」（D4） | 与 `/methods/`（方法库）同屏易混，可改叫「方法论图」 |
| 3 | 不做规则库深链（D8） | 要做则补 `rules.js` 的 `?r=` + 一轮回归 |
| 4 | 保留原书整套工具条，含「方向演示」「全屏」（D2/D6） | 若嫌重可裁掉 motion 模块（省 4.2 KB），但「方向演示」会消失 |
| 5 | 门面页反链（D10） | 不需要可删，不影响主功能 |

## 附：原书代码定位（实现时按此取快照）

```
ai-reshapes-business-10-lectures-learning.html
  4864–4875  LFMHoverBridge
  4877–4928  LFMScrollChain
  4932–5003  LFMGraphMotion
  5007–5548  LFMGraphStudio
  1352–1379  --dg-* 变量（亮/暗两套）
  1452–1712  .diagram-* 样式
  5790–5866  原书调用方（describe / select / mount 参数示例，仅供对照，不复制）
  5850–5856  特别是这一行，是 mount 的完整参数样例
```
