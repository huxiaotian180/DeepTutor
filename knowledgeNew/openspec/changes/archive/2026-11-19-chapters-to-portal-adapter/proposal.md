# Chapters to Portal Adapter（章节格式重建知识库）

## Why

两本源书的内容包已从 `learn-from-materials` 格式重构为 `book-to-skill` 章节格式，门户构建管线因此断供：

实测证据（2026-11-19 核查）：

- 工作区根目录现只剩 `operating-logic-customer-value/`（13 章）与 `rumelt-good-strategy-bad-strategy/`（引言 + 18 章 = 19 章），均为 `SKILL.md + chapters/*.md + glossary.md + patterns.md + cheatsheet.md` 结构。
- [build.mjs](../../../portal/build.mjs#L208) 靠 `*.page.json` 识别书包，靠 `.learnkb/`（units / unit-records / methods.json / 各 ledger）派生门户全部数据。新格式里这些入口文件一个都没有——**当前跑构建会得到空书架**。
- 旧源包（jingying-luoji-learning、ai-reshapes-business-10-lectures-learning 等 9 本）已从工作区删除，只剩 `dist/` 里 11-15 的构建残留。
- 内容素材并未丢失，只是换了组织形式：两本书 32 个章节文件段落结构完全一致（Core Idea / Frameworks Introduced / Key Concepts / Mental Models / Anti-patterns / Worked Example / Key Takeaways / Connects To），glossary / patterns / cheatsheet 均在。

结论：需要一个**格式适配层**，而不是改门户。门户（9 个 capability / 58 条 Requirement 的基线）不动，让新格式的源也能喂进原构建管线。

## What Changes

新增能力 **`chapters-to-portal-adapter`**：一个独立转换脚本，把章节格式书包转换为 build.mjs 期望的 learn-from-materials 书包结构，然后照常 `node build.mjs` 重建门户。

- **转换脚本**：读取章节包（SKILL.md 元信息 + chapters/ + glossary.md + patterns.md + cheatsheet.md），输出到独立目录（源包保持只读），每个书包产出：
  - `*.page.json`：meta / hero / lede / thesis / glossary / frameworks / decisionRules / contentUnits / methodLibrary / methodology，全部从现有文件机械抽取，不新写文案
  - `.learnkb/units/*.md`：章节文件即单元（13 + 19 个），unitId 沿用 `u01…` 序号
  - `.learnkb/unit-records/*.json`：`unit-record-v2` 格式，从章节 8 段结构映射（core ← Core Idea；frameworks ← Frameworks Introduced；takeaways ← Key Takeaways；concepts ← Key Concepts）
  - methods / rules / relation 等 ledger：从 patterns.md（When / How / Trade-offs）与章节 Anti-patterns 派生
- **复习卡派生规则**（`review` 既有机械派生的输入源换成 unit-records 后自动生效）：Key Takeaways → cloze / recall；Anti-patterns → boundary；Worked Example → apply。答案一律为章节原文条目 + 章节出处，可回查。
- **门户配置微调**：`tags.json` 为两个新 slug 补标签；`slug-map.json` / `paths.json` 不改（删书即收敛自动剔除失效路线步骤）。
- **验收**：`node build.mjs` 零 warning 完成构建，书架 2 本、阅读页 32 单元、复习卡全量出处可回查、搜索 / 方法库 / 规则库 / 图谱 / 方法论页数据非空。

**不做的事**：

- 不改 `build.mjs` 与 portal 前端任何代码（适配器输出必须精确满足现有构建契约，含 `page.json.meta/hero` 缺失告警等既有校验）
- 不生成原生 HTML 阅读页（`*.html` 无对应物；「打开完整阅读」的降级方案属于门户前端行为，如需改动另开 change，本 change 只保证内联阅读 `/book/:slug/read/` 完整可用）
- 不重策展 18 条问题路线（引用旧 slug 的步骤由构建自动剔除，路线剩余核心步不足 3 步整条跳过；重策展后续单独 change）
- 不回填旧书（ai-reshapes 等 7 本已删源，不在本 change 范围）
- 不修改两个章节源包的任何文件
