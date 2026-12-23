# Tasks

## 1. 证据数据层（build.mjs）

- [x] 1.1 新增 `buildEvidence(books)`：仅处理 `hasLearnkb` 的书；`ai-career-competition` 跳过并计入 `skipped.noLearnkb`
- [x] 1.2 实现 `splitEvidencePages(md)`：按 `/<!--\s*PDF 页 (\d+)\s*-->/` 切分，返回 `[{ p, text }]`；`text` 只做 `trim()` 与连续空行压缩，**不做任何改写**
- [x] 1.3 校验页数：与 `source_manifest.sources[0].pages` 比对，不一致时 `warnings.push()` 并在摘要打印；不阻断构建（实测 7 本书各差 1–13 页，均为空白页）
- [x] 1.4 实现锚点：`unit/glossary/framework/rule` 由 `source` 串解析为页数组；`claim` 走 `sourceIds → page_map → pdf_page`，无 `sourceIds` 时才退回解析 `source`
- [x] 1.5 丢弃越界锚点（页码不存在于 `pages`）并计数（`skipped.outOfRange`）
- [x] 1.6 输出 `dist/data/evidence/<slug>.json`，`schemaVersion: "portal/evidence-v1"`，紧凑 JSON（不 pretty，省一半字节）
- [x] 1.7 主流程串联 + 摘要打印：`Evidence: 8 books, 2053 pages (anchors claim 3769)`
- [x] 1.8 新增 `portal/scripts/check-evidence.mjs`：6 项校验（页码唯一升序 / 锚点 ⊆ pages / claim 锚点数 == claims 数 / 抽样页可在 full_text 找到 / manifest 页数比对 / **引文可在锚点页定位**）

## 2. 抽屉组件（共享）

- [x] 2.1 新增 `portal/src/styles/evidence.css`：桌面 520px 右侧抽屉、≤720px 全屏；`pre-wrap` 正文；页码标签条横滑；`prefers-reduced-motion` 关闭动画；移动端 `env(safe-area-inset-*)`
- [x] 2.2 新增 `portal/src/scripts/evidence-drawer.js`，导出 `openEvidence({ slug, pages, title, claimText, focusPage, subtitle, anchor, trigger, onClose })`：
  - 首次调用按 slug `fetch('/data/evidence/<slug>.json')`，模块级 `Map` 缓存（含 `prefetchEvidence`）
  - 页码标签条 + 当前页文本；会话 token 防止竞态（连点/关闭后返回）
  - `Esc` / 关闭按钮 / 遮罩点击关闭，关闭后焦点回触发元素
  - 失败态：`该书的原文数据不可用`（不抛异常、不空白）
- [x] 2.3 高亮：传入 `claimText` 时取其前 24 字查找，命中 `<mark>`；未命中不提示。**实现偏差见 design 修订 R3（改为原文引文 + 空白折叠匹配）**
- [x] 2.4 可访问性：`role="dialog"` + `aria-modal="true"` + `aria-labelledby`；打开时焦点进抽屉，`Tab` 循环限制在抽屉内

## 3. 阅读页接入

- [x] 3.1 `read.html` / `book.html` / `review.html` / `search.html` 各加 `evidence.css`
- [x] 3.2 `read.js` 扩展 hash 解析：支持 `#u05@p64`；`hashchange` 时若页不同则同步抽屉；`#u05` 旧链接不自动开抽屉
- [x] 3.3 单元底部溯源段改为可点按钮：「原文 · PDF 第63–79页」→ 打开抽屉（不指定 focus，由抽屉选有实质内容的页）
- [x] 3.4 `renderSegments` 的段级 chip 旁增加「原文 Pxx」次级按钮，点首个锚点页
- [x] 3.5 无 evidence 数据（`ai-career-competition`）时隐藏入口：`units[].pages` 缺失即不渲染，无禁用态

## 4. 复习页接入

- [x] 4.1 `review.js` 答案区溯源行：保留「回到原文 →」，新增「看原文 P64」按钮（页码取卡片 `pages`）
- [x] 4.2 点击打开抽屉，`claimText` 传 `card.quote`（原文引文），无 quote 的卡退回答案首条
- [x] 4.3 卡片无 `pages` 字段时不渲染该按钮
- [x] 4.4 `build.mjs` 复习卡新增 `pages: number[]` 与 `quote: string`（不改变原有字段与卡片 id）

## 5. 门面页与搜索页接入

- [x] 5.1 `book.js`：术语/框架/规则出处改为按钮，`data-ev-kind/id` + 事件委托，打开抽屉
- [x] 5.2 `search.js`：结果出处旁渲染「看原文」，`data-ev-slug` 支持跨书加载；仅 `hasLearnkb` 且类型可映射的条目渲染
- [x] 5.3 兜底：条目无锚点时抽屉显示「该条目没有页码锚点」，不做「最接近单元页」的猜测（**按钮不显示页码**，因门面页/搜索页只知道条目 id，页码由 anchors 反查）

## 6. 验收

- [x] 6.1 连续两次构建：`evidence/*.json`、`review/*.json`、`units.json`、`search-index.json`、`graph.json` 共 19 个目标字节一致；`review-index.json` 仅 `generatedAt` 时间戳不同（既有设计，非本次引入）
- [x] 6.2 `node portal/scripts/check-evidence.mjs` 全绿：8 本书 / 2053 页 / 3769 claims / 5650 锚点 / 引文可定位 298/298
- [x] 6.3 页码正确性：由「人工抽 20 条」升级为脚本全量校验——2978 条带锚点 claim 的原文引文，折叠空白后 2966 条（99.6%）能在锚点页内定位；剩余 12 条为跨页引文
- [x] 6.4 `#u05@p64` 直接访问定位到 P64 且 hash 保留；`#u05` 旧链接行为不变
- [x] 6.5 移动端 390px 抽屉全屏、正文可滚、关闭可达（CDP 实测面板宽度 390）
- [x] 6.6 体积实测：`dist/data/evidence` **3.8MB**（2053 页，8 本，单本 146KB–798KB），`dist/` 合计 82.5MB。**超出原定 ≤2.5MB 预算**，见 design 修订 R1
- [x] 6.7 CDP 截图 6 张：`read-drawer-desktop` / `read-deeplink-p64` / `review-drawer`（含高亮）/ `book-drawer` / `search-drawer` / `read-drawer-mobile`
- [x] 6.8 新增 `portal/scripts/check-evidence-ui.mjs`：8 组场景 **28 条断言**全绿（原计划外新增，零依赖 CDP）

## 7. 实现期新增（原任务未列）

- [x] 7.1 `units.json` 回填 `units[].pages`：阅读页据此显示页码，无需为两个页码预取整本原文（evidence JSON 只在开抽屉时加载）
- [x] 7.2 `pagesFromSource()` 支持一个 source 串里的多个页码区间（`…PDF第17–18页；…PDF第19–28页` → `[17..28]`）
- [x] 7.3 复习卡页码以 `anchors.claim` 为准，覆盖 `source` 串只写单页的情况（实测校正 19 张卡）
- [x] 7.4 抽屉初始页规则：显式 focus > 能定位引文的页 > 首个 ≥40 字页 > 锚点首页；显式 focus 不在锚点集合内时回落（不扩充集合）
- [x] 7.5 `check-evidence-ui.mjs` 断言「带原文引文的卡打开抽屉必现 1 处 `<mark>`，页头显示已定位」
- [x] 7.6 `check-evidence-ui.mjs` 补两条反向断言：`#u05@p9999` 回落到锚点集合内（实测 P63）；无引文的卡不出 `<mark>`、不提示「未找到」
