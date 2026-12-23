# reading-paths Specification

## REMOVED Requirements

### Requirement: 路线由人工策展，构建只做校验与补算

**Reason**: 书库增删后人工路线不会自动恢复，`/wizard/` 因缺少带角色的路线直接空页；兜底主线又被时长窗口整条丢弃。

**Migration**: 路线改由 `portal/wizard-strategy.json` 在构建期全量生成，步骤解释从单元原文派生；`portal/paths.json` 保留为人工覆盖入口，同 id 的人工路线优先。校验、补算、失效步骤剔除的行为保留在下述「路线来源」要求中。

## MODIFIED Requirements

### Requirement: 路线数据契约

`dist/data/paths.json` MUST 包含：

- `version`、`generatedAt`
- `roles[]`：`{ id, label, short, desc }`，来自向导策略
- `domains[]`：`{ id, hint }`，来自向导策略
- `paths[]`：`{ id, question, cluster, roles[], role, audience, confidence, steps[], conflict, action, totalMinutes, coreMinutes, stepCount, books[], origin, degraded, missing[] }`
- `steps[]`：`{ slug, unit, role, why, bookTitle, unitTitle, minutes, readHref, reviewHref, invalid? }`
- `booksIndex`：`{ "<slug>": { paths: [pathId], unitCount } }`

`role` MUST 等于 `roles[0]`，保留给未升级的前端；`origin` MUST 为 `strategy` | `manual` | `auto` 之一；`degraded` MUST 表示该路线因书目或单元失效而缩短；`missing[]` MUST 列出被剔除的 `{ slug, unit, reason }`。

`minutes` MUST 由 `units.json` 的 `bytes` 推算：`clamp(round(bytes / 1700), 4, 30)`。`readHref` MUST 为 `/book/<slug>/read/#<unit>`；`reviewHref` MUST 为 `/review?slug=<slug>&unit=<unit>`，当 `dist/data/review-index.json` 不存在时降级为 `readHref`。

#### Scenario: 时长估算落在合理区间
- **WHEN** 某单元 `bytes` 为 17000
- **THEN** 该步 `minutes` 为 10
- **AND** 任何一步的 `minutes` 不小于 4、不大于 30

#### Scenario: 路线总时长超出承诺窗口时告警
- **WHEN** 某路线 `core` 步的 `minutes` 之和小于 25 或大于 50
- **THEN** 构建输出 `console.warn` 并指明路线 id 与实际分钟数
- **AND** 该路线仍发布（不因时长静默下线），由内容维护者修正策略

#### Scenario: 复习路由未就绪时降级
- **WHEN** 构建时 `dist/data/review-index.json` 不存在
- **THEN** 每个步骤的 `reviewHref` 等于 `readHref`
- **AND** 页面不显示“自检”按钮

#### Scenario: 门面页可反查路线
- **WHEN** 某本书出现在 3 条路线中
- **THEN** `booksIndex["<slug>"].paths` 长度为 3

#### Scenario: 降级路线可被识别
- **WHEN** 某路线因删书或删单元被剔除步骤后仍发布
- **THEN** 该路线 `degraded` 为 `true`
- **AND** `missing[]` 列出被剔除的 slug 与 unit

## ADDED Requirements

### Requirement: 路线来源：策略生成与人工覆盖

路线 MUST 由 `portal/wizard-strategy.json` 在每次构建时全量生成；`portal/paths.json` 仅作为人工覆盖入口，同 id 的人工路线优先，策略跳过该题并输出告警。

构建 MUST 只从策略读取 `question` / `conflict` / `action`；步骤的 `why` MUST 取自该单元 `takeaways[0]`，构建 MUST NOT 生成策略之外的观点性文案。

#### Scenario: 每次构建全量生成
- **WHEN** 执行 `node portal/build.mjs`
- **THEN** 已发布策略路线数量等于策略中通过校验的题目数量
- **AND** 不读取任何历史路线产物

#### Scenario: 失效单元被剔除
- **WHEN** 策略某题引用的 slug 或 unit 在当前书库不存在
- **THEN** 该步被剔除并记入 `missing[]`
- **AND** 构建不抛异常，继续处理其它题目

#### Scenario: 人工覆盖
- **WHEN** `portal/paths.json` 存在与策略同 id 的路线
- **THEN** 发布人工路线内容，策略该题跳过
- **AND** 构建输出告警说明被覆盖的 id

#### Scenario: 结构不足的路线不发布
- **WHEN** 某题剔除失效步骤后，剩余书数小于 `minBooks` 或核心步数小于 `minCoreSteps`
- **THEN** 该题不发布，构建输出告警
- **AND** 其它题目与兜底主线不受影响

### Requirement: 向导策略文件

`portal/wizard-strategy.json` MUST 声明 `roles[]`、`domains[]`、`questions[]`，并可选声明 `defaults`。每道题 MUST 包含 `id`、`domain`、`roles[]`、`question`、`books[]`、`conflict`、`action`。

`question.domain` 与 `question.roles[]` MUST 指向已声明的域与角色；`books[].slug` MUST 为当前书库中存在的书。`books[].units` 的顺序 MUST 作为阅读顺序，每本书的第一个单元 MUST 为 `core`。

#### Scenario: 引用未定义的角色或域
- **WHEN** 某题的 `domain` 或 `roles[]` 未在 `roles` / `domains` 中声明
- **THEN** 构建以非零状态退出并指出题目 id 与字段

#### Scenario: 正文引用库外书目
- **WHEN** 策略的 `question` / `conflict` / `action` 出现当前书库之外的《书名》或已下架书目
- **THEN** 构建失败并指出题目与字段

#### Scenario: 新增角色只改数据
- **WHEN** 在策略中新增一个角色与对应题目
- **THEN** 向导第一步出现该角色，无需修改前端代码

### Requirement: 增删书时的降级与兜底

书库增删 MUST NOT 使向导出现「没有任何路线」的空页。

- 新增且未被策略覆盖的书 MUST 自动生成一条「本书主线」，角色取 `defaults.fallbackRole`，`origin` 为 `auto`；
- 删书或删单元后，题目 MUST 按 `minBooks` / `minCoreSteps` 判定降级保留或下线；
- 兜底主线 MUST 按「首讲 → 框架最密的中段 → 收尾讲 → 其余单元」累加选取，核心时长不超过 `defaults.coreMinutesMax`，且不少于 2 步。

#### Scenario: 新增书自动进入向导
- **WHEN** 书库新增一本策略未覆盖的书并重新构建
- **THEN** 生成一条 `origin: auto` 的本书主线
- **AND** 该路线出现在向导对应角色下

#### Scenario: 删书后题目降级保留
- **WHEN** 某题引用的书被删除，剩余书数与核心步数仍达到阈值
- **THEN** 该题继续发布，`degraded` 为 `true`
- **AND** 构建输出告警但不失败

#### Scenario: 长章节书不再被丢弃
- **WHEN** 一本书按「首讲 + 中段 + 收尾」累计超过 16 分钟
- **THEN** 兜底主线只保留不超过 16 分钟的核心步骤
- **AND** 收尾讲降级为 `optional`，路线仍然发布

### Requirement: 向导数据完整性与确定性

构建 MUST 在写出 `paths.json` 前完成确定性校验：同一输入两次生成结果 MUST 完全一致；发布路线数为 0 时构建 MUST 失败。

#### Scenario: 生成不确定
- **WHEN** 同一策略与书库两次生成结果不一致
- **THEN** 构建失败并提示「向导生成不确定」

#### Scenario: 向导为空的构建被拦截
- **WHEN** 策略、人工覆盖与兜底主线均未产出路线
- **THEN** 构建以非零状态退出，而不是发布空向导
