# Proposal: 自检卡与整套试卷双入口（exam-review-dual-entry）

## Why

自检页目前是暂停状态：[build.mjs](file:///Users/admin/Documents/code/knowledge/portal/build.mjs) 的 `buildReviews()` 直接返回空结果，`/review/` 显示「自检出题暂停中」。

每本书根目录已有 `exam.md`：它包含考点速查、17 道题（名词解释 / 简答 / 论述）与答案要点，题目能通过「对应试题」映射到 ch01–ch14。这是一份已进入仓库、可复核的策展源，足以支撑两类复习入口：

- 自检卡：一题一卡，进入现有间隔重复、评分、搜索、按书会话
- 整套试卷：一次看全卷、逐题查看参考答案、可打印

`exam.md` 的答案是要点转述而非原文逐字摘录（与原讲义的逐字重合度实测 10%–52%），因此不能沿用 `review-cards` 的「答案可在 unit-records 原文检索」约束，需另立规格。

## What Changes

- 构建期确定性解析每本书的 `exam.md`，一题一卡，题型为 `exam-term` / `exam-short` / `exam-essay`
- `review/<slug>.json` 增加 `exam` 元数据（卷头、章节映射、分值、声明总分与实际累计）
- `review-index.json` 增加 `exam` 摘要与 `skipped.noExam`，三种新卡型计数进入 `byType`
- `/review/` 复用现有会话，新增三种题型的标签、配色与文案；无 `exam.md` 的书显示正确空态
- 新增 `/exam/` 整套试卷页：按题型分区、逐题展开答案、展开/收起全部、打印、跳回自检卡
- 自检首页的书目条目增加「整套试卷」入口
- 新增 `exam-review` capability；在 `review-cards` 中补充「试卷卡不适用逐字溯源」的边界
- 新增/删除书自动生效：构建逐本扫描 `exam.md`，无登记文件，`dist/` 全量重建

## Impact

- 修改：`portal/build.mjs`、`portal/src/scripts/review.js`、`portal/src/styles/review.css`、`portal/src/scripts/review-store.js`（如需类型白名单）
- 新增：`portal/src/pages/exam.html`、`portal/src/scripts/exam.js`、`portal/src/styles/exam.css`
- 数据：`dist/data/review/<slug>.json`、`dist/data/review-index.json`
- 规范：新增 `openspec/specs/exam-review`，修改 `openspec/specs/review-cards`
- 不修改：`*.page.json`、`*.learnkb/unit-records/*`、`exam.md` 本身

## Non-Goals

- 不恢复旧的 unit-records 出题逻辑，也不新增第六种常规卡型
- 不做自动判分、计时、交卷排名；试卷页只是「看题 + 参考答案」
- 不把 `exam.md` 复制进 `dist/`，也不新增 `exam.json` 源文件
- 不改变现有自检会话、评分与间隔重复算法

## Rollout

1. 先落地自检卡（构建解析 + 三类卡 + `/review/` 文案）
2. 再落地 `/exam/` 整套试卷与双入口
3. 同一 change 内完成构建、浏览器与可复现验证
