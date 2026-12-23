# reading-paths Specification

## Purpose

定义跨书问题路线的契约：路线内容由人工策展、构建只做引用校验与时长补算，以及列表页、详情页、步级进度与入口的行为。路线的作用是把「一个具体问题」拆成有顺序的证据链，并保证每一步都指向真实存在的单元。
## Requirements
### Requirement: 路线由人工策展，构建只做校验与补算

路线内容 MUST 来自手工维护的 `portal/paths.json`；构建过程 MUST NOT 生成、改写或补写 `question` / `why` / `conflict` / `action` 的任何文字。

构建 MUST 只执行三类操作：校验（slug 与 unitId 存在性）、补算（`minutes`、`totalMinutes`、`books[]`、`booksIndex`）、输出（`dist/data/paths.json` 与每路线静态页）。

#### Scenario: 不存在的单元被拦截
- **WHEN** 某条路线的某步引用了 `the-crux-learning/u99`（该书无此单元）
- **THEN** 该步标记为 `invalid`，构建摘要输出 warning
- **AND** 该路线不出现在 `/paths/` 列表与静态页中

#### Scenario: 不存在的书被拦截
- **WHEN** 某步的 `slug` 不在 `units.json.byBook` 中
- **THEN** 同上处理，且不抛异常阻断其它路线

#### Scenario: 结构不完整的路线不发布
- **WHEN** 某条路线的 `core` 步少于 3 个，或缺少 `conflict`，或缺少 `action`
- **THEN** 构建输出 warning，且该路线不发布

#### Scenario: 构建不改写文案
- **WHEN** 对比 `portal/paths.json` 与 `dist/data/paths.json` 的同名字段
- **THEN** `question`、`steps[].why`、`conflict.*`、`action` 完全一致（逐字相同）

### Requirement: 路线数据契约

`dist/data/paths.json` MUST 包含：

- `version`、`generatedAt`
- `paths[]`：`{ id, question, cluster, audience, confidence, steps[], conflict, action, totalMinutes, stepCount, books[] }`
- `steps[]`：`{ slug, unit, role, why, bookTitle, unitTitle, minutes, readHref, reviewHref, invalid? }`
- `booksIndex`：`{ "<slug>": { paths: [pathId], unitCount } }`

`minutes` MUST 由 `units.json` 的 `bytes` 推算：`clamp(round(bytes / 1700), 4, 30)`。`readHref` MUST 为 `/book/<slug>/read/#<unit>`；`reviewHref` MUST 为 `/review?slug=<slug>&unit=<unit>`，当 `dist/data/review-index.json` 不存在时降级为 `readHref`。

#### Scenario: 时长估算落在合理区间
- **WHEN** 某单元 `bytes` 为 17000
- **THEN** 该步 `minutes` 为 10
- **AND** 任何一步的 `minutes` 不小于 4、不大于 30

#### Scenario: 路线总时长超出承诺窗口时告警
- **WHEN** 某路线 `core` 步的 `minutes` 之和小于 25 或大于 50
- **THEN** 构建输出 `console.warn` 并指明路线 id 与实际分钟数
- **AND** 该路线仍发布（不因时长静默下线），由内容维护者修正 `steps`

#### Scenario: 复习路由未就绪时降级
- **WHEN** 构建时 `dist/data/review-index.json` 不存在
- **THEN** 每个步骤的 `reviewHref` 等于 `readHref`
- **AND** 页面不显示"自检"按钮

#### Scenario: 门面页可反查路线
- **WHEN** 某本书出现在 3 条路线中
- **THEN** `booksIndex["<slug>"].paths` 长度为 3

### Requirement: 路线列表页

门户 MUST 提供 `/paths/`，按 `cluster` 分组展示已发布路线，每条展示：问题、证据链书籍清单、预计总时长、簇标签。

#### Scenario: 列表分组
- **WHEN** 用户打开 `/paths/`
- **THEN** 5 个簇各自成组展示其路线
- **AND** 每条路线显示问题原文（不截断）与"约 N 分钟"

#### Scenario: 数据加载失败
- **WHEN** `paths.json` 404 或解析失败
- **THEN** 显示"路线加载失败"与重试按钮，不抛未捕获异常

#### Scenario: 空状态
- **WHEN** 没有任何路线通过校验
- **THEN** 显示"暂无路线"并给出返回书架链接

### Requirement: 路线详情页

门户 MUST 为每条已发布路线生成 `/paths/<pathId>/index.html`，展示：问题、适用读者、证据链（按顺序编号，含每步理由与时长）、冲突点（A / B / 张力 / 边界）、动作、进度。

#### Scenario: 静态页可直链
- **WHEN** 用户直接访问 `/paths/expand-or-focus/`
- **THEN** 页面渲染该路线全部内容，不依赖列表页跳转
- **AND** 页面标题为 `<问题> · 阅读路线 · 知识库门户`

#### Scenario: 步骤区分必读与可选
- **WHEN** 某步 `role` 为 `optional`
- **THEN** 该步显示"可跳过"标记，且不计入必读时长的默认统计

#### Scenario: 冲突点必显示边界
- **WHEN** 路线渲染冲突区
- **THEN** 必须同时显示 `tension` 与 `boundary` 两段，不得只显示 A／B 两方主张

#### Scenario: 动作在折叠之上
- **WHEN** 用户打开路线详情页首屏
- **THEN** 动作文案出现在证据链与冲突点之前或同屏可见，不被折叠隐藏

### Requirement: 步级进度

路线进度 MUST 存储于 `knowledge-learning-assistant-portal-paths:v1`，步的键 MUST 为 `<slug>::<unit>`，该键在跨路线间共享。

#### Scenario: 标记读完
- **WHEN** 用户在某步勾选"读完"
- **THEN** 该步状态立即写入本地存储并显示已完成样式
- **AND** 刷新后仍是已完成

#### Scenario: 跨路线共享
- **WHEN** 用户在 P01 中标记 `the-crux-learning::u05` 为读完
- **THEN** 打开同样包含该步的其它路线时，该步直接显示为已完成

#### Scenario: 存储不可用
- **WHEN** localStorage 被禁用
- **THEN** 勾选仍在本次会话内生效，并提示"本次进度不会保存"，不抛异常

#### Scenario: 与复习状态互不影响
- **WHEN** 用户既标记路线步骤又在 `/review` 评分
- **THEN** 两个 localStorage 键各自独立存在，任一方清除不影响另一方

### Requirement: 入口调整

首页 MUST 以"按问题开始"作为主入口展示路线，图谱入口 MUST 降级为探索位但保留；门面页 MUST 显示该书被多少条路线引用。

#### Scenario: 首页主入口
- **WHEN** 用户打开首页
- **THEN** 入口区第一项为"按问题开始"，指向 `/paths/`
- **AND** 图谱入口仍存在但不再位于首位

#### Scenario: 首页路线卡
- **WHEN** 首页渲染路线区
- **THEN** 最多展示 6 条 `confidence: high` 的路线，且尽量覆盖不同簇
- **AND** 路线数量不足时按实际数量展示，不留空卡

#### Scenario: 门面页反查
- **WHEN** 用户打开某本书门面页且 `booksIndex` 中该书存在
- **THEN** 显示"这本书出现在 N 条路线中"并提供查看入口

