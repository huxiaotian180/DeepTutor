# chapters-to-portal-adapter Specification

## ADDED Requirements

### Requirement: 适配器零侵入

转换由独立适配器脚本完成，MUST NOT 修改或删除两个章节包（`operating-logic-customer-value/`、`rumelt-good-strategy-bad-strategy/`）内的任何既有文件；MUST NOT 修改 `portal/build.mjs` 与 `portal/src/` 下的任何文件。

允许的配置改动仅限：`portal/tags.json` 为新 slug 补标签（既有条目不动），以及 design.md 决定的 slug 映射配置。

#### Scenario: 源包不被改动

- **WHEN** 适配器运行完成
- **THEN** 两个章节包内既有文件的字节内容与运行前一致
- **AND** `git status`（若可用）或文件清单比对不显示既有文件被修改

#### Scenario: 门户代码不被改动

- **WHEN** 适配器与后续 `node build.mjs` 均运行完成
- **THEN** `portal/build.mjs`、`portal/src/**` 与运行前逐字节一致

### Requirement: 输出可被现有构建识别

适配器输出 MUST 位于 build.mjs 的扫描范围内、被识别为合法书包（含 `*.page.json` 且 `page.json.meta` / `page.json.hero` 非空），使 `node build.mjs` 无需任何代码改动即可完成构建。

输出位置与目录命名（独立目录还是源包内追加）由 design.md 决定；无论哪种，适配器 MUST 支持清理重建：删除全部生成物后重跑，产出与上次一致。

#### Scenario: 构建零改动跑通

- **WHEN** 适配器生成完毕后执行 `node build.mjs`
- **THEN** 构建成功，摘要包含 2 本书
- **AND** 不出现 `page.json.meta 缺失` / `page.json.hero 缺失` 告警

#### Scenario: 清理重建幂等

- **WHEN** 删除适配器全部生成物后重新运行适配器
- **THEN** 生成物中除时间戳字段外与上次逐字节一致

### Requirement: 章节到单元的确定性映射

每章 MUST 一一对应一个单元：章节 md 原文作为 `units/<unitId>.md`（MUST NOT 改写正文），`page.json.contentUnits` 的顺序 MUST 与章节编号顺序一致。

unitId 分配 MUST 确定且稳定：同一输入重跑任意次，章节与 unitId 的对应关系不漂移（复习卡 id 依赖 unitId，漂移即复习进度归零）。含引言章的书（rumelt 的 ch00）其映射规则由 design.md 固化。

#### Scenario: 单元数量与顺序

- **WHEN** 构建完成
- **THEN** `units.json` 中经营逻辑书 13 个单元、好战略书 19 个单元
- **AND** 单元顺序与章节编号顺序一致

#### Scenario: 正文逐字一致

- **WHEN** 抽取任意一个 `units/<unitId>.md` 与对应章节源文件比对
- **THEN** 正文内容逐字一致（允许仅有的差异：无，或 design.md 明确列出的元信息头）

### Requirement: 内容只做搬运与结构化，不新写文案

`page.json`、unit-records、rules 的全部实质性文字（lede、thesis、术语定义、框架描述、卡面答案等）MUST 逐字取自章节包现有文件（章节 8 段、SKILL.md、glossary.md、cheatsheet.md）。方法库（`methodLibrary.methods`）以 `page.json` 为准，不再从 `patterns.md` 派生。

为满足 schema 的最小结构性字段（id、label、unitId、排序键等）MAY 由适配器生成；lede / thesis 等 SKILL.md 无法机械抽取的字段，MUST 由 change 目录内的适配器配置提供（配置属于 change 产物，不进源包）。

#### Scenario: 文案可溯源

- **WHEN** 抽取任意一张复习卡的 answer 或任一 glossary 条目的 definition
- **THEN** 该文字能在章节包源文件中逐字找到
- **AND** 其 `source` 字段指向「《书名》第 N 章」或 glossary 对应出处

### Requirement: unit-records 按 8 段结构机械映射

unit-records MUST 采用 `learn-from-materials/unit-record-v2` 格式，章节 8 段映射为：

| 章节段落 | unit-record 字段 |
|---|---|
| Core Idea | `unit.core.text` |
| Frameworks Introduced | `frameworks[]` |
| Key Concepts | `glossary[]`（本章术语） |
| Mental Models | `mentalModels[]` |
| Anti-patterns | `antiPatterns[]` + `claims[](kind=limitation)` |
| Worked Example | `workedExamples[]` |
| Key Takeaways | `unit.takeaways[]` + `claims[](kind=conclusion)` |
| Connects To | `connections[]` |

其中 Key Concepts 同时 MUST 合成 `claims[](kind=definition)`；全书术语表（cloze 挖空池）MUST 取自书级 `glossary.md` 并按其章节标注归入对应单元的 `glossary[]`。

`unit.source` MUST 形如 `《书名》第 N 章`（章节无 PDF 页码，证据层自然不产出「看原文」入口，属可接受降级）。

#### Scenario: 段落映射完整

- **WHEN** 抽取任意一章的 unit-record
- **THEN** 上述 8 类字段均非空（该章源文件对应段落有内容时）
- **AND** 每个字段条目数与章节源文件对应段落的条目数一致

#### Scenario: 挖空池就绪

- **WHEN** 复习卡构建运行
- **THEN** cloze 挖空使用的是书级 glossary.md 的术语集
- **AND** 术语按 glossary.md 的章节标注归入对应单元

### Requirement: 复习卡四类齐全

通过既有派生管线（unit-records → build.mjs），每本书 MUST 产出非零的 cloze / recall / apply / boundary 四类卡。

- boundary ← Anti-patterns 合成的 limitation claims
- cloze ← Key Concepts / Key Takeaways 合成的 claims（正文命中本书术语）
- recall ← 8 段映射产生的锚点区块
- apply ← 带使用时机的框架（`frameworks[].when` 的来源与接入方式由 design.md 决定）

全部卡的 answer MUST 为章节原文条目 + 出处，逐条可回查到源文件。

#### Scenario: 四类非零

- **WHEN** 构建完成
- **THEN** `review-index.json` 中每本书的 cloze / recall / apply / boundary 计数均 > 0

#### Scenario: 出处可回查

- **WHEN** 抽取任意一张卡
- **THEN** `answer` 每一条都能在 `source` 指向的章节源文件中逐字找到

### Requirement: 方法库与规则库数据来源

方法库（`methodLibrary.methods`）MUST 以 `page.json` 为唯一数据源，字段为 `id`、`name`、`summary`、`when`、`steps[]`、`limits[]`、`source`；MUST NOT 读取或依赖 `patterns.md`，也不再要求从该文件派生或逐字校验。

规则库（`decisionRules[]` 的 when / do / because）MUST 派生自章节 Anti-patterns 与 Frameworks；不满足逐字搬运的结构性重组（如把反模式名拆为 when）MUST 在 design.md 中给出明确规则，且 MUST NOT 引入章节包中不存在的判断性内容。

#### Scenario: 方法卡数据自包含

- **WHEN** 打开 `/methods/` 页并展开任意一张卡
- **THEN** 卡内 when / steps / limits 直接取自 `page.json.methodLibrary.methods`
- **AND** 页面不请求、不解析 `learnkb/patterns.md`（字段缺失时按空串 / 空数组渲染）

#### Scenario: 规则可溯源

- **WHEN** 打开 `/rules/` 页抽取任意一条规则
- **THEN** 其文字素材能在章节源文件中找到对应段落

### Requirement: 门户各页数据非空

构建完成后，书架、门面页、内联阅读、搜索、图谱、方法库、规则库、复习、方法论 各页 MUST 有这两本书的数据（方法论图数据、跨书图谱节点等聚合产物非空）。

问题路线按「删书即收敛」自动剔除失效步骤；路线页本身 MUST 正常渲染（允许为空列表或仅剩极少数路线），MUST NOT 报错。

#### Scenario: 书架两本

- **WHEN** 打开首页
- **THEN** 书架显示 2 本书，封面、标签、单元数正确

#### Scenario: 阅读页完整可用

- **WHEN** 打开 `/book/:slug/read/`
- **THEN** 13 / 19 个单元可读、hash 深链定位正常、上一章下一章可用

#### Scenario: 路线页不炸

- **WHEN** 打开 `/paths/`
- **THEN** 页面正常渲染，引用旧 slug 的步骤已剔除，不足 3 核心步的路线整条跳过

### Requirement: 复习卡 id 稳定

适配器 MUST 确定性输出：`node portal/scripts/check-review-ids.mjs` 连跑两次构建比对，id 漂移 MUST 为 0。

#### Scenario: 连跑两次零漂移

- **WHEN** 适配器 → 构建 → 适配器 → 构建，两次产物比对
- **THEN** 全部复习卡 id 集合完全一致
