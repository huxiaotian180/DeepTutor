# 任务

## 1. 搜索深链（第一批）

- [x] 1.1 `portal/src/scripts/search.js`：重写 `withCP()`，把系列参数插到 hash 之前。
- [x] 1.2 `portal/src/scripts/search.js`：`rule` 结果改指 `/rules/?id=<book>::<ruleId>`；`glossary` 结果改指 `/glossary/#<anchor>`。
- [x] 1.3 `portal/build.mjs`：`buildGlossaryView()` 为每条术语补稳定 `id`（复用 `_data.glossary` 的 id，缺失时按序生成 `glNN`）。
- [x] 1.4 `portal/build.mjs`：`buildSearchIndex()` 的 glossary 条目写 `anchor: g-<slug>-<id>`。
- [x] 1.5 `portal/src/scripts/glossary.js`：术语行输出 `id="g-<slug>-<id>"`；渲染后按 hash 滚动并高亮。
- [x] 1.6 跨系列落点：`rules.js` / `methods.js` / `glossary.js` 在集合过滤前按目标 id 反查所属书，命中后切换系列，避免深链被默认系列裁掉。

## 2. 自检入口（第一批）

- [x] 2.1 `portal/src/scripts/book.js`：门面「自检 N 张」链接追加 `force=1`（保留 `c=` 参数）。
- [x] 2.2 `portal/src/scripts/read.js`：章末自检链接追加 `force=1`（保留 `unit=` 参数）。

## 3. 门面一致性（第二批）

- [x] 3.1 `portal/src/scripts/book.js`：目录编号从 `i` 改为 `i + 1`。
- [x] 3.2 `portal/src/scripts/book.js`：目录时长改为 `Math.max(2, Math.round(bytes / 1000))`。
- [x] 3.3 `portal/src/scripts/book.js`：核心模型区块初始 `hidden`，加载成功后显示并写入卡片数角标；无内容时移除区块与 rail 项。

## 4. 文案一致性（第二批）

- [x] 4.1 `portal/build.mjs`：搜索索引 methodology 条目标题由「方法论」改为「核心模型」。

## 5. 验证

- [x] 5.1 `cd portal && node build.mjs`：构建通过；`glossary.json` 106 条术语全部带 `id`，`search-index.json` 103 条 glossary 条目全部带 `anchor`，锚点与术语 id 完全一致。
- [x] 5.2 浏览器抽查：
  - `rule` 深链落到 `/rules/?id=…`，跨系列（essence → 管理L3）也能聚焦、展开并高亮；
  - 术语深链 `/glossary/#g-he-leadership-essence-gl01` 跨系列切到管理L3，词条滚动到位并带 `hash-hit`；
  - 带 `c=` 的单元深链由 `withCP()` 生成 `.../read/?c=… #uXX`（代码核对，参数已位于 hash 之前）。
- [x] 5.3 门面自检链接实测为 `/review/index.html?slug=…&force=1&c=leadership`；章末自检同样带 `force=1`。
- [x] 5.4 门面实测：目录编号 01–11，时长 `[5,4,5,5,5,5,5,6,6,5,9]`，核心模型标题显示「9 个模型」。
- [x] 5.5 核心模型空态：静态核对 `loadMethodology()`，无内容时 `section.remove()` 并移除 rail 项，不再输出标题与空壳文案。
