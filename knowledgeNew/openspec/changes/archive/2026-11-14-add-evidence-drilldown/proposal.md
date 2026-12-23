# Add Evidence Drilldown

## Why

门户的整个纪律是「每条结论带 PDF 页码」，但**页码目前只是一段文字，不是一条路**。用户永远无法在门户内确认「书里到底是怎么说的」。

实测证据（2026-11-14 核查）：

- `portal/build.mjs:46` 把 `full_text.md` / `full_text.txt` 列入 `LEARNKB_EXCLUDE` 黑名单 —— 原文从未进入 `dist/`。
- `page_map.json` / `source_map.json` 已在复制白名单内、已输出到 `dist/books/:slug/`，但全站 **零消费者**（grep 无引用）—— 原文层被预留过、但从未实现。
- 复习卡的「回到原文 →」指向 `/book/<slug>/read/#u01`，落在**单元顶部**，看到的是摘要的摘要；卡片答案无法核对。
- `unit-records` 的 **3769 条 claims** 100% 带 `source` 与 `sourceIds`，且 `sourceIds → page_map.pdf_page` **命中 3769/3769、零缺失** —— 下钻所需的锚点已经齐了。
- 原文实际体量很小：8 本书 `full_text.md` 合计 **1.42MB / 2087 页**，且每本书都带 `<!-- PDF 页 N -->` 页标记，可按页机械切分。

也就是说：**素材与锚点都够，缺的只是「页码 → 那一段原文」这一跳。**

## What Changes

新增能力 **`evidence-drilldown`**：

- **构建期**：从 `learnkb/full_text.md` 按 `<!-- PDF 页 N -->` 切成页，结合 `page_map.json` 与 `page.json` 的出处字符串生成 `dist/data/evidence/<slug>.json`（页正文 + 单元/主张/术语/框架/规则 → 页码锚点索引）。
- **阅读页**：单元底部「原文 · PDF 第63–79页」可展开为逐页原文；支持 `#u05@p64` 深链直达并定位到该页；段级「看原文」按钮。
- **复习页**：答案区在保留「回到原文 →」的同时，新增「看原文 P64」，抽屉内查看，不打断会话。
- **门面页**：术语、框架、规则的出处由纯文本变为可点（跳到对应单元 + 页）。
- **搜索页**：结果项附「原文 Pxx」链接（不把整页文本纳入全局索引，见 Non-Goals）。

**不做的事**：

- 不做 PDF 渲染 / 不嵌 PDF 阅读器 —— **仓库里没有 PDF 原件**，只有抽取文本
- 不做整本原文连续阅读器（那是每本书原生 HTML 的职责），只做「从断言跳回那一段」
- 不把整页原文纳入全局搜索索引（会让 1.5MB 索引膨胀到 4MB+，破坏首屏预算）—— 后续可另开 change 做按书懒加载的原文检索页
- 不消费 `visual-evidence/`（仅 the-crux 有，288MB）
- 不生成、不改写、不摘要原文；不做 OCR

## Impact

- **新增能力**：`evidence-drilldown`
- **新增产物**：`dist/data/evidence/<slug>.json` × 8（合计约 1.9MB，含 JSON 开销），无 learnkb 的书不产出
- **改动文件**：`portal/build.mjs`（新增 `buildEvidence()`）、`portal/src/scripts/read.js`、`review.js`、`book.js`、`search.js`，新增 `portal/src/scripts/evidence-drawer.js` 与 `src/styles/evidence.css`，`src/pages/read.html` / `review.html` / `search.html` 增加挂载点
- **不改动**：既有 6 份 `dist/data/*.json` 契约、`paths.json`、所有 `books/*/*` 原始素材、原生 HTML、`learnkb` 复制黑/白名单
- **体积**：`dist/` 由约 76MB 增至约 78MB
- **依赖**：零新增（原文按纯文本渲染，不引入 marked）
- **前置**：`page_map.json` 已在 dist；`units.json` 已提供单元顺序与字节
