# cross-book-discovery Specification

## MODIFIED Requirements

### Requirement: 搜索结果跳转
搜索结果 MUST 提供精确跳转，且系列上下文参数 MUST NOT 破坏锚点：带 `c=` 的链接必须把参数放在 `#` 之前。

#### Scenario: 术语结果跳转
- **WHEN** 用户点击一条 glossary 类型的搜索结果
- **THEN** 跳转到 `/glossary/#g-<slug>-<termId>`
- **AND** 术语页渲染完成后滚动到该词条并高亮
- **AND** 词条被系列过滤掉时停留在列表顶部，不出现错误页

#### Scenario: 规则结果跳转
- **WHEN** 用户点击一条 rule 类型的搜索结果
- **THEN** 跳转到 `/rules/?id=<slug>::<ruleId>`
- **AND** 规则库切换到该书、展开该规则所在分组并高亮该条

#### Scenario: 章节结果跳转
- **WHEN** 用户点击一条 unit 类型的搜索结果
- **THEN** 跳转到 `/book/:slug/read/#<unitId>`
- **AND** 阅读页渲染完成后停在对应单元正文顶部

#### Scenario: 方法论结果跳转
- **WHEN** 用户点击一条 methodology 类型的搜索结果
- **THEN** 跳转到 `/book/:slug/#methodology`
- **AND** 门面页滚动到核心模型区

#### Scenario: 带系列参数跳转
- **WHEN** 当前搜索限定在某个系列内，用户点击任一结果
- **THEN** 链接形如 `/book/:slug/read/?c=<collectionId>#<unitId>`，参数位于 hash 之前
- **AND** 目标页既恢复系列上下文，又完成锚点定位

#### Scenario: 精简包结果跳转
- **WHEN** 用户点击 `ai-career-competition` 的 unit 类型结果（该书无单元正文）
- **THEN** 跳转到 `/book/:slug/#unit-<unitId>`
- **AND** 不出现空白阅读页
