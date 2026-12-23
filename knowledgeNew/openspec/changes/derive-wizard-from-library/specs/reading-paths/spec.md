# reading-paths Specification

## MODIFIED Requirements

### Requirement: 路线数据契约

`dist/data/paths.json` MUST 包含：

- `version`、`generatedAt`
- `roles[]`：`{ id, label, short, desc }`，固定 4 个角色，来自向导策略
- `domains[]`：`{ id, hint }`，仅包含本次构建激活的域，顺序为激活排序
- `paths[]`：`{ id, question, cluster, roles[], role, audience, confidence, steps[], conflict, action, totalMinutes, coreMinutes, stepCount, books[], origin, degraded, missing[] }`
- `steps[]`：`{ slug, unit, role, why, bookTitle, unitTitle, minutes, readHref, reviewHref, invalid? }`
- `booksIndex`：`{ "<slug>": { title, paths: [pathId], unitCount } }`

`origin` MUST 为 `auto` | `legacy` | `manual` | `fallback` 之一。自动题与旧题兜底的 `conflict` MUST 为 `{}`、`action` MUST 为空字符串，前端 MUST NOT 渲染对应空白区块。

`minutes` MUST 由 `units.json` 的 `bytes` 推算：`clamp(round(bytes / 1700), 4, 30)`。`readHref` MUST 为 `/book/<slug>/read/#<unit>`；`reviewHref` MUST 为 `/review?slug=<slug>&unit=<unit>`，当 `dist/data/review-index.json` 不存在时降级为 `readHref`。

#### Scenario: 自动题不携带观点性文案
- **WHEN** 某路线 `origin` 为 `auto` 或 `legacy`
- **THEN** 该路线 `conflict` 为 `{}`、`action` 为空字符串
- **AND** 结果页不出现「适用边界」「读完之后，交出这个」空白区块

#### Scenario: 门面页可反查路线
- **WHEN** 某本书出现在 3 条路线中
- **THEN** `booksIndex["<slug>"].paths` 长度为 3

### Requirement: 向导策略文件

`portal/wizard-strategy.json` MUST 为 v2 契约，声明：

- `version`：MUST 为 `2`
- `roles[]`：固定 4 个角色 `owner` / `strategy` / `manager` / `self`
- `roleDomains`：角色 id → 域 id 列表，是角色与域之间唯一的桥
- `domainHints`：11 个规范域各一条提示
- `domainTemplates`：11 个规范域各一条题面骨架，只允许 `{role}` `{domain}` `{bookA}` `{methodA}` `{bookB}` `{methodB}` 六个占位符
- `limits`：`minBooksPerDomain`、`minQuestionsPerRole`、`maxQuestionsPerRole`、`maxUnitReuse`、`anchorMinScore`、`anchorMinMargin`
- `legacyQuestions[]`：旧手工题，仅在自动题不足或角色缺题时兜底；每道 MUST 含 `id`、`domain`、`roles[]`、`question`、`books[]`、`conflict`、`action`
- `defaults`：兜底主线角色、域与核心时长上限

11 个规范域 MUST 为：技术判断、商业模式、客户价值、组织分工、盈利逻辑、职业路径、战略诊断、战略选择、竞争优势、组织变革、判断纪律。每个域 MUST 至少被 1 个角色在 `roleDomains` 中引用；缺字段、非法占位符、未声明域/角色均 MUST 让构建失败。

#### Scenario: 模板占位符非法
- **WHEN** 某域模板出现 `{book}` 等未声明的占位符
- **THEN** 构建以非零状态退出并指出域与占位符

#### Scenario: 域未被任何角色引用
- **WHEN** 某个规范域不在任何 `roleDomains` 列表中
- **THEN** 构建失败并指出该域

#### Scenario: 新增角色只改数据
- **WHEN** 在策略中新增一个角色并写入 `roleDomains`
- **THEN** 向导第一步出现该角色，无需修改前端代码

## ADDED Requirements

### Requirement: 域与题的派生来源

域 MUST NOT 由策略静态写死列表；构建 MUST 从方法库派生本次激活域：

- 某域在不少于 `minBooksPerDomain` 本不同的书中存在带单元锚点的方法时，该域才激活；
- 激活域排序 MUST 为「覆盖书数降序 → 方法数降序 → 规范域序」；
- 每道自动题 MUST 由「激活域 × 亲和角色」派生，id MUST 为 `auto-<domainSlug>-<roleId>`，题面 MUST 由该域模板填入两个不同书的书名与方法名；
- 自动题证据 MUST 来自两本不同的书、两个不同的单元，且同一单元在自动题中复用不超过 `maxUnitReuse`；
- 自动题步骤 MUST 为 2–5 步：先为所有题生成「两本不同的书各 1 个锚点」的底稿，再按 `maxStepsPerRoute` 统一补步；补步优先换新书，其次同书第二个锚点，且只补 `text` / `declared` 锚点（`anchorMinScore` 达标），证据不足即停在 2 步，MUST NOT 为凑步数使用域关键词兜底锚点；
- `confidence` MUST 由两个锚点的置信度合成：双方均为 `high` 时为 `high`，否则为 `medium`。

#### Scenario: 书籍增加后域自动激活
- **WHEN** 新书带来某域的方法锚点，使该域覆盖书数达到 `minBooksPerDomain`
- **THEN** 该域出现在 `paths.json` 的 `domains[]` 中
- **AND** 亲和角色下出现一道自动题

#### Scenario: 书籍减少后域自动下线
- **WHEN** 删除一本书使某域覆盖书数低于 `minBooksPerDomain`
- **THEN** 该域不在 `domains[]` 中，相关自动题不发布
- **AND** 该角色题数不足时由旧题或跨域补题，构建不中断

#### Scenario: 自动题 id 稳定
- **WHEN** 书库新增一本书并重新构建
- **THEN** 已有自动题的 id 保持不变
- **AND** 题面与方法证据按新书库重算

### Requirement: 方法到单元锚点

方法 MUST 通过单元锚点与具体章节建立证据链：

- 方法已声明 `unit` / `links.unit` 时 MUST 直接使用，不覆盖；
- 未声明时 MUST 在同书单元内推导：`0.5×标题 + 0.3×摘要/core + 0.2×(适用+局限)/(要点+框架)` 的字符二元组重合度；
- 文本重合低于 `anchorMinScore` 或与次优单元差值小于 `anchorMinMargin` 时 MUST 使用该域关键词兜底锚点（标题×3 + core×2 + 正文×1，命中不少于 2 个关键词），置信度 MUST 标记为 `low`；
- 结果 MUST 写入 `links.unit`、`links.unitSource`、`links.anchorScore`、`links.anchorConfidence`、`links.anchorSource`；
- 推导 MUST 只依赖 NFKC 归一与固定权重，不得使用随机数或当前时间；平分 MUST 按单元 id 升序。

#### Scenario: 未锚定方法不参与出题
- **WHEN** 某方法在同书内找不到满足阈值的锚点
- **THEN** 该方法不进入出题候选
- **AND** 构建输出未锚定方法数量与样例告警

#### Scenario: 文本锚点与兜底锚点分级
- **WHEN** 某方法标题与单元标题高度重合
- **THEN** 写入 `anchorSource: text`，置信度为 `high` 或 `medium`
- **AND** 只有关键词兜底命中时才写入 `anchorSource: domain`、置信度 `low`

### Requirement: 向导连贯性不变量

构建 MUST 在写出 `paths.json` 前校验以下不变量，任一违反 MUST 让构建失败：

- 每道自动题的步骤 MUST 跨不少于 2 本书；不足时该题跳过并告警；
- 每个步骤单元 MUST 是该题域内方法的锚点，方法域 MUST 等于题目 `cluster`；
- 每道题目的 `cluster` MUST 是本次激活域；
- 每个激活域 MUST 至少发布 1 道题，否则该域必须下线；
- 每个固定角色 MUST 发布 2–5 道题，补题后仍不满足即失败；
- 同一单元在自动题中复用 MUST NOT 超过 `maxUnitReuse`；
- 同一输入两次生成结果 MUST 字节一致；发布路线数为 0 时 MUST 失败。

#### Scenario: 域被激活但没有题
- **WHEN** 某激活域因角色配额或锚点不足没有生成任何题目
- **THEN** 构建失败并指出「活跃域没有任何题目」

#### Scenario: 步骤不在题目域锚点上
- **WHEN** 自动题某步骤所属单元只被其他域的方法锚定
- **THEN** 构建失败并指出路线 id、步骤与域

#### Scenario: 角色题数不足
- **WHEN** 补旧题与跨域补题后某角色仍少于 `minQuestionsPerRole`
- **THEN** 构建失败并列出角色与题数

#### Scenario: 生成不确定
- **WHEN** 同一策略与方法库两次生成结果不一致
- **THEN** 构建失败并提示「向导生成不确定」
