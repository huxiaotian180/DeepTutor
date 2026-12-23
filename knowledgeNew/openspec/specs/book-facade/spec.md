# book-facade Specification

## Purpose

定义单本书门面页 `/book/:slug/` 的内容组织与性能约束：Hero、关系图预览、目录与阅读页的衔接、术语速览、方法论渲染、跨书连接与深度资源入口。门面页只做聚合与导流，不复刻原生 HTML 的交互，并对首屏请求体积设上限。
## Requirements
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
门面页 MUST 渲染书的 hero 区，包含 eyebrow、title、lede、thesis，以及唯一一个主按钮；其余入口以文字链呈现，避免多个按钮争抢注意力。

#### Scenario: hero 渲染
- **WHEN** 门面页加载完成
- **THEN** hero 区显示 `page.json.hero` 的 `eyebrow / title / lede / thesis`
- **AND** 正文列宽度不超过 720px，避免宽屏下书名一行铺满三十余字
- **AND** main 上内边距与首页 hero 同级，使页面不在顶栏下堆叠两层留白

#### Scenario: hero 主入口
- **WHEN** 该书 `hasUnits` 为真
- **THEN** 唯一的主按钮为“开始阅读”，指向 `/book/:slug/read/`（同标签页）
- **AND** “完整阅读应用”（原生 HTML）、方法论图、自检、摘要降级为一行文字链；`learnkb/` 只在下方「深度资源」区块出现，hero 不再重复放一个「知识库」入口

#### Scenario: 精简包无单元正文
- **WHEN** 该书 `hasUnits` 为假
- **THEN** 主按钮为“打开完整阅读”，指向原生 HTML，`target="_blank"` `rel="noopener"`

#### Scenario: hero 缺字段
- **WHEN** `page.json.hero.thesis` 缺失
- **THEN** hero 区不显示 thesis 段，其他字段正常渲染

### Requirement: 关系图预览
门面页 MUST 直接内嵌图谱页的单本书视图（`/graph/?mode=book&book=<slug>&embed=1`），不在前端另写一套 Cytoscape 渲染。书页关系图与图谱页必须同源同口径，避免出现「书页只给枢纽标名」「书页不含决策规则」这类分叉；`page.json.relationships` 的文本列表仍保留为降级形态。

#### Scenario: 懒加载内嵌图谱
- **WHEN** 关系图容器进入视口前后 400px
- **THEN** 才插入 `<iframe src="/graph/?mode=book&book=<slug>&embed=1">`（图谱页要拉 1.6MB 的 graph.json，不计入首屏）
- **AND** 加载期间显示「正在加载图谱…」占位文案，iframe 保持透明
- **AND** 加载完成后占位文案移除、iframe 淡入，并出现「全屏」按钮
- **AND** iframe 带能说明本书书名与内容的 `title`

#### Scenario: 内嵌模式只留画布
- **WHEN** 图谱页带 `embed=1` 打开
- **THEN** 隐藏顶部导航与左侧视图栏，画布铺满 iframe（不得残留 `100vh - nav-h` 的 56px 空隙）
- **AND** 右侧详情面板改为从右侧滑出的浮层：点节点滑出，点画布空白处收起
- **AND** 画布左上角提供「在图谱中打开」，以 `target="_top"` 跳到独立图谱页

#### Scenario: 图谱内容与交互
- **WHEN** 内嵌页渲染完成
- **THEN** 展示该书全部术语、框架与决策规则（单本书模式），节点标签口径与图谱页完全一致
- **AND** 点节点在详情浮层里显示分类、定义与证据出处；决策规则显示适用条件、该怎么做与为什么
- **AND** 决策规则是金色虚线描边的圆角矩形，与框架、术语可区分

#### Scenario: 全屏查看关系图
- **WHEN** 内嵌页加载完成
- **THEN** 画布右下角出现「全屏」按钮（不与图谱自带的「适配 / 重置」工具栏重叠；浏览器不支持全屏时按钮不渲染）
- **AND** 点击后画布与信息行一起铺满视口，iframe 随容器尺寸变化重算画布并重新 fit
- **AND** 全屏中按钮改为「退出全屏」，按 Esc 或再次点击退出，画布回到 640px 高

#### Scenario: 文本降级与窄屏
- **THEN** 图下方折叠展开的文本列表列出全部 `relationships` 边（不截断），含关系类型与解释
- **AND** iframe 无法加载时仍可用该文本列表
- **AND** 视口 ≤720px 时画布高度降为 520px，且不产生整页横向滚动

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

#### Scenario: 目录布局与时长
- **WHEN** 门面页加载完成
- **THEN** 目录是正文的第一个区块，排在问题路线与跨书连接之前
- **AND** 目录以两列展示（≤720px 降为单列）
- **AND** 每个单元右侧显示“约 N 分钟”，由 `/data/units.json` 的 `bytes` 按 1700 B/min 折算，与问题路线时长的口径一致
- **AND** `units.json` 不可用时隐藏该列，目录其余部分正常工作

### Requirement: 页内导航
门面页 MUST 在正文右侧提供吸顶的页内导航。单页承载了从问题路线到方法论的十余个区块，没有导航时用户只能盲滚。

#### Scenario: 导航高亮
- **WHEN** 用户滚动门面页
- **THEN** 右侧导航列出当前实际渲染的所有区块及各自条目数
- **AND** 当前区块对应的导航项以 `aria-current="true"` 高亮，且同时只有一项高亮（滚到页底时高亮末项）
- **AND** 点击导航项跳转到对应区块锚点，并复用门面页已有的 hash 定位与高亮逻辑
- **AND** 视口 ≤1100px 时隐藏该导航，不挤压正文

#### Scenario: 区块缺失
- **WHEN** 某本书没有问题路线、跨书连接或深度资源
- **THEN** 导航不出现对应条目，不产生死链

### Requirement: 问题路线一排
门面页 MUST 把本书命中的问题路线排成横向一排（由 `paths.json` 的 `booksIndex` 反查），不折成多行占满首屏。

#### Scenario: 路线卡横排
- **WHEN** 本书命中 n 条问题路线
- **THEN** 卡片在同一条横线上排列，卡宽按“一屏可见约 2.4 张”计算，右侧露出下一张的一半作为可滑提示
- **AND** 溢出时容器横向滚动并吸附到卡边界，不产生整页级横向滚动
- **AND** 只有 1～2 条路线时卡片增长撑满整行，不留空白与无意义的横滚
- **AND** 视口 ≤720px 时卡宽降到 260px，仍保持单排

### Requirement: 长清单局部分页
门面页 MUST 对规则、术语、框架这类上百条的清单做局部分页，一次只渲染当前页，避免单页无限拉长。

#### Scenario: 分页渲染
- **WHEN** 决策规则超过 5 条、核心框架超过 6 个，或术语超过 6 个
- **THEN** 每页固定：决策规则 5 条、核心框架 6 个、术语 6 个，只有当前页的条目进 DOM
- **AND** 分页条显示“第 x / y 页 · 共 n 条”并提供上一页、页码窗口、下一页
- **AND** 当前页码以 `aria-current="page"` 标记，首/末页的上一页/下一页禁用
- **AND** 分页条同时给出跳转 `/rules/` 或 `/graph/` 做进一步筛选的文字链

#### Scenario: 一页装得下
- **WHEN** 某类清单的数量不超过每页条数
- **THEN** 整条分页器隐藏，不占版面
- **AND** 隐藏前仍写入正确页码文案，不残留上一页的快照

#### Scenario: 卡片对齐（术语与核心框架）
- **WHEN** 术语或核心框架清单渲染
- **THEN** 用等高网格而非瀑布流：标题锁 1 行、正文锁 3 行，超出以省略号截断
- **AND** 卡内用纵向 flex 把分类标签（术语）或适用场景（框架）压到卡底，同一排卡片的文字基线与标签位置对齐
- **AND** 桌面端 3 列、每页 6 张（正好 2 排）；≤1100px 降 2 列、≤720px 单列

#### Scenario: 深链接定位到未显示的页
- **WHEN** URL 的 hash 指向某条规则或术语，而它不在当前页
- **THEN** 先自动翻到它所在的那一页，再滚动定位并高亮

### Requirement: 术语速览
门面页 MUST 渲染 `page.json.glossary` 作为分页的术语速览。

#### Scenario: 术语列表
- **WHEN** 门面页加载完成
- **THEN** 术语区以 3 列等高网格展示 `term` 与 `definition`：标题锁 1 行、正文锁 3 行、分类标签压在卡底，同一排卡片高度与标签位置对齐
- **AND** 视口 ≤1100px 降为 2 列、≤720px 降为 1 列，卡片仍按行等高
- **AND** 默认每页 6 个（桌面端正好 2 排），其余按“长清单局部分页”翻阅
- **AND** 每个术语仍可展开查看完整定义、相关概念、关联单元、证据出处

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
- **AND** 同一概念在多个单元产生多条边时合并为一条并标注次数（如「洞察力 ×3」），组标题的概念数按合并后口径统计
- **AND** 每个命中的概念可点击，跳转到对方书的门面页

#### Scenario: 无跨书连接
- **WHEN** 本书术语没有任何跨书边
- **THEN** 跨书连接区显示"暂无跨书连接"，不报错

### Requirement: 深度资源入口
门面页 MUST 提供指向 `learnkb/` 深度资源的入口：方法卡、速查、练习、原始知识库目录。

#### Scenario: 深度资源链接
- **WHEN** 门面页加载完成
- **THEN** 显示以下链接：
  - 📎 方法卡 → `/methods/`（门户方法库，按书分组；数据来自 `page.json` 的 `methodLibrary.methods`）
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

