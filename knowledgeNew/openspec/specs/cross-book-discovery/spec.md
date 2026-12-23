# cross-book-discovery Specification

## Purpose

定义门户发现层四个页面（`/graph/` 图谱、`/search/` 全局搜索、`/methods/` 方法库、`/rules/` 规则库）的查询与交互契约，含节点交互、过滤与高亮、结果跳转落点、中文分词回退策略与各页性能上限。发现层的职责是「找到并送出去」，正文阅读交给 `inline-reader`。
## Requirements
### Requirement: 跨书术语图谱页
门户 MUST 提供 `/graph` 路由，用 Cytoscape 可视化所有书的术语节点与跨书边。

#### Scenario: 用户访问图谱
- **WHEN** 用户访问 `/graph`
- **THEN** 页面 fetch `/data/graph.json`
- **AND** 渲染力导向图，节点=术语 + 框架 + 决策规则，边=关系
- **AND** 节点颜色按所属书区分，图例显示 9 本书的颜色映射

#### Scenario: 节点数量
- **WHEN** 图谱渲染完成
- **THEN** 节点数 ≥ 100（9 本书 × 平均 12 术语）
- **AND** 边数 ≥ 节点数（书内边 + 跨书边）
- **AND** 跨书边 ≥ 10 条

#### Scenario: 边样式区分
- **WHEN** 图谱渲染
- **THEN** 书内边用实线，跨书边用虚线
- **AND** 跨书边按 `confidence` 调整透明度（1.0 不透明，0.9 略透明）

#### Scenario: 决策规则节点
- **WHEN** 图谱数据构建
- **THEN** 每本书的 `decisionRules` 都建为节点（`<slug>::rule::<ruleId>`），`relationships` 的规则端点指向该前缀
- **AND** 所有书内边两端都能在图谱里找到节点，不得出现悬空边（悬空边会在渲染时被端点过滤静默丢掉）
- **AND** 规则节点用金色虚线描边的圆角矩形渲染，详情面板分别给出「适用条件 / 该怎么做 / 为什么」

### Requirement: 图谱 URL 参数与内嵌模式
图谱页 MUST 支持用 URL 参数指定视图模式与书，并支持被书页以 iframe 内嵌，保证书页与图谱只有一份渲染实现。

#### Scenario: 指定模式与书
- **WHEN** 用户访问 `/graph?mode=book&book=<slug>`
- **THEN** 进入单本书模式并选中该书，左侧对应模式按钮高亮
- **AND** `mode` 取值非法时保持默认的跨书焦点模式

#### Scenario: 内嵌模式
- **WHEN** URL 带 `embed=1`
- **THEN** 隐藏顶部导航与左侧视图栏，画布铺满整个 iframe
- **AND** 右侧详情面板改为右滑浮层，画布左上角出现「在图谱中打开」（`target="_top"`）
- **AND** iframe 尺寸变化时重算画布并重新 fit，不留空白边

### Requirement: 图谱节点交互
用户 MUST 能点击图谱节点查看术语详情，并跳转到对应书籍。

#### Scenario: 点击节点
- **WHEN** 用户点击某个术语节点
- **THEN** 侧栏显示：`label`、`definition`、所属书、`source`（证据出处）、相关术语列表
- **AND** 侧栏提供"打开这本书"按钮，跳转到 `/book/:slug`
- **AND** 侧栏提供"在完整阅读中查看"按钮，新标签页打开原生 HTML

#### Scenario: 聚焦模式
- **WHEN** 用户通过 `/graph?focus=:slug::<label>` 访问
- **THEN** 图谱自动居中并高亮该节点
- **AND** 该节点的邻接边高亮，其他边淡出

### Requirement: 图谱过滤与搜索
用户 MUST 能按书过滤图谱节点，并按术语名搜索定位。

#### Scenario: 按书过滤
- **WHEN** 用户在图例中点击某本书的颜色
- **THEN** 图谱只显示该书节点及其跨书边
- **AND** 其他节点淡出（不完全隐藏，保留上下文）

#### Scenario: 术语搜索
- **WHEN** 用户在图谱页搜索框输入"刺猬"
- **THEN** 匹配到的节点高亮并居中
- **AND** 其他节点淡出

#### Scenario: 固定力导向布局
- **WHEN** 图谱渲染完成
- **THEN** 使用 fcose 力导向布局，不提供布局切换入口
- **AND** 切换视图模式、按书筛选或搜索高亮后重新布局时仍使用 fcose，节点/边集合保持正确

### Requirement: 全局搜索页
门户 MUST 提供 `/search?q=` 路由，跨所有书的 `units/*.md`、`glossary.md`、`methodology.md` 全文搜索。

#### Scenario: 用户执行搜索
- **WHEN** 用户访问 `/search?q=刺猬理念`
- **THEN** 页面加载 FlexSearch 索引（`/data/search-index.json`）
- **AND** 返回匹配条目，按书分组
- **AND** 每条结果包含：高亮片段、出处类型（unit/glossary/methodology）、出处标题、跳转链接

#### Scenario: 搜索"刺猬理念"
- **WHEN** 用户搜索"刺猬理念"
- **THEN** 结果命中《从优秀到卓越》的 glossary 与若干 unit
- **AND** 结果按相关度排序

#### Scenario: 无结果
- **WHEN** 用户搜索一个不存在的词
- **THEN** 页面显示"未找到相关结果"
- **AND** 提供搜索建议（如"试试更短的关键词"）

#### Scenario: 空查询
- **WHEN** 用户访问 `/search?q=`（空）
- **THEN** 页面显示搜索框与热门搜索建议，不执行搜索

### Requirement: 搜索结果跳转
搜索结果 MUST 提供精确跳转：术语/框架/规则指向门面页锚点，章节指向阅读页单元。

#### Scenario: 术语结果跳转
- **WHEN** 用户点击一条 glossary 类型的搜索结果
- **THEN** 跳转到 `/book/:slug/#glossary-<label>`
- **AND** 门面页渲染完成后滚动到该术语并高亮

#### Scenario: 章节结果跳转
- **WHEN** 用户点击一条 unit 类型的搜索结果
- **THEN** 跳转到 `/book/:slug/read/#<unitId>`
- **AND** 阅读页渲染完成后停在对应单元正文顶部

#### Scenario: 方法论结果跳转
- **WHEN** 用户点击一条 methodology 类型的搜索结果
- **THEN** 跳转到 `/book/:slug/#methodology`
- **AND** 门面页滚动到方法论区

#### Scenario: 精简包结果跳转
- **WHEN** 用户点击 `ai-career-competition` 的 unit 类型结果（该书无单元正文）
- **THEN** 跳转到 `/book/:slug/#unit-<unitId>`
- **AND** 不出现空白阅读页

### Requirement: 方法库页
门户 MUST 提供 `/methods` 路由，聚合所有书 `page.json` 的 `methodLibrary.methods`，按书分组、分页展示，默认每页 10 个方法。

#### Scenario: 用户访问方法库
- **WHEN** 用户访问 `/methods`
- **THEN** 页面 fetch `/data/methods.json`
- **AND** 按书分组渲染每本书的方法卡（`summary` / `when` / `steps[]` / `limits[]` 字段直接渲染，不依赖 Markdown 文件）
- **AND** 提供按方法类型筛选（若 methods.json 解析出类型字段）

#### Scenario: 方法列表分页
- **WHEN** 用户访问 `/methods`
- **THEN** 首屏只渲染前 10 个方法卡，底部提供分页条：每页条数（10/20/50）、当前页「第 x / y 页」、上一页、页码窗口（含首末页与省略号）、下一页
- **AND** 首页禁用「上一页」、末页禁用「下一页」，当前页码高亮并带 `aria-current="page"`
- **AND** 翻页或改每页条数后滚动回列表顶部

#### Scenario: 筛选与分页联动
- **WHEN** 用户修改关键词、切换书籍筛选或改每页条数
- **THEN** 页码回到第 1 页，不会停在被滤空的那一页
- **AND** 命中条数不超过 10 时分页条隐藏，只保留列表

#### Scenario: 一本书的方法被拆到两页
- **WHEN** 当前页只包含某本书的部分方法
- **THEN** 该书组头显示「本页 n / 全书 m 个」，不把本页条数当成全书条数

#### Scenario: 方法卡跳转
- **WHEN** 用户点击某条方法卡的"查看原书"
- **THEN** 跳转到 `/book/:slug/`

#### Scenario: 从全局搜索直达单个方法
- **WHEN** 用户访问 `/methods/?m=<slug>::<methodId>`
- **THEN** 列表只保留该方法并自动展开，分页条隐藏
- **AND** 方法 id 失效时退回普通列表，不呈现空结果

### Requirement: 规则库页
门户 MUST 提供 `/rules` 路由，聚合所有书的 `action-rule-ledger.json`，按情境筛选、按书分组分页展示，默认每页 10 条。

#### Scenario: 用户访问规则库
- **WHEN** 用户访问 `/rules`
- **THEN** 页面 fetch `/data/rules.json`
- **AND** 渲染规则卡片，每条显示：情境（when）、规则（then）、出处书、证据链接

#### Scenario: 规则列表分页
- **WHEN** 用户访问 `/rules`
- **THEN** 首屏只渲染前 10 条规则，底部提供与方法库一致的分页条（每页条数、当前页、上一页、页码窗口、下一页）
- **AND** 筛选、切书或改每页条数后页码回到第 1 页；命中不超过 10 条时分页条隐藏
- **AND** 一本书的规则被拆到两页时，组头显示「本页 n / 全书 m 条」

#### Scenario: 按情境筛选
- **WHEN** 用户选择情境筛选器（如"人才配置"、"长期变革"）
- **THEN** 只显示命中该情境的规则
- **AND** 筛选器选项从 `rules.json` 的 `when` 字段动态提取

#### Scenario: 规则跳转
- **WHEN** 用户点击某条规则的"查看原书"
- **THEN** 新标签页打开该书的原生 HTML

### Requirement: 中文分词回退
若 FlexSearch 默认分词对中文效果不佳，门户 MUST 提供回退方案。

#### Scenario: 中文搜索效果差
- **WHEN** 用户搜索"刺猬理念"但 FlexSearch 默认分词无法命中
- **THEN** 构建时改用 `nodejieba` 预分词，或运行时改用 `flexsearch-cjk`
- **AND** 搜索"刺猬理念"能正确命中《从优秀到卓越》的 glossary 与 unit

### Requirement: 发现层页面性能
图谱、搜索、方法库、规则库四个页面 MUST 在 3 秒内可交互（本地或 CDN 环境）。

#### Scenario: 图谱首屏
- **WHEN** 用户访问 `/graph`
- **THEN** 首屏只加载 `graph.json`（预计 < 500KB）
- **AND** Cytoscape 渲染 100+ 节点在 2 秒内完成

#### Scenario: 搜索首屏
- **WHEN** 用户访问 `/search?q=xxx`
- **THEN** FlexSearch 索引加载 < 2MB
- **AND** 搜索响应 < 200ms

