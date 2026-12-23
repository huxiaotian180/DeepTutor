# Tasks

## 1. 构建期抽取（build.mjs）

- [ ] 1.1 新增 `buildTensions(books, pathsData)`，串联进主流程并输出 `dist/data/tensions.json`（`schemaVersion: "portal/tensions-v1"`）
- [ ] 1.2 实现 `parseSide(str)`：正则 `^([a-z0-9-]+)/(u\d+)：(.+)$`；`slug` 与 `unitId` 必须命中 `units.json.byBook`，否则 `href = null` 且 warn
- [ ] 1.3 `cross` 条目：遍历 18 条路线，产出 `{ id: 'path:<pathId>', kind, cluster, question, sides[2], tension, boundary, action, pathId, pair, confidence, audience }`
- [ ] 1.4 `pair` 计算：`[slugA, slugB].sort().join('|')`；相同 slug 生成 `slug|slug`
- [ ] 1.5 `within` 条目：遍历各书 `page.json.relationships` 中 `type === 'contrasts'`，产出 `{ id: 'rel:<slug>::<relId>', kind, slug, bookTitle, sides[2], explanation, source, pair: '<slug>|<slug>' }`
- [ ] 1.6 端点文案解析：`f-` → `frameworks.name` + `oneLine`；`g-` → `glossary.term` + `definition` 首句；`r-` → `decisionRules.when` + `do`；未命中则原样显示 id 并计数 `unresolvedEndpoints`
- [ ] 1.7 构建校验与摘要：`Tensions: 48 (cross 18 / within 30), pairs 10, unresolved 0`；解析失败的侧数、端点未解析数一并打印
- [ ] 1.8 断言不变量：`cross` 条目的 `question / tension / boundary` 与 `paths.json` 逐字一致（构建后自检一次，不一致即抛错）

## 2. 页面 `/tensions/`

- [ ] 2.1 `build.mjs` 的 `copyPortalShell()` 增加生成 `dist/tensions/index.html`
- [ ] 2.2 新增 `portal/src/pages/tensions.html` + `src/scripts/tensions.js` + `src/styles/tensions.css`（复用 `base.css` / `tokens.css`）
- [ ] 2.3 首屏 fetch `tensions.json`，渲染两区：`跨书分歧`（18 条）/ `书内对照`（30 条，含固定说明句与 `书内` 徽标）
- [ ] 2.4 卡片结构：两侧（书名 + 主张 + 所在章节）、`张力`、`边界`（cross）/ `对照说明`（within）、底部出口
- [ ] 2.5 双轴筛选：书对下拉（含「同书」标签、按条目数降序）+ cluster 分段控件；筛选状态同步到 URL query 并首屏还原
- [ ] 2.6 卡片出口：「走完整条路线 →」（`/paths/<pathId>/`）、「读 A 章 / 读 B 章」（`/book/<slug>/read/#<unit>`）；`href` 为 null 时不渲染该出口
- [ ] 2.7 evidence 可选出口：`fetch('/data/evidence/<slug>.json', { method: 'HEAD' })` 或按 `anchors` 存在性判断，存在则渲染「看原文 Pxx」并调用 `evidence-drawer.js`；不存在则不渲染
- [ ] 2.8 `boundary` / `explanation` 默认全文展开，不提供折叠控件（见 design D5）
- [ ] 2.9 页脚注明：「分歧由人工策展，未覆盖全部单元；书内对照来自素材关系的机械聚合」

## 3. 导航接入

- [ ] 3.1 在 8 个既有页面（`index / book / read / graph / methodology / methods / rules / review / search / paths / paths-detail`）的 `nav-links` 中「路线」之后插入「分歧」
- [ ] 3.2 当前页高亮：`/tensions/` 自身高亮，其余页面不误高亮（沿用现有 `active` 规则）
- [ ] 3.3 窄屏验证：390px / 720px 下 9 项不溢出、不换行、可横向滚动或按 design D7 的兜底方案折叠

## 4. 验收

- [ ] 4.1 `dist/data/tensions.json` 条目数 = 48（cross 18 / within 30），`pair` 去重 = 10
- [ ] 4.2 36 个 `cross` 侧全部解析成功（`href` 非空），0 warn
- [ ] 4.3 30 条 `within` 端点全部解析成功，`unresolvedEndpoints = 0`
- [ ] 4.4 逐字校验：随机抽 5 条 `cross`，页面文本与 `paths.json` 完全一致（含标点）
- [ ] 4.5 URL 状态：`?pair=good-strategy-bad-strategy-learning|the-crux-learning` 直接访问可还原筛选并只显示 6 条
- [ ] 4.6 「同书」徽标：`good-to-great|good-to-great` 条目不显示为两本书对立
- [ ] 4.7 evidance 未落地时页面无「看原文」按钮、无 JS 异常（降级验证）
- [ ] 4.8 CDP 截图：列表页（全量 / 单书对筛选）、卡片底部出口、书内对照分区、390px 导航
