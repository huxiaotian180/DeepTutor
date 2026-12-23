# Add Retrieval Practice

## Why

门户已完成「发现」与「阅读」两段：书架、门面页、搜索、图谱、方法库、规则库，以及 `/book/:slug/read/` 的 116 个单元。但「**学没学会**」这一段覆盖为 0——输入通道修得很好，输出通道根本没接。

实测证据（2026-11-13 核查）：

- 8 个书包的 `learnkb/question-bank.json` **全部为 0 条**（`detection: none`），即项目从未生成过题库。
- 门面页的 `practice.md`（自检考点）只是一个 `target="_blank"` 的裸 `.md` 链接，点开是纯文本源码。
- `learnkb/unit-records/` 已随构建复制进 `dist/books/:slug/`，但门户前端对 `unit-records`、`focusAreas`、`claims` 的引用数为 **0**。
- 未被消费的素材（实测合计）：**598 个 focusAreas**（记忆 277 / 解释 472 / 应用 338 / 迁移 195）、**3769 条带 PDF 页码溯源的主张**、**486 个框架**、**781 条术语**。

也就是说：**素材足够支撑检索练习，缺的只是"提问"这一层。** 而不做检索的阅读，留存率与"我没读过"差别不大。

## What Changes

新增两个能力：

- **`review-cards`**：构建期从 `learnkb/unit-records/*.json` **机械生成** 4 类复习卡（`cloze` 术语填空 / `recall` 段落复述 / `apply` 框架应用 / `boundary` 边界承认），输出 `dist/data/review-index.json` + `dist/data/review/<slug>.json`。所有卡片的答案均取自素材原文，不生成任何新知识。
- **`review-session`**：新增 `/review` 复习页，卡片流 + 遮罩答案 + 三档自评 + 简化间隔重复 + 会话统计；首页 / 门面页 / 阅读页接入「今日待复习 N 张」与本科自检入口。

复习进度存 localStorage 独立命名空间（`knowledge-learning-assistant-portal-review:v1`），**不读写**原生 HTML 的 `mistakes` / `notes` 键。

**不做的事**：

- 不编题库（不让模型写新题）
- 不做自动判分 / 不做 LLM 出题
- 不做每日推送提醒（无后端；门户内计数即提醒）
- 不触碰原生 HTML 的 localStorage 键（跨书聚合留给后续 `add-learning-dashboard`）

## Impact

- **新增能力**：`review-cards`、`review-session`
- **新增路由**：`/review`（`dist/review/index.html`）
- **新增产物**：`dist/data/review-index.json`（约 10KB）、`dist/data/review/<slug>.json`（每书约 60~150KB）
- **改动文件**：`portal/build.mjs`（新增 `buildReviewIndex()` 并串联主流程）、`portal/src/scripts/home.js` / `book.js` / `read.js`（接入入口与计数）、`portal/src/pages/*`（新增 `review.html`）、`portal/src/styles/`（新增 `review.css`）
- **不改动**：所有 `books/*/*` 原始素材、既有 5 份 `dist/data/*.json` 契约、原生 HTML
- **体积**：`dist/` 净增约 1MB（review 数据），仍在 76MB 量级
- **依赖**：零新增。复习页刻意**不引入 marked**（答案按纯文本渲染），保持与搜索页一致的离线可用性
- **前置**：`dist/data/units.json`（单元标题/顺序）已在，`unit-records` 已在白名单内，无需改复制逻辑
