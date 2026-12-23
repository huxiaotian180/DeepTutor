# 任务

## 1. adapter 源头

- [x] 1.1 `generateDefaultConfig()` 的 author 提取兼容 `**Author**`、`**作者**`、`**来源**`，取不到时留空而不是 `undefined`
- [x] 1.2 新增 `isPollutedText()`：`undefined`/`null` 字面量、含 `\"`、以 `…` 结尾、`Knowledge base from` 开头、中文占比低于 15% 且长度超过 40
- [x] 1.3 生成配置时 `hero.lede` / `hero.thesis` / `methodology.problem` / `methodology.outcome` 只接受非污染文本，否则写空串
- [x] 1.4 读取已存在配置时逐字段体检：作者优先从 `SKILL.md` 补回真名，其余污染字段置空，源配置不改动，日志逐字段留痕

## 2. build 自动流程

- [x] 2.1 `syncChapterPacks()` 前置 `detectPollutedMeta()`：生成物含污染字段时把该书标记为待适配，同一次构建内重跑 adapter
- [x] 2.2 `readBook()` 净化 `creator` / `sourceType` / `learningDepth` / `lede` / `thesis` / `methodology.*`：污染文本置空，缺失不再落成 `undefined` 或 `未知`
- [x] 2.3 枚举输出展示字段：`sourceType` → 书籍/文档/文章/课程/视频，`learningDepth` → 系统梳理/总览/实操/精读；原始值保留
- [x] 2.4 `generateCoverSvg()` 在 creator 为空时省略作者行
- [x] 2.5 构建摘要区分「已隐藏污染字段」与「缺少作者，不展示作者行」

## 3. 门面渲染

- [x] 3.1 `book.js` 的 meta 行按存在项拼接，skip 空值，不再输出连续分隔符
- [x] 3.2 `home.js` 的书卡在 creator 为空时不渲染该行

## 4. 验证

- [x] 4.1 `node portal/build.mjs` 通过，rumelt 不再有 undefined / 英文模板告警
- [x] 4.2 `/book/rumelt-good-strategy/`：meta 行为「理查德·鲁梅尔特（Richard Rumelt） · 书籍 · 系统梳理」，无英文段落，封面有中文作者
- [x] 4.3 `/rules/index.html?book=rumelt-good-strategy`：页头无英文描述
- [x] 4.4 抽查 he-ai 门面：作者与枚举标签正常，无 undefined
