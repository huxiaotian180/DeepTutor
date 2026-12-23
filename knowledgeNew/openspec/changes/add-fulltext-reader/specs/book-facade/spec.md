# book-facade

## MODIFIED Requirements

### Requirement: Hero 区

门面页 MUST 渲染书的 hero 区，包含 eyebrow、title、lede、thesis，以及一个主按钮；其余入口以文字链或次级按钮呈现，避免多个入口争抢注意力。

#### Scenario: hero 渲染

- **WHEN** 门面页加载完成
- **THEN** hero 区显示 `page.json.hero` 的 `eyebrow / title / lede / thesis`
- **AND** 正文列宽度不超过 720px，避免宽屏下书名一行铺满三十余字
- **AND** main 上内边距与首页 hero 同级，使页面不在顶栏下堆叠两层留白

#### Scenario: hero 主入口

- **WHEN** 该书 `hasSystematicSummary` 为真
- **THEN** 主按钮为“系统总结”，指向 `/book/:slug/summary/`（同标签页）
- **AND** 该书 `hasFullText` 为真时，主按钮右侧出现次级按钮“原文阅读”，指向 `/book/:slug/fulltext/`
- **AND** “完整阅读应用”（原生 HTML）、方法论图、自检、摘要降级为一行文字链；`learnkb/` 只在下方「深度资源」区块出现，hero 不再重复放一个「知识库」入口

#### Scenario: 无系统总结的书

- **WHEN** 该书 `hasSystematicSummary` 为假且 `hasUnits` 为真
- **THEN** 主按钮为“开始阅读”，指向 `/book/:slug/read/`（同标签页）
- **AND** `hasFullText` 为真时仍显示次级按钮“原文阅读”

#### Scenario: 精简包无单元正文

- **WHEN** 该书 `hasUnits` 为假
- **THEN** 主按钮为“打开完整阅读”，指向原生 HTML，`target="_blank"` `rel="noopener"`
- **AND** `hasFullText` 为真时次级按钮“原文阅读”照常显示

#### Scenario: 无原文的书

- **WHEN** 该书 `hasFullText` 为假
- **THEN** hero 不渲染“原文阅读”按钮，其余入口不受影响

#### Scenario: hero 缺字段

- **WHEN** `page.json.hero.thesis` 缺失
- **THEN** hero 区不显示 thesis 段，其他字段正常渲染
