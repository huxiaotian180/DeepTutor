# book-facade Specification

## MODIFIED Requirements

### Requirement: Hero 区

门面页 MUST 渲染书的 hero 区，包含 eyebrow、title、lede、thesis，以及唯一一个主按钮；其余入口以文字链呈现，避免多个按钮争抢注意力。

`lede` 与 `thesis` MUST 按「手写优先、数据派生兜底」取值：

- `page.json.hero.lede` / `hero.thesis` 非空时 MUST 原样使用；
- 为空时 MUST 由 `page.json` 的结构化数据派生：
  - `lede`：单元数与 `methodology.mainPath` 的主线标题链；
  - `thesis`：方法论根节点 `input`（缺失取 `summary`），再退到首个单元 `core` 的第一句、首个框架的 `oneLine`；
- 派生 MUST 只重组已有字符串，不生成新的书外事实，且同一输入构建结果稳定；
- 所有来源都为空时，对应段落 MUST 隐藏。

#### Scenario: hero 渲染

- **WHEN** 门面页加载完成
- **THEN** hero 区显示 `page.json.hero` 的 `eyebrow / title / lede / thesis`
- **AND** 正文列宽度不超过 720px，避免宽屏下书名一行铺满三十余字
- **AND** main 上内边距与首页 hero 同级，使页面不在顶栏下堆叠两层留白

#### Scenario: 手写摘要优先

- **WHEN** 某书 `hero.lede` 与 `hero.thesis` 都有值
- **THEN** 页面 MUST 显示手写文案
- **AND** 构建 MUST NOT 用派生结果覆盖

#### Scenario: 缺手写摘要时派生

- **WHEN** 某书 `hero.lede` 为空，且存在 `methodology.mainPath`
- **THEN** 摘要段显示「全书 N 个单元，沿 K 步主线展开：…」
- **AND** `mainPath` 为空时退化为「全书 N 个单元：从「首章」到「末章」」

#### Scenario: 缺手写高亮时派生

- **WHEN** 某书 `hero.thesis` 为空
- **THEN** 高亮句取方法论根节点 `input`
- **AND** 根节点没有 `input` 时取 `summary`，再退到首个单元 `core` 的第一句、首个框架的 `oneLine`

#### Scenario: hero 缺字段

- **WHEN** 手写与派生来源都没有可用文案
- **THEN** hero 区不显示对应段落，其他字段正常渲染

#### Scenario: hero 主入口

- **WHEN** 该书 `hasUnits` 为真
- **THEN** 唯一的主按钮为“开始阅读”，指向 `/book/:slug/read/`（同标签页）
- **AND** “完整阅读应用”（原生 HTML）、方法论图、自检、摘要降级为一行文字链；`learnkb/` 只在下方「深度资源」区块出现，hero 不再重复放一个「知识库」入口

#### Scenario: 精简包无单元正文

- **WHEN** 该书 `hasUnits` 为假
- **THEN** 主按钮为“打开完整阅读”，指向原生 HTML，`target="_blank"` `rel="noopener"`
