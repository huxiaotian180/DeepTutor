# book-facade Specification

## ADDED Requirements

### Requirement: 门面页路由
门户 MUST 提供 `/book/:slug` 路由，为每本书渲染一个门面页，展示 hero、结构、术语、方法论、跨书连接与深度资源入口。

#### Scenario: 用户访问门面页
- **WHEN** 用户访问 `/book/good-to-great`
- **THEN** 页面从 URL 解析 slug
- **AND** fetch `/data/manifest.json` 定位该书
- **AND** 按需 fetch `/data/graph.json` 与 `/books/:slug/<file>.page.json`

#### Scenario: 未知 slug
- **WHEN** 用户访问 `/book/does-not-exist`
- **THEN** 页面显示"未找到这本书"
- **AND** 提供返回首页的链接

### Requirement: Hero 区
门面页 MUST 渲染书的 hero 区，包含 eyebrow、title、lede、thesis，以及"打开完整阅读"主按钮。

#### Scenario: hero 渲染
- **WHEN** 门面页加载完成
- **THEN** hero 区显示 `page.json.hero` 的 `eyebrow / title / lede / thesis`
- **AND** 主按钮"🎨 打开完整阅读"指向 `/books/:slug/:slug.html`，`target="_blank"` `rel="noopener"`

#### Scenario: hero 缺字段
- **WHEN** `page.json.hero.thesis` 缺失
- **THEN** hero 区不显示 thesis 段，其他字段正常渲染

### Requirement: 关系图预览
门面页 MUST 用 Cytoscape 渲染 `page.json.relationships` 作为只读关系图预览。

#### Scenario: 关系图渲染
- **WHEN** 门面页加载完成
- **THEN** 关系图容器渲染 `page.json.relationships` 的所有节点与边
- **AND** 节点显示 `label`，边显示 `type`（sequence/support/tension 等）
- **AND** 图是只读的（不提供增删改 UI）

#### Scenario: 点击关系图节点
- **WHEN** 用户点击关系图中的某个节点
- **THEN** 显示该节点的 `explanation` 与 `evidence` 浮层
- **AND** 浮层提供"在完整阅读中查看"链接，指向原生 HTML 的对应锚点（若可定位）

### Requirement: 目录链接到阅读页
门面页 MUST 渲染 `page.json.contentUnits` 作为目录，每个条目链接到门户阅读页而非原生 HTML。

> 章节正文的按需加载与渲染已从门面页迁出，由 `inline-reader` 能力承载。

#### Scenario: 目录渲染
- **WHEN** 门面页加载完成
- **THEN** 显示书的目录（单元列表），来源为 `page.json.contentUnits`
- **AND** 条目序号按 `contentUnits` 顺序两位补零

#### Scenario: 点击目录条目
- **WHEN** 用户点击某个目录条目（如“第五章：刺猬理念”）
- **THEN** 同标签页跳转到 `/book/:slug/read/#<unitId>`
- **AND** 不新开原生 HTML 标签页

#### Scenario: 精简包无单元正文
- **WHEN** 该书 `hasUnits: false`（如 `ai-career-competition`）
- **THEN** 目录条目仍显示，但 href 指向原生 HTML（新标签页）
- **AND** 目录区顶部提示“该学习包为精简版，无单元正文”

#### Scenario: 目录区入口
- **WHEN** 门面页加载完成
- **THEN** 目录区提供“从头开始阅读”主入口，指向 `/book/:slug/read/`

### Requirement: 术语速览
门面页 MUST 渲染 `page.json.glossary` 作为可折叠的术语速览。

#### Scenario: 术语列表
- **WHEN** 门面页加载完成
- **THEN** 显示所有术语的 `label` 与简短 `definition`
- **AND** 每个术语可展开查看完整定义、相关概念、关联单元、证据出处

#### Scenario: 术语跳转图谱
- **WHEN** 用户点击某个术语的"在图谱中查看"
- **THEN** 跳转到 `/graph?focus=:slug::<label>`

### Requirement: 方法论渲染
门面页 MUST 渲染 `methodology.md` 为 HTML，作为书的方法论摘要。

#### Scenario: 方法论显示
- **WHEN** 门面页加载完成
- **THEN** fetch `/books/:slug/:slug.methodology.md`
- **AND** 用 marked 渲染为 HTML 显示在方法论区

### Requirement: 跨书连接
门面页 MUST 展示本书术语与其他书术语的连接，让用户看到跨书关系。

#### Scenario: 跨书连接区
- **WHEN** 门面页加载完成
- **THEN** 从 `graph.json` 提取所有 `from` 或 `to` 命中本书 slug 的跨书边
- **AND** 按对方书分组显示，例如：
  - "与《好战略坏战略》共享 3 个概念：聚焦 / 诊断 / 纪律"
  - "与《领导力的挑战》共享 1 个概念：先人后事 ≈ 使众人行"
- **AND** 每条命中可点击，跳转到 `/graph?focus=<edge-id>`

#### Scenario: 无跨书连接
- **WHEN** 本书术语没有任何跨书边
- **THEN** 跨书连接区显示"暂无跨书连接"，不报错

### Requirement: 深度资源入口
门面页 MUST 提供指向 `learnkb/` 深度资源的入口：方法卡、速查、练习、原始知识库目录。

#### Scenario: 深度资源链接
- **WHEN** 门面页加载完成
- **THEN** 显示以下链接：
  - 📎 方法卡 → `/books/:slug/:slug.learnkb/patterns.md`（marked 渲染）
  - 📎 速查 → `/books/:slug/:slug.learnkb/cheatsheet.md`（marked 渲染）
  - 📎 练习 → `/books/:slug/:slug.learnkb/practice.md`（marked 渲染）
  - 📁 查看本地知识库 → `/books/:slug/:slug.learnkb/`（目录浏览）

#### Scenario: 目录浏览
- **WHEN** 用户点击"查看本地知识库"
- **THEN** 浏览器展示 `learnkb/` 目录的文件列表（依赖静态托管的目录索引能力；若托管不支持，则显示一个手动维护的文件列表页）

### Requirement: 门面页不复刻原生 HTML 交互
门面页 MUST NOT 实现评估系统、笔记导出、主题切换、引导教程等原生 HTML 已有的交互功能。

#### Scenario: 用户在门面页寻找评估功能
- **WHEN** 用户在门面页寻找"评估"或"笔记导出"
- **THEN** 门面页不提供这些功能
- **AND** 用户需点击"打开完整阅读"进入原生 HTML 使用

### Requirement: 门面页性能
门面页首屏 MUST 在 2 秒内可交互（本地或 CDN 环境），不阻塞在 4MB 原生 HTML 的加载上。

#### Scenario: 首屏加载
- **WHEN** 用户访问 `/book/:slug`
- **THEN** 首屏只加载 `manifest.json` + `page.json`（~100KB）+ `graph.json`（按需）
- **AND** 原生 HTML 只在用户点击“打开完整阅读”时在新标签页加载
- **AND** `units/*.md` 不在此页加载（由 `/book/:slug/read/` 承担）
