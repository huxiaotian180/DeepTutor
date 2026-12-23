# 元数据污染兼容与自动净化

## Why

`rumelt-good-strategy` 的门面页与规则库截图暴露了三处由数据污染导致的呈现问题：

- 封面与 meta 行显示 `undefined · book · systematic`：配置里的 `creator` 字面量就是字符串 `"undefined"`，枚举值也未中文化。
- Hero 区出现两段英文说明（同一段 `SKILL.md` description 同时进了 `hero.lede` 与 `hero.thesis`），并带 `\"` 转义与 `…` 截断。
- 构建每轮都报同类 warning，但产物照旧，问题会随新书再次出现。

根因在适配器：生成配置时 creator 只认 `**来源**：`（本书写 `**Author**`），且把英文 description 直接塞进中文文案字段；已存在的配置又永不覆盖，脏值被固化。build 能识别污染但只记录 warning，book 门面原样输出。

## What Changes

- **adapter 源头**：creator 兼容 `**Author**` / `**作者**` / `**来源**`，拒绝 `undefined` / `null` / 空串；非中文 description 不再写入 `hero.lede`、`hero.thesis`、`methodology.problem`、`methodology.outcome`。
- **adapter 配置体检**：对已存在的 config 只修复可判定为污染的字段（字面 `undefined`、含 `\"`、以 `…` 结尾、`Knowledge base from` 开头），其余字段不动，并打印修复清单。
- **build 最后一道闸**：读取每本书时统一净化元数据，把污染文本置空、缺失字段置空而不是 `undefined`/`未知`；`sourceType` / `learningDepth` 输出中文标签；封面在 creator 缺失时不画该行。
- **自动构建流程**：`node build.mjs` 一次跑完“配置体检 → 必要时重适配 → 产物净化”，构建摘要列出被修复、被隐藏的字段。
- **门面只做减法**：meta 行按存在项拼接，缺失项不占位。

## Non-goals

- 不为缺失字段编造中文文案（保持“构建即真相”，宁可留空）。
- 不改 `.page.json` / `.learnkb` 的 schema，不改书内容。
- 不处理 `book.js` 之外页面的元数据展示。

## Impact

- 代码：`adapter.mjs`、`portal/build.mjs`、`portal/src/scripts/book.js`。
- 数据：`config/rumelt-good-strategy.json` 与同目录其他被污染的 config（仅污染字段）。
- 产物：`dist/data/manifest.json`、封面 SVG、门面页与规则库页面。
- 验证：rumelt 页面不再出现 `undefined` / 英文段落；其余书页面字段与当前一致。
