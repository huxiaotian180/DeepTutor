# Add Knowledge Portal

## Why

工作区里有 9 个 `learn-from-materials` 产出的书籍学习包（`good-to-great`、`good-strategy-bad-strategy-learning`、`the-crux-learning`、`toad-counseling` 等，总 446MB），每个包都自带一个功能完整的 4MB 交互式 HTML、结构化 `page.json`、深度 `learnkb/`（units/glossary/methodology/patterns/relation-ledger/action-rule-ledger…）。

当前问题：
- 没有统一入口，用户必须靠文件系统点进去。
- 每本书都是孤岛——术语、方法论、行动规则**跨书无连接**，明明《从优秀到卓越》的"刺猬理念"和《好战略坏战略》的"指导方针"在讨论相似的东西。
- 每本书的 `learnkb/` 里的高价值聚合数据（`patterns.md`、`action-rule-ledger.json`）从未被跨书利用。
- 单本 HTML 已经是精心设计的成品（含评估/笔记/导出/主题/引导），任何"重造轮子"都是负债。

## What Changes

新增一个静态站点 `portal/`，作为**知识库门户**：

- **书架首页**：9 本书的卡片网格 + 全局搜索 + 图谱/方法库/规则库入口
- **书的门面页** `/book/:slug`：hero、关系图预览、目录、术语速览、方法论、跨书连接、"打开完整阅读"按钮
- **门户内阅读** `/book/:slug/read/`：单页 + hash 定位单元，用 marked 渲染 `units/*.md`，带侧栏目录、段级导航、上一章/下一章与溯源区（见 design.md D9）
- **跨书术语图谱** `/graph`：Cytoscape 力导向图，节点=术语，边=书内关系 + 跨书同名/相关概念
- **全局搜索** `/search?q=`：FlexSearch 索引所有 `units/*.md` + `glossary.md` + `methodology.md`
- **方法库** `/methods`：所有书的 `patterns.md` 聚合
- **规则库** `/rules`：所有书的 `action-rule-ledger.json` 聚合
- **保留原生 HTML**：每本书的 `xxx.html` 与 `learnkb/` 原样复制到 `dist/books/:slug/`，"打开完整阅读"用新标签页打开

构建脚本 `build.mjs` 扫描所有书包，提取元数据与聚合数据，生成 `manifest.json`、`graph.json`、`methods.json`、`rules.json`、`search-index.json`，输出到 `dist/`。

**不做的事**：不重造原 HTML 的交互（评估/笔记/导出/主题）；不做用户账户/后端；不做移动端 App。

## Impact

- **新增能力**：`portal-shell`、`content-manifest`、`book-facade`、`cross-book-discovery`、`inline-reader`
- **新增目录**：`portal/`（源码）、`dist/`（构建产物）
- **既有文件**：所有 `books/*/*.html`、`learnkb/`、`page.json` **不修改**，只读取和复制
- **依赖**：Node.js ≥ 20（构建时）、Vite、FlexSearch、Cytoscape.js、marked
- **部署**：任何静态托管（Vercel / Cloudflare Pages / GitHub Pages / Nginx / 本地 `python -m http.server`）
- **数据整理**：`good-to-great 2/` 文件夹带空格且实际内容是 `the-crux-learning`，构建时用 slug 映射处理
- **体积**：构建时排除 `visual-evidence/`（288MB）后，`dist/` 约 158MB，符合主流静态托管限额
