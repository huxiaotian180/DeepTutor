# content-manifest Specification

## Purpose

定义构建期数据管线的契约：扫描书包、提取每本元数据、生成跨书术语图谱 / 搜索索引 / 阅读索引 / 方法库 / 规则库 / 封面 SVG，并输出构建摘要。数据管线以 `*.page.json` 为书籍存在性的唯一判据，对字段缺失必须容错而不阻断整体构建。
## Requirements
### Requirement: 构建时扫描书包
构建脚本 MUST 在工作区根扫描所有含 `*.page.json` 的文件夹，识别为书包，并应用 `slug-map.json` 映射到规范 slug。`*.page.json` 是书籍存在性的唯一判据；`*.delivery.json` 为可选文件，缺失时 MUST 降级为精简包而不报错（修正记录：原表述为 `*.delivery.json`，实现已改为 `*.page.json` 以覆盖仅有 page.json 的书）。

#### Scenario: 识别 9 本书
- **WHEN** 运行 `node build.mjs`
- **THEN** 扫描到 9 个含 `*.page.json` 的文件夹（其中 8 本另有 `*.delivery.json`；`ai-career-competition` 为仅含 page.json + md 的精简包）
- **AND** 应用 slug-map：`"good-to-great 2"` → `"the-crux"`
- **AND** 其他文件夹 slug = 文件夹名 kebab-case

#### Scenario: 忽略非书包文件夹
- **WHEN** 工作区根存在不含 `*.page.json` 的文件夹（如 `portal/`、`dist/`、`node_modules/`）
- **THEN** 构建脚本跳过它们，不报错

### Requirement: 提取每本书的元数据
构建脚本 MUST 从每本书的 `delivery.json`、`page.json`、`learnkb/` 提取元数据，生成 `dist/data/manifest.json`。

#### Scenario: manifest 条目字段
- **WHEN** 构建脚本处理完一本书
- **THEN** `manifest.json.books[]` 包含条目：
  - `slug`、`title`、`creator`、`sourceType`、`language`、`mode`、`learningDepth`、`initialTheme`
  - `lede`、`thesis`（来自 `page.json.hero`）
  - `counts`：`units`、`frameworks`、`glossary`、`decisionRules`、`relationships` 的数量
  - `hasUnits`：是否存在可渲染的单元正文（`learnkb/units/` 非空）
  - `paths`：`html`、`pageJson`、`learnkb`、`methodology` 的相对路径
  - `tags`（来自 `portal/tags.json`）
  - `cover`（生成的 SVG 路径）

#### Scenario: 缺字段容错
- **WHEN** 某本书的 `page.json` 缺少 `hero.thesis` 字段
- **THEN** `manifest.json` 中该字段为 `null` 或空串
- **AND** 构建输出 warning 但不失败

### Requirement: 解析 glossary
构建脚本 MUST 解析 `learnkb/glossary.md`，提取每个术语的结构化信息，用于图谱与搜索。

#### Scenario: 术语字段提取
- **WHEN** 构建脚本解析 `glossary.md` 中的一个术语条目
- **THEN** 提取：`label`（术语名）、`definition`（定义）、`category`（分类）、`related`（相关概念数组）、`units`（关联单元数组）、`source`（证据出处）

#### Scenario: 术语进入图谱节点
- **WHEN** 所有书的 glossary 解析完毕
- **THEN** `dist/data/graph.json.nodes[]` 包含所有术语，每个节点 `id = :slug::<label>`

### Requirement: 生成跨书术语图谱
构建脚本 MUST 按规则生成跨书边，输出 `dist/data/graph.json`。

#### Scenario: 完全同名术语连边
- **WHEN** 书 A 与书 B 都有名为"聚焦"的术语
- **THEN** `graph.json.edges[]` 增加一条 `{ from: "a::聚焦", to: "b::聚焦", type: "cross-book-identical", confidence: 1.0 }`

#### Scenario: 相关概念跨书匹配
- **WHEN** 书 A 的术语 X 的 `related` 字段包含 Y，而书 B 恰好有名为 Y 的术语
- **THEN** `graph.json.edges[]` 增加一条 `{ from: "a::X", to: "b::Y", type: "cross-book-related", confidence: 0.9 }`

#### Scenario: 书内关系边
- **WHEN** 构建脚本读取 `page.json.relationships` 与 `learnkb/relation-ledger.json`
- **THEN** 所有书内边以 `type: "in-book"` 加入 `graph.json.edges[]`，保留原 `explanation` 与 `evidence` 字段

### Requirement: 生成全文搜索索引
构建脚本 MUST 索引每本书的 `units/*.md`、`glossary.md`、`methodology.md`，输出 `dist/data/search-index.json`，MUST NOT 索引 `full_text.md/txt`。

#### Scenario: 索引条目
- **WHEN** 构建脚本处理完一本书
- **THEN** `search-index.json` 包含若干条目，每条：`{ id, book, type: "unit"|"glossary"|"methodology", title, body, anchor }`

#### Scenario: 排除大文件
- **WHEN** 构建脚本遇到 `full_text.md`、`full_text.txt`、`visual-evidence/`
- **THEN** 跳过，不加入索引

### Requirement: 生成阅读索引
构建脚本 MUST 扫描每本书的 `learnkb/units/*.md`，输出 `dist/data/units.json`，供阅读页渲染目录与段级导航。

#### Scenario: units.json 结构
- **WHEN** 构建脚本处理完一本书
- **THEN** `units.json.byBook[slug]` 包含：`base`、`learnkb`（相对路径）、`units[]`
- **AND** `units[]` 每项包含：`id`（取自文件名，如 `u05`）、`title`（取自 md 的 H1）、`bytes`、`sections[]`（该 md 的全部 H2 标题文本）
- **AND** 单元顺序与 `page.json.contentUnits` 顺序一致

#### Scenario: 精简包
- **WHEN** 某本书不存在 `learnkb/units/`（如 `ai-career-competition`）
- **THEN** `units.json` 中该书条目为 `{ units: [] }`
- **AND** `manifest.json` 中该书 `hasUnits: false`
- **AND** 构建不失败，输出一条 warning

#### Scenario: 索引体积
- **WHEN** 9 本书处理完毕
- **THEN** `units.json` 体积小于 100KB（不含正文，只含目录元数据）

### Requirement: 聚合方法库与规则库
构建脚本 MUST 聚合所有书 `page.json` 的 `methodLibrary.methods` 与 `action-rule-ledger.json`，分别输出 `dist/data/methods.json` 与 `dist/data/rules.json`；MUST NOT 读取、解析或复制 `patterns.md`。

#### Scenario: methods.json 结构
- **WHEN** 构建脚本处理完所有书
- **THEN** `methods.json` 按书分组，每本包含 `libraryTitle`、`note` 与方法卡数组（`id`、`title`、`summary`、`when`、`steps[]`、`limits[]`、`evidence`）
- **AND** 不再输出 `patterns.md` 原文（`patternsMd` 字段已移除，单卡内容全部来自 `page.json`）

#### Scenario: rules.json 结构
- **WHEN** 构建脚本处理完所有书
- **THEN** `rules.json` 是所有 `action-rule-ledger.json` 条目的扁平数组，每条带 `book` 字段标识来源

### Requirement: 术语索引与反查数据
构建脚本 MUST 聚合所有书 `page.json` 的 `glossary`，结合方法卡与决策规则生成 `dist/data/glossary.json`，供术语库页一次请求渲染。

#### Scenario: 数据结构
- **WHEN** 构建完成
- **THEN** `glossary.json.byBook[]` 每本书包含 `slug`、`bookTitle`、`units[]` 与 `terms[]`
- **AND** 每个术语包含 `id / term / definition / source / units[] / domains[] / methods[] / rules[]`
- **AND** `methods[]` 每条含 `book / methodId / family / title / domain / unitId / relation: "direct"|"unit"`
- **AND** `rules[]` 每条含 `book / ruleId / when / do / because / relation: "method"|"unit" / count`

#### Scenario: 反查来源
- **WHEN** 生成术语的 `methods[]`
- **THEN** `relation: "direct"` 只来自方法卡 `links.terms` 命中该术语 id 的方法
- **AND** `relation: "unit"` 只来自 `unit` 属于术语 `units[]` 且未被 direct 收录的方法
- **AND** 同一 `methodId` 在一条术语下只出现一次

#### Scenario: 规则去重
- **WHEN** 同一规则既被关联方法引用，又属于术语所在单元
- **THEN** 只保留 `relation: "method"` 的一条
- **AND** `do` 相同的多条规则（源数据按不同误区拆分）归并为一条，`count` 记录原始条数，`relation` 取组内最强的一层
- **AND** 规则按 `ruleId` 排序

#### Scenario: 引用完整性
- **WHEN** 术语引用了某个方法或规则
- **THEN** 该 id MUST 能在 `methods.json` / `rules.json` 中找到
- **AND** 找不到时构建只告警并丢弃该引用，不得输出悬空条目

#### Scenario: 顺序稳定
- **WHEN** 源数据不变，连续构建两次
- **THEN** `glossary.json` 的书序、讲序、术语序、方法与规则序完全一致
- **AND** 不新增独立时间戳，复用统一 `BUILD_TIME`

### Requirement: 术语问题域索引
构建脚本 MUST 从术语的关联方法推导问题域，并在 `dist/data/glossary.json` 中输出可供「按主题」视图直接使用的索引，不新增人工维护的源数据。

#### Scenario: 域推导
- **WHEN** 构建脚本处理一条术语
- **THEN** 收集 `links.terms` 命中该术语的方法的 `domain`
- **AND** 同时收集所属单元（`units[]`）内其它方法的 `domain`，补充直接方法没覆盖的域
- **AND** 两者都没有域时归入 `待归类`

#### Scenario: 多域保留
- **WHEN** 一条术语关联的方法分属多个问题域
- **THEN** `domains[]` 保留全部域，保留顺序按 `domainOrder`
- **AND** 不以任意规则只取一个主域

#### Scenario: 索引结构
- **WHEN** 构建完成
- **THEN** `glossary.json` 顶层包含 `domainOrder[]` 与 `byDomain[]`
- **AND** `byDomain[]` 每项含 `name`、`termCount`、`terms[]`
- **AND** `terms[]` 只含 `{book, termId}` 引用，不复制术语正文

#### Scenario: 顺序稳定
- **WHEN** 源数据不变，连续构建两次
- **THEN** `domainOrder`、`byDomain` 的域顺序与域内条目顺序完全一致
- **AND** 不引入独立时间戳，复用统一 `BUILD_TIME`

#### Scenario: 构建自检
- **WHEN** 存在无域术语、未知问题域，或无域术语占比超过 20%
- **THEN** 构建输出对应 warning
- **AND** 不阻断构建，不产生悬空域引用

### Requirement: 生成封面 SVG
构建脚本 MUST 为每本书生成一个封面 SVG，输出到 `dist/assets/covers/:slug.svg`。

#### Scenario: 封面内容
- **WHEN** 构建脚本处理完一本书
- **THEN** 生成的 SVG 包含书名、作者、以及一个由书名哈希选定的主题色渐变背景
- **AND** SVG 尺寸适合首页卡片（3:4）

#### Scenario: 封面版式
- **WHEN** 各本书名长短相差很大
- **THEN** 书名按视觉宽度均分换行（中文计 1、西文数字计 0.55），最多 4 行，不产生单字末行，标点不落行首
- **AND** 正文字号随最长一行自适应（19–40px，行数越多上限越低），短书名放大到铺满封面宽度
- **AND** 顶部为序号与首个主题标签，底部为细线与其余主题标签，作者固定占一行避免折行截断外文名

### Requirement: 复制原生资源
构建脚本 MUST 按白名单复制每本书的原生 HTML 与 `learnkb/` 轻量文件到 `dist/books/:slug/`。

#### Scenario: 白名单复制
- **WHEN** 构建脚本处理一本书
- **THEN** 复制：`<book>.html`、`<book>.page.json`、`<book>.md`、`<book>.methodology.md`、`<book>.delivery.json`
- **AND** 复制 `learnkb/` 内：`INDEX.md`、`units/`、`glossary.md`、`methodology.md/.json`、`cheatsheet.md`、`practice.md`、`relation-ledger.json`、`action-rule-ledger.json`、`summary-ledger.json`、`page_map.json`、`source_map.json`、`metadata.json`、`methods.json`、`unit-dependency-map.json`、`source-heading-index.json`、`source_manifest.json`、`unit-records/`（不复制 `patterns.md`，方法卡以 `page.json` 为准）
- **AND** 排除：`visual-evidence/`、`full_text.md`、`full_text.txt`、`content-review.json`、`coverage-audit.json/.md`、`reverse-coverage-report.json`、`performance-report.json`、`material-security-report.json`、`native-ocr-report.json`、`folio_map.json`、`page_source_ids.json`

#### Scenario: 复制后 dist 体积
- **WHEN** 构建完成
- **THEN** `dist/` 总体积 ≤ 200MB
- **AND** 构建摘要输出每本书的产物大小

### Requirement: 构建摘要输出
构建脚本 MUST 在构建结束时输出摘要，包含书数、图谱节点数、边数、搜索索引条目数、产物总大小。

#### Scenario: 摘要内容
- **WHEN** `node build.mjs` 执行完毕
- **THEN** stdout 输出：
  - `Books: 9`
  - `Graph: <N> nodes, <M> edges (cross-book: <K>)`
  - `Search index: <X> entries`
  - `Methods: <Y> books aggregated`
  - `Rules: <Z> entries aggregated`
  - `Output: dist/ (<size> MB)`

### Requirement: schema 变化容错
构建脚本 MUST 对未来新增书籍的 schema 变化保持容错：缺字段用默认值，schema 不匹配只 warn 不 fail。

#### Scenario: 新书 schema 变化
- **WHEN** 用户加入第 10 本书，其 `page.json` 缺少 `hero.thesis`
- **THEN** 构建成功，manifest 中该字段为 `null`
- **AND** stdout 输出 warning：`[good-to-new-book] page.json.hero.thesis missing`

