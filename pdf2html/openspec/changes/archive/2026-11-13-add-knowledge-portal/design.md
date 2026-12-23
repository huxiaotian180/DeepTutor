# Design

## Context

工作区里有 9 个由 `learn-from-materials` skill 产出的独立书籍学习包，每包约 10~70MB，`the-crux` 因带 `visual-evidence/` 达 288MB，合计 446MB。每包结构一致：

```
<book>/
├── <book>.html              ~4MB  完整交互应用（评估/笔记/导出/主题/引导）
├── <book>.page.json         ~100KB 结构化数据（hero/relationships/glossary/frameworks/…）
├── <book>.md                ~60KB   摘要
├── <book>.methodology.md    ~10KB   方法论
├── <book>.delivery.json     ~2KB    元数据 + 校验状态
├── <book>.learnkb/          大       深度知识库
│   ├── INDEX.md · units/*.md · glossary.md · patterns.md
│   ├── methodology.md · cheatsheet.md · practice.md
│   ├── relation-ledger.json · action-rule-ledger.json
│   ├── summary-ledger.json · page_map.json · source_map.json
│   └── visual-evidence/ (仅 the-crux 有)
└── <book>.zip               打包
```

单本 HTML 是完整的交互式学习应用（6666 行），已经实现了评估、笔记导出、主题切换、右键菜单、引导教程等。任何"重新渲染"都意味着重造这些功能。

## Goals / Non-Goals

**Goals**
- 提供跨 9 本书的统一入口、搜索、图谱、方法库、规则库
- 100% 保留每本书原生 HTML 的视觉与交互
- 构建产物为纯静态，可部署到任何 CDN/静态托管
- 加新书 = 复制文件夹 + 跑构建，零改代码

**Non-Goals**
- 不重造原 HTML 的任何交互（评估、笔记、导出、主题）
- 不做用户账户、进度同步、后端服务
- 不做移动端 App
- 不改动任何既有 `books/*/*` 文件
- 不索引 `visual-evidence/` 与 `full_text.md/txt`（体积过大，价值密度低）

## Decisions

### D1: 采用混合方案 C（门面重渲染 + 深度阅读保留原 HTML）

**决定**：门户自己渲染"发现层"页面（首页、门面页、图谱、搜索、方法库、规则库）；点击"打开完整阅读"时用 `window.open(xxx.html, '_blank')` 打开原生 HTML。

**理由**：
- 原 HTML 是功能完整的应用（评估/笔记/导出/主题/引导），重造成本极高且会永远追不上。
- 门户的价值在"跨书"，与书内交互不重叠。
- 每本书的原生视觉是它身份的一部分（柯林斯的书就该像柯林斯的书），强行统一会抹掉个性。

**替代方案**：
- A 全保留（只做书架启动器）：不满足"知识库门户"的跨书价值诉求，被拒绝。
- B 全部重新渲染：工作量巨大且功能会永远落后于原 HTML，被拒绝。

### D2: 打开方式用新标签页

**决定**：`<a href="/books/:slug/:slug.html" target="_blank" rel="noopener">`。

**理由**：
- 整页跳转会打断门户的"指挥台"角色（用户看图谱看到一半回不来）。
- iframe 会遇到 4MB HTML 的 focus/scroll/localStorage/右键菜单边界问题，且原 HTML 内的 `exportNotesJson`/`exportNotesMd` 在 iframe 里可能失效。
- 新标签页 = 门户是指挥台，书是工作台，用户可以开一个门户 + N 本书来回对照。

### D3: 构建时聚合，运行时按需

**决定**：`build.mjs` 在构建时扫描所有书包，生成 `manifest.json`、`graph.json`、`methods.json`、`rules.json`、`search-index.json`；运行时浏览器 fetch 这些聚合文件，深度内容（`units/*.md`、原生 HTML）按需加载。

**理由**：
- 内容几乎不变，构建时聚合成本可以忽略。
- 首页/搜索/图谱秒开（读预建 JSON）。
- 单本书 4MB HTML 只在用户主动打开时才承担。
- 部署简单，纯静态。

### D4: 技术栈 Vite + Vanilla TS

**决定**：Vite 构建，无框架，配 FlexSearch（搜索）、Cytoscape.js（图谱）、marked（md 渲染）。

**理由**：
- 只有 6 个页面，React/Vue 是徒增复杂度。
- 没有 SSR 需求（内容全在客户端读 JSON）。
- Vite 提供开发热更新与产物压缩。

**替代方案**：
- Next.js/Astro：过度设计，被拒绝。
- 完全无构建（纯 HTML + JS）：可以做，但 FlexSearch/Cytoscape 的引入和 md 渲染手写会更累。

**实现偏差（2026-11-12 更新）**：阶段 1 实施时改用**零前端构建**方案，未引入 Vite/TS：
- 原因：环境 Node 为 v16.13.2，Vite 5+ 要求 Node 18+；且 MVP 只有 6 个页面，零构建更快、依赖更少、部署更简单。
- 实际做法：`build.mjs` 仅用 Node 标准库做数据聚合；前端为原生 HTML/CSS/JS（ESM）；`marked`/`cytoscape`/`cytoscape-fcose`/`flexsearch` 通过 CDN（jsdelivr）以 UMD/importmap 引入。
- 影响：无 TS 类型检查；运行时依赖 CDN 可达性（未来可 vendor 到本地 `dist/vendor/` 以支持离线）。
- 未来若需要 TS/打包/HMR，可在不改数据层的前提下平滑迁移到 Vite。

### D5: 排除 visual-evidence 与 full_text

**决定**：构建时 `dist/books/:slug/` 只复制原生 HTML、`page.json`、`learnkb/` 的**轻量文件**（INDEX/units/glossary/methodology/patterns/cheatsheet/practice/relation-ledger/action-rule-ledger/summary-ledger），排除 `visual-evidence/`、`full_text.md/txt`、`content-review.json`、`coverage-audit.json` 等大文件。

**理由**：
- `visual-evidence/` 单独占 288MB，是 `the-crux` 的证据图，门户不需要展示。
- `full_text.md` 500KB+，索引它会撑爆搜索索引且价值密度低（`units/*.md` 已经是精炼版）。
- 排除后 `dist/` 约 158MB，符合 Vercel/Cloudflare/GitHub Pages 限额。

**回退**：需要看证据图时用户直接进本地 `books/` 目录。

### D6: 跨书术语边生成规则

**决定**：构建时按以下规则生成跨书边：
1. **完全同名**（如"聚焦"在多本书都出现）→ 直接连，`confidence: 1.0`
2. **`glossary.md` 的"相关概念"字段跨书匹配**（书 A 的术语 X 的相关概念 Y，恰好在书 B 里也叫 Y）→ 直接连，`confidence: 0.9`
3. **不做 embedding/语义相似**（MVP 阶段）

**理由**：
- 规则 1、2 都是零成本、可解释、可审计。
- 语义相似需要 embedding 模型或额外服务，与"纯静态"决策冲突，留待未来。

### D7: slug 映射处理"good-to-great 2"

**决定**：`portal/slug-map.json` 维护文件夹名到 slug 的映射：
```json
{ "good-to-great 2": "the-crux" }
```
默认 slug = 文件夹名 kebab-case。

**理由**：不改用户既有文件夹结构，只在构建层做适配。未来第 10 本书加进来时同样处理。

### D8: 门面页只做四件事

**决定**：`/book/:slug` 只展示：
1. 这本书是什么（hero：title/creator/lede/thesis）
2. 这本书的结构（关系图预览、目录、术语速览、方法论摘要）
3. 与其他书的连接（跨书术语命中）
4. 入口按钮（"打开完整阅读"新标签页 + 深度资源链接）

**不做**：不复刻原 HTML 的评估/笔记/导出/主题；不做书内全文浏览（那是原 HTML 的职责）。

**理由**：避免滑坡到方案 B，保持职责清晰。

### D9: 门户内轻量阅读（inline-reader）

**背景**：D8 把门面页限定在“四件事”，结果“读一章”必须打开 4MB 原生 HTML 并停在第 1 屏。排查确认两个事实：
1. `specs/book-facade` 早已要求“目录与章节按需加载（fetch units/*.md + marked 渲染 + 缓存）”，但从未实现——本次是补齐工件与代码的漂移，不是新增能力。
2. `learnkb/units/` 共 116 篇、合计 2.0MB（中位 17KB、最大 49KB），每篇固定 10 个 H2 段，`contentUnits.id` 与文件名在 8/9 本书中 100% 一一对应；`ai-career-competition` 无 learnkb，需回退。

**决定**：新增 `/book/:slug/read/`，单页 + hash 定位单元（`#u05`），运行时 fetch 单篇 md 用 marked 渲染并缓存，空闲时预取相邻单元。

**理由**：
- 单元粒度只有 3~49KB，按需 fetch 比任何预聚合都便宜；整书内联会让首屏变成 2MB。
- 单页 + hash 同时解决三件事：可深链/可收藏、切换零延迟、搜索结果有了真正落点。
- 构建期预渲染 116 个 HTML 会碎片化导航与样式，且破坏零构建约定。

**替代方案**：
- 116 个静态 HTML 页：SEO 更好，但导航/样式重复、构建复杂度上升，且本项目无 SEO 诉求，被拒绝。
- 在门面页内折叠展开章节（原 spec 写法）：章节多了会撑成单页长文，且与“门面页只做四件事”冲突，改为独立路由。

**附带修正**：
- 门面页与阅读页均改为“渲染完成后再执行 hash 定位”。当前全项目无 `location.hash`/`hashchange`/`scrollIntoView` 处理，而门面页是异步渲染，浏览器原生锚点滚动必然落空——搜索结果“精准跳转”目前实际失效。
- 门面页目录 `href` 由原生 HTML 改为阅读页；`打开完整阅读` 保留为主 CTA（评估/笔记/导出/主题仍是原生 HTML 的专属职责）。

**数据契约**：构建时新增 `dist/data/units.json`（约 30KB），按书提供 `{ id, title, bytes, sections }`，供阅读页目录与段级导航使用，避免为目录去拉 `page.json`（最大约 1.1MB）。

**边界**：本次不含“方法库进全局搜索”“门面页关系图接入 Cytoscape”，两者分别记录为遗留缺口。

## Risks / Trade-offs

| 风险 | 影响 | 缓解 |
|---|---|---|
| 原生 HTML 里有 `id="assessmentUnit"` 等硬编码 id，多本书同页共存时冲突 | 低（我们不同页共存，用新标签页） | 已用新标签页规避 |
| FlexSearch 索引体积过大 | 中 | 只索引 `units/*.md`（已精炼）+ `glossary.md`（短）+ `methodology.md`（短），排除 `full_text` |
| Cytoscape 在 100+ 节点时性能 | 低 | 9 本书 × 平均 12 术语 ≈ 108 节点，Cytoscape 轻松处理 |
| `the-crux` 288MB 无法部署到 Vercel（100MB/文件限额） | 高 | 构建时排除 `visual-evidence/`（D5） |
| 未来加第 10 本书 schema 变了 | 中 | `build.mjs` 对缺字段容错，用 `?` 与默认值；schema 变化在构建时报 warning 不 fail |
| 用户希望门户里也能看证据图 | 低 | 门面页留"查看本地知识库"链接指向 `books/:slug/` 原始目录 |
| 中文分词搜索效果 | 中 | ✅ 已解决：改用自定义子串匹配（见 Open Question 3），中文搜索直观且零依赖 |
| 阅读页引入第二套渲染路径（reader.css/read.js），与门面页样式漂移 | 中 | 复用 `base.css` 与 tokens，仅新增 `reader.css`；验收时以两页视觉一致性为检查项 |
| 单元 md 标题与 `page.json.contentUnits.title` 口径不一致（前者取 H1，后者是生成标题） | 低 | 阅读页以 md H1 为准，门面页目录保持 `page.json` 口径；差异仅在文案，不影响导航 |
| 阅读页成为新的阅读主线后，原生 HTML 的评估/笔记入口被稀释 | 中 | 阅读页固定保留“打开完整阅读”，并在门面页保持其主按钮地位 |

## Migration Plan

**这是一次全新添加，无既有系统迁移。**

部署顺序：
1. 阶段 1（MVP）：`build.mjs` + 首页书架 + 原生 HTML 复制 → 本地 `python -m http.server` 验证
2. 阶段 2：`/book/:slug` 门面页
3. 阶段 3：自定义子串搜索 + `/search`（原计划 FlexSearch，因中文分词改为零依赖子串匹配，见 Open Question 3）
4. 阶段 4：跨书图谱 + `/graph`
5. 阶段 5：`/methods` + `/rules` 聚合页
6. 阶段 6：部署到 Vercel / Cloudflare Pages

每阶段可独立交付、独立部署。

## Open Questions

1. **封面怎么生成？**
   - 选项 A：构建时用书名 + 主题色生成 SVG（简单、可控）
   - 选项 B：抓取原 HTML 首屏截图（真实、但需要 headless 浏览器）
   - 倾向 A，MVP 阶段够用。

2. **主题标签从哪来？**
   - 选项 A：手工维护 `portal/tags.json`（准确、需要人工）
   - 选项 B：从 `methodology.md` 首段自动提取关键词（自动、可能不准）
   - 倾向 A，9 本书手工打标签成本可控。

3. **搜索是否需要中文分词？**（✅ 已解决，2026-11-12 阶段 3）
   - 结论：**不用 FlexSearch，改用自定义子串匹配 + 评分**。
   - 原因：FlexSearch 默认分词面向空格分隔的拉丁文本，对中文（无空格）需额外引入 `flexsearch-cjk` 或 `nodejieba` 预分词，增加 CDN 依赖与构建复杂度。而索引仅 1960 条，线性扫描实测 1-2ms，根本不需要倒排索引。
   - 实际做法（`search.js`）：多关键词空格分隔取 AND；每条按「标题命中 +100 / 标题前缀 +50 / 正文每命中 +8+次数×3 / 类型权重」评分；结果按书分组、`<mark>` 高亮、提取命中片段。中文子串匹配反而比 tokenize 更直观（搜“刺猬”能命中“刺猬理念”）。
   - 附带收益：零 CDN 依赖，搜索页可离线运行。

4. **是否要在门面页展示"阅读进度"？**
   - 原 HTML 内的笔记/进度存在 localStorage，域不同则不共享。
   - MVP 不做；未来若做，需要门户与原 HTML 同域 + 约定 localStorage key。

5. **`visual-evidence/` 要不要做成"按需 CDN"？**
   - MVP 完全排除。若未来门户需要展示证据图，可考虑上传到对象存储 + 门面页懒加载。
