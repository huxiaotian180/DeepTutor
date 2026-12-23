# cross-book-topics Specification

## ADDED Requirements

### Requirement: 主题由固定策略全量生成

跨书主题 MUST 由 `portal/topic-strategy.json` 声明的镜头集合在每次构建时全量生成；构建 MUST NOT 读取或改写旧主题文件。

#### Scenario: 每次构建生成全部主题
- **WHEN** 执行 `node portal/build.mjs`
- **THEN** 产物主题数量与顺序等于策略声明的镜头数量与顺序
- **AND** 不读取 `portal/topics.json`

#### Scenario: 新书接入
- **WHEN** 书库新增一本书
- **THEN** 每个镜头按策略映射为该书写入证据格
- **AND** 缺少映射时构建失败并指出镜头与书

#### Scenario: 主题集合稳定
- **WHEN** 书库与策略均未变化时连续构建多次
- **THEN** 每次生成的 topics 数据完全一致

### Requirement: 生成结果的固定校验

构建 MUST 在写出主题产物前完成全量与确定性校验，任一不满足即失败。

#### Scenario: 镜头或证据缺失
- **WHEN** 某镜头缺任一在库书的证据格，或有效证据少于 2 本
- **THEN** 构建以非零状态退出并列出镜头与书

#### Scenario: 生成不确定
- **WHEN** 同一输入两次生成结果不一致
- **THEN** 构建失败并提示「主题生成不确定」

### Requirement: 主题只能引用当前书库

策略的镜头文案、证据映射与生成结果 MUST 只引用当前书库中的书。

#### Scenario: 映射或正文越界
- **WHEN** 策略映射到库外 slug/单元，或正文提到已下架书目、出现库外《书名》
- **THEN** 构建失败并指出镜头与字段
