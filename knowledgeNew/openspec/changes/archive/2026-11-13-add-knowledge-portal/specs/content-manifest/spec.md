# content-manifest Specification

## ADDED Requirements

### Requirement: 构建时扫描书包
构建脚本 MUST 在工作区根扫描所有含 `*.delivery.json` 的文件夹，识别为书包，并应用 `slug-map.json` 映射到规范 slug。

#### Scenario: 识别 9 本书
- **WHEN** 运行 `node build.mjs`
- **THEN** 扫描到 9 个含 `*.delivery.json` 的文件夹
- **AND** 应用 slug-map：`"good-to-great 2"` → `"the-crux"`
- **AND** 其他文件夹 slug = 文件夹名 kebab-case

#### Scenario: 忽略非书包文件夹
- **WHEN** 工作区根存在不含 `*.delivery.json` 的文件夹（如 `portal/`、`dist/`、`node_modules/`）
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
构建脚本 MUST 聚合所有书的 `patterns.md` 与 `action-rule-ledger.json`，分别输出 `dist/data/methods.json` 与 `dist/data/rules.json`。

#### Scenario: methods.json 结构
- **WHEN** 构建脚本处理完所有书
- **THEN** `methods.json` 按书分组，每本包含 `patterns.md` 原文（或解析后的方法卡数组）

#### Scenario: rules.json 结构
- **WHEN** 构建脚本处理完所有书
- **THEN** `rules.json` 是所有 `action-rule-ledger.json` 条目的扁平数组，每条带 `book` 字段标识来源

### Requirement: 生成封面 SVG
构建脚本 MUST 为每本书生成一个封面 SVG，输出到 `dist/assets/covers/:slug.svg`。

#### Scenario: 封面内容
- **WHEN** 构建脚本处理完一本书
- **THEN** 生成的 SVG 包含书名、作者、一个基于 `initialTheme` 或书名的主题色背景
- **AND** SVG 尺寸适合首页卡片（建议 3:4 或 2:3）

### Requirement: 复制原生资源
构建脚本 MUST 按白名单复制每本书的原生 HTML 与 `learnkb/` 轻量文件到 `dist/books/:slug/`。

#### Scenario: 白名单复制
- **WHEN** 构建脚本处理一本书
- **THEN** 复制：`<book>.html`、`<book>.page.json`、`<book>.md`、`<book>.methodology.md`、`<book>.delivery.json`
- **AND** 复制 `learnkb/` 内：`INDEX.md`、`units/`、`glossary.md`、`methodology.md/.json`、`patterns.md`、`cheatsheet.md`、`practice.md`、`relation-ledger.json`、`action-rule-ledger.json`、`summary-ledger.json`、`page_map.json`、`source_map.json`、`metadata.json`、`methods.json`、`unit-dependency-map.json`、`source-heading-index.json`、`source_manifest.json`、`unit-records/`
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
