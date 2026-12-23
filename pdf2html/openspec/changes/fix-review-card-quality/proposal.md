# Fix Review Card Quality

## Why

自检模块现有 563 张卡全部由 4 个通用模板从 `unit-records/*.json` 机械派生。2026-11-27 实测存在四类可量化缺陷：

| 卡型 | 数量 | 实测问题 |
|---|---|---|
| `boundary` | 165 | **全部共用同一句提示**「作者在哪里承认了这套说法的边界或失效条件？」；而 234 条来源 `claims[kind=limitation]` 中 **64%** 以「把 / 用 / 只 / 没有」开头，语义是错误做法，不是作者承认的边界 → 答非所问 + 高度同质 |
| `cloze` | 102 | **19 张**选中了互为包含关系的术语（「商业空间」⊃「商业」），长词先被遮成 `____` 后短词命中消失；提示宣称「挖空 2 个术语」，正文只有 1 个空位 |
| `recall` | 218 | 仅 4 种提示、平均答案 **124.8 字**；提示「本章的〈段名〉说了什么？合上原文先自己说一遍」过于空泛，用户无法据此自评 |
| `apply` | 78 | 提示由 `when` 原文生成，逐条不同，本次不改 |

用户反馈「题目质量不高」主要落在：**提示太空泛不是真问题**、**提示语重复单调**。

## What Changes

采用方案甲：**只改提示语模板与术语遮罩逻辑**，不改卡型、不改来源字段、不动素材。

- **boundary**：改为 3 组与素材语义一致的问法（错误做法 / 反面案例 / 失效场景），按单元内序号轮换，同一单元不再出现重复提示。
- **cloze**：术语按长度降序贪心选取，跳过被更长术语包含的短词；每个术语只遮第一处；提示中的数量改为实际空位数，保证「提示数量 = 正文空位数 = 答案项数」。
- **recall**：按 9 个段位分别给出具体问法，替换统一的「说了什么」。
- 卡片 `id` 规则、`answer` 来源、`level`、`objectiveIds`、`readHref` 全部不变，答案仍 100% 可溯源。

## Non-Goals

- 不新增卡型（不把 `limitation` 拆成「反例卡 / 真边界卡」）
- 不按单条 claim 生成定向命题（留给后续 change）
- 不做 LLM 出题 / 自动判分
- 不改 `unit-records` 素材与前端 `review.js` / `review.css`

## Impact

- **改动文件**：`portal/build.mjs`（`buildUnitCards`、`buildRecallBlocks`）
- **产物**：重新生成 `dist/data/review/*.json` 与 `dist/data/review-index.json`
- **数量变化**：cloze 因跳过嵌套术语会少量减少；boundary / recall / apply 数量不变
- **不改动**：素材包、卡片 id、复习进度 localStorage 键（`knowledge-learning-assistant-portal-review:v1`）
