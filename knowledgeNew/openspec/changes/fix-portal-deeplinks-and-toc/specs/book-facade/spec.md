# book-facade Specification

## MODIFIED Requirements

### Requirement: 目录链接到阅读页
门面页 MUST 渲染 `page.json.contentUnits` 作为目录，每个条目链接到门户阅读页而非原生 HTML。目录编号 MUST 从 01 开始，与阅读页单元号一致。

#### Scenario: 目录渲染
- **WHEN** 门面页加载完成
- **THEN** 显示书的目录（单元列表），来源为 `page.json.contentUnits`
- **AND** 条目序号按 `contentUnits` 顺序两位补零，首条为 `01`

#### Scenario: 点击目录条目
- **WHEN** 用户点击某个目录条目（如“第一章：总纲”）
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
- **AND** 每个单元右侧显示“约 N 分钟”，由 `/data/units.json` 的 `bytes` 按 1000 B/min 折算并四舍五入，下限 2 分钟
- **AND** 同一本书内不同单元的时长 MUST 能体现字数差异，不允许被同一上下限抹平
- **AND** `units.json` 不可用时隐藏该列，目录其余部分正常工作

### Requirement: 方法论渲染
门面页 MUST 把书的「核心模型」渲染为结构化卡片；无内容时 MUST NOT 输出空区块。

#### Scenario: 核心模型渲染
- **WHEN** 门面页加载完成且该书可读取 `SKILL.md` 的 `Core Frameworks & Mental Models` 段
- **THEN** 该段落渲染为 `#methodology` 区块下的编号卡片
- **AND** 区块标题显示卡片数量角标

#### Scenario: 无核心模型内容
- **WHEN** `SKILL.md` 缺失、该段落为空，且回退的 `methodology.md` 也为空
- **THEN** 页面不渲染 `#methodology` 区块
- **AND** 页内导航不出现「核心模型」项

### Requirement: 页内导航
门面页 MUST 在正文右侧提供吸顶的页内导航，且导航项 MUST 只对应实际渲染出来的区块。

#### Scenario: 导航高亮
- **WHEN** 用户滚动门面页
- **THEN** 右侧导航列出当前实际渲染的所有区块及各自条目数
- **AND** 当前区块对应的导航项以 `aria-current="true"` 高亮，且同时只有一项高亮（滚到页底时高亮末项）
- **AND** 点击导航项跳转到对应区块锚点，并复用门面页已有的 hash 定位与高亮逻辑

#### Scenario: 区块被移除
- **WHEN** 核心模型因无内容被移除
- **THEN** 页内导航同步移除「核心模型」项，不保留死锚点
