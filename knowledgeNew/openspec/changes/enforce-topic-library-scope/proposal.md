# 主题只允许引用当前书库

## Why

`portal/topics.json` 的三篇主题里出现了书库里并不存在的书：壁垒的 verdict 提到「讲师班」「经营逻辑」，客户价值与增长的对照段落也把这两本书当作论据。读者点不进这些书，证据链是断的。

原因是构建只校验结构性字段：`cells` 的 slug+unit、段落 `refs` 的 slug；`verdict`、`consensus/divergence/complement` 的正文是自由文本，没有任何书目校验，所以书下架后文案仍能构建通过。

## What Changes

- 改写三篇主题的 verdict 与对照段落，只保留《AI 重塑商业 10 讲》《好战略，坏战略》两本书的观点与论据。
- `topics.json` 增加 `_retiredBooks`：已下架书目的名称/简称清单，用于正文体检。
- `buildTopics()` 前置 `assertTopicLibraryScope()`，命中任一情况直接构建失败：
  - `books[]` 或 `cells[]` 指向当前书库不存在的 slug；
  - 正文提到 `_retiredBooks` 中的书名；
  - 正文出现书名号《…》，且书名不在当前书库。

## Non-goals

- 不自动生成主题，不改变三篇主题的选题与结构。
- 不改 `topics.json` 之外的策展草稿机制。
- 不新增「诊断」「组织」两个主题（另案）。

## Impact

- 数据：`portal/topics.json`（8 段文案、1 个清单）。
- 代码：`portal/build.mjs`（新增校验，失败即中断）。
- 产物：`/topics/` 三篇主题不再出现库外书名；构建对库外引用从「静默通过」变为「失败」。
